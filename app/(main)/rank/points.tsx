import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { FlowCard } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { StatusPill, type CommunityIcon } from "@/src/components/ambassador/parts";
import { fetchPointsHistory } from "@/src/services/rankService";
import { isRequestCanceled } from "@/src/services/api";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import { formatPoints, formatRankDate } from "@/src/utils/rankFormat";
import type { PointsEntry } from "@/src/types/rank";

const PER_PAGE = 20;

/** Icons for the activity types in the Phase 3 guide; unknown ones get a star. */
const ACTIVITY_ICON: Record<string, CommunityIcon> = {
  book_appointment: "calendar-check-outline",
  complete_service: "content-cut",
  like_reels: "heart-outline",
  save_reel: "bookmark-outline",
  follow_pro: "account-plus-outline",
  verified_review: "star-outline",
  featured_in_reel: "movie-star-outline",
  invite_pro: "account-multiple-plus-outline",
  subscribe_to_membership: "card-account-details-star-outline",
  marketplace_purchase: "shopping-outline",
  weekly_challenge_vote: "trophy-outline",
  manual_adjustment: "tune-variant",
};

/** Rank points ledger (GET /api/rank/points), newest first. */
export default function RankPointsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;

  const [entries, setEntries] = useState<PointsEntry[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const loadFirstPage = useCallback(
    async (mode: "initial" | "refresh") => {
      const request = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(false);
      try {
        const result = await fetchPointsHistory(1, PER_PAGE);
        if (request !== requestRef.current) return;
        setEntries(result.entries);
        setPage(result.meta.current_page || 1);
        setLastPage(result.meta.last_page || 1);
        setLoaded(true);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.error("Points history failed:", err);
        if (entriesRef.current.length > 0) {
          showBannerRef.current(
            t("rankPointsLoadError"),
            (err as Error)?.message || t("somethingWentWrong"),
            "error",
          );
        } else {
          setError(true);
        }
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [t],
  );

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || loading || !loaded || page >= lastPage) return;
    const request = requestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const result = await fetchPointsHistory(nextPage, PER_PAGE);
      if (request !== requestRef.current) return;
      setEntries((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...result.entries.filter((e) => !seen.has(e.id))];
      });
      setPage(nextPage);
      setLastPage(result.meta.last_page || nextPage);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Points next page failed:", err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [lastPage, loaded, loading, page]);

  useEffect(() => {
    void loadFirstPage("initial");
  }, [loadFirstPage]);

  const renderEmpty = () => {
    if (!loaded && loading) return <ClassStateView loading message={t("loading")} />;
    if (error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("rankPointsLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void loadFirstPage("initial")}
        />
      );
    }
    return (
      <ClassStateView
        icon="star-outline"
        title={t("rankPointsEmptyTitle")}
        message={t("rankPointsEmptyText")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("rankPointsHistory")} />
      <FlatList
        data={entries}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <PointsRow entry={item} styles={styles} theme={theme} />}
        ListEmptyComponent={renderEmpty}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color={theme.darkGreen} />
            </View>
          ) : null
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + moderateHeightScale(24) },
        ]}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadFirstPage("refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

function PointsRow({
  entry,
  styles,
  theme,
}: {
  entry: PointsEntry;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const reversed = entry.status === "reversed";
  const pending = entry.status === "pending";
  const negative = entry.points < 0;
  const date = formatRankDate(
    reversed ? entry.reversed_at ?? entry.created_at : entry.confirmed_at ?? entry.created_at,
  );
  const amount = `${negative ? "−" : "+"}${formatPoints(Math.abs(entry.points))}`;
  const statusLabel = reversed
    ? t("rankEntryReversed")
    : pending
      ? t("rankEntryPending")
      : null;

  return (
    <FlowCard style={styles.card}>
      <View
        style={styles.row}
        accessible
        accessibilityLabel={[
          entry.activity_label,
          t("rankPointsCount", { points: amount }),
          statusLabel,
          date,
        ]
          .filter(Boolean)
          .join(", ")}
      >
        <View style={[styles.icon, reversed && styles.iconMuted]}>
          <MaterialCommunityIcons
            name={ACTIVITY_ICON[entry.activity_type] ?? "star-four-points-outline"}
            size={iconScale(20)}
            color={reversed ? theme.lightGreen : theme.buttonBack}
          />
        </View>
        <View style={styles.body}>
          <Text style={[styles.title, reversed && styles.struck]} numberOfLines={2}>
            {entry.activity_label}
          </Text>
          <View style={styles.metaRow}>
            {date ? <Text style={styles.meta}>{date}</Text> : null}
            {pending ? (
              <StatusPill label={t("rankEntryPending")} tone="pending" icon="clock-outline" />
            ) : reversed ? (
              <StatusPill label={t("rankEntryReversed")} tone="danger" icon="undo-variant" />
            ) : null}
          </View>
        </View>
        <Text
          style={[
            styles.amount,
            negative ? styles.amountMinus : styles.amountPlus,
            pending && styles.amountPending,
            reversed && styles.struck,
            reversed && styles.amountMuted,
          ]}
        >
          {amount}
        </Text>
      </View>
    </FlowCard>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    listContent: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    separator: {
      height: moderateHeightScale(10),
    },
    footerLoader: {
      paddingVertical: moderateHeightScale(16),
    },
    card: {
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    icon: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(20),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
    },
    iconMuted: {
      backgroundColor: theme.lightGreen07,
    },
    body: {
      flex: 1,
      gap: moderateHeightScale(4),
    },
    title: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    struck: {
      textDecorationLine: "line-through",
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
    },
    meta: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    amount: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      fontVariant: ["tabular-nums"],
    },
    amountPlus: {
      color: theme.successGreen,
    },
    amountMinus: {
      color: theme.red,
    },
    amountPending: {
      color: theme.orangeBrownText,
    },
    amountMuted: {
      color: theme.lightGreen,
    },
  });
