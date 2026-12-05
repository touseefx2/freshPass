import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import ModalizeBottomSheet from "@/src/components/modalizeBottomSheet";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { InfoNote } from "@/src/components/reelFlow/flowParts";
import { FlowTextField } from "@/src/components/reelFlow/detailsFields";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { formatCount } from "@/src/components/ambassador/parts";
import { FanAvatar } from "@/src/components/ambassador/fanParts";
import { formatAffiliateMoney } from "@/src/components/affiliate/affiliateParts";
import {
  RvAffiliateBadge,
  RvCommissionBox,
  RvExpandChevron,
  RvIntroHeader,
  RvSegmentTabs,
  formatAppliedWhen,
  type RvTab,
} from "@/src/components/affiliate/rvParts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  approveAffiliateApplication,
  declineAffiliateApplication,
  estimateCommissionPerSale,
  fetchBusinessAffiliateApplications,
  revokeAffiliateApplication,
} from "@/src/services/affiliateService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import { formatRankDate } from "@/src/utils/rankFormat";
import type {
  AffiliateApplication,
  AffiliateApplicationCounts,
  AffiliateApplicationStatus,
} from "@/src/types/affiliateProgram";

const PER_PAGE = 20;
const TABS: AffiliateApplicationStatus[] = [
  "pending",
  "approved",
  "declined",
  "revoked",
];
/** Reason limit from the backend guide (B4: max 255) */
const REASON_MAX = 255;

type LoadError = "forbidden" | "failed" | null;
type ReasonAction = "decline" | "revoke";

type ApiError = {
  status?: number;
  data?: { message?: string };
  message?: string;
} | null;

/** 12.5 → "12.5", 10 → "10" */
const formatRate = (value: number) => String(Math.round(value * 100) / 100);

/** "Approve & Create Link" (22) fits beside Decline; longer → stacked */
const APPROVE_ROW_MAX_CHARS = 22;

/** The affiliate's promotion plan (normalizer also reads a `plan` field) */
const promotionPlanOf = (item: AffiliateApplication): string | null =>
  item.promotion_plan?.trim() || null;

const errorMessage = (err: unknown, fallback: string) => {
  const e = err as ApiError;
  return e?.data?.message || e?.message || fallback;
};

/**
 * Affiliates asking to promote this pro's products (backend Phase 7 B3/B4,
 * Phase 9 §8.3). Business owners only. Pros never pay affiliates: the
 * commission comes out of each sale automatically.
 */
export default function AffiliateApplicationsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const params = useLocalSearchParams<{
    status?: string;
    productId?: string;
  }>();

  const isGuest = useAppSelector((s) => s.user.isGuest);
  const accessToken = useAppSelector((s) => s.user.accessToken);
  const userRole = useAppSelector((s) => s.user.userRole);
  // Pro side only: owners in business mode (staff and customers never call it)
  const canLoad = !isGuest && !!accessToken && userRole === "business";

  const [tab, setTab] = useState<AffiliateApplicationStatus>(
    TABS.includes(params.status as AffiliateApplicationStatus)
      ? (params.status as AffiliateApplicationStatus)
      : "pending",
  );
  const [productFilter, setProductFilter] = useState<string | null>(
    params.productId ? String(params.productId) : null,
  );
  // A notification tap while this screen is open
  useEffect(() => {
    if (TABS.includes(params.status as AffiliateApplicationStatus)) {
      setTab(params.status as AffiliateApplicationStatus);
    }
  }, [params.status]);
  useEffect(() => {
    if (params.productId) setProductFilter(String(params.productId));
  }, [params.productId]);

  const [rows, setRows] = useState<AffiliateApplication[]>([]);
  const [counts, setCounts] = useState<AffiliateApplicationCounts | null>(null);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Only the first card starts open; a tap stores the choice per id
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  // "Applied 2h ago" reference time, set when a page lands (not read in render)
  const [now, setNow] = useState(0);
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const firstLoadRef = useRef(false);
  const focusedOnceRef = useRef(false);
  const actionBusyRef = useRef(false);
  const confirmOpenRef = useRef(false);
  const tabRef = useRef(tab);
  const filterRef = useRef(productFilter);
  const rowCountRef = useRef(0);
  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);
  useEffect(() => {
    filterRef.current = productFilter;
  }, [productFilter]);
  useEffect(() => {
    rowCountRef.current = rows.length;
  }, [rows.length]);

  // Target stays set while the sheet animates closed, so its text does not flash
  const [reasonTarget, setReasonTarget] = useState<AffiliateApplication | null>(
    null,
  );
  const [reasonAction, setReasonAction] = useState<ReasonAction>("decline");
  const [reasonOpen, setReasonOpen] = useState(false);

  const loadFirst = useCallback(
    async (
      which: AffiliateApplicationStatus,
      productId: string | null,
      mode: "initial" | "refresh" | "quiet",
    ) => {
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
        const result = await fetchBusinessAffiliateApplications({
          status: which,
          productId: productId ?? undefined,
          page: 1,
          perPage: PER_PAGE,
        });
        if (request !== requestRef.current) return;
        setRows(result.applications);
        setNow(Date.now());
        if (result.counts) setCounts(result.counts);
        setPage(1);
        setLastPage(result.pagination.last_page);
        setError(null);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        const status = (err as ApiError)?.status;
        if (status === 403) {
          setRows([]);
          setError("forbidden");
          return;
        }
        Logger.error("Affiliate applications failed:", err);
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
    void loadFirst(tab, productFilter, "initial");
  }, [loadFirst, tab, productFilter]);

  // Back from a fan profile / reel: refresh without a spinner (skips the first focus)
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnceRef.current) {
        focusedOnceRef.current = true;
        return;
      }
      void loadFirst(tabRef.current, filterRef.current, "quiet");
    }, [loadFirst]),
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
      const result = await fetchBusinessAffiliateApplications({
        status: tab,
        productId: productFilter ?? undefined,
        page: next,
        perPage: PER_PAGE,
      });
      if (request !== requestRef.current) return;
      setRows((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...result.applications.filter((r) => !seen.has(r.id))];
      });
      setNow(Date.now());
      if (result.counts) setCounts(result.counts);
      setPage(next);
      setLastPage(result.pagination.last_page);
    } catch (err) {
      if (!isRequestCanceled(err)) {
        Logger.warn("Affiliate applications next page failed:", err);
      }
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [canLoad, lastPage, loading, page, productFilter, tab]);

  /** Answered: leaves this tab right away, then page 1 + counts reload quietly. */
  const applyAnswered = useCallback(
    (id: number) => {
      setRows((prev) => prev.filter((r) => r.id !== id));
      // Live tab / filter: the user may have switched tab while it ran
      void loadFirst(tabRef.current, filterRef.current, "quiet");
    },
    [loadFirst],
  );

  /** Answered elsewhere (422) or gone (404): banner + reload the tab. */
  const handleStale = useCallback(
    (message: string) => {
      setReasonOpen(false);
      showBanner(t("error"), message, "error", 4000);
      void loadFirst(tabRef.current, filterRef.current, "quiet");
    },
    [loadFirst, showBanner, t],
  );

  const runApprove = useCallback(
    async (item: AffiliateApplication) => {
      if (actionBusyRef.current) return;
      actionBusyRef.current = true;
      setApprovingId(item.id);
      try {
        const result = await approveAffiliateApplication(item.id);
        applyAnswered(item.id);
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        );
        showBanner(
          t("success"),
          result.message || t("afpProApprovedBanner"),
          "success",
          3000,
        );
      } catch (err) {
        Logger.warn("Approve affiliate application failed:", err);
        const status = (err as ApiError)?.status;
        const message = errorMessage(err, t("somethingWentWrong"));
        if (status === 404 || status === 422) handleStale(message);
        else showBanner(t("error"), message, "error", 4000);
      } finally {
        actionBusyRef.current = false;
        setApprovingId(null);
      }
    },
    [applyAnswered, handleStale, showBanner, t],
  );

  const confirmApprove = useCallback(
    (item: AffiliateApplication) => {
      if (confirmOpenRef.current || actionBusyRef.current) return;
      confirmOpenRef.current = true;
      const release = () => {
        confirmOpenRef.current = false;
      };
      const name =
        item.affiliate?.name?.trim() || t("afpProAffiliateFallbackName");
      const productName = item.product?.name || t("product");
      Alert.alert(
        t("afpProApproveTitle"),
        item.commission_percentage != null
          ? t("afpProApproveMessage", {
              name,
              product: productName,
              rate: formatRate(item.commission_percentage),
            })
          : t("afpProApproveMessageNoRate", { name, product: productName }),
        [
          { text: t("cancel"), style: "cancel", onPress: release },
          {
            text: t("approve"),
            onPress: () => {
              release();
              void runApprove(item);
            },
          },
        ],
        { cancelable: true, onDismiss: release },
      );
    },
    [runApprove, t],
  );

  const openReason = useCallback(
    (item: AffiliateApplication, action: ReasonAction) => {
      if (actionBusyRef.current) return;
      setReasonTarget(item);
      setReasonAction(action);
      setReasonOpen(true);
    },
    [],
  );

  const handleReasonDone = useCallback(
    (
      item: AffiliateApplication,
      action: ReasonAction,
      message: string | null,
    ) => {
      setReasonOpen(false);
      applyAnswered(item.id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showBanner(
        t("success"),
        message ||
          (action === "decline"
            ? t("afpProDeclinedBanner")
            : t("afpProRevokedBanner")),
        "success",
        3000,
      );
    },
    [applyAnswered, showBanner, t],
  );

  const toggleExpanded = useCallback((id: number, current: boolean) => {
    setExpanded((prev) => ({ ...prev, [id]: !current }));
  }, []);

  // Tab switch / product filter: back to "first card open"
  useEffect(() => {
    setExpanded({});
  }, [tab, productFilter]);

  const openProfile = useCallback(
    (username: string) => {
      router.push({
        pathname: "/(main)/fanProfile/u/[username]",
        params: { username },
      } as any);
    },
    [router],
  );

  const openReel = useCallback(
    (reelId: number) => {
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(reelId) },
      } as any);
    },
    [router],
  );

  const renderEmpty = () => {
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (error === "forbidden") {
      return (
        <ClassStateView
          icon="storefront-outline"
          title={t("afpProOwnersOnlyTitle")}
          message={t("afpProOwnersOnlyText")}
        />
      );
    }
    if (error === "failed") {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("afpProApplicationsLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void loadFirst(tab, productFilter, "initial")}
        />
      );
    }
    const empty: Record<
      AffiliateApplicationStatus,
      { title: string; text: string }
    > = {
      pending: {
        title: t("afpProEmptyPendingTitle"),
        text: t("afpProEmptyPendingText"),
      },
      approved: {
        title: t("afpProEmptyApprovedTitle"),
        text: t("afpProEmptyApprovedText"),
      },
      declined: {
        title: t("afpProEmptyDeclinedTitle"),
        text: t("afpProEmptyDeclinedText"),
      },
      revoked: {
        title: t("afpProEmptyRevokedTitle"),
        text: t("afpProEmptyRevokedText"),
      },
    };
    return (
      <ClassStateView
        icon="pricetags-outline"
        title={empty[tab].title}
        message={empty[tab].text}
      />
    );
  };

  const tabs: RvTab<AffiliateApplicationStatus>[] = [
    { key: "pending", label: t("afpProTabPending"), count: counts?.pending },
    { key: "approved", label: t("afpProTabApproved"), count: counts?.approved },
    { key: "declined", label: t("afpProTabDeclined"), count: counts?.declined },
  ];
  // Stopped promotions: 4th tab only when there are some (or counts unknown,
  // or a notification opened it), so the usual view matches the 3-tab sample
  if (counts?.revoked !== 0 || tab === "revoked") {
    tabs.push({
      key: "revoked",
      label: t("afpProTabRevoked"),
      count: counts?.revoked,
    });
  }

  const listHeader = (
    <View style={styles.headerBlock}>
      <RvIntroHeader />
      {error === "forbidden" ? null : (
        <>
          <RvSegmentTabs<AffiliateApplicationStatus>
            tabs={tabs}
            value={tab}
            onChange={setTab}
          />
          {productFilter ? (
            <View style={styles.filterRow}>
              <MaterialIcons
                name="filter-list"
                size={iconScale(18)}
                color={theme.darkGreen}
              />
              <Text style={styles.filterText} numberOfLines={2}>
                {t("afpProFilterOneProduct")}
              </Text>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setProductFilter(null)}
                style={styles.filterClear}
                accessibilityRole="button"
                accessibilityLabel={t("afpProFilterShowAll")}
              >
                <Text style={styles.filterClearText}>
                  {t("afpProFilterShowAll")}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpAffiliateApplications")} />
      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item, index }) => (
          <ApplicationCard
            item={item}
            expanded={expanded[item.id] ?? index === 0}
            now={now}
            approving={approvingId === item.id}
            actionsLocked={approvingId != null}
            onToggle={toggleExpanded}
            onApprove={confirmApprove}
            onDecline={(app) => openReason(app, "decline")}
            onRevoke={(app) => openReason(app, "revoke")}
            onOpenProfile={openProfile}
            onOpenReel={openReel}
          />
        )}
        ListHeaderComponent={listHeader}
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
            onRefresh={() => void loadFirst(tab, productFilter, "refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      />

      <ReasonSheet
        visible={reasonOpen}
        action={reasonAction}
        application={reasonTarget}
        onClose={() => setReasonOpen(false)}
        onDone={handleReasonDone}
        onStale={handleStale}
      />
    </View>
  );
}

// ── Card ────────────────────────────────────────────────────────────────

function ApplicationCard({
  item,
  expanded,
  now,
  approving,
  actionsLocked,
  onToggle,
  onApprove,
  onDecline,
  onRevoke,
  onOpenProfile,
  onOpenReel,
}: {
  item: AffiliateApplication;
  expanded: boolean;
  now: number;
  approving: boolean;
  actionsLocked: boolean;
  onToggle: (id: number, current: boolean) => void;
  onApprove: (item: AffiliateApplication) => void;
  onDecline: (item: AffiliateApplication) => void;
  onRevoke: (item: AffiliateApplication) => void;
  onOpenProfile: (username: string) => void;
  onOpenReel: (reelId: number) => void;
}) {
  const { t } = useTranslation();
  const approveLabel = t("afpRvApproveCreateLink");
  const stackActions = approveLabel.length > APPROVE_ROW_MAX_CHARS;
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const affiliate = item.affiliate;
  const name = affiliate?.name?.trim() || t("afpProAffiliateFallbackName");
  const username = affiliate?.username ?? null;
  const photo = resolveApiImageUrl(affiliate?.photo_url);
  const productImage = resolveApiImageUrl(item.product?.image_url);
  const reel = item.reel;
  const reelThumb = resolveApiImageUrl(reel?.thumbnail_url);
  const appliedWhen = formatAppliedWhen(item.applied_at, now, t);
  const reviewedAt = formatRankDate(item.reviewed_at);
  const isPending = item.status === "pending";
  const isApproved = item.status === "approved";
  const link = item.tracking_link;
  const plan = promotionPlanOf(item);
  const rate = item.commission_percentage;
  const perSale = estimateCommissionPerSale(item.product?.price, rate);
  const followers = affiliate?.followers_count;
  const reels = affiliate?.reels_count;
  const statsParts = [
    followers != null
      ? t("afpRvFollowers", { count: followers, value: formatCount(followers) })
      : null,
    reels != null
      ? t("afpRvReels", { count: reels, value: formatCount(reels) })
      : null,
  ].filter((part): part is string => !!part);

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <TouchableOpacity
          activeOpacity={0.85}
          disabled={!username}
          onPress={() => (username ? onOpenProfile(username) : undefined)}
          accessibilityRole={username ? "link" : undefined}
          accessibilityLabel={
            username ? t("afpProOpenProfileA11y", { username }) : undefined
          }
          accessible={!!username}
        >
          <FanAvatar uri={photo} name={name} size={moderateWidthScale(60)} />
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => onToggle(item.id, expanded)}
          style={styles.cardToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={[
            name,
            item.product?.name,
            item.status_label,
            appliedWhen,
          ]
            .filter(Boolean)
            .join(", ")}
          accessibilityHint={
            expanded ? t("afpProCollapseHint") : t("afpProExpandHint")
          }
        >
          <View style={styles.cardHead}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <RvAffiliateBadge />
            </View>
            {statsParts.length > 0 ? (
              <Text style={styles.statsLine} numberOfLines={2}>
                {statsParts.join("   |   ")}
              </Text>
            ) : null}
            {appliedWhen ? (
              <Text style={styles.metaText} numberOfLines={1}>
                {appliedWhen}
              </Text>
            ) : null}
          </View>
          <RvExpandChevron expanded={expanded} />
        </TouchableOpacity>
      </View>

      {expanded ? (
        <View style={styles.details}>
          <View style={styles.productBox}>
            <View style={styles.productThumb}>
              {productImage ? (
                <Image
                  source={{ uri: productImage }}
                  style={styles.fill}
                  contentFit="cover"
                  transition={150}
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <MaterialIcons
                  name="shopping-bag"
                  size={iconScale(28)}
                  color={theme.lightGreen4}
                />
              )}
            </View>
            <View style={styles.productBody}>
              <Text style={styles.productName} numberOfLines={2}>
                {item.product?.name || t("product")}
              </Text>
              <Text style={styles.productCaption}>
                {t("afpRvRequestedPromotion")}
              </Text>
              {rate != null ? (
                <RvCommissionBox
                  rate={formatRate(rate)}
                  perSale={
                    perSale != null ? formatAffiliateMoney(perSale) : null
                  }
                />
              ) : null}
            </View>
          </View>

          {plan ? (
            <View style={styles.planBox}>
              <MaterialCommunityIcons
                name="movie-open-play-outline"
                size={iconScale(26)}
                color={theme.darkGreen}
              />
              <View style={styles.planBody}>
                <Text style={styles.planTitle}>{t("afpRvPlanTitle")}</Text>
                <Text style={styles.planText}>
                  {t("afpRvPlanQuote", { plan })}
                </Text>
              </View>
            </View>
          ) : null}

          {item.reel_reuse_requested ? (
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!reel}
              onPress={() => (reel ? onOpenReel(reel.id) : undefined)}
              style={styles.reelRow}
              accessibilityRole={reel ? "button" : undefined}
              accessibilityLabel={[
                `${t("afpRvProductReel")} ${t("afpRvReuseRequest")}`,
                t("afpRvReuseText"),
                reel ? t("afpProWatchReel") : null,
              ]
                .filter(Boolean)
                .join(", ")}
            >
              <View style={styles.reelThumb}>
                {reelThumb ? (
                  <Image
                    source={{ uri: reelThumb }}
                    style={styles.fill}
                    contentFit="cover"
                    transition={150}
                    accessibilityIgnoresInvertColors
                  />
                ) : null}
                <MaterialCommunityIcons
                  name="play"
                  size={iconScale(26)}
                  color={theme.white}
                />
              </View>
              <View style={styles.reelBody}>
                <Text style={styles.reelTitle}>
                  {t("afpRvProductReel")}{" "}
                  <Text style={styles.reelTitleSoft}>
                    {t("afpRvReuseRequest")}
                  </Text>
                </Text>
                <Text style={styles.reelCaption}>{t("afpRvReuseText")}</Text>
                {reel?.caption ? (
                  <Text style={styles.reelCaptionSoft} numberOfLines={1}>
                    {reel.caption}
                  </Text>
                ) : null}
              </View>
              <MaterialCommunityIcons
                name="check-circle"
                size={iconScale(26)}
                color={theme.successGreen}
              />
            </TouchableOpacity>
          ) : null}

          {isApproved && link ? (
            <View style={styles.linkBox}>
              <View style={styles.linkHead}>
                <MaterialCommunityIcons
                  name="link-variant"
                  size={iconScale(18)}
                  color={theme.successGreen}
                />
                <Text style={styles.linkCaption}>{t("afpRvTrackingLink")}</Text>
              </View>
              <Text style={styles.linkUrl} numberOfLines={2} selectable>
                {link.url}
              </Text>
              <View style={styles.statsRow}>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>
                    {formatCount(link.clicks_count)}
                  </Text>
                  <Text style={styles.statLabel}>
                    {t("afpProClicksLabel", { count: link.clicks_count })}
                  </Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.stat}>
                  <Text style={styles.statValue}>
                    {formatCount(link.orders_count)}
                  </Text>
                  <Text style={styles.statLabel}>
                    {t("afpProOrdersLabel", { count: link.orders_count })}
                  </Text>
                </View>
                {link.earned_amount != null ? (
                  <>
                    <View style={styles.statDivider} />
                    <View style={styles.stat}>
                      <Text
                        style={styles.statValue}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {formatAffiliateMoney(link.earned_amount)}
                      </Text>
                      <Text style={styles.statLabel} numberOfLines={2}>
                        {t("afpProEarnedLabel")}
                      </Text>
                    </View>
                  </>
                ) : null}
              </View>
            </View>
          ) : null}

          {reviewedAt && !isPending ? (
            <Text style={styles.metaText}>
              {t("afpProReviewedOn", { date: reviewedAt })}
            </Text>
          ) : null}
          {item.review_reason ? (
            <View style={styles.reasonBox}>
              <Text style={styles.reasonLabel}>{t("afpProReasonShort")}</Text>
              <Text style={styles.reasonText}>{item.review_reason}</Text>
            </View>
          ) : null}
          {username ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => onOpenProfile(username)}
              style={styles.profileLink}
              accessibilityRole="link"
              accessibilityLabel={t("afpProOpenProfileA11y", { username })}
            >
              <Text style={styles.profileLinkText} numberOfLines={1}>
                {t("viewProfile")} · @{username}
              </Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.metaText}>{t("afpProPrivateProfile")}</Text>
          )}

          {isPending ? (
            // Long labels (de / fr) don't fit side by side: stack, Approve first
            <View style={stackActions ? styles.actionColumn : styles.actionRow}>
              <FlowButton
                label={t("afpProDecline")}
                variant="outline"
                danger
                compact
                singleLine
                disabled={actionsLocked}
                onPress={() => onDecline(item)}
                style={[
                  styles.declineButton,
                  styles.dangerButton,
                  stackActions && styles.stackedButton,
                ]}
              />
              <FlowButton
                label={approveLabel}
                icon="check"
                compact
                singleLine
                loading={approving}
                disabled={actionsLocked && !approving}
                onPress={() => onApprove(item)}
                style={[
                  styles.approveButton,
                  stackActions && styles.stackedButton,
                ]}
              />
            </View>
          ) : isApproved ? (
            <FlowButton
              label={t("afpProStopPromotion")}
              icon="link-off"
              variant="outline"
              danger
              compact
              disabled={actionsLocked}
              onPress={() => onRevoke(item)}
              style={styles.dangerButton}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// ── Decline / Stop promotion sheet ──────────────────────────────────────

function ReasonSheet({
  visible,
  action,
  application,
  onClose,
  onDone,
  onStale,
}: {
  visible: boolean;
  action: ReasonAction;
  application: AffiliateApplication | null;
  onClose: () => void;
  onDone: (
    item: AffiliateApplication,
    action: ReasonAction,
    message: string | null,
  ) => void;
  onStale: (message: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const applicationId = application?.id ?? null;
  useEffect(() => {
    if (!visible) return;
    setReason("");
    setReasonError(null);
    setFormError(null);
  }, [visible, applicationId, action]);

  const name =
    application?.affiliate?.name?.trim() || t("afpProAffiliateFallbackName");
  const isDecline = action === "decline";

  const handleSubmit = async () => {
    if (!application || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setReasonError(null);
    setFormError(null);
    try {
      const result = isDecline
        ? await declineAffiliateApplication(application.id, reason)
        : await revokeAffiliateApplication(application.id, reason);
      onDone(application, action, result.message);
    } catch (err) {
      Logger.warn(`Affiliate application ${action} failed:`, err);
      const fieldError = getApiFieldError(err, "reason");
      const status = (err as ApiError)?.status;
      // Already answered (plain 422) or not this pro's request (404)
      if (status === 404 || (status === 422 && !fieldError)) {
        onStale(errorMessage(err, t("somethingWentWrong")));
        return;
      }
      setReasonError(fieldError);
      setFormError(
        fieldError ? null : errorMessage(err, t("somethingWentWrong")),
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <ModalizeBottomSheet
      visible={visible}
      onClose={onClose}
      title={
        isDecline ? t("afpProDeclineSheetTitle") : t("afpProStopSheetTitle")
      }
      dismissible={!busy}
      maxHeightPercent={0.85}
    >
      <Text style={styles.sheetIntro}>
        {isDecline
          ? t("afpProDeclineSheetIntro", { name })
          : t("afpProStopSheetIntro", { name })}
      </Text>

      <FlowTextField
        label={t("afpProReasonLabel")}
        value={reason}
        onChangeText={(text) => {
          setReason(text);
          if (reasonError) setReasonError(null);
        }}
        placeholder={t("afpProReasonPlaceholder")}
        multiline
        maxLength={REASON_MAX}
        maxCount={REASON_MAX}
        helper={t("afpProReasonHelper")}
        error={reasonError}
        editable={!busy}
      />

      {formError ? (
        <InfoNote
          tone="error"
          icon="error-outline"
          text={formError}
          style={styles.sheetError}
        />
      ) : null}

      <View style={styles.sheetActions}>
        <FlowButton
          label={isDecline ? t("afpProDecline") : t("afpProStopPromotion")}
          icon={isDecline ? "block" : "link-off"}
          variant="outline"
          danger
          loading={busy}
          onPress={() => void handleSubmit()}
          style={styles.dangerButton}
        />
        <FlowButton
          label={t("cancel")}
          variant="text"
          disabled={busy}
          onPress={onClose}
        />
      </View>
    </ModalizeBottomSheet>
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
    headerBlock: {
      gap: moderateHeightScale(14),
      marginBottom: moderateHeightScale(14),
    },
    filterRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingStart: moderateWidthScale(12),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.lightGreen07,
    },
    filterText: {
      flex: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    filterClear: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(12),
    },
    filterClearText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
    separator: {
      height: moderateHeightScale(12),
    },
    footer: {
      paddingVertical: moderateHeightScale(16),
    },
    card: {
      backgroundColor: theme.surfaceRaised,
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.borderLight,
      padding: moderateWidthScale(12),
      gap: moderateHeightScale(12),
      shadowColor: theme.shadow,
      shadowOpacity: 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
    },
    cardTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    cardToggle: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      minHeight: 44,
    },
    cardHead: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    nameRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
    },
    name: {
      flexShrink: 1,
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    statsLine: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    fill: {
      ...StyleSheet.absoluteFillObject,
    },
    details: {
      gap: moderateHeightScale(10),
    },
    productBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(10),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderLight,
      backgroundColor: theme.white,
    },
    productThumb: {
      width: moderateWidthScale(88),
      height: moderateWidthScale(88),
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      backgroundColor: theme.lightGreen07,
      alignItems: "center",
      justifyContent: "center",
    },
    productBody: {
      flex: 1,
      gap: moderateHeightScale(4),
    },
    productName: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    productCaption: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    planBox: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(12),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.lightGreen07,
    },
    planBody: {
      flex: 1,
      gap: moderateHeightScale(4),
    },
    planTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    planText: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    reelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(8),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.lightGreen05,
    },
    reelThumb: {
      width: moderateWidthScale(96),
      height: moderateWidthScale(58),
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    reelBody: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    reelTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    reelTitleSoft: {
      fontFamily: fonts.fontRegular,
    },
    reelCaption: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    reelCaptionSoft: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    linkBox: {
      gap: moderateHeightScale(8),
      padding: moderateWidthScale(12),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.mintTint,
    },
    linkHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    linkCaption: {
      flex: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    linkUrl: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.successGreen,
    },
    statsRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.white,
    },
    stat: {
      flex: 1,
      alignItems: "center",
      gap: moderateHeightScale(2),
      paddingHorizontal: moderateWidthScale(4),
    },
    statDivider: {
      width: StyleSheet.hairlineWidth,
      alignSelf: "stretch",
      backgroundColor: theme.borderNormal,
    },
    statValue: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    statLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
    },
    metaText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    profileLink: {
      alignSelf: "flex-start",
      minHeight: 44,
      justifyContent: "center",
      marginVertical: -moderateHeightScale(8),
    },
    profileLinkText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
    reasonBox: {
      padding: moderateWidthScale(10),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.lightRed,
      gap: moderateHeightScale(2),
    },
    reasonLabel: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.red,
    },
    reasonText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    actionRow: {
      flexDirection: "row",
      gap: moderateWidthScale(10),
      marginTop: moderateHeightScale(2),
    },
    stackedButton: {
      flex: 0,
    },
    actionColumn: {
      flexDirection: "column-reverse",
      gap: moderateHeightScale(8),
      marginTop: moderateHeightScale(2),
    },
    declineButton: {
      flex: 1,
      paddingHorizontal: moderateWidthScale(10),
    },
    approveButton: {
      flex: 1.45,
      paddingHorizontal: moderateWidthScale(12),
      backgroundColor: theme.marketGreen,
    },
    dangerButton: {
      borderColor: theme.red,
    },
    sheetIntro: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(14),
    },
    sheetError: {
      marginTop: moderateHeightScale(4),
      marginBottom: moderateHeightScale(12),
    },
    sheetActions: {
      marginTop: moderateHeightScale(8),
      gap: moderateHeightScale(4),
    },
  });
