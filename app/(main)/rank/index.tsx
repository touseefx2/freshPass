import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import {
  FeatureRow,
  PointsProgress,
  RANK_ICON,
  RankBadge,
  StatusPill,
  type CommunityIcon,
} from "@/src/components/ambassador/parts";
import RankCelebrationModal from "@/src/components/ambassador/RankCelebrationModal";
import {
  emitRankSignal,
  fetchRank,
  fetchRankApplications,
  getCachedRank,
  getRankProgress,
  subscribeToRankSignals,
} from "@/src/services/rankService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import {
  RANK_ORDER,
  formatPoints,
  formatRankDate,
  rankName,
} from "@/src/utils/rankFormat";
import type {
  ApplyRank,
  RankApplication,
  RankData,
  RankValue,
} from "@/src/types/rank";

/**
 * Features this build already has a screen for. The rest show a "Coming
 * soon" pill until their milestone lands (client asked for lock / Coming
 * Soon on anything not open yet, Phase 9 §5).
 */
const FEATURE_ROUTES: Partial<Record<FeatureKey, string>> = {
  challenge: "/(main)/challenges",
  shareReel: "/(main)/shareReel",
  shareLinks: "/(main)/shareLinks",
  postReel: "/(main)/memberReels/post",
  affiliate: "/(main)/affiliate",
};

type FeatureKey =
  | "challenge"
  | "shareReel"
  | "postReel"
  | "affiliate"
  | "shareLinks";

/**
 * My Rank (Phase 3 + Phase 9 §4/§5): rank, rank points toward the next rank,
 * apply, journey, program features with their locks, how to earn, and the
 * application history. Every number and lock comes from GET /api/rank.
 */
export default function MyRankScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { focus, celebrate } = useLocalSearchParams<{
    focus?: string;
    celebrate?: string;
  }>();

  const [rank, setRank] = useState<RankData | null>(() => getCachedRank());
  const [applications, setApplications] = useState<RankApplication[]>([]);
  const [loading, setLoading] = useState(rank == null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [celebrateVisible, setCelebrateVisible] = useState(false);
  // True once this screen has its own fresh answer (not the cached one)
  const [freshLoaded, setFreshLoaded] = useState(false);

  const requestRef = useRef(0);
  const scrollRef = useRef<ScrollView>(null);
  const applicationsYRef = useRef<number | null>(null);
  const focusedRef = useRef(false);
  const celebratedRef = useRef(false);

  const load = useCallback(async (mode: "initial" | "refresh" | "quiet") => {
    const request = ++requestRef.current;
    if (mode === "refresh") setRefreshing(true);
    else if (mode === "initial") setLoading(true);
    setError(false);
    try {
      const [rankData, apps] = await Promise.all([
        fetchRank(),
        fetchRankApplications().catch((err) => {
          Logger.warn("Rank applications failed:", err);
          return null;
        }),
      ]);
      if (request !== requestRef.current) return;
      setRank(rankData);
      setFreshLoaded(true);
      if (apps) setApplications(apps);
    } catch (err) {
      if (request !== requestRef.current || isRequestCanceled(err)) return;
      Logger.error("Rank load failed:", err);
      setError(true);
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // Fresh numbers on every visit; also look for a celebration popup
  useFocusEffect(
    useCallback(() => {
      void load(getCachedRank() ? "quiet" : "initial");
      emitRankSignal("checkInvitations");
    }, [load]),
  );

  useEffect(
    () =>
      subscribeToRankSignals((signal) => {
        if (signal === "rankChanged") void load("quiet");
      }),
    [load],
  );

  // rank_approved push: "You're now an Ambassador" once, from fresh data
  // only (the cache can still hold the old rank)
  useEffect(() => {
    if (celebrate !== "1" || celebratedRef.current || !rank || !freshLoaded) {
      return;
    }
    if (rank.profile.current_rank === "member") return;
    celebratedRef.current = true;
    setCelebrateVisible(true);
  }, [celebrate, freshLoaded, rank]);

  // rank_declined push: jump to the application history
  const scrollToApplications = useCallback(() => {
    if (focus !== "applications" || focusedRef.current) return;
    const y = applicationsYRef.current;
    if (y == null || applications.length === 0) return;
    focusedRef.current = true;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
  }, [applications.length, focus]);

  useEffect(() => {
    scrollToApplications();
  }, [scrollToApplications]);

  const goApply = useCallback(
    (target: ApplyRank) => {
      router.push({
        pathname: "/(main)/rank/apply",
        params: { rank: target, from: "myRank" },
      } as any);
    },
    [router],
  );

  if (!rank) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("rankMyRank")} />
        {loading || !error ? (
          <ClassStateView loading message={t("loading")} />
        ) : (
          <ClassStateView
            icon="cloud-offline-outline"
            title={t("rankLoadError")}
            actionLabel={t("retry")}
            actionIcon="refresh"
            onAction={() => void load("initial")}
          />
        )}
      </View>
    );
  }

  const { profile, thresholds } = rank;
  const progress = getRankProgress(rank);
  const currentIndex = RANK_ORDER.indexOf(profile.current_rank);
  const pendingApplication = applications.find((a) => a.status === "applied");
  const applyTarget: ApplyRank | null = rank.can_apply_affiliate
    ? "affiliate"
    : rank.can_apply_ambassador
      ? "ambassador"
      : null;

  const pointsLeft = Math.max(0, progress.target - progress.current);
  const nextName = progress.next ? rankName(progress.next) : null;

  const suspendedUntil = formatRankDate(profile.suspension_expires_at);

  // ── Locks (Phase 9 §5): only the two server flags, never the rank name
  const affiliateLockText =
    profile.current_rank === "member"
      ? t("rankLockAffiliateMember", {
          ambassador: formatPoints(thresholds.ambassador),
          affiliate: formatPoints(thresholds.affiliate),
        })
      : profile.current_rank === "ambassador" && !profile.is_suspended
        ? t("rankLockPointsLeft", { points: formatPoints(pointsLeft) })
        : t("rankLockAffiliateActive");
  const postLockText =
    profile.current_rank === "member"
      ? t("rankLockPostMember", { points: formatPoints(thresholds.ambassador) })
      : t("rankLockPostActive");

  const features: {
    key: FeatureKey;
    icon: CommunityIcon;
    title: string;
    text: string;
    locked: boolean;
  }[] = [
    {
      key: "challenge",
      icon: "trophy-outline",
      title: t("rankFeatureChallenge"),
      text: t("rankFeatureChallengeText"),
      locked: false,
    },
    {
      key: "shareReel",
      icon: "video-plus-outline",
      title: t("rankFeatureShareReel"),
      text: t("rankFeatureShareReelText"),
      locked: false,
    },
    {
      key: "postReel",
      icon: "movie-open-plus-outline",
      title: t("rankFeaturePostReel"),
      text: profile.can_publish_reels ? t("rankFeaturePostReelText") : postLockText,
      locked: !profile.can_publish_reels,
    },
    {
      key: "affiliate",
      icon: "cash-multiple",
      title: t("rankFeatureAffiliate"),
      text: profile.can_promote_products
        ? t("rankFeatureAffiliateText")
        : affiliateLockText,
      locked: !profile.can_promote_products,
    },
    {
      key: "shareLinks",
      icon: "link-variant",
      title: t("rankFeatureShareLinks"),
      text: t("rankFeatureShareLinksText"),
      locked: false,
    },
  ];

  const heroA11y = [
    t("rankYourRank"),
    profile.current_rank_label,
    t("rankPointsCount", { points: formatPoints(profile.confirmed_points) }),
    progress.next
      ? t("rankPointsToNext", {
          points: formatPoints(pointsLeft),
          rank: nextName,
        })
      : t("rankTopReached"),
  ].join(", ");

  return (
    <View style={styles.container}>
      <StackHeader title={t("rankMyRank")} />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* ── Hero ── */}
        <View style={styles.hero} accessible accessibilityLabel={heroA11y}>
          <View style={styles.heroTop}>
            <View style={styles.heroIcon}>
              <MaterialCommunityIcons
                name={RANK_ICON[profile.current_rank]}
                size={iconScale(26)}
                color={theme.goldenBuy}
              />
            </View>
            <View style={styles.heroTitleBlock}>
              <Text style={styles.heroCaption}>{t("rankYourRank")}</Text>
              <Text style={styles.heroRank} numberOfLines={1}>
                {profile.current_rank_label}
              </Text>
            </View>
            {profile.is_suspended ? (
              <StatusPill
                label={t("rankSuspended")}
                tone="danger"
                icon="pause-circle-outline"
              />
            ) : null}
          </View>

          <View style={styles.heroPointsRow}>
            <Text style={styles.heroPoints}>
              {formatPoints(profile.confirmed_points)}
            </Text>
            <Text style={styles.heroPointsUnit}>{t("rankPointsUnit")}</Text>
          </View>
          {profile.lifetime_confirmed_points !== profile.confirmed_points ? (
            <Text style={styles.heroNote}>
              {t("rankLifetimePoints", {
                points: formatPoints(profile.lifetime_confirmed_points),
              })}
            </Text>
          ) : null}

          {progress.next ? (
            <View style={styles.heroProgress}>
              <Text style={styles.heroNote}>
                {progress.next === "affiliate"
                  ? t("rankProgressSinceAmbassador")
                  : t("rankProgressToward", { rank: nextName })}
              </Text>
              <PointsProgress
                onDark
                ratio={progress.ratio}
                leftText={`${formatPoints(progress.current)} / ${formatPoints(progress.target)}`}
                rightText={
                  pointsLeft > 0
                    ? t("rankPointsToNext", {
                        points: formatPoints(pointsLeft),
                        rank: nextName,
                      })
                    : t("rankTargetReached")
                }
              />
            </View>
          ) : (
            <View style={styles.topRow}>
              <MaterialCommunityIcons
                name="check-decagram"
                size={iconScale(18)}
                color={theme.goldenBuy}
              />
              <Text style={styles.topText}>{t("rankTopReached")}</Text>
            </View>
          )}
        </View>

        {/* ── Suspended / demoted ── */}
        {profile.is_suspended ? (
          <InfoNote
            tone="error"
            icon="pause-circle-outline"
            title={t("rankSuspendedTitle")}
            text={[
              profile.suspension_reason,
              suspendedUntil
                ? t("rankSuspendedUntil", { date: suspendedUntil })
                : null,
            ]
              .filter(Boolean)
              .join("\n") || t("rankSuspendedText")}
            style={styles.block}
          />
        ) : null}
        {profile.demoted_at && !profile.is_suspended ? (
          <InfoNote
            tone="warm"
            icon="trending-down"
            title={t("rankDemotedTitle")}
            text={profile.demotion_reason || t("rankDemotedText")}
            style={styles.block}
          />
        ) : null}

        {/* ── Apply ── */}
        {applyTarget ? (
          <View style={[styles.applyCard, styles.block]}>
            <View style={styles.applyTop}>
              <View style={styles.applyIcon}>
                <MaterialCommunityIcons
                  name={RANK_ICON[applyTarget]}
                  size={iconScale(22)}
                  color={theme.goldTextDark}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.applyTitle}>
                  {t("rankApplyCardTitle", { rank: rankName(applyTarget) })}
                </Text>
                <Text style={styles.applyText}>{t("rankApplyCardText")}</Text>
              </View>
            </View>
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.applyButton}
              onPress={() => goApply(applyTarget)}
              accessibilityRole="button"
            >
              <Text style={styles.applyButtonText}>{t("rankApplyNow")}</Text>
              <MaterialCommunityIcons
                name="arrow-right"
                size={iconScale(18)}
                color={theme.white}
              />
            </TouchableOpacity>
          </View>
        ) : pendingApplication ? (
          <InfoNote
            icon="hourglass-top"
            title={t("rankUnderReviewTitle", {
              rank: pendingApplication.rank_label,
            })}
            text={t("rankUnderReviewText")}
            style={styles.block}
          />
        ) : null}

        {/* ── Journey ── */}
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("rankJourney")}
        </Text>
        <FlowCard style={styles.journeyCard}>
          {RANK_ORDER.map((step, index) => {
            const done = index < currentIndex;
            const current = index === currentIndex;
            const last = index === RANK_ORDER.length - 1;
            const sub =
              step === "member"
                ? t("rankJourneyMember")
                : step === "ambassador"
                  ? t("rankJourneyAmbassador", {
                      points: formatPoints(thresholds.ambassador),
                    })
                  : t("rankJourneyAffiliate", {
                      points: formatPoints(thresholds.affiliate),
                    });
            return (
              <View
                key={step}
                style={styles.stepRow}
                accessible
                accessibilityLabel={[
                  rankName(step),
                  sub,
                  done
                    ? t("rankStepDone")
                    : current
                      ? t("rankStepCurrent")
                      : null,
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
                    <MaterialCommunityIcons
                      name={done ? "check" : RANK_ICON[step as RankValue]}
                      size={iconScale(16)}
                      color={
                        done || current ? theme.goldenBuy : theme.lightGreen
                      }
                    />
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
                      {rankName(step)}
                    </Text>
                    {current ? (
                      <RankBadge
                        small
                        rank={step}
                        label={t("rankStepCurrent")}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.stepText}>{sub}</Text>
                </View>
              </View>
            );
          })}
        </FlowCard>

        {/* ── Program features ── */}
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("rankFeatures")}
        </Text>
        <View style={styles.list}>
          {features.map((feature) => {
            const route = FEATURE_ROUTES[feature.key];
            const ready = !!route && !feature.locked;
            return (
              <FeatureRow
                key={feature.key}
                icon={feature.icon}
                title={feature.title}
                text={feature.text}
                locked={feature.locked}
                onPress={ready ? () => router.push(route as any) : undefined}
                right={
                  feature.locked ? (
                    <MaterialCommunityIcons
                      name="lock"
                      size={iconScale(18)}
                      color={theme.goldBorder}
                    />
                  ) : !route ? (
                    <StatusPill label={t("rankComingSoon")} tone="gold" />
                  ) : undefined
                }
              />
            );
          })}
        </View>

        {/* ── How to earn (only when the server sends the list) ── */}
        {rank.points_per_activity.length > 0 ? (
          <>
            <Text style={styles.sectionTitle} accessibilityRole="header">
              {t("rankHowToEarn")}
            </Text>
            <FlowCard style={styles.earnCard}>
              {rank.points_per_activity.map((activity, index) => (
                <View
                  key={activity.activity}
                  style={[styles.earnRow, index > 0 && styles.earnRowBorder]}
                  accessible
                  accessibilityLabel={[
                    activity.label,
                    t("rankEarnPoints", { points: formatPoints(activity.points) }),
                    activity.note,
                    activity.monthly_limit
                      ? t("rankEarnMonthlyLimit", {
                          count: activity.monthly_limit,
                        })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                >
                  <View style={styles.flex}>
                    <Text style={styles.earnLabel}>{activity.label}</Text>
                    {activity.note ? (
                      <Text style={styles.earnLimit}>{activity.note}</Text>
                    ) : null}
                    {activity.monthly_limit ? (
                      <Text style={styles.earnLimit}>
                        {t("rankEarnMonthlyLimit", {
                          count: activity.monthly_limit,
                        })}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.earnPoints}>
                    {t("rankEarnPoints", { points: formatPoints(activity.points) })}
                  </Text>
                </View>
              ))}
            </FlowCard>
          </>
        ) : null}

        {/* ── Points history ── */}
        <FeatureRow
          icon="history"
          title={t("rankPointsHistory")}
          text={t("rankPointsHistoryText")}
          onPress={() => router.push("/(main)/rank/points" as any)}
          style={styles.historyRow}
        />

        {/* ── Applications ── */}
        {applications.length > 0 ? (
          <View
            onLayout={(e) => {
              applicationsYRef.current = e.nativeEvent.layout.y;
              scrollToApplications();
            }}
          >
            <Text style={styles.sectionTitle} accessibilityRole="header">
              {t("rankApplications")}
            </Text>
            <View style={styles.list}>
              {applications.map((app) => (
                <ApplicationCard
                  key={app.id}
                  application={app}
                  styles={styles}
                />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>

      <RankCelebrationModal
        visible={celebrateVisible}
        mode="approved"
        rank={profile.current_rank}
        rankLabel={profile.current_rank_label}
        onPrimary={() => setCelebrateVisible(false)}
        onClose={() => setCelebrateVisible(false)}
      />
    </View>
  );
}

function ApplicationCard({
  application,
  styles,
}: {
  application: RankApplication;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const sent = formatRankDate(application.created_at);
  const reviewed = formatRankDate(application.reviewed_at);
  const cooldown = formatRankDate(application.declined_cooldown_until);
  const pill =
    application.status === "approved"
      ? { label: t("rankStatusApproved"), tone: "success" as const, icon: "check-circle-outline" as const }
      : application.status === "declined"
        ? { label: t("rankStatusDeclined"), tone: "danger" as const, icon: "close-circle-outline" as const }
        : { label: t("rankStatusUnderReview"), tone: "pending" as const, icon: "clock-outline" as const };

  return (
    <FlowCard style={styles.appCard}>
      <View style={styles.appTop}>
        <Text style={styles.appTitle} numberOfLines={1}>
          {t("rankApplicationFor", { rank: application.rank_label })}
        </Text>
        <StatusPill label={pill.label} tone={pill.tone} icon={pill.icon} />
      </View>
      {sent ? (
        <Text style={styles.appMeta}>{t("rankAppliedOn", { date: sent })}</Text>
      ) : null}
      {application.status === "approved" && reviewed ? (
        <Text style={styles.appMeta}>
          {t("rankApprovedOn", { date: reviewed })}
        </Text>
      ) : null}
      {application.status === "declined" ? (
        <>
          {application.review_reason ? (
            <Text style={styles.appReason}>{application.review_reason}</Text>
          ) : null}
          {cooldown ? (
            <Text style={styles.appCooldown}>
              {t("rankApplyAgainAfter", { date: cooldown })}
            </Text>
          ) : null}
        </>
      ) : null}
    </FlowCard>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    flex: { flex: 1 },
    block: {
      marginTop: moderateHeightScale(14),
    },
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
    heroTitleBlock: {
      flex: 1,
    },
    heroCaption: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white70,
      textTransform: "uppercase",
      letterSpacing: 1,
    },
    heroRank: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroPointsRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(16),
    },
    heroPoints: {
      fontSize: fontSize.size34,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
      fontVariant: ["tabular-nums"],
    },
    heroPointsUnit: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.white85,
      marginBottom: moderateHeightScale(6),
    },
    heroNote: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    heroProgress: {
      marginTop: moderateHeightScale(14),
      gap: moderateHeightScale(8),
    },
    topRow: {
      marginTop: moderateHeightScale(14),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    topText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
    },
    applyCard: {
      backgroundColor: theme.tileGoldCream,
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      padding: moderateWidthScale(16),
      gap: moderateHeightScale(14),
    },
    applyTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
    },
    applyIcon: {
      width: moderateWidthScale(42),
      height: moderateWidthScale(42),
      borderRadius: moderateWidthScale(21),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    applyTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    applyText: {
      marginTop: moderateHeightScale(3),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    applyButton: {
      minHeight: heightScale(50),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.darkGreen,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
    },
    applyButtonText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    sectionTitle: {
      marginTop: moderateHeightScale(24),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    journeyCard: {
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
      width: moderateWidthScale(34),
      height: moderateWidthScale(34),
      borderRadius: moderateWidthScale(17),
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
      backgroundColor: theme.darkGreen,
      borderColor: theme.goldBorder,
      borderWidth: 2,
    },
    stepLine: {
      flex: 1,
      width: 2,
      minHeight: moderateHeightScale(18),
      backgroundColor: theme.lightGreen015,
      marginVertical: moderateHeightScale(4),
    },
    stepLineDone: {
      backgroundColor: theme.buttonBack,
    },
    stepBody: {
      flex: 1,
      paddingTop: moderateHeightScale(5),
      gap: moderateHeightScale(3),
    },
    stepBodyGap: {
      paddingBottom: moderateHeightScale(16),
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
    stepText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    list: {
      gap: moderateHeightScale(10),
    },
    earnCard: {
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(18),
    },
    earnRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
    },
    earnRowBorder: {
      borderTopWidth: 1,
      borderTopColor: theme.borderNormal,
    },
    earnLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    earnLimit: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    earnPoints: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.successGreen,
      fontVariant: ["tabular-nums"],
    },
    historyRow: {
      marginTop: moderateHeightScale(24),
    },
    appCard: {
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(4),
    },
    appTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    appTitle: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    appMeta: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    appReason: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    appCooldown: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
  });
