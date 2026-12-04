import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import i18n from "i18next";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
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
import { formatRewardMoney } from "@/src/utils/rewardMath";
import type { CommunityIcon, PillTone } from "@/src/components/ambassador/parts";
import type {
  AffiliateApplicationStatus,
  AffiliateCommissionStatus,
  AffiliatePayoutAccount,
  AffiliatePayoutAccountStatus,
  AffiliatePayoutStatus,
  AffiliateTrackingLink,
} from "@/src/types/affiliateProgram";

/**
 * Small pieces shared by the member Affiliate area (dashboard, products,
 * apply, promotions, commissions, payouts). Every rate, amount and minimum
 * comes from the server; nothing here hard-codes a number.
 */

// ── Formatting ──────────────────────────────────────────────────────

/** Amounts in the Phase 7 guide are dollars (24.0), not cents. */
export function formatAffiliateMoney(
  amount: number | null | undefined,
  currency?: string | null,
): string {
  return formatRewardMoney(Number(amount ?? 0), currency || "USD");
}

/** 10 → "10", 12.5 → "12.5" (no trailing zeros). */
export function formatPercent(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0";
  return String(Math.round(n * 100) / 100);
}

/** "Dec 4, 2026" or null for a missing / bad date. */
export function formatAffiliateDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = dayjs(iso);
  return d.isValid() ? d.format("MMM D, YYYY") : null;
}

/** 1,250 in the app language. */
export function formatWholeNumber(value: number | null | undefined): string {
  const n = Math.round(Number(value ?? 0) || 0);
  try {
    return n.toLocaleString(i18n.language || undefined);
  } catch {
    return String(n);
  }
}

/** Local calendar month as YYYY-MM-DD (by sale date, Phase 9 §8.2). */
export function currentMonthRange(): { from: string; to: string } {
  const now = dayjs();
  return {
    from: now.startOf("month").format("YYYY-MM-DD"),
    to: now.endOf("month").format("YYYY-MM-DD"),
  };
}

const SITE_ORIGIN = /^https?:\/\/(?:[\w-]+\.)*getfreshpass\.com/i;

/**
 * Stripe return link (A8): the site's /open?type=affiliate_payouts on the
 * host this build talks to (dev builds → dev host).
 */
export function affiliatePayoutsReturnUrl(): string {
  const base = process.env.EXPO_PUBLIC_API_BASE_URL ?? "";
  const origin = (base.trim().match(SITE_ORIGIN)?.[0] ?? "https://getfreshpass.com")
    .replace(/^http:\/\//i, "https://");
  return `${origin}/open?type=affiliate_payouts`;
}

/** Server message of an ApiService error (422 / 403), or the fallback. */
export function affiliateErrorMessage(err: unknown, fallback: string): string {
  const data = (err as { data?: { message?: unknown } } | null)?.data;
  if (typeof data?.message === "string" && data.message.trim()) return data.message;
  const message = (err as Error | null)?.message;
  return typeof message === "string" && message.trim() ? message : fallback;
}

export function errorStatus(err: unknown): number | null {
  const status = Number((err as { status?: unknown } | null)?.status);
  return Number.isFinite(status) && status > 0 ? status : null;
}

/** Signed in with a real account (guests never call these endpoints). */
export function useSignedIn(): boolean {
  const isGuest = useAppSelector((s) => s.user.isGuest);
  const hasToken = useAppSelector((s) => !!s.user.accessToken);
  return hasToken && !isGuest;
}

// ── Status → pill tone / labels ─────────────────────────────────────

export function applicationTone(status: AffiliateApplicationStatus): PillTone {
  if (status === "approved") return "success";
  if (status === "pending") return "pending";
  return "danger";
}

export function applicationIcon(status: AffiliateApplicationStatus): CommunityIcon {
  if (status === "approved") return "check-circle-outline";
  if (status === "pending") return "clock-outline";
  if (status === "revoked") return "link-variant-off";
  return "close-circle-outline";
}

export function commissionTone(status: AffiliateCommissionStatus): PillTone {
  if (status === "available") return "success";
  if (status === "paid") return "gold";
  if (status === "reversed") return "danger";
  if (status === "on_hold") return "danger";
  return "pending";
}

export function payoutTone(status: AffiliatePayoutStatus): PillTone {
  if (status === "paid") return "success";
  if (status === "failed") return "danger";
  return "pending";
}

export const APPLICATION_TAB_KEYS = [
  "all",
  "pending",
  "approved",
  "declined",
  "revoked",
] as const;
export type ApplicationTabKey = (typeof APPLICATION_TAB_KEYS)[number];

export function applicationTabLabel(key: ApplicationTabKey): string {
  switch (key) {
    case "pending":
      return i18n.t("afpTabPending");
    case "approved":
      return i18n.t("afpTabApproved");
    case "declined":
      return i18n.t("afpTabDeclined");
    case "revoked":
      return i18n.t("afpTabStopped");
    default:
      return i18n.t("afpTabAll");
  }
}

export const COMMISSION_STATUS_KEYS: AffiliateCommissionStatus[] = [
  "pending",
  "pending_delivery",
  "return_window",
  "available",
  "paid",
  "on_hold",
  "reversed",
];

export function commissionStatusLabel(status: AffiliateCommissionStatus): string {
  switch (status) {
    case "pending":
      return i18n.t("afpCommStatusPending");
    case "pending_delivery":
      return i18n.t("afpCommStatusPendingDelivery");
    case "return_window":
      return i18n.t("afpCommStatusReturnWindow");
    case "available":
      return i18n.t("afpCommStatusAvailable");
    case "paid":
      return i18n.t("afpCommStatusPaid");
    case "on_hold":
      return i18n.t("afpCommStatusOnHold");
    default:
      return i18n.t("afpCommStatusReversed");
  }
}

export function payoutStatusLabel(status: AffiliatePayoutStatus): string {
  if (status === "paid") return i18n.t("afpPayoutStatusPaid");
  if (status === "failed") return i18n.t("afpPayoutStatusFailed");
  return i18n.t("afpPayoutStatusProcessing");
}

/** Payout account (A8) → label, tone, explanation and the setup button text. */
export function payoutAccountInfo(account: AffiliatePayoutAccount | null): {
  label: string;
  tone: PillTone;
  icon: CommunityIcon;
  text: string;
  action: string | null;
} {
  const status: AffiliatePayoutAccountStatus = account?.status ?? "not_started";
  if (account?.on_hold) {
    return {
      label: i18n.t("afpAccountOnHold"),
      tone: "danger",
      icon: "pause-circle-outline",
      text: i18n.t("afpAccountOnHoldText"),
      action: status === "ready" ? i18n.t("afpAccountUpdate") : i18n.t("afpAccountContinue"),
    };
  }
  switch (status) {
    case "ready":
      return {
        label: i18n.t("afpAccountReady"),
        tone: "success",
        icon: "check-circle-outline",
        text: account?.can_receive_payouts
          ? i18n.t("afpAccountReadyText")
          : i18n.t("afpAccountReadyNotYetText"),
        action: i18n.t("afpAccountUpdate"),
      };
    case "pending_verification":
      return {
        label: i18n.t("afpAccountChecking"),
        tone: "pending",
        icon: "clock-outline",
        text: i18n.t("afpAccountCheckingText"),
        action: i18n.t("afpAccountUpdate"),
      };
    case "incomplete":
      return {
        label: i18n.t("afpAccountIncomplete"),
        tone: "pending",
        icon: "alert-circle-outline",
        text: i18n.t("afpAccountIncompleteText"),
        action: i18n.t("afpAccountContinue"),
      };
    default:
      return {
        label: i18n.t("afpAccountNotStarted"),
        tone: "neutral",
        icon: "bank-outline",
        text: i18n.t("afpAccountNotStartedText"),
        action: i18n.t("afpAccountSetUp"),
      };
  }
}

// ── Styles ──────────────────────────────────────────────────────────

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    thumb: {
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      backgroundColor: theme.mintTint,
    },
    thumbImage: {
      width: "100%",
      height: "100%",
    },
    stats: {
      flexDirection: "row",
      backgroundColor: theme.lightGreen07,
      borderRadius: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
    },
    stat: {
      flex: 1,
      alignItems: "center",
      gap: moderateHeightScale(2),
      paddingHorizontal: moderateWidthScale(4),
    },
    statDivider: {
      width: 1,
      backgroundColor: theme.lightGreen015,
      marginVertical: moderateHeightScale(2),
    },
    statValue: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    statLabel: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      textAlign: "center",
    },
    link: {
      gap: moderateHeightScale(8),
      backgroundColor: theme.tileGoldCream,
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      padding: moderateWidthScale(12),
    },
    linkCaption: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
      textTransform: "uppercase",
      letterSpacing: 0.6,
    },
    linkUrl: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    linkActions: {
      flexDirection: "row",
      gap: moderateWidthScale(8),
    },
    linkButton: {
      flex: 1,
      minHeight: heightScale(44),
      borderRadius: moderateWidthScale(10),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(10),
    },
    linkButtonLight: {
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    linkButtonDark: {
      backgroundColor: theme.darkGreen,
    },
    linkButtonText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    linkButtonTextDark: {
      color: theme.white,
    },
    chipsScroll: {
      flexGrow: 0,
    },
    chips: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(16),
    },
    chip: {
      minHeight: heightScale(44),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    chipActive: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.darkGreen,
    },
    chipText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    chipTextActive: {
      color: theme.white,
      fontFamily: fonts.fontBold,
    },
    chipDivider: {
      width: 1,
      height: heightScale(24),
      backgroundColor: theme.borderNormal,
    },
  });

export function useAffiliateStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

// ── Components ──────────────────────────────────────────────────────

/** Square product / reel image with an icon when there is none. */
export function AffiliateThumb({
  uri,
  size,
  radius,
  icon = "shopping-outline",
  style,
}: {
  uri: string | null | undefined;
  size: number;
  radius?: number;
  icon?: CommunityIcon;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = useAffiliateStyles();
  return (
    <View
      style={[
        styles.thumb,
        { width: size, height: size, borderRadius: radius ?? moderateWidthScale(12) },
        style,
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={styles.thumbImage}
          contentFit="cover"
          transition={150}
          accessible={false}
        />
      ) : (
        <MaterialCommunityIcons
          name={icon}
          size={Math.round(size * 0.42)}
          color={theme.buttonBack}
        />
      )}
    </View>
  );
}

/** Row of 2–3 numbers: Clicks · Orders · Earned. */
export function StatsRow({
  items,
  style,
}: {
  items: { label: string; value: string }[];
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useAffiliateStyles();
  return (
    <View
      style={[styles.stats, style]}
      accessible
      accessibilityLabel={items.map((i) => `${i.label} ${i.value}`).join(", ")}
    >
      {items.map((item, index) => (
        <React.Fragment key={item.label}>
          {index > 0 ? <View style={styles.statDivider} /> : null}
          <View style={styles.stat}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {item.value}
            </Text>
            <Text style={styles.statLabel} numberOfLines={1}>
              {item.label}
            </Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

/** Tracking link (approved promotions only) with Copy and Share. */
export function TrackingLinkBox({
  link,
  style,
}: {
  link: AffiliateTrackingLink;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useAffiliateStyles();
  const { showBanner } = useNotificationContext();
  const [sharing, setSharing] = useState(false);
  const shareBusyRef = useRef(false);

  const copy = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(link.url);
      showBanner(t("afpLinkCopied"), link.url, "success", 2000);
    } catch (err) {
      Logger.warn("Copy affiliate link failed:", err);
      showBanner(t("error"), t("afpLinkCopyFailed"), "error");
    }
  }, [link.url, showBanner, t]);

  const share = useCallback(async () => {
    if (shareBusyRef.current) return;
    shareBusyRef.current = true;
    setSharing(true);
    try {
      await Share.share({ message: link.url });
    } catch (err) {
      Logger.warn("Share affiliate link failed:", err);
    } finally {
      shareBusyRef.current = false;
      setSharing(false);
    }
  }, [link.url]);

  return (
    <View style={[styles.link, style]}>
      <Text style={styles.linkCaption}>{t("afpYourLink")}</Text>
      <Text style={styles.linkUrl} numberOfLines={2} selectable>
        {link.url}
      </Text>
      <View style={styles.linkActions}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => void copy()}
          style={[styles.linkButton, styles.linkButtonLight]}
          accessibilityRole="button"
          accessibilityLabel={t("afpCopyLink")}
        >
          <MaterialCommunityIcons
            name="content-copy"
            size={iconScale(16)}
            color={theme.darkGreen}
          />
          <Text style={styles.linkButtonText}>{t("afpCopyLink")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => void share()}
          disabled={sharing}
          style={[styles.linkButton, styles.linkButtonDark]}
          accessibilityRole="button"
          accessibilityLabel={t("afpShareLink")}
          accessibilityState={{ busy: sharing }}
        >
          {sharing ? (
            <ActivityIndicator size="small" color={theme.white} />
          ) : (
            <MaterialCommunityIcons
              name="share-variant-outline"
              size={iconScale(16)}
              color={theme.white}
            />
          )}
          <Text style={[styles.linkButtonText, styles.linkButtonTextDark]}>
            {t("afpShareLink")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export type FilterChipItem<K extends string> = {
  key: K;
  label: string;
  icon?: CommunityIcon;
};

/** Horizontal filter chips; `leading` chips come before a thin divider. */
export function FilterChips<K extends string>({
  items,
  value,
  onChange,
  leading,
  style,
}: {
  items: FilterChipItem<K>[];
  value: K;
  onChange: (key: K) => void;
  leading?: { label: string; icon?: CommunityIcon; active: boolean; onPress: () => void } | null;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = useAffiliateStyles();
  const renderChip = (
    key: string,
    label: string,
    active: boolean,
    onPress: () => void,
    icon?: CommunityIcon,
  ) => (
    <TouchableOpacity
      key={key}
      activeOpacity={0.8}
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
    >
      {icon ? (
        <MaterialCommunityIcons
          name={icon}
          size={iconScale(15)}
          color={active ? theme.white : theme.darkGreen}
        />
      ) : null}
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={[styles.chipsScroll, style]}
      contentContainerStyle={styles.chips}
    >
      {leading ? (
        <>
          {renderChip("__leading", leading.label, leading.active, leading.onPress, leading.icon)}
          <View style={styles.chipDivider} />
        </>
      ) : null}
      {items.map((item) =>
        renderChip(item.key, item.label, item.key === value, () => onChange(item.key), item.icon),
      )}
    </ScrollView>
  );
}
