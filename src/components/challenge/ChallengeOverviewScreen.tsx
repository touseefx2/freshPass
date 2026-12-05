import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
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
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import {
  FeatureRow,
  StatusPill,
  formatCount,
  type PillTone,
} from "@/src/components/ambassador/parts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { setGuestModeModalVisible } from "@/src/state/slices/generalSlice";
import {
  fetchChallenge,
  fetchChallengeWinners,
  fetchCurrentChallenge,
  fetchSpotlight,
  getChallengeStep,
  getMyVote,
  subscribeToChallengeSignals,
} from "@/src/services/challengeService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import {
  challengeStatusLabel,
  formatChallengeDay,
  formatChallengeTime,
} from "@/src/utils/challengeFormat";
import type {
  Challenge,
  ChallengeCategory,
  ChallengeEntry,
  ChallengeOverview,
} from "@/src/types/challenge";

type Styles = ReturnType<typeof createStyles>;

const STATUS_TONE: Record<string, PillTone> = {
  open: "success",
  entries_closed: "pending",
  voting: "gold",
  completed: "neutral",
};

const errorStatus = (err: unknown): number | undefined => {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
};

/** "Week 2", or "Week of Sun, Dec 6" when the server sends no number. */
function weekLabel(
  challenge: Challenge,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (challenge.week_number != null) {
    return t("wcWeekNumber", { n: challenge.week_number });
  }
  const day = formatChallengeDay(challenge.week_start_date);
  return day ? t("wcWeekOf", { date: day }) : "";
}

/**
 * Weekly Challenge overview (Phase 6 member side §1, §2, §5, §6): hero,
 * timeline in local time, spotlight, categories with my votes and winners,
 * past challenges link. `challengeId` undefined → this week's challenge.
 */
export default function ChallengeOverviewScreen({
  challengeId,
}: {
  challengeId?: number;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;

  const isGuest = useAppSelector((s) => s.user.isGuest);
  const hasToken = useAppSelector((s) => !!s.user.accessToken);
  const signedIn = hasToken && !isGuest;
  const isCurrent = challengeId === undefined;
  const invalidId =
    challengeId !== undefined && !(Number.isFinite(challengeId) && challengeId > 0);

  const [overview, setOverview] = useState<ChallengeOverview | null>(null);
  const [spotlight, setSpotlight] = useState<ChallengeEntry[]>([]);
  const [fallbackWinners, setFallbackWinners] = useState<{
    id: number;
    winners: ChallengeEntry[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"failed" | "notFound" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Clock read at each load (a plain Date.now() in render is cached by the
  // React Compiler, so the spotlight row would never flip to done)
  const [loadedAt, setLoadedAt] = useState(() => Date.now());

  const requestRef = useRef(0);
  const overviewRef = useRef<ChallengeOverview | null>(null);
  overviewRef.current = overview;
  /** Challenge id whose winners list was already asked for */
  const winnersTriedRef = useRef<number | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh" | "quiet") => {
      if (!signedIn) {
        setLoading(false);
        return;
      }
      if (invalidId) {
        setLoading(false);
        setError("notFound");
        return;
      }
      const request = ++requestRef.current;
      if (mode === "refresh") {
        setRefreshing(true);
        winnersTriedRef.current = null;
      } else if (mode === "initial") {
        setLoading(true);
      }
      try {
        const [data, spot] = await Promise.all([
          challengeId === undefined
            ? fetchCurrentChallenge()
            : fetchChallenge(challengeId),
          challengeId === undefined
            ? fetchSpotlight().catch((err) => {
                if (!isRequestCanceled(err)) Logger.warn("Spotlight failed:", err);
                return null;
              })
            : Promise.resolve(null),
        ]);
        if (request !== requestRef.current) return;
        setOverview(data);
        setLoadedAt(Date.now());
        if (spot) setSpotlight(spot);
        setError(null);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        if (challengeId !== undefined && errorStatus(err) === 404) {
          setOverview(null);
          setError("notFound");
          return;
        }
        Logger.error("Challenge load failed:", err);
        if (overviewRef.current && mode !== "initial") {
          showBannerRef.current(
            t("wcLoadError"),
            (err as Error)?.message || t("somethingWentWrong"),
            "error",
          );
        } else {
          setError("failed");
        }
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [challengeId, invalidId, signedIn, t],
  );

  // First load on focus, then a quiet refresh on every return
  useFocusEffect(
    useCallback(() => {
      void load(overviewRef.current ? "quiet" : "initial");
    }, [load]),
  );

  // A vote on the category screen → fresh counts and ticks here
  useEffect(
    () => subscribeToChallengeSignals(() => void load("quiet")),
    [load],
  );

  // Completed but no winner on the categories: ask the winners list once
  useEffect(() => {
    const challenge = overview?.challenge;
    if (!signedIn || !challenge || getChallengeStep(challenge) !== 3) return;
    if (overview.categories.some((cat) => cat.winner)) return;
    if (winnersTriedRef.current === challenge.id) return;
    winnersTriedRef.current = challenge.id;
    const id = challenge.id;
    fetchChallengeWinners(id)
      .then((result) => setFallbackWinners({ id, winners: result.winners }))
      .catch((err) => {
        if (errorStatus(err) !== 404 && !isRequestCanceled(err)) {
          Logger.warn("Challenge winners failed:", err);
        }
      });
  }, [overview, signedIn]);

  const openReel = useCallback(
    (entry: ChallengeEntry) => {
      if (!entry.reel) return;
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(entry.reel.id) },
      } as any);
    },
    [router],
  );

  const openCategory = useCallback(
    (challenge: Challenge, cat: ChallengeCategory, votedEntryId: number | null) => {
      router.push({
        pathname: "/(main)/challenges/category",
        params: {
          categoryId: String(cat.id),
          challengeId: String(challenge.id),
          name: cat.category.name,
          acceptsVotes: challenge.accepts_votes ? "1" : "0",
          votedEntryId: votedEntryId != null ? String(votedEntryId) : "",
          votingOpensAt: challenge.voting_opens_at ?? "",
        },
      } as any);
    },
    [router],
  );

  const openPast = useCallback(() => {
    router.push("/(main)/challenges/past" as any);
  }, [router]);

  // ── States without a challenge ──
  if (!signedIn) {
    return (
      <ClassStateView
        icon="trophy-outline"
        title={t("wcGuestTitle")}
        message={t("wcGuestText")}
        actionLabel={t("signIn")}
        actionIcon="log-in-outline"
        onAction={() => dispatch(setGuestModeModalVisible(true))}
      />
    );
  }
  if (error === "notFound") {
    return (
      <ClassStateView
        icon="search-outline"
        title={t("wcNotFoundTitle")}
        message={t("wcNotFoundText")}
        actionLabel={t("wcSeeThisWeek")}
        actionIcon="trophy-outline"
        onAction={() => router.replace("/(main)/challenges" as any)}
      />
    );
  }
  if (!overview) {
    if (loading || !error) return <ClassStateView loading message={t("loading")} />;
    return (
      <ClassStateView
        icon="cloud-offline-outline"
        title={t("wcLoadError")}
        actionLabel={t("retry")}
        actionIcon="refresh"
        onAction={() => void load("initial")}
      />
    );
  }

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => void load("refresh")}
      tintColor={theme.darkGreen}
      colors={[theme.darkGreen]}
    />
  );

  const challenge = overview.challenge;
  if (!challenge) {
    return (
      <ScrollView
        contentContainerStyle={styles.emptyContent}
        refreshControl={refreshControl}
        keyboardShouldPersistTaps="handled"
      >
        <ClassStateView
          icon="trophy-outline"
          title={t("wcEmptyTitle")}
          message={t("wcEmptyText")}
        />
      </ScrollView>
    );
  }

  const step = getChallengeStep(challenge);
  const anyWinner = overview.categories.some((cat) => cat.winner);
  const extraWinners =
    !anyWinner && fallbackWinners?.id === challenge.id
      ? fallbackWinners.winners
      : [];

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + moderateHeightScale(28) },
      ]}
      refreshControl={refreshControl}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <HeroCard challenge={challenge} step={step} styles={styles} theme={theme} />

      <Timeline
        challenge={challenge}
        step={step}
        now={loadedAt}
        styles={styles}
        theme={theme}
      />

      {isCurrent && spotlight.length > 0 ? (
        <>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("wcSpotlightTitle")}
          </Text>
          <Text style={styles.sectionText}>{t("wcSpotlightText")}</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.spotlightRow}
            style={styles.spotlightScroll}
            keyboardShouldPersistTaps="handled"
          >
            {spotlight.map((entry) => (
              <SpotlightCard
                key={entry.id}
                entry={entry}
                styles={styles}
                theme={theme}
                onPress={openReel}
              />
            ))}
          </ScrollView>
        </>
      ) : null}

      <Text style={styles.sectionTitle} accessibilityRole="header">
        {t("wcCategoriesTitle")}
      </Text>
      {overview.categories.length > 0 ? (
        <View style={styles.list}>
          {overview.categories.map((cat) => {
            const voted = getMyVote(overview.my_votes, cat.id);
            return (
              <CategoryCard
                key={cat.id}
                category={cat}
                challenge={challenge}
                votedEntryId={voted}
                styles={styles}
                theme={theme}
                onPress={() => openCategory(challenge, cat, voted)}
                onOpenReel={openReel}
              />
            );
          })}
        </View>
      ) : (
        <InfoNote icon="hourglass-empty" text={t("wcNoCategories")} />
      )}

      {extraWinners.length > 0 ? (
        <>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("wcWinnersTitle")}
          </Text>
          <View style={styles.list}>
            {extraWinners.map((entry) => (
              <FlowCard key={entry.id} style={styles.card}>
                <WinnerRow
                  entry={entry}
                  styles={styles}
                  theme={theme}
                  onOpenReel={openReel}
                  showCategory
                />
              </FlowCard>
            ))}
          </View>
        </>
      ) : null}

      <InfoNote
        icon="stars"
        text={t("wcVoteRankPointsNote")}
        style={styles.block}
      />

      <FeatureRow
        icon="history"
        title={t("wcPastTitle")}
        text={t("wcPastLinkText")}
        onPress={openPast}
        style={styles.block}
      />
    </ScrollView>
  );
}

// ── Hero ──

function HeroCard({
  challenge,
  step,
  styles,
  theme,
}: {
  challenge: Challenge;
  step: number;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  // Customers vote, pros enter (QA Fix 08)
  const isCustomer = useAppSelector((st) => st.user.userRole === "customer");
  const week = weekLabel(challenge, t);
  const statusLabel = challengeStatusLabel(challenge);
  const votingOpens = formatChallengeTime(challenge.voting_opens_at);
  const votingCloses = formatChallengeTime(challenge.voting_closes_at);
  const winnersAt = formatChallengeTime(challenge.winners_announce_at);

  let nowText: string;
  let nowSub: string | null = null;
  if (challenge.accepts_votes) {
    nowText = isCustomer ? t("wcNowVoting") : t("wcNowVotingPro");
    nowSub = votingCloses ? t("wcVotingClosesAt", { time: votingCloses }) : null;
  } else if (challenge.accepts_entries) {
    nowText = votingOpens
      ? t("wcNowEntering", { time: votingOpens })
      : t("wcNowEnteringNoTime");
  } else if (step === 1) {
    nowText = votingOpens
      ? t("wcVotingOpensAt", { time: votingOpens })
      : t("wcVotingOpensSoon");
  } else if (step >= 3) {
    nowText = t("wcNowWinners");
  } else {
    nowText = winnersAt
      ? t("wcNowVotingClosed", { time: winnersAt })
      : t("wcNowVotingClosedNoTime");
  }

  const entries = t("wcEntriesCount", {
    count: challenge.entries_count,
    value: formatCount(challenge.entries_count),
  });
  const votes = t("wcVotesCount", {
    count: challenge.votes_count,
    value: formatCount(challenge.votes_count),
  });

  return (
    <View
      style={styles.hero}
      accessible
      accessibilityLabel={[challenge.title, week, statusLabel, entries, votes, nowText, nowSub]
        .filter(Boolean)
        .join(", ")}
    >
      <View style={styles.heroTop}>
        <View style={styles.heroIcon}>
          <MaterialCommunityIcons
            name="trophy"
            size={iconScale(24)}
            color={theme.goldenBuy}
          />
        </View>
        <View style={styles.flex}>
          {week ? <Text style={styles.heroCaption}>{week}</Text> : null}
          <Text style={styles.heroTitle}>
            {challenge.title || t("wcTitle")}
          </Text>
        </View>
      </View>
      {statusLabel ? (
        <StatusPill
          label={statusLabel}
          tone={STATUS_TONE[challenge.status] ?? "neutral"}
          style={styles.heroPill}
        />
      ) : null}

      <View style={styles.heroStats}>
        <View style={styles.heroStat}>
          <Text style={styles.heroStatValue}>
            {formatCount(challenge.entries_count)}
          </Text>
          <Text style={styles.heroStatLabel}>
            {t("wcEntriesLabel", { count: challenge.entries_count })}
          </Text>
        </View>
        <View style={styles.heroDivider} />
        <View style={styles.heroStat}>
          <Text style={styles.heroStatValue}>
            {formatCount(challenge.votes_count)}
          </Text>
          <Text style={styles.heroStatLabel}>
            {t("wcVotesLabel", { count: challenge.votes_count })}
          </Text>
        </View>
      </View>

      <View style={styles.heroNow}>
        <MaterialCommunityIcons
          name={
            challenge.accepts_votes
              ? "vote-outline"
              : step >= 3
                ? "crown-outline"
                : "clock-outline"
          }
          size={iconScale(18)}
          color={theme.goldenBuy}
        />
        <View style={styles.flex}>
          <Text style={styles.heroNowText}>{nowText}</Text>
          {nowSub ? <Text style={styles.heroNowSub}>{nowSub}</Text> : null}
        </View>
      </View>
    </View>
  );
}

// ── Timeline ──

function Timeline({
  challenge,
  step,
  now,
  styles,
  theme,
}: {
  challenge: Challenge;
  step: number;
  /** When the data was loaded (refreshed on focus / pull / vote) */
  now: number;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  // Voting status but no longer taking votes (8-9 PM gap): voting has
  // closed, winners are next
  const effStep = step === 2 && !challenge.accepts_votes ? 3 : step;
  const rows: { key: string; label: string; iso: string | null }[] = [
    { key: "entries", label: t("wcTimelineEntriesClose"), iso: challenge.entries_close_at },
    { key: "opens", label: t("wcTimelineVotingOpens"), iso: challenge.voting_opens_at },
    { key: "closes", label: t("wcTimelineVotingCloses"), iso: challenge.voting_closes_at },
    { key: "winners", label: t("wcTimelineWinners"), iso: challenge.winners_announce_at },
  ];
  // Sunday spotlight (QA Fix 08), when the server has a time for it
  const spotlightAt = challenge.spotlight_starts_at;
  const spotlightTime = spotlightAt ? new Date(spotlightAt).getTime() : NaN;
  const spotlightStarted = Number.isFinite(spotlightTime) && now >= spotlightTime;
  if (spotlightAt) {
    rows.push({ key: "spotlight", label: t("wcTimelineSpotlight"), iso: spotlightAt });
  }

  return (
    <>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {t("wcTimelineTitle")}
      </Text>
      <FlowCard style={styles.timelineCard}>
        {rows.map((row, index) => {
          // Completed: every step done, the winners included; the spotlight
          // is next until it starts
          const isSpotlight = row.key === "spotlight";
          const done = isSpotlight
            ? step >= 3 && spotlightStarted
            : effStep > index || (step >= 3 && index === 3);
          const current = isSpotlight ? step >= 3 && !spotlightStarted : !done && effStep === index;
          const last = index === rows.length - 1;
          const time = formatChallengeTime(row.iso) || t("wcTimeTbc");
          return (
            <View
              key={row.key}
              style={styles.stepRow}
              accessible
              accessibilityLabel={[
                row.label,
                time,
                done ? t("wcStepDone") : current ? t("wcStepNext") : null,
              ]
                .filter(Boolean)
                .join(", ")}
            >
              <View style={styles.stepRail}>
                <View
                  style={[
                    styles.stepDot,
                    done && styles.stepDotDone,
                    current && styles.stepDotCurrent,
                  ]}
                >
                  {done ? (
                    <MaterialCommunityIcons
                      name="check"
                      size={iconScale(14)}
                      color={theme.white}
                    />
                  ) : current ? (
                    <View style={styles.stepDotInner} />
                  ) : null}
                </View>
                {!last ? (
                  <View style={[styles.stepLine, done && styles.stepLineDone]} />
                ) : null}
              </View>
              <View style={[styles.stepBody, !last && styles.stepBodyGap]}>
                <View style={styles.stepTitleRow}>
                  <Text
                    style={[
                      styles.stepTitle,
                      !done && !current && styles.stepTitleMuted,
                    ]}
                  >
                    {row.label}
                  </Text>
                  {current ? (
                    <StatusPill label={t("wcStepNext")} tone="gold" />
                  ) : null}
                </View>
                <Text style={styles.stepTime}>{time}</Text>
              </View>
            </View>
          );
        })}
        <Text style={styles.localNote}>{t("wcTimesLocalNote")}</Text>
      </FlowCard>
    </>
  );
}

// ── Spotlight ──

function SpotlightCard({
  entry,
  styles,
  theme,
  onPress,
}: {
  entry: ChallengeEntry;
  styles: Styles;
  theme: Theme;
  onPress: (entry: ChallengeEntry) => void;
}) {
  const { t } = useTranslation();
  const thumb = resolveApiImageUrl(entry.reel?.video.thumbnail_url ?? null);
  const votes = t("wcVotesCount", {
    count: entry.votes_count,
    value: formatCount(entry.votes_count),
  });
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onPress(entry)}
      disabled={!entry.reel}
      style={styles.spotCard}
      accessibilityRole="button"
      accessibilityLabel={[
        t("wcWinner"),
        entry.category?.name,
        entry.business?.title,
        votes,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint={t("wcWatchReelHint")}
    >
      <View style={styles.spotThumb}>
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : null}
        <View style={styles.spotCrown}>
          <MaterialCommunityIcons
            name="crown"
            size={iconScale(14)}
            color={theme.darkGreen}
          />
        </View>
        <View style={styles.playBadge}>
          <MaterialCommunityIcons name="play" size={iconScale(18)} color={theme.white} />
        </View>
      </View>
      <View style={styles.spotBody}>
        {entry.category?.name ? (
          <Text style={styles.spotCategory} numberOfLines={1}>
            {entry.category.name}
          </Text>
        ) : null}
        <Text style={styles.spotBusiness} numberOfLines={1}>
          {entry.business?.title ?? ""}
        </Text>
        <Text style={styles.spotVotes} numberOfLines={1}>
          {votes}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

// ── Categories ──

function CategoryCard({
  category,
  challenge,
  votedEntryId,
  styles,
  theme,
  onPress,
  onOpenReel,
}: {
  category: ChallengeCategory;
  challenge: Challenge;
  votedEntryId: number | null;
  styles: Styles;
  theme: Theme;
  onPress: () => void;
  onOpenReel: (entry: ChallengeEntry) => void;
}) {
  const { t } = useTranslation();
  const cancelled = category.is_cancelled;
  const image = resolveApiImageUrl(category.category.image_url);
  const name = category.category.name || t("wcCategoryFallback");
  const entries = t("wcEntriesCount", {
    count: category.entries_count,
    value: formatCount(category.entries_count),
  });
  const votes = t("wcVotesCount", {
    count: category.votes_count,
    value: formatCount(category.votes_count),
  });
  const needsMore =
    !cancelled &&
    challenge.status === "open" &&
    category.minimum_entries > 0 &&
    category.entries_count < category.minimum_entries;
  const cancelText = category.cancellation_reason || t("wcCategoryNotRunning");

  const body = (
    <>
      <View style={styles.catRow}>
        <View style={[styles.catImage, cancelled && styles.muted]}>
          {image ? (
            <Image
              source={{ uri: image }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
            />
          ) : (
            <MaterialCommunityIcons
              name="content-cut"
              size={iconScale(20)}
              color={theme.buttonBack}
            />
          )}
        </View>
        <View style={styles.flex}>
          <Text
            style={[styles.catName, cancelled && styles.catNameMuted]}
            numberOfLines={1}
          >
            {name}
          </Text>
          <Text style={styles.catMeta} numberOfLines={1}>
            {cancelled ? cancelText : `${entries} · ${votes}`}
          </Text>
        </View>
        {cancelled ? (
          <StatusPill
            label={t("wcCategoryCancelled")}
            tone="neutral"
            icon="close-circle-outline"
          />
        ) : votedEntryId != null ? (
          <StatusPill label={t("wcYouVoted")} tone="success" icon="check-circle" />
        ) : null}
        {!cancelled ? (
          <MaterialCommunityIcons
            name="chevron-right"
            size={iconScale(22)}
            color={theme.lightGreen}
          />
        ) : null}
      </View>
      {needsMore ? (
        <Text style={styles.catHint}>
          {t("wcCategoryNeedsEntries", { count: category.minimum_entries })}
        </Text>
      ) : null}
      {!cancelled && category.winner ? (
        <View style={styles.winnerWrap}>
          <WinnerRow
            entry={category.winner}
            styles={styles}
            theme={theme}
            onOpenReel={onOpenReel}
          />
        </View>
      ) : null}
    </>
  );

  if (cancelled) {
    return (
      <View
        style={[styles.card, styles.cardBase, styles.cardCancelled]}
        accessible
        accessibilityLabel={[name, t("wcCategoryCancelled"), cancelText].join(", ")}
      >
        {body}
      </View>
    );
  }
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[styles.card, styles.cardBase]}
      accessibilityRole="button"
      accessibilityLabel={[
        name,
        entries,
        votes,
        votedEntryId != null ? t("wcYouVoted") : null,
        category.winner?.business?.title
          ? t("wcWinnerIs", { name: category.winner.business.title })
          : null,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint={t("wcOpenCategoryHint")}
    >
      {body}
    </TouchableOpacity>
  );
}

function WinnerRow({
  entry,
  styles,
  theme,
  onOpenReel,
  showCategory = false,
}: {
  entry: ChallengeEntry;
  styles: Styles;
  theme: Theme;
  onOpenReel: (entry: ChallengeEntry) => void;
  showCategory?: boolean;
}) {
  const { t } = useTranslation();
  const thumb = resolveApiImageUrl(entry.reel?.video.thumbnail_url ?? null);
  const votes = t("wcVotesCount", {
    count: entry.votes_count,
    value: formatCount(entry.votes_count),
  });
  return (
    <View style={styles.winnerRow}>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => onOpenReel(entry)}
        disabled={!entry.reel}
        style={styles.winnerThumb}
        accessibilityRole="button"
        accessibilityLabel={t("wcWatchWinnerReel", {
          name: entry.business?.title ?? "",
        })}
      >
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : null}
        <View style={styles.playBadgeSmall}>
          <MaterialCommunityIcons name="play" size={iconScale(14)} color={theme.white} />
        </View>
      </TouchableOpacity>
      <View style={styles.flex}>
        <View style={styles.winnerLabelRow}>
          <MaterialCommunityIcons
            name="crown"
            size={iconScale(16)}
            color={theme.goldTextDark}
          />
          <Text style={styles.winnerLabel}>
            {showCategory && entry.category?.name
              ? t("wcWinnerOf", { name: entry.category.name })
              : t("wcWinner")}
          </Text>
        </View>
        <Text style={styles.winnerName} numberOfLines={1}>
          {entry.business?.title ?? ""}
        </Text>
        <Text style={styles.winnerVotes}>{votes}</Text>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    content: {
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    emptyContent: {
      flexGrow: 1,
    },
    flex: { flex: 1 },
    block: {
      marginTop: moderateHeightScale(16),
    },
    muted: {
      opacity: 0.5,
    },
    list: {
      gap: moderateHeightScale(10),
    },
    sectionTitle: {
      marginTop: moderateHeightScale(24),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sectionText: {
      marginTop: -moderateHeightScale(6),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    // Hero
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
      width: moderateWidthScale(48),
      height: moderateWidthScale(48),
      borderRadius: moderateWidthScale(24),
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
      marginTop: moderateHeightScale(12),
    },
    heroStats: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: moderateHeightScale(16),
      backgroundColor: theme.white15,
      borderRadius: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
    },
    heroStat: {
      flex: 1,
      alignItems: "center",
      gap: moderateHeightScale(2),
    },
    heroDivider: {
      width: 1,
      alignSelf: "stretch",
      backgroundColor: theme.white15,
    },
    heroStatValue: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
      fontVariant: ["tabular-nums"],
    },
    heroStatLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white85,
    },
    heroNow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(14),
    },
    heroNowText: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroNowSub: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    // Timeline
    timelineCard: {
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(16),
      borderRadius: moderateWidthScale(18),
    },
    stepRow: {
      flexDirection: "row",
      gap: moderateWidthScale(12),
    },
    stepRail: {
      alignItems: "center",
    },
    stepDot: {
      width: moderateWidthScale(24),
      height: moderateWidthScale(24),
      borderRadius: moderateWidthScale(12),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen07,
      borderWidth: 1,
      borderColor: theme.lightGreen015,
    },
    stepDotDone: {
      backgroundColor: theme.buttonBack,
      borderColor: theme.buttonBack,
    },
    stepDotCurrent: {
      backgroundColor: theme.tileGoldCream,
      borderColor: theme.goldBorder,
      borderWidth: 2,
    },
    stepDotInner: {
      width: moderateWidthScale(8),
      height: moderateWidthScale(8),
      borderRadius: moderateWidthScale(4),
      backgroundColor: theme.orangeBrown,
    },
    stepLine: {
      flex: 1,
      width: 2,
      minHeight: moderateHeightScale(14),
      backgroundColor: theme.lightGreen015,
      marginVertical: moderateHeightScale(3),
    },
    stepLineDone: {
      backgroundColor: theme.buttonBack,
    },
    stepBody: {
      flex: 1,
      paddingTop: moderateHeightScale(1),
      gap: moderateHeightScale(2),
    },
    stepBodyGap: {
      paddingBottom: moderateHeightScale(14),
    },
    stepTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
    },
    stepTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    stepTitleMuted: {
      color: theme.lightGreen,
    },
    stepTime: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    localNote: {
      marginTop: moderateHeightScale(12),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    // Spotlight
    spotlightScroll: {
      marginHorizontal: -moderateWidthScale(16),
    },
    spotlightRow: {
      paddingHorizontal: moderateWidthScale(16),
      gap: moderateWidthScale(12),
    },
    spotCard: {
      width: moderateWidthScale(150),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      overflow: "hidden",
    },
    spotThumb: {
      width: "100%",
      height: moderateWidthScale(190),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    spotCrown: {
      position: "absolute",
      top: moderateHeightScale(8),
      left: moderateWidthScale(8),
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(13),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.goldenBuy,
    },
    playBadge: {
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(18),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.darkGreen,
      borderWidth: 1,
      borderColor: theme.white50,
    },
    spotBody: {
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(10),
      gap: moderateHeightScale(2),
    },
    spotCategory: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    spotBusiness: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    spotVotes: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    // Categories
    card: {
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
    },
    cardBase: {
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderNormal,
      minHeight: heightScale(64),
    },
    cardCancelled: {
      backgroundColor: theme.surfaceRaised,
    },
    catRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    catImage: {
      width: moderateWidthScale(46),
      height: moderateWidthScale(46),
      borderRadius: moderateWidthScale(12),
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
    },
    catName: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    catNameMuted: {
      color: theme.lightGreen,
    },
    catMeta: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    catHint: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.orangeBrownText,
    },
    winnerWrap: {
      marginTop: moderateHeightScale(12),
      paddingTop: moderateHeightScale(12),
      borderTopWidth: 1,
      borderTopColor: theme.borderNormal,
    },
    winnerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    winnerThumb: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(68),
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.darkGreen,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    playBadgeSmall: {
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(13),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.darkGreen,
    },
    winnerLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
    },
    winnerLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    winnerName: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    winnerVotes: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
  });
