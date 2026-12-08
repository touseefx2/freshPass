import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  I18nManager,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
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
import FlowButton from "@/src/components/reelFlow/flowButton";
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import AffiliateComingSoon from "@/src/components/affiliate/AffiliateComingSoon";
import PromotionCard from "@/src/components/affiliate/PromotionCard";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import {
  LockedFeatureCard,
  StatusPill,
  type CommunityIcon,
} from "@/src/components/ambassador/parts";
import {
  affiliateErrorMessage,
  errorStatus,
  formatAffiliateDate,
  formatAffiliateMoney,
  formatWholeNumber,
  payoutAccountInfo,
  useSignedIn,
} from "@/src/components/affiliate/affiliateParts";
import {
  fetchAffiliateApplications,
  fetchAffiliateEarnings,
  subscribeToAffiliateSignals,
} from "@/src/services/affiliateService";
import {
  fetchRank,
  getCachedRank,
  getRankProgress,
} from "@/src/services/rankService";
import { isRequestCanceled } from "@/src/services/api";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import { formatPoints } from "@/src/utils/rankFormat";
import type {
  AffiliateApplication,
  AffiliateEarnings,
} from "@/src/types/affiliateProgram";
import type { RankData } from "@/src/types/rank";

type TileKey = "products" | "promotions" | "commissions" | "payouts";

/** Approved promotions shown inline on the dashboard (rest: See all). */
const APPROVED_PREVIEW = 5;

const TILE_ROUTES: Record<TileKey, string> = {
  products: "/(main)/affiliate/products",
  promotions: "/(main)/affiliate/promotions",
  commissions: "/(main)/affiliate/commissions",
  payouts: "/(main)/affiliate/payouts",
};

/**
 * Affiliate Program dashboard (Phase 7 A5 + Phase 9 §5/§6/§8.2).
 * Locked by `can_promote_products` from GET /api/rank (never by rank name).
 * Payouts are automatic: there is no Request Payout button.
 */
export default function AffiliateDashboardScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const signedIn = useSignedIn();

  const [rank, setRank] = useState<RankData | null>(() => getCachedRank());
  const [earnings, setEarnings] = useState<AffiliateEarnings | null>(null);
  const [approved, setApproved] = useState<AffiliateApplication[]>([]);
  // pagination.total of the approved list (Active Promotions count)
  const [approvedTotal, setApprovedTotal] = useState<number | null>(null);
  // Approved preview request failed (≠ "no active promotions")
  const [approvedFailed, setApprovedFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Earnings answered 403: the server says this user can't use the program
  const [forbidden, setForbidden] = useState<string | null>(null);
  // GET /api/rank answered on this screen (the cache can be pre-approval,
  // e.g. right after "You're Approved!" → Go to Affiliate Dashboard)
  const [freshRank, setFreshRank] = useState(false);

  const requestRef = useRef(0);
  const hasEarningsRef = useRef(false);
  hasEarningsRef.current = earnings != null;
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;

  const load = useCallback(
    async (mode: "initial" | "refresh" | "quiet") => {
      if (!signedIn) {
        setLoading(false);
        return;
      }
      const request = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "initial") setLoading(true);
      setError(null);
      try {
        let rankData: RankData | null = null;
        try {
          rankData = await fetchRank();
          if (request === requestRef.current) setFreshRank(true);
        } catch (err) {
          if (isRequestCanceled(err)) throw err;
          Logger.warn("Affiliate: rank failed:", err);
          rankData = getCachedRank();
          if (!rankData) throw err;
        }
        if (request !== requestRef.current) return;
        setRank(rankData);
        if (
          !rankData.profile.can_promote_products ||
          !rankData.affiliate_commerce_enabled
        ) {
          // Locked, or commerce still Coming Soon (p26): never call the
          // affiliate endpoints
          setForbidden(null);
          return;
        }
        const [earningsData, approvedPage] = await Promise.all([
          fetchAffiliateEarnings(),
          fetchAffiliateApplications({
            status: "approved",
            page: 1,
            perPage: APPROVED_PREVIEW,
          }).catch((err) => {
            Logger.warn("Affiliate: approved preview failed:", err);
            return null;
          }),
        ]);
        if (request !== requestRef.current) return;
        setForbidden(null);
        setEarnings(earningsData);
        if (approvedPage) {
          setApproved(approvedPage.applications.slice(0, APPROVED_PREVIEW));
          setApprovedTotal(approvedPage.pagination.total);
        }
        setApprovedFailed(approvedPage == null);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.error("Affiliate dashboard failed:", err);
        if (errorStatus(err) === 403) {
          setForbidden(affiliateErrorMessage(err, t("afpLockedText")));
        } else if (mode === "refresh" && hasEarningsRef.current) {
          showBannerRef.current(
            t("afpLoadError"),
            affiliateErrorMessage(err, t("somethingWentWrong")),
            "error",
          );
        } else {
          setError(affiliateErrorMessage(err, t("afpLoadError")));
        }
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [signedIn, t],
  );

  useEffect(() => {
    void load("initial");
  }, [load]);

  // Quiet refresh when coming back (not on the first focus)
  const focusedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnceRef.current) {
        focusedOnceRef.current = true;
        return;
      }
      void load("quiet");
    }, [load]),
  );

  useEffect(
    () =>
      subscribeToAffiliateSignals(() => {
        void load("quiet");
      }),
    [load],
  );

  const go = useCallback(
    (route: string, params?: Record<string, string>) => {
      router.push((params ? { pathname: route, params } : route) as any);
    },
    [router],
  );

  // Reel actions on a promotion card: one push per tap (fast double taps)
  const navigatingRef = useRef(false);
  const openPostReel = useCallback(
    (application: AffiliateApplication, reuse: boolean) => {
      if (navigatingRef.current) return;
      navigatingRef.current = true;
      router.push({
        pathname: "/(main)/memberReels/post",
        params: {
          kind: "product",
          applicationId: String(application.id),
          ...(reuse ? { reuse: "1" } : {}),
        },
      } as any);
      setTimeout(() => {
        navigatingRef.current = false;
      }, 600);
    },
    [router],
  );

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => void load("refresh")}
      tintColor={theme.darkGreen}
      colors={[theme.darkGreen]}
    />
  );

  // ── Signed out / guest ──
  if (!signedIn) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("afpTitle")} />
        <ClassStateView
          icon="lock-closed-outline"
          title={t("afpSignInTitle")}
          message={t("afpSignInText")}
        />
      </View>
    );
  }

  // ── First load / failure before any rank answer ──
  const commerceOn = rank?.affiliate_commerce_enabled === true;
  if (
    !rank ||
    (loading &&
      (!freshRank ||
        (rank.profile.can_promote_products &&
          commerceOn &&
          !earnings &&
          !forbidden)))
  ) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("afpTitle")} />
        {loading || (!error && !forbidden) ? (
          <ClassStateView loading message={t("loading")} />
        ) : (
          <ClassStateView
            icon="cloud-offline-outline"
            title={t("afpLoadError")}
            message={error ?? forbidden ?? undefined}
            actionLabel={t("retry")}
            actionIcon="refresh"
            onAction={() => void load("initial")}
          />
        )}
      </View>
    );
  }

  const locked = !rank.profile.can_promote_products || forbidden != null;

  // ── Locked (Phase 9 §5): thresholds straight from the server ──
  if (locked) {
    const { profile, thresholds } = rank;
    const progress = getRankProgress(rank);
    const pointsLeft = Math.max(0, progress.target - progress.current);
    const lockText =
      forbidden && rank.profile.can_promote_products
        ? forbidden
        : profile.current_rank === "member"
          ? t("rankLockAffiliateMember", {
              ambassador: formatPoints(thresholds.ambassador),
              affiliate: formatPoints(thresholds.affiliate),
            })
          : profile.current_rank === "ambassador" && !profile.is_suspended
            ? t("rankLockPointsLeft", { points: formatPoints(pointsLeft) })
            : t("rankLockAffiliateActive");
    const suspendedUntil = formatAffiliateDate(profile.suspension_expires_at);
    return (
      <View style={styles.container}>
        <StackHeader title={t("afpTitle")} />
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + moderateHeightScale(28) },
          ]}
          refreshControl={refreshControl}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <HeroIntro styles={styles} theme={theme} />
          <LockedFeatureCard
            title={t("afpLockedTitle")}
            text={lockText}
            pillLabel={t("rankNameAffiliate")}
            onPress={() => go("/(main)/rank")}
            style={styles.block}
          />
          {profile.is_suspended ? (
            <InfoNote
              tone="error"
              icon="pause-circle-outline"
              title={t("rankSuspendedTitle")}
              text={
                [
                  profile.suspension_reason,
                  suspendedUntil
                    ? t("rankSuspendedUntil", { date: suspendedUntil })
                    : null,
                ]
                  .filter(Boolean)
                  .join("\n") || t("rankSuspendedText")
              }
              style={styles.block}
            />
          ) : null}
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("afpHowItWorks")}
          </Text>
          <FlowCard style={styles.stepsCard}>
            {[
              {
                icon: "shopping-search-outline" as CommunityIcon,
                text: t("afpHowStep1"),
              },
              { icon: "link-variant" as CommunityIcon, text: t("afpHowStep2") },
              {
                icon: "cash-multiple" as CommunityIcon,
                text: t("afpHowStep3"),
              },
            ].map((step, index) => (
              <View
                key={step.icon}
                style={[styles.stepRow, index > 0 && styles.stepBorder]}
              >
                <View style={styles.stepIcon}>
                  <MaterialCommunityIcons
                    name={step.icon}
                    size={iconScale(18)}
                    color={theme.buttonBack}
                  />
                </View>
                <Text style={styles.stepText}>{step.text}</Text>
              </View>
            ))}
          </FlowCard>
          <FlowButton
            label={t("afpGoToMyRank")}
            icon="emoji-events"
            onPress={() => go("/(main)/rank")}
            style={styles.block}
          />
        </ScrollView>
      </View>
    );
  }

  // ── Affiliate, but live commerce is off: client p26 "Coming Soon" ──
  if (!commerceOn) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("afpTitle")} />
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + moderateHeightScale(28) },
          ]}
          refreshControl={refreshControl}
          showsVerticalScrollIndicator={false}
        >
          <AffiliateComingSoon
            rank={rank}
            onPostReel={() =>
              go(
                rank.profile.can_publish_reels
                  ? "/(main)/memberReels/post"
                  : "/(main)/rank",
              )
            }
            // Competing reels in the feed (client Phase 2C p24)
            onChallenges={() =>
              go("/(main)/reelsFeed", { tab: "challenges" })
            }
          />
        </ScrollView>
      </View>
    );
  }

  // ── Unlocked ──
  if (!earnings) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("afpTitle")} />
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("afpLoadError")}
          message={error ?? undefined}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void load("initial")}
        />
      </View>
    );
  }

  const account = payoutAccountInfo(earnings.payout_account);
  const thisMonth = earnings.this_month;
  // Active Promotions = every approved request (server total, not just the
  // loaded preview); null when the approved list didn't load
  const activeCount = approvedTotal ?? null;
  const allApprovedLoaded =
    approvedTotal != null && approved.length >= approvedTotal;
  // Sales: §8.2 this-month count when the server sends it, else the orders of
  // every active link (only when all of them are loaded, so it's never short)
  const salesValue = thisMonth
    ? formatWholeNumber(thisMonth.sales)
    : allApprovedLoaded
      ? formatWholeNumber(
          approved.reduce(
            (sum, app) => sum + (app.tracking_link?.orders_count ?? 0),
            0,
          ),
        )
      : "—";
  // Lifetime net: paid + available + pending, minus what was paid and then
  // refunded (owed back)
  const totalEarned = Math.max(
    0,
    Math.round(
      (earnings.paid + earnings.available + earnings.pending - earnings.owed) *
        100,
    ) / 100,
  );
  const stats: {
    key: string;
    icon: CommunityIcon;
    iconColor: string;
    value: string;
    label: string;
  }[] = [
    {
      key: "active",
      icon: "bullhorn-outline",
      iconColor: theme.darkGreen,
      value: activeCount != null ? formatWholeNumber(activeCount) : "—",
      label: t("afpDbStatActive"),
    },
    {
      key: "sales",
      icon: "cart-outline",
      iconColor: theme.darkGreen,
      value: salesValue,
      label: thisMonth ? t("afpDbStatSalesMonth") : t("afpDbStatSales"),
    },
    {
      key: "pending",
      icon: "database",
      iconColor: theme.goldBorder,
      value: formatAffiliateMoney(earnings.pending),
      label: t("afpPending"),
    },
    {
      key: "total",
      icon: "wallet-outline",
      iconColor: theme.darkGreen,
      value: formatAffiliateMoney(totalEarned),
      label: t("afpDbStatTotalEarned"),
    },
  ];
  const tabs: { key: string; label: string; route: string | null }[] = [
    { key: "mine", label: t("afpTilePromotions"), route: null },
    { key: "sales", label: t("afpDbTabSales"), route: TILE_ROUTES.commissions },
    {
      key: "history",
      label: t("afpDbTabHistory"),
      route: TILE_ROUTES.promotions,
    },
    { key: "payouts", label: t("afpTilePayouts"), route: TILE_ROUTES.payouts },
  ];

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpTitle")} />
      <ScrollView
        contentContainerStyle={{
          paddingBottom: insets.bottom + moderateHeightScale(28),
        }}
        refreshControl={refreshControl}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── Hero (client QA Fix 09, screen 07) ── */}
        <LinearGradient
          colors={[theme.darkGreen, theme.darkGreenDeep]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.dashHero}
        >
          <View style={styles.dashHeroRow}>
            <View style={styles.dashMedal}>
              <MaterialCommunityIcons
                name="crown"
                size={iconScale(30)}
                color={theme.goldenBuy}
              />
            </View>
            <View
              style={styles.flex}
              accessible
              accessibilityRole="header"
              accessibilityLabel={`${t("afpDbTitle")}, ${t("afpDbSubtitle")}`}
            >
              <Text
                style={styles.dashTitle}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t("afpDbTitle")}
              </Text>
              <Text style={styles.dashSubtitle}>{t("afpDbSubtitle")}</Text>
            </View>
            <View style={styles.dashRankPill}>
              <MaterialCommunityIcons
                name="crown"
                size={iconScale(15)}
                color={theme.goldenBuy}
              />
              <Text
                style={styles.dashRankText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t("rankNameAffiliate")}
              </Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.dashBody}>
          {/* ── 4 stat tiles over the hero's bottom edge ── */}
          <View style={styles.dashStats}>
            {stats.map((stat) => (
              <View
                key={stat.key}
                style={styles.dashStat}
                accessible
                accessibilityLabel={`${stat.label}, ${stat.value}`}
              >
                <MaterialCommunityIcons
                  name={stat.icon}
                  size={iconScale(22)}
                  color={stat.iconColor}
                />
                <Text
                  style={styles.dashStatValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                >
                  {stat.value}
                </Text>
                <Text
                  style={styles.dashStatLabel}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {stat.label}
                </Text>
              </View>
            ))}
          </View>

          {/* ── Tabs: My Promotions here, the rest open their screens ── */}
          <View style={styles.dashTabs} accessibilityRole="tablist">
            {tabs.map((tab, index) => {
              const active = tab.route == null;
              return (
                <React.Fragment key={tab.key}>
                  {index > 1 ? <View style={styles.dashTabDivider} /> : null}
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => (tab.route ? go(tab.route) : undefined)}
                    disabled={active}
                    style={[styles.dashTab, active && styles.dashTabActiveWrap]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={tab.label}
                  >
                    {active ? (
                      <LinearGradient
                        colors={[theme.marketGreen, theme.darkGreen]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0, y: 1 }}
                        style={styles.dashTabActive}
                      >
                        <Text
                          style={[styles.dashTabText, styles.dashTabTextActive]}
                          numberOfLines={2}
                          adjustsFontSizeToFit
                          minimumFontScale={0.75}
                        >
                          {tab.label}
                        </Text>
                      </LinearGradient>
                    ) : (
                      <Text
                        style={styles.dashTabText}
                        numberOfLines={2}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {tab.label}
                      </Text>
                    )}
                  </TouchableOpacity>
                </React.Fragment>
              );
            })}
          </View>

          {/* ── My Active Promotions ── */}
          <View style={styles.dashSectionHead}>
            <Text style={styles.dashSectionTitle} accessibilityRole="header">
              {t("afpDbMyActive", {
                total: formatWholeNumber(activeCount ?? approved.length),
              })}
            </Text>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => go(TILE_ROUTES.products)}
              style={styles.dashPromoteButton}
              hitSlop={{ top: 4, bottom: 4 }}
              accessibilityRole="button"
              accessibilityLabel={t("afpDbPromoteNew")}
            >
              <MaterialCommunityIcons
                name="plus"
                size={iconScale(18)}
                color={theme.darkGreen}
              />
              <Text
                style={styles.dashPromoteText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t("afpDbPromoteNew")}
              </Text>
            </TouchableOpacity>
          </View>

          {approved.length === 0 && approvedFailed ? (
            <FlowCard style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>{t("afpDbPreviewError")}</Text>
              <FlowButton
                compact
                variant="outline"
                label={t("retry")}
                icon="refresh"
                onPress={() => void load("quiet")}
              />
            </FlowCard>
          ) : approved.length === 0 ? (
            <FlowCard style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>{t("afpNoActiveTitle")}</Text>
              <Text style={styles.emptyText}>{t("afpNoActiveText")}</Text>
              <FlowButton
                compact
                variant="outline"
                label={t("afpBrowseProducts")}
                icon="search"
                onPress={() => go(TILE_ROUTES.products)}
              />
            </FlowCard>
          ) : (
            <View style={styles.list}>
              {approved.map((app) => (
                <PromotionCard
                  key={app.id}
                  application={app}
                  onPress={(item) =>
                    go("/(main)/affiliate/promotion", {
                      applicationId: String(item.id),
                    })
                  }
                  onCreateReel={(item) => openPostReel(item, false)}
                  onUseProReel={(item) => openPostReel(item, true)}
                />
              ))}
              {!allApprovedLoaded ? (
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() =>
                    go(TILE_ROUTES.promotions, { status: "approved" })
                  }
                  style={styles.dashSeeAll}
                  accessibilityRole="button"
                >
                  <Text style={styles.seeAllText}>{t("seeAll")}</Text>
                  <MaterialCommunityIcons
                    name={I18nManager.isRTL ? "chevron-left" : "chevron-right"}
                    size={iconScale(18)}
                    color={theme.orangeBrownText}
                  />
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          {earnings.owed > 0 ? (
            <InfoNote
              tone="warm"
              icon="undo"
              title={t("afpOwedTitle", {
                amount: formatAffiliateMoney(earnings.owed),
              })}
              text={
                earnings.payable > 0
                  ? t("afpOwedText", {
                      amount: formatAffiliateMoney(earnings.payable),
                    })
                  : t("afpOwedTextNoPayable", {
                      amount: formatAffiliateMoney(earnings.owed),
                    })
              }
              style={styles.blockLarge}
            />
          ) : null}

          {/* ── This month (§8.2) ── */}
          {thisMonth ? (
            <>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {t("afpThisMonth")}
              </Text>
              <View style={styles.monthRow}>
                {[
                  {
                    key: "sales",
                    label: t("afpMonthSales"),
                    value: formatWholeNumber(thisMonth.sales),
                  },
                  {
                    key: "earned",
                    label: t("afpMonthEarned"),
                    value: formatAffiliateMoney(thisMonth.earned),
                  },
                  {
                    key: "paid",
                    label: t("afpMonthPaid"),
                    value: formatAffiliateMoney(thisMonth.paid),
                  },
                ].map((cell) => (
                  <FlowCard key={cell.key} style={styles.monthCell}>
                    <Text
                      style={styles.monthValue}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {cell.value}
                    </Text>
                    <Text style={styles.monthLabel} numberOfLines={1}>
                      {cell.label}
                    </Text>
                  </FlowCard>
                ))}
              </View>
            </>
          ) : null}

          {/* ── Balance + payout card (automatic, Phase 9 §6) ── */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => go(TILE_ROUTES.payouts)}
            style={[styles.payoutCard, styles.blockLarge]}
            accessibilityRole="button"
            accessibilityLabel={[
              t("afpAvailable"),
              formatAffiliateMoney(earnings.available),
              t("afpPaidSoFar"),
              formatAffiliateMoney(earnings.paid),
              t("afpPayoutsAutomatic"),
              account.label,
            ].join(", ")}
          >
            <View style={styles.payoutTop}>
              <View style={styles.payoutIcon}>
                <MaterialCommunityIcons
                  name="calendar-sync-outline"
                  size={iconScale(20)}
                  color={theme.goldTextDark}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.payoutTitle}>
                  {t("afpPayoutsAutomatic")}
                </Text>
                <Text style={styles.payoutText}>
                  {earnings.minimum_payout != null
                    ? t("afpPayoutsAutomaticText", {
                        amount: formatAffiliateMoney(earnings.minimum_payout),
                      })
                    : t("afpPayoutsAutomaticTextNoMin")}
                </Text>
              </View>
              <MaterialCommunityIcons
                name={I18nManager.isRTL ? "chevron-left" : "chevron-right"}
                size={iconScale(22)}
                color={theme.lightGreen}
              />
            </View>
            <View style={styles.dashBalanceRow}>
              <View style={styles.dashBalanceCell}>
                <Text
                  style={[styles.payoutAccountLabel, styles.dashCenter]}
                  numberOfLines={2}
                >
                  {t("afpAvailable")}
                </Text>
                <Text
                  style={styles.dashBalanceValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatAffiliateMoney(earnings.available)}
                </Text>
              </View>
              <View style={styles.dashBalanceDivider} />
              <View style={styles.dashBalanceCell}>
                <Text
                  style={[styles.payoutAccountLabel, styles.dashCenter]}
                  numberOfLines={2}
                >
                  {t("afpPaidSoFar")}
                </Text>
                <Text
                  style={styles.dashBalanceValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatAffiliateMoney(earnings.paid)}
                </Text>
              </View>
            </View>
            <View style={styles.payoutBottom}>
              <Text style={styles.payoutAccountLabel}>
                {t("afpPayoutAccount")}
              </Text>
              <StatusPill
                label={account.label}
                tone={account.tone}
                icon={account.icon}
              />
            </View>
            {earnings.payout_account?.status !== "ready" ||
            earnings.payout_account.on_hold ? (
              <Text style={styles.payoutHint}>{account.text}</Text>
            ) : null}
            <Text style={styles.payoutText}>{t("afpPendingNote")}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

function HeroIntro({
  styles,
  theme,
}: {
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        <View style={styles.heroIcon}>
          <MaterialCommunityIcons
            name="crown"
            size={iconScale(24)}
            color={theme.goldenBuy}
          />
        </View>
        <View style={styles.flex}>
          <Text style={styles.heroCaption}>{t("afpTitle")}</Text>
          <Text style={styles.heroIntroTitle}>{t("afpIntroTitle")}</Text>
        </View>
      </View>
      <Text style={[styles.heroNote, styles.heroIntroText]}>
        {t("afpIntroText")}
      </Text>
    </View>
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
      marginTop: moderateHeightScale(20),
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
    heroIntroTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroIntroText: {
      marginTop: moderateHeightScale(12),
    },
    heroNote: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    sectionTitle: {
      marginTop: moderateHeightScale(24),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    seeAllText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
    monthRow: {
      flexDirection: "row",
      gap: moderateWidthScale(10),
    },
    monthCell: {
      flex: 1,
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(4),
    },
    monthValue: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    monthLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    payoutCard: {
      backgroundColor: theme.tileGoldCream,
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      padding: moderateWidthScale(16),
      gap: moderateHeightScale(12),
    },
    payoutTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    payoutIcon: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(20),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    payoutTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    payoutText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    payoutBottom: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(8),
    },
    payoutAccountLabel: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    payoutHint: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.orangeBrownText,
    },
    list: {
      gap: moderateHeightScale(10),
    },
    // ── Unlocked dashboard (client QA Fix 09, screen 07) ──
    dashHero: {
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(18),
      paddingBottom: moderateHeightScale(58),
    },
    dashHeroRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    dashMedal: {
      width: moderateWidthScale(58),
      height: moderateWidthScale(58),
      borderRadius: moderateWidthScale(29),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.darkGreenDeep,
      borderWidth: 2,
      borderColor: theme.goldBorder,
    },
    dashTitle: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    dashSubtitle: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    dashRankPill: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
      maxWidth: "32%",
      borderWidth: 1.5,
      borderColor: theme.goldenBuy,
      borderRadius: moderateWidthScale(999),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(6),
    },
    dashRankText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    dashBody: {
      paddingHorizontal: moderateWidthScale(16),
    },
    dashStats: {
      flexDirection: "row",
      gap: moderateWidthScale(8),
      marginTop: -moderateHeightScale(42),
    },
    dashStat: {
      flex: 1,
      minHeight: heightScale(96),
      alignItems: "center",
      justifyContent: "center",
      gap: moderateHeightScale(2),
      paddingHorizontal: moderateWidthScale(4),
      paddingVertical: moderateHeightScale(10),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderLight,
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(4) },
      shadowOpacity: 0.1,
      shadowRadius: moderateWidthScale(8),
      elevation: 3,
    },
    dashStatValue: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    dashStatLabel: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.2,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textAlign: "center",
    },
    dashTabs: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: moderateHeightScale(16),
      padding: moderateWidthScale(4),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(999),
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    dashTab: {
      flex: 1,
      minHeight: heightScale(40),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(4),
    },
    dashTabActiveWrap: {
      flex: 1.25,
      paddingHorizontal: 0,
      alignSelf: "stretch",
    },
    dashTabActive: {
      flex: 1,
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: moderateWidthScale(999),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(6),
    },
    dashTabDivider: {
      width: 1,
      height: heightScale(20),
      backgroundColor: theme.borderNormal,
    },
    dashTabText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textAlign: "center",
    },
    dashTabTextActive: {
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    dashSectionHead: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(10),
      marginTop: moderateHeightScale(22),
      marginBottom: moderateHeightScale(12),
    },
    dashSectionTitle: {
      flexShrink: 1,
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    dashPromoteButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      maxWidth: "100%",
      minHeight: heightScale(36),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(999),
      borderWidth: 1.5,
      borderColor: theme.successGreen,
      backgroundColor: theme.white,
    },
    dashPromoteText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    dashSeeAll: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(2),
      minHeight: heightScale(44),
    },
    dashBalanceRow: {
      flexDirection: "row",
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(8),
    },
    dashBalanceCell: {
      flex: 1,
      alignItems: "center",
      gap: moderateHeightScale(2),
    },
    dashBalanceDivider: {
      width: 1,
      backgroundColor: theme.borderNormal,
    },
    dashCenter: { textAlign: "center" },
    dashBalanceValue: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    emptyCard: {
      padding: moderateWidthScale(16),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(8),
    },
    emptyTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    emptyText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      marginBottom: moderateHeightScale(4),
    },
    stepsCard: {
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(18),
    },
    stepRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
    },
    stepBorder: {
      borderTopWidth: 1,
      borderTopColor: theme.borderNormal,
    },
    stepIcon: {
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(18),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
    },
    stepText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
  });
