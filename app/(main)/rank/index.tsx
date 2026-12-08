import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  I18nManager,
  Modal,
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
import { LinearGradient } from "expo-linear-gradient";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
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
  RANK_ICON,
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
  markApprovalsSeen,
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
  PointsPerActivity,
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
  // Competing reels in the feed (client Phase 2C p24)
  challenge: "/(main)/reelsFeed?tab=challenges",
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
 * My Rank (Phase 3 + Phase 9 §4/§5), laid out like the client's "Rewards &
 * Milestones" sample (QA report Fix 02/03): journey card with the rank medal,
 * Member → Ambassador → Affiliate chips, apply / under review, Earn Points with
 * caps, Weekly Challenge, Post My Reel (locked until approved), Rank Benefits,
 * then the other program screens, points history and applications.
 * Every number and lock comes from GET /api/rank; only confirmed points fill
 * the bar.
 */
export default function MyRankScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const userId = useAppSelector((state) => state.user.id);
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
  const [rulesVisible, setRulesVisible] = useState(false);
  // True once this screen has its own fresh answer (not the cached one)
  const [freshLoaded, setFreshLoaded] = useState(false);
  // Applications loaded at least once (needed to mark the approval seen)
  const [appsLoaded, setAppsLoaded] = useState(false);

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
      if (apps) {
        setApplications(apps);
        setAppsLoaded(true);
      }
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
    // Wait for the applications too, so the Home popup can be told it was
    // seen; if they never load, the Home popup celebrates it instead
    if (
      celebrate !== "1" ||
      celebratedRef.current ||
      !rank ||
      !freshLoaded ||
      !appsLoaded
    ) {
      return;
    }
    if (rank.profile.current_rank === "member") return;
    celebratedRef.current = true;
    setCelebrateVisible(true);
  }, [appsLoaded, celebrate, freshLoaded, rank]);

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
  // Marketplace purchase points are for Ambassadors and above (QA Fix 03)
  const activities =
    profile.current_rank === "member"
      ? rank.points_per_activity.filter(
          (a) => !/purchase|marketplace/i.test(a.activity),
        )
      : rank.points_per_activity;
  const pendingPoints = profile.pending_points ?? 0;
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
  const isAmbassador = profile.current_rank === "ambassador";
  const isTop = progress.next == null;
  // Big number on the journey card: stage progress, or all points at the top
  const shownPoints = isTop ? profile.confirmed_points : progress.current;

  // Medal on the journey card: the rank being worked toward (locked look
  // until approved), or the member's own top rank once reached.
  const medalRank: ApplyRank = progress.next ?? "affiliate";

  // ── Locks (Phase 9 §5): only the two server flags, never the rank name
  const affiliateLockText =
    profile.current_rank === "member"
      ? t("rankLockAffiliateMember", {
          ambassador: formatPoints(thresholds.ambassador),
          affiliate: formatPoints(thresholds.affiliate),
        })
      : isAmbassador && !profile.is_suspended
        ? t("rankLockPointsLeft", { points: formatPoints(pointsLeft) })
        : t("rankLockAffiliateActive");
  const postLockText =
    profile.current_rank === "member"
      ? t("rankPostUnlockAt", { points: formatPoints(thresholds.ambassador) })
      : t("rankLockPostActive");

  // Weekly Challenge and Post a Reel have their own cards (client sample);
  // the other program screens stay as rows further down
  const features: {
    key: FeatureKey;
    icon: CommunityIcon;
    title: string;
    text: string;
    locked: boolean;
  }[] = [
    {
      key: "shareReel",
      icon: "video-plus-outline",
      title: t("rankFeatureShareReel"),
      text: t("rankFeatureShareReelText"),
      locked: false,
    },
    {
      key: "affiliate",
      icon: "cash-multiple",
      title: t("rankFeatureAffiliate"),
      text: profile.can_promote_products
        ? rank.affiliate_commerce_enabled
          ? t("rankFeatureAffiliateText")
          : t("rankFeatureAffiliateSoon")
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

  const journeyTitle = isTop
    ? t("rankJourneyCardTop")
    : isAmbassador
      ? t("rankJourneyCardAmbassador")
      : t("rankJourneyCardMember");
  const journeyLine = isTop
    ? t("rankTopReached")
    : pointsLeft > 0
      ? t("rankMoreToUnlock", {
          points: formatPoints(pointsLeft),
          rank: nextName,
        })
      : t("rankReadyToApply", { rank: nextName });

  const heroA11y = [
    journeyTitle,
    profile.current_rank_label,
    isTop
      ? t("rankPointsCount", { points: formatPoints(profile.confirmed_points) })
      : t("rankPointsOfTarget", {
          current: formatPoints(progress.current),
          target: formatPoints(progress.target),
        }),
    journeyLine,
  ].join(", ");

  const pageTitle = isTop
    ? t("rankPageTitleAffiliate")
    : isAmbassador
      ? t("rankPageTitleAmbassador")
      : t("rankPageTitleMember");
  const pageSub = isTop
    ? t("rankPageSubAffiliate")
    : isAmbassador
      ? t("rankPageSubAmbassador")
      : t("rankPageSubMember");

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
        {/* ── Page title (client sample: Rewards & Milestones) ── */}
        <View style={styles.pageHead}>
          <MaterialCommunityIcons
            name={isAmbassador || isTop ? "crown-outline" : "gift-outline"}
            size={iconScale(34)}
            color={theme.goldBorder}
          />
          <View style={styles.flex}>
            <Text style={styles.pageTitle} accessibilityRole="header">
              {pageTitle}
            </Text>
            <Text style={styles.pageSub}>{pageSub}</Text>
          </View>
        </View>

        {/* ── Journey card ── */}
        <LinearGradient
          colors={[theme.marketGreen, theme.darkGreen]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroMain}>
            <View
              style={styles.heroLeft}
              accessible
              accessibilityLabel={heroA11y}
            >
              <View style={styles.heroTitleRow}>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {journeyTitle}
                </Text>
                {activities.length > 0 ? (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => setRulesVisible(true)}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    accessibilityRole="button"
                    accessibilityLabel={t("rankViewCapsRules")}
                  >
                    <MaterialCommunityIcons
                      name="information-outline"
                      size={iconScale(18)}
                      color={theme.white}
                    />
                  </TouchableOpacity>
                ) : null}
                {profile.is_suspended ? (
                  <StatusPill
                    label={t("rankSuspended")}
                    tone="danger"
                    icon="pause-circle-outline"
                  />
                ) : null}
              </View>
              <View style={styles.heroPointsRow}>
                <Text
                  style={styles.heroPoints}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatPoints(shownPoints)}
                </Text>
                <Text style={styles.heroPointsUnit}>
                  {isTop
                    ? t("rankPointsWord")
                    : t("rankOfTargetPoints", {
                        target: formatPoints(progress.target),
                      })}
                </Text>
              </View>
              {!isTop ? (
                <View style={styles.heroTrack}>
                  <View
                    style={[
                      styles.heroFill,
                      {
                        width: `${Math.round(
                          Math.max(0, Math.min(1, progress.ratio)) * 100,
                        )}%`,
                      },
                    ]}
                  />
                </View>
              ) : null}
            </View>
            <RankMedal
              rank={medalRank}
              locked={!isTop}
              styles={styles}
              theme={theme}
            />
          </View>
          <View style={styles.heroFooter}>
            <Text style={styles.heroLine}>{journeyLine}</Text>
            {pendingPoints > 0 ? (
              <View style={styles.heroPendingRow}>
                <MaterialCommunityIcons
                  name="clock-outline"
                  size={iconScale(14)}
                  color={theme.goldenBuy}
                />
                <Text style={styles.heroPending}>
                  {t("rankPendingPoints", { points: formatPoints(pendingPoints) })}
                </Text>
              </View>
            ) : null}
            {profile.lifetime_confirmed_points !== shownPoints ? (
              <Text style={styles.heroNote}>
                {t("rankLifetimePoints", {
                  points: formatPoints(profile.lifetime_confirmed_points),
                })}
              </Text>
            ) : null}
          </View>
        </LinearGradient>

        {/* ── Rank chips: Member → Ambassador → Affiliate ── */}
        <View style={styles.chipsRow}>
          {RANK_ORDER.map((step, index) => (
            <React.Fragment key={step}>
              {index > 0 ? (
                <MaterialCommunityIcons
                  name={I18nManager.isRTL ? "arrow-left" : "arrow-right"}
                  size={iconScale(16)}
                  color={theme.lightGreen}
                  style={styles.chipArrow}
                />
              ) : null}
              <RankChip
                rank={step}
                state={
                  index <= currentIndex
                    ? "reached"
                    : index === currentIndex + 1
                      ? "next"
                      : "later"
                }
                sub={
                  step === "member"
                    ? null
                    : index <= currentIndex
                      ? t("rankChipUnlocked")
                      : step === "ambassador"
                        ? t("rankChipPoints", {
                            points: formatPoints(thresholds.ambassador),
                          })
                        : t("rankChipPlusPoints", {
                            points: formatPoints(thresholds.affiliate),
                          })
                }
                styles={styles}
                theme={theme}
              />
            </React.Fragment>
          ))}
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

        {/* ── Apply (eligible) / under review (applied) ── */}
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

        {/* ── Earn Points (only when the server sends the list) ── */}
        {activities.length > 0 ? (
          <>
            <View style={styles.earnHead}>
              <Text style={styles.earnTitle} accessibilityRole="header">
                {t("rankEarnPointsTitle")}
                {isAmbassador ? (
                  <Text style={styles.earnLevel}>
                    {" "}
                    {t("rankEarnLevelAmbassador")}
                  </Text>
                ) : isTop ? (
                  <Text style={styles.earnLevel}>
                    {" "}
                    {t("rankEarnLevelAffiliate")}
                  </Text>
                ) : null}
              </Text>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setRulesVisible(true)}
                accessibilityRole="button"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.capsLink}
              >
                <Text style={styles.capsLinkText}>{t("rankViewCapsRules")}</Text>
                <MaterialCommunityIcons
                  name={I18nManager.isRTL ? "chevron-left" : "chevron-right"}
                  size={iconScale(16)}
                  color={theme.darkGreen}
                />
              </TouchableOpacity>
            </View>
            <View style={styles.earnCard}>
              {activities.map((activity, index) => (
                <EarnRow
                  key={activity.activity}
                  activity={activity}
                  first={index === 0}
                  styles={styles}
                  theme={theme}
                />
              ))}
            </View>
          </>
        ) : null}

        {/* ── Weekly Challenge (customer voting) ── */}
        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.challengeCard, styles.blockLarge]}
          onPress={() => router.push(FEATURE_ROUTES.challenge as any)}
          accessibilityRole="button"
          accessibilityLabel={`${t("rankFeatureChallenge")}, ${t("rankChallengeCardText")}`}
        >
          <MaterialCommunityIcons
            name="trophy"
            size={iconScale(30)}
            color={theme.goldBorder}
          />
          <View style={styles.flex}>
            <Text style={styles.challengeTitle}>{t("rankFeatureChallenge")}</Text>
            <Text style={styles.challengeText}>{t("rankChallengeCardText")}</Text>
          </View>
          <MaterialCommunityIcons
            name={I18nManager.isRTL ? "chevron-left" : "chevron-right"}
            size={iconScale(22)}
            color={theme.darkGreen}
          />
        </TouchableOpacity>

        {/* ── Post My Reel: locked until approved (can_publish_reels) ── */}
        <TouchableOpacity
          activeOpacity={0.85}
          disabled={!profile.can_publish_reels}
          onPress={() => router.push(FEATURE_ROUTES.postReel as any)}
          accessibilityRole="button"
          accessibilityState={{ disabled: !profile.can_publish_reels }}
          accessibilityLabel={
            profile.can_publish_reels
              ? t("rankPostAReel")
              : `${t("rankPostMyReel")}, ${t("profileTileLocked")}, ${postLockText}`
          }
          style={styles.blockLarge}
        >
          <LinearGradient
            colors={[theme.marketGreen, theme.darkGreen]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.postButton}
          >
            <MaterialCommunityIcons
              name="video-outline"
              size={iconScale(24)}
              color={theme.white}
            />
            <Text style={styles.postButtonText}>
              {profile.can_publish_reels ? t("rankPostAReel") : t("rankPostMyReel")}
            </Text>
            {!profile.can_publish_reels ? (
              <MaterialCommunityIcons
                name="lock"
                size={iconScale(20)}
                color={theme.white}
              />
            ) : null}
          </LinearGradient>
        </TouchableOpacity>
        {!profile.can_publish_reels ? (
          <View style={styles.postLockRow}>
            <MaterialCommunityIcons
              name="lock-outline"
              size={iconScale(15)}
              color={theme.textMuted}
            />
            <Text style={styles.postLockText}>{postLockText}</Text>
          </View>
        ) : null}

        {/* ── Rank Benefits ── */}
        <View style={[styles.benefitsCard, styles.blockLarge]}>
          <View style={styles.benefitsLeft}>
            <View style={styles.benefitsIcon}>
              <MaterialCommunityIcons
                name="gift-outline"
                size={iconScale(26)}
                color={theme.darkGreen}
              />
            </View>
            <Text style={styles.benefitsTitle}>{t("rankBenefitsTitle")}</Text>
          </View>
          <View style={styles.benefitsDivider} />
          <View style={styles.benefitsList}>
            {[t("rankBenefit1"), t("rankBenefit2"), t("rankBenefit3")].map(
              (line) => (
                <View key={line} style={styles.benefitRow}>
                  <MaterialCommunityIcons
                    name="check-circle"
                    size={iconScale(17)}
                    color={theme.successGreen}
                  />
                  <Text style={styles.benefitText}>{line}</Text>
                </View>
              ),
            )}
          </View>
        </View>

        {/* ── More program features ── */}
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

      <CapsRulesModal
        visible={rulesVisible}
        activities={activities}
        onClose={() => setRulesVisible(false)}
        onHistory={() => {
          setRulesVisible(false);
          router.push("/(main)/rank/points" as any);
        }}
        styles={styles}
        theme={theme}
      />

      <RankCelebrationModal
        visible={celebrateVisible}
        mode="approved"
        rank={profile.current_rank}
        onPrimary={() => {
          setCelebrateVisible(false);
          // Affiliate (p25): Go to Affiliate Dashboard; Ambassador stays here
          if (profile.current_rank === "affiliate") {
            router.push("/(main)/affiliate" as any);
          }
        }}
        onViewProfile={() => {
          setCelebrateVisible(false);
          router.push("/(main)/fanProfile" as any);
        }}
        onClose={() => setCelebrateVisible(false)}
        onShow={() => {
          // Seen here (push tap): the Home popup must not show it again
          void markApprovalsSeen(
            userId,
            applications.filter((a) => a.status === "approved").map((a) => a.id),
          );
        }}
      />
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

/** Chip icons from the sample: person, award medal, crown. */
const CHIP_ICON: Record<RankValue, CommunityIcon> = {
  member: "account-outline",
  ambassador: "medal-outline",
  affiliate: "crown",
};

/** Icon for a server activity key (unknown keys get a neutral star). */
function activityIcon(activity: string): CommunityIcon {
  const key = activity.toLowerCase();
  if (key.includes("book")) return "calendar-check-outline";
  if (key.includes("complet")) return "check-circle-outline";
  if (key.includes("like")) return "heart-outline";
  if (key.includes("save")) return "bookmark-outline";
  if (key.includes("follow")) return "account-plus-outline";
  if (key.includes("review")) return "message-star-outline";
  if (key.includes("feature") || key.includes("tag")) return "movie-open-star-outline";
  if (key.includes("invite")) return "account-multiple-plus-outline";
  if (key.includes("member") || key.includes("subscri")) return "crown-outline";
  if (key.includes("purchase") || key.includes("marketplace") || key.includes("order")) {
    return "cart-outline";
  }
  if (key.includes("vote") || key.includes("challenge")) return "trophy-outline";
  return "star-four-points-outline";
}

/** Laurel leaves top → bottom: distance from the coin and tilt. */
const LEAF_OFFSET = [1, 5, 2];
const LEAF_TILT = [-85, -45, -15];

/** Gold laurel branch beside the medal coin (3 leaves, mirrored on the right). */
function LaurelBranch({
  side,
  theme,
  styles,
}: {
  side: "left" | "right";
  theme: Theme;
  styles: Styles;
}) {
  const flip = side === "right";
  return (
    <View style={styles.laurelBranch} pointerEvents="none">
      {[0, 1, 2].map((i) => (
        <MaterialCommunityIcons
          key={i}
          name="leaf"
          size={iconScale(15)}
          color={theme.goldenBuy}
          style={[
            styles.laurelLeaf,
            {
              top: moderateWidthScale(6 + i * 17),
              // Wreath: middle leaf furthest from the coin, tips curve inward
              [flip ? "left" : "right"]: moderateWidthScale(LEAF_OFFSET[i]),
              transform: [
                { scaleX: flip ? 1 : -1 },
                { rotate: `${LEAF_TILT[i]}deg` },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

/** Gold medal with a ribbon: the rank badge being worked toward (sample p06). */
function RankMedal({
  rank,
  locked,
  styles,
  theme,
}: {
  rank: ApplyRank;
  locked: boolean;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  return (
    <View
      style={styles.medal}
      accessible
      accessibilityLabel={[
        t("rankBadgeA11y", { rank: rankName(rank) }),
        locked ? t("profileTileLocked") : null,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <View style={styles.medalLaurels}>
        <LaurelBranch side="left" theme={theme} styles={styles} />
        <View style={styles.medalCoin}>
          <View style={styles.medalCoinInner}>
            <MaterialCommunityIcons
              name={rank === "affiliate" ? "crown" : "star"}
              size={iconScale(28)}
              color={theme.goldTextDark}
            />
          </View>
        </View>
        <LaurelBranch side="right" theme={theme} styles={styles} />
      </View>
      <View style={styles.medalRibbon}>
        <Text
          style={styles.medalRibbonText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {rankName(rank)}
        </Text>
      </View>
    </View>
  );
}

function RankChip({
  rank,
  state,
  sub,
  styles,
  theme,
}: {
  rank: RankValue;
  state: "reached" | "next" | "later";
  sub: string | null;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const next = state === "next";
  const reached = state === "reached";
  const body = (
    <>
      <MaterialCommunityIcons
        name={CHIP_ICON[rank]}
        size={iconScale(20)}
        color={next ? theme.white : theme.darkGreen}
      />
      <Text
        style={[
          styles.chipName,
          next && styles.chipNameNext,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {rankName(rank)}
      </Text>
      {sub ? (
        <View style={styles.chipSubRow}>
          {reached ? (
            <MaterialCommunityIcons
              name="check"
              size={iconScale(11)}
              color={theme.successGreen}
            />
          ) : null}
          <Text
            style={[
              styles.chipSub,
              next && styles.chipSubNext,
              reached && styles.chipSubReached,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {sub}
          </Text>
        </View>
      ) : null}
    </>
  );
  const a11y = [
    rankName(rank),
    sub,
    reached ? t("rankStepDone") : next ? t("profileTileLocked") : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <View style={styles.chipWrap} accessible accessibilityLabel={a11y}>
      {next ? (
        <LinearGradient
          colors={[theme.goldBorder, theme.goldTextDark]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.chip, styles.chipNext]}
        >
          {body}
        </LinearGradient>
      ) : (
        <View style={[styles.chip, reached ? styles.chipReached : styles.chipLater]}>
          {body}
        </View>
      )}
      {reached ? (
        <View style={styles.chipCheck} pointerEvents="none">
          <MaterialCommunityIcons
            name="check"
            size={iconScale(12)}
            color={theme.white}
          />
        </View>
      ) : next ? (
        <View style={[styles.chipCheck, styles.chipLock]} pointerEvents="none">
          <MaterialCommunityIcons
            name="lock"
            size={iconScale(11)}
            color={theme.white}
          />
        </View>
      ) : null}
    </View>
  );
}

function EarnRow({
  activity,
  first,
  styles,
  theme,
}: {
  activity: PointsPerActivity;
  first: boolean;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const pts = t("rankEarnPill", { points: formatPoints(activity.points) });
  const limit = activity.monthly_limit;
  const used = activity.used_this_month;
  const usage =
    limit != null && limit > 0 && used != null
      ? t(
          activity.limit_unit === "points"
            ? "rankUsedThisMonthPoints"
            : activity.limit_unit === "times"
              ? "rankUsedThisMonthTimes"
              : "rankUsedThisMonth",
          {
          used: formatPoints(Math.min(used, limit)),
          limit: formatPoints(limit),
          },
        )
      : null;
  return (
    <View
      style={[styles.earnRow, !first && styles.earnRowBorder]}
      accessible
      accessibilityLabel={[activity.label, activity.note, usage, pts]
        .filter(Boolean)
        .join(", ")}
    >
      <View style={styles.earnIcon}>
        <MaterialCommunityIcons
          name={activityIcon(activity.activity)}
          size={iconScale(20)}
          color={theme.darkGreen}
        />
      </View>
      <View style={styles.flex}>
        <Text style={styles.earnLabel}>{activity.label}</Text>
        {activity.note ? (
          <Text style={styles.earnLimit}>{activity.note}</Text>
        ) : null}
        {usage != null && limit != null && used != null ? (
          <View style={styles.usageRow}>
            <View style={styles.usageTrack}>
              <View
                style={[
                  styles.usageFill,
                  {
                    width: `${Math.round(Math.max(0, Math.min(1, used / limit)) * 100)}%`,
                  },
                ]}
              />
            </View>
            <Text style={styles.usageText}>{usage}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.earnPill}>
        <Text style={styles.earnPillText}>{pts}</Text>
      </View>
    </View>
  );
}

/** "View Caps & Rules": every activity with its limit + how points work. */
function CapsRulesModal({
  visible,
  activities,
  onClose,
  onHistory,
  styles,
  theme,
}: {
  visible: boolean;
  activities: PointsPerActivity[];
  onClose: () => void;
  onHistory: () => void;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const rules = [
    t("rankRuleConfirmed"),
    t("rankRulePending"),
    t("rankRuleReversed"),
    t("rankRuleLimits"),
    t("rankRuleApproval"),
  ];
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.sheetBackdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("close")}
        />
        <View
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + moderateHeightScale(16) },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle} accessibilityRole="header">
              {t("rankCapsRulesTitle")}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={t("close")}
            >
              <MaterialCommunityIcons
                name="close"
                size={iconScale(24)}
                color={theme.darkGreen}
              />
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {activities.length > 0 ? (
              <View style={styles.earnCard}>
                {activities.map((activity, index) => (
                  <EarnRow
                    key={activity.activity}
                    activity={activity}
                    first={index === 0}
                    styles={styles}
                    theme={theme}
                  />
                ))}
              </View>
            ) : null}
            <Text style={styles.sheetSection}>{t("rankHowPointsWork")}</Text>
            {rules.map((rule) => (
              <View key={rule} style={styles.ruleRow}>
                <MaterialCommunityIcons
                  name="check-circle-outline"
                  size={iconScale(17)}
                  color={theme.successGreen}
                />
                <Text style={styles.ruleText}>{rule}</Text>
              </View>
            ))}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onHistory}
              style={styles.sheetLink}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons
                name="history"
                size={iconScale(18)}
                color={theme.darkGreen}
              />
              <Text style={styles.sheetLinkText}>{t("rankPointsHistory")}</Text>
              <MaterialCommunityIcons
                name={I18nManager.isRTL ? "chevron-left" : "chevron-right"}
                size={iconScale(18)}
                color={theme.darkGreen}
              />
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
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
    blockLarge: {
      marginTop: moderateHeightScale(18),
    },
    // ── Page title
    pageHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      marginBottom: moderateHeightScale(14),
    },
    pageTitle: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    pageSub: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    // ── Journey card
    hero: {
      borderRadius: moderateWidthScale(20),
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
      paddingBottom: moderateHeightScale(12),
      overflow: "hidden",
    },
    heroMain: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    heroLeft: {
      flex: 1,
      gap: moderateHeightScale(8),
    },
    heroTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
    },
    heroTitle: {
      flexShrink: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroPointsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "flex-end",
      columnGap: moderateWidthScale(6),
    },
    heroPoints: {
      fontSize: fontSize.size34,
      fontFamily: fonts.fontBold,
      color: theme.white,
      fontVariant: ["tabular-nums"],
    },
    heroPointsUnit: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white85,
      marginBottom: moderateHeightScale(6),
    },
    heroTrack: {
      height: moderateHeightScale(10),
      borderRadius: moderateHeightScale(5),
      backgroundColor: theme.white70,
      overflow: "hidden",
    },
    heroFill: {
      height: "100%",
      borderRadius: moderateHeightScale(5),
      backgroundColor: theme.green,
    },
    heroFooter: {
      marginTop: moderateHeightScale(10),
      gap: moderateHeightScale(3),
    },
    heroLine: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroPendingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
    },
    heroPending: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.goldenBuy,
    },
    heroNote: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    // ── Medal
    medal: {
      width: moderateWidthScale(104),
      alignItems: "center",
    },
    medalLaurels: {
      flexDirection: "row",
      alignItems: "center",
      direction: "ltr",
    },
    laurelBranch: {
      width: moderateWidthScale(20),
      height: moderateWidthScale(62),
    },
    laurelLeaf: {
      position: "absolute",
    },
    medalCoin: {
      width: moderateWidthScale(62),
      height: moderateWidthScale(62),
      borderRadius: moderateWidthScale(31),
      backgroundColor: theme.goldBorder,
      borderWidth: 2,
      borderColor: theme.tileGoldCream,
      alignItems: "center",
      justifyContent: "center",
    },
    medalCoinInner: {
      width: moderateWidthScale(46),
      height: moderateWidthScale(46),
      borderRadius: moderateWidthScale(23),
      backgroundColor: theme.goldenBuy,
      alignItems: "center",
      justifyContent: "center",
    },
    medalRibbon: {
      marginTop: -moderateHeightScale(8),
      maxWidth: moderateWidthScale(108),
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(3),
      borderRadius: moderateWidthScale(4),
      backgroundColor: theme.goldenBuy,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    medalRibbonText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
      textTransform: "uppercase",
      letterSpacing: 0.3,
    },
    // ── Rank chips
    chipsRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: moderateHeightScale(14),
    },
    chipArrow: {
      marginHorizontal: moderateWidthScale(2),
    },
    chipWrap: {
      flex: 1,
      paddingTop: moderateHeightScale(6),
    },
    chip: {
      minHeight: moderateHeightScale(68),
      borderRadius: moderateWidthScale(12),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(4),
      paddingVertical: moderateHeightScale(8),
      gap: moderateHeightScale(2),
    },
    chipReached: {
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.lightGreen015,
    },
    chipNext: {
      borderWidth: 1,
      borderColor: theme.goldenBuy,
    },
    chipLater: {
      // Light grey "not yet" tile, as in the sample
      backgroundColor: theme.staffPhotoPanel,
      borderWidth: 1,
      borderColor: theme.lightGreen1,
    },
    chipName: {
      alignSelf: "stretch",
      textAlign: "center",
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    chipNameNext: {
      color: theme.white,
    },
    chipSubRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(2),
      alignSelf: "stretch",
    },
    chipSub: {
      flexShrink: 1,
      textAlign: "center",
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    chipSubNext: {
      color: theme.white85,
    },
    chipSubReached: {
      color: theme.successGreen,
      fontFamily: fonts.fontBold,
    },
    chipCheck: {
      position: "absolute",
      top: 0,
      right: moderateWidthScale(4),
      width: moderateWidthScale(20),
      height: moderateWidthScale(20),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.successGreen,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1.5,
      borderColor: theme.white,
    },
    chipLock: {
      backgroundColor: theme.darkGreenDeep,
    },
    // ── Apply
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
    list: {
      gap: moderateHeightScale(10),
    },
    // ── Earn Points
    earnHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(22),
      marginBottom: moderateHeightScale(8),
    },
    earnTitle: {
      flexShrink: 1,
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    earnLevel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    capsLink: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 44,
    },
    capsLinkText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    earnCard: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      paddingHorizontal: moderateWidthScale(12),
    },
    earnRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(9),
    },
    earnIcon: {
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.mintTint,
      alignItems: "center",
      justifyContent: "center",
    },
    earnRowBorder: {
      borderTopWidth: 1,
      borderTopColor: theme.lightGreen1,
    },
    earnLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    earnLimit: {
      marginTop: moderateHeightScale(1),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    usageRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(5),
    },
    usageTrack: {
      flex: 1,
      maxWidth: moderateWidthScale(110),
      height: moderateHeightScale(5),
      borderRadius: moderateHeightScale(3),
      backgroundColor: theme.lightGreen1,
      overflow: "hidden",
    },
    usageFill: {
      height: "100%",
      borderRadius: moderateHeightScale(3),
      backgroundColor: theme.successGreen,
    },
    usageText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      fontVariant: ["tabular-nums"],
    },
    earnPill: {
      minWidth: moderateWidthScale(64),
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(6),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.mintTintStrong,
    },
    earnPillText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.successGreen,
      fontVariant: ["tabular-nums"],
    },
    // ── Weekly Challenge
    challengeCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.orangeBrown30,
    },
    challengeTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    challengeText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    // ── Post My Reel
    postButton: {
      minHeight: heightScale(54),
      borderRadius: moderateWidthScale(16),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(10),
    },
    postButtonText: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    postLockRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      marginTop: moderateHeightScale(8),
      paddingHorizontal: moderateWidthScale(12),
    },
    postLockText: {
      flexShrink: 1,
      textAlign: "center",
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    // ── Rank Benefits
    benefitsCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.mintTintStrong,
    },
    benefitsLeft: {
      alignItems: "center",
      gap: moderateHeightScale(6),
      width: moderateWidthScale(84),
    },
    benefitsIcon: {
      width: moderateWidthScale(48),
      height: moderateWidthScale(48),
      borderRadius: moderateWidthScale(24),
      backgroundColor: theme.mintTintStrong,
      alignItems: "center",
      justifyContent: "center",
    },
    benefitsTitle: {
      textAlign: "center",
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    benefitsDivider: {
      width: 1,
      alignSelf: "stretch",
      backgroundColor: theme.lightGreen015,
    },
    benefitsList: {
      flex: 1,
      gap: moderateHeightScale(8),
    },
    benefitRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    benefitText: {
      flex: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    historyRow: {
      marginTop: moderateHeightScale(24),
    },
    // ── Applications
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
    // ── Caps & Rules sheet
    sheetBackdrop: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0, 0, 0, 0.45)",
    },
    sheet: {
      maxHeight: "85%",
      backgroundColor: theme.background,
      borderTopLeftRadius: moderateWidthScale(24),
      borderTopRightRadius: moderateWidthScale(24),
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(8),
    },
    sheetHandle: {
      alignSelf: "center",
      width: moderateWidthScale(40),
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.lightGreen2,
      marginBottom: moderateHeightScale(10),
    },
    sheetHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: moderateHeightScale(12),
    },
    sheetTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sheetSection: {
      marginTop: moderateHeightScale(18),
      marginBottom: moderateHeightScale(8),
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    ruleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(8),
      marginBottom: moderateHeightScale(8),
    },
    ruleText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    sheetLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      minHeight: 48,
      marginTop: moderateHeightScale(6),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.lightGreen1,
    },
    sheetLinkText: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
  });
