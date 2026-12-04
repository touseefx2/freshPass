import React, { useCallback, useMemo, useRef } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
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
import { FlowCard, SectionLabel } from "@/src/components/reelFlow/flowParts";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { StatusPill, type PillTone } from "@/src/components/ambassador/parts";
import { isOwnBusinessInCustomerMode } from "@/src/state/slices/userSlice";
import { formatRewardMoney } from "@/src/utils/rewardMath";
import type { ShopProduct } from "@/src/types/shopProduct";
import type { AffiliateApplicationStatus } from "@/src/types/affiliateProgram";

const ICON_SIZE = moderateWidthScale(40);
const NAV_LOCK_MS = 800;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrap: {
      gap: moderateHeightScale(10),
    },
    title: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    card: {
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
      gap: moderateHeightScale(12),
    },
    headRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    icon: {
      width: ICON_SIZE,
      height: ICON_SIZE,
      borderRadius: ICON_SIZE / 2,
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    headBody: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    earn: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      lineHeight: fontSize.size16 * 1.3,
    },
    perSale: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    note: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      lineHeight: fontSize.size13 * 1.45,
    },
    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
    },
    statusLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    actions: {
      gap: moderateHeightScale(10),
    },
  });

function statusTone(status: AffiliateApplicationStatus): PillTone {
  switch (status) {
    case "approved":
      return "success";
    case "declined":
    case "revoked":
      return "danger";
    default:
      return "pending";
  }
}

const STATUS_FALLBACK_KEYS: Record<AffiliateApplicationStatus, string> = {
  pending: "afpCardStatusPending",
  approved: "afpCardStatusApproved",
  declined: "afpCardStatusDeclined",
  revoked: "afpCardStatusRevoked",
};

/** "10" / "12.5" — no trailing zeros. */
function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return String(Math.round(value * 100) / 100);
}

/**
 * Product detail: "Promote as an Affiliate" (Phase 9 §8.1). Shown only to
 * signed-in customers (customer mode) when the product is open to affiliates,
 * never on the user's own product. Apply shows only when `can_apply`.
 */
export default function AffiliatePromotionCard({
  product,
  titleVariant = "heading",
  style,
}: {
  product: ShopProduct;
  /** "heading" = bold title like ReturnPolicyCard; "section" = flow SectionLabel */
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

  if (!promotion || !canView || isOwnProduct) return null;

  const application = promotion.my_application;
  const perSale = promotion.commission_per_sale;
  const statusLabel = application
    ? application.status_label?.trim() ||
      t(STATUS_FALLBACK_KEYS[application.status] ?? "afpCardStatusPending")
    : "";

  return (
    <View style={[styles.wrap, style]}>
      {titleVariant === "section" ? (
        <SectionLabel label={t("afpCardTitle")} />
      ) : (
        <Text style={styles.title} accessibilityRole="header">
          {t("afpCardTitle")}
        </Text>
      )}
      <FlowCard style={styles.card}>
        <View style={styles.headRow}>
          <View style={styles.icon}>
            <MaterialCommunityIcons
              name="handshake-outline"
              size={iconScale(20)}
              color={theme.goldTextDark}
            />
          </View>
          <View style={styles.headBody}>
            <Text style={styles.earn}>
              {t("afpCardEarn", {
                percent: formatPercent(promotion.commission_percentage),
              })}
            </Text>
            {perSale != null && perSale > 0 ? (
              <Text style={styles.perSale}>
                {t("afpCardPerSale", { amount: formatRewardMoney(perSale) })}
              </Text>
            ) : null}
          </View>
        </View>

        {perSale != null && perSale > 0 ? (
          <Text style={styles.note}>{t("afpCardPerSaleNote")}</Text>
        ) : null}

        {application ? (
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>{t("afpCardYourRequest")}</Text>
            <StatusPill
              label={statusLabel}
              tone={statusTone(application.status)}
            />
          </View>
        ) : null}

        {proReel || promotion.can_apply ? (
          <View style={styles.actions}>
            {proReel ? (
              <FlowButton
                label={t("afpViewProReel")}
                icon="play-circle-outline"
                variant="outline"
                compact
                onPress={openProReel}
              />
            ) : null}
            {promotion.can_apply ? (
              <FlowButton
                label={t("afpApplyToPromote")}
                icon="campaign"
                compact
                onPress={openApply}
              />
            ) : null}
          </View>
        ) : null}
      </FlowCard>
    </View>
  );
}
