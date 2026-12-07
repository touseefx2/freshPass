import React from "react";
import {
  I18nManager,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";

/**
 * "Your next opportunity starts here" home banner (client sample 12-07):
 * dark green card with soft olive waves, cream title, gold "Find Jobs" pill
 * and a gold briefcase + scissors drawing. The job marketplace isn't built
 * yet, so a tap only shows a "coming soon" top banner.
 */

// Fixed brand card colors from the client sample (same in every theme)
const C = {
  bg: "#283618",
  wave: "#3A4A1A",
  waveSoft: "#33431A",
  cream: "#FBF3DA",
  gold: "#F2CB5A",
  goldDeep: "#D9A93A",
  ink: "#283618",
} as const;

// Big system text sizes grow the card, but never past this
const MAX_FONT_SCALE = 1.2;

/** Soft lighter-green curves behind the content (sample background) */
function Waves() {
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      viewBox="0 0 360 120"
      preserveAspectRatio="none"
      pointerEvents="none"
    >
      <Path
        d="M210 0 C 250 30, 260 60, 360 52 L360 0 Z"
        fill={C.waveSoft}
      />
      <Path
        d="M90 120 C 150 88, 230 82, 300 100 C 330 108, 350 112, 360 108 L360 120 Z"
        fill={C.wave}
        opacity={0.8}
      />
    </Svg>
  );
}

/** Gold briefcase with scissors, sparkles and swooshes */
function BriefcaseArt({ size }: { size: number }) {
  const gold = "url(#fjGold)";
  return (
    <Svg width={size} height={size * 0.95} viewBox="0 0 120 114">
      <Defs>
        <SvgGradient id="fjGold" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={C.gold} />
          <Stop offset="1" stopColor={C.goldDeep} />
        </SvgGradient>
      </Defs>

      {/* Top swoosh */}
      <Path
        d="M10 44 C 20 26, 44 16, 72 18"
        stroke={gold}
        strokeWidth={2.2}
        strokeLinecap="round"
        fill="none"
      />
      {/* Bottom swoosh */}
      <Path
        d="M14 84 C 2 100, 20 110, 52 106 C 76 103, 98 96, 116 86"
        stroke={gold}
        strokeWidth={2.6}
        strokeLinecap="round"
        fill="none"
      />

      {/* Briefcase handle */}
      <Path
        d="M42 40 V33 a5 5 0 0 1 5 -5 h18 a5 5 0 0 1 5 5 V40"
        stroke={gold}
        strokeWidth={3}
        fill="none"
      />
      {/* Body */}
      <Rect
        x={22}
        y={40}
        width={68}
        height={50}
        rx={8}
        stroke={gold}
        strokeWidth={3}
        fill="none"
      />
      {/* Flap */}
      <Path
        d="M22 56 L51 64 M61 64 L90 56"
        stroke={gold}
        strokeWidth={3}
        strokeLinecap="round"
      />
      {/* Clasp */}
      <Rect
        x={51}
        y={59}
        width={10}
        height={10}
        rx={2}
        stroke={gold}
        strokeWidth={3}
        fill="none"
      />

      {/* Scissors tucked behind the case */}
      <Line x1={80} y1={40} x2={98} y2={18} stroke={gold} strokeWidth={2.4} strokeLinecap="round" />
      <Line x1={84} y1={40} x2={104} y2={26} stroke={gold} strokeWidth={2.4} strokeLinecap="round" />
      <Circle cx={100} cy={13} r={5} stroke={gold} strokeWidth={2.4} fill="none" />
      <Circle cx={109} cy={24} r={5} stroke={gold} strokeWidth={2.4} fill="none" />

      {/* Sparkles */}
      <Path
        d="M84 6 Q85 11 90 12 Q85 13 84 18 Q83 13 78 12 Q83 11 84 6 Z"
        fill={gold}
      />
      <Path
        d="M108 70 Q109 76 115 77 Q109 78 108 84 Q107 78 101 77 Q107 76 108 70 Z"
        fill={gold}
      />
    </Svg>
  );
}

type Props = {
  style?: StyleProp<ViewStyle>;
};

export default function FindJobsBanner({ style }: Props) {
  const { t } = useTranslation();
  const { showBanner } = useNotificationContext();
  const rtl = I18nManager.isRTL;

  const title = t("findJobsBannerTitle");
  const subtitle = t("findJobsBannerSubtitle");

  const onPress = () => {
    showBanner(
      t("findJobsComingSoonTitle"),
      t("findJobsComingSoonMessage"),
      "info",
      3000,
    );
  };

  return (
    <TouchableOpacity
      style={[styles.card, style]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
    >
      <View
        style={[StyleSheet.absoluteFill, rtl && styles.mirror]}
        pointerEvents="none"
      >
        <Waves />
      </View>

      <View style={styles.row}>
        <View style={styles.textCol}>
          <Text
            style={styles.title}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {title}
          </Text>
          <Text
            style={styles.subtitle}
            numberOfLines={2}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {subtitle}
          </Text>

          <LinearGradient
            colors={[C.gold, C.goldDeep]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.button}
          >
            <Text
              style={styles.buttonText}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            >
              {t("findJobsBannerButton")}
            </Text>
            <MaterialCommunityIcons
              name={rtl ? "arrow-left" : "arrow-right"}
              size={moderateWidthScale(16)}
              color={C.ink}
            />
          </LinearGradient>
        </View>

        <View style={styles.art} pointerEvents="none">
          <BriefcaseArt size={moderateWidthScale(92)} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.bg,
    borderRadius: moderateWidthScale(16),
    marginHorizontal: moderateWidthScale(16),
    overflow: "hidden",
  },
  mirror: {
    transform: [{ scaleX: -1 }],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: moderateHeightScale(16),
    paddingHorizontal: moderateWidthScale(16),
    gap: moderateWidthScale(8),
  },
  textCol: {
    flex: 1,
    alignItems: "flex-start",
  },
  title: {
    fontSize: fontSize.size21,
    fontFamily: fonts.fontExtraBold,
    color: C.cream,
    lineHeight: fontSize.size21 * 1.15,
    textAlign: "left",
  },
  subtitle: {
    marginTop: moderateHeightScale(6),
    fontSize: fontSize.size12,
    fontFamily: fonts.fontMedium,
    color: C.cream,
    lineHeight: fontSize.size12 * 1.35,
    textAlign: "left",
  },
  button: {
    marginTop: moderateHeightScale(12),
    flexDirection: "row",
    alignItems: "center",
    gap: moderateWidthScale(6),
    paddingHorizontal: moderateWidthScale(18),
    paddingVertical: moderateHeightScale(8),
    borderRadius: moderateWidthScale(999),
  },
  buttonText: {
    fontSize: fontSize.size14,
    fontFamily: fonts.fontBold,
    color: C.ink,
  },
  art: {
    alignItems: "center",
    justifyContent: "center",
  },
});
