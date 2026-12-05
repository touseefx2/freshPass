import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  I18nManager,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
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
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import { AffiliateThumb } from "@/src/components/affiliate/affiliateParts";
import type { AffiliateTrackingLink } from "@/src/types/affiliateProgram";

/**
 * Pieces of the client's "Approval - Unique Tracking Link" sample
 * (QA Fix 09, screen 05) for app/(main)/affiliate/promotion.tsx.
 */

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

const chevron = (): Icon => (I18nManager.isRTL ? "chevron-left" : "chevron-right");

function useParts() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

// ── Header: check burst + title ─────────────────────────────────────

const BURST = moderateWidthScale(72);
const RAY_ANGLES = [-105, -62, -22, 22, 62, 105];

/** Green check with short gold rays, like the sample's "approved" mark. */
function CheckBurst() {
  const { theme, styles } = useParts();
  return (
    <View style={styles.burst} accessible={false} importantForAccessibility="no-hide-descendants">
      {RAY_ANGLES.map((angle) => (
        <View
          key={angle}
          style={[
            styles.ray,
            {
              transform: [
                { rotate: `${angle}deg` },
                { translateY: -BURST * 0.42 },
              ],
            },
          ]}
        />
      ))}
      <View style={styles.burstCircle}>
        <MaterialCommunityIcons name="check-bold" size={iconScale(26)} color={theme.white} />
      </View>
    </View>
  );
}

export function ApprovedHeader({ title, text }: { title: string; text: string }) {
  const { styles } = useParts();
  return (
    <View style={styles.head}>
      <CheckBurst />
      <View style={styles.headBody}>
        <Text style={styles.headTitle} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.headText}>{text}</Text>
      </View>
    </View>
  );
}

// ── Product card ────────────────────────────────────────────────────

export function ApprovedProductCard({
  imageUrl,
  name,
  businessName,
  businessImage,
  percentLabel,
  perSaleLabel,
}: {
  imageUrl: string | null | undefined;
  name: string;
  businessName: string | null;
  businessImage: string | null | undefined;
  /** "10%"; null hides the gold box */
  percentLabel: string | null;
  /** "($3.00 per sale)"; null when the price is unknown */
  perSaleLabel: string | null;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const avatar = resolveApiImageUrl(businessImage);
  return (
    <View style={styles.card}>
      <View style={styles.productRow}>
        <AffiliateThumb
          uri={resolveApiImageUrl(imageUrl)}
          size={moderateWidthScale(84)}
          radius={moderateWidthScale(12)}
        />
        <View style={styles.productBody}>
          <Text style={styles.productName} numberOfLines={3}>
            {name}
          </Text>
          {businessName ? (
            <View style={styles.byRow}>
              <View style={styles.avatar}>
                {avatar ? (
                  <Image
                    source={{ uri: avatar }}
                    style={styles.avatarImage}
                    contentFit="cover"
                    transition={150}
                    accessible={false}
                  />
                ) : (
                  <MaterialCommunityIcons
                    name="storefront-outline"
                    size={iconScale(14)}
                    color={theme.darkGreen}
                  />
                )}
              </View>
              <Text style={styles.byText} numberOfLines={2}>
                {t("afpOkBy", { business: businessName })}
              </Text>
            </View>
          ) : null}
        </View>
        {percentLabel ? (
          <View
            style={styles.goldBox}
            accessible
            accessibilityLabel={[percentLabel, t("afpOkCommission"), perSaleLabel]
              .filter(Boolean)
              .join(" ")}
          >
            <View style={styles.goldTop}>
              <MaterialCommunityIcons
                name="database"
                size={iconScale(24)}
                color={theme.accentAmber}
              />
              <Text
                style={styles.goldPercent}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {percentLabel}
              </Text>
            </View>
            <Text
              style={styles.goldLabel}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {t("afpOkCommission")}
            </Text>
            {perSaleLabel ? (
              <Text style={styles.goldPerSale} numberOfLines={2}>
                {perSaleLabel}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

// ── Tracking link card ──────────────────────────────────────────────

/** "Your Unique Tracking Link": read-only link field, Share Link + Copy Link. */
export function UniqueLinkCard({ link }: { link: AffiliateTrackingLink | null }) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const { showBanner } = useNotificationContext();
  const [sharing, setSharing] = useState(false);
  const shareBusyRef = useRef(false);
  const url = link?.url ?? "";

  const copy = useCallback(async () => {
    if (!url) return;
    try {
      await Clipboard.setStringAsync(url);
      showBanner(t("afpLinkCopied"), url, "success", 2000);
    } catch (err) {
      Logger.warn("Copy affiliate link failed:", err);
      showBanner(t("error"), t("afpLinkCopyFailed"), "error");
    }
  }, [url, showBanner, t]);

  const share = useCallback(async () => {
    if (!url || shareBusyRef.current) return;
    shareBusyRef.current = true;
    setSharing(true);
    try {
      await Share.share({ message: url });
    } catch (err) {
      Logger.warn("Share affiliate link failed:", err);
    } finally {
      shareBusyRef.current = false;
      setSharing(false);
    }
  }, [url]);

  const showInfo = () => Alert.alert(t("afpOkLinkTitle"), t("afpOkLinkInfoText"));

  return (
    <View style={styles.linkCard}>
      <View style={styles.linkHead}>
        <MaterialCommunityIcons
          name="link-variant"
          size={iconScale(36)}
          color={theme.darkGreen}
          style={styles.linkHeadIcon}
        />
        <View style={styles.linkHeadBody}>
          <View style={styles.linkTitleRow}>
            <Text style={styles.linkTitle} accessibilityRole="header">
              {t("afpOkLinkTitle")}
            </Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={showInfo}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={t("afpOkLinkInfoLabel")}
            >
              <MaterialCommunityIcons
                name="information-outline"
                size={iconScale(18)}
                color={theme.darkGreen}
              />
            </TouchableOpacity>
          </View>
          <Text style={styles.linkText}>{t("afpOkLinkText")}</Text>
        </View>
      </View>

      {url ? (
        <>
          <View style={styles.fieldRow}>
            <View style={styles.field} accessible accessibilityLabel={`${t("afpYourLink")}: ${url}`}>
              <Text
                style={styles.fieldText}
                numberOfLines={1}
                ellipsizeMode="middle"
                selectable
              >
                {url}
              </Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => void copy()}
              style={styles.copyIconButton}
              accessibilityRole="button"
              accessibilityLabel={t("afpOkCopyLink")}
            >
              <MaterialCommunityIcons
                name="content-copy"
                size={iconScale(20)}
                color={theme.white}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.linkActions}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => void share()}
              disabled={sharing}
              style={[styles.linkButton, styles.shareButton]}
              accessibilityRole="button"
              accessibilityLabel={t("afpOkShareLink")}
              accessibilityState={{ busy: sharing }}
            >
              {sharing ? (
                <ActivityIndicator size="small" color={theme.darkGreen} />
              ) : (
                <MaterialCommunityIcons
                  name="share-variant"
                  size={iconScale(18)}
                  color={theme.darkGreen}
                />
              )}
              <Text
                style={styles.shareButtonText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t("afpOkShareLink")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => void copy()}
              style={styles.copyButtonTouch}
              accessibilityRole="button"
              accessibilityLabel={t("afpOkCopyLink")}
            >
              <LinearGradient
                colors={[theme.marketGreen, theme.darkGreen]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={styles.linkButton}
              >
                <MaterialCommunityIcons
                  name="link-variant"
                  size={iconScale(18)}
                  color={theme.white}
                />
                <Text
                  style={styles.copyButtonText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {t("afpOkCopyLink")}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <Text style={styles.linkPending}>{t("afpOkLinkPending")}</Text>
      )}
    </View>
  );
}

// ── Promote rows ────────────────────────────────────────────────────

export function PromoteOptionRow({
  icon,
  title,
  text,
  onPress,
}: {
  icon: Icon;
  title: string;
  text: string;
  onPress: () => void;
}) {
  const { theme, styles } = useParts();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={styles.optionRow}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${text}`}
    >
      <MaterialCommunityIcons name={icon} size={iconScale(32)} color={theme.darkGreen} />
      <View style={styles.optionBody}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionText}>{text}</Text>
      </View>
      <MaterialCommunityIcons name={chevron()} size={iconScale(26)} color={theme.darkGreen} />
    </TouchableOpacity>
  );
}

export function SectionTitle({ title }: { title: string }) {
  const { styles } = useParts();
  return (
    <Text style={styles.sectionTitle} accessibilityRole="header">
      {title}
    </Text>
  );
}

// ── How your commission works ───────────────────────────────────────

export function CommissionHowCard({
  title,
  lines,
}: {
  title: string;
  lines: { icon: Icon; text: string }[];
}) {
  const { theme, styles } = useParts();
  return (
    <View style={styles.howCard}>
      <View style={styles.howHead}>
        <MaterialCommunityIcons
          name="information-outline"
          size={iconScale(22)}
          color={theme.darkGreen}
        />
        <Text style={styles.howTitle} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {lines.map((line) => (
        <View key={line.text} style={styles.howLine}>
          <MaterialCommunityIcons name={line.icon} size={iconScale(20)} color={theme.darkGreen} />
          <Text style={styles.howText}>{line.text}</Text>
        </View>
      ))}
    </View>
  );
}

// ── Styles ──────────────────────────────────────────────────────────

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    head: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    burst: {
      width: BURST,
      height: BURST,
      alignItems: "center",
      justifyContent: "center",
    },
    ray: {
      position: "absolute",
      left: (BURST - moderateWidthScale(4)) / 2,
      top: (BURST - moderateWidthScale(11)) / 2,
      width: moderateWidthScale(4),
      height: moderateWidthScale(11),
      borderRadius: moderateWidthScale(2),
      backgroundColor: theme.goldenBuy,
    },
    burstCircle: {
      width: BURST * 0.62,
      height: BURST * 0.62,
      borderRadius: BURST * 0.31,
      backgroundColor: theme.successGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    headBody: {
      flex: 1,
      gap: moderateHeightScale(4),
    },
    headTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    headText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    card: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.lightGreen015,
      padding: moderateWidthScale(12),
      shadowColor: theme.shadow,
      shadowOpacity: 0.05,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
    },
    productRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    productBody: {
      flex: 1,
      gap: moderateHeightScale(8),
    },
    productName: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    byRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    avatar: {
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(13),
      overflow: "hidden",
      backgroundColor: theme.mintTint,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarImage: {
      width: "100%",
      height: "100%",
    },
    byText: {
      flex: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    goldBox: {
      maxWidth: "34%",
      minWidth: moderateWidthScale(82),
      backgroundColor: theme.tileGoldCream,
      borderRadius: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(8),
      paddingHorizontal: moderateWidthScale(8),
      alignItems: "center",
      gap: moderateHeightScale(2),
    },
    goldTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
    },
    goldPercent: {
      flexShrink: 1,
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    goldLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
    },
    goldPerSale: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.goldTextDark,
      textAlign: "center",
    },
    linkCard: {
      backgroundColor: theme.mintTint,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.successCardBorder,
      padding: moderateWidthScale(14),
      gap: moderateHeightScale(12),
    },
    linkHead: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
    },
    linkHeadIcon: {
      marginTop: moderateHeightScale(2),
    },
    linkHeadBody: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    linkTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(6),
    },
    linkTitle: {
      flexShrink: 1,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    linkText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    fieldRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    field: {
      flex: 1,
      minHeight: heightScale(44),
      justifyContent: "center",
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(10),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      paddingHorizontal: moderateWidthScale(12),
    },
    fieldText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreenDeep,
      textAlign: "left",
      writingDirection: "ltr",
    },
    copyIconButton: {
      width: heightScale(44),
      height: heightScale(44),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    linkActions: {
      flexDirection: "row",
      gap: moderateWidthScale(10),
    },
    linkButton: {
      flex: 1,
      minHeight: heightScale(46),
      borderRadius: moderateWidthScale(12),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(10),
    },
    shareButton: {
      backgroundColor: theme.mintTintStrong,
    },
    shareButtonText: {
      flexShrink: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    copyButtonTouch: {
      flex: 1,
    },
    copyButtonText: {
      flexShrink: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    linkPending: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    sectionTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
      marginTop: moderateHeightScale(4),
    },
    optionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.lightGreen015,
      paddingVertical: moderateHeightScale(12),
      paddingHorizontal: moderateWidthScale(14),
    },
    optionBody: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    optionTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    optionText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    howCard: {
      backgroundColor: theme.successCardBg,
      borderRadius: moderateWidthScale(16),
      padding: moderateWidthScale(14),
      gap: moderateHeightScale(10),
    },
    howHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    howTitle: {
      flex: 1,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    howLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      paddingStart: moderateWidthScale(14),
    },
    howText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreenDeep,
    },
  });
