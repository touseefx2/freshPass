import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { StatusPill } from "@/src/components/ambassador/parts";
import {
  applicationIcon,
  applicationTone,
  formatAffiliateMoney,
  formatPercent,
} from "@/src/components/affiliate/affiliateParts";
import { isOwnBusinessInCustomerMode } from "@/src/state/slices/userSlice";
import { fetchRank, getCachedRank } from "@/src/services/rankService";
import type { RankData } from "@/src/types/rank";
import type { ShopProduct } from "@/src/types/shopProduct";
import type { AffiliateApplicationStatus } from "@/src/types/affiliateProgram";

const CROWN_DISC = moderateWidthScale(58);
const NAV_LOCK_MS = 800;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrap: {
      gap: moderateHeightScale(10),
    },
    // ── Dark green offer card ──
    hero: {
      borderRadius: moderateWidthScale(16),
      paddingHorizontal: moderateWidthScale(14),
      paddingTop: moderateHeightScale(14),
      paddingBottom: moderateHeightScale(14),
      gap: moderateHeightScale(12),
      overflow: "hidden",
    },
    heroHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    crownDisc: {
      width: CROWN_DISC,
      height: CROWN_DISC,
      borderRadius: CROWN_DISC / 2,
      backgroundColor: theme.apptGoldBg,
      alignItems: "center",
      justifyContent: "center",
    },
    heroBody: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    heroTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    heroSub: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.white70,
    },
    earnBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      borderRadius: moderateWidthScale(10),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(9),
      marginHorizontal: moderateWidthScale(6),
    },
    earnRow: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    earnBody: {
      flex: 1,
      gap: moderateHeightScale(1),
    },
    earnTitle: {
      fontSize: fontSize.size15,
      lineHeight: fontSize.size15 * 1.3,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    earnSub: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.35,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    // ── What you get ──
    checks: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderLight,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
      gap: moderateHeightScale(8),
    },
    checkRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(10),
    },
    checkIcon: {
      marginTop: moderateHeightScale(1),
    },
    checkText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    // ── Request status (shown in place of Apply) ──
    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
      minHeight: moderateHeightScale(48),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      backgroundColor: theme.tileGoldCream,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(8),
    },
    statusLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    // ── Buttons ──
    goldButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(10),
      minHeight: moderateHeightScale(48),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(10),
    },
    goldButtonText: {
      flexShrink: 1,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    outlineButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(10),
      minHeight: moderateHeightScale(46),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderMedium,
      backgroundColor: theme.white,
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(9),
    },
    outlineButtonText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    outlineButtonHint: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
  });

const STATUS_FALLBACK_KEYS: Record<AffiliateApplicationStatus, string> = {
  pending: "afpCardStatusPending",
  approved: "afpCardStatusApproved",
  declined: "afpCardStatusDeclined",
  revoked: "afpCardStatusRevoked",
};

/** Approved Affiliate (can_promote_products) with live commerce switched on. */
function canSeeAffiliateOffers(rank: RankData | null | undefined): boolean {
  return (
    rank?.affiliate_commerce_enabled === true &&
    rank.profile.can_promote_products === true
  );
}

/**
 * Product detail: "Affiliate Promotion" offer card (Phase 9 §8.1, client QA
 * Fix 09 screen 02). Shown only to signed-in customers (customer mode) when
 * the product is open to affiliates, never on the user's own product. Apply
 * shows only when `can_apply`; a member who already applied sees the request
 * status instead. Hidden while live affiliate commerce is off
 * (`affiliate_commerce_enabled`).
 */
export default function AffiliatePromotionCard({
  product,
  style,
}: {
  product: ShopProduct;
  /**
   * Kept for the existing callers; the title now sits inside the card
   * (client sample), so both variants render the same.
   */
  titleVariant?: "heading" | "section";
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const navLockRef = useRef(false);

  const promotion = product.affiliatePromotion ?? null;
  const businessId = product.business_id ?? product.seller?.id ?? null;
  const canView = useAppSelector(
    (s) =>
      !s.user.isGuest &&
      !!s.user.accessToken &&
      s.user.userRole === "customer",
  );
  const isOwnProduct = useAppSelector((s) =>
    isOwnBusinessInCustomerMode(s.user, businessId),
  );

  // Only approved Affiliates see offers (QA Fix 09), and only while live
  // affiliate commerce is on (QA Fix 07: hidden while it is Coming Soon)
  const [commerceOn, setCommerceOn] = useState(() =>
    canSeeAffiliateOffers(getCachedRank()),
  );
  const needsRank = !!promotion && canView && !isOwnProduct;
  useEffect(() => {
    if (!needsRank || commerceOn) return;
    let active = true;
    fetchRank()
      .then((rank) => {
        if (active) setCommerceOn(canSeeAffiliateOffers(rank));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // Once per product screen: the flag only changes from the server
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsRank]);

  const proReel = promotion?.pro_reels?.[0] ?? null;
  const productId = String(product.id);

  // One screen per tap (the push animation leaves the button live briefly)
  const guardedPush = useCallback((run: () => void) => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    run();
    setTimeout(() => {
      navLockRef.current = false;
    }, NAV_LOCK_MS);
  }, []);

  const openProReel = useCallback(() => {
    if (!proReel) return;
    guardedPush(() =>
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(proReel.id) },
      } as any),
    );
  }, [guardedPush, proReel, router]);

  const openApply = useCallback(() => {
    guardedPush(() =>
      router.push({
        pathname: "/(main)/affiliate/apply",
        params: { productId },
      } as any),
    );
  }, [guardedPush, productId, router]);

  if (!promotion || !canView || isOwnProduct || !commerceOn) return null;

  const application = promotion.my_application;
  const perSale = promotion.commission_per_sale;
  const hasPerSale = perSale != null && perSale > 0;
  const statusLabel = application
    ? application.status_label?.trim() ||
      t(STATUS_FALLBACK_KEYS[application.status] ?? "afpCardStatusPending")
    : "";
  const earnText = t("afpPdEarnCommission", {
    percent: formatPercent(promotion.commission_percentage),
  });
  const perSaleText = hasPerSale
    ? t("afpPdPerQualifyingSale", { amount: formatAffiliateMoney(perSale) })
    : "";
  const checkLines = [
    proReel ? t("afpPdCheckReel") : t("afpPdCheckOwnReel"),
    t("afpPdCheckLink"),
    t("afpPdCheckReturnPeriod"),
  ];

  return (
    <View style={[styles.wrap, style]}>
      <LinearGradient
        colors={[theme.darkGreen, theme.darkGreenDeep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroHead}>
          <View style={styles.crownDisc}>
            <MaterialCommunityIcons
              name="crown-outline"
              size={iconScale(40)}
              color={theme.goldenBuy}
            />
          </View>
          <View style={styles.heroBody}>
            <Text style={styles.heroTitle} accessibilityRole="header">
              {t("afpPdTitle")}
            </Text>
            <Text style={styles.heroSub}>{t("afpPdSubtitle")}</Text>
          </View>
        </View>

        <LinearGradient
          colors={[theme.tileGoldCream, theme.goldenBuy]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.earnBox}
        >
          <View
            accessible
            accessibilityLabel={hasPerSale ? `${earnText}, ${perSaleText}` : earnText}
            style={styles.earnRow}
          >
            <MaterialCommunityIcons
              name="database"
              size={iconScale(30)}
              color={theme.goldTextDark}
            />
            <View style={styles.earnBody}>
              <Text style={styles.earnTitle}>{earnText}</Text>
              {hasPerSale ? (
                <Text style={styles.earnSub}>{perSaleText}</Text>
              ) : null}
            </View>
          </View>
        </LinearGradient>
      </LinearGradient>

      <View style={styles.checks}>
        {checkLines.map((line) => (
          <View key={line} style={styles.checkRow}>
            <MaterialCommunityIcons
              name="check-bold"
              size={iconScale(17)}
              color={theme.successGreen}
              style={styles.checkIcon}
            />
            <Text style={styles.checkText}>{line}</Text>
          </View>
        ))}
      </View>

      {application ? (
        <View
          style={styles.statusRow}
          accessible
          accessibilityLabel={`${t("afpCardYourRequest")} ${statusLabel}`}
        >
          <Text style={styles.statusLabel}>{t("afpCardYourRequest")}</Text>
          <StatusPill
            label={statusLabel}
            tone={applicationTone(application.status)}
            icon={applicationIcon(application.status)}
          />
        </View>
      ) : null}

      {promotion.can_apply ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={openApply}
          accessibilityRole="button"
          accessibilityLabel={t("afpApplyTitle")}
        >
          <LinearGradient
            colors={[theme.goldenBuy, theme.goldGlowRim]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.goldButton}
          >
            <MaterialCommunityIcons
              name="send-outline"
              size={iconScale(20)}
              color={theme.darkGreen}
            />
            <Text
              style={styles.goldButtonText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {t("afpApplyTitle")}
            </Text>
          </LinearGradient>
        </TouchableOpacity>
      ) : null}

      {proReel ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={openProReel}
          style={styles.outlineButton}
          accessibilityRole="button"
          accessibilityLabel={`${t("afpPdViewProReel")} ${t("afpPdReuseAllowed")}`}
        >
          <MaterialCommunityIcons
            name="movie-open-play-outline"
            size={iconScale(20)}
            color={theme.darkGreen}
          />
          <Text
            style={styles.outlineButtonText}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {t("afpPdViewProReel")}{" "}
            <Text style={styles.outlineButtonHint}>{t("afpPdReuseAllowed")}</Text>
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
