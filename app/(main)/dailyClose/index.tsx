import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { FlowTitle, InfoNote } from "@/src/components/reelFlow/flowParts";
import FlowFooter from "@/src/components/reelFlow/flowFooter";
import FlowButton from "@/src/components/reelFlow/flowButton";
import {
  formatClock,
  useSalonTimeZone,
} from "@/src/components/checkIn/checkInParts";
import { salonNow } from "@/src/utils/salonTimezone";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  confirmDay,
  fetchDailyClose,
  type DailyClose,
  type DailyCloseRow,
} from "@/src/services/checkInService";

/**
 * Owner · Daily Close (client "Final Screens" 12): today's checked-in
 * walk-ins and booked clients together, who served each one, and open visits
 * flagged. Confirm Day records who confirmed and when; it never marks an open
 * visit completed or paid.
 */
const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: theme.background },
    content: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(18),
      paddingBottom: moderateHeightScale(28),
      gap: moderateHeightScale(14),
    },
    list: { gap: moderateHeightScale(12) },
    row: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderLight,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      gap: moderateHeightScale(5),
    },
    name: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sub: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    chip: {
      alignSelf: "flex-start",
      borderRadius: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(3),
      marginTop: moderateHeightScale(2),
    },
    chipGood: { backgroundColor: theme.apptMintBg },
    chipWarn: { backgroundColor: theme.orangeBrown30 },
    chipText: { fontSize: fontSize.size12, fontFamily: fonts.fontMedium },
    chipTextGood: { color: theme.darkGreen },
    chipTextWarn: { color: theme.orangeBrownText },
    note: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    loading: { paddingVertical: moderateHeightScale(32) },
  });

export default function DailyCloseScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { showBanner } = useNotificationContext();
  const ownerName = useAppSelector((state) => state.user.name) ?? "";

  // The server picks the salon's today; the header shows its date.
  const salonTz = useSalonTimeZone();
  const today = salonNow(null, salonTz).today;
  const requestRef = useRef(0);
  const [day, setDay] = useState<DailyClose | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const confirmingRef = useRef(false);

  const load = useCallback(
    async (mode: "first" | "refresh" = "first") => {
      const requestId = ++requestRef.current;
      if (mode === "first") setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const result = await fetchDailyClose();
        if (requestId === requestRef.current) setDay(result);
      } catch (e) {
        if (requestId === requestRef.current) {
          setError((e as Error)?.message || t("dcLoadError"));
        }
      } finally {
        if (requestId === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [t],
  );

  useFocusEffect(
    useCallback(() => {
      void load(day ? "refresh" : "first");
      // Reload on every visit; `day` only decides the spinner.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load]),
  );

  const onConfirm = async () => {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    setConfirming(true);
    try {
      // POST returns the day, now confirmed.
      setDay(await confirmDay(day?.date || today.format("YYYY-MM-DD")));
      showBanner(t("dcConfirmDoneTitle"), t("dcConfirmDone"), "success", 2500);
    } catch (e) {
      showBanner(t("apiFailed"), (e as Error)?.message || t("dcConfirmError"), "error", 3000);
    } finally {
      confirmingRef.current = false;
      setConfirming(false);
    }
  };

  const subLine = (row: DailyCloseRow) => {
    if (row.isWaiting) {
      return row.proName
        ? t("dcRequestedWaiting", { name: row.proName })
        : t("dcWaiting");
    }
    if (row.state === "open") {
      // Arrived / in service, not checked out yet
      return row.proName
        ? row.serviceNames
          ? t("dcWithPro", { service: row.serviceNames, name: row.proName })
          : row.proName
        : row.serviceNames || null;
    }
    if (row.proName) {
      return row.serviceNames
        ? t("dcServedBy", { service: row.serviceNames, name: row.proName })
        : t("dcServedByOnly", { name: row.proName });
    }
    return row.serviceNames || null;
  };

  const chipLabel = (row: DailyCloseRow) => {
    if (row.state === "open") return t("dcNeedsReview");
    const paid = row.state === "paid";
    if (row.kind === "walk_in") return paid ? t("dcWalkInPaid") : t("dcWalkInUnpaid");
    return paid ? t("dcApptPaid") : t("dcApptUnpaid");
  };

  const confirmedLine =
    day?.confirmedAt != null
      ? t("dcConfirmed", {
          name: day.confirmedBy || ownerName,
          time: formatClock(day.confirmedAt, salonTz),
        })
      : null;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <StackHeader title={t("dcTitle")} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("refresh")}
            tintColor={theme.darkGreen}
          />
        }
      >
        <FlowTitle
          title={t("dcHeading")}
          subtitle={(day?.date ? dayjs(day.date) : today).format("ddd, MMM D, YYYY")}
        />
        {loading ? (
          <ActivityIndicator style={styles.loading} color={theme.darkGreen} />
        ) : error ? (
          <>
            <InfoNote tone="error" icon="error-outline" text={error} />
            <FlowButton variant="text" label={t("retry")} onPress={() => void load()} />
          </>
        ) : (
          <>
            {day && day.rows.length > 0 ? (
              <View style={styles.list}>
                {day.rows.map((row) => {
                  const good = row.state === "paid" && !row.needsReview;
                  const sub = subLine(row);
                  return (
                    <View key={row.id} style={styles.row}>
                      <Text style={styles.name} numberOfLines={1}>
                        {row.name || t("customer")}
                      </Text>
                      {sub ? (
                        <Text style={styles.sub} numberOfLines={2}>
                          {sub}
                        </Text>
                      ) : null}
                      <View
                        style={[styles.chip, good ? styles.chipGood : styles.chipWarn]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            good ? styles.chipTextGood : styles.chipTextWarn,
                          ]}
                        >
                          {chipLabel(row)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <InfoNote icon="event-available" text={t("dcEmpty")} />
            )}
            <Text style={styles.note}>{t("dcNote")}</Text>
            {confirmedLine ? (
              <InfoNote icon="verified" text={confirmedLine} />
            ) : null}
          </>
        )}
      </ScrollView>
      {!loading && !error ? (
        <FlowFooter
          primary={{
            label: t("dcConfirm"),
            onPress: () => void onConfirm(),
            loading: confirming,
            disabled: confirming,
          }}
        />
      ) : null}
    </View>
  );
}
