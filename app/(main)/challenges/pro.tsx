import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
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
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { StatusPill, type PillTone } from "@/src/components/ambassador/parts";
import { useGridTileWidth } from "@/src/components/ambassador/fanParts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  fetchProChallenge,
  submitChallengeEntry,
} from "@/src/services/challengeService";
import { listMyReels } from "@/src/services/reelsService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import {
  challengeStatusLabel,
  formatChallengeTime,
} from "@/src/utils/challengeFormat";
import type {
  Challenge,
  ChallengeCategory,
  ChallengeEntry,
  ChallengeProStatus,
} from "@/src/types/challenge";
import type { OwnerReel } from "@/src/types/reels";

const REELS_PER_PAGE = 30;
/** Safety cap on how many reel pages the picker loads (30 × 10 = 300 reels) */
const MAX_REEL_PAGES = 10;
const GRID_GAP = moderateWidthScale(8);
// Screen padding + card padding on each side of the reel grid
const GRID_SIDE = moderateWidthScale(16) + moderateWidthScale(14);

type LoadError = "forbidden" | "failed" | null;

const STATUS_TONE: Record<string, PillTone> = {
  open: "success",
  entries_closed: "pending",
  voting: "gold",
  completed: "neutral",
};

const errorStatus = (err: unknown): number | undefined =>
  (err as { status?: number } | null)?.status;

/** Server text for a failed entry: field error, then message, then fallback. */
function entryErrorMessage(err: unknown, fallback: string): string {
  const fieldError =
    getApiFieldError(err, "challenge_category_id") ??
    getApiFieldError(err, "reel_id");
  if (fieldError) return fieldError;
  const body = (err as { data?: { message?: unknown } } | null)?.data;
  if (typeof body?.message === "string" && body.message.trim()) {
    return body.message;
  }
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.trim() ? message : fallback;
}

const isPassed = (iso: string | null): boolean => {
  if (!iso) return false;
  const time = new Date(iso).getTime();
  return Number.isFinite(time) && time <= Date.now();
};

/**
 * Weekly Challenge for business owners (backend Phase 6 §8–9): this week's
 * challenge, my entry, or the entry form (category → published reel →
 * confirm). Entering is only offered while the server's accepts_entries is
 * true; every time is shown in the phone's local time.
 */
export default function ProChallengeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();

  const isGuest = useAppSelector((s) => s.user.isGuest);
  const accessToken = useAppSelector((s) => s.user.accessToken);
  const userRole = useAppSelector((s) => s.user.userRole);
  // Business owners only (staff, customers and guests never call it)
  const canLoad = !isGuest && !!accessToken && userRole === "business";

  const [status, setStatus] = useState<ChallengeProStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<LoadError>(null);
  const requestRef = useRef(0);
  const hasStatusRef = useRef(false);

  // Entry form
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(
    null,
  );
  const [selectedReelId, setSelectedReelId] = useState<number | null>(null);
  const [reels, setReels] = useState<OwnerReel[]>([]);
  const [reelsLoading, setReelsLoading] = useState(false);
  const [reelsError, setReelsError] = useState(false);
  const reelsRequestRef = useRef(0);
  const reelsLoadedRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  // One confirm dialog at a time (a double tap would open two)
  const confirmOpenRef = useRef(false);
  // Challenge id an entry went through for, so a late second confirm can't
  // resubmit
  const submittedRef = useRef<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const tileWidth = useGridTileWidth(GRID_SIDE, GRID_GAP, 3);

  const load = useCallback(
    async (mode: "initial" | "refresh" | "quiet") => {
      if (!canLoad) {
        setLoading(false);
        setRefreshing(false);
        setError("forbidden");
        return;
      }
      const request = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "initial") setLoading(true);
      if (mode !== "quiet") setError(null);
      try {
        const result = await fetchProChallenge();
        if (request !== requestRef.current) return;
        setStatus(result);
        hasStatusRef.current = true;
        setError(null);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        if (errorStatus(err) === 403) {
          setStatus(null);
          hasStatusRef.current = false;
          setError("forbidden");
          return;
        }
        Logger.error("Pro challenge load failed:", err);
        // A quiet refresh keeps what is already on screen
        if (mode !== "quiet" || !hasStatusRef.current) setError("failed");
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canLoad],
  );

  // First visit loads with a spinner; coming back refreshes quietly
  useFocusEffect(
    useCallback(() => {
      void load(hasStatusRef.current ? "quiet" : "initial");
    }, [load]),
  );

  const loadReels = useCallback(async () => {
    const request = ++reelsRequestRef.current;
    setReelsLoading(true);
    setReelsError(false);
    try {
      const all: OwnerReel[] = [];
      const seen = new Set<number>();
      for (let page = 1; page <= MAX_REEL_PAGES; page++) {
        const { reels: pageReels, meta } = await listMyReels(
          page,
          "published",
          REELS_PER_PAGE,
        );
        if (request !== reelsRequestRef.current) return;
        pageReels.forEach((reel) => {
          if (reel?.id == null || seen.has(reel.id)) return;
          seen.add(reel.id);
          all.push(reel);
        });
        if (!meta?.has_more || pageReels.length === 0) break;
      }
      setReels(all);
      reelsLoadedRef.current = true;
    } catch (err) {
      if (request !== reelsRequestRef.current || isRequestCanceled(err)) return;
      Logger.error("Challenge reels load failed:", err);
      setReelsError(true);
    } finally {
      if (request === reelsRequestRef.current) setReelsLoading(false);
    }
  }, []);

  const challenge = status?.challenge ?? null;
  const myEntry = status?.my_entry ?? null;
  const showForm =
    !!challenge && !myEntry && !!status?.eligible && challenge.accepts_entries;

  // Categories that run this week (cancelled ones can't be entered)
  const openCategories = useMemo(
    () => (status?.categories ?? []).filter((c) => !c.is_cancelled),
    [status?.categories],
  );
  const selectedCategory =
    openCategories.find((c) => c.id === selectedCategoryId) ?? null;

  // The reels picker loads once the form is on screen, and again on coming
  // back from posting a reel (openPostReel marks the list stale). The focus
  // effect also re-runs while focused when showForm changes.
  useFocusEffect(
    useCallback(() => {
      if (showForm && !reelsLoadedRef.current) void loadReels();
    }, [loadReels, showForm]),
  );

  // A category that stopped running after a refresh is unselected
  useEffect(() => {
    if (selectedCategoryId != null && !selectedCategory) {
      setSelectedCategoryId(null);
      setSelectedReelId(null);
    }
  }, [selectedCategory, selectedCategoryId]);

  // Published reels in the chosen category, or posted to all categories
  const categoryReels = useMemo(() => {
    if (!selectedCategory) return [];
    const serviceCategoryId = selectedCategory.category.id;
    return reels.filter(
      (reel) =>
        (!reel.status || reel.status === "published") &&
        (reel.category == null || reel.category.id === serviceCategoryId),
    );
  }, [reels, selectedCategory]);

  // The picked reel must still be in the list for this category
  useEffect(() => {
    if (
      selectedReelId != null &&
      !categoryReels.some((reel) => reel.id === selectedReelId)
    ) {
      setSelectedReelId(null);
    }
  }, [categoryReels, selectedReelId]);

  const onRefresh = useCallback(() => {
    void load("refresh");
    if (showForm) void loadReels();
  }, [load, loadReels, showForm]);

  const openReel = useCallback(
    (reelId: number) => {
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(reelId) },
      } as any);
    },
    [router],
  );

  const openChallenge = useCallback(
    (id: number) => {
      router.push({
        pathname: "/(main)/challenges/[id]",
        params: { id: String(id) },
      } as any);
    },
    [router],
  );

  const openPostReel = useCallback(() => {
    // The reel list reloads when the owner comes back from posting one
    reelsLoadedRef.current = false;
    // Media Library → My Reels: create button with the plan / limit checks
    router.push("/(main)/aiTools/toolList" as any);
  }, [router]);

  const pickCategory = useCallback((id: number) => {
    setSelectedCategoryId(id);
    setSubmitError(null);
  }, []);

  const pickReel = useCallback((id: number) => {
    setSelectedReelId((current) => (current === id ? null : id));
    setSubmitError(null);
  }, []);

  const doSubmit = useCallback(
    async (challengeId: number, categoryId: number, reelId: number) => {
      if (submittingRef.current || submittedRef.current === challengeId) return;
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      try {
        // submitChallengeEntry emits the "entered" signal itself
        const entry = await submitChallengeEntry(challengeId, {
          challenge_category_id: categoryId,
          reel_id: reelId,
        });
        submittedRef.current = challengeId;
        // Show the entry right away; the quiet reload may fail
        setStatus((current) =>
          current ? { ...current, my_entry: entry } : current,
        );
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showBanner(t("success"), t("wcProEntrySubmitted"), "success", 3000);
        setSelectedCategoryId(null);
        setSelectedReelId(null);
        void load("quiet");
      } catch (err) {
        if (isRequestCanceled(err)) return;
        Logger.warn("Challenge entry failed:", err);
        setSubmitError(entryErrorMessage(err, t("somethingWentWrong")));
        // The server may know something newer (already entered, closed…)
        const code = errorStatus(err);
        if (code === 422 || code === 403) void load("quiet");
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [load, showBanner, t],
  );

  const confirmSubmit = useCallback(() => {
    if (confirmOpenRef.current || submittingRef.current) return;
    if (!challenge || !selectedCategory || myEntry) return;
    if (selectedReelId == null) return;
    const challengeId = challenge.id;
    const categoryId = selectedCategory.id;
    const reelId = selectedReelId;
    const closeConfirm = () => {
      confirmOpenRef.current = false;
    };
    confirmOpenRef.current = true;
    Alert.alert(
      t("wcProConfirmTitle"),
      t("wcProConfirmText"),
      [
        { text: t("cancel"), style: "cancel", onPress: closeConfirm },
        {
          text: t("wcProConfirmYes"),
          onPress: () => {
            closeConfirm();
            void doSubmit(challengeId, categoryId, reelId);
          },
        },
      ],
      { onDismiss: closeConfirm },
    );
  }, [challenge, doSubmit, myEntry, selectedCategory, selectedReelId, t]);

  // ── Full-screen states ──

  const renderState = () => {
    if (error === "forbidden") {
      return (
        <ClassStateView
          icon="storefront-outline"
          title={t("wcProOwnersOnlyTitle")}
          message={t("wcProOwnersOnlyText")}
        />
      );
    }
    if (loading && !status) {
      return <ClassStateView loading message={t("loading")} />;
    }
    if (error === "failed" && !status) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("wcProLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void load("initial")}
        />
      );
    }
    if (status && !challenge) {
      return (
        <ClassStateView
          icon="trophy-outline"
          title={t("wcProNoChallengeTitle")}
          message={t("wcProNoChallengeText")}
        />
      );
    }
    return null;
  };

  const state = renderState();

  return (
    <View style={styles.container}>
      <StackHeader title={t("wcWeeklyChallenge")} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          canLoad ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      >
        {state ?? (challenge && status ? (
          <>
            <ChallengeHeaderCard
              challenge={challenge}
              styles={styles}
              theme={theme}
              onOpen={() => openChallenge(challenge.id)}
            />

            {myEntry ? (
              <EntryCard
                entry={myEntry}
                challenge={challenge}
                categories={status.categories}
                styles={styles}
                theme={theme}
                onOpenReel={openReel}
              />
            ) : !challenge.accepts_entries ? (
              <ClosedCard challenge={challenge} styles={styles} theme={theme} />
            ) : !status.eligible ? (
              <NotEligibleCard
                styles={styles}
                theme={theme}
                onPostReel={openPostReel}
              />
            ) : (
              <View style={styles.block}>
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  {t("wcProEnterTitle")}
                </Text>
                <Text style={styles.sectionText}>{t("wcProEnterIntro")}</Text>

                {/* 1. Category */}
                <FlowCard style={styles.formCard}>
                  <Text style={styles.stepTitle} accessibilityRole="header">
                    {t("wcProStepCategory")}
                  </Text>
                  {openCategories.length === 0 ? (
                    <Text style={styles.mutedText}>{t("wcProNoCategories")}</Text>
                  ) : (
                    <View style={styles.chips}>
                      {openCategories.map((cat) => (
                        <CategoryChip
                          key={cat.id}
                          category={cat}
                          selected={cat.id === selectedCategoryId}
                          styles={styles}
                          theme={theme}
                          onPress={() => pickCategory(cat.id)}
                        />
                      ))}
                    </View>
                  )}
                </FlowCard>

                {/* 2. Reel */}
                <FlowCard style={styles.formCard}>
                  <Text style={styles.stepTitle} accessibilityRole="header">
                    {t("wcProStepReel")}
                  </Text>
                  {!selectedCategory ? (
                    <Text style={styles.mutedText}>
                      {t("wcProPickCategoryFirst")}
                    </Text>
                  ) : reelsLoading && reels.length === 0 ? (
                    <ActivityIndicator
                      style={styles.reelsLoader}
                      size="small"
                      color={theme.darkGreen}
                    />
                  ) : reelsError && reels.length === 0 ? (
                    <View style={styles.reelsEmpty}>
                      <Text style={styles.mutedText}>
                        {t("wcProReelsLoadError")}
                      </Text>
                      <FlowButton
                        compact
                        variant="outline"
                        icon="refresh"
                        label={t("retry")}
                        onPress={() => void loadReels()}
                      />
                    </View>
                  ) : categoryReels.length === 0 ? (
                    <View style={styles.reelsEmpty}>
                      <Text style={styles.mutedText}>
                        {t("wcProNoReelsInCategory")}
                      </Text>
                      <FlowButton
                        compact
                        variant="outline"
                        icon="video-call"
                        label={t("wcProPostReel")}
                        onPress={openPostReel}
                      />
                    </View>
                  ) : (
                    <>
                      <Text style={styles.mutedText}>{t("wcProReelsHint")}</Text>
                      <View style={styles.grid}>
                        {categoryReels.map((reel) => (
                          <ReelPickTile
                            key={reel.id}
                            reel={reel}
                            width={tileWidth}
                            selected={reel.id === selectedReelId}
                            styles={styles}
                            theme={theme}
                            onPress={() => pickReel(reel.id)}
                          />
                        ))}
                      </View>
                    </>
                  )}
                </FlowCard>

                {submitError ? (
                  <InfoNote
                    tone="error"
                    icon="error-outline"
                    text={submitError}
                    style={styles.errorNote}
                  />
                ) : null}

                <FlowButton
                  label={t("wcProSubmitEntry")}
                  icon="emoji-events"
                  loading={submitting}
                  disabled={!selectedCategory || selectedReelId == null}
                  onPress={confirmSubmit}
                  style={styles.submitButton}
                />
                <Text style={styles.submitNote}>{t("wcProEntryLocked")}</Text>
              </View>
            )}

            {/* A failed entry whose reload hid the form: keep the server text */}
            {submitError && !showForm ? (
              <InfoNote
                tone="error"
                icon="error-outline"
                text={submitError}
                style={styles.errorNote}
              />
            ) : null}
          </>
        ) : null)}
      </ScrollView>
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

function ChallengeHeaderCard({
  challenge,
  styles,
  theme,
  onOpen,
}: {
  challenge: Challenge;
  styles: Styles;
  theme: Theme;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const timeline = [
    { key: "entries", label: t("wcProEntriesCloseAt"), at: challenge.entries_close_at },
    { key: "voting", label: t("wcProVotingOpensAt"), at: challenge.voting_opens_at },
    { key: "votingEnd", label: t("wcProVotingClosesAt"), at: challenge.voting_closes_at },
    { key: "winners", label: t("wcProWinnersAnnounceAt"), at: challenge.winners_announce_at },
    // Sunday spotlight (QA Fix 08); dropped below when the server has no time
    { key: "spotlight", label: t("wcTimelineSpotlight"), at: challenge.spotlight_starts_at },
  ]
    .map((row) => ({ ...row, time: formatChallengeTime(row.at) }))
    .filter((row) => !!row.time);

  return (
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        <View style={styles.heroIcon}>
          <MaterialCommunityIcons
            name="trophy"
            size={iconScale(24)}
            color={theme.goldenBuy}
          />
        </View>
        <View style={styles.flex}>
          {challenge.week_number != null ? (
            <Text style={styles.heroCaption}>
              {t("wcProWeekNumber", { number: challenge.week_number })}
            </Text>
          ) : null}
          <Text style={styles.heroTitle} numberOfLines={2}>
            {challenge.title || t("wcWeeklyChallenge")}
          </Text>
        </View>
      </View>
      <StatusPill
        label={challengeStatusLabel(challenge)}
        tone={STATUS_TONE[challenge.status] ?? "neutral"}
        style={styles.heroPill}
      />
      {timeline.length > 0 ? (
        <View style={styles.timeline}>
          {timeline.map((row) => {
            const passed = isPassed(row.at);
            return (
              <View
                key={row.key}
                style={styles.timelineRow}
                accessible
                accessibilityLabel={`${row.label}, ${row.time}`}
              >
                <MaterialCommunityIcons
                  name={passed ? "check-circle" : "clock-outline"}
                  size={iconScale(15)}
                  color={passed ? theme.goldenBuy : theme.white70}
                />
                <Text style={styles.timelineLabel}>{row.label}</Text>
                <Text style={styles.timelineTime} numberOfLines={1}>
                  {row.time}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
      <FlowButton
        compact
        variant="light"
        icon="visibility"
        label={t("wcProSeeChallenge")}
        onPress={onOpen}
        style={styles.heroButton}
      />
    </View>
  );
}

function EntryCard({
  entry,
  challenge,
  categories,
  styles,
  theme,
  onOpenReel,
}: {
  entry: ChallengeEntry;
  challenge: Challenge;
  categories: ChallengeCategory[];
  styles: Styles;
  theme: Theme;
  onOpenReel: (reelId: number) => void;
}) {
  const { t } = useTranslation();
  const ownCategory =
    categories.find((c) => c.id === entry.challenge_category_id) ?? null;
  const categoryName = entry.category?.name || ownCategory?.category.name || "";
  const thumb = resolveApiImageUrl(entry.reel?.video.thumbnail_url ?? null);
  const submitted = formatChallengeTime(entry.submitted_at);
  const reelId = entry.reel?.id ?? null;
  const isWinner =
    challenge.status === "completed" &&
    categories.some((c) => c.winner?.id === entry.id);
  const cancelled = ownCategory?.is_cancelled === true;

  return (
    <View style={styles.block}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {t("wcProYourEntry")}
      </Text>
      <FlowCard style={[styles.entryCard, isWinner && styles.entryCardWinner]}>
        <View style={styles.entryRow}>
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={reelId == null}
            onPress={() => reelId != null && onOpenReel(reelId)}
            style={styles.entryThumb}
            accessibilityRole="button"
            accessibilityLabel={t("wcProWatchReel")}
          >
            {thumb ? (
              <Image
                source={{ uri: thumb }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={150}
              />
            ) : null}
            <View style={styles.playBadge}>
              <MaterialCommunityIcons
                name="play"
                size={iconScale(18)}
                color={theme.white}
              />
            </View>
          </TouchableOpacity>
          <View style={styles.entryBody}>
            {isWinner ? (
              <StatusPill label={t("wcProWinnerBadge")} tone="gold" icon="trophy" />
            ) : null}
            {categoryName ? (
              <Text style={styles.entryCategory} numberOfLines={1}>
                {categoryName}
              </Text>
            ) : null}
            {entry.reel?.caption ? (
              <Text style={styles.entryCaption} numberOfLines={3}>
                {entry.reel.caption}
              </Text>
            ) : null}
            <View style={styles.votesRow}>
              <MaterialCommunityIcons
                name="heart"
                size={iconScale(15)}
                color={theme.orangeBrown}
              />
              <Text style={styles.votesText}>
                {t("wcProEntryVotes", { count: entry.votes_count })}
              </Text>
            </View>
            {submitted ? (
              <Text style={styles.metaText}>
                {t("wcProEnteredOn", { date: submitted })}
              </Text>
            ) : null}
          </View>
        </View>
      </FlowCard>
      {isWinner ? (
        <InfoNote
          tone="warm"
          icon="emoji-events"
          title={t("wcProWinnerTitle")}
          text={t("wcProWinnerText")}
          style={styles.noteGap}
        />
      ) : null}
      {cancelled ? (
        <InfoNote
          tone="warm"
          icon="event-busy"
          title={t("wcProEntryCategoryCancelledTitle")}
          text={
            ownCategory?.cancellation_reason ||
            t("wcProEntryCategoryCancelledText")
          }
          style={styles.noteGap}
        />
      ) : null}
      <InfoNote icon="lock-outline" text={t("wcProEntryLocked")} style={styles.noteGap} />
    </View>
  );
}

function ClosedCard({
  challenge,
  styles,
  theme,
}: {
  challenge: Challenge;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  // Last week's challenge stays here until the next one starts: its winners
  // are out, so no voting / winners times (they're already past)
  const completed =
    challenge.status === "completed" || isPassed(challenge.winners_announce_at);
  // Only times still ahead are shown
  const voting =
    completed || isPassed(challenge.voting_opens_at)
      ? null
      : formatChallengeTime(challenge.voting_opens_at);
  const winners = completed
    ? null
    : formatChallengeTime(challenge.winners_announce_at);
  return (
    <FlowCard style={[styles.infoCard, styles.block]}>
      <View style={styles.infoIcon}>
        <MaterialCommunityIcons
          name={completed ? "trophy-outline" : "calendar-lock-outline"}
          size={iconScale(24)}
          color={theme.darkGreen}
        />
      </View>
      <Text style={styles.infoTitle}>
        {completed ? t("wcProCompletedTitle") : t("wcProEntriesClosedTitle")}
      </Text>
      <Text style={styles.infoText}>
        {completed ? t("wcProCompletedText") : t("wcProEntriesClosedText")}
      </Text>
      {voting ? (
        <Text style={styles.metaText}>
          {t("wcProVotingOpensLine", { time: voting })}
        </Text>
      ) : null}
      {winners ? (
        <Text style={styles.metaText}>
          {t("wcProWinnersLine", { time: winners })}
        </Text>
      ) : null}
    </FlowCard>
  );
}

function NotEligibleCard({
  styles,
  theme,
  onPostReel,
}: {
  styles: Styles;
  theme: Theme;
  onPostReel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <FlowCard style={[styles.infoCard, styles.block]}>
      <View style={styles.infoIcon}>
        <MaterialCommunityIcons
          name="storefront-outline"
          size={iconScale(24)}
          color={theme.darkGreen}
        />
      </View>
      <Text style={styles.infoTitle}>{t("wcProNotEligibleTitle")}</Text>
      <Text style={styles.infoText}>{t("wcProNotEligibleText")}</Text>
      <FlowButton
        icon="video-call"
        label={t("wcProPostReel")}
        onPress={onPostReel}
        style={styles.infoButton}
      />
    </FlowCard>
  );
}

function CategoryChip({
  category,
  selected,
  styles,
  theme,
  onPress,
}: {
  category: ChallengeCategory;
  selected: boolean;
  styles: Styles;
  theme: Theme;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const image = resolveApiImageUrl(category.category.image_url);
  const entries = t("wcProCategoryEntries", { count: category.entries_count });
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${category.category.name}, ${entries}`}
    >
      {image ? (
        <Image source={{ uri: image }} style={styles.chipImage} contentFit="cover" />
      ) : (
        <MaterialCommunityIcons
          name={selected ? "check-circle" : "shape-outline"}
          size={iconScale(18)}
          color={selected ? theme.goldenBuy : theme.darkGreen}
        />
      )}
      <View style={styles.chipBody}>
        <Text
          style={[styles.chipName, selected && styles.chipNameSelected]}
          numberOfLines={1}
        >
          {category.category.name}
        </Text>
        <Text
          style={[styles.chipCount, selected && styles.chipCountSelected]}
          numberOfLines={1}
        >
          {entries}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function ReelPickTile({
  reel,
  width,
  selected,
  styles,
  theme,
  onPress,
}: {
  reel: OwnerReel;
  width: number;
  selected: boolean;
  styles: Styles;
  theme: Theme;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const thumb = resolveApiImageUrl(reel.video?.thumbnail_url ?? null);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[
        styles.tile,
        { width, height: Math.round(width * 1.45) },
        selected && styles.tileSelected,
      ]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={reel.caption?.trim() || t("wcProReelUntitled")}
    >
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
      {selected ? (
        <View style={styles.tileCheck}>
          <MaterialCommunityIcons
            name="check"
            size={iconScale(16)}
            color={theme.darkGreen}
          />
        </View>
      ) : null}
      {reel.caption?.trim() ? (
        <View style={styles.tileCaption}>
          <Text style={styles.tileCaptionText} numberOfLines={1}>
            {reel.caption}
          </Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    flex: { flex: 1 },
    block: {
      marginTop: moderateHeightScale(18),
    },
    // ── Header card
    hero: {
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(22),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      paddingHorizontal: moderateWidthScale(18),
      paddingVertical: moderateHeightScale(18),
    },
    heroTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    heroIcon: {
      width: moderateWidthScale(46),
      height: moderateWidthScale(46),
      borderRadius: moderateWidthScale(23),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.orangeBrown30,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    heroCaption: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white70,
      textTransform: "uppercase",
      letterSpacing: 1,
    },
    heroTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroPill: {
      alignSelf: "flex-start",
      marginTop: moderateHeightScale(12),
    },
    timeline: {
      marginTop: moderateHeightScale(14),
      gap: moderateHeightScale(8),
    },
    timelineRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    timelineLabel: {
      flex: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    timelineTime: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontSemiBold,
      color: theme.white,
      fontVariant: ["tabular-nums"],
    },
    heroButton: {
      marginTop: moderateHeightScale(16),
    },
    // ── Sections
    sectionTitle: {
      marginBottom: moderateHeightScale(6),
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sectionText: {
      marginBottom: moderateHeightScale(12),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    mutedText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    metaText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    noteGap: {
      marginTop: moderateHeightScale(12),
    },
    // ── Entry card
    entryCard: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(18),
    },
    entryCardWinner: {
      borderWidth: 1.5,
      borderColor: theme.goldBorder,
      backgroundColor: theme.tileGoldCream,
    },
    entryRow: {
      flexDirection: "row",
      gap: moderateWidthScale(14),
    },
    entryThumb: {
      width: moderateWidthScale(92),
      height: moderateWidthScale(132),
      borderRadius: moderateWidthScale(12),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    playBadge: {
      width: moderateWidthScale(34),
      height: moderateWidthScale(34),
      borderRadius: moderateWidthScale(17),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen5,
    },
    entryBody: {
      flex: 1,
      gap: moderateHeightScale(6),
      alignItems: "flex-start",
    },
    entryCategory: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    entryCaption: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    votesRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    votesText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    // ── Info cards (closed / not eligible)
    infoCard: {
      padding: moderateWidthScale(18),
      borderRadius: moderateWidthScale(18),
      alignItems: "center",
      gap: moderateHeightScale(6),
    },
    infoIcon: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(26),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen07,
      marginBottom: moderateHeightScale(4),
    },
    infoTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    infoText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      textAlign: "center",
      marginBottom: moderateHeightScale(4),
    },
    infoButton: {
      alignSelf: "stretch",
      marginTop: moderateHeightScale(10),
    },
    // ── Entry form
    formCard: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(18),
      marginBottom: moderateHeightScale(12),
      gap: moderateHeightScale(10),
    },
    stepTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
    },
    chip: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      maxWidth: "100%",
    },
    chipSelected: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.goldBorder,
    },
    chipImage: {
      width: moderateWidthScale(28),
      height: moderateWidthScale(28),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.lightGreen07,
    },
    chipBody: {
      flexShrink: 1,
    },
    chipName: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontSemiBold,
      color: theme.darkGreen,
    },
    chipNameSelected: {
      color: theme.white,
    },
    chipCount: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    chipCountSelected: {
      color: theme.white70,
    },
    reelsLoader: {
      paddingVertical: moderateHeightScale(18),
    },
    reelsEmpty: {
      alignItems: "flex-start",
      gap: moderateHeightScale(10),
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: GRID_GAP,
    },
    tile: {
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: "transparent",
    },
    tileSelected: {
      borderWidth: 3,
      borderColor: theme.goldenBuy,
    },
    tileCheck: {
      position: "absolute",
      top: moderateWidthScale(6),
      right: moderateWidthScale(6),
      width: moderateWidthScale(24),
      height: moderateWidthScale(24),
      borderRadius: moderateWidthScale(12),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.goldenBuy,
    },
    tileCaption: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(4),
      backgroundColor: theme.lightGreen5,
    },
    tileCaptionText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    errorNote: {
      marginBottom: moderateHeightScale(12),
    },
    submitButton: {
      marginTop: moderateHeightScale(4),
    },
    submitNote: {
      marginTop: moderateHeightScale(8),
      textAlign: "center",
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });
