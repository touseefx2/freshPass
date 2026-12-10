import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { FlowTitle, InfoNote } from "@/src/components/reelFlow/flowParts";
import FlowButton from "@/src/components/reelFlow/flowButton";
import {
  ChoiceRow,
  TanNote,
  format24h,
} from "@/src/components/checkIn/checkInParts";
import {
  fetchTodayBookings,
  type TodayBooking,
} from "@/src/services/checkInService";

/**
 * Appointment → Booked (client "Final Screens" 03): today's bookings that
 * can still be checked in. A row opens Appointment Details, where the pro
 * checks the service, pro and time, then taps Check In Client.
 */
const SEARCH_DEBOUNCE_MS = 300;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: theme.background },
    content: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(18),
      paddingBottom: moderateHeightScale(28),
      gap: moderateHeightScale(16),
    },
    search: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderLight,
      paddingHorizontal: moderateWidthScale(14),
      minHeight: moderateHeightScale(48),
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    sectionLabel: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginTop: moderateHeightScale(4),
    },
    list: { gap: moderateHeightScale(12) },
    loading: { paddingVertical: moderateHeightScale(24) },
  });

export default function BookedCheckInScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<TodayBooking[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);
  const queryRef = useRef("");
  queryRef.current = query;

  const load = useCallback(
    async (text: string, mode: "first" | "refresh" | "quiet" = "first") => {
      const requestId = ++requestRef.current;
      if (mode === "first") setLoading(true);
      if (mode === "refresh") setRefreshing(true);
      setError(null);
      try {
        const list = await fetchTodayBookings(text);
        if (requestId !== requestRef.current) return;
        setRows(list);
      } catch (e) {
        if (requestId !== requestRef.current) return;
        setError((e as Error)?.message || t("ciLoadError"));
      } finally {
        if (requestId === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [t],
  );

  useEffect(() => {
    const timer = setTimeout(() => void load(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, load]);

  // Back from a check-in: that booking leaves the list.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void load(queryRef.current, "quiet");
    }, [load]),
  );

  const openBooking = (row: TodayBooking) => {
    router.push({
      pathname: "/(main)/bookingDetailsById",
      params: { bookingId: String(row.id) },
    });
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <StackHeader title={t("ciBooked")} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(query, "refresh")}
            tintColor={theme.darkGreen}
          />
        }
      >
        <FlowTitle title={t("ciFindTitle")} subtitle={t("ciFindSubtitle")} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("ciSearchPlaceholder")}
          placeholderTextColor={theme.lightGreen5}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel={t("ciSearchPlaceholder")}
          style={styles.search}
        />
        <Text style={styles.sectionLabel}>{t("ciToday")}</Text>
        {loading ? (
          <ActivityIndicator style={styles.loading} color={theme.darkGreen} />
        ) : error ? (
          <>
            <InfoNote tone="error" icon="error-outline" text={error} />
            <FlowButton
              variant="text"
              label={t("retry")}
              onPress={() => void load(query)}
            />
          </>
        ) : !rows || rows.length === 0 ? (
          <InfoNote
            icon="event-available"
            text={
              query.trim()
                ? t("ciNoMatch", { query: query.trim() })
                : t("ciNoBookings")
            }
          />
        ) : (
          <View style={styles.list}>
            {rows.map((row) => (
              <ChoiceRow
                key={row.id}
                title={row.customerName || t("customer")}
                subtitle={[
                  row.time ? format24h(row.time) : null,
                  row.serviceNames || null,
                  row.staffName || null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onPress={() => openBooking(row)}
              />
            ))}
          </View>
        )}
        <TanNote title={t("ciKeepsBooking")} />
      </ScrollView>
    </View>
  );
}
