import React, { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { formatAffiliateMoney } from "@/src/components/affiliate/affiliateParts";
import { fetchAffiliateEarnings } from "@/src/services/affiliateService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import type { AffiliateEarnings } from "@/src/types/affiliateProgram";

type CommunityIcon = React.ComponentProps<
  typeof MaterialCommunityIcons
>["name"];

/**
 * QA Fix 10 (Screen 08 "Commission Tracking"): the title row, the four
 * earnings cards and the My Promotions / Sales & Earnings / History /
 * Payouts tab row shared by the affiliate screens. Money is always the
 * server's (A5 earnings); nothing is calculated here except the lifetime
 * total, until the backend sends one.
 */

export type AffiliateSectionKey = "mine" | "sales" | "history" | "payouts";

export const AFFILIATE_SECTION_ROUTES: Record<AffiliateSectionKey, string> = {
  mine: "/(main)/affiliate",
  sales: "/(main)/affiliate/commissions",
  history: "/(main)/affiliate/promotions",
  payouts: "/(main)/affiliate/payouts",
};

/**
 * 2 lines only for labels with a space: a single long word ("Auszahlungen")
 * would be split mid-word instead of shrinking.
 */
const lineCap = (label: string) => (/\s/.test(label.trim()) ? 2 : 1);

/** Lifetime net: paid + available + pending, minus paid-then-refunded (owed). */
export function affiliateTotalEarned(e: AffiliateEarnings): number {
  return Math.max(
    0,
    Math.round((e.paid + e.available + e.pending - e.owed) * 100) / 100,
  );
}

/** A5 earnings, loaded on every focus (a sale can land while away). */
export function useAffiliateEarnings(enabled: boolean) {
  const [earnings, setEarnings] = useState<AffiliateEarnings | null>(null);
  const [failed, setFailed] = useState(false);
  const requestRef = useRef(0);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const request = ++requestRef.current;
    try {
      const next = await fetchAffiliateEarnings();
      if (request !== requestRef.current) return;
      setEarnings(next);
      setFailed(false);
    } catch (err) {
      if (request !== requestRef.current || isRequestCanceled(err)) return;
      Logger.warn("Affiliate earnings failed:", err);
      setFailed(true);
    }
  }, [enabled]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      return () => {
        // A late answer after leaving is dropped
        requestRef.current += 1;
      };
    }, [reload]),
  );

  return { earnings, failed, reload };
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    // ── Title row ──
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    titleTile: {
      width: moderateWidthScale(54),
      height: moderateWidthScale(54),
      borderRadius: moderateWidthScale(14),
      alignItems: "center",
      justifyContent: "center",
    },
    titleCol: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    title: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    subtitle: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    rankPill: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(5),
      borderRadius: 999,
      borderWidth: 1.5,
      borderColor: theme.goldenBuy,
      backgroundColor: theme.darkGreen,
      maxWidth: moderateWidthScale(110),
    },
    rankPillText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },

    // ── Stat cards ──
    statsCard: {
      flexDirection: "row",
      gap: moderateWidthScale(6),
      padding: moderateWidthScale(6),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(2) },
      shadowOpacity: 0.06,
      shadowRadius: moderateWidthScale(6),
      elevation: 2,
    },
    stat: {
      flex: 1,
      minHeight: heightScale(98),
      alignItems: "center",
      justifyContent: "center",
      gap: moderateHeightScale(1),
      paddingHorizontal: moderateWidthScale(3),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(12),
    },
    statValue: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
      marginTop: moderateHeightScale(3),
    },
    statValueLight: {
      color: theme.white,
    },
    statLabel: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    statSub: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      textAlign: "center",
    },
    statLight: {
      color: theme.white,
    },

    // ── Section tabs ──
    tabs: {
      flexDirection: "row",
      alignItems: "center",
      padding: moderateWidthScale(4),
      backgroundColor: theme.white,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    tab: {
      flex: 1,
      minHeight: heightScale(40),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(4),
    },
    tabActiveWrap: {
      flex: 1.25,
      paddingHorizontal: 0,
      alignSelf: "stretch",
    },
    tabActive: {
      flex: 1,
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 999,
      paddingHorizontal: moderateWidthScale(8),
      minHeight: heightScale(40),
    },
    tabDivider: {
      width: 1,
      height: heightScale(20),
      backgroundColor: theme.borderNormal,
    },
    tabText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textAlign: "center",
    },
    tabTextActive: {
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
  });

function useTrackingStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

/** Coins tile + "Commission Tracking" + subtitle + Affiliate pill. */
export function TrackingTitle({
  title,
  subtitle,
  icon = "database",
}: {
  title: string;
  subtitle: string;
  icon?: CommunityIcon;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useTrackingStyles();
  return (
    <View style={styles.titleRow}>
      <LinearGradient
        colors={[theme.marketGreen, theme.darkGreen]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.titleTile}
      >
        <MaterialCommunityIcons
          name={icon}
          size={iconScale(30)}
          color={theme.goldenBuy}
        />
      </LinearGradient>
      <View
        style={styles.titleCol}
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${title}, ${subtitle}`}
      >
        <Text
          style={styles.title}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <View style={styles.rankPill}>
        <MaterialCommunityIcons
          name="crown"
          size={iconScale(15)}
          color={theme.goldenBuy}
        />
        <Text
          style={styles.rankPillText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {t("rankNameAffiliate")}
        </Text>
      </View>
    </View>
  );
}

/**
 * Total Earned / Pending (In Review) / Available (for Payout) / Paid
 * (This Month). "—" until A5 answers; Paid This Month is "—" on servers
 * without `this_month`.
 */
export function TrackingStatCards({
  earnings,
}: {
  earnings: AffiliateEarnings | null;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useTrackingStyles();
  const money = (value: number | null | undefined) =>
    earnings && value != null ? formatAffiliateMoney(value) : "—";

  const cards: {
    key: string;
    icon: CommunityIcon;
    iconColor: string;
    value: string;
    label: string;
    sub: string | null;
    bg: string;
    dark?: boolean;
  }[] = [
    {
      key: "total",
      icon: "wallet-outline",
      iconColor: theme.white,
      value: money(earnings ? affiliateTotalEarned(earnings) : null),
      label: t("afpDbStatTotalEarned"),
      sub: null,
      bg: theme.darkGreen,
      dark: true,
    },
    {
      key: "pending",
      icon: "clock-outline",
      iconColor: theme.orangeBrownText,
      value: money(earnings?.pending),
      label: t("afpPending"),
      sub: t("afpCtSubInReview"),
      bg: theme.tileGoldCream,
    },
    {
      key: "available",
      icon: "check-circle-outline",
      iconColor: theme.successGreen,
      // What the next payout can actually send: available − owed back
      value: money(earnings ? Math.max(0, earnings.payable) : null),
      label: t("afpCtAvailable"),
      sub: t("afpCtSubForPayout"),
      bg: theme.mintTint,
    },
    {
      key: "paid",
      icon: "cash-sync",
      iconColor: theme.successGreen,
      value: money(earnings?.this_month?.paid),
      label: t("afpCtPaid"),
      sub: t("afpCtSubThisMonth"),
      bg: theme.background,
    },
  ];

  return (
    <View style={styles.statsCard}>
      {cards.map((card) => {
        const inner = (
          <>
            <MaterialCommunityIcons
              name={card.icon}
              size={iconScale(24)}
              color={card.iconColor}
            />
            <Text
              style={[styles.statValue, card.dark && styles.statValueLight]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
            >
              {card.value}
            </Text>
            <Text
              style={[styles.statLabel, card.dark && styles.statLight]}
              numberOfLines={lineCap(card.label)}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {card.label}
            </Text>
            {card.sub ? (
              <Text
                style={[styles.statSub, card.dark && styles.statLight]}
                numberOfLines={lineCap(card.sub)}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {card.sub}
              </Text>
            ) : null}
          </>
        );
        const label = [card.label, card.sub, card.value]
          .filter(Boolean)
          .join(", ");
        return card.dark ? (
          <LinearGradient
            key={card.key}
            colors={[theme.marketGreen, theme.darkGreen]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.stat}
            accessible
            accessibilityLabel={label}
          >
            {inner}
          </LinearGradient>
        ) : (
          <View
            key={card.key}
            style={[styles.stat, { backgroundColor: card.bg }]}
            accessible
            accessibilityLabel={label}
          >
            {inner}
          </View>
        );
      })}
    </View>
  );
}

/**
 * My Promotions / Sales & Earnings / History / Payouts. On the dashboard
 * the others are pushed; between the sub screens a tab replaces the
 * screen, and My Promotions goes back to the dashboard.
 */
export function AffiliateSectionTabs({
  active,
  style,
}: {
  active: AffiliateSectionKey;
  style?: object;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { theme, styles } = useTrackingStyles();
  const busyRef = useRef(false);

  const tabs: { key: AffiliateSectionKey; label: string }[] = [
    { key: "mine", label: t("afpTilePromotions") },
    { key: "sales", label: t("afpDbTabSales") },
    { key: "history", label: t("afpDbTabHistory") },
    { key: "payouts", label: t("afpTilePayouts") },
  ];

  const open = (key: AffiliateSectionKey) => {
    if (key === active || busyRef.current) return;
    busyRef.current = true;
    setTimeout(() => {
      busyRef.current = false;
    }, 600);
    const route = AFFILIATE_SECTION_ROUTES[key];
    if (active === "mine") router.push(route as any);
    else if (key === "mine") router.dismissTo(route as any);
    else router.replace(route as any);
  };

  const activeIndex = tabs.findIndex((tab) => tab.key === active);

  return (
    <View style={[styles.tabs, style]} accessibilityRole="tablist">
      {tabs.map((tab, index) => {
        const isActive = tab.key === active;
        // A divider between two plain tabs only
        const divider =
          index > 0 && index !== activeIndex && index - 1 !== activeIndex;
        return (
          <React.Fragment key={tab.key}>
            {divider ? <View style={styles.tabDivider} /> : null}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => open(tab.key)}
              disabled={isActive}
              style={[styles.tab, isActive && styles.tabActiveWrap]}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={tab.label}
            >
              {isActive ? (
                <LinearGradient
                  colors={[theme.marketGreen, theme.darkGreen]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={styles.tabActive}
                >
                  <Text
                    style={[styles.tabText, styles.tabTextActive]}
                    numberOfLines={lineCap(tab.label)}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    {tab.label}
                  </Text>
                </LinearGradient>
              ) : (
                <Text
                  style={styles.tabText}
                  numberOfLines={lineCap(tab.label)}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {tab.label}
                </Text>
              )}
            </TouchableOpacity>
          </React.Fragment>
        );
      })}
    </View>
  );
}
