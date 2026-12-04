import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { FlowCard } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { StatusPill } from "@/src/components/ambassador/parts";
import {
  AffiliateThumb,
  COMMISSION_STATUS_KEYS,
  FilterChips,
  affiliateErrorMessage,
  commissionStatusLabel,
  commissionTone,
  currentMonthRange,
  formatAffiliateDate,
  formatAffiliateMoney,
  formatPercent,
  useSignedIn,
} from "@/src/components/affiliate/affiliateParts";
import { usePagedList } from "@/src/components/affiliate/usePagedList";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { fetchAffiliateCommissions } from "@/src/services/affiliateService";
import type {
  AffiliateCommission,
  AffiliateCommissionStatus,
} from "@/src/types/affiliateProgram";

const PER_PAGE = 20;

type StatusFilter = "all" | AffiliateCommissionStatus;

const commissionKey = (c: AffiliateCommission) => c.id;

function toFilter(value: string | undefined): StatusFilter {
  return (COMMISSION_STATUS_KEYS as string[]).includes(value ?? "")
    ? (value as AffiliateCommissionStatus)
    : "all";
}

/** A6: commissions by status, with a This month filter (§8.2 from / to). */
export default function AffiliateCommissionsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const signedIn = useSignedIn();
  const { showBanner } = useNotificationContext();
  const params = useLocalSearchParams<{ status?: string }>();

  const [status, setStatus] = useState<StatusFilter>(() => toFilter(params.status));
  const [thisMonth, setThisMonth] = useState(false);

  useEffect(() => {
    if (params.status) setStatus(toFilter(params.status));
  }, [params.status]);

  const fetchPage = useCallback(
    async (page: number) => {
      const range = thisMonth ? currentMonthRange() : null;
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
    [status, thisMonth],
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

  const chips = useMemo(
    () => [
      { key: "all" as StatusFilter, label: t("afpTabAll") },
      ...COMMISSION_STATUS_KEYS.map((key) => ({
        key: key as StatusFilter,
        label: commissionStatusLabel(key),
      })),
    ],
    [t],
  );

  const filtered = status !== "all" || thisMonth;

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
      return <ClassStateView loading message={t("loading")} />;
    }
    if (list.error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("afpCommissionsLoadError")}
          message={affiliateErrorMessage(list.error, t("somethingWentWrong"))}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void list.reload("initial")}
        />
      );
    }
    if (filtered) {
      return (
        <ClassStateView
          icon="filter-outline"
          title={t("afpCommissionsNoMatchTitle")}
          message={t("afpCommissionsNoMatchText")}
          actionLabel={t("afpClearFilters")}
          actionIcon="close"
          onAction={() => {
            setStatus("all");
            setThisMonth(false);
          }}
        />
      );
    }
    return (
      <ClassStateView
        icon="cash-outline"
        title={t("afpCommissionsEmptyTitle")}
        message={t("afpCommissionsEmptyText")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpCommissionsTitle")} />
      {signedIn ? (
        <FilterChips
          items={chips}
          value={status}
          onChange={setStatus}
          leading={{
            label: t("afpThisMonth"),
            icon: "calendar-month-outline",
            active: thisMonth,
            onPress: () => setThisMonth((v) => !v),
          }}
          style={styles.chips}
        />
      ) : null}
      <FlatList
        data={list.items}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <CommissionRow commission={item} styles={styles} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={
          list.loadingMore ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color={theme.darkGreen} />
            </View>
          ) : null
        }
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
              onRefresh={() => void list.reload("refresh")}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

function CommissionRow({
  commission: c,
  styles,
}: {
  commission: AffiliateCommission;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const reversed = c.status === "reversed";
  const sold = formatAffiliateDate(c.created_at);
  const windowCloses = formatAffiliateDate(c.return_window_closes_at);
  const available = formatAffiliateDate(c.available_at);
  const paid = formatAffiliateDate(c.paid_at);
  const reversedAt = formatAffiliateDate(c.reversed_at);

  const dateLines = [
    sold ? t("afpCommSoldOn", { date: sold }) : null,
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
    <FlowCard style={styles.card}>
      <View style={styles.top}>
        <AffiliateThumb uri={c.product?.image_url} size={moderateWidthScale(48)} />
        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={2}>
            {c.product?.name ?? t("afpProductFallback")}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[
              c.business?.title,
              c.order_id != null ? t("afpOrderNumber", { id: c.order_id }) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <View style={styles.amountCol}>
          <Text style={[styles.amount, reversed && styles.amountReversed]}>
            {formatAffiliateMoney(c.commission_amount)}
          </Text>
          <StatusPill label={c.status_label} tone={commissionTone(c.status)} />
        </View>
      </View>

      <View style={styles.detailRow}>
        <Text style={styles.detail}>
          {t("afpCommOnSale", {
            percent: formatPercent(c.commission_rate),
            amount: formatAffiliateMoney(c.eligible_sale_amount),
          })}
        </Text>
        {c.discount_amount > 0 ? (
          <Text style={styles.detail}>
            {t("afpCommDiscount", { amount: formatAffiliateMoney(c.discount_amount) })}
          </Text>
        ) : null}
      </View>

      {dateLines.length > 0 ? (
        <Text style={styles.dates}>{dateLines.join("\n")}</Text>
      ) : null}

      {reversed && c.reversal_reason ? (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonText}>{c.reversal_reason}</Text>
        </View>
      ) : null}
      {c.owed_back > 0 ? (
        <Text style={styles.owed}>
          {t("afpCommOwedBack", { amount: formatAffiliateMoney(c.owed_back) })}
        </Text>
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
    chips: {
      marginTop: moderateHeightScale(12),
    },
    listContent: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(14),
    },
    separator: {
      height: moderateHeightScale(10),
    },
    footerLoader: {
      paddingVertical: moderateHeightScale(16),
    },
    card: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(10),
    },
    top: {
      flexDirection: "row",
      gap: moderateWidthScale(12),
    },
    body: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    name: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    meta: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    amountCol: {
      alignItems: "flex-end",
      gap: moderateHeightScale(6),
      maxWidth: "42%",
    },
    amount: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.successGreen,
      fontVariant: ["tabular-nums"],
    },
    amountReversed: {
      color: theme.lightGreen,
      textDecorationLine: "line-through",
    },
    detailRow: {
      gap: moderateHeightScale(2),
    },
    detail: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    dates: {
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
  });
