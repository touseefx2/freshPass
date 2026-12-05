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
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { SegmentTabs } from "@/src/components/ambassador/parts";
import { InfoNote } from "@/src/components/reelFlow/flowParts";
import SubmissionCard, {
  canPreviewSubmission,
} from "@/src/components/ambassador/SubmissionCard";
import AcceptSubmissionSheet from "@/src/components/ambassador/AcceptSubmissionSheet";
import DeclineSubmissionSheet from "@/src/components/ambassador/DeclineSubmissionSheet";
import LocalVideoPreviewModal from "@/src/components/localVideoPreviewModal";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { fetchReceivedSharedReels } from "@/src/services/sharedReelService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import type { SharedReel, SharedReelStatus } from "@/src/types/sharedReel";

const PER_PAGE = 20;
const TABS: SharedReelStatus[] = ["pending", "accepted", "declined", "expired"];

type LoadError = "forbidden" | "failed" | null;

/** Member videos sent to this pro (backend Phase 5 B4–B6). Business owners only. */
export default function CustomerSubmissionsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const params = useLocalSearchParams<{ status?: string }>();

  const isGuest = useAppSelector((s) => s.user.isGuest);
  const accessToken = useAppSelector((s) => s.user.accessToken);
  const userRole = useAppSelector((s) => s.user.userRole);
  // Pro side only: owners in business mode (staff and customers never call it)
  const canLoad = !isGuest && !!accessToken && userRole === "business";

  const [tab, setTab] = useState<SharedReelStatus>(
    TABS.includes(params.status as SharedReelStatus)
      ? (params.status as SharedReelStatus)
      : "pending",
  );
  // A push / notification tap while this screen is open
  useEffect(() => {
    if (TABS.includes(params.status as SharedReelStatus)) {
      setTab(params.status as SharedReelStatus);
    }
  }, [params.status]);

  const [rows, setRows] = useState<SharedReel[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  // A page-1 load (initial, refresh or quiet) is running: loadMore waits
  const firstLoadRef = useRef(false);
  const focusedOnceRef = useRef(false);
  // Read by the focus refresh, so a tab change does not re-run it
  const tabRef = useRef(tab);
  const rowCountRef = useRef(0);
  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);
  useEffect(() => {
    rowCountRef.current = rows.length;
  }, [rows.length]);

  // "Pending (n)" on the tab: total waiting videos (pagination.total)
  const [pendingTotal, setPendingTotal] = useState<number | null>(null);
  const countRequestRef = useRef(0);
  const refreshPendingTotal = useCallback(async () => {
    if (!canLoad) return;
    const request = ++countRequestRef.current;
    try {
      const result = await fetchReceivedSharedReels("pending", 1, 1);
      if (request === countRequestRef.current) setPendingTotal(result.meta.total);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Pending submissions count failed:", err);
    }
  }, [canLoad]);

  const [previewUri, setPreviewUri] = useState<string | null>(null);
  // Target stays set while a sheet animates closed, so its text does not flash
  const [acceptTarget, setAcceptTarget] = useState<SharedReel | null>(null);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [declineTarget, setDeclineTarget] = useState<SharedReel | null>(null);
  const [declineOpen, setDeclineOpen] = useState(false);

  const openAccept = useCallback((item: SharedReel) => {
    setAcceptTarget(item);
    setAcceptOpen(true);
  }, []);
  const openDecline = useCallback((item: SharedReel) => {
    setDeclineTarget(item);
    setDeclineOpen(true);
  }, []);

  const loadFirst = useCallback(
    async (which: SharedReelStatus, mode: "initial" | "refresh" | "quiet") => {
      if (!canLoad) {
        setLoading(false);
        setRefreshing(false);
        setError("forbidden");
        return;
      }
      const request = ++requestRef.current;
      firstLoadRef.current = true;
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "initial") {
        setLoading(true);
        setRows([]);
      }
      if (mode !== "quiet") setError(null);
      try {
        const result = await fetchReceivedSharedReels(which, 1, PER_PAGE);
        if (request !== requestRef.current) return;
        if (which === "pending") setPendingTotal(result.meta.total);
        setRows(result.items);
        setPage(1);
        setLastPage(result.meta.last_page);
        setError(null);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        const status = (err as { status?: number } | null)?.status;
        if (status === 403) {
          setRows([]);
          setError("forbidden");
          return;
        }
        Logger.error("Customer submissions failed:", err);
        // A quiet refresh keeps what is already on screen (error if none)
        if (mode !== "quiet" || rowCountRef.current === 0) setError("failed");
      } finally {
        if (request === requestRef.current) {
          firstLoadRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canLoad],
  );

  useEffect(() => {
    void loadFirst(tab, "initial");
    if (tab !== "pending") void refreshPendingTotal();
  }, [loadFirst, refreshPendingTotal, tab]);

  // Back from a profile / reel: refresh without a spinner (skips the first focus)
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnceRef.current) {
        focusedOnceRef.current = true;
        return;
      }
      void loadFirst(tabRef.current, "quiet");
      if (tabRef.current !== "pending") void refreshPendingTotal();
    }, [loadFirst, refreshPendingTotal]),
  );

  const loadMore = useCallback(async () => {
    if (
      !canLoad ||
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
      const result = await fetchReceivedSharedReels(tab, next, PER_PAGE);
      if (request !== requestRef.current) return;
      setRows((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...result.items.filter((r) => !seen.has(r.id))];
      });
      setPage(next);
      setLastPage(result.meta.last_page);
    } catch (err) {
      if (!isRequestCanceled(err)) {
        Logger.warn("Customer submissions next page failed:", err);
      }
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [canLoad, lastPage, loading, page, tab]);

  const handlePreview = useCallback((item: SharedReel) => {
    if (!canPreviewSubmission(item)) return;
    setPreviewUri(resolveApiImageUrl(item.video.playback_url));
  }, []);

  /**
   * Answered: leaves this tab (or is updated in place on another tab) right
   * away, then page 1 reloads quietly so paging by number skips no rows.
   */
  const applyAnswered = useCallback(
    (updated: SharedReel) => {
      setRows((prev) =>
        updated.status === tab
          ? prev.map((r) => (r.id === updated.id ? updated : r))
          : prev.filter((r) => r.id !== updated.id),
      );
      void loadFirst(tab, "quiet");
      if (tab !== "pending") void refreshPendingTotal();
    },
    [loadFirst, refreshPendingTotal, tab],
  );

  /** Answered on another device / expired / gone: close and reload the tab. */
  const handleStale = useCallback(
    (message: string) => {
      setAcceptOpen(false);
      setDeclineOpen(false);
      showBanner(t("error"), message, "error", 4000);
      void loadFirst(tab, "quiet");
    },
    [loadFirst, showBanner, t, tab],
  );

  const handleAccepted = useCallback(
    (updated: SharedReel) => {
      setAcceptOpen(false);
      applyAnswered(updated);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showBanner(t("success"), t("srSubPublishedBanner"), "success", 3000);
    },
    [applyAnswered, showBanner, t],
  );

  const handleDeclined = useCallback(
    (updated: SharedReel) => {
      setDeclineOpen(false);
      applyAnswered(updated);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showBanner(t("success"), t("srSubDeclinedBanner"), "success", 3000);
    },
    [applyAnswered, showBanner, t],
  );

  const renderEmpty = () => {
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (error === "forbidden") {
      return (
        <ClassStateView
          icon="storefront-outline"
          title={t("srSubOwnersOnlyTitle")}
          message={t("srSubOwnersOnlyText")}
        />
      );
    }
    if (error === "failed") {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("srSubLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void loadFirst(tab, "initial")}
        />
      );
    }
    const empty: Record<SharedReelStatus, { title: string; text: string }> = {
      pending: { title: t("srSubEmptyPendingTitle"), text: t("srSubEmptyPendingText") },
      accepted: { title: t("srSubEmptyAcceptedTitle"), text: t("srSubEmptyAcceptedText") },
      declined: { title: t("srSubEmptyDeclinedTitle"), text: t("srSubEmptyDeclinedText") },
      expired: { title: t("srSubEmptyExpiredTitle"), text: t("srSubEmptyExpiredText") },
    };
    return (
      <ClassStateView
        icon="videocam-outline"
        title={empty[tab].title}
        message={empty[tab].text}
      />
    );
  };

  const showIntro = tab === "pending" && error !== "forbidden";

  return (
    <View style={styles.container}>
      <StackHeader title={t("srCustomerSubmissions")} />
      {/* ── Title block (client sample: inbox, Pro View badge) ── */}
      <View style={styles.headBlock}>
        <MaterialCommunityIcons
          name="inbox-arrow-down-outline"
          size={iconScale(32)}
          color={theme.goldBorder}
        />
        <View style={styles.headText}>
          <Text style={styles.headTitle} accessibilityRole="header">
            {t("srCustomerSubmissions")}
          </Text>
          <Text style={styles.headSub}>{t("srSubHeadSub")}</Text>
        </View>
        <View style={styles.proBadge}>
          <MaterialCommunityIcons
            name="storefront-outline"
            size={iconScale(13)}
            color={theme.darkGreen}
          />
          <Text style={styles.proBadgeText}>{t("srSubProView")}</Text>
        </View>
      </View>
      <SegmentTabs<SharedReelStatus>
        tabs={[
          {
            key: "pending",
            label:
              pendingTotal != null && pendingTotal > 0
                ? t("srSubTabPendingCount", { count: pendingTotal })
                : t("srSubTabPending"),
          },
          { key: "accepted", label: t("srSubStatusPublished") },
          { key: "declined", label: t("srSubTabDeclined") },
          { key: "expired", label: t("srSubTabExpired") },
        ]}
        value={tab}
        onChange={setTab}
        style={styles.tabs}
      />
      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <SubmissionCard
            item={item}
            onPreview={handlePreview}
            onAccept={openAccept}
            onDecline={openDecline}
          />
        )}
        ListHeaderComponent={
          showIntro ? (
            <InfoNote
              icon="video-camera-front"
              text={t("srSubPendingIntro")}
              style={styles.intro}
            />
          ) : null
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator
              style={styles.footer}
              size="small"
              color={theme.darkGreen}
            />
          ) : null
        }
        contentContainerStyle={[
          styles.list,
          { paddingBottom: insets.bottom + moderateHeightScale(24) },
        ]}
        keyboardShouldPersistTaps="handled"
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

      <AcceptSubmissionSheet
        visible={acceptOpen}
        submission={acceptTarget}
        onClose={() => setAcceptOpen(false)}
        onDone={handleAccepted}
        onStale={handleStale}
      />
      <DeclineSubmissionSheet
        visible={declineOpen}
        submission={declineTarget}
        onClose={() => setDeclineOpen(false)}
        onDone={handleDeclined}
        onStale={handleStale}
      />
      <LocalVideoPreviewModal
        visible={previewUri != null}
        uri={previewUri}
        onClose={() => setPreviewUri(null)}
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
    headBlock: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      marginHorizontal: moderateWidthScale(16),
      marginTop: moderateHeightScale(16),
    },
    headText: {
      flex: 1,
    },
    headTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    headSub: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    proBadge: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(4),
      borderRadius: 999,
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.orangeBrown30,
    },
    proBadgeText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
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
    intro: {
      marginBottom: moderateHeightScale(12),
    },
    separator: {
      height: moderateHeightScale(12),
    },
    footer: {
      paddingVertical: moderateHeightScale(16),
    },
  });
