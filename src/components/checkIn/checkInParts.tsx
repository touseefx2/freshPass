import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import {
  fetchSalonTimeZone,
  type WaitingGuest,
} from "@/src/services/checkInService";
import { resolveStaffBusinessId } from "@/src/services/staffBusinessService";

/** Small shared pieces of the client's "Final Screens" check-in design. */
const createStyles = (theme: Theme) =>
  StyleSheet.create({
    choiceRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderLight,
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
      minHeight: moderateHeightScale(64),
    },
    choiceText: { flex: 1, gap: moderateHeightScale(4) },
    choiceTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    choiceSub: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    note: {
      backgroundColor: theme.orangeBrown30,
      borderRadius: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      gap: moderateHeightScale(3),
    },
    noteTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
    noteText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.orangeBrownText,
    },
    bar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: theme.orangeBrown30,
      borderRadius: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(6),
      minHeight: moderateHeightScale(30),
    },
    barLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
    barRight: { flexDirection: "row", alignItems: "center", gap: 2 },
    guestCard: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderLight,
      padding: moderateWidthScale(14),
      gap: moderateHeightScale(6),
    },
    guestName: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    guestSub: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    guestBottom: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(10),
      marginTop: moderateHeightScale(4),
    },
    chip: {
      alignSelf: "flex-start",
      backgroundColor: theme.orangeBrown30,
      borderRadius: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(3),
      flexShrink: 1,
    },
    chipText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.orangeBrownText,
    },
    takeButton: {
      backgroundColor: theme.selectCard,
      borderRadius: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(16),
      minHeight: moderateHeightScale(40),
      alignItems: "center",
      justifyContent: "center",
    },
    takeText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    guestLinks: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(18),
      marginTop: moderateHeightScale(2),
    },
    linkText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textDecorationLine: "underline",
    },
    linkDanger: { color: theme.red },
  });

function useCheckInStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

/** "9:20 AM" from an ISO time; "" when it can't be read. */
/** Salon's time zone for the signed-in owner / staff; null until known. */
export function useSalonTimeZone(): string | null {
  const storeBusinessId = useAppSelector((state) => state.user.business_id);
  const [timeZone, setTimeZone] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    resolveStaffBusinessId(storeBusinessId)
      .then((id) => (id ? fetchSalonTimeZone(id) : null))
      .then((zone) => {
        if (alive && zone) setTimeZone(zone);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [storeBusinessId]);
  return timeZone;
}

/** ISO time → "9:20 AM" on the salon's clock (phone clock if zone unknown). */
export function formatClock(
  iso: string | null | undefined,
  timeZone?: string | null,
): string {
  if (!iso) return "";
  const d = dayjs(iso);
  if (!d.isValid()) return "";
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(d.toDate());
    } catch {
      // Engine can't format other zones: fall through to the phone clock.
    }
  }
  return d.format("h:mm A");
}

/** "14:30" → "2:30 PM" */
export function format24h(time: string): string {
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

/** White card with a title, a grey line and a chevron (Walk-In / Booked rows). */
export function ChoiceRow({
  title,
  subtitle,
  onPress,
  style,
}: {
  title: string;
  subtitle?: string | null;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme, styles } = useCheckInStyles();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={[styles.choiceRow, style]}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
    >
      <View style={styles.choiceText}>
        <Text style={styles.choiceTitle} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.choiceSub} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <MaterialIcons
        name="chevron-right"
        size={moderateWidthScale(24)}
        color={theme.darkGreen}
      />
    </TouchableOpacity>
  );
}

/** Tan note with a bold first line (client design). */
export function TanNote({
  title,
  text,
  style,
}: {
  title: string;
  text?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useCheckInStyles();
  return (
    <View style={[styles.note, style]}>
      <Text style={styles.noteTitle}>{title}</Text>
      {text ? <Text style={styles.noteText}>{text}</Text> : null}
    </View>
  );
}

/** "Checked-in list · N waiting ›" strip under the calendar date. */
export function CheckedInBar({
  count,
  onPress,
}: {
  count: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useCheckInStyles();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={styles.bar}
      accessibilityRole="button"
      accessibilityLabel={`${t("clBar")}, ${t("clWaiting", { count })}`}
      hitSlop={{ top: 6, bottom: 6, left: 0, right: 0 }}
    >
      <Text style={styles.barLabel}>{t("clBar")}</Text>
      <View style={styles.barRight}>
        <Text style={styles.barLabel}>{t("clWaiting", { count })}</Text>
        <MaterialIcons
          name="chevron-right"
          size={moderateWidthScale(16)}
          color={theme.orangeBrownText}
        />
      </View>
    </TouchableOpacity>
  );
}

/** One waiting guest in the Checked-in list. */
export function WaitingGuestCard({
  guest,
  taking,
  onTake,
  onCustomerLeft,
  onAssign,
}: {
  guest: WaitingGuest;
  taking: boolean;
  onTake: () => void;
  onCustomerLeft: () => void;
  /** Owner only: assign or reassign a pro */
  onAssign: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useCheckInStyles();
  const arrived = guest.arrivedTime;
  const sub = [guest.serviceNames, arrived ? t("clArrived", { time: arrived }) : null]
    .filter(Boolean)
    .join("  ·  ");
  const chip =
    guest.preference === "anyone" || !guest.staffName
      ? t("wiAnyone")
      : t("clRequested", { name: guest.staffName });
  return (
    <View style={styles.guestCard}>
      <Text style={styles.guestName} numberOfLines={1}>
        {guest.name}
      </Text>
      {sub ? (
        <Text style={styles.guestSub} numberOfLines={2}>
          {sub}
        </Text>
      ) : null}
      <View style={styles.guestBottom}>
        <View style={styles.chip}>
          <Text style={styles.chipText} numberOfLines={1}>
            {chip}
          </Text>
        </View>
        {guest.canTakeClient ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onTake}
            disabled={taking}
            style={styles.takeButton}
            accessibilityRole="button"
            accessibilityLabel={`${t("clTakeClient")}, ${guest.name}`}
          >
            {taking ? (
              <ActivityIndicator color={theme.white} />
            ) : (
              <Text style={styles.takeText}>{t("clTakeClient")}</Text>
            )}
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.guestLinks}>
        {guest.canAssignPro ? (
          <TouchableOpacity
            onPress={onAssign}
            disabled={taking}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
            accessibilityRole="button"
          >
            <Text style={styles.linkText}>
              {guest.staffId != null ? t("clReassign") : t("clAssign")}
            </Text>
          </TouchableOpacity>
        ) : null}
        {guest.canMarkCustomerLeft ? (
          <TouchableOpacity
            onPress={onCustomerLeft}
            disabled={taking}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
            accessibilityRole="button"
          >
            <Text style={[styles.linkText, styles.linkDanger]}>
              {t("clCustomerLeft")}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}
