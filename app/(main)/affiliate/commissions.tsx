import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import dayjs from "dayjs";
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
import { ClassStateView } from "@/src/components/masterClasses/parts";
import {
  AffiliateThumb,
  COMMISSION_STATUS_KEYS,
  affiliateErrorMessage,
  commissionStatusLabel,
  formatAffiliateDate,
  formatAffiliateMoney,
  formatPercent,
  useSignedIn,
} from "@/src/components/affiliate/affiliateParts";
import {
  AFFILIATE_SECTION_ROUTES,
  AffiliateSectionTabs,
  TrackingStatCards,
  TrackingTitle,
  useAffiliateEarnings,
} from "@/src/components/affiliate/trackingParts";
import { usePagedList } from "@/src/components/affiliate/usePagedList";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { fetchAffiliateCommissions } from "@/src/services/affiliateService";
import type {
  AffiliateCommission,
  AffiliateCommissionStatus,
} from "@/src/types/affiliateProgram";
import AffiliateCommerceGate from "@/src/components/affiliate/AffiliateCommerceGate";

type CommunityIcon = React.ComponentProps<
  typeof MaterialCommunityIcons
>["name"];

const PER_PAGE = 20;

type StatusFilter = "all" | AffiliateCommissionStatus;
type Period = "this_month" | "last_month" | "all";

const PERIODS: Period[] = ["this_month", "last_month", "all"];

const commissionKey = (c: AffiliateCommission) => c.id;

function toFilter(value: string | undefined): StatusFilter {
  return (COMMISSION_STATUS_KEYS as string[]).includes(value ?? "")
    ? (value as AffiliateCommissionStatus)
    : "all";
}

/** Local calendar month (by sale date, Phase 9 §8.2 from / to). */
function periodRange(period: Period): { from: string; to: string } | null {
  if (period === "all") return null;
  const month =
    period === "this_month" ? dayjs() : dayjs().subtract(1, "month");
  return {
    from: month.startOf("month").format("YYYY-MM-DD"),
    to: month.endOf("month").format("YYYY-MM-DD"),
  };
}

function periodLabel(period: Period, t: (key: string) => string): string {
  if (period === "this_month") return t("afpCtPeriodThisMonth");
  if (period === "last_month") return t("afpCtPeriodLastMonth");
  return t("afpCtPeriodAll");
}

/** Status pill: main word + small reason, as in the Screen 08 sample. */
function statusLook(
  status: AffiliateCommissionStatus,
  theme: Theme,
  t: (key: string) => string,
): { main: string; sub: string; icon: CommunityIcon; bg: string; fg: string } {
  switch (status) {
    case "pending":
      return {
        main: t("afpCtStatusPending"),
        sub: t("afpCtSubInReview"),
        icon: "clock-outline",
        bg: theme.tileGoldCream,
        fg: theme.goldTextDark,
      };
    case "pending_delivery":
      return {
        main: t("afpCtStatusPending"),
        sub: t("afpCtSubAwaitingDelivery"),
        icon: "truck-outline",
        bg: theme.tileGoldCream,
        fg: theme.goldTextDark,
      };
    case "return_window":
      return {
        main: t("afpCtStatusPending"),
        sub: t("afpCtSubReturnWindow"),
        icon: "clock-outline",
        bg: theme.tileGoldCream,
        fg: theme.goldTextDark,
      };
    case "available":
      return {
        main: t("afpCtStatusQualified"),
        sub: t("afpCtSubReadyToPayout"),
        icon: "check-circle-outline",
        bg: theme.mintTint,
        fg: theme.successGreen,
      };
    case "paid":
      return {
        main: t("afpCtStatusPaid"),
        sub: t("afpCtSubPaidOut"),
        icon: "cash-check",
        bg: theme.mintTint,
        fg: theme.successGreen,
      };
    case "on_hold":
      return {
        main: t("afpCtStatusOnHold"),
        sub: t("afpCtSubUnderReview"),
        icon: "pause-circle-outline",
        bg: theme.tileGoldCream,
        fg: theme.orangeBrownText,
      };
    default:
      return {
        main: t("afpCtStatusReversed"),
        sub: t("afpCtSubRefunded"),
        icon: "close-circle-outline",
        bg: theme.lightRed,
        fg: theme.red,
      };
  }
}

/**
 * QA Fix 10, Screen 08 "Commission Tracking" (A6 commissions + A5
 * earnings): title, four earnings cards, the section tabs, the sales table
 * with a month picker, the commission rules and the automatic payout
 * status. There is no "Request Payout": payouts are automatic (Phase 9 §6).
 */
function AffiliateCommissionsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const signedIn = useSignedIn();
  const { showBanner } = useNotificationContext();
  const params = useLocalSearchParams<{ status?: string }>();

  const [status, setStatus] = useState<StatusFilter>(() =>
    toFilter(params.status),
  );
  const [period, setPeriod] = useState<Period>("this_month");
  const [periodOpen, setPeriodOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const { earnings, reload: reloadEarnings } = useAffiliateEarnings(signedIn);

  useEffect(() => {
    // A link with a status shows every month for it
    if (params.status) {
      setStatus(toFilter(params.status));
      setPeriod("all");
    }
  }, [params.status]);

  const fetchPage = useCallback(
    async (page: number) => {
      const range = periodRange(period);
      const result = await fetchAffiliateCommissions({
        status: status === "all" ? undefined : status,
        from: range?.from,
        to: range?.to,
        page,
        perPage: PER_PAGE,
      });
      return {
        items: result.commissions,
        lastPage: result.pagination.last_page,
        total: result.pagination.total,
      };
    },
    [status, period],
  );

  const list = usePagedList({
    fetchPage,
    getKey: commissionKey,
    enabled: signedIn,
    logLabel: "Affiliate commissions",
    onRefreshError: (err) =>
      showBanner(
        t("afpCommissionsLoadError"),
        affiliateErrorMessage(err, t("somethingWentWrong")),
        "error",
      ),
  });

  const onRefresh = useCallback(() => {
    void list.reload("refresh");
    void reloadEarnings();
  }, [list, reloadEarnings]);

  const lastIndex = list.items.length - 1;
  // Sample's 3 rule columns only where every word fits; else one per line
  const rulesInColumns =
    windowWidth >= 390 &&
    ["en", "ja"].includes((i18n.language || "en").slice(0, 2));
  const minimum = earnings?.minimum_payout ?? null;

  const renderEmpty = () => {
    if (!signedIn) {
      return (
        <ClassStateView
          icon="lock-closed-outline"
          title={t("afpSignInTitle")}
          message={t("afpSignInText")}
        />
      );
    }
    if (list.loading && !list.loaded) {
      return (
        <View style={styles.tableState}>
          <ActivityIndicator size="small" color={theme.darkGreen} />
        </View>
      );
    }
    if (list.error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("afpCommissionsLoadError")}
          message={affiliateErrorMessage(list.error, t("somethingWentWrong"))}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => {
            void list.reload("initial");
            void reloadEarnings();
          }}
        />
      );
    }
    if (status !== "all" || period !== "all") {
      return (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>
            {status !== "all"
              ? t("afpCommissionsNoMatchTitle")
              : period === "this_month"
                ? t("afpCtEmptyMonthTitle")
                : t("afpCtEmptyLastMonthTitle")}
          </Text>
          <Text style={styles.emptyText}>{t("afpCtEmptyPeriodText")}</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              setStatus("all");
              setPeriod("all");
            }}
            style={styles.emptyAction}
            accessibilityRole="button"
          >
            <Text style={styles.emptyActionText}>{t("afpCtShowAll")}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>{t("afpCommissionsEmptyTitle")}</Text>
        <Text style={styles.emptyText}>{t("afpCommissionsEmptyText")}</Text>
      </View>
    );
  };

  const header = (
    <View style={styles.header}>
      <TrackingTitle title={t("afpCtTitle")} subtitle={t("afpCtSubtitle")} />
      {signedIn ? (
        <>
          <TrackingStatCards earnings={earnings} />
          <AffiliateSectionTabs active="sales" />
          <View style={styles.sectionHead}>
            <Text
              style={styles.sectionTitle}
              accessibilityRole="header"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {t("afpCtDetailsTitle")}
            </Text>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setPeriodOpen(true)}
              style={styles.periodButton}
              accessibilityRole="button"
              accessibilityLabel={`${t("afpCtPeriodTitle")}: ${periodLabel(period, t)}`}
            >
              <MaterialCommunityIcons
                name="calendar-month-outline"
                size={iconScale(18)}
                color={theme.darkGreen}
              />
              <Text style={styles.periodText} numberOfLines={1}>
                {periodLabel(period, t)}
              </Text>
              <MaterialCommunityIcons
                name="chevron-down"
                size={iconScale(18)}
                color={theme.darkGreen}
              />
            </TouchableOpacity>
          </View>
          {status !== "all" ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setStatus("all")}
              style={styles.statusChip}
              accessibilityRole="button"
              accessibilityHint={t("afpClearFilters")}
            >
              <Text style={styles.statusChipText}>
                {t("afpCtStatusFilter", {
                  status: commissionStatusLabel(status),
                })}
              </Text>
              <MaterialCommunityIcons
                name="close"
                size={iconScale(16)}
                color={theme.darkGreen}
              />
            </TouchableOpacity>
          ) : null}
        </>
      ) : null}
    </View>
  );

  const footer = signedIn ? (
    <View style={styles.footer}>
      {list.loadingMore ? (
        <ActivityIndicator
          size="small"
          color={theme.darkGreen}
          style={styles.footerLoader}
        />
      ) : null}

      {/* ── Commission Rules ── */}
      <View style={styles.rulesBox}>
        <View style={styles.rulesHead}>
          <MaterialCommunityIcons
            name="information-outline"
            size={iconScale(22)}
            color={theme.darkGreen}
          />
          <Text style={styles.rulesTitle} accessibilityRole="header">
            {t("afpCtRulesTitle")}
          </Text>
        </View>
        <View style={rulesInColumns ? styles.rulesRow : styles.rulesList}>
          {[t("afpCtRule1"), t("afpCtRule2"), t("afpCtRule3")].map(
            (rule, index) => (
              <React.Fragment key={rule}>
                {index > 0 && rulesInColumns ? (
                  <View style={styles.rulesDivider} />
                ) : null}
                <View style={[styles.rule, !rulesInColumns && styles.ruleFull]}>
                  <MaterialCommunityIcons
                    name="check-circle"
                    size={iconScale(18)}
                    color={theme.successGreen}
                  />
                  <Text style={styles.ruleText}>{rule}</Text>
                </View>
              </React.Fragment>
            ),
          )}
        </View>
      </View>

      {/* ── Automatic payout (no Request Payout: Phase 9 §6) ── */}
      <View style={styles.autoBox}>
        <View style={styles.autoHead}>
          <MaterialCommunityIcons
            name="calendar-sync-outline"
            size={iconScale(22)}
            color={theme.darkGreen}
          />
          <Text style={styles.autoTitle}>{t("afpPayoutsAutomatic")}</Text>
        </View>
        <Text style={styles.autoText}>
          {minimum != null
            ? t("afpPayoutsAutomaticText", {
                amount: formatAffiliateMoney(minimum),
              })
            : t("afpPayoutsAutomaticTextNoMin")}
        </Text>
      </View>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => router.replace(AFFILIATE_SECTION_ROUTES.payouts as any)}
        accessibilityRole="button"
      >
        <LinearGradient
          colors={[theme.marketGreen, theme.darkGreen]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.payoutButton}
        >
          <MaterialCommunityIcons
            name="wallet-outline"
            size={iconScale(22)}
            color={theme.white}
          />
          <Text
            style={styles.payoutButtonText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {earnings
              ? t("afpCtViewPayoutsAmount", {
                  amount: formatAffiliateMoney(Math.max(0, earnings.payable)),
                })
              : t("afpCtViewPayouts")}
          </Text>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  ) : null;

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpCommissionsTitle")} />
      <FlatList
        data={list.items}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => (
          <CommissionRow
            commission={item}
            first={index === 0}
            last={index === lastIndex}
            expanded={expandedId === item.id}
            onToggle={() =>
              setExpandedId((current) => (current === item.id ? null : item.id))
            }
            styles={styles}
            theme={theme}
          />
        )}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={footer}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + moderateHeightScale(24) },
        ]}
        onEndReached={() => void list.loadMore()}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          signedIn ? (
            <RefreshControl
              refreshing={list.refreshing}
              onRefresh={onRefresh}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      />

      <Modal
        visible={periodOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPeriodOpen(false)}
      >
        <View style={styles.backdrop}>
          {/* Backdrop is a sibling: an accessible parent would hide the options from VoiceOver */}
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setPeriodOpen(false)}
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={t("close")}
          />
          <View
            style={[
              styles.sheet,
              { paddingBottom: insets.bottom + moderateHeightScale(16) },
            ]}
          >
            <Text style={styles.sheetTitle} accessibilityRole="header">
              {t("afpCtPeriodTitle")}
            </Text>
            {PERIODS.map((option) => {
              const selected = option === period;
              return (
                <TouchableOpacity
                  key={option}
                  activeOpacity={0.8}
                  onPress={() => {
                    setPeriod(option);
                    setExpandedId(null);
                    setPeriodOpen(false);
                  }}
                  style={[styles.sheetOption, selected && styles.sheetOptionOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[
                      styles.sheetOptionText,
                      selected && styles.sheetOptionTextOn,
                    ]}
                  >
                    {periodLabel(option, t)}
                  </Text>
                  {selected ? (
                    <MaterialCommunityIcons
                      name="check"
                      size={iconScale(20)}
                      color={theme.successGreen}
                    />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Modal>
    </View>
  );
}

/**
 * One sale: product, business and sale date, the status pill, then Sale
 * Price | Commission. Tap for the dates, discount and reversal details.
 */
function CommissionRow({
  commission: c,
  first,
  last,
  expanded,
  onToggle,
  styles,
  theme,
}: {
  commission: AffiliateCommission;
  first: boolean;
  last: boolean;
  expanded: boolean;
  onToggle: () => void;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const reversed = c.status === "reversed";
  const look = statusLook(c.status, theme, t);
  const sold = formatAffiliateDate(c.created_at);
  const windowCloses = formatAffiliateDate(c.return_window_closes_at);
  const available = formatAffiliateDate(c.available_at);
  const paid = formatAffiliateDate(c.paid_at);
  const reversedAt = formatAffiliateDate(c.reversed_at);
  const salePrice = formatAffiliateMoney(c.eligible_sale_amount);
  const commission = formatAffiliateMoney(c.commission_amount);
  const productName = c.product?.name ?? t("afpProductFallback");

  const dateLines = [
    windowCloses && !reversed && c.status !== "paid" && c.status !== "available"
      ? t("afpCommWindowCloses", { date: windowCloses })
      : null,
    available && !reversed && c.status !== "paid"
      ? t("afpCommAvailableOn", { date: available })
      : null,
    paid ? t("afpCommPaidOn", { date: paid }) : null,
    reversedAt ? t("afpCommReversedOn", { date: reversedAt }) : null,
  ].filter(Boolean) as string[];

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onToggle}
      style={[styles.row, first && styles.rowFirst, last && styles.rowLast]}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={[
        productName,
        sold,
        `${t("afpCtSalePrice")} ${salePrice}`,
        `${t("afpCtCommission")} ${commission}`,
        `${look.main} ${look.sub}`,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint={
        expanded ? t("afpCtHideDetails") : t("afpCtShowDetails")
      }
    >
      {!first ? <View style={styles.rowLine} /> : null}
      <View style={styles.rowTop}>
        <AffiliateThumb
          uri={c.product?.image_url}
          size={moderateWidthScale(50)}
        />
        <View style={styles.rowInfo}>
          <Text style={styles.rowName} numberOfLines={2}>
            {productName}
          </Text>
          {c.business?.title ? (
            <Text style={styles.rowBy} numberOfLines={1}>
              {t("afpDbByBusiness", { name: c.business.title })}
            </Text>
          ) : null}
          {sold ? (
            <View style={styles.rowDate}>
              <MaterialCommunityIcons
                name="calendar-blank-outline"
                size={iconScale(14)}
                color={theme.darkGreen}
              />
              <Text style={styles.rowDateText}>{sold}</Text>
            </View>
          ) : null}
        </View>
        <View style={[styles.pill, { backgroundColor: look.bg }]}>
          <MaterialCommunityIcons
            name={look.icon}
            size={iconScale(18)}
            color={look.fg}
          />
          <View style={styles.pillTextCol}>
            <Text
              style={[styles.pillMain, { color: look.fg }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {look.main}
            </Text>
            <Text
              style={[styles.pillSub, { color: look.fg }]}
              numberOfLines={2}
            >
              {look.sub}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.moneyRow}>
        <View style={styles.moneyCell}>
          <Text
            style={styles.moneyValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {salePrice}
          </Text>
          <Text style={styles.moneyLabel} numberOfLines={1}>
            {t("afpCtSalePrice")}
          </Text>
        </View>
        <View style={styles.moneyDivider} />
        <View style={styles.moneyCell}>
          <Text
            style={[
              styles.moneyValue,
              styles.moneyCommission,
              reversed && styles.moneyReversed,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {commission}
          </Text>
          <Text style={styles.moneyLabel} numberOfLines={1}>
            {t("afpCtCommission")}
          </Text>
        </View>
        <MaterialCommunityIcons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={iconScale(20)}
          color={theme.darkGreen}
          style={styles.moneyChevron}
        />
      </View>

      {expanded ? (
        <View style={styles.details}>
          <Text style={styles.detailText}>
            {t("afpCommOnSale", {
              percent: formatPercent(c.commission_rate),
              amount: salePrice,
            })}
          </Text>
          {c.discount_amount > 0 ? (
            <Text style={styles.detailText}>
              {t("afpCommDiscount", {
                amount: formatAffiliateMoney(c.discount_amount),
              })}
            </Text>
          ) : null}
          {c.order_id != null ? (
            <Text style={styles.detailMuted}>
              {t("afpOrderNumber", { id: c.order_id })}
            </Text>
          ) : null}
          {dateLines.length > 0 ? (
            <Text style={styles.detailMuted}>{dateLines.join("\n")}</Text>
          ) : null}
          {reversed && c.reversal_reason ? (
            <View style={styles.reasonBox}>
              <Text style={styles.reasonText}>{c.reversal_reason}</Text>
            </View>
          ) : null}
          {c.owed_back > 0 ? (
            <Text style={styles.owed}>
              {t("afpCommOwedBack", {
                amount: formatAffiliateMoney(c.owed_back),
              })}
            </Text>
          ) : null}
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
    listContent: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    header: {
      gap: moderateHeightScale(14),
      marginBottom: moderateHeightScale(12),
    },
    sectionHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(10),
      marginTop: moderateHeightScale(4),
    },
    sectionTitle: {
      flex: 1,
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    periodButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      minHeight: heightScale(38),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    periodText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    statusChip: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(6),
      borderRadius: 999,
      backgroundColor: theme.mintTint,
    },
    statusChipText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },

    // ── Table rows (one white card) ──
    row: {
      backgroundColor: theme.white,
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
      gap: moderateHeightScale(10),
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: theme.borderLight,
    },
    rowFirst: {
      borderTopWidth: 1,
      borderTopLeftRadius: moderateWidthScale(16),
      borderTopRightRadius: moderateWidthScale(16),
    },
    rowLast: {
      borderBottomWidth: 1,
      borderBottomLeftRadius: moderateWidthScale(16),
      borderBottomRightRadius: moderateWidthScale(16),
    },
    rowLine: {
      position: "absolute",
      top: 0,
      left: moderateWidthScale(12),
      right: moderateWidthScale(12),
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.borderNormal,
    },
    rowTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(10),
    },
    rowInfo: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    rowName: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    rowBy: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    rowDate: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      marginTop: moderateHeightScale(1),
    },
    rowDateText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    pill: {
      maxWidth: "42%",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(6),
      borderRadius: moderateWidthScale(12),
    },
    pillTextCol: {
      flexShrink: 1,
    },
    pillMain: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
    },
    pillSub: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontRegular,
    },
    moneyRow: {
      flexDirection: "row",
      alignItems: "center",
      marginStart: moderateWidthScale(60),
      paddingVertical: moderateHeightScale(6),
      paddingHorizontal: moderateWidthScale(10),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.background,
    },
    moneyCell: {
      flex: 1,
      alignItems: "center",
    },
    moneyDivider: {
      width: 1,
      alignSelf: "stretch",
      backgroundColor: theme.borderNormal,
    },
    moneyValue: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    moneyCommission: {
      color: theme.successGreen,
    },
    moneyReversed: {
      color: theme.lightGreen,
      textDecorationLine: "line-through",
    },
    moneyLabel: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    moneyChevron: {
      marginStart: moderateWidthScale(4),
    },
    details: {
      marginStart: moderateWidthScale(60),
      gap: moderateHeightScale(4),
    },
    detailText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    detailMuted: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.5,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    reasonBox: {
      backgroundColor: theme.lightRed,
      borderRadius: moderateWidthScale(10),
      padding: moderateWidthScale(10),
    },
    reasonText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.red,
    },
    owed: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },

    // ── Empty / loading inside the table area ──
    tableState: {
      paddingVertical: moderateHeightScale(30),
    },
    emptyBox: {
      alignItems: "center",
      gap: moderateHeightScale(6),
      paddingVertical: moderateHeightScale(24),
      paddingHorizontal: moderateWidthScale(16),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    emptyTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    emptyText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
    },
    emptyAction: {
      marginTop: moderateHeightScale(6),
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(8),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.darkGreen,
    },
    emptyActionText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },

    // ── Footer ──
    footer: {
      gap: moderateHeightScale(14),
      marginTop: moderateHeightScale(16),
    },
    footerLoader: {
      paddingVertical: moderateHeightScale(8),
    },
    rulesBox: {
      gap: moderateHeightScale(10),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.mintTint,
    },
    rulesHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    rulesTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    rulesRow: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: moderateWidthScale(8),
    },
    rulesList: {
      gap: moderateHeightScale(8),
    },
    ruleFull: {
      flex: 0,
    },
    rulesDivider: {
      width: 1,
      backgroundColor: theme.borderNormal,
    },
    rule: {
      flex: 1,
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(5),
    },
    ruleText: {
      flex: 1,
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    autoBox: {
      gap: moderateHeightScale(6),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    autoHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    autoTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    autoText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    payoutButton: {
      minHeight: heightScale(54),
      borderRadius: 999,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(18),
    },
    payoutButtonText: {
      flexShrink: 1,
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },

    // ── Month picker sheet ──
    backdrop: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.35)",
    },
    sheet: {
      backgroundColor: theme.background,
      borderTopLeftRadius: moderateWidthScale(20),
      borderTopRightRadius: moderateWidthScale(20),
      paddingTop: moderateHeightScale(18),
      paddingHorizontal: moderateWidthScale(16),
      gap: moderateHeightScale(8),
    },
    sheetTitle: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(4),
    },
    sheetOption: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: heightScale(50),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    sheetOptionOn: {
      borderColor: theme.successGreen,
      backgroundColor: theme.mintTint,
    },
    sheetOptionText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    sheetOptionTextOn: {
      fontFamily: fonts.fontBold,
    },
  });

/** QA Fix 07: opens only while live affiliate commerce is on. */
export default function AffiliateCommissionsScreenGated() {
  const { t } = useTranslation();
  return (
    <AffiliateCommerceGate title={t("afpCommissionsTitle")}>
      <AffiliateCommissionsScreen />
    </AffiliateCommerceGate>
  );
}
