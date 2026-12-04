import React, { useMemo } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import type { RankValue } from "@/src/types/rank";

/**
 * Small pieces shared by the Ambassador & Affiliate screens (My Rank, fan
 * profiles, share links, challenges, affiliate area). App theme only:
 * dark green, cream, gold.
 */

export type CommunityIcon = React.ComponentProps<
  typeof MaterialCommunityIcons
>["name"];

export const RANK_ICON: Record<RankValue, CommunityIcon> = {
  member: "account-heart-outline",
  ambassador: "star-four-points",
  affiliate: "crown",
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    badge: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(4),
      borderRadius: 999,
      borderWidth: 1,
    },
    badgeSmall: {
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(2),
    },
    badgeMember: {
      backgroundColor: theme.mintTint,
      borderColor: theme.lightGreen015,
    },
    badgeGold: {
      backgroundColor: theme.tileGoldCream,
      borderColor: theme.goldBorder,
    },
    badgeOnDark: {
      backgroundColor: theme.orangeBrown30,
      borderColor: theme.goldBorder,
    },
    badgeText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    badgeTextSmall: {
      fontSize: fontSize.size11,
    },
    badgeTextGold: {
      color: theme.goldTextDark,
    },
    badgeTextOnDark: {
      color: theme.white,
    },
    progressWrap: {
      gap: moderateHeightScale(6),
    },
    progressTrack: {
      height: heightScale(10),
      borderRadius: heightScale(5),
      overflow: "hidden",
    },
    progressTrackLight: {
      backgroundColor: theme.lightGreen015,
    },
    progressTrackDark: {
      backgroundColor: theme.white15,
    },
    progressFill: {
      height: "100%",
      borderRadius: heightScale(5),
      backgroundColor: theme.orangeBrown,
    },
    progressRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: moderateWidthScale(8),
    },
    progressText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      fontVariant: ["tabular-nums"],
    },
    lockCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(14),
    },
    lockIcon: {
      width: moderateWidthScale(42),
      height: moderateWidthScale(42),
      borderRadius: moderateWidthScale(21),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.orangeBrown30,
    },
    lockBody: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    lockTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    lockText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    lockPill: {
      alignSelf: "flex-start",
      marginTop: moderateHeightScale(4),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(3),
      borderRadius: 999,
      backgroundColor: theme.goldenBuy,
    },
    lockPillText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(9),
      paddingVertical: moderateHeightScale(3),
      borderRadius: 999,
      borderWidth: 1,
    },
    pillText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
    },
    tabs: {
      flexDirection: "row",
      backgroundColor: theme.lightGreen07,
      borderRadius: moderateWidthScale(12),
      padding: moderateWidthScale(4),
      gap: moderateWidthScale(4),
    },
    tabsScroll: {
      flexGrow: 0,
    },
    tab: {
      flex: 1,
      minHeight: heightScale(40),
      borderRadius: moderateWidthScale(9),
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(10),
    },
    tabScrollable: {
      flex: 0,
      paddingHorizontal: moderateWidthScale(14),
    },
    tabActive: {
      backgroundColor: theme.white,
      shadowColor: theme.shadow,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.1,
      shadowRadius: moderateWidthScale(3),
      elevation: 2,
    },
    tabText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    tabTextFit: {
      flexShrink: 1,
    },
    tabTextActive: {
      color: theme.darkGreen,
      fontFamily: fonts.fontBold,
    },
    tabCount: {
      minWidth: moderateWidthScale(20),
      paddingHorizontal: moderateWidthScale(5),
      borderRadius: 999,
      backgroundColor: theme.lightGreen1,
      alignItems: "center",
    },
    tabCountActive: {
      backgroundColor: theme.orangeBrown,
    },
    tabCountText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    featureRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(64),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
    },
    featureRowLocked: {
      backgroundColor: theme.surfaceRaised,
    },
    featureIcon: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(12),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
    },
    featureIconLocked: {
      backgroundColor: theme.lightGreen07,
    },
    featureBody: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    featureTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    featureTitleLocked: {
      color: theme.lightGreen,
    },
    featureText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });

function useAmbassadorStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

/**
 * Rank pill. Members get a quiet green pill, Ambassadors / Affiliates gold.
 * `onDark` for the green hero cards.
 */
export function RankBadge({
  rank,
  label,
  small = false,
  onDark = false,
  style,
}: {
  rank: RankValue;
  label: string;
  small?: boolean;
  onDark?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = useAmbassadorStyles();
  const gold = rank !== "member";
  const color = onDark
    ? theme.goldenBuy
    : gold
      ? theme.goldTextDark
      : theme.darkGreen;
  return (
    <View
      style={[
        styles.badge,
        small && styles.badgeSmall,
        onDark ? styles.badgeOnDark : gold ? styles.badgeGold : styles.badgeMember,
        style,
      ]}
      accessible
      accessibilityLabel={label}
    >
      <MaterialCommunityIcons
        name={RANK_ICON[rank]}
        size={iconScale(small ? 12 : 14)}
        color={color}
      />
      <Text
        style={[
          styles.badgeText,
          small && styles.badgeTextSmall,
          onDark ? styles.badgeTextOnDark : gold ? styles.badgeTextGold : null,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

/** Fan profile badge: hidden for Members and while the badge is suspended. */
export function FanRankBadge({
  rank,
  small,
  style,
}: {
  rank: { value: RankValue; badge: string | null; badge_label: string | null } | null;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  if (!rank?.badge || !rank.badge_label) return null;
  return (
    <RankBadge rank={rank.value} label={rank.badge_label} small={small} style={style} />
  );
}

/** Progress bar toward the next rank; numbers come straight from the server. */
export function PointsProgress({
  ratio,
  leftText,
  rightText,
  onDark = false,
  accessibilityLabel,
  style,
}: {
  ratio: number;
  leftText?: string | null;
  rightText?: string | null;
  onDark?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = useAmbassadorStyles();
  const percent = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  const textColor = onDark ? theme.white85 : theme.lightGreen;
  return (
    <View
      style={[styles.progressWrap, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <View
        style={[
          styles.progressTrack,
          onDark ? styles.progressTrackDark : styles.progressTrackLight,
        ]}
      >
        <View style={[styles.progressFill, { width: `${percent}%` }]} />
      </View>
      {leftText || rightText ? (
        <View style={styles.progressRow}>
          <Text style={[styles.progressText, { color: textColor }]}>
            {leftText ?? ""}
          </Text>
          <Text style={[styles.progressText, { color: textColor }]}>
            {rightText ?? ""}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Dark green card with a gold lock: "Post reels — unlocks at Ambassador". */
export function LockedFeatureCard({
  icon = "lock",
  title,
  text,
  pillLabel,
  onPress,
  style,
}: {
  icon?: CommunityIcon;
  title: string;
  text?: string | null;
  pillLabel?: string | null;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = useAmbassadorStyles();
  const body = (
    <>
      <View style={styles.lockIcon}>
        <MaterialCommunityIcons
          name={icon}
          size={iconScale(22)}
          color={theme.goldenBuy}
        />
      </View>
      <View style={styles.lockBody}>
        <Text style={styles.lockTitle}>{title}</Text>
        {text ? <Text style={styles.lockText}>{text}</Text> : null}
        {pillLabel ? (
          <View style={styles.lockPill}>
            <MaterialCommunityIcons
              name="lock-open-variant-outline"
              size={iconScale(12)}
              color={theme.darkGreen}
            />
            <Text style={styles.lockPillText}>{pillLabel}</Text>
          </View>
        ) : null}
      </View>
      {onPress ? (
        <MaterialCommunityIcons
          name="chevron-right"
          size={iconScale(22)}
          color={theme.white70}
        />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={[styles.lockCard, style]} accessible>
        {body}
      </View>
    );
  }
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[styles.lockCard, style]}
      accessibilityRole="button"
      accessibilityLabel={[title, text, pillLabel].filter(Boolean).join(", ")}
    >
      {body}
    </TouchableOpacity>
  );
}

export type PillTone = "neutral" | "pending" | "success" | "danger" | "gold";

/** Status pill: Under review, Approved, Declined, Pending, Reversed… */
export function StatusPill({
  label,
  tone = "neutral",
  icon,
  style,
}: {
  label: string;
  tone?: PillTone;
  icon?: CommunityIcon;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = useAmbassadorStyles();
  const palette =
    tone === "success"
      ? { bg: theme.mintTint, border: theme.successGreen, text: theme.successGreen }
      : tone === "danger"
        ? { bg: theme.lightRed, border: theme.red, text: theme.red }
        : tone === "pending"
          ? {
              bg: theme.tileGoldCream,
              border: theme.goldBorder,
              text: theme.orangeBrownText,
            }
          : tone === "gold"
            ? { bg: theme.tileGoldCream, border: theme.goldBorder, text: theme.goldTextDark }
            : { bg: theme.lightGreen07, border: theme.lightGreen015, text: theme.darkGreen };
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      {icon ? (
        <MaterialCommunityIcons
          name={icon}
          size={iconScale(11)}
          color={palette.text}
        />
      ) : null}
      <Text style={[styles.pillText, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export type SegmentTab<K extends string> = {
  key: K;
  label: string;
  count?: number | null;
};

/**
 * Segmented tabs in the app's grey-pill style. `scrollable` for 4+ tabs or
 * long labels (de / fr) so nothing gets cut off.
 */
export function SegmentTabs<K extends string>({
  tabs,
  value,
  onChange,
  scrollable = false,
  style,
}: {
  tabs: SegmentTab<K>[];
  value: K;
  onChange: (key: K) => void;
  scrollable?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useAmbassadorStyles();
  const items = tabs.map((tab) => {
    const active = tab.key === value;
    return (
      <TouchableOpacity
        key={tab.key}
        activeOpacity={0.8}
        onPress={() => onChange(tab.key)}
        style={[styles.tab, scrollable && styles.tabScrollable, active && styles.tabActive]}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={
          tab.count != null ? `${tab.label}, ${tab.count}` : tab.label
        }
      >
        <Text
          style={[
            styles.tabText,
            !scrollable && styles.tabTextFit,
            active && styles.tabTextActive,
          ]}
          numberOfLines={1}
          // Equal-width tabs: long translations shrink instead of clipping
          adjustsFontSizeToFit={!scrollable}
          minimumFontScale={0.7}
        >
          {tab.label}
        </Text>
        {tab.count != null ? (
          <View style={[styles.tabCount, active && styles.tabCountActive]}>
            <Text style={styles.tabCountText}>{tab.count}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  });
  if (!scrollable) {
    return (
      <View style={[styles.tabs, style]} accessibilityRole="tablist">
        {items}
      </View>
    );
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.tabsScroll, style]}
      contentContainerStyle={styles.tabs}
      accessibilityRole="tablist"
    >
      {items}
    </ScrollView>
  );
}

/**
 * One row of the "Your features" list on My Rank. Locked rows stay visible
 * (greyed, lock icon) so members see what they are working toward.
 */
export function FeatureRow({
  icon,
  title,
  text,
  locked = false,
  right,
  onPress,
  style,
}: {
  icon: CommunityIcon;
  title: string;
  text?: string | null;
  locked?: boolean;
  right?: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = useAmbassadorStyles();
  const content = (
    <>
      <View style={[styles.featureIcon, locked && styles.featureIconLocked]}>
        <MaterialCommunityIcons
          name={locked ? "lock-outline" : icon}
          size={iconScale(20)}
          color={locked ? theme.lightGreen : theme.buttonBack}
        />
      </View>
      <View style={styles.featureBody}>
        <Text style={[styles.featureTitle, locked && styles.featureTitleLocked]}>
          {title}
        </Text>
        {text ? <Text style={styles.featureText}>{text}</Text> : null}
      </View>
      {right ??
        (onPress ? (
          <MaterialCommunityIcons
            name="chevron-right"
            size={iconScale(22)}
            color={theme.lightGreen}
          />
        ) : null)}
    </>
  );
  if (!onPress) {
    return (
      <View
        style={[styles.featureRow, locked && styles.featureRowLocked, style]}
        accessible
        accessibilityLabel={[title, text].filter(Boolean).join(", ")}
      >
        {content}
      </View>
    );
  }
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={[styles.featureRow, locked && styles.featureRowLocked, style]}
      accessibilityRole="button"
      accessibilityLabel={[title, text].filter(Boolean).join(", ")}
    >
      {content}
    </TouchableOpacity>
  );
}

/** Compact number for counts: 1.2K, 3.4M. */
export function formatCount(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return String(Math.round(n));
}
