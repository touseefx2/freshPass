import React, { useMemo } from "react";
import {
  ActivityIndicator,
  I18nManager,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Trans, useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { formatPoints } from "@/src/utils/rankFormat";
import type { PickedVideo } from "@/src/hooks/usePickVideo";
import type { PickedPro } from "@/src/components/ambassador/ProPickerSheet";
import type { SendSharedReelPhase } from "@/src/services/sharedReelService";
import {
  formatClipDuration,
  formatClipSizeMb,
} from "@/src/components/ambassador/useShareReelForm";

/**
 * Pieces of the client's "Share a Reel With My Pro" / "Reels" samples
 * (QA report Fix 04), shared by My Reels and the Share a Reel screen.
 */

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

const BANNER_PHOTO = require("@/assets/images/tryOnAfter.png");
const LOCKED_PHOTO = require("@/assets/images/tryOnBefore.png");

const chevron = () => (I18nManager.isRTL ? "chevron-left" : "chevron-right");

function useParts() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

/** Clapperboard + title + one line, at the top of the screen body. */
export function ReelsPageTitle({ title, sub }: { title: string; sub: string }) {
  const { theme, styles } = useParts();
  return (
    <View style={styles.pageHead}>
      <MaterialCommunityIcons
        name="movie-open-play-outline"
        size={iconScale(36)}
        color={theme.goldBorder}
      />
      <View style={styles.flex}>
        <Text style={styles.pageTitle} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.pageSub}>{sub}</Text>
      </View>
    </View>
  );
}

/** Dark green banner with a photo: "Share a Reel With My Pro" or "Show Your Look". */
export function ReelPhotoBanner({
  variant,
  earnPoints,
  style,
}: {
  variant: "share" | "look";
  earnPoints: number | null;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const pts = earnPoints != null ? formatPoints(earnPoints) : null;
  const lookLines = [
    t("srLookLineShare"),
    t("srLookLineFeatured"),
    pts ? t("srLookLineEarn", { points: pts }) : t("srLookLineTagged"),
  ];
  return (
    <View
      style={[styles.banner, style]}
      accessible
      accessibilityLabel={
        variant === "share"
          ? [t("srShareTitle"), pts ? t("srEarnPointsShort", { points: pts }) : null]
              .filter(Boolean)
              .join(", ")
          : [t("srBannerLookTitle"), ...lookLines].join(", ")
      }
    >
      <Image
        source={BANNER_PHOTO}
        style={styles.bannerPhoto}
        contentFit="cover"
        contentPosition="top"
        accessibilityIgnoresInvertColors
      />
      <LinearGradient
        colors={[theme.darkGreen, theme.darkGreen, "rgba(40, 54, 24, 0)"]}
        locations={[0, 0.45, 0.8]}
        start={{ x: I18nManager.isRTL ? 1 : 0, y: 0 }}
        end={{ x: I18nManager.isRTL ? 0 : 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.bannerBody}>
        {variant === "share" ? (
          <>
            <Text style={styles.bannerTitle}>{t("srBannerShareTitle")}</Text>
            <View style={styles.bannerUnderline} />
            {pts ? (
              <View style={styles.bannerEarnRow}>
                <MaterialCommunityIcons
                  name="gift-outline"
                  size={iconScale(20)}
                  color={theme.goldenBuy}
                />
                <Text style={styles.bannerEarnText}>
                  <Trans
                    i18nKey="srEarnPointsStyled"
                    values={{ points: pts }}
                    components={{ pts: <Text style={styles.bannerEarnPoints} /> }}
                  />
                </Text>
              </View>
            ) : null}
          </>
        ) : (
          <>
            <Text style={styles.bannerLookTitle}>{t("srBannerLookTitle")}</Text>
            {lookLines.map((line) => (
              <View key={line} style={styles.bannerCheckRow}>
                <MaterialCommunityIcons
                  name="check-circle"
                  size={iconScale(16)}
                  color={theme.green}
                />
                <Text style={styles.bannerCheckText} numberOfLines={2}>
                  {line}
                </Text>
              </View>
            ))}
          </>
        )}
      </View>
      <View style={styles.bannerReelBadge} pointerEvents="none">
        <MaterialCommunityIcons
          name="play-box-outline"
          size={iconScale(26)}
          color={theme.white}
        />
      </View>
    </View>
  );
}

/** Small "Upload Reel / Video up to N seconds" tile (My Reels). */
export function UploadReelTile({
  maxSeconds,
  onPress,
  disabled,
}: {
  maxSeconds: number;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled}
      style={styles.uploadTile}
      accessibilityRole="button"
      accessibilityLabel={`${t("srUploadReel")}, ${t("srVideoUpTo", { seconds: maxSeconds })}`}
    >
      <MaterialCommunityIcons
        name="cloud-upload-outline"
        size={iconScale(30)}
        color={theme.darkGreen}
      />
      <Text style={styles.uploadTileTitle}>{t("srUploadReel")}</Text>
      <Text style={styles.uploadTileSub}>
        {t("srVideoUpTo", { seconds: maxSeconds })}
      </Text>
    </TouchableOpacity>
  );
}

/** Dashed "Upload Your Video" box with Choose Video (Share a Reel screen). */
export function UploadVideoBox({
  maxSeconds,
  onChoose,
  onRecord,
  disabled,
}: {
  maxSeconds: number;
  onChoose: () => void;
  onRecord: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  return (
    <View style={styles.dropBox}>
      <MaterialCommunityIcons
        name="cloud-upload-outline"
        size={iconScale(40)}
        color={theme.darkGreen}
      />
      <Text style={styles.dropTitle}>{t("srUploadYourVideo")}</Text>
      <Text style={styles.dropText}>
        {t("srUploadYourVideoText", { seconds: maxSeconds })}
      </Text>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onChoose}
        disabled={disabled}
        style={styles.chooseButton}
        accessibilityRole="button"
      >
        <MaterialCommunityIcons
          name="image-outline"
          size={iconScale(18)}
          color={theme.white}
        />
        <Text style={styles.chooseButtonText}>{t("srChooseVideo")}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={onRecord}
        disabled={disabled}
        style={styles.recordLink}
        accessibilityRole="button"
        hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}
      >
        <MaterialCommunityIcons
          name="video-outline"
          size={iconScale(16)}
          color={theme.darkGreen}
        />
        <Text style={styles.recordLinkText}>{t("srRecordInstead")}</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Picked file: thumbnail, name, "48 seconds · 146 MB", change / remove. */
export function VideoFileRow({
  video,
  thumbUri,
  onPreview,
  onRemove,
  onChange,
  disabled,
}: {
  video: PickedVideo;
  thumbUri: string | null;
  onPreview: () => void;
  onRemove: () => void;
  onChange?: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const duration = formatClipDuration(video.durationSeconds);
  const sizeMb = formatClipSizeMb(video.fileSize);
  const meta = [
    video.durationSeconds != null
      ? t("srSecondsCount", { count: Math.round(video.durationSeconds) })
      : null,
    sizeMb ? t("srSizeMb", { size: sizeMb }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View style={styles.fileRow}>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onPreview}
        style={styles.fileThumb}
        accessibilityRole="button"
        accessibilityLabel={t("srWatchVideo")}
      >
        {thumbUri ? (
          <Image
            source={{ uri: thumbUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : null}
        <View style={styles.filePlay}>
          <MaterialCommunityIcons name="play" size={iconScale(18)} color={theme.white} />
        </View>
        {duration ? (
          <View style={styles.fileDuration} pointerEvents="none">
            <Text style={styles.fileDurationText}>{duration}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
      <View style={styles.flex}>
        <Text style={styles.fileName} numberOfLines={1} ellipsizeMode="middle">
          {video.fileName}
        </Text>
        {meta ? <Text style={styles.fileMeta}>{meta}</Text> : null}
      </View>
      {onChange ? (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={onChange}
          disabled={disabled}
          style={styles.fileIconButton}
          accessibilityRole="button"
          accessibilityLabel={t("srChangeVideo")}
        >
          <MaterialCommunityIcons
            name="pencil-outline"
            size={iconScale(18)}
            color={theme.darkGreen}
          />
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={onRemove}
        disabled={disabled}
        style={styles.fileIconButton}
        accessibilityRole="button"
        accessibilityLabel={t("srRemoveVideo")}
      >
        <MaterialCommunityIcons
          name="close-circle"
          size={iconScale(24)}
          color={theme.successGreen}
        />
      </TouchableOpacity>
    </View>
  );
}

function ProAvatar({
  pro,
  size,
  styles,
  theme,
}: {
  pro: PickedPro;
  size: number;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  return (
    <View
      style={[
        styles.proAvatar,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      {pro.image_url ? (
        <Image
          source={{ uri: pro.image_url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={120}
        />
      ) : (
        <MaterialCommunityIcons
          name="storefront-outline"
          size={iconScale(20)}
          color={theme.darkGreen}
        />
      )}
    </View>
  );
}

/**
 * "Select My Professional" row. compact: one line (My Reels); full: card with
 * a header and the chosen pro under it (Share a Reel screen).
 */
export function ProSelectRow({
  pro,
  onPress,
  disabled,
  variant,
  style,
}: {
  pro: PickedPro | null;
  onPress: () => void;
  disabled?: boolean;
  variant: "compact" | "full";
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const a11y = pro
    ? `${pro.title || t("srYourPro")}, ${t("change")}`
    : `${t("srSelectMyPro")}, ${t("srChooseYourProShort")}`;

  if (variant === "full") {
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onPress}
        disabled={disabled}
        style={[styles.proCard, style]}
        accessibilityRole="button"
        accessibilityLabel={a11y}
      >
        <View style={styles.proCardHead}>
          <MaterialCommunityIcons
            name="account-star-outline"
            size={iconScale(24)}
            color={theme.darkGreen}
          />
          <Text style={styles.proCardTitle}>{t("srSelectYourPro")}</Text>
          <MaterialCommunityIcons
            name={chevron()}
            size={iconScale(22)}
            color={theme.darkGreen}
          />
        </View>
        {pro ? (
          <View style={styles.proCardPicked}>
            <ProAvatar pro={pro} size={moderateWidthScale(46)} styles={styles} theme={theme} />
            <View style={styles.flex}>
              <Text style={styles.proName} numberOfLines={1}>
                {pro.title || t("srYourPro")}
              </Text>
              {pro.subtitle ? (
                <Text style={styles.proSub} numberOfLines={1}>
                  {pro.subtitle}
                </Text>
              ) : null}
            </View>
            <MaterialCommunityIcons
              name="check-circle"
              size={iconScale(24)}
              color={theme.successGreen}
            />
          </View>
        ) : (
          <Text style={styles.proHint}>{t("srChooseYourProHint")}</Text>
        )}
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled}
      style={[styles.proRow, style]}
      accessibilityRole="button"
      accessibilityLabel={a11y}
    >
      {pro ? (
        <ProAvatar pro={pro} size={moderateWidthScale(40)} styles={styles} theme={theme} />
      ) : (
        <MaterialCommunityIcons
          name="account-star-outline"
          size={iconScale(24)}
          color={theme.darkGreen}
        />
      )}
      <View style={styles.flex}>
        <Text
          style={styles.proName}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {pro ? pro.title || t("srYourPro") : t("srSelectMyPro")}
        </Text>
        <Text style={styles.proSub} numberOfLines={2}>
          {pro ? pro.subtitle || t("change") : t("srChooseYourProShort")}
        </Text>
      </View>
      <MaterialCommunityIcons
        name={chevron()}
        size={iconScale(20)}
        color={theme.darkGreen}
      />
    </TouchableOpacity>
  );
}

/** "I give permission for my professional to publish my reel…" */
export function ConsentRow({
  checked,
  onToggle,
  proName,
  disabled,
  style,
}: {
  checked: boolean;
  onToggle: () => void;
  proName: string | null;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onToggle}
      disabled={disabled}
      style={[styles.consent, style]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !!disabled }}
    >
      <View style={[styles.checkbox, checked && styles.checkboxOn]}>
        {checked ? (
          <MaterialCommunityIcons name="check" size={iconScale(16)} color={theme.white} />
        ) : null}
      </View>
      <Text style={styles.consentText}>
        {proName
          ? t("srPermissionText", { name: proName })
          : t("srPermissionTextNoName")}
      </Text>
    </TouchableOpacity>
  );
}

/** Mint card: "Earn 25 Points — when your professional publishes…". */
export function EarnPointsCard({ points }: { points: number }) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const pts = formatPoints(points);
  return (
    <View
      style={styles.earnCard}
      accessible
      accessibilityLabel={`${t("srEarnPointsShort", { points: pts })}, ${t("srEarnWhen")}`}
    >
      <MaterialCommunityIcons name="gift-outline" size={iconScale(30)} color={theme.darkGreen} />
      <View style={styles.earnDivider} />
      <View style={styles.flex}>
        <Text style={styles.earnTitle}>
          <Trans
            i18nKey="srEarnPointsStyled"
            values={{ points: pts }}
            components={{ pts: <Text style={styles.earnTitlePoints} /> }}
          />
        </Text>
        <Text style={styles.earnText}>{t("srEarnWhen")}</Text>
      </View>
    </View>
  );
}

/** "Reel Guidelines" with the client's three lines. */
export function ReelGuidelinesCard({ maxSeconds }: { maxSeconds: number }) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  const lines = [
    t("srGuideShare"),
    t("srGuideAuthentic"),
    t("srGuideMaxLength", { seconds: maxSeconds }),
  ];
  return (
    <View style={styles.guideCard}>
      <View style={styles.guideHead}>
        <MaterialCommunityIcons
          name="information-outline"
          size={iconScale(18)}
          color={theme.darkGreen}
        />
        <Text style={styles.guideTitle} accessibilityRole="header">
          {t("srReelGuidelines")}
        </Text>
      </View>
      {lines.map((line) => (
        <View key={line} style={styles.guideRow}>
          <MaterialCommunityIcons name="check" size={iconScale(16)} color={theme.successGreen} />
          <Text style={styles.guideText}>{line}</Text>
        </View>
      ))}
    </View>
  );
}

/** Upload progress with Cancel. */
export function UploadProgressCard({
  percent,
  phase,
  onCancel,
}: {
  percent: number;
  phase: SendSharedReelPhase;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  return (
    <View style={styles.progressCard}>
      <View style={styles.progressHead}>
        <Text style={styles.progressLabel}>
          {phase === "preparing" ? t("srPreparingVideo") : t("srUploadingVideo")}
        </Text>
        <Text style={styles.progressPercent}>{`${percent}%`}</Text>
      </View>
      <View
        style={styles.progressTrack}
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
      >
        <View style={[styles.progressFill, { width: `${percent}%` }]} />
      </View>
      <Text style={styles.progressHint}>{t("srStayOnScreen")}</Text>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onCancel}
        style={styles.cancelButton}
        accessibilityRole="button"
      >
        <MaterialCommunityIcons name="close" size={iconScale(16)} color={theme.red} />
        <Text style={styles.cancelText}>{t("srCancelUpload")}</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Big dark green gradient button ("Send to My Pro"). */
export function GreenActionButton({
  label,
  icon,
  disabled,
  loading,
  onPress,
  trailingIcon,
  style,
  accessibilityLabel,
}: {
  label: string;
  icon?: Icon;
  disabled?: boolean;
  /** Spinner in place of the icon; taps are ignored */
  loading?: boolean;
  onPress: () => void;
  trailingIcon?: Icon;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const { theme, styles } = useParts();
  const lead = loading ? (
    <ActivityIndicator size="small" color={theme.white} />
  ) : icon ? (
    <MaterialCommunityIcons name={icon} size={iconScale(20)} color={theme.white} />
  ) : null;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled || loading}
      style={style}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      accessibilityLabel={accessibilityLabel}
    >
      {disabled ? (
        <View style={[styles.greenButton, styles.greenButtonDisabled]}>
          {lead}
          <Text style={styles.greenButtonText}>{label}</Text>
        </View>
      ) : (
        <LinearGradient
          colors={[theme.marketGreen, theme.darkGreen]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.greenButton}
        >
          {lead}
          <Text style={styles.greenButtonText}>{label}</Text>
          {trailingIcon && !loading ? (
            <MaterialCommunityIcons name={trailingIcon} size={iconScale(18)} color={theme.white} />
          ) : null}
        </LinearGradient>
      )}
    </TouchableOpacity>
  );
}

/**
 * Dark "Upload Reel to FreshPass" card. Locked: gold "Unlock at Ambassador"
 * pill (self-publish waits for approval). Unlocked: "Post a Reel".
 */
export function UploadToFreshPassCard({
  locked,
  pillText,
  text,
  onPress,
  style,
}: {
  locked: boolean;
  pillText: string;
  text: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useParts();
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={[styles.lockedCard, style]}
      accessibilityRole="button"
      accessibilityLabel={[
        t("srUploadToFreshPass"),
        text,
        locked ? t("profileTileLocked") : null,
        pillText,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <View style={styles.lockedPhotoWrap} pointerEvents="none">
        <Image
          source={LOCKED_PHOTO}
          style={styles.lockedPhoto}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
        <View style={styles.lockedPlay}>
          <MaterialCommunityIcons name="play" size={iconScale(18)} color={theme.white} />
        </View>
      </View>
      <View style={styles.lockedBody}>
        <View style={styles.lockedTitleRow}>
          <MaterialCommunityIcons
            name={locked ? "lock" : "movie-open-plus-outline"}
            size={iconScale(26)}
            color={theme.goldenBuy}
          />
          <Text style={styles.lockedTitle}>{t("srUploadToFreshPass")}</Text>
        </View>
        <Text style={styles.lockedText}>{text}</Text>
        <View style={styles.lockedPill}>
          <MaterialCommunityIcons
            name={locked ? "crown" : "plus"}
            size={iconScale(16)}
            color={theme.goldTextDark}
          />
          <Text
            style={styles.lockedPillText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {pillText}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pageHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    pageTitle: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    pageSub: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    // ── Photo banner
    banner: {
      minHeight: moderateHeightScale(132),
      borderRadius: moderateWidthScale(18),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      justifyContent: "center",
    },
    bannerPhoto: {
      position: "absolute",
      top: 0,
      bottom: 0,
      end: 0,
      width: "58%",
    },
    bannerBody: {
      width: "62%",
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
      gap: moderateHeightScale(5),
    },
    bannerTitle: {
      fontSize: fontSize.size22,
      lineHeight: fontSize.size22 * 1.15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    bannerUnderline: {
      width: moderateWidthScale(70),
      height: 3,
      borderRadius: 2,
      backgroundColor: theme.goldenBuy,
      marginTop: moderateHeightScale(2),
    },
    bannerEarnRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      marginTop: moderateHeightScale(4),
    },
    bannerEarnText: {
      flexShrink: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    bannerEarnPoints: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
    },
    bannerLookTitle: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      fontStyle: "italic",
      color: theme.white,
      marginBottom: moderateHeightScale(2),
    },
    bannerCheckRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    bannerCheckText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    bannerReelBadge: {
      position: "absolute",
      end: moderateWidthScale(12),
      bottom: moderateHeightScale(10),
    },
    // ── Upload tile / box
    uploadTile: {
      flex: 1,
      minHeight: moderateHeightScale(84),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.mintTintStrong,
      backgroundColor: theme.mintTint,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(8),
      gap: moderateHeightScale(2),
    },
    uploadTileTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    uploadTileSub: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      textAlign: "center",
    },
    dropBox: {
      borderRadius: moderateWidthScale(16),
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: theme.buttonBack,
      backgroundColor: theme.mintTint,
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(14),
      paddingBottom: moderateHeightScale(8),
      gap: moderateHeightScale(4),
    },
    dropTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    dropText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      textAlign: "center",
    },
    chooseButton: {
      marginTop: moderateHeightScale(8),
      minHeight: 44,
      minWidth: moderateWidthScale(170),
      borderRadius: 999,
      backgroundColor: theme.buttonBack,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(20),
    },
    chooseButtonText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    recordLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
      minHeight: 40,
    },
    recordLinkText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textDecorationLine: "underline",
    },
    // ── File row
    fileRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      padding: moderateWidthScale(8),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.white,
    },
    fileThumb: {
      width: moderateWidthScale(72),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    filePlay: {
      width: moderateWidthScale(28),
      height: moderateWidthScale(28),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1.5,
      borderColor: theme.white,
      backgroundColor: "rgba(0,0,0,0.35)",
      alignItems: "center",
      justifyContent: "center",
    },
    fileDuration: {
      position: "absolute",
      end: moderateWidthScale(4),
      bottom: moderateHeightScale(3),
      paddingHorizontal: moderateWidthScale(4),
      borderRadius: 4,
      backgroundColor: "rgba(0,0,0,0.6)",
    },
    fileDurationText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.white,
      fontVariant: ["tabular-nums"],
    },
    fileName: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    fileMeta: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    fileIconButton: {
      width: 40,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
    },
    // ── Pro
    proAvatar: {
      overflow: "hidden",
      backgroundColor: theme.mintTint,
      borderWidth: 2,
      borderColor: theme.successGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    proRow: {
      flex: 1,
      minHeight: moderateHeightScale(56),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.white,
    },
    proCard: {
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.white,
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
      gap: moderateHeightScale(8),
    },
    proCardHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      minHeight: 32,
    },
    proCardTitle: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    proCardPicked: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      paddingTop: moderateHeightScale(8),
      borderTopWidth: 1,
      borderTopColor: theme.lightGreen1,
    },
    proName: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    proSub: {
      marginTop: moderateHeightScale(1),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    proHint: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    // ── Consent
    consent: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.white,
    },
    checkbox: {
      width: moderateWidthScale(24),
      height: moderateWidthScale(24),
      borderRadius: moderateWidthScale(6),
      borderWidth: 1.5,
      borderColor: theme.lightGreen4,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.white,
    },
    checkboxOn: {
      backgroundColor: theme.successGreen,
      borderColor: theme.successGreen,
    },
    consentText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    // ── Earn card
    earnCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.mintTintStrong,
    },
    earnDivider: {
      width: 1,
      alignSelf: "stretch",
      backgroundColor: theme.lightGreen015,
    },
    earnTitle: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    earnTitlePoints: {
      color: theme.successGreen,
    },
    earnText: {
      marginTop: moderateHeightScale(1),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    // ── Guidelines
    guideCard: {
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.tileGoldCream,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      gap: moderateHeightScale(6),
    },
    guideHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    guideTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    guideRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(8),
    },
    guideText: {
      flex: 1,
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    // ── Progress
    progressCard: {
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.white,
      padding: moderateWidthScale(14),
      gap: moderateHeightScale(8),
    },
    progressHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    progressLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    progressPercent: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.successGreen,
      fontVariant: ["tabular-nums"],
    },
    progressTrack: {
      height: moderateHeightScale(8),
      borderRadius: moderateHeightScale(4),
      backgroundColor: theme.lightGreen1,
      overflow: "hidden",
    },
    progressFill: {
      height: "100%",
      backgroundColor: theme.successGreen,
    },
    progressHint: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    cancelButton: {
      alignSelf: "center",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      minHeight: 44,
      paddingHorizontal: moderateWidthScale(16),
    },
    cancelText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.red,
    },
    // ── Green button
    greenButton: {
      minHeight: heightScale(52),
      borderRadius: moderateWidthScale(14),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(16),
    },
    greenButtonDisabled: {
      backgroundColor: theme.lightGreen2,
    },
    greenButtonText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    // ── Upload Reel to FreshPass
    lockedCard: {
      flexDirection: "row",
      alignItems: "center",
      borderRadius: moderateWidthScale(18),
      backgroundColor: theme.darkGreen,
      overflow: "hidden",
      minHeight: moderateHeightScale(150),
    },
    lockedPhotoWrap: {
      position: "absolute",
      end: moderateWidthScale(12),
      top: moderateHeightScale(14),
      bottom: moderateHeightScale(14),
      width: "30%",
      borderRadius: moderateWidthScale(12),
      overflow: "hidden",
      borderWidth: 2,
      borderColor: theme.white85,
      transform: [{ rotate: "6deg" }],
      alignItems: "center",
      justifyContent: "center",
    },
    lockedPhoto: {
      ...StyleSheet.absoluteFillObject,
    },
    lockedPlay: {
      width: moderateWidthScale(32),
      height: moderateWidthScale(32),
      borderRadius: moderateWidthScale(16),
      backgroundColor: "rgba(0,0,0,0.4)",
      alignItems: "center",
      justifyContent: "center",
    },
    lockedBody: {
      width: "66%",
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
      gap: moderateHeightScale(8),
    },
    lockedTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    lockedTitle: {
      flex: 1,
      fontSize: fontSize.size18,
      lineHeight: fontSize.size18 * 1.2,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    lockedText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.white85,
    },
    lockedPill: {
      alignSelf: "flex-start",
      maxWidth: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(5),
      borderRadius: 999,
      backgroundColor: theme.goldenBuy,
    },
    lockedPillText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
    },
  });
