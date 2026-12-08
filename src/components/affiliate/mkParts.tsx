import React, { memo, useCallback, useMemo, useState } from "react";
import { StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import AppImage from "@/src/components/AppImage";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import {
  formatAffiliateMoney,
  formatPercent,
} from "@/src/components/affiliate/affiliateParts";
import { estimateCommissionPerSale } from "@/src/services/affiliateService";
import { fetchRank, getCachedRank } from "@/src/services/rankService";
import { resolveApiImageUrl } from "@/src/utils/media";
import Logger from "@/src/services/logger";
import type { AffiliateProduct } from "@/src/types/affiliateProgram";
import type { RankData } from "@/src/types/rank";

/**
 * Marketplace "Affiliate Products" view (QA Fix 09, screen 01): only a
 * signed-in customer whose rank allows promoting products
 * (`can_promote_products`) while live affiliate commerce is on
 * (`affiliate_commerce_enabled`). Cached rank first, then GET /api/rank on
 * every focus so a new badge or a switched-off program shows up.
 */
/**
 * Marketplace Affiliate Products switch (client Phase 2C pp 32–33): shown to
 * every customer. active = approved Affiliate with live commerce (switch
 * works); locked = Member / Ambassador / guest (OFF, "Unlock at Affiliate
 * rank"); comingSoon = Affiliate while commerce is off; hidden = business.
 */
export type MkAffiliateAccess = "hidden" | "locked" | "comingSoon" | "active";

export function useMkAffiliateAccess(): MkAffiliateAccess {
  const isCustomerSide = useAppSelector(
    (s) => s.user.isGuest || s.user.userRole === "customer",
  );
  const canView = useAppSelector(
    (s) =>
      !s.user.isGuest && !!s.user.accessToken && s.user.userRole === "customer",
  );
  const [rank, setRank] = useState<RankData | null>(() => getCachedRank());

  useFocusEffect(
    useCallback(() => {
      if (!canView) return;
      let active = true;
      fetchRank()
        .then((next) => {
          if (active) setRank(next);
        })
        .catch((err) => Logger.warn("Marketplace affiliate rank failed:", err));
      return () => {
        active = false;
      };
    }, [canView]),
  );

  if (!isCustomerSide) return "hidden";
  if (!canView || rank?.profile.can_promote_products !== true) return "locked";
  return rank.affiliate_commerce_enabled === true ? "active" : "comingSoon";
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    // ── Toggle card ──
    toggleCard: {
      marginHorizontal: moderateWidthScale(16),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(12),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.white,
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(3) },
      shadowOpacity: 0.08,
      shadowRadius: moderateWidthScale(8),
      elevation: 2,
    },
    toggleCrown: {
      alignSelf: "flex-start",
      marginTop: moderateHeightScale(1),
    },
    toggleTextCol: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    toggleTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      columnGap: moderateWidthScale(8),
      rowGap: moderateHeightScale(4),
    },
    toggleTitle: {
      flexShrink: 1,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    viewPill: {
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(2),
      borderRadius: 999,
      backgroundColor: theme.mintTintStrong,
    },
    viewPillText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.successGreen,
    },
    lockPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(3),
      backgroundColor: theme.tileGoldCream,
    },
    lockPillText: { color: theme.goldTextDark },
    toggleSubtitle: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },

    // ── Product card ──
    card: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(3) },
      shadowOpacity: 0.09,
      shadowRadius: moderateWidthScale(8),
      elevation: 3,
    },
    cardInner: {
      borderRadius: moderateWidthScale(16),
      overflow: "hidden",
    },
    imageWrap: {
      backgroundColor: theme.surfaceRaised,
    },
    image: {
      width: "100%",
      height: "100%",
    },
    body: {
      paddingHorizontal: moderateWidthScale(10),
      paddingTop: moderateHeightScale(8),
      gap: moderateHeightScale(2),
    },
    name: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    price: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    // Pill, then the per-sale amount under it (side by side cut the money off)
    earnRow: {
      alignItems: "flex-start",
      gap: moderateHeightScale(3),
      paddingHorizontal: moderateWidthScale(10),
      paddingTop: moderateHeightScale(6),
    },
    earnPill: {
      maxWidth: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(3),
      paddingHorizontal: moderateWidthScale(7),
      paddingVertical: moderateHeightScale(3),
      borderRadius: 999,
      backgroundColor: theme.goldenBuy,
    },
    earnPillText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    perSale: {
      alignSelf: "stretch",
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      fontVariant: ["tabular-nums"],
    },
    applyWrap: {
      paddingHorizontal: moderateWidthScale(10),
      paddingTop: moderateHeightScale(8),
      paddingBottom: moderateHeightScale(10),
    },
    applyButton: {
      minHeight: heightScale(38),
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(10),
    },
    applyText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
      textAlign: "center",
    },
  });

function useMkStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

/** Crown + "Affiliate Products" + "Affiliate View" pill + switch. */
export function MkAffiliateToggleCard({
  value,
  onValueChange,
  access = "active",
  onLockedPress,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  access?: MkAffiliateAccess;
  /** Locked / Coming Soon tap (opens My Rank or the sign-in prompt) */
  onLockedPress?: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useMkStyles();
  const title = t("afpMkAffiliateProducts");
  const subtitle = t("afpMkToggleSubtitle");
  const locked = access !== "active";
  const on = !locked && value;
  return (
    // Whole card toggles (bigger target than the bare switch)
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => (locked ? onLockedPress?.() : onValueChange(!value))}
      style={styles.toggleCard}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: locked }}
      accessibilityLabel={title}
      accessibilityHint={
        locked
          ? access === "comingSoon"
            ? t("comingSoon")
            : t("afpMkUnlockAtAffiliate")
          : subtitle
      }
    >
      <MaterialCommunityIcons
        name="crown"
        size={iconScale(26)}
        color={theme.goldBorder}
        style={styles.toggleCrown}
      />
      <View style={styles.toggleTextCol}>
        <View style={styles.toggleTitleRow}>
          <Text style={styles.toggleTitle}>{title}</Text>
          {locked ? (
            <View style={[styles.viewPill, styles.lockPill]}>
              <MaterialCommunityIcons
                name="lock"
                size={iconScale(11)}
                color={theme.goldTextDark}
              />
              <Text
                style={[styles.viewPillText, styles.lockPillText]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {access === "comingSoon"
                  ? t("comingSoon")
                  : t("afpMkUnlockAtAffiliate")}
              </Text>
            </View>
          ) : (
            <View style={styles.viewPill}>
              <Text
                style={styles.viewPillText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {t("afpMkAffiliateView")}
              </Text>
            </View>
          )}
        </View>
        <Text style={styles.toggleSubtitle}>{subtitle}</Text>
      </View>
      {/* The card handles the tap; a live Switch would toggle twice */}
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Switch
          disabled={locked}
          value={on}
          onValueChange={onValueChange}
          trackColor={{ false: theme.lightGreen2, true: theme.successGreen }}
          thumbColor={theme.white}
          ios_backgroundColor={theme.lightGreen2}
        />
      </View>
    </TouchableOpacity>
  );
}

/**
 * Two-column affiliate offer card: image, name, price, gold "Earn N%"
 * pill with the estimated amount per sale, and "Apply to Promote".
 * Image / name open the normal product page.
 */
function MkAffiliateProductCardBase({
  product,
  width,
  onOpen,
  onApply,
}: {
  product: AffiliateProduct;
  width: number;
  onOpen: () => void;
  onApply: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useMkStyles();
  const percent = formatPercent(product.commission_percentage);
  const perSale = estimateCommissionPerSale(
    product.price,
    product.commission_percentage,
  );
  const price = formatAffiliateMoney(product.price);
  const earnLabel = t("afpEarnPercent", { percent });
  const perSaleLabel =
    perSale != null
      ? t("afpPerSale", { amount: formatAffiliateMoney(perSale) })
      : null;
  const imageHeight = Math.round(width * 0.68);

  return (
    <View style={[styles.card, { width }]}>
      <View style={styles.cardInner}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={[product.name, price, earnLabel, perSaleLabel]
            .filter(Boolean)
            .join(", ")}
        >
          <View style={[styles.imageWrap, { height: imageHeight }]}>
            <AppImage
              uri={resolveApiImageUrl(product.image_url)}
              style={styles.image}
              contentFit="cover"
              recyclingKey={`mp-aff-card-${product.id}`}
            />
          </View>
          <View style={styles.body}>
            <Text style={styles.name} numberOfLines={1}>
              {product.name}
            </Text>
            <Text style={styles.price} numberOfLines={1}>
              {price}
            </Text>
          </View>
          <View style={styles.earnRow}>
            <View style={styles.earnPill}>
              <MaterialCommunityIcons
                name="crown"
                size={iconScale(13)}
                color={theme.goldTextDark}
              />
              <Text
                style={styles.earnPillText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {earnLabel}
              </Text>
            </View>
            {perSaleLabel ? (
              <Text
                style={styles.perSale}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {perSaleLabel}
              </Text>
            ) : null}
          </View>
        </TouchableOpacity>

        <View style={styles.applyWrap}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={onApply}
            accessibilityRole="button"
            accessibilityLabel={`${t("afpApplyTitle")}, ${product.name}`}
          >
            <LinearGradient
              colors={[theme.marketGreen, theme.darkGreen]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={styles.applyButton}
            >
              <Text
                style={styles.applyText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t("afpApplyTitle")}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

export const MkAffiliateProductCard = memo(MkAffiliateProductCardBase);
