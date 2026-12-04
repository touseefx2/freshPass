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
import { ClassStateView } from "@/src/components/masterClasses/parts";
import {
  LockedFeatureCard,
  StatusPill,
  type CommunityIcon,
} from "@/src/components/ambassador/parts";
import {
  AffiliateThumb,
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
import { fetchRank, getCachedRank, getRankProgress } from "@/src/services/rankService";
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Earnings answered 403: the server says this user can't use the program
  const [forbidden, setForbidden] = useState<string | null>(null);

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
        } catch (err) {
          if (isRequestCanceled(err)) throw err;
          Logger.warn("Affiliate: rank failed:", err);
          rankData = getCachedRank();
          if (!rankData) throw err;
        }
        if (request !== requestRef.current) return;
        setRank(rankData);
        if (!rankData.profile.can_promote_products) {
          // Locked: never call the affiliate endpoints
          setForbidden(null);
          return;
        }
        const [earningsData, approvedPage] = await Promise.all([
          fetchAffiliateEarnings(),
          fetchAffiliateApplications({ status: "approved", page: 1, perPage: 3 }).catch(
            (err) => {
              Logger.warn("Affiliate: approved preview failed:", err);
              return null;
            },
          ),
        ]);
        if (request !== requestRef.current) return;
        setForbidden(null);
        setEarnings(earningsData);
        if (approvedPage) {
          setApproved(approvedPage.applications.slice(0, 3));
        }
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
  if (!rank || (loading && rank.profile.can_promote_products && !earnings && !forbidden)) {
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
                  suspendedUntil ? t("rankSuspendedUntil", { date: suspendedUntil }) : null,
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
              { icon: "shopping-search-outline" as CommunityIcon, text: t("afpHowStep1") },
              { icon: "link-variant" as CommunityIcon, text: t("afpHowStep2") },
              { icon: "cash-multiple" as CommunityIcon, text: t("afpHowStep3") },
            ].map((step, index) => (
              <View key={step.icon} style={[styles.stepRow, index > 0 && styles.stepBorder]}>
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
  const tiles: { key: TileKey; icon: CommunityIcon; title: string; text: string }[] = [
    {
      key: "products",
      icon: "shopping-search-outline",
      title: t("afpTileProducts"),
      text: t("afpTileProductsText"),
    },
    {
      key: "promotions",
      icon: "link-variant",
      title: t("afpTilePromotions"),
      text: t("afpTilePromotionsText"),
    },
    {
      key: "commissions",
      icon: "cash-multiple",
      title: t("afpTileCommissions"),
      text: t("afpTileCommissionsText"),
    },
    {
      key: "payouts",
      icon: "bank-transfer",
      title: t("afpTilePayouts"),
      text: t("afpTilePayoutsText"),
    },
  ];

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
        {/* ── Hero: balance ── */}
        <View
          style={styles.hero}
          accessible
          accessibilityLabel={[
            t("afpAvailable"),
            formatAffiliateMoney(earnings.available),
            t("afpPending"),
            formatAffiliateMoney(earnings.pending),
            t("afpPaidSoFar"),
            formatAffiliateMoney(earnings.paid),
          ].join(", ")}
        >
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
              <Text style={styles.heroSub}>{t("afpAvailable")}</Text>
            </View>
          </View>
          <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
            {formatAffiliateMoney(earnings.available)}
          </Text>
          <View style={styles.heroRow}>
            <View style={styles.heroCell}>
              <Text style={styles.heroCellLabel}>{t("afpPending")}</Text>
              <Text style={styles.heroCellValue}>
                {formatAffiliateMoney(earnings.pending)}
              </Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroCell}>
              <Text style={styles.heroCellLabel}>{t("afpPaidSoFar")}</Text>
              <Text style={styles.heroCellValue}>
                {formatAffiliateMoney(earnings.paid)}
              </Text>
            </View>
          </View>
          <Text style={styles.heroNote}>{t("afpPendingNote")}</Text>
        </View>

        {earnings.owed > 0 ? (
          <InfoNote
            tone="warm"
            icon="undo"
            title={t("afpOwedTitle", { amount: formatAffiliateMoney(earnings.owed) })}
            text={
              earnings.payable > 0
                ? t("afpOwedText", { amount: formatAffiliateMoney(earnings.payable) })
                : t("afpOwedTextNoPayable", {
                    amount: formatAffiliateMoney(earnings.owed),
                  })
            }
            style={styles.block}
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
                  <Text style={styles.monthValue} numberOfLines={1} adjustsFontSizeToFit>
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

        {/* ── Payout card (automatic, Phase 9 §6) ── */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => go(TILE_ROUTES.payouts)}
          style={[styles.payoutCard, styles.blockLarge]}
          accessibilityRole="button"
          accessibilityLabel={[t("afpPayoutsAutomatic"), account.label].join(", ")}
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
              <Text style={styles.payoutTitle}>{t("afpPayoutsAutomatic")}</Text>
              <Text style={styles.payoutText}>
                {earnings.minimum_payout != null
                  ? t("afpPayoutsAutomaticText", {
                      amount: formatAffiliateMoney(earnings.minimum_payout),
                    })
                  : t("afpPayoutsAutomaticTextNoMin")}
              </Text>
            </View>
            <MaterialCommunityIcons
              name="chevron-right"
              size={iconScale(22)}
              color={theme.lightGreen}
            />
          </View>
          <View style={styles.payoutBottom}>
            <Text style={styles.payoutAccountLabel}>{t("afpPayoutAccount")}</Text>
            <StatusPill label={account.label} tone={account.tone} icon={account.icon} />
          </View>
          {earnings.payout_account?.status !== "ready" || earnings.payout_account.on_hold ? (
            <Text style={styles.payoutHint}>{account.text}</Text>
          ) : null}
        </TouchableOpacity>

        {/* ── Tiles ── */}
        <View style={styles.tiles}>
          {tiles.map((tile) => (
            <TouchableOpacity
              key={tile.key}
              activeOpacity={0.85}
              onPress={() => go(TILE_ROUTES[tile.key])}
              style={styles.tile}
              accessibilityRole="button"
              accessibilityLabel={`${tile.title}, ${tile.text}`}
            >
              <View style={styles.tileIcon}>
                <MaterialCommunityIcons
                  name={tile.icon}
                  size={iconScale(22)}
                  color={theme.buttonBack}
                />
              </View>
              <Text style={styles.tileTitle} numberOfLines={2}>
                {tile.title}
              </Text>
              <Text style={styles.tileText} numberOfLines={2}>
                {tile.text}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ── Active promotions preview ── */}
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, styles.sectionTitleInline]} accessibilityRole="header">
            {t("afpActivePromotions")}
          </Text>
          {approved.length > 0 ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => go(TILE_ROUTES.promotions, { status: "approved" })}
              style={styles.seeAll}
              accessibilityRole="button"
            >
              <Text style={styles.seeAllText}>{t("seeAll")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {approved.length === 0 ? (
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
              <TouchableOpacity
                key={app.id}
                activeOpacity={0.85}
                onPress={() => go(TILE_ROUTES.promotions, { status: "approved" })}
                style={styles.promoRow}
                accessibilityRole="button"
                accessibilityLabel={[
                  app.product?.name,
                  app.business?.title,
                  t("afpStatClicks"),
                  formatWholeNumber(app.tracking_link?.clicks_count),
                  t("afpStatOrders"),
                  formatWholeNumber(app.tracking_link?.orders_count),
                  t("afpStatEarned"),
                  formatAffiliateMoney(app.tracking_link?.earned_amount),
                ]
                  .filter(Boolean)
                  .join(", ")}
              >
                <AffiliateThumb uri={app.product?.image_url} size={moderateWidthScale(48)} />
                <View style={styles.flex}>
                  <Text style={styles.promoName} numberOfLines={1}>
                    {app.product?.name ?? t("afpProductFallback")}
                  </Text>
                  {app.business?.title ? (
                    <Text style={styles.promoMeta} numberOfLines={1}>
                      {app.business.title}
                    </Text>
                  ) : null}
                  <Text style={styles.promoStats} numberOfLines={1}>
                    {t("afpPreviewStats", {
                      clicks: formatWholeNumber(app.tracking_link?.clicks_count),
                      orders: formatWholeNumber(app.tracking_link?.orders_count),
                    })}
                  </Text>
                </View>
                <Text style={styles.promoEarned}>
                  {formatAffiliateMoney(app.tracking_link?.earned_amount)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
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
          <MaterialCommunityIcons name="crown" size={iconScale(24)} color={theme.goldenBuy} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.heroCaption}>{t("afpTitle")}</Text>
          <Text style={styles.heroIntroTitle}>{t("afpIntroTitle")}</Text>
        </View>
      </View>
      <Text style={[styles.heroNote, styles.heroIntroText]}>{t("afpIntroText")}</Text>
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
    heroSub: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroIntroTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroIntroText: {
      marginTop: moderateHeightScale(12),
    },
    heroAmount: {
      marginTop: moderateHeightScale(14),
      fontSize: fontSize.size34,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
      fontVariant: ["tabular-nums"],
    },
    heroRow: {
      flexDirection: "row",
      marginTop: moderateHeightScale(14),
      backgroundColor: theme.white15,
      borderRadius: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
    },
    heroCell: {
      flex: 1,
      alignItems: "center",
      gap: moderateHeightScale(2),
    },
    heroDivider: {
      width: 1,
      backgroundColor: theme.white15,
    },
    heroCellLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white70,
    },
    heroCellValue: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.white,
      fontVariant: ["tabular-nums"],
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
    sectionTitleInline: {
      flex: 1,
      marginTop: 0,
      marginBottom: 0,
    },
    sectionHead: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: moderateHeightScale(24),
      marginBottom: moderateHeightScale(6),
    },
    seeAll: {
      minHeight: heightScale(44),
      minWidth: moderateWidthScale(44),
      justifyContent: "center",
      alignItems: "flex-end",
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
    tiles: {
      marginTop: moderateHeightScale(20),
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(10),
    },
    tile: {
      flexBasis: "47%",
      flexGrow: 1,
      minHeight: heightScale(118),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      padding: moderateWidthScale(14),
      gap: moderateHeightScale(6),
    },
    tileIcon: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(12),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
      marginBottom: moderateHeightScale(2),
    },
    tileTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    tileText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    list: {
      gap: moderateHeightScale(10),
    },
    promoRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
      minHeight: heightScale(64),
    },
    promoName: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    promoMeta: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    promoStats: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    promoEarned: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.successGreen,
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
