import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import { iconScale, moderateWidthScale } from "@/src/theme/dimensions";
import { rankName } from "@/src/utils/rankFormat";
import type { ApplyRank } from "@/src/types/rank";

const COIN = moderateWidthScale(112);
const INNER = moderateWidthScale(92);

/** Leaves of one laurel branch, bottom to top: [offsetX, offsetY, rotate]. */
const LEAVES: [number, number, number][] = [
  [10, 70, -10],
  [2, 46, -28],
  [0, 22, -45],
  [8, 0, -62],
];

/** Little gold sparkles around the medal: [left %, top, size, rotate]. */
const SPARKLES: [string, number, number, number][] = [
  ["12%", 18, 9, 20],
  ["84%", 12, 11, 45],
  ["6%", 92, 7, 10],
  ["90%", 86, 8, 30],
  ["26%", 0, 6, 45],
  ["72%", 2, 6, 15],
];

/**
 * Big gold medal from the client's invitation / approval samples (QA Fix 06
 * p18, p20, p22): laurels, a coin with a crown (Ambassador) or star
 * (Affiliate), a green ribbon with the rank, and a green check once approved.
 */
export default function RankMedalLarge({
  rank,
  approved = false,
  icon,
  glow = true,
}: {
  rank: ApplyRank;
  approved?: boolean;
  /** Coin icon; default crown (Ambassador) / star (Affiliate) */
  icon?: "crown" | "star";
  /** Cream glow behind (off on dark cards) */
  glow?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const name = rankName(rank);

  const branch = (side: "left" | "right") => {
    // Mirror the right branch (wrap is always LTR, so RTL never flips it)
    const flip = side === "right";
    return (
      <View
        style={[styles.branch, flip ? styles.branchRight : styles.branchLeft]}
        pointerEvents="none"
      >
        {LEAVES.map(([x, y, rot], i) => (
          <MaterialCommunityIcons
            key={i}
            name="leaf"
            size={iconScale(24)}
            color={theme.goldenBuy}
            style={{
              position: "absolute",
              top: moderateWidthScale(y),
              [flip ? "right" : "left"]: moderateWidthScale(x),
              transform: [
                { scaleX: flip ? 1 : -1 },
                { rotate: `${flip ? -rot : rot}deg` },
              ],
            }}
          />
        ))}
      </View>
    );
  };

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={t("rankBadgeA11y", { rank: name })}
    >
      {glow ? <View style={styles.glow} pointerEvents="none" /> : null}
      {SPARKLES.map(([left, top, size, rot], i) => (
        <View
          key={i}
          pointerEvents="none"
          style={[
            styles.sparkle,
            {
              left: left as `${number}%`,
              top: moderateWidthScale(top),
              width: moderateWidthScale(size),
              height: moderateWidthScale(size),
              transform: [{ rotate: `${rot}deg` }],
            },
          ]}
        />
      ))}
      {branch("left")}
      {branch("right")}

      <View style={styles.coin}>
        <LinearGradient
          colors={[theme.goldenBuy, theme.goldBorder]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={styles.coinInner}
        >
          <MaterialCommunityIcons
            name={icon ?? (rank === "affiliate" ? "star" : "crown")}
            size={iconScale(58)}
            color={theme.white}
            style={styles.coinIcon}
          />
        </LinearGradient>
        {approved ? (
          <View style={styles.check}>
            <MaterialCommunityIcons name="check" size={iconScale(22)} color={theme.white} />
          </View>
        ) : null}
      </View>

      <View style={styles.ribbonRow}>
        <View style={[styles.tail, styles.tailStart]} />
        <View style={[styles.tail, styles.tailEnd]} />
        <LinearGradient
          colors={[theme.marketGreen, theme.darkGreen]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.ribbon}
        >
          <Text
            style={styles.ribbonText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {name}
          </Text>
        </LinearGradient>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrap: {
      // Symmetric drawing: never mirrored in RTL (transforms are not flipped)
      direction: "ltr",
      width: moderateWidthScale(240),
      height: moderateWidthScale(170),
      alignItems: "center",
      alignSelf: "center",
    },
    glow: {
      position: "absolute",
      top: -moderateWidthScale(14),
      width: moderateWidthScale(190),
      height: moderateWidthScale(170),
      borderRadius: moderateWidthScale(95),
      backgroundColor: theme.tileGoldCream,
      opacity: 0.9,
    },
    sparkle: {
      position: "absolute",
      borderRadius: 2,
      backgroundColor: theme.goldenBuy,
    },
    branch: {
      position: "absolute",
      top: moderateWidthScale(6),
      width: moderateWidthScale(44),
      height: moderateWidthScale(110),
    },
    branchLeft: {
      left: moderateWidthScale(30),
    },
    branchRight: {
      right: moderateWidthScale(30),
    },
    coin: {
      marginTop: moderateWidthScale(4),
      width: COIN,
      height: COIN,
      borderRadius: COIN / 2,
      backgroundColor: theme.goldTextDark,
      borderWidth: 3,
      borderColor: theme.goldenBuy,
      alignItems: "center",
      justifyContent: "center",
    },
    coinInner: {
      width: INNER,
      height: INNER,
      borderRadius: INNER / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    coinIcon: {
      textShadowColor: "rgba(0,0,0,0.18)",
      textShadowOffset: { width: 0, height: 2 },
      textShadowRadius: 3,
    },
    check: {
      position: "absolute",
      top: -moderateWidthScale(2),
      right: -moderateWidthScale(4),
      width: moderateWidthScale(34),
      height: moderateWidthScale(34),
      borderRadius: moderateWidthScale(17),
      backgroundColor: theme.successGreen,
      borderWidth: 2,
      borderColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    ribbonRow: {
      marginTop: -moderateWidthScale(26),
      width: moderateWidthScale(196),
      alignItems: "center",
    },
    ribbon: {
      width: moderateWidthScale(170),
      paddingVertical: moderateWidthScale(7),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(6),
      borderWidth: 1.5,
      borderColor: theme.goldenBuy,
      alignItems: "center",
    },
    ribbonText: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.white,
      textTransform: "uppercase",
      letterSpacing: 0.8,
    },
    tail: {
      position: "absolute",
      top: moderateWidthScale(10),
      width: moderateWidthScale(30),
      height: moderateWidthScale(26),
      backgroundColor: theme.darkGreenDeep,
      borderRadius: 3,
    },
    tailStart: {
      left: 0,
      transform: [{ skewY: "12deg" }],
    },
    tailEnd: {
      right: 0,
      transform: [{ skewY: "-12deg" }],
    },
  });

/** Confetti bits around the rosette (p25): [left %, top, w, h, rotate, gold?]. */
const CONFETTI: [string, number, number, number, number, boolean][] = [
  ["14%", 22, 5, 14, -30, true],
  ["8%", 70, 12, 5, 20, true],
  ["20%", 112, 4, 10, 40, false],
  ["30%", 6, 4, 10, 15, false],
  ["80%", 16, 6, 16, 35, true],
  ["88%", 62, 12, 5, -20, false],
  ["76%", 108, 12, 5, 30, true],
  ["66%", 2, 4, 9, -25, false],
];

/**
 * Affiliate "You're Approved!" medal (QA Fix 07 p25): gold coin with a star,
 * two ribbon tails below, green check and confetti. Symmetric, never mirrored.
 */
export function RankRosette({ icon = "star" }: { icon?: "crown" | "star" }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createRosetteStyles(theme), [theme]);
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={t("rankBadgeA11y", { rank: rankName("affiliate") })}
    >
      {CONFETTI.map(([left, top, w, h, rot, gold], i) => (
        <View
          key={i}
          pointerEvents="none"
          style={{
            position: "absolute",
            left: left as `${number}%`,
            top: moderateWidthScale(top),
            width: moderateWidthScale(w),
            height: moderateWidthScale(h),
            borderRadius: 2,
            backgroundColor: gold ? theme.goldenBuy : theme.marketGreen,
            transform: [{ rotate: `${rot}deg` }],
          }}
        />
      ))}
      <View style={[styles.tail, styles.tailStart]} />
      <View style={[styles.tail, styles.tailEnd]} />
      <View style={styles.coin}>
        <LinearGradient
          colors={[theme.goldenBuy, theme.goldBorder]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={styles.coinInner}
        >
          <MaterialCommunityIcons name={icon} size={iconScale(52)} color={theme.white} />
        </LinearGradient>
        <View style={styles.check}>
          <MaterialCommunityIcons name="check" size={iconScale(24)} color={theme.white} />
        </View>
      </View>
    </View>
  );
}

const ROSETTE = moderateWidthScale(104);
const ROSETTE_INNER = moderateWidthScale(84);

const createRosetteStyles = (theme: Theme) =>
  StyleSheet.create({
    wrap: {
      direction: "ltr",
      width: moderateWidthScale(220),
      height: moderateWidthScale(150),
      alignSelf: "center",
      alignItems: "center",
      paddingTop: moderateWidthScale(8),
    },
    coin: {
      width: ROSETTE,
      height: ROSETTE,
      borderRadius: ROSETTE / 2,
      backgroundColor: theme.goldTextDark,
      borderWidth: 4,
      borderColor: theme.goldenBuy,
      alignItems: "center",
      justifyContent: "center",
    },
    coinInner: {
      width: ROSETTE_INNER,
      height: ROSETTE_INNER,
      borderRadius: ROSETTE_INNER / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    tail: {
      position: "absolute",
      top: moderateWidthScale(82),
      width: moderateWidthScale(26),
      height: moderateWidthScale(52),
      backgroundColor: theme.goldTextDark,
      borderRadius: 3,
    },
    tailStart: {
      left: moderateWidthScale(80),
      transform: [{ rotate: "24deg" }],
    },
    tailEnd: {
      right: moderateWidthScale(80),
      transform: [{ rotate: "-24deg" }],
    },
    check: {
      position: "absolute",
      bottom: -moderateWidthScale(6),
      right: -moderateWidthScale(8),
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(20),
      backgroundColor: theme.successGreen,
      borderWidth: 3,
      borderColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
  });
