import React, {
  useMemo,
  useState,
  useRef,
  useCallback,
  useEffect,
} from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Dimensions,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useAppSelector, useTheme, useAppDispatch } from "@/src/hooks/hooks";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import { useFocusEffect, useRouter } from "expo-router";
import {
  heightScale,
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import { ApiService, isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import {
  businessEndpoints,
  appointmentsEndpoints,
  generalEndpoints,
} from "@/src/services/endpoints";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  setCategories,
  setCategoriesLoading,
  setCategoriesError,
  setSelectedCategory,
} from "@/src/state/slices/categoriesSlice";
import CategorySection from "./CategorySection";
import ShowBusiness from "./ShowBusiness";
import ShowFavorites, {
  FavoriteBusiness,
} from "./ShowFavorites";
import ShowAppointments from "./ShowAppointments";
import ShowProTips from "./ShowProTips";
import HomeReelsSection from "@/src/components/homeReelsSection";
import HomeAvailableNowSection from "@/src/components/homeAvailableNowSection";
import HomeSlotOffersSection from "@/src/components/homeSlotOffersSection";
import FreshyTryOnBanner from "@/src/components/FreshyTryOnBanner";
import MarketplaceBanner from "@/src/components/marketplace/MarketplaceBanner";
import InviteProBanner from "@/src/components/invitePro/InviteProBanner";
import GivesBackBanner from "@/src/components/givesBack/GivesBackBanner";
import FindJobsBanner from "@/src/components/jobs/FindJobsBanner";
import { fetchFollowing } from "@/src/services/followService";
import { listPublic as listDealClasses } from "@/src/services/masterClassService";
import type { MasterClass } from "@/src/types/masterClass";
import { setGuestModeModalVisible } from "@/src/state/slices/generalSlice";
import {
  getDefaultAvatarImage,
  getDefaultBusinessImage,
  getDefaultBusinessLogo,
} from "@/src/services/remoteConfigService";
const { width: SCREEN_WIDTH } = Dimensions.get("window");

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    contentContainer: {
      // Search bar moved into the Marketplace — categories keep their own top margin
      paddingTop: 0,
      paddingBottom: moderateHeightScale(40),
    },

    swipeableContent: {
      flexDirection: "row",
    },
    tabContent: {
      width: SCREEN_WIDTH,
      overflow: "hidden",
    },
    segmentedControl: {
      flexDirection: "row",
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(999),
      padding: moderateWidthScale(3),
      marginHorizontal: moderateWidthScale(20),
      marginBottom: moderateHeightScale(12),
    },
    segment: {
      flex: 1,
      paddingVertical: moderateHeightScale(6),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: moderateWidthScale(999),
    },
    segmentActive: {
      backgroundColor: theme.orangeBrown,
      borderWidth: moderateWidthScale(1),
      borderColor: theme.buttonBack,
    },
    segmentInactive: {
      backgroundColor: "transparent",
    },
    segmentText: {
      fontSize: fontSize.size14,
    },
    segmentTextActive: {
      color: theme.darkGreen,
      fontFamily: fonts.fontMedium,
    },
    segmentTextInactive: {
      color: theme.segmentInactiveTabText,
      fontFamily: fonts.fontRegular,
    },
    categoryTabs: {
      flexDirection: "row",
      paddingHorizontal: moderateWidthScale(20),
      alignItems: "center",
      // backgroundColor: "red",
    },
    categoryTabsSticky: {
      position: "absolute",
      left: 0,
      right: 0,
      zIndex: 10,
      backgroundColor: theme.background,
      borderBottomWidth: moderateWidthScale(1),
      borderBottomColor: theme.lightGreen1,
    },
    categoryTab: {
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(8),
      // marginRight: moderateWidthScale(1),
      alignItems: "center",
      position: "relative",
    },
    categoryTabActive: {
      // No background change for active
    },
    categoryTabText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    categoryTabTextActive: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    categoryTabUnderline: {
      position: "absolute",
      bottom: moderateHeightScale(0),
      left: moderateWidthScale(12),
      right: moderateWidthScale(12),
      height: moderateHeightScale(2),
      backgroundColor: theme.selectCard,
      borderRadius: moderateWidthScale(1),
    },
    resultsHeader: {
      paddingHorizontal: moderateWidthScale(20),
      paddingVertical: moderateHeightScale(10),
      marginVertical: moderateHeightScale(12),
      backgroundColor: theme.mapCircleFill,
      width: "100%",
    },
    resultsText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      flexWrap: "wrap",
    },
    resultsTextBold: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    verifiedCardImageNew: {
      width: widthScale(105),
      height: heightScale(120),
      borderRadius: moderateWidthScale(999),
      backgroundColor: theme.lightGreen2,
      borderWidth: 1,
      borderColor: theme.borderLight,
      overflow: "hidden",
    },
    filtersContainer: {
      marginBottom: moderateHeightScale(16),
      marginTop: moderateHeightScale(8),
    },
    filterItem: {
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(999),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
    },
    filterItemPrimary: {
      backgroundColor: theme.darkGreen,
    },
    filterItemInactive: {
      backgroundColor: theme.background,
      borderWidth: 0.5,
      borderColor: theme.serviceBorder,
    },
    filterItemActive: {
      backgroundColor: theme.lightGreen015,
      borderWidth: 1,
      borderColor: theme.serviceBorder,
    },
    filterText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    filterTextPrimary: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.background,
    },
    filterTextInactive: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    filterTextActive: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    filterIcon: {
      marginLeft: moderateWidthScale(5),
      top: 1,
    },
    sectionHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingHorizontal: moderateWidthScale(20),
    },
    sectionSubTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      maxWidth: "75%",
      textTransform: "capitalize",
    },
    sectionViewMore: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.orangeBrown,
      textDecorationLine: "underline",
      textDecorationColor: theme.orangeBrown,
    },
    favoriteSectionTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      flexShrink: 1,
    },
    serviceCard: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(12),
      paddingVertical: moderateWidthScale(12),
      marginBottom: moderateHeightScale(12),
      width: widthScale(225),
      height: heightScale(120),
      justifyContent: "space-between",
    },
    shadow: {
      shadowColor: theme.shadow,
      shadowOffset: {
        width: 0,
        height: 1,
      },
      shadowOpacity: 0.18,
      shadowRadius: 1.0,

      elevation: 1,
    },
    serviceTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    servicePrice: {
      alignItems: "flex-end",
      gap: moderateWidthScale(4),
    },
    priceCurrent: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    priceOriginal: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen4,
      textDecorationLine: "line-through",
    },
    serviceDescription: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(8),
    },
    line: {
      height: 0.5,
      width: "100%",
      backgroundColor: theme.borderLight,
    },
    serviceBottomRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(12),
    },
    serviceDuration: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      maxWidth: "65%",
    },
    serviceButtonContainer: {
      alignSelf: "flex-end",
    },
    servicesScroll: {
      paddingHorizontal: moderateWidthScale(20),
      paddingBottom: moderateHeightScale(16),
      gap: moderateWidthScale(12),
    },
    subscriptionCard: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(12),
      width: widthScale(200),
      height: heightScale(180),
      overflow: "hidden",
    },
    offerBadgesContainer: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(4),
    },
    offerBadge: {
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(999),
      alignSelf: "flex-start",
    },
    offerBadgeOrange: {
      backgroundColor: theme.selectCard,
    },
    offerBadgeGreen: {
      borderWidth: 1,
      borderColor: theme.lightGreen,
      borderRadius: moderateWidthScale(999),
    },
    offerText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    subscriptionTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginVertical: moderateHeightScale(8),
    },
    inclusionItem: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(2),
    },
    moreText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.primary,
      textDecorationLine: "underline",
      textDecorationColor: theme.primary,
    },
    inclusionsModalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.5)",
      justifyContent: "center",
      alignItems: "center",
    },
    inclusionsModalContainer: {
      backgroundColor: theme.background,
      borderRadius: moderateWidthScale(12),
      padding: moderateWidthScale(20),
      width: widthScale(300),
      maxHeight: heightScale(400),
      shadowColor: "#000",
      shadowOffset: {
        width: 0,
        height: moderateHeightScale(2),
      },
      shadowOpacity: 0.25,
      shadowRadius: moderateWidthScale(3.84),
      elevation: 5,
    },
    inclusionsModalTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(16),
    },
    inclusionsModalList: {
      gap: moderateHeightScale(8),
    },
    inclusionsModalItem: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.text,
    },
    subscriptionPrice: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: moderateHeightScale(8),

      width: "100%",
    },
    subscriptionPriceContainer: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      maxWidth: "55%",
    },
    subscriptionButtonContainer: {
      alignSelf: "flex-end",
    },
    button: {
      backgroundColor: theme.bookNowButton,
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(6),
      height: moderateHeightScale(28),
      borderRadius: moderateWidthScale(999),
    },
    buttonText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    sectionContainer: {
      // marginBottom: moderateHeightScale(24),
    },
    section: {
      marginTop: moderateHeightScale(16),
      gap: moderateHeightScale(14),
    },
    givesBack: {
      marginTop: moderateHeightScale(16),
      marginHorizontal: moderateWidthScale(16),
    },
    sectionTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      paddingHorizontal: moderateWidthScale(20),
    },
    emptyCard: {
      marginHorizontal: moderateWidthScale(20),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.lightGreen015,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(24),
      alignItems: "center" as const,
      gap: moderateHeightScale(8),
    },
    emptyText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
      textAlign: "center" as const,
    },
  });

interface Appointment {
  id: number;
  businessId: number;
  businessTitle: string;
  businessAddress: string;
  businessLatitude: string;
  businessLongitude: string;
  businessLogoUrl: string | null;
  businessAverageRating: number;
  userId: number;
  user: string;
  userEmail: string;
  appointmentType: "subscription" | "service";
  paymentMethod: string;
  subscriptionId: number | null;
  subscription: string | null;
  subscriptionPlanType: string | null;
  subscriptionPlanDescription: string | null;
  services: any;
  totalPrice: number | {};
  subscriptionServices:
    | Array<{
        id: number;
        name: string;
        description: string;
        price: string;
        duration: {
          hours: number;
          minutes: number;
        };
      }>
    | {};
  subscriptionVisits: {
    used: number;
    upcoming: number;
    total: number;
    remaining: number;
    bookable?: number;
  } | null;
  staffId: number | null;
  staffName: string | null;
  staffEmail: string | null;
  staffImage: string | null;
  staffIsOwner?: boolean;
  appointmentDate: string;
  appointmentTime: string;
  status: string;
  paidAmount: string;
  notes: string | null;
  cancelReason: string | null;
  cancelDate: string | null;
  createdAt: string;
  deleted_at: string | null;
}

interface AppointmentCard {
  id: number;
  badgeText: string;
  dateTime: string;
  businessLogoUrl: string;
  services: string;
  membershipInfo: string;
  staffName: string;
  staffImage: string;
  originalAppointment?: Appointment;
}

interface Category {
  id: number;
  name: string;
  image: string | null;
}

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
}

export default function DashboardContent({
  onRefreshExtra,
}: {
  /** Parent's own calls (header badges, profile) to rerun on pull-to-refresh */
  onRefreshExtra?: () => Promise<unknown> | void;
} = {}) {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  // Pro Tips labels come from the server in English only: use them in English
  // (admin-editable), otherwise the app's own translation
  const isEnglish = (i18n.language || "en").startsWith("en");
  const serverText = (value: string | undefined, key: string) =>
    isEnglish && value ? value : t(key);
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const userRole = useAppSelector((state: any) => state.user.userRole);
  const isGuest = useAppSelector((state: any) => state.user.isGuest);
  const isCusotmerandGuest = isGuest || userRole === "customer";
  // Deals lists send the customer's location (both or neither); the server
  // sets the 20-mile area and the order.
  const userLat = useAppSelector((state: any) => state.user.location?.lat);
  const userLng = useAppSelector((state: any) => state.user.location?.long);
  const dealsLocationRef = useRef<{ latitude: number; longitude: number } | null>(
    null,
  );
  dealsLocationRef.current =
    Number.isFinite(Number(userLat)) &&
    Number.isFinite(Number(userLng)) &&
    userLat != null &&
    userLng != null
      ? { latitude: Number(userLat), longitude: Number(userLng) }
      : null;
  const categories = useAppSelector(
    (state: any) => state.categories.categories,
  );
  const selectedCategory = useAppSelector(
    (state: any) => state.categories.selectedCategory,
  );
  const categoriesLoading = useAppSelector(
    (state: any) => state.categories.categoriesLoading,
  );
  const categoriesError = useAppSelector(
    (state: any) => state.categories.categoriesError,
  );
  const [verifiedSalons, setVerifiedSalons] = useState<VerifiedSalon[]>([]);
  const [businessesLoading, setBusinessesLoading] = useState(false);
  const [businessesError, setBusinessesError] = useState(false);
  const [verifiedSalonsDeals, setVerifiedSalonsDeals] = useState<
    VerifiedSalon[]
  >([]);
  const [dealsLoading, setDealsLoading] = useState(false);
  const [dealsError, setDealsError] = useState(false);
  // Master classes listed in FreshPass Deals (mixed into the same row)
  const [dealClasses, setDealClasses] = useState<MasterClass[]>([]);
  const dealClassesSeqRef = useRef(0);
  const dealsSeqRef = useRef(0);
  // "Nothing nearby" is decided only once BOTH the businesses and the classes
  // calls have finished, so the Invite a Pro banner never flashes.
  const [dealClassesLoading, setDealClassesLoading] = useState(false);
  const [dealClassesLoaded, setDealClassesLoaded] = useState(false);
  const [dealsLoadedOk, setDealsLoadedOk] = useState(false);
  // Last decided "nothing nearby" value, kept while a reload runs.
  const dealsNothingNearbyRef = useRef(false);
  const [favoriteBusinesses, setFavoriteBusinesses] = useState<
    FavoriteBusiness[]
  >([]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoritesError, setFavoritesError] = useState(false);
  const favoritesCountRef = useRef(0);
  favoritesCountRef.current = favoriteBusinesses.length;
  // Pull-to-refresh: lists keep showing while they reload; sections that
  // load themselves (reels, Available Now, deals strip) reload on this key.
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [appointments, setAppointments] = useState<AppointmentCard[]>([]);
  const isCategoryScrollingRef = useRef(false);
  const [proTipLoading, setProTipLoading] = useState(false);
  const [proTipError, setProTipError] = useState(false);
  const [proTipData, setProTipData] = useState<{
    heading: string;
    subheading: string;
    action_label: string;
    benefit_label: string;
    standard_label: string;
    cards: Array<{
      image: string;
      title: string;
      action: string;
      benefit: string;
      standard: string;
    }>;
  } | null>(null);

  const fetchCategories = async () => {
    try {
      dispatch(setCategoriesLoading(true));
      dispatch(setCategoriesError(false));
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: Array<{
          id: number;
          name: string;
          imageUrl: string | null;
        }>;
      }>(businessEndpoints.categories);

      if (response.success && response.data) {
        // Map API response to component format (imageUrl -> image)
        const mappedCategories: Category[] = response.data.map((item) => ({
          id: item.id,
          name: item.name,
          image: item.imageUrl,
        }));
        dispatch(setCategories(mappedCategories));
      }
    } catch (error) {
      if (isRequestCanceled(error)) return;
      Logger.error("Failed to fetch categories:", error);
      if (categories.length <= 0) {
        dispatch(setCategoriesError(true));
      }
    } finally {
      dispatch(setCategoriesLoading(false));
    }
  };

  const buildBusinessImageUrl = (item: {
    image_url?: string | null;
    logo_url?: string | null;
    portfolio_photos?: Array<{ url?: string }>;
  }) => {
    const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL || "";
    const defaultImage = getDefaultBusinessImage();

    if (item.portfolio_photos?.[0]?.url) {
      return item.portfolio_photos[0].url;
    }

    const rawUrl = item.image_url || item.logo_url || null;
    if (!rawUrl) {
      return defaultImage;
    }

    if (typeof rawUrl === "string" && rawUrl.startsWith("http")) {
      return rawUrl;
    }

    return `${baseUrl}${rawUrl}`;
  };

  const getOwnerName = (item: {
    owner?: { name?: string | null } | null;
    owner_name?: string | null;
  }) => {
    const name = item.owner?.name || item.owner_name || null;
    return typeof name === "string" && name.trim() ? name.trim() : null;
  };

  const fetchFavoriteBusinesses = async () => {
    try {
      setFavoritesLoading(true);
      setFavoritesError(false);
      const { businesses } = await fetchFollowing({ page: 1, per_page: 15 });
      const mappedFavorites: FavoriteBusiness[] = (businesses ?? []).map(
        (item: any) => ({
          id: item.id,
          businessName: item.title ?? "",
          address: item.address || item.street_address || item.city || "",
          rating: item.average_rating || 0,
          reviewCount: item.ratings_count || 0,
          image: buildBusinessImageUrl(item),
          categoryName: item.category?.name ?? null,
          ownerName: getOwnerName(item),
          isOfficial: Boolean(item.is_official),
          isHiring: item.is_hiring === true,
          hasClass: item.has_active_class === true,
          hasPromotion: item.has_promotion === true,
        }),
      );
      setFavoriteBusinesses(mappedFavorites);
    } catch (error) {
      if (isRequestCanceled(error)) return;
      Logger.error("Failed to fetch favorite businesses:", error);
      if (favoritesCountRef.current === 0) setFavoritesError(true);
    } finally {
      setFavoritesLoading(false);
    }
  };

  const fetchBusinessesDeals = async () => {
    const seq = ++dealsSeqRef.current;
    try {
      setDealsLoading(true);
      setDealsError(false);
      let url = businessEndpoints.businesses();
      url = `${url}?type=featured`;
      const loc = dealsLocationRef.current;
      if (loc) {
        url += `&latitude=${loc.latitude}&longitude=${loc.longitude}`;
      }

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
          is_hiring?: boolean;
          has_active_class?: boolean;
          has_promotion?: boolean;
          owner?: { id?: number; name?: string | null } | null;
          owner_name?: string | null;
          portfolio_photos?: Array<{
            id: number;
            path: string;
            url: string;
          }>;
        }>;
      }>(url);
      if (seq !== dealsSeqRef.current) return;

      if (response.success && response.data) {
        const mappedSalons: VerifiedSalon[] = response.data.map((item) => ({
          id: item.id,
          businessName: item.title,
          address: item.address,
          rating: item.average_rating || 0,
          reviewCount: item.ratings_count || 0,
          image: buildBusinessImageUrl(item),
          ownerName: getOwnerName(item),
          isHiring: item.is_hiring === true,
          hasClass: item.has_active_class === true,
          hasPromotion: item.has_promotion === true,
        }));

        setVerifiedSalonsDeals(mappedSalons);
        setDealsLoadedOk(true);
      }
    } catch (error) {
      if (isRequestCanceled(error)) return;
      if (seq !== dealsSeqRef.current) return;
      Logger.error("Failed to fetch businesses deals:", error);
      setDealsLoadedOk(false);
      verifiedSalonsDeals.length <= 0 && setDealsError(true);
    } finally {
      if (seq === dealsSeqRef.current) setDealsLoading(false);
    }
  };

  // Same location as fetchBusinessesDeals. A failure never touches the
  // business row: the classes simply stay as they were.
  const fetchDealClasses = async () => {
    const seq = ++dealClassesSeqRef.current;
    setDealClassesLoading(true);
    try {
      const loc = dealsLocationRef.current;
      const { items } = await listDealClasses(loc ? { ...loc } : {});
      if (seq !== dealClassesSeqRef.current) return;
      setDealClasses(items.filter((item) => item && item.id != null));
    } catch (error) {
      if (isRequestCanceled(error)) return;
      Logger.error("Failed to fetch deal classes:", error);
    } finally {
      if (seq === dealClassesSeqRef.current) {
        setDealClassesLoading(false);
        setDealClassesLoaded(true);
      }
    }
  };

  // Nothing nearby = no businesses and no in-person classes. Kept as is
  // while either call is still running, so a reload never flashes it.
  // Decided during render (not in an effect) so no frame shows a stale value.
  const dealsDecided =
    !dealsLoading && !dealClassesLoading && dealClassesLoaded;
  if (dealsDecided) {
    dealsNothingNearbyRef.current =
      dealsLoadedOk &&
      !dealsError &&
      verifiedSalonsDeals.length === 0 &&
      !dealClasses.some((item) => item.format !== "online");
  }
  const dealsNothingNearby = dealsNothingNearbyRef.current;
  const onlineDealClasses = useMemo(
    () => dealClasses.filter((item) => item.format === "online"),
    [dealClasses],
  );

  const retryDeals = () => {
    fetchBusinessesDeals();
    fetchDealClasses();
  };

  const fetchBusinesses = async () => {
    try {
      setBusinessesLoading(true);
      setBusinessesError(false);
      let url = businessEndpoints.businesses();

      url = `${url}?sort=completed_appointments&direction=desc`;

      // if (userLocation?.lat && userLocation?.long) {
      //   url += `&latitude=${userLocation.lat}`;
      //   url += `&longitude=${userLocation.long}`;
      //   url += `&radius_km=20`;
      // }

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
          is_hiring?: boolean;
          has_active_class?: boolean;
          has_promotion?: boolean;
          owner?: { id?: number; name?: string | null } | null;
          owner_name?: string | null;
          portfolio_photos?: Array<{
            id: number;
            path: string;
            url: string;
          }>;
        }>;
      }>(url);

      if (response.success && response.data) {
        const mappedSalons: VerifiedSalon[] = response.data.map((item) => ({
          id: item.id,
          businessName: item.title,
          address: item.address,
          rating: item.average_rating || 0,
          reviewCount: item.ratings_count || 0,
          image: buildBusinessImageUrl(item),
          ownerName: getOwnerName(item),
          isHiring: item.is_hiring === true,
          hasClass: item.has_active_class === true,
          hasPromotion: item.has_promotion === true,
        }));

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

  const fetchProTipCards = async () => {
    try {
      setProTipLoading(true);
      setProTipError(false);
      const response = await ApiService.get<{
        success: boolean;
        data: {
          heading: string;
          subheading: string;
          action_label: string;
          benefit_label: string;
          standard_label: string;
          cards: Array<{
            image: string;
            title: string;
            action: string;
            benefit: string;
            standard: string;
          }>;
        };
      }>(generalEndpoints.proTipCards);

      if (response.success && response.data?.cards?.length) {
        setProTipData(response.data);
      }
    } catch (error) {
      if (isRequestCanceled(error)) return;
      Logger.error("Failed to fetch pro tip cards:", error);
      proTipData == null && setProTipError(true);
    } finally {
      setProTipLoading(false);
    }
  };

  const formatAppointmentDateTime = (date: string, time: string): string => {
    try {
      // Parse date format "MM/DD/YYYY"
      const dateParts = date.split("/");
      const month = parseInt(dateParts[0]);
      const day = parseInt(dateParts[1]);
      const year = parseInt(dateParts[2]);

      // Parse time format "HH:mm"
      const [hours, minutes] = time.split(":").map(Number);
      const dateObj = dayjs(new Date(year, month - 1, day, hours, minutes));

      // Format as "Day, Mon DD at H:MM AM/PM"
      return t("apptDetDateAtTime", {
        date: dateObj.format("ddd, MMM D"),
        time: dateObj.format("h:mm A"),
      });
    } catch (error) {
      return t("apptDetDateAtTime", { date, time });
    }
  };

  const formatMembershipInfo = (appointment: Appointment): string => {
    if (appointment.appointmentType === "subscription") {
      if (appointment.subscriptionVisits) {
        const left =
          appointment.subscriptionVisits.bookable ??
          appointment.subscriptionVisits.remaining;
        return `${t("subscription")} • ${t("bookingListVisitsLeft", {
          count: left,
        })}`;
      }
      return appointment.subscription || t("subscription");
    } else {
      // For service type, return service info
      if (
        Array.isArray(appointment.services) &&
        appointment.services.length > 0
      ) {
        return t("proServicesCount", {
          count: appointment.services.length,
        });
      }
      return t("service");
    }
  };

  const fetchAppointments = async () => {
    try {
      // Build params object
      const params: {
        status: string;
        page: number;
        per_page: number;
        from_date?: string;
        to_date?: string;
        appointment_type?: string;
      } = {
        status: "scheduled",
        page: 1,
        per_page: 6,
      };

      // Set from_date and to_date to today's date
      const today = dayjs();
      params.from_date = today.format("YYYY-MM-DD");
      params.to_date = today.format("YYYY-MM-DD");

      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: {
          data: Appointment[];
          meta: {
            current_page: number;
            per_page: number;
            total: number;
            last_page: number;
          };
        };
      }>(appointmentsEndpoints.list(params));

      const allAppointments: Appointment[] = [];

      if (response.success && response.data?.data) {
        allAppointments.push(...response.data.data);
      }

      // Map API appointments to AppointmentCard format
      const mappedAppointments: AppointmentCard[] = allAppointments.map(
        (appointment) => {
          const imageUrl = appointment.businessLogoUrl
            ? appointment.businessLogoUrl.startsWith("http://") ||
              appointment.businessLogoUrl.startsWith("https://")
              ? appointment.businessLogoUrl
              : process.env.EXPO_PUBLIC_API_BASE_URL +
                appointment.businessLogoUrl
            : (getDefaultBusinessLogo());

          const staffImageUrl = appointment.staffImage
            ? appointment.staffImage.startsWith("http://") ||
              appointment.staffImage.startsWith("https://")
              ? appointment.staffImage
              : process.env.EXPO_PUBLIC_API_BASE_URL + appointment.staffImage
            : (getDefaultAvatarImage());

          const dateTime = formatAppointmentDateTime(
            appointment.appointmentDate,
            appointment.appointmentTime,
          );

          const membershipInfo = formatMembershipInfo(appointment);

          const staffName =
            appointment.staffId && appointment.staffName
              ? appointment.staffIsOwner
                ? `${appointment.staffName} · ${t("owner")}`
                : appointment.staffName
              : t("bkFlowAnyone");

          const serviceData =
            appointment.appointmentType === "subscription"
              ? appointment.subscriptionServices
              : appointment.services;

          const name =
            serviceData && serviceData.length > 0
              ? serviceData.map((service: any) => service.name).join(" + ")
              : t("services");

          return {
            id: appointment.id,
            badgeText: t("upcomingAppointment"),
            dateTime: dateTime,
            businessLogoUrl: imageUrl,
            services: name,
            membershipInfo: membershipInfo,
            staffName: staffName,
            staffImage: staffImageUrl,
            originalAppointment: appointment,
          };
        },
      );

      setAppointments(mappedAppointments);
    } catch (error) {
      if (isRequestCanceled(error)) return;
      Logger.error("Failed to fetch appointments:", error);
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (userRole === "customer") {
        fetchAppointments();
        fetchFavoriteBusinesses();
      } else {
        setFavoriteBusinesses([]);
        setFavoritesError(false);
        setFavoritesLoading(false);
      }
      if (isCusotmerandGuest) {
        fetchCategories();
        fetchBusinesses();
        fetchBusinessesDeals();
        fetchDealClasses();
        fetchProTipCards();
      }
    }, []),
  );

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
    const calls: Array<Promise<unknown> | void> = [onRefreshExtra?.()];
    if (userRole === "customer") {
      calls.push(fetchAppointments(), fetchFavoriteBusinesses());
    }
    if (isCusotmerandGuest) {
      calls.push(
        fetchCategories(),
        fetchBusinesses(),
        fetchBusinessesDeals(),
        fetchDealClasses(),
        fetchProTipCards(),
      );
    }
    try {
      await Promise.allSettled(calls);
    } finally {
      setRefreshing(false);
    }
  };

  // Reload the deal lists once the location arrives or changes (the focus
  // effect above has [] deps). Skips the first run: focus already loaded.
  const dealsLocationKey = dealsLocationRef.current
    ? `${dealsLocationRef.current.latitude},${dealsLocationRef.current.longitude}`
    : "";
  const dealsLocationKeyRef = useRef(dealsLocationKey);
  useEffect(() => {
    if (dealsLocationKeyRef.current === dealsLocationKey) return;
    dealsLocationKeyRef.current = dealsLocationKey;
    if (!isCusotmerandGuest) return;
    fetchBusinessesDeals();
    fetchDealClasses();
  }, [dealsLocationKey, isCusotmerandGuest]);

  // Reel previews play only while at least half the reels row is on screen
  const scrollYRef = useRef(0);
  const viewportHRef = useRef(0);
  const reelsBoxRef = useRef<{ y: number; h: number } | null>(null);
  const [reelsInView, setReelsInView] = useState(false);
  const updateReelsInView = useCallback(() => {
    const box = reelsBoxRef.current;
    const viewH = viewportHRef.current;
    if (!box || box.h <= 0 || viewH <= 0) return;
    const top = scrollYRef.current;
    const shown =
      Math.min(box.y + box.h, top + viewH) - Math.max(box.y, top);
    const next = shown >= box.h / 2;
    setReelsInView((prev) => (prev === next ? prev : next));
  }, []);

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      nestedScrollEnabled
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={theme.primary}
          colors={[theme.primary]}
        />
      }
      scrollEventThrottle={100}
      onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
        scrollYRef.current = e.nativeEvent.contentOffset.y;
        updateReelsInView();
      }}
      onLayout={(e: LayoutChangeEvent) => {
        viewportHRef.current = e.nativeEvent.layout.height;
        updateReelsInView();
      }}
    >
      <CategorySection
        selectedCategory={selectedCategory}
        onCategorySelect={(categoryId) => {
          dispatch(setSelectedCategory(categoryId));
          router.push("/dashboard/(explore)" as any);
        }}
        onCategoryScrollingChange={(isScrolling) => {
          isCategoryScrollingRef.current = isScrolling;
        }}
        categories={categories}
        categoriesLoading={categoriesLoading}
        categoriesError={categoriesError}
        onRetry={fetchCategories}
      />

      {isCusotmerandGuest && (
        <View style={{ marginTop: moderateHeightScale(14) }}>
          <FreshyTryOnBanner
            onPress={() => {
              if (isGuest) {
                dispatch(setGuestModeModalVisible(true));
                return;
              }
              router.push({
                pathname: "/(main)/aiTools/toolList",
                params: { mode: "aiTools" },
              } as any);
            }}
          />
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t("freshPassDeals")}</Text>
        {dealsNothingNearby ||
        (!dealsLoading &&
          !dealsError &&
          !(dealClassesLoading && !dealClassesLoaded) &&
          verifiedSalonsDeals.length === 0 &&
          dealClasses.length === 0) ? (
          // Nothing nearby: full-width Invite a Pro card (same edges as the
          // Marketplace banner). Online classes left → row card after them.
          onlineDealClasses.length === 0 ? (
            // Row card (same height as the business deal card), full width.
            <InviteProBanner
              variant="row"
              style={{
                width: "auto",
                alignSelf: "stretch",
                marginHorizontal: moderateWidthScale(16),
              }}
            />
          ) : (
          <ShowBusiness
            businessesLoading={false}
            businessesError={false}
            verifiedSalons={[]}
            onRetry={retryDeals}
            classes={onlineDealClasses}
            showInviteBanner
          />
          )
        ) : (
          <ShowBusiness
            businessesLoading={
              dealsLoading ||
              (!dealClassesLoaded && verifiedSalonsDeals.length === 0)
            }
            businessesError={dealsError}
            verifiedSalons={verifiedSalonsDeals}
            onRetry={retryDeals}
            classes={dealClasses}
            showInviteBanner
          />
        )}
      </View>

      {isCusotmerandGuest && (
        <View style={styles.section}>
          <MarketplaceBanner
            onPress={() =>
              router.push("/(main)/marketplace" as any)
            }
          />
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t("recommended")}</Text>
        {!businessesLoading &&
        !businessesError &&
        verifiedSalons.length === 0 ? (
          <InviteProBanner variant="standalone" />
        ) : (
          <ShowBusiness
            businessesLoading={businessesLoading}
            businessesError={businessesError}
            verifiedSalons={verifiedSalons}
            onRetry={fetchBusinesses}
          />
        )}
      </View>

      {userRole === "customer" && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.favoriteSectionTitle}>
              {t("favoriteBusinesses")}
            </Text>
            {favoriteBusinesses.length > 3 && (
              <Text
                style={styles.sectionViewMore}
                onPress={() =>
                  router.push("/(main)/dashboard/(home)/favourite" as any)
                }
              >
                {t("seeAll")}
              </Text>
            )}
          </View>
          {!favoritesLoading &&
          !favoritesError &&
          favoriteBusinesses.length === 0 ? (
            <View style={styles.emptyCard}>
              <MaterialIcons
                name="favorite-border"
                size={moderateWidthScale(32)}
                color={theme.lightGreen}
              />
              <Text style={styles.emptyText}>
                {t("homeEmptyFavorites")}
              </Text>
            </View>
          ) : (
            <ShowFavorites
              favorites={favoriteBusinesses}
              loading={favoritesLoading}
              error={favoritesError}
              onRetry={fetchFavoriteBusinesses}
            />
          )}
        </View>
      )}

      <View
        onLayout={(e: LayoutChangeEvent) => {
          const { y, height } = e.nativeEvent.layout;
          reelsBoxRef.current = { y, h: height };
          updateReelsInView();
        }}
      >
        <HomeReelsSection inView={reelsInView} refreshKey={refreshKey} />
      </View>

      {/* Find Jobs banner under the reels (client 12-07); tap = coming soon */}
      <FindJobsBanner style={styles.givesBack} />

      <HomeAvailableNowSection refreshKey={refreshKey} />

      <HomeSlotOffersSection refreshKey={refreshKey} />

      {userRole === "customer" && appointments.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {t("upcomingAppointment")}
          </Text>
          <ShowAppointments appointments={appointments} />
        </View>
      )}

      {/* FreshPass Gives Back, right above Pro Tips (moved 12-07; was below
          the reels). Signed-in customers only; renders nothing when off */}
      {userRole === "customer" && !isGuest && (
        <GivesBackBanner
          refreshKey={refreshKey}
          style={styles.givesBack}
        />
      )}

      <View style={styles.section}>
        <ShowProTips
          heading={serverText(proTipData?.heading, "homeProTipsHeading")}
          subheading={serverText(
            proTipData?.subheading,
            "homeProTipsSubheading",
          )}
          actionLabel={serverText(proTipData?.action_label, "tipDetailAction")}
          benefitLabel={serverText(
            proTipData?.benefit_label,
            "tipDetailBenefit",
          )}
          standardLabel={serverText(
            proTipData?.standard_label,
            "tipDetailStandard",
          )}
          cards={proTipData?.cards ?? []}
          loading={proTipLoading}
          error={proTipError}
          onRetry={fetchProTipCards}
          onCardPress={(item) => {
            router.push({
              pathname: "/(main)/tipDetail",
              params: {
                title: item.title,
                slug: item.slug,
              },
            } as any);
          }}
        />
      </View>
    </ScrollView>
  );
}
