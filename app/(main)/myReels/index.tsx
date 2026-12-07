import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import {
  SegmentTabs,
  StatusPill,
  type PillTone,
} from "@/src/components/ambassador/parts";
import { ReelGridTile, useGridTileWidth } from "@/src/components/ambassador/fanParts";
import ProPickerSheet, { type PickedPro } from "@/src/components/ambassador/ProPickerSheet";
import LocalVideoPreviewModal from "@/src/components/localVideoPreviewModal";
import { InfoNote } from "@/src/components/reelFlow/flowParts";
import { useShareReelForm } from "@/src/components/ambassador/useShareReelForm";
import {
  ConsentRow,
  GreenActionButton,
  ProSelectRow,
  ReelPhotoBanner,
  ReelsPageTitle,
  UploadProgressCard,
  UploadReelTile,
  UploadToFreshPassCard,
  VideoFileRow,
} from "@/src/components/ambassador/shareReelParts";
import {
  fetchFanReels,
  fetchMyFanProfile,
  isFanProfileSetUp,
} from "@/src/services/fanProfileService";
import { LocalStorageService } from "@/src/services/storage";
import {
  fetchSentSharedReels,
  resendSharedReel,
  takeMyReelsSentTabRequest,
} from "@/src/services/sharedReelService";
import { fetchRank, getCachedRank } from "@/src/services/rankService";
import {
  deleteMemberReel,
  fetchMemberReels,
  subscribeToMemberReelSignals,
} from "@/src/services/memberReelService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { isRequestCanceled } from "@/src/services/api";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import { formatPoints, formatRankDate, rankName } from "@/src/utils/rankFormat";
import type { FeedReel } from "@/src/types/reels";
import type { RankData } from "@/src/types/rank";
import type { SharedReel, SharedReelStatus } from "@/src/types/sharedReel";
import type { MemberReel, MemberReelStatus } from "@/src/types/affiliateProgram";

type Tab = "tagged" | "sent" | "posted";
const SIDE = moderateWidthScale(16);
const GAP = moderateWidthScale(6);
const TAGGED_PER_PAGE = 12;
const SENT_PER_PAGE = 20;
const POSTED_PER_PAGE = 20;
// Re-check a processing Posted reel this often
const POSTED_POLL_MS = 8000;

const STATUS_TONE: Record<SharedReelStatus, PillTone> = {
  pending: "pending",
  accepted: "success",
  declined: "danger",
  expired: "neutral",
};

const STATUS_LABEL_KEY: Record<SharedReelStatus, string> = {
  pending: "mrSentStatusPending",
  accepted: "mrSentStatusPublished",
  declined: "mrSentStatusDeclined",
  expired: "mrSentStatusExpired",
};

const POSTED_TONE: Record<MemberReelStatus, PillTone> = {
  processing: "pending",
  published: "success",
  held: "pending",
  failed: "danger",
  removed: "neutral",
};

const POSTED_LABEL_KEY: Record<MemberReelStatus, string> = {
  processing: "mrStatusProcessing",
  published: "mrStatusPublished",
  held: "mrStatusHeld",
  failed: "mrStatusFailed",
  removed: "mrStatusRemoved",
};

/** Server's status_label when it sends one (not in the md, read defensively). */
const serverStatusLabel = (reel: MemberReel): string | null => {
  const label = (reel as unknown as { status_label?: unknown }).status_label;
  return typeof label === "string" && label.trim() ? label.trim() : null;
};

const errorMessage = (err: unknown): string | null => {
  const e = err as { data?: { message?: string }; message?: string } | null;
  return (
    getApiFieldError(err, "business_id") ||
    getApiFieldError(err, "permission_granted") ||
    e?.data?.message ||
    e?.message ||
    null
  );
};

/**
 * My Reels (Phase 9 §1/§5 + Phase 5 B2/B3): share a video with a pro, the
 * "Post a reel" lock (can_publish_reels), reels I'm tagged in, and the videos
 * I sent to pros with their status and "Send again".
 */
export default function MyReelsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;
  const tileWidth = useGridTileWidth(SIDE, GAP);
  const params = useLocalSearchParams<{ tab?: string }>();
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const signedIn = useAppSelector((state) => !!state.user.accessToken) && !isGuest;

  const [tab, setTab] = useState<Tab>(
    params.tab === "sent" ? "sent" : params.tab === "posted" ? "posted" : "tagged",
  );
  const [rank, setRank] = useState<RankData | null>(() => getCachedRank());

  // ── Tagged ──
  const [username, setUsername] = useState<string | null>(null);
  const [reels, setReels] = useState<FeedReel[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [taggedLoading, setTaggedLoading] = useState(true);
  const [taggedError, setTaggedError] = useState(false);
  const [taggedRefreshing, setTaggedRefreshing] = useState(false);
  const [taggedLoadingMore, setTaggedLoadingMore] = useState(false);
  const taggedRequestRef = useRef(0);
  const taggedMoreRef = useRef(false);
  // Page-1 load (initial / refresh) running: loadMoreTagged waits
  const taggedFirstRef = useRef(false);

  // ── Sent ──
  const [sent, setSent] = useState<SharedReel[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [sentLoading, setSentLoading] = useState(true);
  const [sentError, setSentError] = useState(false);
  const [sentRefreshing, setSentRefreshing] = useState(false);
  const [sentLoadingMore, setSentLoadingMore] = useState(false);
  const sentRequestRef = useRef(0);
  const sentMoreRef = useRef(false);
  const sentLoadedRef = useRef(false);
  // Page-1 load (initial / refresh / quiet) running: loadMoreSent waits
  const sentFirstRef = useRef(false);

  // ── Posted (own member reels, Phase 9 §7.2) ──
  const [posted, setPosted] = useState<MemberReel[]>([]);
  const [postedPage, setPostedPage] = useState(1);
  const [postedLastPage, setPostedLastPage] = useState(1);
  const [canPost, setCanPost] = useState<boolean | null>(null);
  const [postedLoading, setPostedLoading] = useState(true);
  const [postedError, setPostedError] = useState(false);
  const [postedRefreshing, setPostedRefreshing] = useState(false);
  const [postedLoadingMore, setPostedLoadingMore] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const postedRequestRef = useRef(0);
  const postedMoreRef = useRef(false);
  const postedLoadedRef = useRef(false);
  const postedFirstRef = useRef(false);
  const deletingRef = useRef(false);
  const deleteAlertRef = useRef(false);

  // ── Share a Reel With My Pro, inline (client sample, QA Fix 04) ──
  const shareForm = useShareReelForm();
  const [sharePickerVisible, setSharePickerVisible] = useState(false);
  const [sharePreviewVisible, setSharePreviewVisible] = useState(false);
  // "Reel Sent!" opens only while this screen is on top
  const focusedRef = useRef(false);
  const pendingSentRef = useRef<{ name: string } | null>(null);
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      const pending = pendingSentRef.current;
      if (pending) {
        pendingSentRef.current = null;
        router.push({
          pathname: "/(main)/shareReel",
          params: { sent: "1", sentName: pending.name, from: "myReels" },
        } as any);
      }
      return () => {
        focusedRef.current = false;
      };
    }, [router]),
  );

  // ── First feature: offer the public profile once ──
  const userId = useAppSelector((state) => state.user.id);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const [fanSetUp, setFanSetUp] = useState<boolean | null>(null);
  const [offerDismissed, setOfferDismissed] = useState<boolean | null>(null);
  const offerKey = userId != null ? `firstFeatureOffer:${userId}` : null;
  useEffect(() => {
    if (!offerKey) return;
    let active = true;
    LocalStorageService.getItem(offerKey)
      .then((value) => {
        if (active) setOfferDismissed(value === "1");
      })
      .catch(() => {
        if (active) setOfferDismissed(false);
      });
    return () => {
      active = false;
    };
  }, [offerKey]);
  const dismissOffer = useCallback(() => {
    setOfferDismissed(true);
    if (offerKey) void LocalStorageService.setItem(offerKey, "1").catch(() => {});
  }, [offerKey]);

  // ── Send again ──
  const [pickerVisible, setPickerVisible] = useState(false);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const resendItemRef = useRef<SharedReel | null>(null);
  const resendingRef = useRef(false);

  const taggedLoadedRef = useRef(false);
  const loadTagged = useCallback(async (mode: "initial" | "refresh" | "quiet") => {
    const request = ++taggedRequestRef.current;
    taggedFirstRef.current = true;
    if (mode === "refresh") setTaggedRefreshing(true);
    else if (mode === "initial") setTaggedLoading(true);
    if (mode !== "quiet") setTaggedError(false);
    try {
      const profile = await fetchMyFanProfile();
      if (request !== taggedRequestRef.current) return;
      void isFanProfileSetUp(profile, userIdRef.current).then((ok) => {
        if (request === taggedRequestRef.current) setFanSetUp(ok);
      });
      const name = profile.username?.trim() || null;
      setUsername(name);
      if (!name) {
        setReels([]);
        setCursor(null);
        setHasMore(false);
        return;
      }
      const result = await fetchFanReels(name, null, TAGGED_PER_PAGE);
      if (request !== taggedRequestRef.current) return;
      // The member's own posted reels live in Posted, not Tagged
      setReels(result.reels.filter((r) => r.posted_by_member !== true));
      setCursor(result.meta.next_cursor ?? null);
      setHasMore(result.meta.has_more && !!result.meta.next_cursor);
      taggedLoadedRef.current = true;
    } catch (err) {
      if (request !== taggedRequestRef.current || isRequestCanceled(err)) return;
      Logger.error("My tagged reels failed:", err);
      // A quiet refresh keeps what is already on screen
      if (mode !== "quiet") setTaggedError(true);
    } finally {
      if (request === taggedRequestRef.current) {
        taggedFirstRef.current = false;
        setTaggedLoading(false);
        setTaggedRefreshing(false);
      }
    }
  }, []);

  const loadMoreTagged = useCallback(async () => {
    if (
      !username ||
      !hasMore ||
      !cursor ||
      taggedMoreRef.current ||
      taggedFirstRef.current
    )
      return;
    const request = taggedRequestRef.current;
    taggedMoreRef.current = true;
    setTaggedLoadingMore(true);
    try {
      const result = await fetchFanReels(username, cursor, TAGGED_PER_PAGE);
      if (request !== taggedRequestRef.current) return;
      setReels((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [
          ...prev,
          ...result.reels.filter(
            (r) => r.posted_by_member !== true && !seen.has(r.id),
          ),
        ];
      });
      setCursor(result.meta.next_cursor ?? null);
      setHasMore(result.meta.has_more && !!result.meta.next_cursor);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("My tagged reels next page failed:", err);
    } finally {
      taggedMoreRef.current = false;
      setTaggedLoadingMore(false);
    }
  }, [cursor, hasMore, username]);

  const loadSent = useCallback(async (mode: "initial" | "refresh" | "quiet") => {
    const request = ++sentRequestRef.current;
    sentFirstRef.current = true;
    if (mode === "refresh") setSentRefreshing(true);
    else if (mode === "initial") setSentLoading(true);
    setSentError(false);
    try {
      const result = await fetchSentSharedReels(1, SENT_PER_PAGE);
      if (request !== sentRequestRef.current) return;
      setSent(result.items);
      setPage(1);
      setLastPage(result.meta.last_page);
      setPendingCount(result.pendingCount);
      sentLoadedRef.current = true;
    } catch (err) {
      if (request !== sentRequestRef.current || isRequestCanceled(err)) return;
      // A quiet refresh keeps what is on screen
      if (mode === "quiet" && sentLoadedRef.current) {
        Logger.warn("Sent videos refresh failed:", err);
      } else {
        Logger.error("Sent videos failed:", err);
        setSentError(true);
      }
    } finally {
      if (request === sentRequestRef.current) {
        sentFirstRef.current = false;
        setSentLoading(false);
        setSentRefreshing(false);
      }
    }
  }, []);

  const loadMoreSent = useCallback(async () => {
    if (
      sentMoreRef.current ||
      sentFirstRef.current ||
      sentLoading ||
      page >= lastPage
    )
      return;
    const request = sentRequestRef.current;
    sentMoreRef.current = true;
    setSentLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchSentSharedReels(next, SENT_PER_PAGE);
      if (request !== sentRequestRef.current) return;
      setSent((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...result.items.filter((r) => !seen.has(r.id))];
      });
      setPage(next);
      setLastPage(result.meta.last_page);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Sent videos next page failed:", err);
    } finally {
      sentMoreRef.current = false;
      setSentLoadingMore(false);
    }
  }, [lastPage, page, sentLoading]);

  const loadPosted = useCallback(async (mode: "initial" | "refresh" | "quiet") => {
    const request = ++postedRequestRef.current;
    postedFirstRef.current = true;
    if (mode === "refresh") setPostedRefreshing(true);
    else if (mode === "initial") setPostedLoading(true);
    if (mode !== "quiet") setPostedError(false);
    try {
      const result = await fetchMemberReels(1, POSTED_PER_PAGE);
      if (request !== postedRequestRef.current) return;
      setPosted(result.reels);
      setPostedPage(1);
      setPostedLastPage(result.pagination.last_page);
      setCanPost(result.can_post);
      setPostedError(false);
      postedLoadedRef.current = true;
    } catch (err) {
      if (request !== postedRequestRef.current || isRequestCanceled(err)) return;
      if (mode === "quiet" && postedLoadedRef.current) {
        Logger.warn("Posted reels refresh failed:", err);
      } else {
        Logger.error("Posted reels failed:", err);
        setPostedError(true);
      }
    } finally {
      if (request === postedRequestRef.current) {
        postedFirstRef.current = false;
        setPostedLoading(false);
        setPostedRefreshing(false);
      }
    }
  }, []);

  const loadMorePosted = useCallback(async () => {
    if (
      postedMoreRef.current ||
      postedFirstRef.current ||
      postedLoading ||
      postedPage >= postedLastPage
    )
      return;
    const request = postedRequestRef.current;
    postedMoreRef.current = true;
    setPostedLoadingMore(true);
    try {
      const next = postedPage + 1;
      const result = await fetchMemberReels(next, POSTED_PER_PAGE);
      if (request !== postedRequestRef.current) return;
      setPosted((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...result.reels.filter((r) => !seen.has(r.id))];
      });
      setPostedPage(next);
      setPostedLastPage(result.pagination.last_page);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Posted reels next page failed:", err);
    } finally {
      postedMoreRef.current = false;
      setPostedLoadingMore(false);
    }
  }, [postedLastPage, postedLoading, postedPage]);

  // A reel posted from the Post screen: show it in Posted
  useEffect(
    () =>
      subscribeToMemberReelSignals((signal) => {
        if (signal !== "posted") return;
        setTab("posted");
        void loadPosted(postedLoadedRef.current ? "quiet" : "initial");
      }),
    [loadPosted],
  );

  useEffect(() => {
    if (signedIn) void loadTagged("initial");
  }, [loadTagged, signedIn]);

  // Sent list + the Post-a-reel lock come back fresh on every visit
  useFocusEffect(
    useCallback(() => {
      if (!signedIn) return;
      // Back from Share a Reel's "View my reels": show what was just sent
      if (takeMyReelsSentTabRequest()) setTab("sent");
      void loadSent(sentLoadedRef.current ? "quiet" : "initial");
      // Posted list + can_post (a processing reel may have gone live since)
      void loadPosted(postedLoadedRef.current ? "quiet" : "initial");
      // A pro may have posted one of their videos since: refresh Tagged too
      if (taggedLoadedRef.current) void loadTagged("quiet");
      fetchRank()
        .then((data) => setRank(data))
        .catch((err) => {
          if (!isRequestCanceled(err)) Logger.warn("Rank for My Reels failed:", err);
        });
    }, [loadPosted, loadSent, loadTagged, signedIn]),
  );

  // §7.1: re-check a reel still processing until its status changes
  // (only while this screen is focused on the Posted tab)
  const hasProcessing =
    tab === "posted" && posted.some((r) => r.status === "processing");
  useFocusEffect(
    useCallback(() => {
      if (!signedIn || !hasProcessing) return;
      const timer = setTimeout(() => void loadPosted("quiet"), POSTED_POLL_MS);
      return () => clearTimeout(timer);
    }, [hasProcessing, loadPosted, posted, signedIn]),
  );

  const openReel = useCallback(
    (reelId: number) => {
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(reelId) },
      } as any);
    },
    [router],
  );

  const doResend = useCallback(
    async (item: SharedReel, pro: PickedPro) => {
      if (resendingRef.current) return;
      resendingRef.current = true;
      setResendingId(item.id);
      try {
        await resendSharedReel(item.id, pro.id);
        showBannerRef.current(
          t("srResentTitle"),
          pro.title ? t("srResentText", { name: pro.title }) : t("srResentTextNoName"),
          "success",
        );
        void loadSent("quiet");
      } catch (err) {
        Logger.warn("Send again failed:", err);
        showBannerRef.current(
          t("srResendFailed"),
          errorMessage(err) || t("somethingWentWrong"),
          "error",
        );
      } finally {
        resendingRef.current = false;
        setResendingId(null);
      }
    },
    [loadSent, t],
  );

  const startResend = useCallback((item: SharedReel) => {
    if (resendingRef.current) return;
    resendItemRef.current = item;
    setPickerVisible(true);
  }, []);

  const onProPicked = useCallback(
    (pro: PickedPro) => {
      const item = resendItemRef.current;
      if (!item) return;
      const name = pro.title || t("srYourPro");
      // Wait for the sheet to close: iOS drops an alert shown over a closing modal
      setTimeout(() => {
        Alert.alert(
          t("srResendConfirmTitle", { name }),
          pro.title
            ? t("srPermissionText", { name: pro.title })
            : t("srPermissionTextNoName"),
          [
            { text: t("cancel"), style: "cancel" },
            { text: t("srResendConfirmButton"), onPress: () => void doResend(item, pro) },
          ],
        );
      }, 400);
    },
    [doResend, t],
  );

  const openPostReel = useCallback(() => {
    router.push({
      pathname: "/(main)/memberReels/post",
      params: { from: "myReels" },
    } as any);
  }, [router]);

  const doDelete = useCallback(
    async (reel: MemberReel) => {
      if (deletingRef.current) return;
      deletingRef.current = true;
      setDeletingId(reel.id);
      try {
        await deleteMemberReel(reel.id);
        setPosted((prev) => prev.filter((r) => r.id !== reel.id));
        showBannerRef.current(t("mrDeletedTitle"), t("mrDeletedText"), "success");
      } catch (err) {
        Logger.warn("Delete member reel failed:", err);
        // Already gone: drop it from the list too
        if ((err as { status?: number } | null)?.status === 404) {
          setPosted((prev) => prev.filter((r) => r.id !== reel.id));
        }
        showBannerRef.current(
          t("mrDeleteFailed"),
          errorMessage(err) || t("somethingWentWrong"),
          "error",
        );
      } finally {
        deletingRef.current = false;
        setDeletingId(null);
      }
    },
    [t],
  );

  const confirmDelete = useCallback(
    (reel: MemberReel) => {
      if (deletingRef.current || deleteAlertRef.current) return;
      deleteAlertRef.current = true;
      const done = () => {
        deleteAlertRef.current = false;
      };
      Alert.alert(
        t("mrDeleteConfirmTitle"),
        t("mrDeleteConfirmText"),
        [
          { text: t("cancel"), style: "cancel", onPress: done },
          {
            text: t("delete"),
            style: "destructive",
            onPress: () => {
              done();
              void doDelete(reel);
            },
          },
        ],
        { onDismiss: done },
      );
    },
    [doDelete, t],
  );

  if (!signedIn) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("myReels")} />
        <ClassStateView icon="lock-closed-outline" title={t("srSignInNeeded")} />
      </View>
    );
  }

  // can_post from GET /api/member-reels matches rank can_publish_reels
  const canPublish = canPost ?? rank?.profile.can_publish_reels === true;
  const lockKnown = canPost != null || rank != null;
  const suspended = rank?.profile.is_suspended === true;

  const openSentConfirmation = (proName: string) => {
    router.push({
      pathname: "/(main)/shareReel",
      params: { sent: "1", sentName: proName, from: "myReels" },
    } as any);
  };
  const shareName = shareForm.pro?.title || null;
  const shareVideo = shareForm.video;
  const sendInline = async () => {
    const proName = shareForm.pro?.title ?? "";
    const ok = await shareForm.send();
    if (!ok) return;
    shareForm.reset();
    setTab("sent");
    void loadSent("quiet");
    // Moved to another screen during the upload: confirm when back here
    if (focusedRef.current) openSentConfirmation(proName);
    else pendingSentRef.current = { name: proName };
  };
  const changeShareVideo = () => {
    Alert.alert(t("srChangeVideo"), undefined, [
      { text: t("srChooseFromPhone"), onPress: () => void shareForm.takeVideo("device") },
      { text: t("srRecordVideo"), onPress: () => void shareForm.takeVideo("camera") },
      { text: t("cancel"), style: "cancel" },
    ]);
  };
  const ambassadorPoints = rank ? formatPoints(rank.thresholds.ambassador) : null;
  // Featured once but no public profile yet: the server's `is_first_feature`
  // (first video a pro posted); older videos send false, so an accepted
  // video or a tagged reel still counts
  const showFeatureOffer =
    fanSetUp === false &&
    offerDismissed === false &&
    (sent.some((s) => s.is_first_feature || s.status === "accepted") ||
      reels.length > 0);

  const header = (
    <View style={styles.header}>
      <ReelsPageTitle title={t("mrReelsTitle")} sub={t("mrReelsSub")} />

      {showFeatureOffer ? (
        <View style={styles.offerCard}>
          <View style={styles.offerTop}>
            <MaterialCommunityIcons
              name="star-circle"
              size={iconScale(30)}
              color={theme.goldBorder}
            />
            <View style={styles.flex}>
              <Text style={styles.offerTitle}>{t("mrFeatureOfferTitle")}</Text>
              <Text style={styles.offerText}>{t("mrFeatureOfferText")}</Text>
            </View>
          </View>
          <View style={styles.offerActions}>
            <FlowButton
              compact
              label={t("pdSetUpPublicProfile")}
              icon="public"
              onPress={() => {
                dismissOffer();
                router.push({
                  pathname: "/(main)/fanProfile/setup",
                  params: { mode: "setup" },
                } as any);
              }}
              style={styles.flex}
            />
            <FlowButton
              compact
              variant="text"
              label={t("mrFeatureOfferLater")}
              onPress={dismissOffer}
            />
          </View>
        </View>
      ) : null}

      {/* ── Share a Reel With My Pro (inline, open to every member) ── */}
      <View style={styles.shareCard}>
        <ReelPhotoBanner variant="share" earnPoints={shareForm.earnPoints} />
        <View style={styles.shareBody}>
          {shareVideo ? (
            <>
              <VideoFileRow
                video={shareVideo}
                thumbUri={shareForm.thumbUri}
                onPreview={() => setSharePreviewVisible(true)}
                onRemove={shareForm.removeVideo}
                onChange={changeShareVideo}
                disabled={shareForm.sending}
              />
              <ProSelectRow
                variant="compact"
                pro={shareForm.pro}
                onPress={() => setSharePickerVisible(true)}
                disabled={shareForm.sending}
              />
              <ConsentRow
                checked={shareForm.permission}
                onToggle={shareForm.togglePermission}
                proName={shareName}
                disabled={shareForm.sending}
              />
            </>
          ) : (
            <View style={styles.shareRow}>
              <UploadReelTile
                maxSeconds={shareForm.maxSeconds}
                onPress={() => void shareForm.takeVideo("device")}
                disabled={shareForm.sending}
              />
              <ProSelectRow
                variant="compact"
                pro={shareForm.pro}
                onPress={() => setSharePickerVisible(true)}
                disabled={shareForm.sending}
              />
            </View>
          )}
          {shareForm.formError ? (
            <InfoNote tone="error" icon="error-outline" text={shareForm.formError} />
          ) : null}
          {shareForm.sending ? (
            <UploadProgressCard
              percent={Math.round(Math.max(0, Math.min(1, shareForm.progress)) * 100)}
              phase={shareForm.phase}
              onCancel={shareForm.cancelUpload}
            />
          ) : (
            <GreenActionButton
              label={t("srSendToMyPro")}
              icon="send-outline"
              disabled={!shareForm.canSend}
              onPress={() => void sendInline()}
            />
          )}
        </View>
      </View>

      {/* ── Upload Reel to FreshPass: locked until Ambassador approval ── */}
      {lockKnown ? (
        <UploadToFreshPassCard
          locked={!canPublish}
          text={
            canPublish
              ? t("mrPostReelReadyText")
              : suspended
                ? rank?.profile.suspension_reason || t("mrPostReelSuspended")
                : t("mrUploadLockedText")
          }
          pillText={
            canPublish
              ? t("mrPostReelButton")
              : ambassadorPoints
                ? t("mrUnlockAtAmbassador", {
                    rank: rankName("ambassador"),
                    points: ambassadorPoints,
                  })
                : t("rankLockPostActive")
          }
          onPress={canPublish ? openPostReel : () => router.push("/(main)/rank" as any)}
          style={styles.lockCard}
        />
      ) : null}

      <SegmentTabs<Tab>
        tabs={[
          { key: "tagged", label: t("mrTabTagged") },
          {
            key: "sent",
            label: t("mrTabSent"),
            count: pendingCount != null && pendingCount > 0 ? pendingCount : null,
          },
          { key: "posted", label: t("mrTabPosted") },
        ]}
        value={tab}
        onChange={setTab}
        style={styles.tabs}
      />
      {tab === "posted" && canPublish ? (
        <FlowButton
          label={t("mrPostReelButton")}
          icon="add"
          onPress={openPostReel}
          style={styles.postButton}
        />
      ) : null}
    </View>
  );

  const listPadding = {
    paddingHorizontal: SIDE,
    paddingBottom: insets.bottom + moderateHeightScale(24),
  };

  if (tab === "tagged") {
    return (
      <View style={styles.container}>
        <StackHeader title={t("myReels")} />
        <FlatList
          key="tagged"
          data={taggedLoading || taggedError ? [] : reels}
          keyExtractor={(item) => String(item.id)}
          numColumns={3}
          columnWrapperStyle={styles.column}
          renderItem={({ item }) => (
            <ReelGridTile reel={item} width={tileWidth} onPress={() => openReel(item.id)} />
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={
            taggedLoading ? (
              <ClassStateView loading message={t("loading")} style={styles.state} />
            ) : taggedError ? (
              <ClassStateView
                icon="cloud-offline-outline"
                title={t("mrTaggedLoadError")}
                actionLabel={t("retry")}
                actionIcon="refresh"
                onAction={() => void loadTagged("initial")}
                style={styles.state}
              />
            ) : (
              <ClassStateView
                icon="videocam-outline"
                title={t("mrTaggedEmptyTitle")}
                message={t("mrTaggedEmptyText")}
                style={styles.state}
              />
            )
          }
          ListFooterComponent={
            taggedLoadingMore ? (
              <ActivityIndicator style={styles.footer} size="small" color={theme.darkGreen} />
            ) : null
          }
          contentContainerStyle={listPadding}
          onEndReached={() => void loadMoreTagged()}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={taggedRefreshing}
              onRefresh={() => void loadTagged("refresh")}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          }
          showsVerticalScrollIndicator={false}
        />
        <ProPickerSheet
          visible={sharePickerVisible}
          onClose={() => setSharePickerVisible(false)}
          onSelect={shareForm.setPro}
        />
        <LocalVideoPreviewModal
          visible={sharePreviewVisible}
          uri={shareForm.video?.uri ?? null}
          onClose={() => setSharePreviewVisible(false)}
        />
      </View>
    );
  }

  if (tab === "posted") {
    return (
      <View style={styles.container}>
        <StackHeader title={t("myReels")} />
        <FlatList
          key="posted"
          data={postedLoading || postedError ? [] : posted}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <PostedReelCard
              reel={item}
              styles={styles}
              theme={theme}
              deleting={deletingId === item.id}
              deleteDisabled={deletingId != null}
              onOpen={openReel}
              onDelete={confirmDelete}
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListHeaderComponent={header}
          ListEmptyComponent={
            postedLoading ? (
              <ClassStateView loading message={t("loading")} style={styles.state} />
            ) : postedError ? (
              <ClassStateView
                icon="cloud-offline-outline"
                title={t("mrPostedLoadError")}
                actionLabel={t("retry")}
                actionIcon="refresh"
                onAction={() => void loadPosted("initial")}
                style={styles.state}
              />
            ) : (
              <ClassStateView
                icon="film-outline"
                title={t("mrPostedEmptyTitle")}
                message={
                  canPublish ? t("mrPostedEmptyText") : t("mrPostedEmptyLockedText")
                }
                style={styles.state}
              />
            )
          }
          ListFooterComponent={
            postedLoadingMore ? (
              <ActivityIndicator style={styles.footer} size="small" color={theme.darkGreen} />
            ) : null
          }
          contentContainerStyle={listPadding}
          onEndReached={() => void loadMorePosted()}
          onEndReachedThreshold={0.4}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={postedRefreshing}
              onRefresh={() => void loadPosted("refresh")}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          }
          showsVerticalScrollIndicator={false}
        />
        <ProPickerSheet
          visible={sharePickerVisible}
          onClose={() => setSharePickerVisible(false)}
          onSelect={shareForm.setPro}
        />
        <LocalVideoPreviewModal
          visible={sharePreviewVisible}
          uri={shareForm.video?.uri ?? null}
          onClose={() => setSharePreviewVisible(false)}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StackHeader title={t("myReels")} />
      <FlatList
        key="sent"
        data={sentLoading || sentError ? [] : sent}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <SentVideoCard
            item={item}
            styles={styles}
            theme={theme}
            resending={resendingId === item.id}
            resendDisabled={resendingId != null}
            onViewReel={openReel}
            onResend={startResend}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          sentLoading ? (
            <ClassStateView loading message={t("loading")} style={styles.state} />
          ) : sentError ? (
            <ClassStateView
              icon="cloud-offline-outline"
              title={t("mrSentLoadError")}
              actionLabel={t("retry")}
              actionIcon="refresh"
              onAction={() => void loadSent("initial")}
              style={styles.state}
            />
          ) : (
            <ClassStateView
              icon="paper-plane-outline"
              title={t("mrSentEmptyTitle")}
              message={t("mrSentEmptyText")}
              style={styles.state}
            />
          )
        }
        ListFooterComponent={
          sentLoadingMore ? (
            <ActivityIndicator style={styles.footer} size="small" color={theme.darkGreen} />
          ) : null
        }
        contentContainerStyle={listPadding}
        onEndReached={() => void loadMoreSent()}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={sentRefreshing}
            onRefresh={() => void loadSent("refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      />
      <ProPickerSheet
        visible={sharePickerVisible}
        onClose={() => setSharePickerVisible(false)}
        onSelect={shareForm.setPro}
      />
      <LocalVideoPreviewModal
        visible={sharePreviewVisible}
        uri={shareForm.video?.uri ?? null}
        onClose={() => setSharePreviewVisible(false)}
      />
      <ProPickerSheet
        visible={pickerVisible}
        title={t("mrResendPickTitle")}
        onClose={() => setPickerVisible(false)}
        onSelect={onProPicked}
      />
    </View>
  );
}

/** One video sent to a pro: status, dates, reason, View reel / Send again. */
const SentVideoCard = React.memo(function SentVideoCard({
  item,
  styles,
  theme,
  resending,
  resendDisabled,
  onViewReel,
  onResend,
}: {
  item: SharedReel;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
  resending: boolean;
  resendDisabled: boolean;
  onViewReel: (reelId: number) => void;
  onResend: (item: SharedReel) => void;
}) {
  const { t } = useTranslation();
  const thumb = resolveApiImageUrl(item.video.thumbnail_url);
  const businessImage = resolveApiImageUrl(item.business?.image_url ?? null);
  const sentDate = formatRankDate(item.sent_at);
  const expiresDate = formatRankDate(item.expires_at);
  const canView = item.status === "accepted" && item.reel_id != null;

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.thumb}>
          {thumb ? (
            <Image
              source={{ uri: thumb }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
            />
          ) : (
            <MaterialCommunityIcons
              name="movie-open-outline"
              size={iconScale(24)}
              color={theme.white70}
            />
          )}
        </View>
        <View style={styles.cardBody}>
          <View style={styles.bizRow}>
            <View style={styles.bizAvatar}>
              {businessImage ? (
                <Image
                  source={{ uri: businessImage }}
                  style={styles.bizAvatarImage}
                  contentFit="cover"
                  transition={120}
                />
              ) : (
                <MaterialCommunityIcons
                  name="storefront-outline"
                  size={iconScale(14)}
                  color={theme.darkGreen}
                />
              )}
            </View>
            <Text style={styles.bizName} numberOfLines={1}>
              {item.business?.title || t("srYourPro")}
            </Text>
          </View>
          <StatusPill label={t(STATUS_LABEL_KEY[item.status])} tone={STATUS_TONE[item.status]} />
          {sentDate ? (
            <Text style={styles.metaText}>{t("mrSentOn", { date: sentDate })}</Text>
          ) : null}
          {item.status === "pending" && expiresDate ? (
            <Text style={styles.metaText}>{t("mrWaitingUntil", { date: expiresDate })}</Text>
          ) : null}
          {!item.video.is_ready ? (
            <View style={styles.processingRow}>
              <ActivityIndicator size="small" color={theme.orangeBrownText} />
              <Text style={styles.processingText}>{t("mrProcessing")}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {item.status === "declined" && item.decline_reason ? (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonLabel}>{t("mrDeclineReason")}</Text>
          <Text style={styles.reasonText}>{item.decline_reason}</Text>
        </View>
      ) : null}

      {canView || item.can_resend ? (
        <View style={styles.actions}>
          {canView ? (
            <FlowButton
              compact
              label={t("mrViewReel")}
              icon="play-circle-outline"
              onPress={() => onViewReel(item.reel_id as number)}
              singleLine
              style={styles.actionButton}
            />
          ) : null}
          {item.can_resend ? (
            <FlowButton
              compact
              variant="outline"
              label={t("mrSendAgain")}
              icon="replay"
              loading={resending}
              disabled={resendDisabled}
              onPress={() => onResend(item)}
              singleLine
              style={styles.actionButton}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

/** One reel I posted: thumbnail, caption, kind, status, Delete / open. */
const PostedReelCard = React.memo(function PostedReelCard({
  reel,
  styles,
  theme,
  deleting,
  deleteDisabled,
  onOpen,
  onDelete,
}: {
  reel: MemberReel;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
  deleting: boolean;
  deleteDisabled: boolean;
  onOpen: (reelId: number) => void;
  onDelete: (reel: MemberReel) => void;
}) {
  const { t } = useTranslation();
  const thumb = resolveApiImageUrl(reel.video?.thumbnail_url ?? null);
  const published = reel.status === "published";
  const statusLabel = serverStatusLabel(reel) ?? t(POSTED_LABEL_KEY[reel.status]);
  const kindLabel =
    reel.type === "product"
      ? t("mrKindProduct")
      : reel.type === "look"
        ? t("mrKindLook")
        : null;
  const postedDate = formatRankDate(reel.published_at);
  const businessTitle = reel.business?.title?.trim() || null;

  const thumbBody = (
    <>
      {thumb ? (
        <Image
          source={{ uri: thumb }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <MaterialCommunityIcons
          name="movie-open-outline"
          size={iconScale(24)}
          color={theme.white70}
        />
      )}
      {published ? (
        <View style={styles.playBadge}>
          <MaterialCommunityIcons name="play" size={iconScale(18)} color={theme.white} />
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        {published ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => onOpen(reel.id)}
            style={styles.thumb}
            accessibilityRole="button"
            accessibilityLabel={t("mrViewReel")}
          >
            {thumbBody}
          </TouchableOpacity>
        ) : (
          <View style={styles.thumb}>{thumbBody}</View>
        )}
        <View style={styles.cardBody}>
          <View style={styles.pillRow}>
            <StatusPill label={statusLabel} tone={POSTED_TONE[reel.status]} />
            {kindLabel ? (
              <StatusPill
                label={kindLabel}
                tone="gold"
                icon={reel.type === "product" ? "shopping-outline" : "face-man-shimmer-outline"}
              />
            ) : null}
          </View>
          {reel.caption ? (
            <Text style={styles.captionText} numberOfLines={2}>
              {reel.caption}
            </Text>
          ) : null}
          {businessTitle ? (
            <Text style={styles.metaText} numberOfLines={1}>
              {t("mrPostedWith", { name: businessTitle })}
            </Text>
          ) : null}
          {published && postedDate ? (
            <Text style={styles.metaText}>{t("mrPostedOn", { date: postedDate })}</Text>
          ) : null}
          {reel.status === "processing" ? (
            <View style={styles.processingRow}>
              <ActivityIndicator size="small" color={theme.orangeBrownText} />
              <Text style={styles.processingText}>{t("mrPostedProcessingShort")}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {reel.status === "failed" ? (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonLabel}>{t("mrFailedHint")}</Text>
          {reel.video_failure_reason ? (
            <Text style={styles.reasonText}>{reel.video_failure_reason}</Text>
          ) : null}
        </View>
      ) : reel.status === "removed" ? (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonText}>{t("mrRemovedHint")}</Text>
        </View>
      ) : reel.status === "held" ? (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonText}>{t("mrHeldHint")}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {published ? (
          <FlowButton
            compact
            label={t("mrViewReel")}
            icon="play-circle-outline"
            onPress={() => onOpen(reel.id)}
            singleLine
            style={styles.actionButton}
          />
        ) : null}
        <FlowButton
          compact
          variant="outline"
          danger
          label={t("delete")}
          icon="delete-outline"
          loading={deleting}
          disabled={deleteDisabled}
          onPress={() => onDelete(reel)}
          singleLine
          style={styles.actionButton}
        />
      </View>
    </View>
  );
});

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    flex: { flex: 1 },
    header: {
      paddingTop: moderateHeightScale(16),
      paddingBottom: moderateHeightScale(12),
    },
    shareCard: {
      marginTop: moderateHeightScale(14),
      borderRadius: moderateWidthScale(20),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      overflow: "hidden",
    },
    shareBody: {
      padding: moderateWidthScale(10),
      gap: moderateHeightScale(10),
    },
    shareRow: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: moderateWidthScale(10),
    },
    offerCard: {
      marginTop: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      backgroundColor: theme.tileGoldCream,
      padding: moderateWidthScale(14),
      gap: moderateHeightScale(10),
    },
    offerTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    offerTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    offerText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    offerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    hero: {
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(20),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      padding: moderateWidthScale(16),
      gap: moderateHeightScale(14),
    },
    heroTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
    },
    heroIcon: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(26),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.orangeBrown30,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    heroTitle: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroText: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    heroEarn: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
    },
    lockCard: {
      marginTop: moderateHeightScale(14),
    },
    tabs: {
      marginTop: moderateHeightScale(18),
    },
    postButton: {
      marginTop: moderateHeightScale(14),
    },
    pillRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(6),
    },
    captionText: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    playBadge: {
      width: moderateWidthScale(32),
      height: moderateWidthScale(32),
      borderRadius: moderateWidthScale(16),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    column: {
      gap: GAP,
      marginBottom: GAP,
    },
    state: {
      paddingTop: moderateHeightScale(28),
    },
    footer: {
      paddingVertical: moderateHeightScale(16),
    },
    separator: {
      height: moderateHeightScale(12),
    },
    card: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      padding: moderateWidthScale(12),
      gap: moderateHeightScale(12),
    },
    cardTop: {
      flexDirection: "row",
      gap: moderateWidthScale(12),
    },
    thumb: {
      width: moderateWidthScale(72),
      aspectRatio: 9 / 16,
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    cardBody: {
      flex: 1,
      gap: moderateHeightScale(6),
    },
    bizRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    bizAvatar: {
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(13),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.goldBorder,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    bizAvatarImage: {
      width: "100%",
      height: "100%",
    },
    bizName: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    metaText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    processingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    processingText: {
      flex: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.orangeBrownText,
    },
    reasonBox: {
      backgroundColor: theme.lightRed,
      borderColor: theme.lightRedBorder,
      borderWidth: 1,
      borderRadius: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
      gap: moderateHeightScale(2),
    },
    reasonLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.red,
    },
    reasonText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    actions: {
      flexDirection: "row",
      gap: moderateWidthScale(10),
    },
    actionButton: {
      flex: 1,
    },
  });
