import React, { useCallback, useMemo, useState } from "react";
import {
  I18nManager,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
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
import { FlowCard } from "@/src/components/reelFlow/flowParts";
import type { CommunityIcon } from "@/src/components/ambassador/parts";
import {
  AffiliateThumb,
  StatsRow,
  TrackingLinkBox,
  applicationIcon,
  formatAffiliateDate,
  formatAffiliateMoney,
  formatPercent,
  formatWholeNumber,
} from "@/src/components/affiliate/affiliateParts";
import { estimateCommissionPerSale } from "@/src/services/affiliateService";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import type { AffiliateApplication } from "@/src/types/affiliateProgram";

/**
 * One affiliate application (A3, client QA Fix 09 screen 07 card).
 * Approved: commission pill, sales / earned line, Copy Link / Use Pro's Reel
 * / Create My Reel chips, and a ⋯ button that opens the full tracking link
 * (Copy / Share), clicks and dates. Other statuses keep their dates, the
 * pending note or the pro's reason.
 */
export default function PromotionCard({
  application,
  onCreateReel,
  onUseProReel,
  onPress,
}: {
  application: AffiliateApplication;
  onCreateReel: (application: AffiliateApplication) => void;
  onUseProReel: (application: AffiliateApplication) => void;
  /** Optional: the top of the card becomes tappable and shows a chevron */
  onPress?: (application: AffiliateApplication) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { showBanner } = useNotificationContext();
  const [expanded, setExpanded] = useState(false);

  const { status, tracking_link: link } = application;
  const approved = status === "approved";
  const applied = formatAffiliateDate(application.applied_at);
  const reviewed = formatAffiliateDate(application.reviewed_at);
  const productName = application.product?.name ?? t("afpProductFallback");
  const businessName = application.business?.title ?? null;
  const percent = application.commission_percentage;
  const perSale = estimateCommissionPerSale(
    application.product?.price,
    percent,
  );
  const orders = link?.orders_count ?? 0;
  const earned = link?.earned_amount ?? null;

  const statusColors =
    status === "approved"
      ? { bg: theme.mintTint, fg: theme.successGreen }
      : status === "pending"
        ? { bg: theme.tileGoldCream, fg: theme.orangeBrownText }
        : { bg: theme.lightRed, fg: theme.red };

  const copyLink = useCallback(async () => {
    if (!link?.url) return;
    try {
      await Clipboard.setStringAsync(link.url);
      showBanner(t("afpLinkCopied"), link.url, "success", 2000);
    } catch (err) {
      Logger.warn("Copy affiliate link failed:", err);
      showBanner(t("error"), t("afpLinkCopyFailed"), "error");
    }
  }, [link?.url, showBanner, t]);

  const datesText =
    applied || reviewed
      ? [
          applied ? t("afpAppliedOn", { date: applied }) : null,
          reviewed && status !== "pending"
            ? t("afpAnsweredOn", { date: reviewed })
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "";

  const reelRow =
    application.reel_reuse_requested && application.reel ? (
      <View style={styles.reelRow}>
        <AffiliateThumb
          uri={application.reel.thumbnail_url}
          size={moderateWidthScale(40)}
          radius={moderateWidthScale(8)}
          icon="movie-open-outline"
        />
        <View style={styles.flex}>
          <Text style={styles.reelTitle}>{t("afpReuseRequested")}</Text>
          {application.reel.caption ? (
            <Text style={styles.meta} numberOfLines={1}>
              {application.reel.caption}
            </Text>
          ) : null}
        </View>
      </View>
    ) : null;

  const topContent = (
    <>
      <AffiliateThumb
        uri={application.product?.image_url}
        size={moderateWidthScale(84)}
      />
      <View style={styles.body}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={2}>
            {productName}
          </Text>
          <View
            style={[styles.statusPill, { backgroundColor: statusColors.bg }]}
          >
            {approved ? (
              <View
                style={[styles.statusDot, { backgroundColor: statusColors.fg }]}
              />
            ) : (
              <MaterialCommunityIcons
                name={applicationIcon(status)}
                size={iconScale(12)}
                color={statusColors.fg}
              />
            )}
            <Text
              style={[styles.statusText, { color: statusColors.fg }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {application.status_label}
            </Text>
          </View>
        </View>
        {businessName ? (
          <Text style={styles.meta} numberOfLines={1}>
            {t("afpDbByBusiness", { name: businessName })}
          </Text>
        ) : null}
        {percent != null ? (
          <View style={styles.commissionPill}>
            <Text style={styles.commissionText} numberOfLines={2}>
              <Text style={styles.commissionStrong}>
                {t("afpDbCommissionPercent", {
                  percent: formatPercent(percent),
                })}
              </Text>
              {perSale != null
                ? ` (${t("afpPerSale", { amount: formatAffiliateMoney(perSale) })})`
                : ""}
            </Text>
          </View>
        ) : null}
        {approved && link ? (
          <View style={styles.salesRow}>
            <MaterialCommunityIcons
              name="cart-outline"
              size={iconScale(16)}
              color={theme.darkGreen}
            />
            <Text style={styles.salesText} numberOfLines={2}>
              <Text style={styles.salesStrong}>
                {formatWholeNumber(orders)}
              </Text>
              {` ${t("afpDbSalesWord", { count: orders })}`}
              {earned != null ? (
                <>
                  <Text style={styles.salesDivider}>{"  |  "}</Text>
                  {`${t("afpStatEarned")} `}
                  <Text style={styles.salesStrong}>
                    {formatAffiliateMoney(earned)}
                  </Text>
                </>
              ) : null}
            </Text>
          </View>
        ) : null}
      </View>
      {onPress ? (
        <MaterialCommunityIcons
          name={I18nManager.isRTL ? "chevron-left" : "chevron-right"}
          size={iconScale(22)}
          color={theme.darkGreen}
          style={styles.chevron}
        />
      ) : null}
    </>
  );

  const topA11y = [
    productName,
    businessName ? t("afpDbByBusiness", { name: businessName }) : null,
    application.status_label,
    percent != null
      ? t("afpDbCommissionPercent", { percent: formatPercent(percent) })
      : null,
    perSale != null
      ? t("afpPerSale", { amount: formatAffiliateMoney(perSale) })
      : null,
    approved && link
      ? `${formatWholeNumber(orders)} ${t("afpDbSalesWord", { count: orders })}`
      : null,
    approved && link && earned != null
      ? `${t("afpStatEarned")} ${formatAffiliateMoney(earned)}`
      : null,
  ]
    .filter(Boolean)
    .join(", ");

  const chips: {
    key: string;
    icon: CommunityIcon;
    label: string;
    onPress: () => void;
  }[] = approved
    ? [
        ...(link
          ? [
              {
                key: "copy",
                icon: "link-variant" as CommunityIcon,
                label: t("afpDbCopyLink"),
                onPress: () => void copyLink(),
              },
            ]
          : []),
        ...(application.reel_reuse_requested
          ? [
              {
                key: "reuse",
                icon: "play-outline" as CommunityIcon,
                label: t("afpPostProReel"),
                onPress: () => onUseProReel(application),
              },
            ]
          : []),
        {
          key: "create",
          icon: "pencil-outline" as CommunityIcon,
          label: t("afpCreateMyReel"),
          onPress: () => onCreateReel(application),
        },
      ]
    : [];

  return (
    <FlowCard style={styles.card}>
      {onPress ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => onPress(application)}
          style={styles.top}
          accessibilityRole="button"
          accessibilityLabel={topA11y}
        >
          {topContent}
        </TouchableOpacity>
      ) : (
        <View style={styles.top} accessible accessibilityLabel={topA11y}>
          {topContent}
        </View>
      )}

      {!approved && datesText ? (
        <Text style={styles.dates}>{datesText}</Text>
      ) : null}

      {status === "pending" ? (
        <Text style={styles.note}>{t("afpPendingCardText")}</Text>
      ) : null}

      {status === "declined" || status === "revoked" ? (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonTitle}>
            {status === "revoked"
              ? t("afpStoppedTitle")
              : t("afpDeclinedTitle")}
          </Text>
          {application.review_reason ? (
            <Text style={styles.reasonText}>{application.review_reason}</Text>
          ) : null}
          {status === "revoked" ? (
            <Text style={styles.reasonNote}>{t("afpStoppedNote")}</Text>
          ) : null}
        </View>
      ) : null}

      {!approved ? reelRow : null}

      {approved ? (
        <View style={styles.chipRow}>
          <View style={styles.chips}>
            {chips.map((chip) => (
              <TouchableOpacity
                key={chip.key}
                activeOpacity={0.8}
                onPress={chip.onPress}
                style={styles.chip}
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityRole="button"
                accessibilityLabel={chip.label}
              >
                <MaterialCommunityIcons
                  name={chip.icon}
                  size={iconScale(16)}
                  color={theme.darkGreen}
                />
                <Text
                  style={styles.chipText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setExpanded((v) => !v)}
            style={[
              styles.chip,
              styles.moreChip,
              expanded && styles.moreChipOn,
            ]}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="button"
            accessibilityLabel={t("afpDbMoreOptions")}
            accessibilityState={{ expanded }}
          >
            <MaterialCommunityIcons
              name="dots-horizontal"
              size={iconScale(18)}
              color={expanded ? theme.white : theme.darkGreen}
            />
          </TouchableOpacity>
        </View>
      ) : null}

      {approved && expanded ? (
        <View style={styles.more}>
          {link ? (
            <>
              <TrackingLinkBox link={link} />
              <StatsRow
                items={[
                  {
                    label: t("afpStatClicks"),
                    value: formatWholeNumber(link.clicks_count),
                  },
                  {
                    label: t("afpStatOrders"),
                    value: formatWholeNumber(link.orders_count),
                  },
                  {
                    label: t("afpStatEarned"),
                    value: formatAffiliateMoney(link.earned_amount),
                  },
                ]}
              />
            </>
          ) : null}
          {reelRow}
          {datesText ? <Text style={styles.dates}>{datesText}</Text> : null}
        </View>
      ) : null}
    </FlowCard>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      padding: moderateWidthScale(12),
      borderRadius: moderateWidthScale(18),
      gap: moderateHeightScale(12),
    },
    flex: { flex: 1 },
    top: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    body: {
      flex: 1,
      gap: moderateHeightScale(4),
    },
    nameRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(8),
    },
    name: {
      flex: 1,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    statusPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
      maxWidth: "45%",
      borderRadius: moderateWidthScale(999),
      paddingHorizontal: moderateWidthScale(9),
      paddingVertical: moderateHeightScale(3),
    },
    statusDot: {
      width: moderateWidthScale(8),
      height: moderateWidthScale(8),
      borderRadius: moderateWidthScale(4),
    },
    statusText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
    },
    meta: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    commissionPill: {
      alignSelf: "flex-start",
      maxWidth: "100%",
      backgroundColor: theme.tileGoldCream,
      borderRadius: moderateWidthScale(999),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(3),
      marginTop: moderateHeightScale(2),
    },
    commissionText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.goldTextDark,
    },
    commissionStrong: {
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    salesRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      marginTop: moderateHeightScale(2),
    },
    salesText: {
      flex: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    salesStrong: {
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    salesDivider: {
      color: theme.borderNormal,
    },
    chevron: {
      alignSelf: "center",
    },
    dates: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    note: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    reasonBox: {
      backgroundColor: theme.lightGreen07,
      borderRadius: moderateWidthScale(12),
      padding: moderateWidthScale(12),
      gap: moderateHeightScale(4),
    },
    reasonTitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    reasonText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    reasonNote: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    reelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    reelTitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    // ⋯ stays at the end of the first row; the chips wrap in their own box
    chipRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(6),
    },
    chips: {
      flex: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(5),
      minHeight: heightScale(34),
      flexGrow: 1,
      maxWidth: "100%",
      paddingHorizontal: moderateWidthScale(8),
      borderRadius: moderateWidthScale(10),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.background,
    },
    chipText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    moreChip: {
      flexGrow: 0,
      flexShrink: 0,
      minWidth: heightScale(38),
      paddingHorizontal: moderateWidthScale(8),
    },
    moreChipOn: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.darkGreen,
    },
    more: {
      gap: moderateHeightScale(12),
    },
  });
