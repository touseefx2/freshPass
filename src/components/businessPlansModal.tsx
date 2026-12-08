import React, { useMemo, useState, useEffect, useCallback } from "react";
import {
  Modal,
  StyleSheet,
  View,
  TouchableOpacity,
  Text,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Platform,
  Alert,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useAppDispatch, useTheme } from "@/src/hooks/hooks";
import { useTranslation } from "react-i18next";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
  heightScale,
  iconScale,
} from "@/src/theme/dimensions";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiService } from "@/src/services/api";
import { businessEndpoints } from "@/src/services/endpoints";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Button from "@/src/components/button";
import { PaymentSheet, useStripe } from "@stripe/stripe-react-native";
import {
  ensureStripeReady,
  fetchPaymentSheetParams,
} from "@/src/services/stripeService";
import {
  fetchAppleIntroOfferEligibility,
  purchaseAndVerifyBusinessPlanIosIap,
  resolveIosBusinessPlanProductId,
  type AppleAddonProduct,
} from "@/src/services/iapService";
import { resolveTrialDays } from "@/src/services/remoteConfigService";
import { useAppSelector } from "@/src/hooks/hooks";
import NotificationBanner from "@/src/components/notificationBanner";
import { Skeleton } from "@/src/components/skeletons";
import RetryButton from "@/src/components/retryButton";
import { fetchUserStatus } from "../state/thunks/businessThunks";
import {
  setBusinessPlanPurchasedCongratsVisible,
  setSuppressBusinessPlansAutoOpen,
} from "@/src/state/slices/generalSlice";
import WebViewModal from "@/src/components/webViewModal";
import { useApplePlanPrices } from "@/src/hooks/useApplePrices";
import {
  PlanIncludesSection,
  PromotionAddOnBox,
  formatPlanMoney,
} from "@/src/components/planIncludes";

const TERMS_AND_CONDITIONS_URL = process.env.EXPO_PUBLIC_TERMS_URL || "";
const PRIVACY_POLICY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || "";

const isUnlimitedPlan = (plan: SubscriptionPlan): boolean => {
  const planType = plan.planType?.toLowerCase() ?? "";
  const name = plan.name?.toLowerCase() ?? "";
  return planType.includes("unlimited") || name.includes("unlimited");
};

const isSoloPlan = (plan: SubscriptionPlan): boolean => {
  if (plan.is_solo === true) return true;
  if (plan.is_solo === false) return false;
  const name = plan.name?.toLowerCase() ?? "";
  const planType = plan.planType?.toLowerCase() ?? "";
  return name.includes("solo") || planType.includes("solo");
};

type PlanTab = "solo" | "business";

const extractSelectedBusinessPlanId = (payload: unknown): number | null => {
  if (payload == null || typeof payload !== "object") return null;
  const data = payload as Record<string, unknown>;

  const candidates = [
    data.selected_business_plan_id,
    data.selectedBusinessPlanId,
    data.plan_id,
    data.planId,
    data.id,
  ];

  for (const value of candidates) {
    const parsed =
      typeof value === "number"
        ? value
        : typeof value === "string"
          ? Number.parseInt(value, 10)
          : NaN;
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }

  const nestedPlan =
    data.plan ?? data.selected_business_plan ?? data.subscription_plan;
  if (nestedPlan && typeof nestedPlan === "object") {
    const planObj = nestedPlan as Record<string, unknown>;
    const nestedId = planObj.id ?? planObj.plan_id ?? planObj.planId;
    const parsed =
      typeof nestedId === "number"
        ? nestedId
        : typeof nestedId === "string"
          ? Number.parseInt(nestedId, 10)
          : NaN;
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }

  return null;
};

interface SubscriptionPlan {
  id: number;
  name: string;
  description: string;
  price: string;
  planType: string;
  active: boolean;
  visits: number | null;
  createdAt: string;
  services: any[];
  is_solo?: boolean;
  appleProductId?: string | null;
  appleAddonProducts?: AppleAddonProduct[];
}

interface AdditionalService {
  id: number;
  name: string;
  price: string;
  type: string;
  active: boolean;
  createdAt: string;
}

interface BusinessPlansModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  /** When true, hide Solo tab and only show Business plans (e.g. Solo → Business upgrade). */
  businessOnly?: boolean;
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    modalOverlay: {
      flex: 1,
      backgroundColor: theme.background,
    },
    modalContainer: {
      flex: 1,
      backgroundColor: theme.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: moderateWidthScale(20),
      paddingVertical: moderateHeightScale(16),
    },
    headerWrap: {
      backgroundColor: theme.background,
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
    },
    planTabBar: {
      paddingHorizontal: moderateWidthScale(20),
      paddingBottom: moderateHeightScale(14),
    },
    headerTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      flex: 1,
    },
    closeButton: {
      padding: moderateWidthScale(8),
      marginLeft: moderateWidthScale(12),
    },
    introSection: {
      flexDirection: "column",
      paddingLeft: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(14),
      paddingRight: moderateWidthScale(4),
      borderLeftWidth: 4,
      borderLeftColor: theme.buttonBack,
      borderRadius: moderateWidthScale(2),
      backgroundColor: theme.lightGreen05,
    },
    introSectionRow: {
      flexDirection: "row",
      alignItems: "center",
    },
    introSectionRowSecond: {
      marginTop: moderateHeightScale(10),
    },
    introIconWrap: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(20),
      backgroundColor: theme.lightGreen1,
      alignItems: "center",
      justifyContent: "center",
      marginRight: moderateWidthScale(14),
    },
    introRow: {
      flex: 1,
    },
    introText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      lineHeight: fontSize.size22,
    },
    introTextBold: {
      fontFamily: fonts.fontBold,
    },
    introTextMargin: {
      marginTop: 0,
    },
    content: {
      flex: 1,
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(20),
    },
    errorContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(20),
    },
    errorText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      textAlign: "center",
      marginBottom: moderateHeightScale(16),
    },
    plansContainer: {
      gap: moderateHeightScale(20),
      paddingBottom: moderateHeightScale(30),
    },
    planCard: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      padding: moderateWidthScale(20),
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    shadow: {
      shadowColor: theme.shadow,
      shadowOffset: {
        width: 0,
        height: 2,
      },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 3,
    },
    planHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      marginBottom: moderateHeightScale(12),
    },
    planName: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      flex: 1,
    },
    planPriceContainer: {
      alignItems: "flex-end",
    },
    planPrice: {
      fontSize: fontSize.size24,
      fontFamily: fonts.fontExtraBold,
      color: theme.buttonBack,
    },
    planPricePeriod: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      marginTop: moderateHeightScale(2),
    },
    subscriptionPeriodRow: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: moderateHeightScale(12),
      paddingVertical: moderateHeightScale(8),
      paddingHorizontal: moderateWidthScale(12),
      backgroundColor: theme.lightGreen05,
      borderRadius: moderateWidthScale(8),
    },
    subscriptionPeriodText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      flex: 1,
    },
    disclosureText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      lineHeight: fontSize.size18,
      marginTop: moderateHeightScale(8),
      marginBottom: moderateHeightScale(4),
    },
    legalText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      lineHeight: fontSize.size18,
      textAlign: "center",
      marginTop: moderateHeightScale(12),
    },
    legalLink: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.buttonBack,
      textDecorationLine: "underline",
    },
    planDescription: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      marginBottom: moderateHeightScale(16),
      lineHeight: fontSize.size20,
    },
    planDetails: {
      marginBottom: moderateHeightScale(20),
    },
    billingPeriodLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      marginBottom: moderateHeightScale(8),
    },
    detailRow: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: moderateHeightScale(8),
    },
    detailIcon: {
      marginRight: moderateWidthScale(8),
    },
    detailText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      flex: 1,
    },
    subscribeButton: {
      marginTop: moderateHeightScale(8),
    },
    addOnSection: {
      marginTop: moderateHeightScale(18),
      gap: moderateHeightScale(10),
      marginBottom: moderateHeightScale(16),
      // paddingTop: moderateHeightScale(16),
      // borderTopWidth: 1,
      // borderTopColor: theme.borderLight,
    },
    priceRows: {
      gap: moderateHeightScale(6),
      marginBottom: moderateHeightScale(4),
    },
    priceRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    priceRowText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    priceDivider: {
      height: 1,
      backgroundColor: theme.borderLight,
      marginVertical: moderateHeightScale(6),
    },
    totalText: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    addOnTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(12),
    },
    serviceCheckboxRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(12),
      backgroundColor: theme.lightGreen07,
      borderRadius: moderateWidthScale(10),
      marginBottom: moderateHeightScale(8),
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    checkbox: {
      width: moderateWidthScale(22),
      height: moderateWidthScale(22),
      borderRadius: moderateWidthScale(6),
      borderWidth: 2,
      alignItems: "center",
      justifyContent: "center",
      marginRight: moderateWidthScale(12),
    },
    checkboxUnchecked: {
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    checkboxChecked: {
      borderColor: theme.buttonBack,
      backgroundColor: theme.buttonBack,
    },
    serviceRowContent: {
      flex: 1,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    serviceName: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      flex: 1,
    },
    servicePrice: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.buttonBack,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(20),
    },
    emptyText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      textAlign: "center",
    },
    planTabRow: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.lightGreen07,
      borderRadius: moderateWidthScale(999),
      padding: moderateWidthScale(3),
      gap: moderateWidthScale(2),
    },
    planTab: {
      minWidth: moderateWidthScale(88),
      paddingVertical: moderateHeightScale(8),
      paddingHorizontal: moderateWidthScale(18),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: moderateWidthScale(999),
      backgroundColor: "transparent",
    },
    planTabActive: {
      backgroundColor: theme.buttonBack,
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.18,
      shadowRadius: 3,
      elevation: 2,
    },
    planTabText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      letterSpacing: 0.3,
    },
    planTabTextActive: {
      color: theme.white,
      fontFamily: fonts.fontBold,
    },
    processingOverlay: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0, 0, 0, 0.5)",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 1000,
    },
    processingContainer: {
      backgroundColor: theme.background,
      borderRadius: moderateWidthScale(16),
      padding: moderateWidthScale(24),
      alignItems: "center",
      justifyContent: "center",
      minWidth: widthScale(120),
      minHeight: heightScale(120),
    },
    processingText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.text,
      marginTop: moderateHeightScale(16),
      textAlign: "center",
    },
  });

function BusinessPlansModalContent({
  visible,
  onClose,
  onSuccess,
  businessOnly = false,
}: BusinessPlansModalProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const insets = useSafeAreaInsets();
  // Android 3-button nav bar is tall (~48dp) — give the plan list extra room at the bottom.
  const extraBottomSpace =
    Platform.OS === "android" && insets.bottom >= 40
      ? moderateHeightScale(60)
      : 0;
  const { showBanner } = useNotificationContext();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const user = useAppSelector((state: any) => state.user);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  /** iPhone: Apple's local price (CAD in Canada...), backend USD otherwise */
  const applePrices = useApplePlanPrices(plans);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiError, setApiError] = useState(false);
  const [subscribingPlanId, setSubscribingPlanId] = useState<number | null>(
    null,
  );
  const [processingPayment, setProcessingPayment] = useState(false);
  const [isSetupIntent, setIsSetupIntent] = useState(false);
  const [additionalServices, setAdditionalServices] = useState<
    AdditionalService[]
  >([]);
  const [loadingAdditionalServices, setLoadingAdditionalServices] =
    useState(false);
  const [selectedServicesByPlanId, setSelectedServicesByPlanId] = useState<
    Record<number, number[]>
  >({});
  const [hasUsedTrial, setHasUsedTrial] = useState(false);
  /** Backend trial status answered (or failed) for this open */
  const [trialStatusReady, setTrialStatusReady] = useState(false);
  /**
   * iPhone: Apple's own answer, per Apple ID. undefined = still checking,
   * null = check failed → fall back to the backend answer.
   */
  const [appleTrialEligible, setAppleTrialEligible] = useState<
    boolean | null | undefined
  >(undefined);
  const [trialDays, setTrialDays] = useState("");
  const [activeTab, setActiveTab] = useState<PlanTab>("solo");
  const [selectedBusinessPlanId, setSelectedBusinessPlanId] = useState<
    number | null
  >(null);
  const isIos = Platform.OS === "ios";
  /**
   * Trial only when the backend AND (on iPhone) Apple both say yes; until both
   * have answered, show Subscribe so we never promise a trial Apple refuses.
   */
  const showSubscribeInsteadOfTrial =
    hasUsedTrial ||
    !trialStatusReady ||
    (isIos && (appleTrialEligible === false || appleTrialEligible === undefined));
  const dispatch = useAppDispatch();
  const [webViewUrl, setWebViewUrl] = useState("");
  const [webViewTitle, setWebViewTitle] = useState("");
  const [webViewVisible, setWebViewVisible] = useState(false);

  const handleTermsPress = useCallback(() => {
    if (!TERMS_AND_CONDITIONS_URL) {
      Alert.alert(t("error"), `${t("termsOfUse")} ${t("urlNotConfigured")}`);
      return;
    }
    setWebViewUrl(TERMS_AND_CONDITIONS_URL);
    setWebViewTitle(t("termsOfUse"));
    setWebViewVisible(true);
  }, [t]);

  const handlePrivacyPress = useCallback(() => {
    if (!PRIVACY_POLICY_URL) {
      Alert.alert(t("error"), `${t("privacyPolicy")} ${t("urlNotConfigured")}`);
      return;
    }
    setWebViewUrl(PRIVACY_POLICY_URL);
    setWebViewTitle(t("privacyPolicy"));
    setWebViewVisible(true);
  }, [t]);

  const getTrialDisclosure = useCallback(
    (totalPrice: string) => {
      const days = parseInt(trialDays, 10);
      if (!showSubscribeInsteadOfTrial && days > 0) {
        return t("businessPlanTrialDisclosure", {
          trialDays,
          price: totalPrice,
        });
      }
      return t("businessPlanRenewalDisclosure", { price: totalPrice });
    },
    [showSubscribeInsteadOfTrial, t, trialDays],
  );

  const standardPlans = useMemo(
    () => plans.filter((plan) => !isUnlimitedPlan(plan)),
    [plans],
  );

  const soloPlans = useMemo(
    () => standardPlans.filter((plan) => isSoloPlan(plan)),
    [standardPlans],
  );

  const businessPlans = useMemo(
    () => standardPlans.filter((plan) => !isSoloPlan(plan)),
    [standardPlans],
  );

  const usePlanTabs =
    !businessOnly && soloPlans.length > 0 && businessPlans.length > 0;
  // Solo / Business switch sits fixed in the header (not in the scroll).
  const showHeaderTabs =
    usePlanTabs && !apiError && !(loading && plans.length === 0);

  const visiblePlans = useMemo(() => {
    if (businessOnly) return businessPlans;
    if (!usePlanTabs) return standardPlans;
    return activeTab === "solo" ? soloPlans : businessPlans;
  }, [
    businessOnly,
    usePlanTabs,
    activeTab,
    standardPlans,
    soloPlans,
    businessPlans,
  ]);

  useEffect(() => {
    if (businessOnly) {
      setActiveTab("business");
      return;
    }

    if (!usePlanTabs) return;

    if (selectedBusinessPlanId != null) {
      const matched = standardPlans.find(
        (plan) => plan.id === selectedBusinessPlanId,
      );
      if (matched) {
        setActiveTab(isSoloPlan(matched) ? "solo" : "business");
        return;
      }
    }

    setActiveTab("solo");
  }, [businessOnly, usePlanTabs, selectedBusinessPlanId, standardPlans]);

  const [localBanner, setLocalBanner] = useState<{
    visible: boolean;
    title: string;
    message: string;
    type: "success" | "error" | "warning" | "info";
  }>({
    visible: false,
    title: "",
    message: "",
    type: "info",
  });

  const fetchPlans = async () => {
    setLoading(true);
    setError(null);
    setApiError(false);
    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: {
          data: SubscriptionPlan[];
        };
      }>(businessEndpoints.subscriptionPlans());

      if (response.success && response.data?.data) {
        const nextPlans = response.data.data;
        setPlans(nextPlans);
        if (isIos) {
          const missingAppStoreConfig = nextPlans.some(
            (plan) => !plan.appleProductId?.trim(),
          );
          if (missingAppStoreConfig) {
            setLocalBanner({
              visible: true,
              title: t("error"),
              message: t("appStoreConfigNotSet"),
              type: "error",
            });
          }
        }
      } else {
        setError(t("failedToLoadSubscriptionPlans"));
        setApiError(true);
      }
    } catch (err: any) {
      setError(err.message || t("failedToLoadSubscriptionPlans"));
      setApiError(true);
      showBanner(
        t("error"),
        err.message || t("failedToLoadSubscriptionPlans"),
        "error",
        2500,
      );
    } finally {
      setLoading(false);
    }
  };

  const fetchTrialStatus = async () => {
    try {
      const response = await ApiService.get<{
        success?: boolean;
        message?: string;
        data?: {
          businessId: number;
          hasUsedTrial: boolean;
          trialAvailable: boolean;
          trialPeriodDays: number;
          trialStartedAt: string | null;
          trialEndedAt: string | null;
        };
        businessId?: number;
        hasUsedTrial?: boolean;
        trialAvailable?: boolean;
        trialPeriodDays?: number;
        trialStartedAt?: string | null;
        trialEndedAt?: string | null;
      }>(businessEndpoints.trialStatus);

      const trialData =
        response?.data && typeof response.data.hasUsedTrial === "boolean"
          ? response.data
          : response;

      if (typeof trialData?.hasUsedTrial === "boolean") {
        setHasUsedTrial(trialData.hasUsedTrial);
      }
    } catch {
      // Keep default (trial available) if status fetch fails
      setHasUsedTrial(false);
    } finally {
      setTrialStatusReady(true);
    }
  };

  const fetchSelectedBusinessPlan = async () => {
    try {
      const response = await ApiService.get<{
        success: boolean;
        message?: string;
        data?: unknown;
      }>(businessEndpoints.moduleData("selected-business-plan"));

      if (response.success) {
        const planId = extractSelectedBusinessPlanId(response.data);
        setSelectedBusinessPlanId(planId);
      } else {
        setSelectedBusinessPlanId(null);
      }
    } catch {
      setSelectedBusinessPlanId(null);
    }
  };

  const fetchAdditionalServices = async () => {
    setLoadingAdditionalServices(true);
    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: AdditionalService[];
      }>(businessEndpoints.additionalServices("business"));

      if (response.success && response.data) {
        setAdditionalServices(response.data);
      }
    } catch {
      // Silent fail; add-ons section will just be empty
    } finally {
      setLoadingAdditionalServices(false);
    }
  };

  const toggleServiceForPlan = (planId: number, serviceId: number) => {
    const current = selectedServicesByPlanId[planId] ?? [];
    const isSelected = current.includes(serviceId);
    if (!isSelected && isIos) {
      const plan = plans.find((item) => item.id === planId);
      const hasAddonProductId = Boolean(
        plan?.appleAddonProducts?.find(
          (addon) =>
            addon.active !== false &&
            addon.additionalServiceId === serviceId &&
            addon.productId?.trim(),
        ),
      );
      if (!hasAddonProductId) {
        setLocalBanner({
          visible: true,
          title: t("error"),
          message: t("appStoreConfigNotSet"),
          type: "error",
        });
      }
    }

    setSelectedServicesByPlanId((prev) => {
      const selected = prev[planId] ?? [];
      const alreadySelected = selected.includes(serviceId);
      const next = alreadySelected
        ? selected.filter((id) => id !== serviceId)
        : [...selected, serviceId];
      return { ...prev, [planId]: next };
    });
  };

  const isServiceSelectedForPlan = (planId: number, serviceId: number) =>
    (selectedServicesByPlanId[planId] ?? []).includes(serviceId);

  const activeAddOns = additionalServices.filter((s) => s.active);
  const showTrialCopy =
    !showSubscribeInsteadOfTrial && Number.parseInt(trialDays, 10) > 0;

  const getTotalPriceForPlan = (plan: SubscriptionPlan): string => {
    const planPriceNum = parseFloat(plan.price) || 0;
    const selectedIds = selectedServicesByPlanId[plan.id] ?? [];
    const addOnTotal = additionalServices
      .filter((s) => selectedIds.includes(s.id))
      .reduce((sum, s) => sum + (parseFloat(s.price) || 0), 0);
    const total = planPriceNum + addOnTotal;
    return total.toFixed(2);
  };

  /** Apple SKUs of every plan + add-on: any of them gives the group id */
  const appleTrialProductIds = useMemo(
    () =>
      plans
        .flatMap((plan) => [
          plan.appleProductId ?? "",
          ...(plan.appleAddonProducts ?? []).map((addon) => addon?.productId ?? ""),
        ])
        .filter(Boolean)
        .sort()
        .join(","),
    [plans],
  );

  useEffect(() => {
    if (!visible || !isIos) return;
    if (!appleTrialProductIds) {
      // No Apple SKUs (plans loading / not set up): can't ask Apple → backend decides
      setAppleTrialEligible(null);
      return;
    }
    // New SKUs: wait for Apple's answer before promising a trial
    setAppleTrialEligible(undefined);
    let cancelled = false;
    void fetchAppleIntroOfferEligibility(appleTrialProductIds.split(",")).then(
      (eligible) => {
        if (!cancelled) setAppleTrialEligible(eligible);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [visible, isIos, appleTrialProductIds]);

  useEffect(() => {
    if (visible) {
      setSelectedBusinessPlanId(null);
      setTrialStatusReady(false);
      fetchPlans();
      fetchAdditionalServices();
      void fetchSelectedBusinessPlan();
      void resolveTrialDays()
        .then(setTrialDays)
        .catch((err: unknown) => {
          setTrialDays("");
          const message =
            err instanceof Error
              ? err.message
              : t("bizPlansPurchaseConfigMissing");
          setLocalBanner({
            visible: true,
            title: t("error"),
            message,
            type: "error",
          });
        });
      fetchTrialStatus();
    }
  }, [visible, t]);

  const finishSubscriptionSuccess = () => {
    onSuccess?.();
    dispatch(setSuppressBusinessPlansAutoOpen(true));
    onClose();
    dispatch(fetchUserStatus({ showError: false }));
    setTimeout(() => {
      dispatch(setBusinessPlanPurchasedCongratsVisible(true));
    }, 350);
  };

  const completeSubscriptionSuccess = async (_isTrial: boolean) => {
    setProcessingPayment(true);
    setTimeout(() => {
      setProcessingPayment(false);
      finishSubscriptionSuccess();
    }, 2500);
  };

  const handleIapSubscribe = async (
    planId: number,
    selectedAddOns: number[],
  ) => {
    const plan = plans.find((item) => item.id === planId);
    if (!plan) {
      throw new Error(t("appStoreConfigNotSet"));
    }

    let productId: string;
    try {
      productId = resolveIosBusinessPlanProductId(plan, selectedAddOns);
    } catch {
      throw new Error(t("appStoreConfigNotSet"));
    }

    await purchaseAndVerifyBusinessPlanIosIap({
      productId,
      planId,
      additionalServiceIds: selectedAddOns,
    });

    finishSubscriptionSuccess();
  };

  const handleStripeSubscribe = async (
    planId: number,
    selectedAddOns: number[],
  ) => {
    setIsSetupIntent(false);

    // Retry Stripe key from API if startup fetch failed (e.g. no network)
    await ensureStripeReady();

    const {
      paymentIntent,
      customerSessionClientSecret,
      ephemeralKey,
      customer,
      setupIntent,
    } = await fetchPaymentSheetParams(planId, selectedAddOns);

    const paymentConfig: any = {
      merchantDisplayName: "Fresh Pass",
      link: { display: PaymentSheet.LinkDisplay.NEVER },
      customerId: customer,
      allowsDelayedPaymentMethods: false,
      defaultBillingDetails: {
        name: user.name || undefined,
        email: user.email || undefined,
      },
      customFlow: false,
    };

    if (customerSessionClientSecret) {
      paymentConfig.customerSessionClientSecret = customerSessionClientSecret;
    } else if (ephemeralKey) {
      paymentConfig.customerEphemeralKeySecret = ephemeralKey;
    } else {
      throw new Error(
        "Either customerSessionClientSecret or ephemeralKey must be provided",
      );
    }

    if (setupIntent && setupIntent.includes("_secret_")) {
      paymentConfig.setupIntentClientSecret = setupIntent;
      if (!showSubscribeInsteadOfTrial) {
        paymentConfig.primaryButtonLabel = t("bizPlansStartFreeTrial", {
          days: trialDays,
        });
      }
      setIsSetupIntent(true);
    } else if (paymentIntent && paymentIntent.trim() !== "") {
      setIsSetupIntent(false);
      paymentConfig.paymentIntentClientSecret = paymentIntent;
    } else if (setupIntent) {
      throw new Error(
        "SetupIntent must be in client secret format (seti_xxxxx_secret_xxxxx).",
      );
    } else {
      throw new Error("Either setupIntent or paymentIntent must be provided");
    }

    const { error: initError } = await initPaymentSheet(paymentConfig);
    if (initError) {
      throw new Error(initError.message || t("apptDetPaymentInitFailed"));
    }

    const { error: presentError } = await presentPaymentSheet();
    if (presentError) {
      if (!presentError.code?.includes("Canceled")) {
        setLocalBanner({
          visible: true,
          title: t("apptDetPaymentFailed"),
          message: presentError.message || t("apptDetPaymentNotCompleted"),
          type: "error",
        });
        setTimeout(() => {
          setLocalBanner((prev) => ({ ...prev, visible: false }));
        }, 2500);
      }
      return;
    }

    await completeSubscriptionSuccess(!!setupIntent?.includes("_secret_"));
  };

  const handleTrialPress = (planId: number) => {
    handleSubscribe(planId);
  };

  const handleSubscribe = async (planId: number) => {
    setSubscribingPlanId(planId);

    try {
      if (!trialDays.trim()) {
        throw new Error(t("bizPlansPurchaseConfigMissing"));
      }

      const selectedAddOns = selectedServicesByPlanId[planId] ?? [];

      if (isIos) {
        await handleIapSubscribe(planId, selectedAddOns);
        return;
      }

      await handleStripeSubscribe(planId, selectedAddOns);
    } catch (err: unknown) {
      const error = err as {
        data?: { message?: string; error?: string };
        message?: string;
      };
      let errorMessage =
        error.data?.message ??
        error.data?.error ??
        error.message ??
        t("apptDetPaymentProcessFailed");

      if (errorMessage.toLowerCase().includes("cancel")) {
        return;
      }

      setLocalBanner({
        visible: true,
        title: t("error"),
        message: errorMessage,
        type: "error",
      });
      setTimeout(() => {
        setLocalBanner((prev) => ({ ...prev, visible: false }));
      }, 2500);
    } finally {
      setSubscribingPlanId(null);
    }
  };

  if (!visible) return null;

  return (
    <View
      style={[
        styles.modalOverlay,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom + moderateHeightScale(20),
        },
      ]}
    >
      <View style={styles.modalContainer}>
        <View style={styles.headerWrap}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{t("businessPlans")}</Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              activeOpacity={0.7}
            >
              <Feather name="x" size={iconScale(24)} color={theme.darkGreen} />
            </TouchableOpacity>
          </View>
          {showHeaderTabs ? (
            <View style={styles.planTabBar}>
              <View style={styles.planTabRow}>
                <TouchableOpacity
                  style={[
                    styles.planTab,
                    activeTab === "solo" && styles.planTabActive,
                  ]}
                  onPress={() => setActiveTab("solo")}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.planTabText,
                      activeTab === "solo" && styles.planTabTextActive,
                    ]}
                  >
                    {t("solo")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.planTab,
                    activeTab === "business" && styles.planTabActive,
                  ]}
                  onPress={() => setActiveTab("business")}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.planTabText,
                      activeTab === "business" && styles.planTabTextActive,
                    ]}
                  >
                    {t("business")}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>

        {loading && plans.length === 0 ? (
          <Skeleton screenType="BusinessPlans" styles={styles} />
        ) : apiError ? (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>{error}</Text>
            <RetryButton onPress={fetchPlans} loading={loading} />
          </View>
        ) : standardPlans.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>
              {t("noSubscriptionPlansAvailable")}
            </Text>
          </View>
        ) : (
          <ScrollView
            style={styles.content}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.plansContainer,
              extraBottomSpace > 0 && {
                paddingBottom: moderateHeightScale(30) + extraBottomSpace,
              },
            ]}
          >
            {visiblePlans.map((plan) => {
              const planIsSolo = isSoloPlan(plan);
              const selectedAddOns = activeAddOns.filter((service) =>
                isServiceSelectedForPlan(plan.id, service.id),
              );
              const planPriceText =
                applePrices.planPrice(plan) ?? formatPlanMoney(plan.price);
              const addOnPriceText = (service: AdditionalService) =>
                applePrices.addOnPrice(plan, service.id) ??
                formatPlanMoney(service.price);
              const totalText =
                applePrices.totalPrice(
                  plan,
                  selectedAddOns.map((service) => service.id),
                ) ?? formatPlanMoney(getTotalPriceForPlan(plan));
              return (
                <View key={plan.id} style={[styles.planCard, styles.shadow]}>
                  <View style={styles.planHeader}>
                    <Text style={styles.planName}>{plan.name}</Text>
                    <View style={styles.planPriceContainer}>
                      <Text style={styles.planPrice}>{planPriceText}</Text>
                      <Text style={styles.planPricePeriod}>
                        {t("businessPlanPerMonth")}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.subscriptionPeriodRow}>
                    <Feather
                      name="refresh-cw"
                      size={iconScale(14)}
                      color={theme.darkGreen}
                      style={styles.detailIcon}
                    />
                    <Text style={styles.subscriptionPeriodText}>
                      {t("businessPlanMonthlySubscription")}
                    </Text>
                  </View>

                  {/* Client 11-24 sample: fixed intro + points, gold add-on box, price rows */}
                  <Text style={styles.planDescription}>
                    {planIsSolo ? t("soloPlanIntro") : t("businessPlanIntro")}
                  </Text>
                  <PlanIncludesSection isSolo={planIsSolo} />
                  {!loadingAdditionalServices && activeAddOns.length > 0 ? (
                    <View style={styles.addOnSection}>
                      {activeAddOns.map((service) => (
                        <PromotionAddOnBox
                          key={service.id}
                          price={addOnPriceText(service)}
                          title={
                            activeAddOns.length === 1 ? undefined : service.name
                          }
                          showPoints={activeAddOns.length === 1}
                          selected={isServiceSelectedForPlan(
                            plan.id,
                            service.id,
                          )}
                          onToggle={() =>
                            toggleServiceForPlan(plan.id, service.id)
                          }
                        />
                      ))}
                    </View>
                  ) : null}
                  <View style={styles.priceRows}>
                    <View style={styles.priceRow}>
                      <Text style={styles.priceRowText}>
                        {planIsSolo
                          ? t("soloPlanLabel")
                          : t("businessPlanLabel")}
                      </Text>
                      <Text style={styles.priceRowText}>{planPriceText}</Text>
                    </View>
                    {selectedAddOns.map((service) => (
                      <View key={service.id} style={styles.priceRow}>
                        <Text style={styles.priceRowText}>
                          {activeAddOns.length === 1
                            ? t("promotionAddOnTitle")
                            : service.name}
                        </Text>
                        <Text style={styles.priceRowText}>
                          {addOnPriceText(service)}
                        </Text>
                      </View>
                    ))}
                    <View style={styles.priceDivider} />
                    <View style={styles.priceRow}>
                      <Text style={styles.totalText}>
                        {showTrialCopy ? t("totalAfterTrial") : t("totalLabel")}
                      </Text>
                      <Text style={styles.totalText}>
                        {t("pricePerMonth", { price: totalText })}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.disclosureText}>
                    {getTrialDisclosure(totalText)}
                  </Text>
                  {isIos && (
                    <Text style={styles.disclosureText}>
                      {t("businessPlanCancelInSettings")}
                    </Text>
                  )}
                  <Button
                    title={
                      showSubscribeInsteadOfTrial
                        ? t("businessPlanSubscribe")
                        : t("businessPlanStartTrial", {
                            trialDays,
                          })
                    }
                    onPress={() => handleTrialPress(plan.id)}
                    loading={subscribingPlanId === plan.id}
                    disabled={subscribingPlanId !== null || !trialDays.trim()}
                    containerStyle={styles.subscribeButton}
                  />
                  <Text style={styles.legalText}>
                    {t("businessPlanLegalPrefix")}{" "}
                    <Text style={styles.legalLink} onPress={handleTermsPress}>
                      {t("termsOfUse")}
                    </Text>{" "}
                    &{" "}
                    <Text style={styles.legalLink} onPress={handlePrivacyPress}>
                      {t("privacyPolicy")}
                    </Text>
                    .
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>

      <NotificationBanner
        visible={localBanner.visible}
        title={localBanner.title}
        message={localBanner.message}
        type={localBanner.type}
        duration={3000}
        onDismiss={() =>
          setLocalBanner((prev) => ({ ...prev, visible: false }))
        }
      />

      {processingPayment && (
        <View style={styles.processingOverlay}>
          <View style={styles.processingContainer}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={styles.processingText}>
              {isSetupIntent ? t("processingTrial") : t("processingPayment")}
            </Text>
          </View>
        </View>
      )}

      <WebViewModal
        visible={webViewVisible}
        url={webViewUrl}
        title={webViewTitle}
        onClose={() => setWebViewVisible(false)}
      />
    </View>
  );
}

export default function BusinessPlansModal({
  visible,
  onClose,
  onSuccess,
  businessOnly = false,
}: BusinessPlansModalProps) {
  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <StatusBar barStyle="dark-content" />
      <BusinessPlansModalContent
        visible={visible}
        onClose={onClose}
        onSuccess={onSuccess}
        businessOnly={businessOnly}
      />
    </Modal>
  );
}
