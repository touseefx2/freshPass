import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { moderateHeightScale, moderateWidthScale } from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { SegmentTabs } from "@/src/components/ambassador/parts";
import { MemberRow } from "@/src/components/ambassador/fanParts";
import {
  fetchFanFollowers,
  fetchFanFollowing,
} from "@/src/services/fanProfileService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import type { FanProfile } from "@/src/types/fanProfile";

type Tab = "followers" | "following";
const PER_PAGE = 20;

/** Own followers / members I follow (Phase 4 §6–7, Phase 9 §1). */
export default function FanConnectionsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === "following" ? "following" : "followers");

  const [rows, setRows] = useState<FanProfile[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const fetchPage = useCallback(
    (which: Tab, p: number) =>
      which === "following" ? fetchFanFollowing(p, PER_PAGE) : fetchFanFollowers(p, PER_PAGE),
    [],
  );

  const loadFirst = useCallback(
    async (which: Tab, mode: "initial" | "refresh") => {
      const request = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else {
        setLoading(true);
        setRows([]);
      }
      setError(false);
      try {
        const result = await fetchPage(which, 1);
        if (request !== requestRef.current) return;
        setRows(result.profiles);
        setPage(1);
        setLastPage(result.meta.last_page);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.error("Fan connections failed:", err);
        setError(true);
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    void loadFirst(tab, "initial");
  }, [loadFirst, tab]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || loading || page >= lastPage) return;
    const request = requestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchPage(tab, next);
      if (request !== requestRef.current) return;
      setRows((prev) => {
        const seen = new Set(prev.map((r) => r.user_id));
        return [...prev, ...result.profiles.filter((r) => !seen.has(r.user_id))];
      });
      setPage(next);
      setLastPage(result.meta.last_page);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Fan connections next page failed:", err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [fetchPage, lastPage, loading, page, tab]);

  const openProfile = useCallback(
    (profile: FanProfile) => {
      if (!profile.username) return;
      router.push({
        pathname: "/(main)/fanProfile/u/[username]",
        params: { username: profile.username },
      } as any);
    },
    [router],
  );

  const renderEmpty = () => {
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("fanLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void loadFirst(tab, "initial")}
        />
      );
    }
    return (
      <ClassStateView
        icon="people-outline"
        title={tab === "followers" ? t("fanNoFollowersTitle") : t("fanNoFollowingTitle")}
        message={tab === "followers" ? t("fanNoFollowersText") : t("fanNoFollowingText")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("fanConnectionsTitle")} />
      <SegmentTabs<Tab>
        tabs={[
          { key: "followers", label: t("fanStatFollowers") },
          { key: "following", label: t("fanStatFollowing") },
        ]}
        value={tab}
        onChange={setTab}
        style={styles.tabs}
      />
      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.user_id)}
        renderItem={({ item }) => (
          <MemberRow
            profile={item}
            // Private profiles 404 for others, so they are not tappable
            onPress={item.username && item.is_public ? () => openProfile(item) : undefined}
          />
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadFirst(tab, "refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    tabs: {
      marginHorizontal: moderateWidthScale(16),
      marginTop: moderateHeightScale(14),
      marginBottom: moderateHeightScale(6),
    },
    list: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(10),
    },
    separator: {
      height: moderateHeightScale(10),
    },
    footer: {
      paddingVertical: moderateHeightScale(16),
    },
  });
