import React, { useMemo, useState, useCallback, useEffect } from "react";
import { FlatList, StatusBar, StyleSheet, Text, View } from "react-native";
import { useTheme, useAppDispatch, useAppSelector } from "@/src/hooks/hooks";
import { useTranslation } from "react-i18next";
import { Theme } from "@/src/theme/colors";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { useRouter, useFocusEffect, router } from "expo-router";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import ExploreHeader from "./ExploreHeader";
import { fonts, fontSize } from "@/src/theme/fonts";
import SortByBottomSheet, {
  SORT_OPTIONS,
  type SortByOption,
} from "./SortByBottomSheet";
import { ApiService, isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { businessEndpoints } from "@/src/services/endpoints";
import {
  BusinessCard,
  BusinessCardType,
  ListEmptySection,
} from "./ShowBusinessList";
import { createStyles as createListStyles } from "./ShowBusinessList/styles";
import ShowDeals from "./ShowDeals";
import InviteProBanner from "@/src/components/invitePro/InviteProBanner";
import ExploreSegmentToggle, {
  type ExploreSegmentValue,
} from "./ExploreSegmentToggle";
import ExploreResultsHeader from "./ExploreResultsHeader";
import ExploreServiceFilters from "./ExploreServiceFilters";
import type {
  ServiceItem,
  SubscriptionItem,
} from "@/src/components/businessList";
import {
  setIsFirstShowTryOn,
  setSearchState,
  clearSearchState,
  setAiService,
  setTryOnPurchaseSuccessSource,
  setGuestModeModalVisible,
} from "@/src/state/slices/generalSlice";
import type { AdditionalServiceItem } from "@/src/state/slices/generalSlice";
import FreshyTryOnBanner from "@/src/components/FreshyTryOnBanner";
import AskLocationOnce from "@/src/components/AskLocationOnce";
import {
  getDefaultBusinessImage,
} from "@/src/services/remoteConfigService";

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    list: {
      flex: 1,
    },
    section: {
      marginTop: moderateHeightScale(16),
      gap: moderateHeightScale(14),
    },
    sectionTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      paddingHorizontal: moderateWidthScale(20),
    },
  });

interface VerifiedSalon {
  id: number;
  businessName: string;
  address: string;
  rating: number;
  reviewCount: number;
  image: string | null;
  ownerName?: string | null;
  isHiring?: boolean;
  hasClass?: boolean;
  hasPromotion?: boolean;
  services?: ServiceItem[];
  subscriptions?: SubscriptionItem[];
}

const getOwnerName = (item: {
  owner?: { name?: string | null } | null;
  owner_name?: string | null;
}) => {
  const name = item.owner?.name || item.owner_name || null;
  return typeof name === "string" && name.trim() ? name.trim() : null;
};

const SUBSCRIPTION_TEMPLATES: Array<{ id: number; name: string }> = [
  { id: 1, name: "Classic Care" },
  { id: 2, name: "Gold Glam" },
  { id: 3, name: "VIP Elite" },
];

export default function ExploreScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const listStyles = useMemo(() => createListStyles(theme), [colors]);
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.user);
  const location = useAppSelector((state) => state.user.location);
  const selectedDateISO = useAppSelector((state) => state.general.selectedDate);
  const search = useAppSelector((state) => state.general.searchState);
  const hasSearchId = search.serviceId ?? null;
  const aiQuota = useAppSelector((state) => state.user.ai_quota);
  const aiService = useAppSelector((state) => state.general.aiService);
  const isFirstTryon = useAppSelector(
    (state) => state.general.isFirstShowTryOn,
  );
  const categories = useAppSelector(
    (state: any) => state.categories.categories,
  );
  const selectedCategory = useAppSelector(
    (state: any) => state.categories.selectedCategory,
  );
  const isCusotmerandGuest = user.isGuest || user.userRole === "customer";

  const hairTryOnService =
    aiService?.find((s) => s.name === "AI Hair Try-On") ??
    aiService?.find((s) => /hair\s*try/i.test(s.name ?? "")) ??
    null;
  const showTryOnModal =
    !isFirstTryon &&
    !!hairTryOnService &&
    (aiQuota === 0 || aiQuota == null) &&
    isCusotmerandGuest;

  useEffect(() => {
    if (!isCusotmerandGuest) return;

    let cancelled = false;

    const fetchCustomerAiServices = async () => {
      try {
        const response = await ApiService.get<{
          success: boolean;
          message: string;
          data: AdditionalServiceItem[];
        }>(businessEndpoints.additionalServices("customer"));
        if (cancelled) return;
        if (response.success && response.data) {
          dispatch(setAiService(response.data));
        }
      } catch (error) {
        Logger.error("Fetch customer additional services error:", error);
      }
    };

    void fetchCustomerAiServices();

    return () => {
      cancelled = true;
    };
  }, [dispatch, isCusotmerandGuest]);

  useEffect(() => {
    if (showTryOnModal && hairTryOnService) {
      dispatch(setIsFirstShowTryOn(true));
      dispatch(setTryOnPurchaseSuccessSource("explore"));
      router.push({
        pathname: "/(main)/tryOnPurchase",
        params: { serviceId: String(hairTryOnService.id), screen: "explore" },
      });
    }
  }, [showTryOnModal, hairTryOnService, dispatch]);

  const [verifiedSalons, setVerifiedSalons] = useState<VerifiedSalon[]>([]);
  const [businessesLoading, setBusinessesLoading] = useState(false);
  const [businessesError, setBusinessesError] = useState(false);
  const [verifiedSalonsDeals, setVerifiedSalonsDeals] = useState<
    VerifiedSalon[]
  >([]);
  const [dealsLoading, setDealsLoading] = useState(false);
  const [dealsError, setDealsError] = useState(false);
  // Last deals call succeeded (an error keeps today's hidden section)
  const [dealsLoadedOk, setDealsLoadedOk] = useState(false);
  // Nothing nearby: the banner on its own instead of the row. Stays up while
  // a reload runs, so it never flickers to a spinner.
  const dealsNothingNearby =
    dealsLoadedOk && !dealsError && verifiedSalonsDeals.length === 0;
  const [sortBy, setSortBy] = useState<SortByOption>("recommended");
  const [sortSheetVisible, setSortSheetVisible] = useState(false);
  const [selectedSegment, setSelectedSegment] =
    useState<ExploreSegmentValue>("individual");

  const [selectedServiceFilter, setSelectedServiceFilter] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [serviceTemplates, setServiceTemplates] = useState<
    Array<{ id: number; name: string }>
  >([]);
  const [selectedSubscriptionFilter, setSelectedSubscriptionFilter] = useState<{
    id: number;
    name: string;
  } | null>(null);

  // Reset both filters when category changes
  useEffect(() => {
    setSelectedServiceFilter(null);
    setSelectedSubscriptionFilter(null);
    dispatch(clearSearchState());
  }, [selectedCategory]);

  const handleServiceFilterSelect = (
    value: { id: number; name: string } | null,
  ) => {
    setSelectedServiceFilter(value);
    setSelectedSubscriptionFilter(null);
    if (value) {
      dispatch(
        setSearchState({
          search: value.name,
          serviceId: value.id,
          serviceName: value.name,
          businessId: "",
          businessName: "",
          businessLocationName: "",
        }),
      );
    } else {
      dispatch(clearSearchState());
    }
  };

  const handleSubscriptionFilterSelect = useCallback(
    (value: { id: number; name: string } | null) => {
      setSelectedSubscriptionFilter(value);
      setSelectedServiceFilter(null);
    },
    [],
  );

  const subscriptionFilters = useMemo(
    () =>
      [
        { id: null, name: t("subscriptions") },
        ...SUBSCRIPTION_TEMPLATES,
      ] as Array<{ id: number | null; name: string }>,
    [t],
  );

  const serviceFilters = useMemo(() => {
    const baseList =
      serviceTemplates.length > 0
        ? ([{ id: null, name: t("services") }, ...serviceTemplates] as Array<{
            id: number | null;
            name: string;
          }>)
        : [];
    const searchIdInTemplates =
      hasSearchId != null && serviceTemplates.some((t) => t.id === hasSearchId);
    const searchName = (search.serviceName ?? search.search ?? "").trim();
    if (
      hasSearchId != null &&
      !searchIdInTemplates &&
      searchName !== "" &&
      baseList.length > 0
    ) {
      const searchFilter = { id: hasSearchId, name: searchName };
      return [baseList[0], searchFilter, ...baseList.slice(1)];
    }
    return baseList;
  }, [serviceTemplates, hasSearchId, search.serviceName, search.search, t]);

  useEffect(() => {
    if (hasSearchId == null) return;
    const filterWithSearchId = serviceFilters.find(
      (f) => f.id !== null && f.id === hasSearchId,
    );
    if (filterWithSearchId && selectedServiceFilter?.id !== hasSearchId) {
      setSelectedServiceFilter({
        id: filterWithSearchId.id as number,
        name: filterWithSearchId.name,
      });
    }
  }, [hasSearchId, serviceFilters, selectedServiceFilter?.id]);

  const getSortByLabel = (value: SortByOption) => {
    const opt = SORT_OPTIONS.find((o) => o.value === value);
    return opt ? t(opt.labelKey) : t("sortByOptionRecommended");
  };

  const fetchServiceTemplates = async (categoryId: number) => {
    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: Array<{
          id: number;
          name: string;
          category_id: number;
          category: string;
          base_price: number;
          duration_hours: number;
          duration_minutes: number;
          active: boolean;
          createdAt: string;
        }>;
      }>(businessEndpoints.serviceTemplates(categoryId));

      if (response.success && response.data) {
        setServiceTemplates(response.data);
      }
    } catch (error) {
      if (isRequestCanceled(error)) return;
      Logger.error("Failed to fetch service templates:", error);
    }
  };

  const fetchBusinessesDeals = async () => {
    try {
      setDealsLoading(true);
      setDealsError(false);
      const baseUrl = businessEndpoints.businesses();
      const params: string[] = [];
      params.push("type=featured");
      if (selectedCategory) {
        params.push(`category_ids=${selectedCategory}`);
      }
      if (location?.lat && location?.long) {
        params.push(`latitude=${location.lat}`);
        params.push(`longitude=${location.long}`);
      }
      if (selectedDateISO) {
        const availabilityDate = new Date(selectedDateISO)
          .toISOString()
          .slice(0, 10);
        params.push(`availability_date=${availabilityDate}`);
      }
      const url =
        params.length > 0 ? `${baseUrl}?${params.join("&")}` : baseUrl;

      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: Array<{
          id: number;
          title: string;
          address: string;
          average_rating: number;
          ratings_count: number;
          image_url: string | null;
          logo_url: string | null;
          owner?: { id?: number; name?: string | null } | null;
          owner_name?: string | null;
          is_hiring?: boolean;
          has_active_class?: boolean;
          has_promotion?: boolean;
          portfolio_photos?: Array<{
            id: number;
            path: string;
            url: string;
          }>;
        }>;
      }>(url);

      if (response.success && response.data) {
        // Map API response to VerifiedSalon format
        const mappedSalons: VerifiedSalon[] = response.data.map((item) => {
          let imageUrl = getDefaultBusinessImage();

          if (
            item.portfolio_photos &&
            item.portfolio_photos.length > 0 &&
            item.portfolio_photos[0]?.url
          ) {
            imageUrl = item.portfolio_photos[0].url;
          }

          return {
            id: item.id,
            businessName: item.title,
            address: item.address,
            rating: item.average_rating || 0,
            reviewCount: item.ratings_count || 0,
            image: imageUrl,
            ownerName: getOwnerName(item),
            isHiring: item.is_hiring === true,
            hasClass: item.has_active_class === true,
            hasPromotion: item.has_promotion === true,
          };
        });

        setVerifiedSalonsDeals(mappedSalons);
        setDealsLoadedOk(true);
      }
    } catch (error) {
      if (isRequestCanceled(error)) return;
      Logger.error("Failed to fetch businesses:", error);
      setDealsLoadedOk(false);
      verifiedSalonsDeals.length <= 0 && setDealsError(true);
    } finally {
      setDealsLoading(false);
    }
  };

  const fetchBusinesses = async () => {
    try {
      setBusinessesLoading(true);
      setBusinessesError(false);
      let url = businessEndpoints.businesses();
      const params: string[] = [];

      if (selectedCategory) {
        params.push(`category_ids=${selectedCategory}`);
      }
      if (selectedServiceFilter) {
        params.push(
          `service_template_id=${selectedServiceFilter.id}`,
          `with_services=true`,
        );
      }
      if (selectedSubscriptionFilter) {
        params.push(`with_subscription_plans=true`);
      }
      if (sortBy === "recommended") {
        params.push(`sort=completed_appointments`, `direction=desc`);
      }
      if (location?.lat && location?.long) {
        params.push(`latitude=${location.lat}`);
        params.push(`longitude=${location.long}`);
        // Miles (backend: no cap on /api/businesses, default 20)
        params.push("radius_mi=100");
      }
      if (selectedDateISO) {
        const availabilityDate = new Date(selectedDateISO)
          .toISOString()
          .slice(0, 10);
        params.push(`availability_date=${availabilityDate}`);
      }
      if (search?.search.trim() !== "") {
        params.push(`serch=${search.search}`);
      }

      if (params.length > 0) {
        url = `${url}?${params.join("&")}`;
      }

      Logger.log("--------->url : ", url);

      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: Array<{
          id: number;
          title: string;
          address: string;
          average_rating: number;
          ratings_count: number;
          image_url: string | null;
          logo_url: string | null;
          owner?: { id?: number; name?: string | null } | null;
          owner_name?: string | null;
          is_hiring?: boolean;
          has_active_class?: boolean;
          has_promotion?: boolean;
          portfolio_photos?: Array<{ id: number; path: string; url: string }>;
          services?: Array<{
            id: number;
            name: string;
            description?: string;
            price: string | number;
            duration_hours?: number;
            duration_minutes?: number;
          }>;
          subscription_plans?: Array<{
            id: number;
            name: string;
            price: string | number;
            original_price?: string | number;
            visits?: number;
            offer?: string;
            offer2?: string;
            image_url?: string | null;
            image?: string | null;
            services?: Array<{ name: string }>;
          }>;
        }>;
      }>(url);

      if (response.success && response.data) {
        const mappedSalons: VerifiedSalon[] = response.data.map((item) => {
          let imageUrl = getDefaultBusinessImage();

          if (
            item.portfolio_photos &&
            item.portfolio_photos.length > 0 &&
            item.portfolio_photos[0]?.url
          ) {
            imageUrl = item.portfolio_photos[0].url;
          }

          const base = {
            id: item.id,
            businessName: item.title,
            address: item.address,
            rating: item.average_rating || 0,
            reviewCount: item.ratings_count || 0,
            image: imageUrl,
            ownerName: getOwnerName(item),
            isHiring: item.is_hiring === true,
            hasClass: item.has_active_class === true,
            hasPromotion: item.has_promotion === true,
          };

          const services: ServiceItem[] | undefined = item.services?.map(
            (s) => {
              const h = s.duration_hours ?? 0;
              const m = s.duration_minutes ?? 0;
              let duration = "";
              if (h > 0 && m > 0)
                duration = t("durShortHM", { hours: h, minutes: m });
              else if (h > 0) duration = t("durShortH", { hours: h });
              else if (m > 0)
                duration = t("bizDetDurationMins", { minutes: m });
              else duration = t("bizDetDurationMins", { minutes: 45 });
              const price =
                typeof s.price === "string" ? parseFloat(s.price) : s.price;

              const originalPrice = Number((price * 1.1).toFixed(2));
              return {
                id: s.id,
                title: s.name,
                price,
                originalPrice: originalPrice,
                description: s.description ?? "",
                duration,
              };
            },
          );

          const subscriptions: SubscriptionItem[] | undefined =
            item.subscription_plans?.map((p) => {
              const price =
                typeof p.price === "string" ? parseFloat(p.price) : p.price;
              const orig = Number((price * 1.1).toFixed(2));
              return {
                id: p.id,
                title: p.name,
                price,
                originalPrice: orig,
                offer:
                  p.offer ?? t("exploreVisitsPerMonth", { count: p.visits ?? 0 }),
                offer2: p.offer2,
                inclusions: p.services?.map((s) => s.name) ?? [],
                image: p.image_url ?? p.image ?? null,
              };
            });

          return {
            ...base,
            ...(services && services.length > 0 ? { services } : {}),
            ...(subscriptions && subscriptions.length > 0
              ? { subscriptions }
              : {}),
          };
        });

        setVerifiedSalons(mappedSalons);
      }
    } catch (error) {
      if (isRequestCanceled(error)) return;
      Logger.error("Failed to fetch businesses:", error);
      verifiedSalons.length <= 0 && setBusinessesError(true);
    } finally {
      setBusinessesLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (isCusotmerandGuest) {
        fetchBusinessesDeals();
        fetchBusinesses();
        fetchServiceTemplates(
          selectedCategory ? Number(selectedCategory) : categories?.[0]?.id,
        );
      }
    }, [
      selectedCategory,
      selectedServiceFilter,
      selectedSubscriptionFilter,
      location,
      selectedDateISO,
      search,
    ]),
  );

  return (
    <>
      <View style={styles.container}>
        <StatusBar
          backgroundColor={theme.darkGreen}
          barStyle="light-content"
          translucent
        />
        <ExploreHeader
          popularServices={serviceFilters}
          setSelectedServiceFilter={setSelectedServiceFilter}
        />

        <FlatList
          data={verifiedSalons}
          style={styles.list}
          contentContainerStyle={{
            paddingBottom: moderateHeightScale(20),
            flexGrow: 1,
          }}
          showsVerticalScrollIndicator={false}
          onEndReachedThreshold={0.3}
          keyExtractor={(item) => item.id.toString()}
          ListHeaderComponent={
            <>
              {isCusotmerandGuest && (
                <View style={{ marginTop: moderateHeightScale(14) }}>
                  <FreshyTryOnBanner
                    onPress={() => {
                      if (user.isGuest) {
                        dispatch(setGuestModeModalVisible(true));
                        return;
                      }
                      router.push({
                        pathname: "/(main)/aiTools/toolList",
                        params: { mode: "aiTools" },
                      });
                    }}
                  />
                </View>
              )}

              {(verifiedSalonsDeals.length > 0 ||
                dealsLoading ||
                dealsNothingNearby) && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>{t("freshPassDeals")}</Text>
                  {dealsNothingNearby ? (
                    <InviteProBanner variant="standalone" />
                  ) : (
                    <ShowDeals
                      businessesLoading={dealsLoading}
                      businessesError={dealsError}
                      verifiedSalons={verifiedSalonsDeals}
                      onRetry={fetchBusinessesDeals}
                    />
                  )}
                </View>
              )}

              <ExploreSegmentToggle
                value={selectedSegment}
                onSelect={setSelectedSegment}
              />

              {selectedSegment === "individual" &&
                serviceFilters.length > 0 && (
                  <ExploreServiceFilters
                    type="service"
                    filters={serviceFilters}
                    selectedFilter={selectedServiceFilter}
                    onSelect={handleServiceFilterSelect}
                  />
                )}

              {selectedSegment === "subscriptions" &&
                subscriptionFilters.length > 0 && (
                  <ExploreServiceFilters
                    type="subscription"
                    filters={subscriptionFilters}
                    selectedFilter={selectedSubscriptionFilter}
                    onSelect={handleSubscriptionFilterSelect}
                  />
                )}

              <ExploreResultsHeader
                resultsCount={verifiedSalons.length}
                sortByLabel={getSortByLabel(sortBy)}
                onSortPress={() => setSortSheetVisible(true)}
              />
            </>
          }
          ListEmptyComponent={() => (
            <ListEmptySection
              businessesLoading={businessesLoading}
              businessesError={businessesError}
              onRetry={fetchBusinesses}
              styles={listStyles}
            />
          )}
          ItemSeparatorComponent={() => (
            <View
              style={{
                height: moderateHeightScale(
                  selectedServiceFilter || selectedSubscriptionFilter ? 5 : 16,
                ),
              }}
            />
          )}
          renderItem={({ item, index }) =>
            selectedServiceFilter || selectedSubscriptionFilter ? (
              <BusinessCardType
                item={item}
                index={index}
                styles={listStyles}
                type={selectedServiceFilter ? "individual" : "subscriptions"}
              />
            ) : (
              <BusinessCard item={item} styles={listStyles} />
            )
          }
        />

      </View>

      <SortByBottomSheet
        visible={sortSheetVisible}
        onClose={() => setSortSheetVisible(false)}
        sortBy={sortBy}
        setSortBy={setSortBy}
      />

      <AskLocationOnce feature="explore" refreshWhenSet />
    </>
  );
}
