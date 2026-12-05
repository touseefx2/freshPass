import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type AppStateStatus,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { AffiliateSectionTabs } from "@/src/components/affiliate/trackingParts";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { FlowCard } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { StatusPill } from "@/src/components/ambassador/parts";
import {
  affiliateErrorMessage,
  affiliatePayoutsReturnUrl,
  formatAffiliateDate,
  formatAffiliateMoney,
  payoutAccountInfo,
  payoutStatusLabel,
  payoutTone,
  useSignedIn,
} from "@/src/components/affiliate/affiliateParts";
import { usePagedList } from "@/src/components/affiliate/usePagedList";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  fetchAffiliateEarnings,
  fetchAffiliatePayouts,
  fetchPayoutAccount,
  startPayoutOnboarding,
  subscribeToAffiliateSignals,
} from "@/src/services/affiliateService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import type {
  AffiliateEarnings,
  AffiliatePayout,
  AffiliatePayoutAccount,
} from "@/src/types/affiliateProgram";
import AffiliateCommerceGate from "@/src/components/affiliate/AffiliateCommerceGate";

const PER_PAGE = 20;

const payoutKey = (p: AffiliatePayout) => p.id;

/**
 * A7 payouts + A8 payout account (Stripe). Payouts are automatic once a day
 * (Phase 9 §6): no Request Payout button, only the account setup link.
 */
function AffiliatePayoutsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const signedIn = useSignedIn();
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;

  const [account, setAccount] = useState<AffiliatePayoutAccount | null>(null);
  const [earnings, setEarnings] = useState<AffiliateEarnings | null>(null);
  const [accountLoading, setAccountLoading] = useState(true);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const accountRequestRef = useRef(0);
  const openingRef = useRef(false);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const fetchPage = useCallback(async (page: number) => {
    const result = await fetchAffiliatePayouts(page, PER_PAGE);
    return {
      items: result.payouts,
      lastPage: result.pagination.last_page,
      total: result.pagination.total,
    };
  }, []);

  const list = usePagedList({
    fetchPage,
    getKey: payoutKey,
    enabled: signedIn,
    // Focus refresh is done together with the account below
    refreshOnFocus: false,
    logLabel: "Affiliate payouts",
    onRefreshError: (err) =>
      showBanner(
        t("afpPayoutsLoadError"),
        affiliateErrorMessage(err, t("somethingWentWrong")),
        "error",
      ),
  });

  // A8 status (it also refreshes the Stripe status) + A5 for the minimum
  const loadAccount = useCallback(
    async (mode: "initial" | "quiet") => {
      if (!signedIn) {
        setAccountLoading(false);
        return;
      }
      const request = ++accountRequestRef.current;
      if (mode === "initial") setAccountLoading(true);
      try {
        const [accountData, earningsData] = await Promise.all([
          fetchPayoutAccount(),
          fetchAffiliateEarnings().catch((err) => {
            Logger.warn("Affiliate payouts: earnings failed:", err);
            return null;
          }),
        ]);
        if (request !== accountRequestRef.current) return;
        setAccount(accountData);
        if (earningsData) setEarnings(earningsData);
        setAccountError(null);
      } catch (err) {
        if (request !== accountRequestRef.current || isRequestCanceled(err)) return;
        Logger.warn("Affiliate payout account failed:", err);
        setAccountError(affiliateErrorMessage(err, t("afpAccountLoadError")));
      } finally {
        if (request === accountRequestRef.current) setAccountLoading(false);
      }
    },
    [signedIn, t],
  );

  useEffect(() => {
    void loadAccount("initial");
  }, [loadAccount]);

  const refreshAll = useCallback(() => {
    void loadAccount("quiet");
    void list.reload("quiet");
  }, [list, loadAccount]);
  const refreshAllRef = useRef(refreshAll);
  refreshAllRef.current = refreshAll;

  // Back on this screen (not the first focus)
  const focusedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnceRef.current) {
        focusedOnceRef.current = true;
        return;
      }
      refreshAllRef.current();
    }, []),
  );

  // Back from Stripe in the browser: the app becomes active again
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (appStateRef.current.match(/inactive|background/) && next === "active") {
        refreshAllRef.current();
      }
      appStateRef.current = next;
    });
    return () => sub.remove();
  }, []);

  // The /open?type=affiliate_payouts return link (handled elsewhere)
  useEffect(
    () =>
      subscribeToAffiliateSignals((signal) => {
        if (signal === "payoutAccountChanged") refreshAllRef.current();
      }),
    [],
  );

  const openOnboarding = useCallback(async () => {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    try {
      // Single use and short-lived: always ask for a new link
      const url = await startPayoutOnboarding(affiliatePayoutsReturnUrl());
      await Linking.openURL(url);
    } catch (err) {
      Logger.warn("Affiliate payout onboarding failed:", err);
      showBannerRef.current(
        t("afpOnboardingFailedTitle"),
        affiliateErrorMessage(err, t("afpOnboardingFailedText")),
        "error",
      );
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  }, [t]);

  const info = payoutAccountInfo(account);
  const minimum = earnings?.minimum_payout ?? null;

  const header = signedIn ? (
    <View style={styles.header}>
      <AffiliateSectionTabs active="payouts" />
      {/* ── Automatic payouts (no request button) ── */}
      <View style={styles.autoCard}>
        <View style={styles.autoTop}>
          <View style={styles.autoIcon}>
            <MaterialCommunityIcons
              name="calendar-sync-outline"
              size={iconScale(22)}
              color={theme.goldenBuy}
            />
          </View>
          <View style={styles.flex}>
            <Text style={styles.autoTitle}>{t("afpPayoutsAutomatic")}</Text>
            <Text style={styles.autoText}>
              {minimum != null
                ? t("afpPayoutsAutomaticText", { amount: formatAffiliateMoney(minimum) })
                : t("afpPayoutsAutomaticTextNoMin")}
            </Text>
          </View>
        </View>
        {earnings ? (
          <View style={styles.autoRow}>
            <View style={styles.autoCell}>
              <Text style={styles.autoCellLabel}>{t("afpNextPayout")}</Text>
              <Text style={styles.autoCellValue}>
                {formatAffiliateMoney(Math.max(0, earnings.payable))}
              </Text>
            </View>
            <View style={styles.autoDivider} />
            <View style={styles.autoCell}>
              <Text style={styles.autoCellLabel}>{t("afpPending")}</Text>
              <Text style={styles.autoCellValue}>
                {formatAffiliateMoney(earnings.pending)}
              </Text>
            </View>
          </View>
        ) : null}
        {earnings && minimum != null && earnings.payable < minimum ? (
          <Text style={styles.autoNote}>
            {t("afpBelowMinimum", { amount: formatAffiliateMoney(minimum) })}
          </Text>
        ) : null}
      </View>

      {/* ── Payout account (A8) ── */}
      <FlowCard style={styles.accountCard}>
        <View style={styles.accountTop}>
          <MaterialCommunityIcons name="bank-outline" size={iconScale(22)} color={theme.darkGreen} />
          <Text style={styles.accountTitle}>{t("afpPayoutAccount")}</Text>
          {account ? (
            <StatusPill label={info.label} tone={info.tone} icon={info.icon} />
          ) : null}
        </View>
        {accountLoading && !account ? (
          <ActivityIndicator size="small" color={theme.darkGreen} style={styles.accountLoader} />
        ) : accountError && !account ? (
          <>
            <Text style={styles.accountError}>{accountError}</Text>
            <FlowButton
              compact
              variant="outline"
              label={t("retry")}
              icon="refresh"
              onPress={() => void loadAccount("initial")}
            />
          </>
        ) : (
          <>
            <Text style={styles.accountText}>{info.text}</Text>
            <Text style={styles.accountStripe}>{t("afpStripeNote")}</Text>
            {info.action ? (
              <FlowButton
                compact
                variant={account?.status === "ready" ? "outline" : "primary"}
                label={info.action}
                icon="open-in-new"
                loading={opening}
                disabled={opening}
                onPress={() => void openOnboarding()}
              />
            ) : null}
          </>
        )}
      </FlowCard>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {t("afpPayoutHistory")}
      </Text>
    </View>
  ) : null;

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
      return <ActivityIndicator size="small" color={theme.darkGreen} style={styles.listLoader} />;
    }
    if (list.error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("afpPayoutsLoadError")}
          message={affiliateErrorMessage(list.error, t("somethingWentWrong"))}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void list.reload("initial")}
          style={styles.inlineState}
        />
      );
    }
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>{t("afpPayoutsEmptyTitle")}</Text>
        <Text style={styles.emptyText}>{t("afpPayoutsEmptyText")}</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpPayoutsTitle")} />
      <FlatList
        data={list.items}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={header}
        renderItem={({ item }) => <PayoutRow payout={item} styles={styles} />}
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
              onRefresh={() => {
                void loadAccount("quiet");
                void list.reload("refresh");
              }}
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

function PayoutRow({
  payout,
  styles,
}: {
  payout: AffiliatePayout;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const failed = payout.status === "failed";
  const date =
    payout.status === "paid"
      ? formatAffiliateDate(payout.paid_at ?? payout.created_at)
      : failed
        ? formatAffiliateDate(payout.failed_at ?? payout.created_at)
        : formatAffiliateDate(payout.created_at);
  return (
    <FlowCard style={styles.payoutCard}>
      <View style={styles.payoutRow}>
        <View style={styles.flex}>
          <Text style={styles.payoutAmount}>
            {formatAffiliateMoney(payout.amount, payout.currency)}
          </Text>
          {date ? <Text style={styles.payoutDate}>{date}</Text> : null}
        </View>
        <StatusPill label={payoutStatusLabel(payout.status)} tone={payoutTone(payout.status)} />
      </View>
      {failed ? <Text style={styles.payoutFailed}>{t("afpPayoutFailedNote")}</Text> : null}
    </FlowCard>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    flex: { flex: 1 },
    listContent: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    header: {
      gap: moderateHeightScale(14),
    },
    autoCard: {
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(20),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      padding: moderateWidthScale(16),
      gap: moderateHeightScale(12),
    },
    autoTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    autoIcon: {
      width: moderateWidthScale(44),
      height: moderateWidthScale(44),
      borderRadius: moderateWidthScale(22),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.orangeBrown30,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    autoTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    autoText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    autoRow: {
      flexDirection: "row",
      backgroundColor: theme.white15,
      borderRadius: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
    },
    autoCell: {
      flex: 1,
      alignItems: "center",
      gap: moderateHeightScale(2),
    },
    autoDivider: {
      width: 1,
      backgroundColor: theme.white15,
    },
    autoCellLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white70,
    },
    autoCellValue: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
      fontVariant: ["tabular-nums"],
    },
    autoNote: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    accountCard: {
      padding: moderateWidthScale(16),
      borderRadius: moderateWidthScale(18),
      gap: moderateHeightScale(10),
    },
    accountTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    accountTitle: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    accountLoader: {
      paddingVertical: moderateHeightScale(8),
    },
    accountText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    accountStripe: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    accountError: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.red,
    },
    sectionTitle: {
      marginTop: moderateHeightScale(10),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    separator: {
      height: moderateHeightScale(10),
    },
    footerLoader: {
      paddingVertical: moderateHeightScale(16),
    },
    listLoader: {
      paddingVertical: moderateHeightScale(24),
    },
    inlineState: {
      flex: 0,
      paddingVertical: moderateHeightScale(16),
    },
    emptyBox: {
      backgroundColor: theme.lightGreen07,
      borderRadius: moderateWidthScale(16),
      padding: moderateWidthScale(16),
      gap: moderateHeightScale(4),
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
    },
    payoutCard: {
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(6),
    },
    payoutRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    payoutAmount: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    payoutDate: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    payoutFailed: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.orangeBrownText,
    },
  });

/** QA Fix 07: opens only while live affiliate commerce is on. */
export default function AffiliatePayoutsScreenGated() {
  const { t } = useTranslation();
  return (
    <AffiliateCommerceGate title={t("afpPayoutsTitle")}>
      <AffiliatePayoutsScreen />
    </AffiliateCommerceGate>
  );
}
