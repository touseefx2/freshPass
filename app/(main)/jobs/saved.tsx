import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import MarketplaceEmptyState from "@/src/components/marketplace/MarketplaceEmptyState";
import FindJobCard from "@/src/components/jobs/findJobs/FindJobCard";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  fetchSavedJobPosts,
  subscribeToJobSavedChanges,
} from "@/src/services/jobService";
import { useJobSaveToggle } from "@/src/hooks/useJobSaveToggle";
import type { JobPost } from "@/src/types/jobs";
import { getJobErrorMessage, hasMoreJobPages } from "@/src/utils/jobHelpers";

/**
 * Saved Jobs (backend guide 12-09): most recently saved first. Closed or
 * expired posts stay, shown as no longer open (View Job off); unsaving
 * takes the card out of this list.
 */

const PER_PAGE = 20;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    listContent: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    separator: { height: moderateHeightScale(14) },
    loader: { flex: 1, alignItems: "center", justifyContent: "center" },
    footer: { paddingVertical: moderateHeightScale(20), alignItems: "center" },
  });

export default function SavedJobsScreen() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;

  const [posts, setPosts] = useState<JobPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const requestRef = useRef(0);
  const pageRef = useRef(1);
  const loadingMoreRef = useRef(false);
  const postsRef = useRef(posts);
  postsRef.current = posts;

  const loadFirstPage = useCallback(
    async (mode: "initial" | "refresh") => {
      const request = ++requestRef.current;
      loadingMoreRef.current = false;
      setLoadingMore(false);
      if (mode === "initial") setLoading(true);
      setError(null);
      try {
        const { posts: rows, meta } = await fetchSavedJobPosts({
          page: 1,
          per_page: PER_PAGE,
        });
        if (request !== requestRef.current) return;
        pageRef.current = 1;
        setPosts(rows);
        setHasMore(hasMoreJobPages(meta));
      } catch (err) {
        if (request !== requestRef.current) return;
        const message = getJobErrorMessage(err, t("somethingWentWrong"));
        if (postsRef.current.length > 0) {
          showBannerRef.current(t("findJobsSavedLoadFailed"), message, "error");
        } else {
          setError(message);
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

  useEffect(() => {
    void loadFirstPage("initial");
  }, [loadFirstPage]);

  const loadNextPage = useCallback(async () => {
    if (loading || !hasMore || loadingMoreRef.current) return;
    const request = requestRef.current;
    const nextPage = pageRef.current + 1;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const { posts: rows, meta } = await fetchSavedJobPosts({
        page: nextPage,
        per_page: PER_PAGE,
      });
      if (request !== requestRef.current) return;
      pageRef.current = nextPage;
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...rows.filter((p) => !seen.has(p.id))];
      });
      setHasMore(hasMoreJobPages(meta));
    } catch {
      // Keep what is loaded; scrolling again retries
    } finally {
      if (request === requestRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [hasMore, loading]);

  // Unsaved (here or elsewhere) → out of the list; saved elsewhere → reload
  useEffect(
    () =>
      subscribeToJobSavedChanges((postId, isSaved) => {
        if (!isSaved) {
          setPosts((prev) => prev.filter((p) => p.id !== postId));
        } else if (!postsRef.current.some((p) => p.id === postId)) {
          void loadFirstPage("refresh");
        }
      }),
    [loadFirstPage],
  );

  const { toggleSave, savingIds } = useJobSaveToggle();

  const openJob = useCallback(
    (post: JobPost) => {
      router.push({
        pathname: "/(main)/jobs/detail" as any,
        params: { id: String(post.id) },
      });
    },
    [router],
  );

  const renderItem = useCallback(
    ({ item }: { item: JobPost }) => (
      <FindJobCard
        post={item}
        onView={openJob}
        onToggleSave={(p) => void toggleSave(p)}
        saving={!!savingIds[item.id]}
      />
    ),
    [openJob, savingIds, toggleSave],
  );

  const Separator = useCallback(
    () => <View style={styles.separator} />,
    [styles.separator],
  );

  const renderEmpty = () => {
    if (error) {
      return (
        <MarketplaceEmptyState
          icon="wifi-off"
          title={t("findJobsSavedLoadFailed")}
          message={error}
          actionLabel={t("retry")}
          onAction={() => void loadFirstPage("initial")}
        />
      );
    }
    return (
      <MarketplaceEmptyState
        icon="bookmark-outline"
        title={t("findJobsSavedEmptyTitle")}
        message={t("findJobsSavedEmptyMessage")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("findJobsSavedJobs")} />
      {loading && posts.length === 0 ? (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={theme.darkGreen} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          ItemSeparatorComponent={Separator}
          ListEmptyComponent={renderEmpty()}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footer}>
                <ActivityIndicator color={theme.darkGreen} />
              </View>
            ) : null
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: moderateHeightScale(32) + insets.bottom },
          ]}
          onEndReached={() => void loadNextPage()}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadFirstPage("refresh");
              }}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}
