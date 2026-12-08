import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import AppImage from "@/src/components/AppImage";
import ModalizeBottomSheet from "@/src/components/modalizeBottomSheet";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { FanAvatar } from "@/src/components/ambassador/fanParts";
import {
  affiliateErrorMessage,
  errorStatus,
  formatAffiliateDate,
  formatAffiliateMoney,
  formatWholeNumber,
} from "@/src/components/affiliate/affiliateParts";
import {
  fetchBusinessAffiliateApplications,
  fetchBusinessAffiliateSales,
} from "@/src/services/affiliateService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import type {
  BusinessAffiliateSale,
  BusinessAffiliateSales,
  BusinessAffiliateSalesPeriod,
} from "@/src/types/affiliateProgram";

type CommunityIcon = keyof typeof MaterialCommunityIcons.glyphMap;

const PER_PAGE = 20;
const APPLICATIONS_PATH =
  "/(main)/dashboard/(account)/(businessProfileSettings)/affiliateApplications";
const PRODUCTS_PATH =
  "/(main)/dashboard/(account)/(businessProfileSettings)/products";

/**
 * Pro "Affiliate Sales & Commissions" (client Screen 09, QA guide Part 4 §3):
 * totals, product performance, commission payouts and top affiliates from
 * GET /api/business/affiliates/sales. FreshPass pays affiliates itself (the
 * commission is taken with each payment), so there is no "Pay Affiliates".
 */
export default function AffiliateSalesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  const [period, setPeriod] = useState<BusinessAffiliateSalesPeriod>("this_month");
  const [periodOpen, setPeriodOpen] = useState(false);
  const [data, setData] = useState<BusinessAffiliateSales | null>(null);
  const [sales, setSales] = useState<BusinessAffiliateSale[]>([]);
  const [activeAffiliates, setActiveAffiliates] = useState<number | null>(null);
  const [pendingRequests, setPendingRequests] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<{ message: string; forbidden: boolean } | null>(
    null,
  );
  // Newest request wins (period change / refresh while one is in flight)
  const requestRef = useRef(0);

  const load = useCallback(
    async (mode: "initial" | "refresh", which: BusinessAffiliateSalesPeriod) => {
      const id = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [result, apps] = await Promise.all([
          fetchBusinessAffiliateSales({ period: which, page: 1, perPage: PER_PAGE }),
          // Approved / pending counts for the stat card and the tab
          fetchBusinessAffiliateApplications({ page: 1, perPage: 1 }).catch(
            () => null,
          ),
        ]);
        if (id !== requestRef.current) return;
        setData(result);
        setSales(result.sales);
        setActiveAffiliates(apps?.counts?.approved ?? null);
        setPendingRequests(apps?.counts?.pending ?? null);
      } catch (err) {
        if (id !== requestRef.current || isRequestCanceled(err)) return;
        Logger.warn("Affiliate sales failed:", err);
        setError({
          message: affiliateErrorMessage(err, t("afpSalesLoadError")),
          forbidden: errorStatus(err) === 403,
        });
      } finally {
        if (id === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [t],
  );

  useFocusEffect(
    useCallback(() => {
      void load("initial", period);
    }, [load, period]),
  );

  const loadMore = useCallback(async () => {
    if (!data || loadingMore) return;
    const next = data.pagination.current_page + 1;
    if (next > data.pagination.last_page) return;
    const id = requestRef.current;
    setLoadingMore(true);
    try {
      const result = await fetchBusinessAffiliateSales({
        period,
        page: next,
        perPage: PER_PAGE,
      });
      if (id !== requestRef.current) return;
      setData((prev) => (prev ? { ...prev, pagination: result.pagination } : prev));
      setSales((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        return [...prev, ...result.sales.filter((s) => !seen.has(s.id))];
      });
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Affiliate sales page failed:", err);
    } finally {
      setLoadingMore(false);
    }
  }, [data, loadingMore, period]);

  const currency = data?.currency ?? "USD";
  const money = (value: number) => formatAffiliateMoney(value, currency);
  const periodLabel =
    period === "this_month" ? t("afpSalesThisMonth") : t("afpSalesAllTime");

  const header = (
    <View style={styles.titleRow}>
      <LinearGradient
        colors={[theme.marketGreen, theme.darkGreen]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.titleTile}
      >
        <MaterialCommunityIcons
          name="storefront-outline"
          size={iconScale(30)}
          color={theme.goldenBuy}
        />
      </LinearGradient>
      <View style={styles.flex} accessible accessibilityRole="header">
        <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75}>
          {t("afpSalesTitle")}
        </Text>
        <Text style={styles.subtitle}>{t("afpSalesSubtitle")}</Text>
      </View>
    </View>
  );

  const renderBody = () => {
    if (loading && !data) return <ClassStateView loading message={t("loading")} />;
    if (error && !data) {
      return (
        <ClassStateView
          icon={error.forbidden ? "lock-closed-outline" : "cloud-offline-outline"}
          title={error.forbidden ? error.message : t("afpSalesLoadError")}
          message={error.forbidden ? undefined : error.message}
          actionLabel={error.forbidden ? undefined : t("retry")}
          actionIcon="refresh"
          onAction={error.forbidden ? undefined : () => void load("initial", period)}
        />
      );
    }
    if (!data) return null;
    const { summary } = data;

    const stats: {
      key: string;
      icon: CommunityIcon;
      value: string;
      label: string;
      bg: string;
      iconColor: string;
      dark?: boolean;
    }[] = [
      {
        key: "orders",
        icon: "cart-outline",
        value: formatWholeNumber(summary.orders),
        label: t("afpSalesStatSales"),
        bg: theme.darkGreen,
        iconColor: theme.white,
        dark: true,
      },
      {
        key: "affiliates",
        icon: "account-group-outline",
        value: activeAffiliates == null ? "—" : formatWholeNumber(activeAffiliates),
        label: t("afpSalesStatAffiliates"),
        bg: theme.tileGoldCream,
        iconColor: theme.orangeBrownText,
      },
      {
        key: "revenue",
        icon: "database",
        value: money(summary.revenue),
        label: t("afpSalesStatRevenue"),
        bg: theme.mintTint,
        iconColor: theme.successGreen,
      },
      {
        key: "due",
        icon: "percent-circle-outline",
        value: money(summary.commissions_due),
        label: t("afpSalesStatDue"),
        bg: theme.tileGoldCream,
        iconColor: theme.goldTextDark,
      },
    ];

    const nextPayout = formatAffiliateDate(data.next_payout_at);

    return (
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("refresh", period)}
            tintColor={theme.darkGreen}
          />
        }
      >
        {header}

        {/* ── Stat cards (2 × 2) ── */}
        <View style={styles.statGrid}>
          {stats.map((card) => (
            <View
              key={card.key}
              style={[styles.stat, { backgroundColor: card.bg }]}
              accessible
              accessibilityLabel={`${card.label}, ${card.value}`}
            >
              <MaterialCommunityIcons
                name={card.icon}
                size={iconScale(24)}
                color={card.iconColor}
              />
              <Text
                style={[styles.statValue, card.dark && styles.textLight]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.55}
              >
                {card.value}
              </Text>
              <Text
                style={[styles.statLabel, card.dark && styles.textLight]}
                numberOfLines={2}
              >
                {card.label}
              </Text>
            </View>
          ))}
        </View>

        {/* ── Section tabs (Performance here; the others open their screens) ── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
        >
          <View style={[styles.tab, styles.tabOn]}>
            <Text style={[styles.tabText, styles.tabTextOn]} numberOfLines={1}>
              {t("afpSalesTabPerformance")}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.tab}
            activeOpacity={0.8}
            onPress={() => router.push(APPLICATIONS_PATH as any)}
            accessibilityRole="button"
          >
            <Text style={styles.tabText} numberOfLines={1}>
              {pendingRequests
                ? t("afpSalesTabApplicationsCount", { count: pendingRequests })
                : t("afpSalesTabApplications")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.tab}
            activeOpacity={0.8}
            onPress={() => router.push(PRODUCTS_PATH as any)}
            accessibilityRole="button"
          >
            <Text style={styles.tabText} numberOfLines={1}>
              {t("afpSalesTabProducts")}
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {/* ── Product performance ── */}
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("afpSalesProductPerformance")}
          </Text>
          <TouchableOpacity
            style={styles.periodBtn}
            activeOpacity={0.8}
            onPress={() => setPeriodOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`${t("afpSalesPeriod")}: ${periodLabel}`}
          >
            <MaterialCommunityIcons
              name="calendar-month-outline"
              size={iconScale(18)}
              color={theme.darkGreen}
            />
            <Text style={styles.periodText} numberOfLines={1}>
              {periodLabel}
            </Text>
            <MaterialCommunityIcons
              name="chevron-down"
              size={iconScale(18)}
              color={theme.darkGreen}
            />
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          {data.products.length === 0 ? (
            <Text style={styles.emptyText}>{t("afpSalesNoProducts")}</Text>
          ) : (
            data.products.map((product, index) => (
              <View
                key={`${product.id ?? "x"}-${index}`}
                style={[styles.productRow, index > 0 && styles.rowDivider]}
              >
                <AppImage
                  uri={resolveApiImageUrl(product.image_url) || undefined}
                  style={styles.productImage}
                  resizeMode="cover"
                  iconSize={moderateWidthScale(20)}
                />
                <Text style={styles.productName} numberOfLines={2}>
                  {product.name || t("afpSalesDeletedProduct")}
                </Text>
                <Metric
                  icon="cart-outline"
                  value={formatWholeNumber(product.orders)}
                  label={t("afpSalesColSales")}
                  styles={styles}
                  theme={theme}
                />
                <Metric
                  icon="tag-outline"
                  value={money(product.revenue)}
                  label={t("afpSalesColRevenue")}
                  styles={styles}
                  theme={theme}
                />
                <Metric
                  icon="database"
                  value={money(product.commission)}
                  label={t("afpSalesColCommission")}
                  styles={styles}
                  theme={theme}
                  gold
                />
              </View>
            ))
          )}
        </View>

        {/* ── Commission payouts (paid by FreshPass, no Pay Affiliates) ── */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <MaterialCommunityIcons
              name="wallet-outline"
              size={iconScale(24)}
              color={theme.darkGreen}
            />
            <Text style={styles.cardTitle} accessibilityRole="header">
              {t("afpSalesPayouts")}
            </Text>
          </View>
          <KeyRow label={t("afpSalesStatDue")} value={money(summary.commissions_due)} styles={styles} />
          <KeyRow label={t("afpSalesCommissionsPaid")} value={money(summary.commissions_paid)} styles={styles} />
          <KeyRow
            label={t("afpSalesNextPayout")}
            value={nextPayout ?? t("afpSalesNextPayoutNone")}
            styles={styles}
          />
          <View style={styles.autoNote}>
            <MaterialCommunityIcons
              name="check-decagram"
              size={iconScale(18)}
              color={theme.successGreen}
            />
            <Text style={styles.autoNoteText}>{t("afpSalesAutoPayNote")}</Text>
          </View>
        </View>

        {/* ── Your earnings on affiliate sales ── */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <MaterialCommunityIcons
              name="cash-multiple"
              size={iconScale(24)}
              color={theme.darkGreen}
            />
            <Text style={styles.cardTitle} accessibilityRole="header">
              {t("afpSalesBreakdown")}
            </Text>
          </View>
          <KeyRow label={t("afpSalesStatRevenue")} value={money(summary.revenue)} styles={styles} />
          <KeyRow label={t("afpSalesAffiliateCommissions")} value={`− ${money(summary.commissions)}`} styles={styles} />
          <KeyRow label={t("afpSalesPlatformFees")} value={`− ${money(summary.platform_fees)}`} styles={styles} />
          <KeyRow label={t("afpSalesSellerNet")} value={money(summary.seller_net)} styles={styles} strong />
          <Text style={styles.footNote}>{t("afpSalesNetNote")}</Text>
        </View>

        {/* ── Top performing affiliates ── */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <MaterialCommunityIcons
              name="crown"
              size={iconScale(24)}
              color={theme.goldenBuy}
            />
            <Text style={styles.cardTitle} accessibilityRole="header">
              {t("afpSalesTopAffiliates")}
            </Text>
          </View>
          {data.top_affiliates.length === 0 ? (
            <Text style={styles.emptyText}>{t("afpSalesNoAffiliates")}</Text>
          ) : (
            data.top_affiliates.map((affiliate, index) => {
              const name = affiliate.name || affiliate.username || t("fanMemberFallback");
              const open = affiliate.username
                ? () =>
                    router.push({
                      pathname: "/(main)/fanProfile/u/[username]",
                      params: { username: affiliate.username },
                    } as any)
                : undefined;
              return (
                <TouchableOpacity
                  key={affiliate.id}
                  style={[styles.affRow, index > 0 && styles.rowDivider]}
                  activeOpacity={open ? 0.8 : 1}
                  disabled={!open}
                  onPress={open}
                  accessibilityRole={open ? "button" : undefined}
                  accessibilityLabel={`${index + 1}. ${name}, ${t("afpSalesAffSales", {
                    count: affiliate.orders,
                  })}, ${money(affiliate.commission)}`}
                >
                  <View
                    style={[
                      styles.medal,
                      index === 0 && styles.medalGold,
                      index === 1 && styles.medalSilver,
                      index === 2 && styles.medalBronze,
                    ]}
                  >
                    <Text style={styles.medalText}>{index + 1}</Text>
                  </View>
                  <FanAvatar
                    uri={resolveApiImageUrl(affiliate.photo_url)}
                    name={name}
                    size={moderateWidthScale(40)}
                  />
                  <Text style={styles.affName} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={styles.affStats} numberOfLines={1}>
                    {t("afpSalesAffSales", { count: affiliate.orders })} |{" "}
                    {money(affiliate.commission)}
                  </Text>
                  {open ? (
                    <MaterialCommunityIcons
                      name="chevron-right"
                      size={iconScale(20)}
                      color={theme.darkGreen}
                    />
                  ) : null}
                </TouchableOpacity>
              );
            })
          )}
        </View>

        {/* ── Recent sales ── */}
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("afpSalesRecent")}
        </Text>
        <View style={styles.card}>
          {sales.length === 0 ? (
            <Text style={styles.emptyText}>{t("afpSalesNoSales")}</Text>
          ) : (
            sales.map((sale, index) => (
              <View key={sale.id} style={[styles.saleRow, index > 0 && styles.rowDivider]}>
                <View style={styles.saleTop}>
                  <Text style={styles.saleProduct} numberOfLines={1}>
                    {sale.product?.name || t("afpSalesDeletedProduct")}
                  </Text>
                  <View style={styles.statusPill}>
                    <Text style={styles.statusText} numberOfLines={1}>
                      {sale.status_label}
                    </Text>
                  </View>
                </View>
                <Text style={styles.saleMeta} numberOfLines={1}>
                  {[
                    sale.affiliate?.name || sale.affiliate?.username,
                    formatAffiliateDate(sale.sold_at),
                    sale.order_id != null ? t("afpSalesOrderNo", { id: sale.order_id }) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <View style={styles.saleNums}>
                  <SaleNum label={t("afpSalesColSale")} value={money(sale.sale_amount)} styles={styles} />
                  <SaleNum
                    label={t("afpSalesColCommissionRate", { rate: sale.commission_rate })}
                    value={money(sale.commission_amount)}
                    styles={styles}
                  />
                  <SaleNum label={t("afpSalesColFee")} value={money(sale.platform_fee)} styles={styles} />
                  <SaleNum label={t("afpSalesColNet")} value={money(sale.seller_net)} styles={styles} strong />
                </View>
                {sale.refunded_amount > 0 ? (
                  <Text style={styles.refundText}>
                    {t("afpSalesRefunded", { amount: money(sale.refunded_amount) })}
                  </Text>
                ) : null}
              </View>
            ))
          )}
          {data.pagination.current_page < data.pagination.last_page ? (
            <TouchableOpacity
              style={styles.moreBtn}
              activeOpacity={0.8}
              onPress={() => void loadMore()}
              disabled={loadingMore}
              accessibilityRole="button"
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={theme.darkGreen} />
              ) : (
                <Text style={styles.moreText}>{t("afpSalesLoadMore")}</Text>
              )}
            </TouchableOpacity>
          ) : null}
        </View>

        {/* ── How it works ── */}
        <View style={styles.howCard}>
          <View style={styles.cardHead}>
            <MaterialCommunityIcons
              name="information-outline"
              size={iconScale(24)}
              color={theme.darkGreen}
            />
            <Text style={styles.cardTitle} accessibilityRole="header">
              {t("afpSalesHowTitle")}
            </Text>
          </View>
          {[t("afpSalesHow1"), t("afpSalesHow2"), t("afpSalesHow3")].map((line) => (
            <View key={line} style={styles.howRow}>
              <MaterialCommunityIcons
                name="check-circle"
                size={iconScale(18)}
                color={theme.successGreen}
              />
              <Text style={styles.howText}>{line}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpSalesHeader")} />
      {renderBody()}
      <ModalizeBottomSheet
        visible={periodOpen}
        onClose={() => setPeriodOpen(false)}
        title={t("afpSalesPeriod")}
      >
        {(["this_month", "all"] as const).map((key) => {
          const on = period === key;
          return (
            <TouchableOpacity
              key={key}
              style={styles.periodRow}
              activeOpacity={0.8}
              onPress={() => {
                setPeriodOpen(false);
                if (!on) {
                  setData(null);
                  setSales([]);
                  setLoading(true);
                  setPeriod(key);
                }
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.periodRowText, on && styles.periodRowTextOn]}>
                {key === "this_month" ? t("afpSalesThisMonth") : t("afpSalesAllTime")}
              </Text>
              {on ? (
                <MaterialCommunityIcons
                  name="check"
                  size={iconScale(20)}
                  color={theme.darkGreen}
                />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ModalizeBottomSheet>
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

function Metric({
  icon,
  value,
  label,
  styles,
  theme,
  gold = false,
}: {
  icon: CommunityIcon;
  value: string;
  label: string;
  styles: Styles;
  theme: Theme;
  gold?: boolean;
}) {
  return (
    <View style={styles.metric} accessible accessibilityLabel={`${label}, ${value}`}>
      <MaterialCommunityIcons
        name={icon}
        size={iconScale(18)}
        color={gold ? theme.goldTextDark : theme.darkGreen}
      />
      <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {value}
      </Text>
      <Text
        style={styles.metricLabel}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {label}
      </Text>
    </View>
  );
}

function KeyRow({
  label,
  value,
  styles,
  strong = false,
}: {
  label: string;
  value: string;
  styles: Styles;
  strong?: boolean;
}) {
  return (
    <View style={styles.keyRow}>
      <Text style={[styles.keyLabel, strong && styles.keyStrong]}>{label}</Text>
      <Text style={[styles.keyValue, strong && styles.keyStrong]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function SaleNum({
  label,
  value,
  styles,
  strong = false,
}: {
  label: string;
  value: string;
  styles: Styles;
  strong?: boolean;
}) {
  return (
    <View style={styles.saleNum}>
      <Text style={styles.saleNumLabel} numberOfLines={2}>
        {label}
      </Text>
      <Text
        style={[styles.saleNumValue, strong && styles.keyStrong]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {value}
      </Text>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    flex: { flex: 1 },
    content: {
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
      gap: moderateHeightScale(14),
    },
    titleRow: { flexDirection: "row", alignItems: "center", gap: moderateWidthScale(12) },
    titleTile: {
      width: moderateWidthScale(54),
      height: moderateWidthScale(54),
      borderRadius: moderateWidthScale(14),
      alignItems: "center",
      justifyContent: "center",
    },
    title: { fontSize: fontSize.size22, fontFamily: fonts.fontBold, color: theme.darkGreen },
    subtitle: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      marginTop: moderateHeightScale(2),
    },
    statGrid: { flexDirection: "row", flexWrap: "wrap", gap: moderateWidthScale(8) },
    stat: {
      width: "48.6%",
      flexGrow: 1,
      minHeight: heightScale(98),
      alignItems: "center",
      justifyContent: "center",
      gap: moderateHeightScale(2),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    statValue: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    statLabel: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textAlign: "center",
    },
    textLight: { color: theme.white },
    tabs: {
      gap: moderateWidthScale(6),
      padding: moderateWidthScale(4),
      borderRadius: moderateWidthScale(24),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    tab: {
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(9),
      borderRadius: moderateWidthScale(20),
    },
    tabOn: { backgroundColor: theme.darkGreen },
    tabText: { fontSize: fontSize.size14, fontFamily: fonts.fontMedium, color: theme.darkGreen },
    tabTextOn: { color: theme.white, fontFamily: fonts.fontBold },
    sectionHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(8),
    },
    sectionTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      flexShrink: 1,
    },
    periodBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(7),
      borderRadius: moderateWidthScale(20),
      borderWidth: 1,
      borderColor: theme.lightGreen16,
      backgroundColor: theme.white,
      minHeight: 40,
    },
    periodText: { fontSize: fontSize.size13, fontFamily: fonts.fontMedium, color: theme.darkGreen },
    card: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
      gap: moderateHeightScale(4),
    },
    cardHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      marginBottom: moderateHeightScale(6),
    },
    cardTitle: { fontSize: fontSize.size16, fontFamily: fonts.fontBold, color: theme.darkGreen, flex: 1 },
    rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
    productRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(10),
    },
    productImage: {
      width: moderateWidthScale(48),
      height: moderateWidthScale(48),
      borderRadius: moderateWidthScale(10),
    },
    productName: {
      flex: 1.3,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    metric: { flex: 1, alignItems: "center", gap: moderateHeightScale(1) },
    metricValue: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    metricLabel: { fontSize: fontSize.size11, fontFamily: fonts.fontRegular, color: theme.lightGreen5 },
    keyRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(7),
      borderTopWidth: 1,
      borderTopColor: theme.borderLight,
    },
    keyLabel: { flex: 1, fontSize: fontSize.size14, fontFamily: fonts.fontRegular, color: theme.darkGreen },
    keyValue: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    keyStrong: { fontFamily: fonts.fontBold },
    autoNote: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(6),
      padding: moderateWidthScale(10),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.mintTint,
    },
    autoNoteText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    footNote: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
    },
    affRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(8),
      minHeight: 48,
    },
    medal: {
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(13),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen16,
    },
    medalGold: { backgroundColor: theme.goldenBuy },
    medalSilver: { backgroundColor: "#C9CED6" },
    medalBronze: { backgroundColor: "#D9A066" },
    medalText: { fontSize: fontSize.size12, fontFamily: fonts.fontBold, color: theme.darkGreen },
    affName: { flex: 1, fontSize: fontSize.size14, fontFamily: fonts.fontBold, color: theme.darkGreen },
    affStats: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    emptyText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
      paddingVertical: moderateHeightScale(8),
      textAlign: "center",
    },
    saleRow: { paddingVertical: moderateHeightScale(10), gap: moderateHeightScale(4) },
    saleTop: { flexDirection: "row", alignItems: "center", gap: moderateWidthScale(8) },
    saleProduct: { flex: 1, fontSize: fontSize.size14, fontFamily: fonts.fontBold, color: theme.darkGreen },
    statusPill: {
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(3),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.tileGoldCream,
      maxWidth: "50%",
    },
    statusText: { fontSize: fontSize.size11, fontFamily: fonts.fontMedium, color: theme.goldTextDark },
    saleMeta: { fontSize: fontSize.size12, fontFamily: fonts.fontRegular, color: theme.lightGreen5 },
    saleNums: { flexDirection: "row", gap: moderateWidthScale(6), marginTop: moderateHeightScale(2) },
    saleNum: { flex: 1 },
    saleNumLabel: { fontSize: fontSize.size11, fontFamily: fonts.fontRegular, color: theme.lightGreen5 },
    saleNumValue: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    refundText: { fontSize: fontSize.size12, fontFamily: fonts.fontRegular, color: theme.orangeBrownText },
    moreBtn: {
      alignItems: "center",
      justifyContent: "center",
      minHeight: 44,
      marginTop: moderateHeightScale(4),
    },
    moreText: { fontSize: fontSize.size14, fontFamily: fonts.fontBold, color: theme.darkGreen },
    howCard: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.mintTint,
      gap: moderateHeightScale(6),
    },
    howRow: { flexDirection: "row", alignItems: "flex-start", gap: moderateWidthScale(8) },
    howText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    periodRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 52,
      paddingHorizontal: moderateWidthScale(4),
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
    },
    periodRowText: { fontSize: fontSize.size15, fontFamily: fonts.fontRegular, color: theme.darkGreen },
    periodRowTextOn: { fontFamily: fonts.fontBold },
  });
