import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useRouter, useSegments } from "expo-router";
import { useAppSelector } from "@/src/hooks/hooks";
import RankCelebrationModal from "@/src/components/ambassador/RankCelebrationModal";
import {
  dismissRankInvitation,
  fetchRank,
  fetchRankApplications,
  fetchRankInvitations,
  findUnseenApproval,
  markApprovalsSeen,
  markRankInvitationShown,
  subscribeToRankSignals,
} from "@/src/services/rankService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import type { RankApplication, RankInvitation } from "@/src/types/rank";
import { RANK_ORDER } from "@/src/utils/rankFormat";

/** Let another popup finish closing first (iOS drops a Modal opened mid-dismiss). */
const SETTLE_MS = 450;

/**
 * Rank celebration popup (Phase 3): "You can now apply to become an
 * Ambassador". Looks for invitations on launch, when the app comes back to
 * the front and when My Rank opens; shows the first one never shown, only on
 * the customer Home tab with nothing else on screen.
 */
export default function RankInvitationModalHandler() {
  const router = useRouter();
  const segments = useSegments() as string[];
  const accessToken = useAppSelector((state) => state.user.accessToken);
  const userRole = useAppSelector((state) => state.user.userRole);
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const userId = useAppSelector((state) => state.user.id);
  const blocked = useAppSelector(
    (state) =>
      state.general.maintenanceModeActive ||
      state.general.forceUpdateActive ||
      state.general.modeSwitchModalVisible ||
      state.general.tryOnPurchaseSuccessModalVisible ||
      state.general.locationPromptVisible,
  );

  const eligible = !!accessToken && userRole === "customer" && !isGuest;
  // Home tab's first screen only (not appointment detail etc. inside it)
  const onHomeIndex =
    Array.isArray(segments) && segments[segments.length - 1] === "(home)";

  const [invitation, setInvitation] = useState<RankInvitation | null>(null);
  const invitationRef = useRef(invitation);
  invitationRef.current = invitation;
  // "You've reached N points": from GET /api/rank thresholds
  const [invitePoints, setInvitePoints] = useState<number | null>(null);
  // Approved application not celebrated on this phone yet (QA Fix 06: show
  // "You're Now a FreshPass Ambassador!" once, even without the push tap)
  const [approval, setApproval] = useState<RankApplication | null>(null);
  const approvalRef = useRef(approval);
  approvalRef.current = approval;
  // Every approved application id, all marked seen with the one shown
  const approvedIdsRef = useRef<number[]>([]);
  const [settled, setSettled] = useState(false);
  // Invitations already shown / closed / applied for this session, so a
  // refetch racing the POSTs never brings the same one back.
  const handledRef = useRef<Set<number>>(new Set());
  // Session id of the check in flight, -1 when none
  const loadingRef = useRef(-1);
  const onScreenRef = useRef(false);
  // Bumped on sign-out / mode change so a check still in flight is ignored
  const sessionRef = useRef(0);

  const forget = useCallback((item: RankInvitation, dismiss: boolean) => {
    handledRef.current.add(item.id);
    if (dismiss) {
      dismissRankInvitation(item.id).catch((err) =>
        Logger.warn("Dismiss invitation failed:", err),
      );
    }
  }, []);

  const check = useCallback(async () => {
    if (!eligible || onScreenRef.current) return;
    // One check per session at a time (a new session never waits on an old one)
    if (loadingRef.current === sessionRef.current) return;
    const session = sessionRef.current;
    loadingRef.current = session;
    const isStale = () => session !== sessionRef.current;
    try {
      const list = await fetchRankInvitations();
      if (isStale()) return;
      const candidates = list.filter(
        (i) => i.shown_at == null && !handledRef.current.has(i.id),
      );
      let next: RankInvitation | null = null;
      let apps: RankApplication[] | null = null;
      if (candidates.length > 0) {
        // Only invite when the server still lets them apply
        const [rank, fetchedApps] = await Promise.all([
          fetchRank(),
          fetchRankApplications().catch(() => [] as RankApplication[]),
        ]);
        if (isStale()) return;
        apps = fetchedApps;
        const currentIndex = RANK_ORDER.indexOf(rank.profile.current_rank);
        for (const item of candidates) {
          if (handledRef.current.has(item.id)) continue;
          const canApply =
            item.rank === "affiliate"
              ? rank.can_apply_affiliate
              : rank.can_apply_ambassador;
          if (canApply) {
            next = item;
            // The member's real total, the same number My Rank shows
            const total =
              item.rank === "affiliate"
                ? rank.profile.lifetime_confirmed_points
                : rank.profile.confirmed_points;
            setInvitePoints(total > 0 ? total : null);
            break;
          }
          // Never valid again: already at that rank, or an application for
          // it is waiting / approved → close it on the server
          const permanent =
            currentIndex >= RANK_ORDER.indexOf(item.rank) ||
            apps.some(
              (a) =>
                a.rank === item.rank &&
                (a.status === "applied" || a.status === "approved"),
            );
          // Suspended or in the decline cooldown: skip for now only, so a
          // later launch can still show it
          forget(item, permanent);
        }
      }
      if (isStale() || onScreenRef.current) return;
      // Nothing to invite: look for an approval to celebrate
      if (!next && !approvalRef.current) {
        const list =
          apps ?? (await fetchRankApplications().catch(() => [] as RankApplication[]));
        if (isStale() || onScreenRef.current) return;
        const unseen = await findUnseenApproval(list, userId);
        if (isStale() || onScreenRef.current) return;
        approvedIdsRef.current = list
          .filter((a) => a.status === "approved")
          .map((a) => a.id);
        if (unseen) {
          // Refresh the cached rank so the next screen (My Rank / Affiliate
          // dashboard) never starts from the pre-approval numbers
          fetchRank().catch(() => undefined);
          setApproval(unseen);
        }
      }
      setInvitation((held) => {
        if (next) return next;
        // Keep one already put on screen once (hidden by leaving Home etc.)
        // so it comes back; drop one the server no longer offers
        return held && handledRef.current.has(held.id) ? held : null;
      });
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Rank invitations failed:", err);
    } finally {
      if (loadingRef.current === session) loadingRef.current = -1;
    }
  }, [eligible, forget, userId]);

  // Launch / sign-in / switch to customer mode
  useEffect(() => {
    if (!eligible) {
      sessionRef.current += 1;
      onScreenRef.current = false;
      setInvitation(null);
      setApproval(null);
      return;
    }
    void check();
  }, [check, eligible]);

  // Back to the front, My Rank opening, and an application sent
  useEffect(() => {
    const appSub = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    const unsubscribe = subscribeToRankSignals((signal) => {
      if (signal === "checkInvitations") {
        void check();
        return;
      }
      // rankChanged: they applied from My Rank, so a held "you can apply"
      // invitation is stale — close it on the server too
      const held = invitationRef.current;
      if (held && !onScreenRef.current) {
        forget(held, true);
        setInvitation(null);
      }
    });
    return () => {
      appSub.remove();
      unsubscribe();
    };
  }, [check, forget]);

  const wanted =
    eligible && !blocked && onHomeIndex && (invitation != null || approval != null);

  // Wait a moment after other popups / navigation settle before opening
  useEffect(() => {
    if (!wanted) {
      setSettled(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      const held = approvalRef.current;
      if (invitationRef.current || !held) {
        setSettled(true);
        return;
      }
      // My Rank may have celebrated it since (rank_approved push tap)
      void findUnseenApproval([held], userId).then((still) => {
        if (cancelled) return;
        if (still) setSettled(true);
        else setApproval(null);
      });
    }, SETTLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [wanted, userId]);

  const visible = wanted && settled;

  // Hidden while held (left Home, another popup): no longer on screen
  useEffect(() => {
    if (!visible) onScreenRef.current = false;
  }, [visible]);

  // Approval: remembered as seen once it is really on screen
  const handleApprovalShow = useCallback(() => {
    const item = approvalRef.current;
    if (!item) return;
    onScreenRef.current = true;
    void markApprovalsSeen(userId, [item.id, ...approvedIdsRef.current]);
  }, [userId]);

  const closeApproval = useCallback(
    (then?: () => void) => {
      onScreenRef.current = false;
      setApproval(null);
      then?.();
    },
    [],
  );

  // Mark shown only once the modal is really on screen
  const handleShow = useCallback(() => {
    if (!invitation) return;
    onScreenRef.current = true;
    if (handledRef.current.has(invitation.id)) return;
    handledRef.current.add(invitation.id);
    markRankInvitationShown(invitation.id).catch((err) =>
      Logger.warn("Mark invitation shown failed:", err),
    );
  }, [invitation]);

  const handleClose = useCallback(() => {
    if (!invitation) return;
    onScreenRef.current = false;
    forget(invitation, true);
    setInvitation(null);
  }, [forget, invitation]);

  const handleApply = useCallback(() => {
    if (!invitation) return;
    const rank = invitation.rank;
    onScreenRef.current = false;
    forget(invitation, false);
    setInvitation(null);
    router.push({ pathname: "/(main)/rank/apply", params: { rank } } as any);
  }, [forget, invitation, router]);

  if (!invitation) {
    if (!approval) return null;
    return (
      <RankCelebrationModal
        // New Modal per popup so onShow fires again after an invite
        key={`approved-${approval.id}`}
        visible={visible}
        mode="approved"
        rank={approval.rank}
        onPrimary={() =>
          closeApproval(() =>
            // Affiliate (p25): Go to Affiliate Dashboard; Ambassador: My Rank
            router.push(
              (approval.rank === "affiliate" ? "/(main)/affiliate" : "/(main)/rank") as any,
            ),
          )
        }
        onViewProfile={() =>
          closeApproval(() => router.push("/(main)/fanProfile" as any))
        }
        onClose={() => closeApproval()}
        onShow={handleApprovalShow}
      />
    );
  }

  return (
    <RankCelebrationModal
      key={`invite-${invitation.id}`}
      visible={visible}
      mode="invite"
      rank={invitation.rank}
      points={invitePoints}
      onPrimary={handleApply}
      onClose={handleClose}
      onShow={handleShow}
    />
  );
}
