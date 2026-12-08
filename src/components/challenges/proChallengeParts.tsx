import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import {
  fetchProChallenge,
  pendingInvitationCount,
  subscribeToChallengeSignals,
  type InvitationState,
} from "@/src/services/challengeService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import {
  challengeStatusLabel,
  formatChallengeTime,
} from "@/src/utils/challengeFormat";
import type { Challenge, ChallengeProStatus } from "@/src/types/challenge";

type Icon = keyof typeof MaterialCommunityIcons.glyphMap;

/**
 * Pro Weekly Challenge pieces (client Phase 2C pages 21, 22, 30): Challenge |
 * Invitations tabs, the week card, the invitation card and "You're invited!".
 *
 * The server has no invitation object yet (Phase 6 guide): this week's
 * invitation is read from GET /api/challenges/pro — open challenge + eligible
 * + no entry = pending; an entry = submitted; entries closed = expired.
 */

// ── Data ────────────────────────────────────────────────────────────

export type ProChallengeLoad = {
  status: ChallengeProStatus | null;
  loading: boolean;
  refreshing: boolean;
  error: "forbidden" | "failed" | null;
  canLoad: boolean;
  reload: (mode?: "initial" | "refresh" | "quiet") => Promise<void>;
  setStatus: React.Dispatch<React.SetStateAction<ChallengeProStatus | null>>;
};

/** GET /api/challenges/pro on focus (quiet after the first load) and after an entry. */
export function useProChallenge(): ProChallengeLoad {
  const isGuest = useAppSelector((s) => s.user.isGuest);
  const accessToken = useAppSelector((s) => s.user.accessToken);
  const userRole = useAppSelector((s) => s.user.userRole);
  // Business owners only (staff, customers and guests never call it)
  const canLoad = !isGuest && !!accessToken && userRole === "business";

  const [status, setStatus] = useState<ChallengeProStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"forbidden" | "failed" | null>(null);
  const requestRef = useRef(0);
  const hasStatusRef = useRef(false);

  const reload = useCallback(
    async (mode: "initial" | "refresh" | "quiet" = "quiet") => {
      if (!canLoad) {
        setLoading(false);
        setRefreshing(false);
        setError("forbidden");
        return;
      }
      const request = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "initial") setLoading(true);
      if (mode !== "quiet") setError(null);
      try {
        const result = await fetchProChallenge();
        if (request !== requestRef.current) return;
        setStatus(result);
        hasStatusRef.current = true;
        setError(null);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        if ((err as { status?: number } | null)?.status === 403) {
          setStatus(null);
          hasStatusRef.current = false;
          setError("forbidden");
          return;
        }
        Logger.error("Pro challenge load failed:", err);
        if (mode !== "quiet" || !hasStatusRef.current) setError("failed");
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canLoad],
  );

  useFocusEffect(
    useCallback(() => {
      void reload(hasStatusRef.current ? "quiet" : "initial");
    }, [reload]),
  );

  useEffect(
    () =>
      subscribeToChallengeSignals((signal) => {
        if (signal === "entered") void reload("quiet");
      }),
    [reload],
  );

  return { status, loading, refreshing, error, canLoad, reload, setStatus };
}

/**
 * Pending invitation count for the Weekly Challenge profile tile (page 21:
 * the badge stays until the entry is in or entries close).
 */
export function useChallengeInvitationBadge(enabled: boolean): number {
  const userRole = useAppSelector((s) => s.user.userRole);
  const isGuest = useAppSelector((s) => s.user.isGuest);
  const active = enabled && userRole === "business" && !isGuest;
  const [count, setCount] = useState(0);

  const check = useCallback(() => {
    if (!active) {
      setCount(0);
      return () => undefined;
    }
    let alive = true;
    fetchProChallenge()
      .then((status) => {
        if (alive) setCount(pendingInvitationCount(status));
      })
      .catch(() => {
        // Keep the last value: a badge is not worth an error
      });
    return () => {
      alive = false;
    };
  }, [active]);

  useFocusEffect(check);
  useEffect(
    () =>
      subscribeToChallengeSignals((signal) => {
        if (signal === "entered") setCount(0);
      }),
    [],
  );
  return active ? count : 0;
}

// ── Styles ──────────────────────────────────────────────────────────

function usePartStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

// ── Tabs: Challenge | Invitations (page 21) ─────────────────────────

export type ProChallengeTab = "challenge" | "invitations";

export function ProChallengeTabs({
  tab,
  pending,
  onChange,
}: {
  tab: ProChallengeTab;
  pending: number;
  onChange: (tab: ProChallengeTab) => void;
}) {
  const { t } = useTranslation();
  const { styles } = usePartStyles();
  const items: { key: ProChallengeTab; label: string; badge: number }[] = [
    { key: "challenge", label: t("wcTabChallenge"), badge: 0 },
    { key: "invitations", label: t("wcTabInvitations"), badge: pending },
  ];
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {items.map((item) => {
        const on = item.key === tab;
        return (
          <TouchableOpacity
            key={item.key}
            activeOpacity={0.85}
            onPress={() => onChange(item.key)}
            style={[styles.tab, on && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={
              item.badge > 0 ? `${item.label}, ${item.badge}` : item.label
            }
          >
            <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
              {item.label}
            </Text>
            {item.badge > 0 ? (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>{item.badge}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ── Week card (dark green, page 21 screen 2) ────────────────────────

export function WeekCard({
  challenge,
  onPress,
}: {
  challenge: Challenge;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = usePartStyles();
  const closes = formatChallengeTime(challenge.entries_close_at);
  const body = (
    <>
      <View style={styles.flex}>
        {challenge.week_number != null ? (
          <View style={styles.weekPill}>
            <Text style={styles.weekPillText}>
              {t("wcProWeekNumber", { number: challenge.week_number }).toUpperCase()}
            </Text>
          </View>
        ) : null}
        <Text style={styles.weekTitle} numberOfLines={2}>
          {challenge.title || t("wcWeeklyChallenge")}
        </Text>
        {closes && challenge.accepts_entries ? (
          <Text style={styles.weekSub}>{t("wcEntriesCloseLine", { time: closes })}</Text>
        ) : null}
        <View style={styles.statusPill}>
          <Text style={styles.statusPillText} numberOfLines={1}>
            {challengeStatusLabel(challenge)}
          </Text>
        </View>
      </View>
      <MaterialCommunityIcons
        name="trophy"
        size={iconScale(44)}
        color={theme.goldenBuy}
      />
    </>
  );
  return (
    <TouchableOpacity
      activeOpacity={onPress ? 0.9 : 1}
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? "button" : undefined}
    >
      <LinearGradient
        colors={[theme.marketGreen, theme.darkGreen]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.weekCard}
      >
        {body}
      </LinearGradient>
    </TouchableOpacity>
  );
}

// ── Invitation card on the Challenge tab ────────────────────────────

export function InvitationCard({
  state,
  onPress,
}: {
  state: InvitationState;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = usePartStyles();
  if (state === "none") return null;
  const copy: Record<
    Exclude<InvitationState, "none">,
    { icon: Icon; title: string; text: string; action: string | null }
  > = {
    pending: {
      icon: "email-open-outline",
      title: t("wcInviteCardTitle"),
      text: t("wcInviteCardText"),
      action: t("wcViewInvitation"),
    },
    submitted: {
      icon: "check-decagram",
      title: t("wcEntrySubmittedTitle"),
      text: t("wcInviteSubmittedText"),
      action: t("wcViewMyEntry"),
    },
    expired: {
      icon: "calendar-lock-outline",
      title: t("wcInviteExpiredTitle"),
      text: t("wcInviteExpiredText"),
      action: null,
    },
    not_eligible: {
      icon: "storefront-outline",
      title: t("wcProNotEligibleTitle"),
      text: t("wcProNotEligibleText"),
      action: t("wcProPostReel"),
    },
  };
  const item = copy[state];
  return (
    <View style={[styles.inviteCard, state === "pending" && styles.inviteCardPending]}>
      <View style={styles.inviteTop}>
        <View style={styles.inviteIcon}>
          <MaterialCommunityIcons
            name={item.icon}
            size={iconScale(26)}
            color={state === "submitted" ? theme.successGreen : theme.goldTextDark}
          />
        </View>
        <View style={styles.flex}>
          <Text style={styles.inviteTitle}>{item.title}</Text>
          <Text style={styles.inviteText}>{item.text}</Text>
        </View>
      </View>
      {item.action ? (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onPress}
          style={styles.inviteAction}
          accessibilityRole="button"
          accessibilityLabel={item.action}
        >
          <Text style={styles.inviteActionText}>{item.action}</Text>
          <MaterialCommunityIcons
            name="arrow-right"
            size={iconScale(20)}
            color={theme.darkGreen}
          />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// ── Row button (My Entry / Past Challenges) ─────────────────────────

export function NavRow({
  icon,
  label,
  onPress,
}: {
  icon: Icon;
  label: string;
  onPress: () => void;
}) {
  const { theme, styles } = usePartStyles();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={styles.navRow}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <MaterialCommunityIcons name={icon} size={iconScale(22)} color={theme.darkGreen} />
      <Text style={styles.navLabel}>{label}</Text>
      <MaterialCommunityIcons
        name="chevron-right"
        size={iconScale(22)}
        color={theme.darkGreen}
      />
    </TouchableOpacity>
  );
}

// ── "You're invited!" (page 21 screen 3) ────────────────────────────

export function InvitedCard({
  challenge,
  onSelectReel,
  onMaybeLater,
}: {
  challenge: Challenge;
  onSelectReel: () => void;
  onMaybeLater: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = usePartStyles();
  const deadline = formatChallengeTime(challenge.entries_close_at);
  return (
    <View style={styles.invitedCard}>
      <View style={styles.laurel}>
        <LaurelBranch side="left" color={theme.goldBorder} />
        <MaterialCommunityIcons
          name="trophy"
          size={iconScale(56)}
          color={theme.goldBorder}
        />
        <LaurelBranch side="right" color={theme.goldBorder} />
      </View>
      <Text style={styles.invitedTitle} accessibilityRole="header">
        {t("wcYoureInvited")}
      </Text>
      <View style={styles.titleLine}>
        <View style={styles.rule} />
        <Text style={styles.invitedChallenge} numberOfLines={2}>
          {challenge.title || t("wcWeeklyChallenge")}
        </Text>
        <View style={styles.rule} />
      </View>
      <Text style={styles.invitedText}>
        {deadline
          ? t("wcInvitedSubmitBy", { time: deadline })
          : t("wcInviteCardText")}
      </Text>
      <View style={styles.rewardPill}>
        <MaterialCommunityIcons name="crown" size={iconScale(16)} color={theme.goldTextDark} />
        <Text style={styles.rewardText}>
          {challenge.reward_text ?? t("wcInvitedReward")}
        </Text>
      </View>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onSelectReel}
        style={styles.selectReel}
        accessibilityRole="button"
      >
        <Text style={styles.selectReelText}>{t("wcSelectReel")}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={onMaybeLater}
        style={styles.maybeLater}
        accessibilityRole="button"
      >
        <Text style={styles.maybeLaterText}>{t("wcMaybeLater")}</Text>
      </TouchableOpacity>
      <View style={styles.fullRule} />
      <Text style={styles.oneEntry}>{t("wcOneEntryPerPro")}</Text>
    </View>
  );
}

/** Leaves of one small laurel branch, bottom to top: [offsetX, offsetY, rotate]. */
const LAUREL_LEAVES: [number, number, number][] = [
  [1, 34, 5],
  [8, 20, -15],
  [16, 6, -35],
];

/** Small gold laurel branch beside the invitation trophy (client p21). */
function LaurelBranch({ side, color }: { side: "left" | "right"; color: string }) {
  const flip = side === "right";
  return (
    <View
      style={{ width: moderateWidthScale(34), height: moderateWidthScale(54) }}
      pointerEvents="none"
    >
      {LAUREL_LEAVES.map(([x, y, rot], i) => (
        <MaterialCommunityIcons
          key={i}
          name="leaf"
          size={iconScale(17)}
          color={color}
          style={{
            position: "absolute",
            top: moderateWidthScale(y),
            [flip ? "left" : "right"]: moderateWidthScale(x),
            // Right = the left leaf seen in a mirror: same turn, no flip
            transform: flip
              ? [{ rotate: `${rot}deg` }]
              : [{ scaleX: -1 }, { rotate: `${rot}deg` }],
          }}
        />
      ))}
    </View>
  );
}

// ── Plain message card (Invitations tab states) ─────────────────────

export function MessageCard({
  icon,
  title,
  text,
  actionLabel,
  onAction,
}: {
  icon: Icon;
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { theme, styles } = usePartStyles();
  return (
    <View style={styles.messageCard}>
      <View style={styles.messageIcon}>
        <MaterialCommunityIcons name={icon} size={iconScale(28)} color={theme.darkGreen} />
      </View>
      <Text style={styles.messageTitle}>{title}</Text>
      <Text style={styles.messageText}>{text}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onAction}
          style={styles.selectReel}
          accessibilityRole="button"
        >
          <Text style={styles.selectReelText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    tabs: {
      flexDirection: "row",
      padding: moderateWidthScale(4),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    tab: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      minHeight: 44,
      borderRadius: moderateWidthScale(10),
    },
    tabOn: { backgroundColor: theme.darkGreen },
    tabText: { fontSize: fontSize.size15, fontFamily: fonts.fontMedium, color: theme.darkGreen },
    tabTextOn: { color: theme.white, fontFamily: fonts.fontBold },
    tabBadge: {
      minWidth: moderateWidthScale(20),
      height: moderateWidthScale(20),
      borderRadius: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(5),
      backgroundColor: theme.goldenBuy,
      alignItems: "center",
      justifyContent: "center",
    },
    tabBadgeText: { fontSize: fontSize.size12, fontFamily: fonts.fontBold, color: theme.darkGreen },
    weekCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(16),
      borderRadius: moderateWidthScale(16),
    },
    weekPill: {
      alignSelf: "flex-start",
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(2),
      borderRadius: moderateWidthScale(6),
      backgroundColor: theme.goldenBuy,
      marginBottom: moderateHeightScale(6),
    },
    weekPillText: { fontSize: fontSize.size11, fontFamily: fonts.fontBold, color: theme.darkGreen },
    weekTitle: { fontSize: fontSize.size18, fontFamily: fonts.fontBold, color: theme.white },
    weekSub: {
      marginTop: moderateHeightScale(3),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.white70,
    },
    statusPill: {
      alignSelf: "flex-start",
      marginTop: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(12),
      // Light pill, dark text (client p29: olive card had poor contrast)
      backgroundColor: theme.mintTint,
    },
    statusPillText: { fontSize: fontSize.size12, fontFamily: fonts.fontBold, color: theme.darkGreen },
    inviteCard: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    inviteCardPending: { borderColor: theme.goldBorder, borderWidth: 1.5 },
    inviteTop: { flexDirection: "row", gap: moderateWidthScale(12) },
    inviteIcon: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.tileGoldCream,
      alignItems: "center",
      justifyContent: "center",
    },
    inviteTitle: { fontSize: fontSize.size16, fontFamily: fonts.fontBold, color: theme.darkGreen },
    inviteText: {
      marginTop: moderateHeightScale(3),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    inviteAction: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 44,
      marginTop: moderateHeightScale(10),
      paddingTop: moderateHeightScale(8),
      borderTopWidth: 1,
      borderTopColor: theme.borderLight,
    },
    inviteActionText: { fontSize: fontSize.size15, fontFamily: fonts.fontBold, color: theme.darkGreen },
    navRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: 52,
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    navLabel: { flex: 1, fontSize: fontSize.size15, fontFamily: fonts.fontBold, color: theme.darkGreen },
    invitedCard: {
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(18),
      paddingVertical: moderateHeightScale(22),
      borderRadius: moderateWidthScale(18),
      backgroundColor: theme.addOnCream,
      borderWidth: 1.5,
      borderColor: theme.goldBorder,
    },
    laurel: { flexDirection: "row", alignItems: "center" },
    invitedTitle: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    titleLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(6),
    },
    rule: { flex: 1, height: 1, backgroundColor: theme.goldBorder },
    invitedChallenge: {
      flexShrink: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    invitedText: {
      marginTop: moderateHeightScale(14),
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      textAlign: "center",
    },
    rewardPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      marginTop: moderateHeightScale(14),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(7),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.tileGoldCream,
    },
    rewardText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      fontStyle: "italic",
      color: theme.goldTextDark,
    },
    selectReel: {
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "center",
      minHeight: 50,
      marginTop: moderateHeightScale(18),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.darkGreen,
    },
    selectReelText: { fontSize: fontSize.size16, fontFamily: fonts.fontBold, color: theme.white },
    maybeLater: {
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "center",
      minHeight: 46,
      marginTop: moderateHeightScale(4),
    },
    maybeLaterText: { fontSize: fontSize.size15, fontFamily: fonts.fontBold, color: theme.darkGreen },
    fullRule: {
      alignSelf: "stretch",
      height: 1,
      backgroundColor: theme.borderLight,
      marginTop: moderateHeightScale(6),
    },
    oneEntry: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      fontStyle: "italic",
      color: theme.textMuted,
    },
    messageCard: {
      alignItems: "center",
      padding: moderateWidthScale(20),
      borderRadius: moderateWidthScale(18),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    messageIcon: {
      width: moderateWidthScale(58),
      height: moderateWidthScale(58),
      borderRadius: moderateWidthScale(29),
      backgroundColor: theme.lightGreen16,
      alignItems: "center",
      justifyContent: "center",
    },
    messageTitle: {
      marginTop: moderateHeightScale(12),
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    messageText: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      textAlign: "center",
    },
  });
