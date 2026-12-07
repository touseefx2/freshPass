import React, { useCallback, useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
  I18nManager,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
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
import { estimateCommissionPerSale } from "@/src/services/affiliateService";
import {
  AffiliateThumb,
  formatAffiliateMoney,
  formatPercent,
} from "@/src/components/affiliate/affiliateParts";
import type {
  AffiliateApplication,
  AffiliateTrackingLink,
} from "@/src/types/affiliateProgram";

/**
 * Pieces of the client's "Create or Repost Product Reel" sample
 * (QA Fix 09, screen 06) for the product mode of
 * app/(main)/memberReels/post.tsx. Rates and prices come from the approved
 * application; nothing here hard-codes a number.
 */

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

function useParts() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

// ── Intro: reel icon + title ────────────────────────────────────────

export function RlIntro({ title, text }: { title: string; text: string }) {
  const { theme, styles } = useParts();
  return (
    <View style={styles.intro}>
      <View style={styles.introIcon} accessible={false}>
        <MaterialCommunityIcons
          name="movie-open-play-outline"
          size={iconScale(34)}
          color={theme.darkGreen}
        />
      </View>
      <View style={styles.flex}>
        <Text style={styles.introTitle} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.introText}>{text}</Text>
      </View>
    </View>
  );
}

// ── Product card: photo, name, "By <business>", gold commission box ──

export function RlProductCard({ application }: { application: AffiliateApplication }) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const product = application.product;
  const business = application.business;
  const rate = application.commission_percentage;
  const percent = rate != null ? formatPercent(rate) : null;
  const perSale = estimateCommissionPerSale(product?.price, rate);
  const businessImage = resolveApiImageUrl(business?.image_url ?? null);
  return (
    <View style={styles.productCard}>
      <AffiliateThumb
        uri={resolveApiImageUrl(product?.image_url ?? null)}
        size={moderateWidthScale(76)}
        radius={moderateWidthScale(12)}
        icon="package-variant-closed"
      />
      <View style={styles.productRest}>
        <View style={styles.productInfo}>
          <Text style={styles.productName} numberOfLines={2}>
            {product?.name || t("mrProductFallback")}
          </Text>
          {business?.title ? (
            <View style={styles.byRow}>
              <View style={styles.byAvatar}>
                {businessImage ? (
                  <Image
                    source={{ uri: businessImage }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={120}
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
                {t("mpPdBySeller", { name: business.title })}
              </Text>
            </View>
          ) : null}
        </View>
        {percent != null ? (
          <View style={styles.commissionBox}>
            <MaterialCommunityIcons
              name="database"
              size={iconScale(24)}
              color={theme.goldBorder}
            />
            <View style={styles.commissionTextCol}>
              <Text style={styles.commissionRate}>
                {`${percent}%`}
                <Text style={styles.commissionWord}>{` ${t("afpRlCommissionWord")}`}</Text>
              </Text>
              {perSale != null ? (
                <Text style={styles.commissionPerSale}>
                  {t("afpPerSale", { amount: formatAffiliateMoney(perSale) })}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

// ── Left column: 9:16 video tile ────────────────────────────────────

export function RlVideoTile({
  reuse,
  proThumbUrl,
  onDownloadProReel,
  downloadingProReel = false,
  thumbUri,
  hasVideo,
  duration,
  disabled,
  onPlay,
  onRecord,
  onPick,
  onChange,
}: {
  reuse: boolean;
  proThumbUrl: string | null;
  /** p35 "Download Reel": save the pro's video; hidden when there is no video_url */
  onDownloadProReel?: () => void;
  downloadingProReel?: boolean;
  thumbUri: string | null;
  hasVideo: boolean;
  duration: string | null;
  disabled: boolean;
  onPlay: () => void;
  onRecord: () => void;
  onPick: () => void;
  onChange: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();

  if (reuse) {
    const thumb = resolveApiImageUrl(proThumbUrl);
    return (
      <View style={styles.tileCol}>
        <View style={styles.tile} accessible accessibilityLabel={t("mrProReelTitle")}>
          {thumb ? (
            <Image
              source={{ uri: thumb }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
              accessible={false}
            />
          ) : (
            <MaterialCommunityIcons
              name="movie-open-outline"
              size={iconScale(30)}
              color={theme.white70}
            />
          )}
          <View style={styles.tileChip}>
            <MaterialCommunityIcons
              name="movie-open-play-outline"
              size={iconScale(13)}
              color={theme.white}
            />
            <Text style={styles.tileChipText} numberOfLines={1}>
              {t("mrProReelTitle")}
            </Text>
          </View>
        </View>
        {onDownloadProReel ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onDownloadProReel}
            disabled={downloadingProReel}
            style={styles.changeButton}
            accessibilityRole="button"
            accessibilityLabel={t("afpDownloadReel")}
            accessibilityState={{ disabled: downloadingProReel, busy: downloadingProReel }}
          >
            {downloadingProReel ? (
              <ActivityIndicator size="small" color={theme.buttonBack} />
            ) : (
              <MaterialCommunityIcons
                name="download"
                size={iconScale(16)}
                color={theme.buttonBack}
              />
            )}
            <Text style={styles.changeText} numberOfLines={1}>
              {t("afpDownloadReel")}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  if (hasVideo) {
    return (
      <View style={styles.tileCol}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onPlay}
          style={styles.tile}
          accessibilityRole="button"
          accessibilityLabel={t("srWatchVideo")}
        >
          {thumbUri ? (
            <Image
              source={{ uri: thumbUri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
              accessible={false}
            />
          ) : null}
          <View style={styles.playCircle}>
            <MaterialCommunityIcons name="play" size={iconScale(28)} color={theme.white} />
          </View>
          {duration ? (
            <View style={styles.durationChip}>
              <Text style={styles.durationText}>{duration}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onChange}
          disabled={disabled}
          style={styles.changeButton}
          accessibilityRole="button"
          accessibilityLabel={t("srChangeVideo")}
          accessibilityState={{ disabled }}
        >
          <MaterialCommunityIcons
            name="swap-horizontal"
            size={iconScale(16)}
            color={theme.buttonBack}
          />
          <Text style={styles.changeText} numberOfLines={1}>
            {t("change")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.tileCol}>
      <View style={[styles.tile, styles.tileEmpty]}>
        <MaterialCommunityIcons
          name="video-plus-outline"
          size={iconScale(30)}
          color={theme.goldenBuy}
        />
        <TileButton icon="record-circle-outline" label={t("srRecordVideo")} onPress={onRecord} />
        <TileButton icon="folder-image" label={t("srChooseFromPhone")} onPress={onPick} />
      </View>
    </View>
  );
}

function TileButton({
  icon,
  label,
  onPress,
}: {
  icon: Icon;
  label: string;
  onPress: () => void;
}) {
  const { theme, styles } = useParts();
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={styles.tileButton}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <MaterialCommunityIcons name={icon} size={iconScale(16)} color={theme.darkGreen} />
      <Text style={styles.tileButtonText} numberOfLines={2}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// ── Right column: "Choose How to Promote" ───────────────────────────

export function RlPromoteChoice({
  showReuse,
  reuse,
  disabled,
  onSelect,
}: {
  showReuse: boolean;
  reuse: boolean;
  disabled: boolean;
  onSelect: (reuse: boolean) => void;
}) {
  const { t } = useTranslation();
  const { styles } = useParts();
  return (
    <View style={styles.choiceCol}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {t("afpRlChooseHow")}
      </Text>
      <View style={styles.choiceList} accessibilityRole="radiogroup">
        {showReuse ? (
          <ChoiceCard
            icon="movie-open-play-outline"
            title={t("afpRlUseProReel")}
            text={t("afpRlUseProReelText")}
            selected={reuse}
            disabled={disabled}
            onPress={() => onSelect(true)}
          />
        ) : null}
        <ChoiceCard
          icon="video-outline"
          title={t("afpRlCreateOwn")}
          text={t("afpRlCreateOwnText")}
          selected={!reuse}
          disabled={disabled}
          onPress={() => onSelect(false)}
        />
      </View>
    </View>
  );
}

function ChoiceCard({
  icon,
  title,
  text,
  selected,
  disabled,
  onPress,
}: {
  icon: Icon;
  title: string;
  text: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { theme, styles } = useParts();
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled}
      style={[styles.choiceCard, selected && styles.choiceCardOn]}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={`${title}. ${text}`}
    >
      <MaterialCommunityIcons name={icon} size={iconScale(24)} color={theme.darkGreen} />
      <View style={styles.flex}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceText}>{text}</Text>
      </View>
      <MaterialCommunityIcons
        name={selected ? "check-circle" : "checkbox-blank-circle-outline"}
        size={iconScale(22)}
        color={selected ? theme.successGreen : theme.lightGreen2}
      />
    </TouchableOpacity>
  );
}

// ── Section title (same look as "Choose How to Promote") ────────────

export function RlSectionTitle({ title }: { title: string }) {
  const { styles } = useParts();
  return (
    <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]} accessibilityRole="header">
      {title}
    </Text>
  );
}

// ── "Your Tracking Link (Auto-Applied)" ─────────────────────────────

export function RlTrackingLinkCard({ link }: { link: AffiliateTrackingLink | null }) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const { showBanner } = useNotificationContext();
  const url = link?.url || null;

  const copy = useCallback(async () => {
    if (!url) return;
    try {
      await Clipboard.setStringAsync(url);
      showBanner(t("afpLinkCopied"), url, "success", 2000);
    } catch (err) {
      Logger.warn("Copy affiliate link failed:", err);
      showBanner(t("error"), t("afpLinkCopyFailed"), "error");
    }
  }, [showBanner, t, url]);

  const showInfo = useCallback(() => {
    Alert.alert(t("afpRlLinkTitle"), t("afpRlLinkAuto"));
  }, [t]);

  return (
    <View style={styles.linkCard}>
      <View style={styles.linkHead}>
        <MaterialCommunityIcons
          name="link-variant"
          size={iconScale(22)}
          color={theme.successGreen}
          style={I18nManager.isRTL ? styles.flipX : undefined}
        />
        <Text style={styles.linkTitle} accessibilityRole="header">
          {t("afpRlLinkTitle")}
          <Text style={styles.linkTitleSub}>{` ${t("afpRlAutoApplied")}`}</Text>
        </Text>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={showInfo}
          style={styles.infoButton}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("afpRlLinkInfo")}
        >
          <MaterialCommunityIcons
            name="information-outline"
            size={iconScale(20)}
            color={theme.darkGreen}
          />
        </TouchableOpacity>
      </View>
      {url ? (
        <View style={styles.linkRow}>
          <View style={styles.linkUrlBox}>
            <Text style={styles.linkUrl} numberOfLines={1} ellipsizeMode="middle" selectable>
              {url}
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => void copy()}
            style={styles.copyButton}
            accessibilityRole="button"
            accessibilityLabel={t("afpCopyLink")}
          >
            <MaterialCommunityIcons name="content-copy" size={iconScale(20)} color={theme.white} />
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={styles.linkAutoText}>{t("afpRlLinkAuto")}</Text>
      )}
    </View>
  );
}

const TILE_WIDTH_PERCENT = "42%";

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    flipX: { transform: [{ scaleX: -1 }] },
    intro: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
    },
    introIcon: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(12),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    introTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    introText: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    productCard: {
      marginTop: moderateHeightScale(16),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(12),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderNormal,
    },
    productRest: {
      flex: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    productInfo: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: moderateWidthScale(110),
      gap: moderateHeightScale(6),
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
    byAvatar: {
      width: moderateWidthScale(24),
      height: moderateWidthScale(24),
      borderRadius: moderateWidthScale(12),
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    byText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    commissionBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      maxWidth: moderateWidthScale(160),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    commissionTextCol: {
      flexShrink: 1,
    },
    commissionRate: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    commissionWord: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    commissionPerSale: {
      marginTop: moderateHeightScale(1),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.goldTextDark,
    },
    tileCol: {
      width: TILE_WIDTH_PERCENT,
    },
    tile: {
      width: "100%",
      aspectRatio: 9 / 16,
      borderRadius: moderateWidthScale(16),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    tileEmpty: {
      gap: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(8),
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    tileButton: {
      alignSelf: "stretch",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      minHeight: heightScale(44),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(6),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.white,
    },
    tileButtonText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    tileChip: {
      position: "absolute",
      bottom: moderateHeightScale(10),
      start: moderateWidthScale(8),
      end: moderateWidthScale(8),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(10),
      backgroundColor: "rgba(0,0,0,0.55)",
    },
    tileChipText: {
      flexShrink: 1,
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    playCircle: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(26),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(0,0,0,0.45)",
      borderWidth: 2,
      borderColor: theme.white,
    },
    durationChip: {
      position: "absolute",
      bottom: moderateHeightScale(10),
      end: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(3),
      borderRadius: moderateWidthScale(8),
      backgroundColor: "rgba(0,0,0,0.55)",
    },
    durationText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.white,
      fontVariant: ["tabular-nums"],
    },
    changeButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      minHeight: heightScale(44),
    },
    changeText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.buttonBack,
    },
    choiceCol: {
      flex: 1,
    },
    sectionTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    sectionTitleSpaced: {
      marginTop: moderateHeightScale(22),
      marginBottom: moderateHeightScale(10),
    },
    choiceList: {
      marginTop: moderateHeightScale(10),
      gap: moderateHeightScale(8),
    },
    choiceCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      minHeight: heightScale(64),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    choiceCardOn: {
      borderColor: theme.buttonBack,
      backgroundColor: theme.mintTint,
    },
    choiceTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    choiceText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size11,
      lineHeight: fontSize.size11 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    linkCard: {
      marginTop: moderateHeightScale(22),
      padding: moderateWidthScale(12),
      gap: moderateHeightScale(10),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    linkHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    linkTitle: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreenDeep,
    },
    linkTitleSub: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreenDeep,
    },
    infoButton: {
      width: heightScale(32),
      height: heightScale(32),
      alignItems: "center",
      justifyContent: "center",
    },
    linkRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    linkUrlBox: {
      flex: 1,
      minHeight: heightScale(44),
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderNormal,
    },
    linkUrl: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreenDeep,
      textAlign: "left",
      writingDirection: "ltr",
    },
    copyButton: {
      width: heightScale(48),
      height: heightScale(44),
      borderRadius: moderateWidthScale(12),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.darkGreen,
    },
    linkAutoText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
  });
