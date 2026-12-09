import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { rtlMirror } from "@/src/constant/rtl";
import { ApiService } from "@/src/services/api";
import { businessEndpoints } from "@/src/services/endpoints";
import {
  fetchJobPosts,
  subscribeToJobSavedChanges,
} from "@/src/services/jobService";
import Logger from "@/src/services/logger";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { setGuestModeModalVisible } from "@/src/state/slices/generalSlice";
import { resetToDashboardHome } from "@/src/utils/navigation";
import { useJobSearchLocation } from "@/src/hooks/useJobSearchLocation";
import { useJobSaveToggle } from "@/src/hooks/useJobSaveToggle";
import FindJobCard from "@/src/components/jobs/findJobs/FindJobCard";
import {
  EMPTY_JOB_FILTERS,
  JOB_DEFAULT_RADIUS,
  JobFiltersSheet,
  JobLocationSheet,
  JobRadiusSheet,
  countJobFilters,
  type JobFilters,
} from "@/src/components/jobs/findJobs/FindJobsSheets";
import MarketplaceEmptyState from "@/src/components/marketplace/MarketplaceEmptyState";
import type { JobPost, JobSearchParams } from "@/src/types/jobs";
import { hasMoreJobPages } from "@/src/utils/jobHelpers";

/**
 * Find Jobs (client sample + backend guide 12-09): open jobs from every
 * business with search, location + radius, type chips and a Filters sheet.
 * View Job opens the existing job detail.
 */

const PER_PAGE = 20;
const SEARCH_DEBOUNCE_MS = 350;
const GUTTER = moderateWidthScale(16);

type TypeChip = "all" | "full_time" | "part_time" | "contract";
const TYPE_CHIPS: { key: TypeChip; labelKey: string }[] = [
  { key: "all", labelKey: "findJobsChipAll" },
  { key: "full_time", labelKey: "findJobsChipFullTime" },
  { key: "part_time", labelKey: "findJobsChipPartTime" },
  { key: "contract", labelKey: "findJobsChipContract" },
];

type LoadStatus = "loading" | "ready" | "error";

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    top: {
      paddingHorizontal: GUTTER,
      gap: moderateHeightScale(12),
      paddingBottom: moderateHeightScale(12),
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      marginLeft: -moderateWidthScale(10),
    },
    backBtn: {
      width: heightScale(44),
      height: heightScale(44),
      alignItems: "center",
      justifyContent: "center",
    },
    title: {
      flex: 1,
      fontSize: fontSize.size30,
      fontFamily: fonts.fontExtraBold,
      color: theme.darkGreen,
    },
    subtitle: {
      // Lines up with the title, right of the back arrow
      marginLeft: heightScale(44) - moderateWidthScale(6),
      marginTop: -moderateHeightScale(12),
      fontSize: fontSize.size16,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    box: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      minHeight: heightScale(50),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 6,
      elevation: 1,
    },
    searchInput: {
      flex: 1,
      paddingVertical: 0,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    boxRow: { flexDirection: "row", gap: moderateWidthScale(10) },
    boxHalf: { flex: 1 },
    boxText: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    boxPlaceholder: { color: theme.lightGreen },
    boxDisabled: { opacity: 0.5 },
    chips: { gap: moderateWidthScale(8), paddingHorizontal: GUTTER },
    chipsWrap: { marginHorizontal: -GUTTER },
    chip: {
      minHeight: heightScale(42),
      // All four fit on one line like the sample; longer languages scroll
      paddingHorizontal: moderateWidthScale(13),
      borderRadius: moderateWidthScale(999),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    chipOn: { backgroundColor: theme.darkGreen, borderColor: theme.darkGreen },
    chipText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    chipTextOn: { color: theme.white, fontFamily: fonts.fontBold },
    actionsRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    filtersBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      minHeight: heightScale(44),
      paddingHorizontal: moderateWidthScale(16),
      borderRadius: moderateWidthScale(10),
      borderWidth: 1.5,
      borderColor: theme.jobGold,
      backgroundColor: theme.white,
    },
    filtersText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.jobGoldText,
    },
    filtersCount: {
      minWidth: heightScale(20),
      height: heightScale(20),
      paddingHorizontal: moderateWidthScale(5),
      borderRadius: heightScale(10),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    filtersCountText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    savedLink: {
      minHeight: heightScale(44),
      justifyContent: "center",
    },
    savedText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.jobGoldText,
      textDecorationLine: "underline",
    },
    listHead: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: moderateWidthScale(8),
      paddingHorizontal: GUTTER,
      paddingTop: moderateHeightScale(6),
      paddingBottom: moderateHeightScale(12),
    },
    listTitle: {
      flex: 1,
      fontSize: fontSize.size24,
      fontFamily: fonts.fontExtraBold,
      color: theme.darkGreen,
    },
    openings: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    listContent: { flexGrow: 1 },
    cardWrap: { paddingHorizontal: GUTTER },
    separator: { height: moderateHeightScale(14) },
    loader: { paddingVertical: moderateHeightScale(40), alignItems: "center" },
    footer: { paddingVertical: moderateHeightScale(20), alignItems: "center" },
  });

export default function FindJobsScreen() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const isGuest = useAppSelector((s) => s.user.isGuest);
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;

  // ── Query ──────────────────────────────────────────────────────────
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [chip, setChip] = useState<TypeChip>("all");
  const [radius, setRadius] = useState(JOB_DEFAULT_RADIUS);
  const [filters, setFilters] = useState<JobFilters>(EMPTY_JOB_FILTERS);
  const location = useJobSearchLocation();
  const { place } = location;

  useEffect(() => {
    const next = searchText.trim();
    if (next === search) return;
    const timer = setTimeout(() => setSearch(next), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText, search]);

  const query = useMemo<JobSearchParams>(() => {
    const minPay = Number(filters.minPay);
    return {
      search: search || undefined,
      latitude: place?.latitude,
      longitude: place?.longitude,
      radius_mi: place ? radius : undefined,
      schedule:
        chip === "full_time" || chip === "part_time" ? chip : undefined,
      employment_type: chip === "contract" ? "contractor" : undefined,
      category_id: filters.categoryId ?? undefined,
      experience_level: filters.experience ?? undefined,
      license_required: filters.license ?? undefined,
      pay_period: filters.payPeriod ?? undefined,
      min_pay:
        filters.payPeriod && filters.minPay && Number.isFinite(minPay)
          ? minPay
          : undefined,
    };
  }, [chip, filters, place, radius, search]);

  // ── List ───────────────────────────────────────────────────────────
  const [posts, setPosts] = useState<JobPost[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const requestIdRef = useRef(0);
  const pageRef = useRef(1);
  const loadingMoreRef = useRef(false);
  const postsRef = useRef(posts);
  postsRef.current = posts;

  const loadFirstPage = useCallback(
    async (mode: "initial" | "refresh") => {
      const requestId = ++requestIdRef.current;
      loadingMoreRef.current = false;
      setLoadingMore(false);
      if (mode === "initial") setStatus("loading");
      try {
        const { posts: rows, meta } = await fetchJobPosts({
          ...query,
          page: 1,
          per_page: PER_PAGE,
        });
        if (requestId !== requestIdRef.current) return;
        pageRef.current = 1;
        setPosts(rows);
        setTotal(typeof meta?.total === "number" ? meta.total : rows.length);
        setHasMore(hasMoreJobPages(meta));
        setStatus("ready");
      } catch (error: any) {
        if (requestId !== requestIdRef.current) return;
        Logger.error("Find Jobs list failed:", error);
        const message =
          error?.data?.message ?? error?.message ?? t("somethingWentWrong");
        if (mode === "refresh" && postsRef.current.length > 0) {
          showBannerRef.current(t("findJobsLoadFailed"), message, "error");
        } else {
          setErrorText(message);
          setStatus("error");
        }
      } finally {
        if (requestId === requestIdRef.current) setRefreshing(false);
      }
    },
    [query, t],
  );

  // Waits for the first phone-location read so the list loads once
  useEffect(() => {
    if (location.resolving) return;
    void loadFirstPage("initial");
  }, [loadFirstPage, location.resolving]);

  const loadNextPage = useCallback(async () => {
    if (status !== "ready" || !hasMore || loadingMoreRef.current) return;
    const requestId = requestIdRef.current;
    const nextPage = pageRef.current + 1;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const { posts: rows, meta } = await fetchJobPosts({
        ...query,
        page: nextPage,
        per_page: PER_PAGE,
      });
      if (requestId !== requestIdRef.current) return;
      pageRef.current = nextPage;
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...rows.filter((p) => !seen.has(p.id))];
      });
      setHasMore(hasMoreJobPages(meta));
    } catch (error) {
      // Keep what is loaded; scrolling again retries
      Logger.error("Find Jobs next page failed:", error);
    } finally {
      if (requestId === requestIdRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [hasMore, query, status]);

  // Bookmark changed here, in Saved Jobs or on the job detail
  useEffect(
    () =>
      subscribeToJobSavedChanges((postId, isSaved) => {
        setPosts((prev) =>
          prev.some((p) => p.id === postId && p.isSaved !== isSaved)
            ? prev.map((p) => (p.id === postId ? { ...p, isSaved } : p))
            : prev,
        );
      }),
    [],
  );

  const { toggleSave, savingIds } = useJobSaveToggle(
    useCallback(() => void loadFirstPage("refresh"), [loadFirstPage]),
  );

  // ── Categories (Filters sheet) ─────────────────────────────────────
  const [categories, setCategories] = useState<{ id: number; name: string }[]>(
    [],
  );
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const loadCategories = useCallback(async () => {
    if (categories.length > 0 || categoriesLoading) return;
    setCategoriesLoading(true);
    try {
      const response = await ApiService.get<{
        data?: { id: number; name: string }[] | { data?: { id: number; name: string }[] };
      }>(businessEndpoints.categories);
      const data = response?.data;
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.data)
          ? data.data
          : [];
      setCategories(list.filter((c) => c && typeof c.id === "number"));
    } catch (error) {
      Logger.error("Find Jobs categories failed:", error);
    } finally {
      setCategoriesLoading(false);
    }
  }, [categories.length, categoriesLoading]);

  // ── Sheets ─────────────────────────────────────────────────────────
  const [sheet, setSheet] = useState<"filters" | "radius" | "location" | null>(
    null,
  );
  const closeSheet = useCallback(() => setSheet(null), []);

  const openFilters = () => {
    setSheet("filters");
    void loadCategories();
  };

  // ── Actions ────────────────────────────────────────────────────────
  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else resetToDashboardHome();
  }, [router]);

  const openJob = useCallback(
    (post: JobPost) => {
      router.push({
        pathname: "/(main)/jobs/detail" as any,
        params: { id: String(post.id) },
      });
    },
    [router],
  );

  const openSaved = () => {
    if (isGuest) {
      dispatch(setGuestModeModalVisible(true));
      return;
    }
    router.push("/(main)/jobs/saved" as any);
  };

  const hasQuery =
    search !== "" || chip !== "all" || countJobFilters(filters) > 0;
  const clearAll = () => {
    setSearchText("");
    setSearch("");
    setChip("all");
    setFilters(EMPTY_JOB_FILTERS);
  };

  const filterCount = countJobFilters(filters);

  // ── Render ─────────────────────────────────────────────────────────
  const renderItem = useCallback(
    ({ item }: { item: JobPost }) => (
      <View style={styles.cardWrap}>
        <FindJobCard
          post={item}
          onView={openJob}
          onToggleSave={(p) => void toggleSave(p)}
          saving={!!savingIds[item.id]}
        />
      </View>
    ),
    [openJob, savingIds, styles.cardWrap, toggleSave],
  );

  const Separator = useCallback(
    () => <View style={styles.separator} />,
    [styles.separator],
  );

  const listHeader = (
    <View style={styles.listHead}>
      <Text style={styles.listTitle} accessibilityRole="header">
        {place ? t("findJobsNearYou") : t("findJobsAllOpenJobs")}
      </Text>
      {status === "ready" && total != null ? (
        <Text style={styles.openings}>
          {t("findJobsOpenings", { count: total })}
        </Text>
      ) : null}
    </View>
  );

  const renderEmpty = () => {
    if (status === "loading" || location.resolving) {
      return (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={theme.darkGreen} />
        </View>
      );
    }
    if (status === "error") {
      return (
        <MarketplaceEmptyState
          icon="wifi-off"
          title={t("findJobsLoadFailed")}
          message={errorText ?? undefined}
          actionLabel={t("retry")}
          onAction={() => void loadFirstPage("initial")}
        />
      );
    }
    if (hasQuery) {
      return (
        <MarketplaceEmptyState
          icon="briefcase-search-outline"
          title={t("findJobsNoMatchTitle")}
          message={t("findJobsNoMatchMessage")}
          actionLabel={t("clearFilters")}
          onAction={clearAll}
        />
      );
    }
    return (
      <MarketplaceEmptyState
        icon="briefcase-outline"
        title={t("findJobsEmptyTitle")}
        message={place ? t("findJobsEmptyNearMessage") : t("findJobsEmptyMessage")}
      />
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.top}>
        <View style={styles.titleRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={goBack}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t("goBack")}
          >
            <MaterialIcons
              name="arrow-back"
              size={moderateWidthScale(26)}
              color={theme.darkGreen}
              style={rtlMirror()}
            />
          </TouchableOpacity>
          <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
            {t("findJobsTitle")}
          </Text>
        </View>
        <Text style={styles.subtitle}>
          {t("findJobsSubtitle")}
        </Text>

        <View style={styles.box}>
          <MaterialCommunityIcons
            name="magnify"
            size={moderateWidthScale(24)}
            color={theme.darkGreen}
          />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder={t("findJobsSearchPlaceholder")}
            placeholderTextColor={theme.lightGreen5}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
            maxLength={120}
            accessibilityLabel={t("findJobsSearchPlaceholder")}
          />
          {searchText.length > 0 ? (
            <TouchableOpacity
              onPress={() => {
                setSearchText("");
                setSearch("");
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={t("mpCatClearSearch")}
            >
              <MaterialCommunityIcons
                name="close-circle"
                size={moderateWidthScale(20)}
                color={theme.lightGreen5}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.boxRow}>
          <TouchableOpacity
            style={[styles.box, styles.boxHalf]}
            onPress={() => setSheet("location")}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`${t("findJobsLocation")}: ${place?.label ?? t("findJobsAnyLocation")}`}
          >
            <MaterialCommunityIcons
              name="map-marker-outline"
              size={moderateWidthScale(22)}
              color={theme.darkGreen}
            />
            {location.resolving ? (
              <ActivityIndicator size="small" color={theme.darkGreen} />
            ) : (
              <Text
                style={[styles.boxText, !place && styles.boxPlaceholder]}
                numberOfLines={1}
              >
                {place?.label ?? t("findJobsAnyLocation")}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.box, styles.boxHalf, !place && styles.boxDisabled]}
            onPress={() => setSheet("radius")}
            disabled={!place}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityState={{ disabled: !place }}
            accessibilityHint={!place ? t("findJobsRadiusNeedsLocation") : undefined}
          >
            <Text style={styles.boxText} numberOfLines={1}>
              {t("findJobsWithinMiles", { count: radius })}
            </Text>
            <MaterialCommunityIcons
              name="chevron-down"
              size={moderateWidthScale(22)}
              color={theme.darkGreen}
            />
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsWrap}
          contentContainerStyle={styles.chips}
        >
          {TYPE_CHIPS.map((c) => {
            const selected = chip === c.key;
            return (
              <TouchableOpacity
                key={c.key}
                style={[styles.chip, selected && styles.chipOn]}
                onPress={() => setChip(c.key)}
                activeOpacity={0.75}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.chipText, selected && styles.chipTextOn]}>
                  {t(c.labelKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.filtersBtn}
            onPress={openFilters}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={
              filterCount > 0
                ? t("findJobsFiltersOn", { count: filterCount })
                : t("findJobsFilters")
            }
          >
            <MaterialCommunityIcons
              name="tune-variant"
              size={moderateWidthScale(20)}
              color={theme.jobGoldText}
            />
            <Text style={styles.filtersText}>{t("findJobsFilters")}</Text>
            {filterCount > 0 ? (
              <View style={styles.filtersCount}>
                <Text style={styles.filtersCountText}>{filterCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.savedLink}
            onPress={openSaved}
            activeOpacity={0.7}
            accessibilityRole="link"
          >
            <Text style={styles.savedText}>{t("findJobsSavedJobs")}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={status === "ready" && !location.resolving ? posts : []}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={listHeader}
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
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        windowSize={7}
      />

      <JobFiltersSheet
        visible={sheet === "filters"}
        value={filters}
        categories={categories}
        categoriesLoading={categoriesLoading}
        onApply={(next) => {
          setFilters(next);
          setSheet(null);
        }}
        onClose={closeSheet}
      />
      <JobRadiusSheet
        visible={sheet === "radius"}
        value={radius}
        onSelect={(miles) => {
          setRadius(miles);
          setSheet(null);
        }}
        onClose={closeSheet}
      />
      <JobLocationSheet
        visible={sheet === "location"}
        currentLabel={place && !place.fromPhone ? place.label : null}
        busy={location.busy}
        onSearchCity={async (text) => {
          const result = await location.searchCity(text);
          if (result === "found") setSheet(null);
          return result === "found";
        }}
        onUseCurrent={async () => {
          const ok = await location.pickCurrentLocation();
          if (ok) setSheet(null);
          return ok;
        }}
        onAnyLocation={() => {
          location.clearLocation();
          setSheet(null);
        }}
        onClose={closeSheet}
      />
    </View>
  );
}
