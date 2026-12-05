import React, { useMemo } from "react";
import {
  I18nManager,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { formatRankDate } from "@/src/utils/rankFormat";

dayjs.extend(relativeTime);

/**
 * Pieces of the pro's "Affiliate Applications" screen (client QA Fix 09,
 * screen 04): intro header, segmented status tabs, Affiliate badge,
 * expand chevron and the gold commission box.
 */

export function useRvStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createRvStyles(theme), [theme]);
  return { theme, styles };
}

/**
 * "Applied 2h ago" inside a week, then "Applied Dec 4, 2026". `now` comes
 * from state (set when the list loads), never read during render.
 */
export function formatAppliedWhen(
  iso: string | null | undefined,
  now: number,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string | null {
  if (!iso) return null;
  const d = dayjs(iso);
  if (!d.isValid()) return null;
  if (now > 0 && dayjs(now).diff(d, "day") < 7) {
    // A clock a little ahead of the phone still reads "a few seconds ago"
    const when = dayjs(Math.min(d.valueOf(), now)).from(dayjs(now));
    return t("jobAppliedAgo", { when });
  }
  const date = formatRankDate(iso);
  return date ? t("afpProAppliedOn", { date }) : null;
}

/** People icon + "Affiliate Applications" + one line of help. */
export function RvIntroHeader({ style }: { style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const { theme, styles } = useRvStyles();
  return (
    <View style={[styles.intro, style]}>
      <MaterialCommunityIcons
        name="account-group-outline"
        size={iconScale(40)}
        color={theme.accentAmber}
        accessible={false}
      />
      <View style={styles.introBody}>
        <Text style={styles.introTitle} accessibilityRole="header">
          {t("afpRvTitle")}
        </Text>
        <Text style={styles.introText}>{t("afpRvSubtitle")}</Text>
      </View>
    </View>
  );
}

export type RvTab<K extends string> = {
  key: K;
  label: string;
  count?: number | null;
};

/** "Pending (3) | Approved (12) | Declined (2)" with a dark green active pill. */
export function RvSegmentTabs<K extends string>({
  tabs,
  value,
  onChange,
  style,
}: {
  tabs: RvTab<K>[];
  value: K;
  onChange: (key: K) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useRvStyles();
  return (
    <View style={[styles.tabs, style]} accessibilityRole="tablist">
      {tabs.map((tab, index) => {
        const active = tab.key === value;
        const prevActive = index > 0 && tabs[index - 1].key === value;
        const text = tab.count != null ? `${tab.label} (${tab.count})` : tab.label;
        return (
          <TouchableOpacity
            key={tab.key}
            activeOpacity={0.8}
            onPress={() => onChange(tab.key)}
            style={[
              styles.tab,
              // Thin divider between two idle tabs, as in the sample
              index > 0 && !active && !prevActive && styles.tabDivider,
              active && styles.tabActive,
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={text}
          >
            <Text
              style={[styles.tabText, active && styles.tabTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {text}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Lavender "Affiliate" badge with a crown. */
export function RvAffiliateBadge() {
  const { t } = useTranslation();
  const { theme, styles } = useRvStyles();
  return (
    <View style={styles.badge}>
      <MaterialCommunityIcons
        name="crown"
        size={iconScale(13)}
        color={theme.apptLavenderAccent}
      />
      <Text
        style={styles.badgeText}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {t("rankNameAffiliate")}
      </Text>
    </View>
  );
}

/** Chevron: points to the end side when closed, up when open. */
export function RvExpandChevron({ expanded }: { expanded: boolean }) {
  const { theme } = useRvStyles();
  const closed = I18nManager.isRTL ? "180deg" : "0deg";
  return (
    <MaterialCommunityIcons
      name="chevron-right"
      size={iconScale(28)}
      color={theme.darkGreen}
      style={{ transform: [{ rotate: expanded ? "-90deg" : closed }] }}
      accessible={false}
    />
  );
}

/** Gold "10% Commission ($3.00 per qualifying sale)" box. */
export function RvCommissionBox({
  rate,
  perSale,
}: {
  rate: string;
  /** Formatted money, or null when the price is unknown */
  perSale: string | null;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useRvStyles();
  return (
    <View style={styles.commission}>
      <MaterialCommunityIcons
        name="database"
        size={iconScale(22)}
        color={theme.goldBorder}
        accessible={false}
      />
      <View style={styles.commissionBody}>
        <Text style={styles.commissionRate}>
          {t("afpRvCommissionRate", { rate })}
        </Text>
        {perSale ? (
          <Text style={styles.commissionPerSale}>
            {t("afpRvPerQualifyingSale", { amount: perSale })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const createRvStyles = (theme: Theme) =>
  StyleSheet.create({
    intro: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
    },
    introBody: {
      flex: 1,
      gap: moderateHeightScale(4),
    },
    introTitle: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    introText: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    tabs: {
      flexDirection: "row",
      alignItems: "stretch",
      padding: moderateWidthScale(3),
      borderRadius: moderateWidthScale(24),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.surfaceRaised,
    },
    tab: {
      flex: 1,
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(6),
      borderRadius: moderateWidthScale(21),
    },
    tabDivider: {
      borderStartWidth: 1,
      borderStartColor: theme.borderLight,
      borderRadius: 0,
    },
    tabActive: {
      backgroundColor: theme.darkGreen,
    },
    tabText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    tabTextActive: {
      color: theme.white,
    },
    badge: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(2),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.apptLavenderBg,
      flexShrink: 1,
    },
    badgeText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.apptLavenderAccent,
    },
    commission: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(6),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.tileGoldCream,
      maxWidth: "100%",
    },
    commissionBody: {
      flexShrink: 1,
    },
    commissionRate: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    commissionPerSale: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.goldTextDark,
    },
  });
