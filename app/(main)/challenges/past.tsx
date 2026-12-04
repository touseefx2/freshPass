import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { FlowCard } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { formatCount } from "@/src/components/ambassador/parts";
import { setGuestModeModalVisible } from "@/src/state/slices/generalSlice";
import { fetchPastChallenges } from "@/src/services/challengeService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { formatChallengeDay } from "@/src/utils/challengeFormat";
import type { Challenge } from "@/src/types/challenge";

const PER_PAGE = 10;

/** Completed Weekly Challenges, newest first (Phase 6 §7). */
export default function PastChallengesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const isGuest = useAppSelector((s) => s.user.isGuest);
  const hasToken = useAppSelector((s) => !!s.user.accessToken);
  const signedIn = hasToken && !isGuest;

  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  // A page-1 load is running: loadMore waits
  const firstLoadRef = useRef(false);

  const loadFirst = useCallback(
    async (mode: "initial" | "refresh") => {
      if (!signedIn) {
        setLoading(false);
        return;
      }
      const request = ++requestRef.current;
      firstLoadRef.current = true;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(false);
      try {
        const result = await fetchPastChallenges(1, PER_PAGE);
        if (request !== requestRef.current) return;
        setChallenges(result.challenges);
        setPage(1);
        setLastPage(result.pagination.last_page);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.error("Past challenges failed:", err);
        setError(true);
      } finally {
        if (request === requestRef.current) {
          firstLoadRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [signedIn],
  );

  useEffect(() => {
    void loadFirst("initial");
  }, [loadFirst]);

  const loadMore = useCallback(async () => {
    if (
      !signedIn ||
      loadingMoreRef.current ||
      firstLoadRef.current ||
      loading ||
      page >= lastPage
    )
      return;
    const request = requestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchPastChallenges(next, PER_PAGE);
      if (request !== requestRef.current) return;
      setChallenges((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...result.challenges.filter((c) => !seen.has(c.id))];
      });
      setPage(next);
      setLastPage(result.pagination.last_page);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Past challenges next page failed:", err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [lastPage, loading, page, signedIn]);

  const openChallenge = useCallback(
    (challenge: Challenge) => {
      router.push({
        pathname: "/(main)/challenges/[id]",
        params: { id: String(challenge.id) },
      } as any);
    },
    [router],
  );

  if (!signedIn) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("wcPastTitle")} />
        <ClassStateView
          icon="trophy-outline"
          title={t("wcGuestTitle")}
          message={t("wcGuestText")}
          actionLabel={t("signIn")}
          actionIcon="log-in-outline"
          onAction={() => dispatch(setGuestModeModalVisible(true))}
        />
      </View>
    );
  }

  const renderEmpty = () => {
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("wcPastLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void loadFirst("initial")}
        />
      );
    }
    return (
      <ClassStateView
        icon="trophy-outline"
        title={t("wcPastEmptyTitle")}
        message={t("wcPastEmptyText")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("wcPastTitle")} />
      <FlatList
        data={challenges}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <PastRow challenge={item} styles={styles} theme={theme} onPress={openChallenge} />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator style={styles.footer} size="small" color={theme.darkGreen} />
          ) : null
        }
        contentContainerStyle={[
          styles.list,
          { paddingBottom: insets.bottom + moderateHeightScale(24) },
        ]}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadFirst("refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

function PastRow({
  challenge,
  styles,
  theme,
  onPress,
}: {
  challenge: Challenge;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
  onPress: (challenge: Challenge) => void;
}) {
  const { t } = useTranslation();
  const day = formatChallengeDay(challenge.week_start_date);
  const week =
    challenge.week_number != null
      ? t("wcWeekNumber", { n: challenge.week_number })
      : null;
  const meta = [week, day ? t("wcStartedOn", { date: day }) : null]
    .filter(Boolean)
    .join(" · ");
  const entries = t("wcEntriesCount", {
    count: challenge.entries_count,
    value: formatCount(challenge.entries_count),
  });
  const votes = t("wcVotesCount", {
    count: challenge.votes_count,
    value: formatCount(challenge.votes_count),
  });
  const title = challenge.title || t("wcTitle");

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => onPress(challenge)}
      accessibilityRole="button"
      accessibilityLabel={[title, meta, entries, votes].filter(Boolean).join(", ")}
      accessibilityHint={t("wcOpenPastHint")}
    >
      <FlowCard style={styles.card}>
        <View style={styles.row}>
          <View style={styles.icon}>
            <MaterialCommunityIcons
              name="trophy-outline"
              size={iconScale(20)}
              color={theme.goldTextDark}
            />
          </View>
          <View style={styles.body}>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            {meta ? (
              <Text style={styles.meta} numberOfLines={1}>
                {meta}
              </Text>
            ) : null}
            <Text style={styles.counts} numberOfLines={1}>
              {`${entries} · ${votes}`}
            </Text>
          </View>
          <MaterialCommunityIcons
            name="chevron-right"
            size={iconScale(22)}
            color={theme.lightGreen}
          />
        </View>
      </FlowCard>
    </TouchableOpacity>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    list: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    separator: {
      height: moderateHeightScale(10),
    },
    footer: {
      paddingVertical: moderateHeightScale(16),
    },
    card: {
      minHeight: heightScale(64),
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
      width: moderateWidthScale(42),
      height: moderateWidthScale(42),
      borderRadius: moderateWidthScale(21),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    body: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    title: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    meta: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    counts: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
  });
