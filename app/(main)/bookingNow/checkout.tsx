import React, { useMemo, useState, useEffect, useCallback, useRef } from "react";
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  StatusBar,
  BackHandler,
  ActivityIndicator,
  TouchableOpacity,
  Platform,
} from "react-native";
import { useRouter, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTheme, useAppSelector, useAppDispatch } from "@/src/hooks/hooks";
import AppImage from "@/src/components/AppImage";
import {
  setSelectedStaff,
  setSelectedTimeSlot,
  type StaffMember,
} from "@/src/state/slices/bsnsSlice";
import { bookingTimeError } from "@/src/utils/salonTimezone";
import {
  setActionLoader,
  setGuestModeModalVisible,
} from "@/src/state/slices/generalSlice";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { ApiService } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { appointmentsEndpoints, resolveAppointmentStaffId } from "@/src/services/endpoints";
import { PaymentSheet, useStripe } from "@stripe/stripe-react-native";
import {
  getStripeModeHeaders,
  pollAppointmentCheckoutStatus,
  startAppointmentCheckout,
  useStripeAccount,
} from "@/src/services/stripeService";
import { isPaymentsEnabled } from "@/src/utils/paymentsEnabled";
import { refreshOwnInviteRewardDetails } from "@/src/services/rewardsService";
import {
  dollarsToCents,
  estimateAppointmentReward,
} from "@/src/utils/rewardMath";
import RewardBalanceToggle from "@/src/components/rewards/RewardBalanceToggle";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  moderateWidthScale,
  moderateHeightScale,
  widthScale,
} from "@/src/theme/dimensions";
import CancellationPolicySheet from "@/src/components/CancellationPolicySheet";
import OutcomeConfirmSheet from "@/src/components/OutcomeConfirmSheet";
import {
  getPromotionRefusal,
  normalizeQuotePromotion,
} from "@/src/services/promotionService";
import type { QuotePromotion } from "@/src/types/promotion";
import { useTranslation } from "react-i18next";
import i18n from "i18next";
import dayjs from "dayjs";
import {
  formatCustomerScheduleDate,
  getCustomerScheduleDateLabel,
  getCustomerSubscriptionDateDisplay,
  getCustomerSubscriptionDisplayPrice,
  getCustomerSubscriptionPill,
} from "@/src/utils/customerSubscriptionLifecycle";
import { Feather, MaterialIcons } from "@expo/vector-icons";
import FlowHeader from "@/src/components/reelFlow/flowHeader";
import {
  requestReviewEdit,
  type ReviewEditTarget,
} from "@/src/components/booking/reviewEdit";
import FlowFooter from "@/src/components/reelFlow/flowFooter";
import {
  FlowCard,
  FlowTitle,
  SectionLabel,
} from "@/src/components/reelFlow/flowParts";
import {
  prepareImagesForUpload,
  type PreparedImageFile,
} from "@/src/utils/prepareImageForUpload";
import type {
  CancellationPolicyQuote,
  CardSetupResponse,
} from "@/src/types/cancellationPolicy";
import {
  getDefaultAvatarImage,
} from "@/src/services/remoteConfigService";

const isWebUrl = (u?: string) => !!u && /^https?:\/\//i.test(u);

// iOS: the action loader is a native Modal. If Stripe presents while it is still
// fading out, the payment sheet is attached to that Modal, closes with it, and
// presentPaymentSheet never resolves. Hide the loader first, then wait for it.
const waitForLoaderDismiss = () =>
  Platform.OS === "ios"
    ? new Promise<void>((resolve) => setTimeout(resolve, 1000))
    : Promise.resolve();


const buildAppointmentFormData = (
  body: Record<string, any>,
  files: PreparedImageFile[],
) => {
  const formData = new FormData();

  Object.entries(body).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      value.forEach((item, i) => formData.append(`${key}[${i}]`, String(item)));
    } else if (typeof value === "boolean") {
      // Laravel's boolean rule rejects the string "true" in multipart; send 1/0
      formData.append(key, value ? "1" : "0");
    } else {
      formData.append(key, String(value));
    }
  });

  files.forEach((file, i) => formData.append(`images[${i}]`, file as any));

  return formData;
};

const getAppointmentImageErrorMessage = (error: any): string => {
  if (error?.status === 413) {
    return i18n.t("ckoutPhotosTooLarge");
  }
  // Booking your own business: ApiService already set the translated message
  if (error?.data?.data?.error_code === "own_business" && error?.message) {
    return error.message;
  }
  const errors = error?.data?.errors;
  if (errors && typeof errors === "object") {
    const firstKey = Object.keys(errors)[0];
    if (firstKey) {
      const msg = errors[firstKey];
      if (Array.isArray(msg) && msg[0]) return String(msg[0]);
      if (typeof msg === "string") return msg;
    }
  }
  return (
    error?.message || i18n.t("ckoutBookFailed")
  );
};

const parseStringArrayParam = (raw?: string): string[] => {
  if (!raw || typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed.filter((u) => typeof u === "string") : [];
  } catch {
    return [];
  }
};

const resolveRouteParam = (
  value: string | string[] | undefined | null,
): string => {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
};

const resolveBusinessIdParam = (
  ...candidates: Array<string | number | null | undefined>
): string => {
  for (const candidate of candidates) {
    if (candidate == null || candidate === "") continue;
    const raw = String(candidate).trim();
    if (!raw || raw === "null" || raw === "undefined" || raw === "NaN") {
      continue;
    }
    const numeric = Number(raw);
    if (!Number.isFinite(numeric) || numeric <= 0) continue;
    return String(Math.trunc(numeric));
  }
  return "";
};

interface Service {
  id: number;
  name: string;
  description: string;
  price: number;
  originalPrice: number;
  duration: string;
  label?: string | null;
}

interface SubscriptionPlanService {
  id: number;
  name: string;
  price: string;
  description: string | null;
  durationHours: number;
  durationMinutes: number;
  quantity?: number;
}

interface SubscriptionData {
  id: number;
  subscriptionPlanId: number;
  subscriptionPlan: string;
  subscriptionPlanPrice: string;
  totalPrice?: number;
  subscriptionPlanServices?: SubscriptionPlanService[];
  subscriptionPlanType: string;
  subscriptionPlanDescription: string;
  userId: number;
  user: string;
  businessId: number;
  business: string;
  subscriber: string;
  status: string;
  stripeStatus?: string | null;
  hasAccess?: boolean;
  hasEnded?: boolean;
  endsAt?: string | null;
  paymentDate: string | null;
  nextPaymentDate: string | null;
  remainingDays: number | null;
  stripePaymentIntentId: string | null;
  stripePaymentUrl: string;
  cardLastFour: string | null;
  createdAt: string;
  deleted_at: string | null;
  appointments: any[];
}

const formatSlotTo12h = (time24: string): string => {
  if (typeof time24 !== "string" || !/^\d{1,2}:\d{2}/.test(time24)) return "";
  const [h, m] = time24.split(":").map(Number);
  return dayjs().hour(h).minute(m).format("h:mm A");
};

const formatDateDisplay = (dateStr: string): string => {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T12:00:00");
  return dayjs(d).format("ddd, MMM D, YYYY");
};

const resolveStaffImageUri = (
  staffId: string,
  staffMember: StaffMember | null,
): string => {
  // Anyone without an assigned staff → default avatar; once assigned, use that staff's image
  if (staffId === "anyone" && !staffMember) {
    return getDefaultAvatarImage();
  }
  const img = staffMember?.image;
  if (!img) return getDefaultAvatarImage();
  const isAbsolute =
    typeof img === "string" &&
    (img.startsWith("http://") || img.startsWith("https://"));
  return isAbsolute
    ? img
    : `${process.env.EXPO_PUBLIC_API_BASE_URL ?? ""}${img}`;
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    // ── Checkout (step-flow look)
    ckRoot: {
      flex: 1,
      backgroundColor: theme.background,
    },
    ckFlex: { flex: 1 },
    ckContent: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(16),
      paddingBottom: moderateHeightScale(28),
      gap: moderateHeightScale(16),
    },
    ckSummary: {
      overflow: "hidden",
    },
    ckRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
    },
    ckRowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.borderNormal,
    },
    ckIcon: {
      width: widthScale(44),
      height: widthScale(44),
      borderRadius: widthScale(22),
      backgroundColor: theme.lightGreen07,
      alignItems: "center",
      justifyContent: "center",
    },
    ckAvatarWrap: {
      width: widthScale(44),
      height: widthScale(44),
      borderRadius: widthScale(22),
      overflow: "hidden",
      backgroundColor: theme.emptyProfileImage,
    },
    ckAvatar: {
      width: "100%",
      height: "100%",
    },
    ckRowText: {
      flex: 1,
      minWidth: 0,
      gap: moderateHeightScale(2),
    },
    ckRowTitle: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    ckRowSub: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      lineHeight: fontSize.size20,
    },
    ckEdit: {
      width: widthScale(28),
      height: widthScale(28),
      borderRadius: widthScale(14),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen07,
    },
    ckCard: {
      padding: moderateWidthScale(16),
      gap: moderateHeightScale(12),
    },
    ckLines: {
      gap: moderateHeightScale(12),
    },
    ckLine: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(12),
    },
    ckLineName: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    ckLinePrice: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    ckDivider: {
      height: 1,
      borderTopWidth: 1,
      borderStyle: "dashed",
      borderColor: theme.borderNormal,
    },
    ckLineLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    ckLineValue: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    ckRewardValue: {
      color: theme.successGreen,
      fontFamily: fonts.fontSemiBold,
    },
    pbkPriceCol: {
      alignItems: "flex-end",
    },
    pbkStruck: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textDecorationLine: "line-through",
      fontVariant: ["tabular-nums"],
    },
    pbkOfferLabel: {
      flex: 1,
      color: theme.darkGreen,
      fontFamily: fonts.fontMedium,
    },
    pbkAppliedPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      alignSelf: "stretch",
      paddingVertical: moderateHeightScale(8),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.noticeCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    pbkAppliedText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontSemiBold,
      color: theme.orangeBrownText,
    },
    pbkVerified: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.successCardBg,
      borderWidth: 1,
      borderColor: theme.successCardBorder,
    },
    pbkVerifiedTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    pmkOptInRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(14),
      paddingHorizontal: moderateWidthScale(14),
      minHeight: moderateHeightScale(48),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    pmkOptInTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      lineHeight: fontSize.size20,
    },
    pbkNotice: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.noticeCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    pbkNoticeText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      lineHeight: fontSize.size20,
    },
    ckPhotos: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(10),
    },
    ckPhoto: {
      width: widthScale(76),
      height: widthScale(76),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.lightGreen07,
    },
    ckNote: {
      flexDirection: "row",
      gap: moderateWidthScale(10),
    },
    ckExtrasBody: {
      paddingHorizontal: moderateWidthScale(16),
      paddingBottom: moderateHeightScale(14),
    },
    ckNoteText: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      lineHeight: fontSize.size22,
    },
    ckPlanHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(10),
    },
    ckPlanTitleRow: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    ckPlanTitle: {
      flexShrink: 1,
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textTransform: "capitalize",
    },
    ckPill: {
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(20),
      backgroundColor: theme.upcomingCard,
      borderWidth: 1,
      borderColor: theme.upcomingBorder,
    },
    ckPillText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
      letterSpacing: 0.5,
    },
    ckPlanMeta: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(10),
    },
    ckPlanPrice: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    ckPlanDates: {
      flexDirection: "row",
      gap: moderateWidthScale(12),
      paddingTop: moderateHeightScale(10),
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.borderNormal,
    },
    ckPlanDate: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    ckPlanDateValue: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    ckTotalBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(12),
      backgroundColor: theme.background,
      borderTopWidth: 1,
      borderTopColor: theme.borderLight,
    },
    ckTotalLabel: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    ckTotalValue: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    // Availability Section
    // Payment Method Section
    // Service Details Section
    // Price Breakdown Section
    // Privacy Policy Section
    // Subscription Section
    // Note Input Section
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
    // Subscription Card (when from subscription booking)
  });

// Reward held by the last appointment sheet closed / failed without paying.
// Module level so it outlives this screen (editing a step or a refused time
// closes checkout and opens a new one). The store balance leaves it out; the
// next checkout call gives it back first, and the server frees it after 24h.
const HELD_REWARD_TTL_MS = 24 * 60 * 60 * 1000;
let heldReward: { userId: unknown; cents: number; at: number } | null = null;

const readHeldReward = (userId: unknown): number =>
  heldReward &&
  heldReward.userId === userId &&
  Date.now() - heldReward.at < HELD_REWARD_TTL_MS
    ? heldReward.cents
    : 0;

function CheckoutContent() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const { showBanner } = useNotificationContext();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const user = useAppSelector((state: any) => state.user);
  const isGuest = user.isGuest;
  // Get data from Redux
  const businessData = useAppSelector((state) => state.bsns);
  const {
    selectedServices: reduxSelectedServices,
    allServices,
    staffMembers,
    selectedStaff: reduxSelectedStaff,
    businessId,
    businessHours,
    selectedDate: reduxSelectedDate,
    selectedTimeSlot: reduxSelectedTimeSlot,
    assignedStaffId: reduxAssignedStaffId,
    selectedPaymentMethod: reduxPaymentMethod,
    selectedNote: reduxNote,
    subscriptionPlanType,
    paymentsEnabled,
  } = businessData;
  // No Stripe Connect yet: Pay at Salon only, no card setup, no policy sheet
  const canPayInApp = isPaymentsEnabled(paymentsEnabled);
  // Solo plans have no staff — backend assigns the owner, so skip staff checks
  const isSoloPlan =
    typeof subscriptionPlanType === "string" &&
    subscriptionPlanType.toLowerCase() === "solo";
  const bookingTryOnImageUrls = useAppSelector(
    (state) => state.general.bookingTryOnImageUrls,
  );

  const params = useLocalSearchParams<{
    subscription_id?: string;
    business_id?: string;
    item?: string;
    try_on_image_urls?: string;
    gallery_image_uris?: string;
    selected_subscription_service_ids?: string;
    reel_id?: string;
    saved_look_id?: string;
    slot_offer_id?: string;
    /** Deal picked from a "% off" time on Pick a date & time (server prices) */
    time_offer_percent?: string;
    time_offer_price?: string;
    time_offer_normal_price?: string;
    auto_open_policy?: string;
    /** Profile Promotion picked on the business profile (service bookings). */
    promotion_id?: string;
    promotion_source?: string;
    /** Bring Customers Back email: claim code for a private offer */
    promotion_claim?: string;
    /** Offer's savings_label ("15% off"); the quote has none */
    promotion_label?: string;
  }>();

  const attributionReelId = params.reel_id ? Number(params.reel_id) : null;
  const attributionSavedLookId = params.saved_look_id
    ? Number(params.saved_look_id)
    : null;

  // Prefer try-on URLs from route params (passed from bookingNow) so they're always in sync
  const tryOnImageUrls = useMemo(() => {
    const fromParams = parseStringArrayParam(params.try_on_image_urls).filter(
      isWebUrl,
    );
    if (fromParams.length > 0) return fromParams;
    return Array.isArray(bookingTryOnImageUrls) &&
      bookingTryOnImageUrls.length > 0
      ? bookingTryOnImageUrls.filter(isWebUrl)
      : [];
  }, [params.try_on_image_urls, bookingTryOnImageUrls]);

  const galleryImageUris = useMemo(
    () => parseStringArrayParam(params.gallery_image_uris),
    [params.gallery_image_uris],
  );

  const attachedImageUris = useMemo(
    () => [...tryOnImageUrls, ...galleryImageUris],
    [tryOnImageUrls, galleryImageUris],
  );

  const postCreateAppointment = useCallback(
    async (requestBody: Record<string, any>) => {
      const imageUrls = (tryOnImageUrls ?? []).filter(isWebUrl);
      const body: Record<string, any> = { ...requestBody };
      if (imageUrls.length > 0) {
        body.image_urls = imageUrls;
      } else {
        delete body.image_urls;
      }

      if (galleryImageUris.length > 0) {
        const preparedImages = await prepareImagesForUpload(
          galleryImageUris,
          "appointment_image",
        );
        if (preparedImages.length !== galleryImageUris.length) {
          showBanner(
            t("error"),
            t("ckoutPhotosPrepareFailed"),
            "error",
            3000,
          );
          return null;
        }
        return ApiService.post(
          appointmentsEndpoints.create,
          buildAppointmentFormData(body, preparedImages),
          { headers: { "Content-Type": "multipart/form-data" } },
        );
      }

      return ApiService.post(appointmentsEndpoints.create, body);
    },
    [galleryImageUris, showBanner, tryOnImageUrls, t],
  );

  /** Pay-now: same booking body as create, but hits checkout (no appointment yet). */
  const postAppointmentCheckout = useCallback(
    async (requestBody: Record<string, any>) => {
      const imageUrls = (tryOnImageUrls ?? []).filter(isWebUrl);
      const body: Record<string, any> = { ...requestBody };
      if (imageUrls.length > 0) {
        body.image_urls = imageUrls;
      } else {
        delete body.image_urls;
      }

      if (galleryImageUris.length > 0) {
        const preparedImages = await prepareImagesForUpload(
          galleryImageUris,
          "appointment_image",
        );
        if (preparedImages.length !== galleryImageUris.length) {
          showBanner(
            t("error"),
            t("ckoutPhotosPrepareFailed"),
            "error",
            3000,
          );
          return null;
        }
        return startAppointmentCheckout(
          buildAppointmentFormData(body, preparedImages),
          { multipart: true },
        );
      }

      return startAppointmentCheckout(body);
    },
    [galleryImageUris, showBanner, tryOnImageUrls, t],
  );

  // Use Redux directly - no local state needed
  const selectedServices = reduxSelectedServices || [];
  const selectedStaffId = reduxSelectedStaff || "anyone";
  const assignedStaffId = reduxAssignedStaffId ?? null;
  // Deal quotes run the same match check as the booking, so they need the deal's staff too.
  const dealQuoteParams = params.slot_offer_id
    ? {
        slot_offer_id: Number(params.slot_offer_id),
        staff_id: resolveAppointmentStaffId({
          selectedStaff: selectedStaffId,
          assignedStaffId,
        }),
      }
    : {};
  const paymentMethod = canPayInApp
    ? reduxPaymentMethod || "payNow"
    : "payLater";
  const note = reduxNote || "";
  const [selectedStaffMember, setSelectedStaffMember] =
    useState<StaffMember | null>(null);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [policySheetVisible, setPolicySheetVisible] = useState(false);
  const [policyQuote, setPolicyQuote] =
    useState<CancellationPolicyQuote | null>(null);
  const [policyConfirming, setPolicyConfirming] = useState(false);

  const handleBackNavigation = useCallback(() => {
    router.back();
  }, [router]);

  // Server refused the time (passed or taken at the salon): say why, clear
  // it and reopen Date & time, which loads fresh slots.
  const handleTimeRefused = (error: unknown, title: string): boolean => {
    const message = bookingTimeError(error);
    if (!message) return false;
    showBanner(title, message, "error", 4000);
    dispatch(setSelectedTimeSlot(null));
    requestReviewEdit("time");
    handleBackNavigation();
    return true;
  };

  // Handle Android hardware back button
  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        handleBackNavigation();
        return true; // Prevent default back behavior
      };

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        onBackPress,
      );

      return () => subscription.remove();
    }, [handleBackNavigation]),
  );

  // Dummy staff member
  const dummyStaff: StaffMember = {
    id: 1,
    name: "Md Shariful Islam Khan",
    experience: 5,
    image: null,
    working_hours: null,
  };

  const totalPrice = selectedServices.reduce(
    (sum, service) => sum + service.price,
    0,
  );
  const staffImageUri = resolveStaffImageUri(
    selectedStaffId,
    selectedStaffMember,
  );
  // Tax rate (5% = 0.1)
  const taxRate = 0.0;

  // Update selected staff member when staff ID or auto-assigned staff changes
  useEffect(() => {
    if (selectedStaffId === "anyone") {
      if (assignedStaffId != null) {
        const foundStaff = staffMembers.find((s) => s.id === assignedStaffId);
        setSelectedStaffMember(foundStaff ?? null);
      } else {
        setSelectedStaffMember(null);
      }
    } else {
      const foundStaff = staffMembers.find(
        (s) => s.id.toString() === selectedStaffId,
      );
      if (foundStaff) {
        setSelectedStaffMember(foundStaff);
      } else {
        setSelectedStaffMember(dummyStaff);
      }
    }
  }, [selectedStaffId, assignedStaffId, staffMembers]);

  const subscriptionIdRaw = resolveRouteParam(params.subscription_id);
  const subscriptionId = subscriptionIdRaw
    ? parseInt(subscriptionIdRaw, 10)
    : undefined;
  const subscriptionData: SubscriptionData | null = useMemo(() => {
    const itemRaw = resolveRouteParam(params.item);
    if (itemRaw) {
      try {
        return JSON.parse(itemRaw);
      } catch (e) {
        return null;
      }
    }
    return null;
  }, [params.item]);
  const resolvedCheckoutBusinessId = resolveBusinessIdParam(
    resolveRouteParam(params.business_id),
    businessId,
    subscriptionData?.businessId,
  );
  const isSubscriptionMode = Boolean(
    subscriptionId != null && subscriptionData,
  );

  // ── Profile Promotion ──────────────────────────────────────────────
  // The server prices the offer (quote `promotion`); the app only shows it.
  // Not eligible / refused → the booking goes on at the regular price,
  // sent without promotion_id.
  const promotionParamId = useMemo(() => {
    if (isSubscriptionMode || params.slot_offer_id) return null;
    const id = Number(resolveRouteParam(params.promotion_id));
    return Number.isFinite(id) && id > 0 ? id : null;
  }, [isSubscriptionMode, params.slot_offer_id, params.promotion_id]);
  const promotionSource = ["profile", "reel", "link", "email"].includes(
    resolveRouteParam(params.promotion_source),
  )
    ? resolveRouteParam(params.promotion_source)
    : "profile";
  const promotionClaim = resolveRouteParam(params.promotion_claim).trim() || undefined;
  // "Send me offers from this business" — unticked by default; sent only when ticked.
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [promotionDropped, setPromotionDropped] = useState(false);
  // Same value for submit code that runs before the next render.
  const promotionDroppedRef = useRef(false);
  const [promoQuote, setPromoQuote] = useState<QuotePromotion | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  // Calm notice: the offer doesn't apply, regular price instead.
  const [promoNotice, setPromoNotice] = useState<string | null>(null);
  // 422 on booking: offer can't be used — book at regular price?
  const [promoRefusal, setPromoRefusal] = useState<string | null>(null);
  const activePromotionId =
    promotionParamId != null && !promotionDropped ? promotionParamId : null;
  const currentPromotionId = () =>
    promotionParamId != null && !promotionDroppedRef.current
      ? promotionParamId
      : null;
  const dropPromotion = (message: string | null) => {
    promotionDroppedRef.current = true;
    setPromotionDropped(true);
    setPromoQuote(null);
    if (message != null) setPromoNotice(message);
  };
  /** promotion_id + source + staff for both quote calls (read at call time). */
  const promotionQuoteParams = () => {
    const id = currentPromotionId();
    return id != null
      ? {
          promotion_id: id,
          promotion_source: promotionSource,
          ...(promotionClaim ? { promotion_claim: promotionClaim } : {}),
          staff_id: resolveAppointmentStaffId({
            selectedStaff: selectedStaffId,
            assignedStaffId,
          }),
        }
      : {};
  };
  /** Quote `promotion`: not eligible → drop it and say why. */
  const applyQuotePromotion = (quote: unknown): boolean => {
    if (currentPromotionId() == null) return true;
    const promo = normalizeQuotePromotion((quote as any)?.promotion);
    if (!promo) return true;
    if (!promo.eligible) {
      dropPromotion(promo.message || t("pbkOfferNotApplied"));
      return false;
    }
    setPromoQuote(promo);
    return true;
  };
  const promoServiceIdsKey = selectedServices.map((s) => s.id).join(",");
  const promoKey = `${reduxSelectedDate}|${reduxSelectedTimeSlot}|${promoServiceIdsKey}|${selectedStaffId}|${assignedStaffId ?? ""}`;
  // New date / time / services / staff: check the offer again.
  const lastPromoKey = useRef(promoKey);
  useEffect(() => {
    if (lastPromoKey.current === promoKey) return;
    lastPromoKey.current = promoKey;
    promotionDroppedRef.current = false;
    setPromotionDropped(false);
    setPromoNotice(null);
    setPromoQuote(null);
  }, [promoKey]);
  useEffect(() => {
    if (activePromotionId == null || isGuest) return;
    if (!resolvedCheckoutBusinessId || !reduxSelectedDate || !reduxSelectedTimeSlot) return;
    if (selectedServices.length === 0) return;
    let cancelled = false;
    setPromoLoading(true);
    ApiService.get<{ success?: boolean; data?: CancellationPolicyQuote }>(
      appointmentsEndpoints.cancellationPolicyQuote({
        business_id: parseInt(resolvedCheckoutBusinessId, 10),
        appointment_date: reduxSelectedDate,
        appointment_time: reduxSelectedTimeSlot,
        service_ids: selectedServices.map((service) => service.id),
        ...promotionQuoteParams(),
      }),
    )
      .then((res) => {
        if (cancelled || !res?.data) return;
        applyQuotePromotion(res.data);
      })
      .catch((err) => {
        // The booking still checks the offer; a 422 there is handled.
        Logger.error("Promotion quote error:", err);
      })
      .finally(() => {
        if (!cancelled) setPromoLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePromotionId, promoKey, resolvedCheckoutBusinessId, isGuest]);

  const promoApplied =
    activePromotionId != null && promoQuote != null && promoQuote.eligible;
  const promoDiscount = promoApplied ? Math.max(0, promoQuote!.discount) : 0;
  /** Per-service offer price, when the offer covers that service. */
  const promoServiceLine = (serviceId: number) => {
    if (!promoApplied) return null;
    const line = promoQuote!.services.find((s) => s.id === serviceId);
    return line && line.discount > 0 ? line : null;
  };
  // Last-minute deal picked from a "% off" time: the saving the server gave
  // for that time (its deal / normal price), off the services.
  const timeDealPercent = Number(resolveRouteParam(params.time_offer_percent));
  const timeDealNormal = Number(resolveRouteParam(params.time_offer_normal_price));
  const timeDealDiscount = (() => {
    if (!params.slot_offer_id) return 0;
    const price = Number(resolveRouteParam(params.time_offer_price));
    if (!Number.isFinite(price) || !Number.isFinite(timeDealNormal)) return 0;
    return Math.min(totalPrice, Math.max(0, timeDealNormal - price));
  })();
  // The deal's service: the one at the deal's normal price, else the first.
  const timeDealServiceId =
    timeDealDiscount > 0
      ? (selectedServices.find((s) => Math.abs(s.price - timeDealNormal) < 0.01) ??
          selectedServices[0])?.id
      : undefined;
  /** Services as booked: offer price as `price`, old price as `originalPrice`. */
  const servicesForReceipt = () =>
    JSON.stringify(
      selectedServices.map((s) => {
        const line = promoServiceLine(s.id);
        if (line) {
          return { ...s, price: line.finalPrice, originalPrice: line.originalPrice };
        }
        return s.id === timeDealServiceId
          ? {
              ...s,
              price: Math.max(0, s.price - timeDealDiscount),
              originalPrice: s.price,
            }
          : s;
      }),
    );
  // Service total after the offer (tips are never discounted).
  const serviceTotal = Math.max(
    0,
    totalPrice - promoDiscount - timeDealDiscount,
  );
  const tax = serviceTotal * taxRate;
  const estimatedTotal = serviceTotal + tax;

  // Reward balance (pay-now service bookings only; never tips or memberships).
  // Held reward (see heldReward) is added back so the retry offers (and
  // sends) the same balance again.
  const userId = user.id ?? null;
  const [heldRewardCents, setHeldRewardCents] = useState(() =>
    readHeldReward(userId),
  );
  // newHold: a new sheet took it now (its 24h starts again)
  const saveHeldReward = (cents: number, newHold: boolean) => {
    const at = newHold || !heldReward ? Date.now() : heldReward.at;
    heldReward = cents > 0 ? { userId, cents, at } : null;
    setHeldRewardCents(cents > 0 ? cents : 0);
  };
  const rewardBalanceCents =
    (Number(user.reward_balance_cents) || 0) + heldRewardCents;
  const [useRewardBalance, setUseRewardBalance] = useState(true);
  const canUseRewardBalance =
    !isSubscriptionMode &&
    paymentMethod === "payNow" &&
    !isGuest &&
    rewardBalanceCents > 0;
  const rewardApplied = canUseRewardBalance && useRewardBalance;
  // Estimate only; the real split comes back from checkout. Card keeps >= $0.50.
  const rewardEstimate = rewardApplied
    ? estimateAppointmentReward(rewardBalanceCents, serviceTotal)
    : 0;
  const cardTotalEstimate = Math.max(0, estimatedTotal - rewardEstimate);

  useFocusEffect(
    useCallback(() => {
      if (isGuest) return;
      setHeldRewardCents(readHeldReward(userId));
      void refreshOwnInviteRewardDetails();
    }, [isGuest, userId]),
  );

  // AI Receptionist handoff: auto-open the cancellation policy sheet on mount
  const autoOpenPolicyHandled = useRef(false);
  useEffect(() => {
    if (autoOpenPolicyHandled.current) return;
    if (params.auto_open_policy !== "1") return;
    if (!resolvedCheckoutBusinessId || !reduxSelectedDate || !reduxSelectedTimeSlot) return;
    if (selectedServices.length === 0) return;
    autoOpenPolicyHandled.current = true;

    (async () => {
      dispatch(setActionLoader(true));
      try {
        const quoteResponse = await ApiService.get<{
          success: boolean;
          message?: string;
          data: CancellationPolicyQuote;
        }>(
          appointmentsEndpoints.cancellationPolicyQuote({
            business_id: parseInt(resolvedCheckoutBusinessId, 10),
            appointment_date: reduxSelectedDate || "",
            appointment_time: reduxSelectedTimeSlot || "",
            service_ids: selectedServices.map((service) => service.id),
            ...dealQuoteParams,
            ...promotionQuoteParams(),
          }),
        );
        if (quoteResponse?.data) applyQuotePromotion(quoteResponse.data);
        if (quoteResponse?.success && quoteResponse.data && quoteResponse.data.policyActive !== false) {
          setPolicyQuote(quoteResponse.data);
          setPolicySheetVisible(true);
        }
      } catch (error: any) {
        Logger.error("Auto-open cancellation policy quote error:", error);
      } finally {
        dispatch(setActionLoader(false));
      }
    })();
  }, [resolvedCheckoutBusinessId, reduxSelectedDate, reduxSelectedTimeSlot, selectedServices, dispatch, params.auto_open_policy]);
  const selectedSubscriptionServiceIds = useMemo(() => {
    const raw = resolveRouteParam(params.selected_subscription_service_ids);
    if (!raw || typeof raw !== "string") {
      return [] as number[];
    }
    try {
      const parsed = JSON.parse(raw) as number[];
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (id) => typeof id === "number" && !Number.isNaN(id),
        );
      }
    } catch (_) {
      return raw
        .split(",")
        .map((id) => parseInt(id.trim(), 10))
        .filter((id) => !Number.isNaN(id));
    }
    return [];
  }, [params.selected_subscription_service_ids]);
  const selectedSubscriptionPlanServices = useMemo(() => {
    if (!subscriptionData?.subscriptionPlanServices) {
      return [] as SubscriptionPlanService[];
    }
    if (selectedSubscriptionServiceIds.length === 0) {
      return [] as SubscriptionPlanService[];
    }
    return subscriptionData.subscriptionPlanServices.filter((service) =>
      selectedSubscriptionServiceIds.includes(service.id),
    );
  }, [subscriptionData, selectedSubscriptionServiceIds]);

  const formatServiceDuration = useCallback(
    (hours: number, minutes: number): string => {
      if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
      if (hours > 0) return `${hours}h`;
      if (minutes > 0) return `${minutes}m`;
      return "";
    },
    [],
  );

  const completeSubscriptionBooking = async () => {
    if (!resolvedCheckoutBusinessId) {
      showBanner(
        t("ckoutBookingFailedTitle"),
        t("bnowBusinessIdMissing"),
        "error",
        4000,
      );
      return;
    }
    if (!reduxSelectedDate || !reduxSelectedTimeSlot) {
      showBanner(
        t("bnowSelectTime"),
        t("bnowSelectDateTimeSlot"),
        "warning",
        4000,
      );
      return;
    }

    dispatch(setActionLoader(true));
    const resolvedStaffId = resolveAppointmentStaffId({
      selectedStaff: selectedStaffId,
      assignedStaffId,
    });

    if (
      selectedStaffId === "anyone" &&
      resolvedStaffId == null &&
      !isSoloPlan
    ) {
      dispatch(setActionLoader(false));
      showBanner(
        t("ckoutBookingFailedTitle"),
        t("ckoutStaffNotAssigned"),
        "error",
        4000,
      );
      return;
    }

    const requestBody: {
      business_id: number;
      appointment_type: string;
      appointment_date: string;
      appointment_time: string;
      notes?: string;
      staff_id?: number;
      subscription_id?: number;
      service_ids: number[];
      image_urls?: string[];
      policy_accepted: boolean;
      marketing_opt_in?: boolean;
    } = {
      business_id: parseInt(resolvedCheckoutBusinessId, 10),
      appointment_type: "subscription",
      appointment_date: reduxSelectedDate || "",
      appointment_time: reduxSelectedTimeSlot || "",
      service_ids: selectedSubscriptionServiceIds,
      policy_accepted: true,
    };
    if (note && note.trim()) {
      requestBody.notes = note.trim();
    }
    if (resolvedStaffId != null) {
      requestBody.staff_id = resolvedStaffId;
    }
    if (subscriptionId != null) {
      requestBody.subscription_id = subscriptionId;
    }
    if (marketingOptIn) {
      requestBody.marketing_opt_in = true;
    }
    Logger.log("requestBody (subscription)", requestBody);
    try {
      const response = (await postCreateAppointment(requestBody)) as {
        success?: boolean;
        message?: string;
        data?: {
          success: boolean;
          message: string;
          data: { id: number; appointmentDate?: string; [key: string]: any };
        };
      } | null;
      if (!response) {
        dispatch(setActionLoader(false));
        return;
      }
      dispatch(setActionLoader(false));
      const isSuccess = response?.success || response?.data?.success;
      if (isSuccess) {
        const appointmentId =
          (response?.data as any)?.id ||
          (response?.data as any)?.data?.id ||
          null;
        const appointmentDate =
          (response?.data as any)?.appointmentDate ||
          (response?.data as any)?.data?.appointmentDate ||
          null;
        let dateFormatted = "";
        if (appointmentDate) {
          const dateParts = String(appointmentDate).split("/");
          if (dateParts.length === 3) {
            const [month, day, year] = dateParts;
            dateFormatted = `${year}${month.padStart(2, "0")}${day.padStart(2, "0")}`;
          }
        }
        const bookingId =
          appointmentId && dateFormatted
            ? `${dateFormatted}${appointmentId}`
            : `${Date.now()}${Math.floor(Math.random() * 10000)}`;
        showBanner(t("success"), t("ckoutBookingConfirmed"), "success", 3000);
        router.push({
          pathname: "/(main)/bookingDetail",
          params: {
            appointmentId: appointmentId ? String(appointmentId) : "",
            bookingId: bookingId,
            selectedStaff: isSoloPlan ? "" : selectedStaffId,
            selectedStaffMember: selectedStaffMember
              ? JSON.stringify(selectedStaffMember)
              : "",
            selectedDate: reduxSelectedDate || "",
            selectedTimeSlot: reduxSelectedTimeSlot || "",
            businessId: resolvedCheckoutBusinessId,
            business_id: resolvedCheckoutBusinessId,
            subscriptionId:
              subscriptionId != null ? String(subscriptionId) : "",
            note: note || "",
            fromCheckoutBooking: "true",
          },
        });
      } else {
        showBanner(
          t("ckoutBookingFailedTitle"),
          response?.message ||
            t("ckoutBookFailed"),
          "error",
          4000,
        );
      }
    } catch (error: any) {
      dispatch(setActionLoader(false));
      Logger.error("Appointment API Error:", error);
      if (handleTimeRefused(error, t("ckoutBookingFailedTitle"))) return;
      showBanner(
        t("ckoutBookingFailedTitle"),
        getAppointmentImageErrorMessage(error),
        "error",
        4000,
      );
    }
  };

  const handleBookNow = async () => {
    if (!resolvedCheckoutBusinessId) {
      showBanner(
        t("ckoutBookingFailedTitle"),
        t("bnowBusinessIdMissing"),
        "error",
        4000,
      );
      return;
    }
    if (isSubscriptionMode) {
      if (!reduxSelectedTimeSlot) {
        showBanner(
          t("ckoutTimeSlotRequired"),
          t("ckoutSelectTimeSlotToBook"),
          "warning",
          4000,
        );
        return;
      }
      if (!subscriptionData) {
        showBanner(
          t("ckoutSubscriptionRequired"),
          t("ckoutSubscriptionMissing"),
          "error",
          4000,
        );
        return;
      }
      if (selectedSubscriptionServiceIds.length === 0) {
        showBanner(
          t("noServiceSelected"),
          t("ckoutSelectPlanService"),
          "warning",
          4000,
        );
        return;
      }
      if (isGuest) {
        dispatch(setGuestModeModalVisible(true));
        return;
      }

      dispatch(setActionLoader(true));
      let skipPolicySheet = false;
      try {
        const quoteResponse = await ApiService.get<{
          success: boolean;
          message?: string;
          data: CancellationPolicyQuote;
        }>(
          appointmentsEndpoints.cancellationPolicyQuote({
            business_id: parseInt(resolvedCheckoutBusinessId, 10),
            appointment_date: reduxSelectedDate || "",
            appointment_time: reduxSelectedTimeSlot || "",
            appointment_type: "subscription",
          }),
        );

        if (!quoteResponse?.success || !quoteResponse.data) {
          showBanner(
            t("error"),
            quoteResponse?.message ||
              t("ckoutPolicyLoadFailed"),
            "error",
            4000,
          );
          return;
        }

        if (quoteResponse.data.policyActive === false) {
          skipPolicySheet = true;
        } else {
          setPolicyQuote({
            ...quoteResponse.data,
            appointmentType:
              quoteResponse.data.appointmentType || "subscription",
          });
          setPolicySheetVisible(true);
        }
      } catch (error: any) {
        Logger.error("Membership cancellation policy quote error:", error);
        showBanner(
          t("error"),
          error?.response?.data?.message ||
            error?.message ||
            t("ckoutPolicyLoadFailed"),
          "error",
          4000,
        );
      } finally {
        dispatch(setActionLoader(false));
      }
      if (skipPolicySheet) {
        await completeSubscriptionBooking();
      }
      return;
    }

    if (!reduxSelectedTimeSlot) {
      showBanner(
        t("ckoutTimeSlotRequired"),
        t("ckoutSelectTimeSlotToBook"),
        "warning",
        4000,
      );
      return;
    }
    if (selectedServices.length === 0) {
      showBanner(
        t("noServiceSelected"),
        t("pleaseSelectAtLeastOneService"),
        "warning",
        4000,
      );
      return;
    }

    if (isGuest) {
      dispatch(setGuestModeModalVisible(true));
      return;
    }

    if (!canPayInApp) {
      await completeServiceBooking(undefined, false);
      return;
    }

    dispatch(setActionLoader(true));
    let skipPolicySheet = false;
    try {
      const quoteResponse = await ApiService.get<{
        success: boolean;
        message?: string;
        data: CancellationPolicyQuote;
      }>(
        appointmentsEndpoints.cancellationPolicyQuote({
          business_id: parseInt(resolvedCheckoutBusinessId, 10),
          appointment_date: reduxSelectedDate || "",
          appointment_time: reduxSelectedTimeSlot || "",
          service_ids: selectedServices.map((service) => service.id),
          ...dealQuoteParams,
          ...promotionQuoteParams(),
        }),
      );

      // Offer no longer applies: show the regular price before booking.
      if (quoteResponse?.data && !applyQuotePromotion(quoteResponse.data)) {
        return;
      }

      if (!quoteResponse?.success || !quoteResponse.data) {
        showBanner(
          t("error"),
          quoteResponse?.message ||
            t("ckoutPolicyLoadFailed"),
          "error",
          4000,
        );
        return;
      }

      if (quoteResponse.data.policyActive === false) {
        skipPolicySheet = true;
      } else {
        setPolicyQuote(quoteResponse.data);
        setPolicySheetVisible(true);
      }
    } catch (error: any) {
      Logger.error("Cancellation policy quote error:", error);
      showBanner(
        t("error"),
        error?.response?.data?.message ||
          error?.message ||
          t("ckoutPolicyLoadFailed"),
        "error",
        4000,
      );
    } finally {
      dispatch(setActionLoader(false));
    }
    // Fees are inactive for this business — book without the sheet or a saved card
    if (skipPolicySheet) {
      await completeServiceBooking(undefined, false);
    }
  };

  const completeServiceBooking = async (
    setupIntentId?: string,
    policyAccepted = true,
  ) => {
    if (!resolvedCheckoutBusinessId) {
      showBanner(
        t("ckoutBookingFailedTitle"),
        t("bnowBusinessIdMissing"),
        "error",
        4000,
      );
      return;
    }
    if (!reduxSelectedDate || !reduxSelectedTimeSlot) {
      showBanner(
        t("bnowSelectTime"),
        t("bnowSelectDateTimeSlot"),
        "warning",
        4000,
      );
      return;
    }

    dispatch(setActionLoader(true));
    const resolvedStaffId = resolveAppointmentStaffId({
      selectedStaff: selectedStaffId,
      assignedStaffId,
    });

    if (
      selectedStaffId === "anyone" &&
      resolvedStaffId == null &&
      !isSoloPlan
    ) {
      dispatch(setActionLoader(false));
      showBanner(
        t("ckoutBookingFailedTitle"),
        t("ckoutStaffNotAssigned"),
        "error",
        4000,
      );
      return;
    }

    const requestBody: {
      business_id: number;
      appointment_type: string;
      payment_method: string;
      service_ids: number[];
      appointment_date: string;
      appointment_time: string;
      notes?: string;
      staff_id?: number;
      subscription_id?: number;
      image_urls?: string[];
      policy_accepted?: boolean;
      setup_intent_id?: string;
      reel_id?: number;
      saved_look_id?: number;
      slot_offer_id?: number;
      use_reward_balance?: boolean;
      promotion_id?: number;
      promotion_source?: string;
      promotion_claim?: string;
      marketing_opt_in?: boolean;
    } = {
      business_id: parseInt(resolvedCheckoutBusinessId, 10),
      appointment_type: "service",
      payment_method: paymentMethod === "payNow" ? "pay_now" : "pay_later",
      service_ids: selectedServices.map((service) => service.id),
      appointment_date: reduxSelectedDate || "",
      appointment_time: reduxSelectedTimeSlot || "",
    };

    if (policyAccepted) {
      requestBody.policy_accepted = true;
    }

    if (note && note.trim()) {
      requestBody.notes = note.trim();
    }

    if (resolvedStaffId != null) {
      requestBody.staff_id = resolvedStaffId;
    }

    if (setupIntentId) {
      requestBody.setup_intent_id = setupIntentId;
    }

    if (attributionReelId) {
      requestBody.reel_id = attributionReelId;
    }

    if (attributionSavedLookId) {
      requestBody.saved_look_id = attributionSavedLookId;
    }

    if (params.slot_offer_id) {
      requestBody.slot_offer_id = Number(params.slot_offer_id);
    }

    const bookingPromotionId = currentPromotionId();
    if (bookingPromotionId != null) {
      requestBody.promotion_id = bookingPromotionId;
      requestBody.promotion_source = promotionSource;
      if (promotionClaim) requestBody.promotion_claim = promotionClaim;
    }

    if (marketingOptIn) {
      requestBody.marketing_opt_in = true;
    }

    // Balance pays part of the service price; the card pays the rest + any tip.
    if (paymentMethod === "payNow" && rewardApplied) {
      requestBody.use_reward_balance = true;
    }

    Logger.log("requestBody", requestBody);

    try {
      if (paymentMethod === "payNow") {
        const checkout = await postAppointmentCheckout(requestBody);
        dispatch(setActionLoader(false));

        if (!checkout) {
          return;
        }

        const {
          checkoutId,
          paymentIntent,
          setupIntent,
          customerSessionClientSecret,
          ephemeralKey,
          customer,
          connectedAccountId,
          serviceAmount,
          totalAmount,
          rewardAmount,
        } = checkout;

        if (!checkoutId) {
          showBanner(
            t("apptDetPaymentFailed"),
            t("ckoutCheckoutStartFailed"),
            "error",
            4000,
          );
          return;
        }

        const chargedService =
          typeof serviceAmount === "number" ? serviceAmount : serviceTotal;
        const chargedReward =
          typeof rewardAmount === "number" && rewardAmount > 0
            ? rewardAmount
            : 0;
        // totalAmount = what the sheet charges (already minus the reward part)
        const chargedTotal =
          typeof totalAmount === "number"
            ? totalAmount
            : chargedService - chargedReward + tax;

        // True once the sheet is paid (booked, failed + refunded, or pending)
        let sheetPaid = false;

        try {
          await useStripeAccount(connectedAccountId);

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
            paymentConfig.customerSessionClientSecret =
              customerSessionClientSecret;
          } else if (ephemeralKey) {
            paymentConfig.customerEphemeralKeySecret = ephemeralKey;
          } else {
            throw new Error(
              "Either customerSessionClientSecret or ephemeralKey must be provided",
            );
          }

          if (paymentIntent && paymentIntent.trim() !== "") {
            paymentConfig.paymentIntentClientSecret = paymentIntent;
          } else if (setupIntent && setupIntent.trim() !== "") {
            paymentConfig.setupIntentClientSecret = setupIntent;
          } else {
            throw new Error(
              "Either Payment Intent or Setup Intent must be provided",
            );
          }

          const { error: initError } = await initPaymentSheet(paymentConfig);

          if (initError) {
            throw new Error(
              initError.message || t("apptDetPaymentInitFailed"),
            );
          }

          await waitForLoaderDismiss();
          const { error: presentError } = await presentPaymentSheet();

          if (presentError) {
            if (!presentError.code?.includes("Canceled")) {
              showBanner(
                t("apptDetPaymentFailed"),
                presentError.message || t("apptDetPaymentNotCompleted"),
                "error",
                4000,
              );
            }
            return;
          }

          sheetPaid = true;
          setProcessingPayment(true);

          try {
            const checkoutStatus = await pollAppointmentCheckoutStatus(
              checkoutId,
            );

            if (checkoutStatus.status === "completed") {
              const appointmentId = checkoutStatus.appointmentId;
              const appointmentDate =
                checkoutStatus.appointment?.appointmentDate ||
                checkoutStatus.appointment?.appointment_date ||
                null;

              showBanner(
                t("success"),
                t("apptDetPaymentSuccessConfirmed"),
                "success",
                3000,
              );

              let dateFormatted = "";
              if (appointmentDate) {
                const dateParts = String(appointmentDate).split("/");
                if (dateParts.length === 3) {
                  const [month, day, year] = dateParts;
                  dateFormatted = `${year}${month.padStart(
                    2,
                    "0",
                  )}${day.padStart(2, "0")}`;
                }
              }
              const bookingId =
                appointmentId && dateFormatted
                  ? `${dateFormatted}${appointmentId}`
                  : `${Date.now()}${Math.floor(Math.random() * 10000)}`;

              router.push({
                pathname: "/(main)/bookingDetail",
                params: {
                  appointmentId: appointmentId
                    ? appointmentId.toString()
                    : "",
                  bookingId: bookingId,
                  selectedServices: servicesForReceipt(),
                  selectedStaff: isSoloPlan ? "" : selectedStaffId,
                  selectedStaffMember: selectedStaffMember
                    ? JSON.stringify(selectedStaffMember)
                    : "",
                  selectedDate: reduxSelectedDate || "",
                  selectedTimeSlot: reduxSelectedTimeSlot || "",
                  paymentMethod: paymentMethod,
                  totalPrice: chargedService.toFixed(2),
                  tax: tax.toFixed(2),
                  estimatedTotal: chargedTotal.toFixed(2),
                  rewardAmount:
                    chargedReward > 0 ? chargedReward.toFixed(2) : "",
                  businessId: resolvedCheckoutBusinessId,
                  business_id: resolvedCheckoutBusinessId,
                  note: note || "",
                },
              });
              return;
            }

            if (checkoutStatus.status === "failed") {
              // Backend message already covers reason + refund; show as-is.
              showBanner(
                t("ckoutBookingNotCompletedTitle"),
                checkoutStatus.message ||
                  t("ckoutBookingNotCompleted"),
                "error",
                6000,
              );
              router.back();
              return;
            }

            // Still pending after timeout — webhook will finish booking.
            showBanner(
              t("ckoutPaymentReceivedTitle"),
              t("ckoutPaymentReceived"),
              "success",
              5000,
            );
          } finally {
            setProcessingPayment(false);
          }
        } finally {
          useStripeAccount(null).catch(() => {});
          // Held / spent balance changed: keep the shown balance current.
          if (sheetPaid) {
            saveHeldReward(0, false);
            if (requestBody.use_reward_balance || heldRewardCents > 0) {
              void refreshOwnInviteRewardDetails();
            }
          } else if (requestBody.use_reward_balance) {
            // Not paid: this sheet's reward stays held (left out of the
            // fresh balance) and comes back first on the next try.
            const heldCents = dollarsToCents(chargedReward);
            void refreshOwnInviteRewardDetails().then((fresh) => {
              if (fresh) saveHeldReward(heldCents, true);
            });
          } else if (heldRewardCents > 0) {
            // Sent without the balance: whatever this call gave back is in
            // the fresh balance now; only the rest is still held.
            const before = rewardBalanceCents;
            const prevHeld = heldRewardCents;
            void refreshOwnInviteRewardDetails().then((fresh) => {
              if (!fresh) return;
              const now = Math.max(0, Number(fresh.rewardBalanceCents) || 0);
              saveHeldReward(
                Math.min(prevHeld, Math.max(0, before - now)),
                false,
              );
            });
          }
        }
        return;
      }

      const response = (await postCreateAppointment(requestBody)) as {
        success?: boolean;
        message?: string;
        data?: {
          success: boolean;
          message: string;
          data: {
            id: number;
            [key: string]: any;
          };
        };
      } | null;

      if (!response) {
        dispatch(setActionLoader(false));
        return;
      }

      dispatch(setActionLoader(false));

      Logger.log(
        "Appointment API Response:",
        JSON.stringify(response, null, 2),
      );

      const isSuccess = response?.success || response?.data?.success;

      Logger.log("isSuccess:", isSuccess, "response:", response);

      if (isSuccess) {
        const appointmentId =
          (response?.data as any)?.id ||
          (response?.data as any)?.data?.id ||
          null;
        const appointmentDate =
          (response?.data as any)?.appointmentDate ||
          (response?.data as any)?.data?.appointmentDate ||
          null;

        if (paymentMethod === "payLater") {
          let dateFormatted = "";
          if (appointmentDate) {
            const dateParts = appointmentDate.split("/");
            if (dateParts.length === 3) {
              const [month, day, year] = dateParts;
              dateFormatted = `${year}${month.padStart(2, "0")}${day.padStart(
                2,
                "0",
              )}`;
            }
          }
          const bookingId =
            appointmentId && dateFormatted
              ? `${dateFormatted}${appointmentId}`
              : `${Date.now()}${Math.floor(Math.random() * 10000)}`;

          showBanner(t("success"), t("ckoutBookingConfirmed"), "success", 3000);

          router.push({
            pathname: "/(main)/bookingDetail",
            params: {
              appointmentId: appointmentId ? appointmentId.toString() : "",
              bookingId: bookingId,
              selectedServices: servicesForReceipt(),
              selectedStaff: isSoloPlan ? "" : selectedStaffId,
              selectedStaffMember: selectedStaffMember
                ? JSON.stringify(selectedStaffMember)
                : "",
              selectedDate: reduxSelectedDate || "",
              selectedTimeSlot: reduxSelectedTimeSlot || "",
              paymentMethod: paymentMethod,
              totalPrice: serviceTotal.toFixed(2),
              tax: tax.toFixed(2),
              estimatedTotal: estimatedTotal.toFixed(2),
              businessId: resolvedCheckoutBusinessId,
              business_id: resolvedCheckoutBusinessId,
              note: note || "",
            },
          });
        }
      } else {
        showBanner(
          t("ckoutBookingFailedTitle"),
          response?.message || t("ckoutBookFailed"),
          "error",
          4000,
        );
      }
    } catch (error: any) {
      dispatch(setActionLoader(false));
      setProcessingPayment(false);

      Logger.error("Appointment API Error:", error);
      // Offer can't be used (dates, staff, last use taken…): offer the
      // regular price instead of failing.
      const promoRefused =
        requestBody.promotion_id != null ? getPromotionRefusal(error) : null;
      if (promoRefused) {
        setPromoRefusal(promoRefused.message);
        return;
      }
      if (
        handleTimeRefused(
          error,
          paymentMethod === "payNow"
            ? t("apptDetPaymentFailed")
            : t("ckoutBookingFailedTitle"),
        )
      ) {
        return;
      }

      const apiMessage =
        error?.data?.message ||
        error?.response?.data?.message ||
        error?.message;

      showBanner(
        paymentMethod === "payNow"
            ? t("apptDetPaymentFailed")
            : t("ckoutBookingFailedTitle"),
        paymentMethod === "payNow"
          ? apiMessage || t("apptDetPaymentProcessFailed")
          : getAppointmentImageErrorMessage(error),
        "error",
        4000,
      );
    }
  };

  const handlePolicyConfirm = async () => {
    if (policyConfirming) return;
    setPolicyConfirming(true);

    try {
      if (isSubscriptionMode) {
        setPolicySheetVisible(false);
        await completeSubscriptionBooking();
        return;
      }

      if (paymentMethod === "payLater") {
        dispatch(setActionLoader(true));
        let setupIntentId: string | undefined;
        try {
          const stripeHeaders = await getStripeModeHeaders();
          const setupResponse = await ApiService.post<{
            success: boolean;
            message?: string;
            data: CardSetupResponse;
          }>(
            appointmentsEndpoints.cardSetup,
            { business_id: parseInt(resolvedCheckoutBusinessId, 10) },
            { headers: stripeHeaders },
          );

          if (!setupResponse?.success || !setupResponse.data) {
            showBanner(
              t("error"),
              setupResponse?.message ||
                t("ckoutOnlinePaymentsNotSetUp"),
              "error",
              4000,
            );
            return;
          }

          const {
            customer,
            setupIntent,
            setupIntentId: intentId,
            customerSessionClientSecret,
            ephemeralKey,
            connectedAccountId,
          } = setupResponse.data;

          setupIntentId = intentId;

          await useStripeAccount(connectedAccountId);
          try {
            const paymentConfig: any = {
              merchantDisplayName: "Fresh Pass",
              link: { display: PaymentSheet.LinkDisplay.NEVER },
              customerId: customer,
              setupIntentClientSecret: setupIntent,
              defaultBillingDetails: {
                name: user.name || undefined,
                email: user.email || undefined,
              },
            };

            if (customerSessionClientSecret) {
              paymentConfig.customerSessionClientSecret =
                customerSessionClientSecret;
            } else if (ephemeralKey) {
              paymentConfig.customerEphemeralKeySecret = ephemeralKey;
            }

            const { error: initError } = await initPaymentSheet(paymentConfig);
            if (initError) {
              throw new Error(
                initError.message || t("ckoutCardSetupInitFailed"),
              );
            }

            dispatch(setActionLoader(false));
            await waitForLoaderDismiss();
            const { error: presentError } = await presentPaymentSheet();
            if (presentError) {
              if (!presentError.code?.includes("Canceled")) {
                showBanner(
                  t("ckoutCardSetupFailedTitle"),
                  presentError.message || t("ckoutCardSaveFailed"),
                  "error",
                  4000,
                );
              }
              return;
            }
          } finally {
            // Fire-and-forget: initStripe can hang on iOS right after the
            // PaymentSheet dismisses if the SDK hasn't cleaned up yet.
            // Blocking here prevents the outer finally from resetting
            // policyConfirming, which locks the sheet.
            useStripeAccount(null).catch(() => {});
          }
        } catch (error: any) {
          Logger.error("Card setup error:", error);
          showBanner(
            t("error"),
            error?.response?.data?.message ||
              error?.message ||
              t("ckoutCardSaveFailedRetry"),
            "error",
            4000,
          );
          return;
        } finally {
          dispatch(setActionLoader(false));
        }

        setPolicySheetVisible(false);
        await completeServiceBooking(setupIntentId);
        return;
      }

      setPolicySheetVisible(false);
      await completeServiceBooking();
    } finally {
      setPolicyConfirming(false);
    }
  };

  // Typed as a number, but the API sends the staff's own text (e.g. "3 year exp").
  const staffExperience = selectedStaffMember?.experience as unknown;
  const staffName =
    selectedStaffId === "anyone" && assignedStaffId == null
      ? t("bkCheckoutAnyone")
      : (selectedStaffMember?.name ?? "—");
  const staffSub =
    selectedStaffId === "anyone"
      ? assignedStaffId != null
        ? t("bkCheckoutAutoAssigned")
        : t("bkFlowAnyoneSub")
      : staffExperience == null || String(staffExperience).trim() === ""
        ? null
        : typeof staffExperience === "number"
          ? t("bkCheckoutYearsExp", { count: staffExperience })
          : String(staffExperience);
  const isPayNow = paymentMethod === "payNow";

  // Tapping a row goes back to that booking step; bookingNow then returns
  // straight here (no stepping through the rest again).
  const editStep = (target: ReviewEditTarget) => {
    if (processingPayment || policyConfirming) return;
    requestReviewEdit(target);
    handleBackNavigation();
  };

  // A deal's time and staff are fixed: those rows show without edit.
  // A deal picked from a "% off" time stays editable (back to the picker).
  const isDealBooking =
    Boolean(params.slot_offer_id) && !params.time_offer_price;

  const summaryRow = (
    key: ReviewEditTarget,
    icon: React.ReactNode,
    title: string,
    sub: string | null,
    first: boolean,
    editable = true,
  ) => (
    <TouchableOpacity
      key={key}
      style={[styles.ckRow, !first && styles.ckRowBorder]}
      onPress={() => editStep(key)}
      disabled={processingPayment || !editable}
      activeOpacity={0.7}
      accessibilityRole={editable ? "button" : undefined}
      accessibilityLabel={editable ? `${t("edit")} ${title}` : title}
    >
      {icon}
      <View style={styles.ckRowText}>
        <Text style={styles.ckRowTitle} numberOfLines={2}>
          {title}
        </Text>
        {sub ? (
          <Text style={styles.ckRowSub} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {editable ? (
        <View style={styles.ckEdit}>
          <MaterialIcons
            name="edit"
            size={moderateWidthScale(14)}
            color={theme.darkGreen}
          />
        </View>
      ) : null}
    </TouchableOpacity>
  );

  const roundIcon = (name: React.ComponentProps<typeof MaterialIcons>["name"]) => (
    <View style={styles.ckIcon}>
      <MaterialIcons
        name={name}
        size={moderateWidthScale(22)}
        color={theme.darkGreen}
      />
    </View>
  );

  const summaryRows = [
    summaryRow(
      "time",
      roundIcon("event"),
      formatDateDisplay(reduxSelectedDate || ""),
      reduxSelectedTimeSlot
        ? formatSlotTo12h(reduxSelectedTimeSlot)
        : t("bkCheckoutTimeMissing"),
      true,
      !isDealBooking,
    ),
    ...(!isSoloPlan
      ? [
          summaryRow(
            "staff",
            <View style={styles.ckAvatarWrap}>
              {staffImageUri ? (
                <AppImage
                  uri={staffImageUri}
                  style={styles.ckAvatar}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.ckAvatar} />
              )}
            </View>,
            staffName,
            staffSub,
            false,
            !isDealBooking,
          ),
        ]
      : []),
    ...(!isSubscriptionMode
      ? [
          summaryRow(
            "payment",
            roundIcon(isPayNow ? "credit-card" : "storefront"),
            isPayNow ? t("bkFlowPayNow") : t("bkFlowPayLater"),
            isPayNow ? t("bkFlowPayNowSub") : t("bkFlowPayLaterSub"),
            false,
          ),
        ]
      : []),
  ];

  const renderPlanCard = () => {
    if (!subscriptionData) return null;
    const pill = getCustomerSubscriptionPill(subscriptionData);
    const dateDisplay = getCustomerSubscriptionDateDisplay(subscriptionData);
    const scheduleDate = formatCustomerScheduleDate(
      dateDisplay.kind,
      dateDisplay.date,
    );
    const displayPrice = getCustomerSubscriptionDisplayPrice(subscriptionData);
    return (
      <FlowCard style={styles.ckCard}>
        <View style={styles.ckPlanHeader}>
          <View style={styles.ckPlanTitleRow}>
            <Feather
              name="star"
              size={moderateWidthScale(18)}
              color={theme.selectCard}
            />
            <Text style={styles.ckPlanTitle} numberOfLines={2}>
              {subscriptionData.subscriptionPlan}
            </Text>
          </View>
          <View style={styles.ckPill}>
            <Text style={styles.ckPillText}>{pill.label.toUpperCase()}</Text>
          </View>
        </View>
        <View style={styles.ckPlanMeta}>
          <Text style={styles.ckRowSub} numberOfLines={1}>
            {subscriptionData.business}
          </Text>
          <Text style={styles.ckPlanPrice}>
            ${displayPrice}
            <Text style={styles.ckRowSub}>{t("bkFlowPerMonth")}</Text>
          </Text>
        </View>
        {subscriptionData.paymentDate || scheduleDate ? (
          <View style={styles.ckPlanDates}>
            {subscriptionData.paymentDate ? (
              <View style={styles.ckPlanDate}>
                <Text style={styles.ckLineLabel}>{t("bkFlowPlanPayment")}</Text>
                <Text style={styles.ckPlanDateValue}>
                  {subscriptionData.paymentDate}
                </Text>
              </View>
            ) : null}
            {scheduleDate ? (
              <View style={styles.ckPlanDate}>
                <Text style={styles.ckLineLabel}>
                  {getCustomerScheduleDateLabel(dateDisplay.kind)}
                </Text>
                <Text style={styles.ckPlanDateValue}>{scheduleDate}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
        {selectedSubscriptionPlanServices &&
        selectedSubscriptionPlanServices.length > 0 ? (
          <View style={styles.ckLines}>
            <SectionLabel label={t("bkFlowPlanServicesLabel")} />
            {selectedSubscriptionPlanServices.map((svc) => {
              const duration =
                svc.durationHours > 0 || svc.durationMinutes > 0
                  ? formatServiceDuration(svc.durationHours, svc.durationMinutes)
                  : null;
              return (
                <View key={svc.id} style={styles.ckLine}>
                  <View style={styles.ckRowText}>
                    <Text style={styles.ckLineName}>
                      {svc.name} × {svc.quantity ?? 1}
                    </Text>
                    {duration ? (
                      <Text style={styles.ckRowSub}>{duration}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.ckLinePrice}>${svc.price}</Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </FlowCard>
    );
  };

  return (
    <View style={styles.ckRoot}>
      <StatusBar barStyle="light-content" />
      <FlowHeader title={t("bkCheckoutTitle")} onBack={handleBackNavigation} />

      <ScrollView
        style={styles.ckFlex}
        contentContainerStyle={styles.ckContent}
        showsVerticalScrollIndicator={false}
      >
        <FlowTitle
          title={t("bkCheckoutReviewTitle")}
          subtitle={t("bkCheckoutReviewSub")}
        />

        <FlowCard style={styles.ckSummary}>{summaryRows}</FlowCard>

        {!isSubscriptionMode ? (
          <FlowCard style={styles.ckCard}>
            <SectionLabel
              label={t("bkCheckoutServices")}
              meta={String(selectedServices.length)}
            />
            <View style={styles.ckLines}>
              {selectedServices.map((service) => (
                <View key={service.id} style={styles.ckLine}>
                  <View style={styles.ckRowText}>
                    <Text style={styles.ckLineName} numberOfLines={2}>
                      {service.name}
                    </Text>
                    {service.duration && service.duration !== "N/A" ? (
                      <Text style={styles.ckRowSub}>{service.duration}</Text>
                    ) : null}
                  </View>
                  {promoServiceLine(service.id) ? (
                    <View style={styles.pbkPriceCol}>
                      <Text style={styles.ckLinePrice}>
                        ${promoServiceLine(service.id)!.finalPrice.toFixed(2)}
                      </Text>
                      <Text
                        style={styles.pbkStruck}
                        accessibilityLabel={t("pbkWasPrice", {
                          price: `$${service.price.toFixed(2)}`,
                        })}
                      >
                        ${service.price.toFixed(2)}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.ckLinePrice}>
                      ${service.price.toFixed(2)}
                    </Text>
                  )}
                </View>
              ))}
            </View>
            <View style={styles.ckDivider} />
            <View style={styles.ckLine}>
              <Text style={styles.ckLineLabel}>{t("bkCheckoutSubtotal")}</Text>
              <Text style={styles.ckLineValue}>
                ${totalPrice.toFixed(2)} USD
              </Text>
            </View>
            {timeDealDiscount > 0 ? (
              <View
                style={styles.ckLine}
                accessible
                accessibilityLabel={`${t("bkTimeDealLine", { percent: timeDealPercent })}, \u2212$${timeDealDiscount.toFixed(2)} USD`}
              >
                <Text
                  style={[styles.ckLineLabel, styles.pbkOfferLabel]}
                  numberOfLines={2}
                >
                  {t("bkTimeDealLine", { percent: timeDealPercent })}
                </Text>
                <Text style={[styles.ckLineValue, styles.ckRewardValue]}>
                  {"\u2212"}${timeDealDiscount.toFixed(2)} USD
                </Text>
              </View>
            ) : null}
            {promoApplied && promoDiscount > 0 ? (
              <>
                <View
                  style={styles.ckLine}
                  accessible
                  accessibilityLabel={`${promoQuote!.title || t("pbkOfferLine")}, \u2212$${promoDiscount.toFixed(2)} USD`}
                >
                  <Text
                    style={[styles.ckLineLabel, styles.pbkOfferLabel]}
                    numberOfLines={2}
                  >
                    {promoQuote!.title || t("pbkOfferLine")}
                  </Text>
                  <Text style={[styles.ckLineValue, styles.ckRewardValue]}>
                    {"\u2212"}${promoDiscount.toFixed(2)} USD
                  </Text>
                </View>
                <View style={styles.pbkAppliedPill}>
                  <MaterialIcons
                    name="local-offer"
                    size={moderateWidthScale(14)}
                    color={theme.orangeBrownText}
                  />
                  <Text style={styles.pbkAppliedText}>
                    {resolveRouteParam(params.promotion_label).trim()
                      ? t("pbkOfferAppliedLabel", {
                          label: resolveRouteParam(params.promotion_label).trim(),
                        })
                      : t("pbkOfferApplied")}
                  </Text>
                </View>
              </>
            ) : null}
            <View style={styles.ckLine}>
              <Text style={styles.ckLineLabel}>{t("bkCheckoutTax")}</Text>
              <Text style={styles.ckLineValue}>${tax.toFixed(2)} USD</Text>
            </View>
            {rewardEstimate > 0 ? (
              <View
                style={styles.ckLine}
                accessible
                accessibilityLabel={`${t("rwPayRewardLine")}, \u2212$${rewardEstimate.toFixed(2)} USD`}
              >
                <Text style={styles.ckLineLabel}>{t("rwPayRewardLine")}</Text>
                <Text style={[styles.ckLineValue, styles.ckRewardValue]}>
                  {"\u2212"}${rewardEstimate.toFixed(2)} USD
                </Text>
              </View>
            ) : null}
            {canUseRewardBalance ? (
              <RewardBalanceToggle
                value={useRewardBalance}
                onValueChange={setUseRewardBalance}
                balanceCents={rewardBalanceCents}
                appliedAmount={rewardEstimate}
                variant="light"
                disabled={processingPayment || policyConfirming}
              />
            ) : null}
          </FlowCard>
        ) : (
          renderPlanCard()
        )}

        {activePromotionId != null && promoLoading && !promoQuote ? (
          <View style={styles.pbkNotice}>
            <ActivityIndicator size="small" color={theme.darkGreen} />
            <Text style={styles.pbkNoticeText}>{t("pbkCheckingOffer")}</Text>
          </View>
        ) : null}
        {promoApplied ? (
          <View style={styles.pbkVerified} accessibilityRole="text">
            <MaterialIcons
              name="check-circle"
              size={moderateWidthScale(22)}
              color={theme.successCheck}
            />
            <View style={styles.ckRowText}>
              <Text style={styles.pbkVerifiedTitle}>
                {t("pbkOfferVerifiedTitle")}
              </Text>
              <Text style={styles.ckRowSub}>{t("pbkOfferVerifiedSub")}</Text>
            </View>
          </View>
        ) : null}
        {promotionParamId != null && promoNotice ? (
          <View style={styles.pbkNotice} accessibilityRole="text">
            <MaterialIcons
              name="info-outline"
              size={moderateWidthScale(20)}
              color={theme.orangeBrownText}
            />
            <View style={styles.ckRowText}>
              <Text style={styles.pbkNoticeText}>{promoNotice}</Text>
              <Text style={styles.ckRowSub}>{t("pbkRegularPriceNote")}</Text>
            </View>
          </View>
        ) : null}

        {/* Optional offer-email consent: unticked by default, sent only when ticked */}
        <TouchableOpacity
          style={styles.pmkOptInRow}
          activeOpacity={0.8}
          onPress={() => setMarketingOptIn((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: marketingOptIn }}
          accessibilityLabel={t("pmkOptInTitle")}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        >
          <MaterialIcons
            name={marketingOptIn ? "check-box" : "check-box-outline-blank"}
            size={moderateWidthScale(24)}
            color={marketingOptIn ? theme.darkGreen : theme.lightGreen}
          />
          <View style={styles.ckRowText}>
            <Text style={styles.pmkOptInTitle}>{t("pmkOptInTitle")}</Text>
            <Text style={styles.ckRowSub}>{t("pmkOptInHint")}</Text>
          </View>
        </TouchableOpacity>

        {/* Photos & note: always shown so they can be added or changed here */}
        <FlowCard style={styles.ckSummary}>
          {summaryRow(
            "extras",
            roundIcon("add-a-photo"),
            t("bkFlowStepExtras"),
            attachedImageUris.length > 0 || note.trim()
              ? null
              : t("bkFlowExtrasSubtitle"),
            true,
          )}
          {attachedImageUris.length > 0 ? (
            <View style={[styles.ckExtrasBody, styles.ckPhotos]}>
              {attachedImageUris.map((uri, index) => (
                <AppImage
                  key={`${uri}-${index}`}
                  uri={uri}
                  style={styles.ckPhoto}
                  resizeMode="cover"
                />
              ))}
            </View>
          ) : null}
          {note.trim() ? (
            <View style={[styles.ckExtrasBody, styles.ckNote]}>
              <MaterialIcons
                name="format-quote"
                size={moderateWidthScale(22)}
                color={theme.selectCard}
              />
              <Text style={styles.ckNoteText} numberOfLines={8}>
                {note.trim()}
              </Text>
            </View>
          ) : null}
        </FlowCard>
      </ScrollView>

      {!isSubscriptionMode ? (
        <View style={styles.ckTotalBar}>
          <Text style={styles.ckTotalLabel}>
            {rewardEstimate > 0 ? t("rwPayCardTotal") : t("bkCheckoutTotal")}
          </Text>
          <Text style={styles.ckTotalValue}>
            ${cardTotalEstimate.toFixed(2)} USD
          </Text>
        </View>
      ) : null}
      <FlowFooter
        primary={{
          label: t("confirmBooking"),
          icon: "event-available",
          onPress: handleBookNow,
          disabled: processingPayment,
        }}
      />

      {processingPayment && (
        <View style={styles.processingOverlay}>
          <View style={styles.processingContainer}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={styles.processingText}>{t("processingPayment")}</Text>
          </View>
        </View>
      )}

      <OutcomeConfirmSheet
        visible={promoRefusal != null}
        onClose={() => setPromoRefusal(null)}
        onConfirm={() => {
          const message = promoRefusal;
          setPromoRefusal(null);
          dropPromotion(message);
          // Re-quote at the regular price, then the usual confirm steps.
          void handleBookNow();
        }}
        title={t("pbkOfferUnavailableTitle")}
        question={t("pbkOfferUnavailableQuestion")}
        message={promoRefusal ?? ""}
        confirmLabel={t("pbkBookRegularPrice")}
      />

      <CancellationPolicySheet
        visible={policySheetVisible}
        onClose={() => {
          if (!policyConfirming) {
            setPolicySheetVisible(false);
          }
        }}
        onConfirm={handlePolicyConfirm}
        quote={policyQuote}
        isPayLater={!isSubscriptionMode && paymentMethod === "payLater"}
        confirming={policyConfirming}
      />
    </View>
  );
}

export default function Checkout() {
  return <CheckoutContent />;
}
