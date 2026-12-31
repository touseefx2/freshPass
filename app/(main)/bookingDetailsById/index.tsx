import React, {
  useMemo,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Linking,
  Platform,
  Alert,
  ActivityIndicator,
  Share,
  useWindowDimensions,
} from "react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useTheme, useAppDispatch, useAppSelector } from "@/src/hooks/hooks";
import AppImage from "@/src/components/AppImage";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  setActionLoader,
  openFullImageModal,
} from "@/src/state/slices/generalSlice";
import { Theme } from "@/src/theme/colors";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { moderateHeightScale, moderateWidthScale, iconScale } from "@/src/theme/dimensions";
import { Ionicons, Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import Button from "@/src/components/button";
import { formatClock } from "@/src/components/checkIn/checkInParts";
import { checkInBooking } from "@/src/services/checkInService";
import CancelBookingBottomSheet from "@/src/components/CancelBookingBottomSheet";
import OutcomeConfirmSheet from "@/src/components/OutcomeConfirmSheet";
import RestoreVisitSheet from "@/src/components/RestoreVisitSheet";
import RetryButton from "@/src/components/retryButton";
import { ApiService } from "@/src/services/api";
import Logger from "@/src/services/logger";
import {
  appointmentsEndpoints,
  chatEndpoints,
} from "@/src/services/endpoints";
import { PaymentSheet, useStripe } from "@stripe/stripe-react-native";
import {
  fetchAppointmentPaymentSheetParams,
  getStripeModeHeaders,
  useStripeAccount as setStripeAccount,
} from "@/src/services/stripeService";
import {
  CalendarIcon,
  ContactIcon,
  PersonIcon,
  SupportIcon,
  WalletIcon,
} from "@/assets/icons";
import StackHeader from "@/src/components/StackHeader";
import ReviewPromptModal from "@/src/components/reviewPromptModal";
import { useDownloadMedia } from "@/src/hooks/useDownloadMedia";
import ShareOptionsBottomSheet from "@/src/components/ShareOptionsBottomSheet";
import PotentialContactsModal, {
  type PotentialContact,
} from "@/src/components/PotentialContactsModal";
import TipSection from "@/src/components/tipSection";
import PayAndTipModal from "@/src/components/payAndTipModal";
import RewardPayConfirmSheet from "@/src/components/rewards/RewardPayConfirmSheet";
import { refreshOwnInviteRewardDetails } from "@/src/services/rewardsService";
import { dollarsToCents } from "@/src/utils/rewardMath";
import {
  getRewardHold,
  setRewardHold,
  subscribeRewardHold,
} from "@/src/services/rewardHoldMemory";
import { store } from "@/src/state/store";
import {
  formatTipAmount,
  formatTipRecipientName,
  type PaidTip,
  type PendingTip,
} from "@/src/services/tipService";
import { resolveApiImageUrl } from "@/src/utils/media";
import { isPaymentsEnabled } from "@/src/utils/paymentsEnabled";
import type { AffiliatedBusiness } from "@/src/types/affiliation";
import type {
  AppointmentCancellationPolicy,
  AppointmentVisitStatus,
  MembershipPolicy,
  OutcomeCorrectionPreview,
  OutcomeSummary,
} from "@/src/types/cancellationPolicy";
import OutcomeSummaryCard from "@/src/components/OutcomeSummaryCard";
import type {
  AppointmentReview,
  InPersonPayment,
  VisitReceipt,
} from "@/src/types/afterVisit";
import {
  fetchBookAgain,
  fetchViewAndPay,
} from "@/src/services/afterVisitService";
import InPersonPaymentCard from "@/src/components/afterVisit/inPersonPaymentCard";
import {
  PromotionBreakdownCard,
  promotionAmounts as readPromotionAmounts,
  promotionServiceLines,
  type PromotionAmounts,
  type PromotionServiceLine,
} from "@/src/components/afterVisit/promotionBreakdown";
import { createStyles } from "./styles";
import { salonNow } from "@/src/utils/salonTimezone";
import {
  getDefaultAvatarImage,
  getDefaultBusinessLogo,
} from "@/src/services/remoteConfigService";

const SEND_MESSAGE_URL = "/api/chat/messages";

function formatPolicyDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return dayjs(date).format("MMM D, YYYY, h:mm A");
}

function normalizeCardLastFour(value: unknown): string | null {
  if (value == null) return null;
  const digits = String(value).replace(/\D/g, "");
  if (digits.length < 4) return null;
  return digits.slice(-4);
}

function getFreeCancellationLabel(
  policy: AppointmentCancellationPolicy,
  translate: (key: string, options?: Record<string, string>) => string,
): string {
  if (policy.cancellationFeePercent === 0) {
    return translate("freeCancellationAnyTime");
  }
  const formatted = formatPolicyDateTime(policy.freeCancellationUntil);
  if (formatted) {
    return translate("freeCancellationUntil", { date: formatted });
  }
  return translate("freeCancellationNotAvailable");
}

function getMembershipFreeCancellationLabel(
  policy: MembershipPolicy,
  translate: (key: string, options?: Record<string, string>) => string,
): string {
  const formatted = formatPolicyDateTime(policy.freeCancellationUntil);
  if (formatted) {
    return translate("freeCancellationUntil", { date: formatted });
  }
  if (!policy.lateCancelForfeitsVisit) {
    return translate("visitReturned");
  }
  return translate("freeCancellationNotAvailable");
}

function getVisitStatusLabel(
  visitStatus: AppointmentVisitStatus | string | null | undefined,
  translate: (key: string) => string,
): string | null {
  if (!visitStatus) return null;
  switch (visitStatus) {
    case "forfeited":
      return translate("visitStatusForfeited");
    case "returned":
      return translate("visitStatusReturned");
    case "restored":
      return translate("visitStatusRestored");
    case "used":
      return translate("outcomeVisitUsed");
    case "reserved":
      return translate("visitStatusReserved");
    default:
      return String(visitStatus);
  }
}
type PotentialContactsResponse = {
  success: boolean;
  data: {
    data: PotentialContact[];
    meta: { current_page: number; last_page: number };
  };
};

type SendMessageResponse = {
  success: boolean;
  message: string;
  data?: unknown;
};

// A tip only becomes available once the Stripe webhook settles the service
// payment, which lands a moment after the payment sheet closes.
type InfoRowProps = {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  onPress?: () => void;
  isLast?: boolean;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
};

// One line of the details card. A chevron shows only when the row opens
// something; otherwise a same-width spacer keeps the values aligned.
function InfoRow({
  icon,
  label,
  children,
  onPress,
  isLast,
  styles,
  theme,
}: InfoRowProps) {
  const rowStyle = [styles.infoListRow, isLast && styles.infoListRowLast];
  const content = (
    <>
      <View style={styles.infoListIcon}>{icon}</View>
      <Text style={styles.infoListLabel} numberOfLines={2}>
        {label}
      </Text>
      <View style={styles.infoListValueWrap}>{children}</View>
      {onPress ? (
        <Ionicons
          name="chevron-forward"
          size={moderateWidthScale(16)}
          color={theme.lightGreen5}
          style={styles.infoListChevron}
        />
      ) : (
        <View style={styles.infoListChevron} />
      )}
    </>
  );

  if (!onPress) {
    return <View style={rowStyle}>{content}</View>;
  }
  return (
    <TouchableOpacity
      style={rowStyle}
      activeOpacity={0.7}
      onPress={onPress}
      accessibilityRole="button"
    >
      {content}
    </TouchableOpacity>
  );
}

const TIP_AVAILABILITY_POLL_DELAYS_MS = [0, 2000, 2000];

type BookingStatus =
  | "ongoing"
  | "active"
  | "complete"
  | "cancelled"
  | "expired"
  | "awaiting_outcome"
  | "no_show"
  /** Client 12-10 check-in: booked customer arrived / walk-in taken */
  | "checked_in"
  | "in_service"
  /** Walk-in on the Checked-in list / walk-in who left before being taken */
  | "waiting"
  | "customer_left";

interface BookingItem {
  businessIsDeleted?: boolean;
  staffIsDeleted?: boolean;
  id: string;
  serviceName: string;
  serviceDescription?: string | null;
  serviceLabels?: string[];
  serviceImageUrl?: string | null;
  membershipType?: string;
  planName?: string;
  planDescription?: string | null;
  type?: "subscription" | "service";
  staffName: string;
  location?: string;
  dateTime: string;
  duration: string;
  price: string;
  serviceTotal?: number | null;
  user: string;
  status: BookingStatus;
  businessId?: number;
  businessName?: string;
  businessAddress?: string;
  businessLatitude?: string;
  businessLongitude?: string;
  businessLogoUrl?: string;
  businessAverageRating?: number;
  businessTimezone?: string | null;
  workingWithBusiness?: AffiliatedBusiness | null;
  paymentMethod?: string;
  paidAmount?: string | null;
  /** Part of the service paid from the reward balance (dollars, 0 when none) */
  rewardAmount?: number | null;
  /** Service payment is still outstanding. Keep using for existing pay UI. */
  owesPayment?: boolean;
  /**
   * Completed pay-later appointment that is still unpaid.
   * Use this to open combined service + tip payment sheet.
   */
  paymentDueNow?: boolean;
  paidAt?: string | null;
  subscriptionVisits?: {
    used: number;
    upcoming: number;
    total: number;
    remaining: number;
    bookable?: number;
  } | null;
  owner?: {
    id: number;
    name: string;
    profile_pic: string | null;
  };
  notes?: string | null;
  inspiration?: {
    reel?: {
      id: number;
      caption?: string | null;
      look_tag?: string | null;
      thumbnail_url?: string | null;
      playback_url?: string | null;
      business_id?: number | null;
    } | null;
    try_on?: {
      id: number;
      image_url?: string | null;
      view?: string | null;
      created_at?: string | null;
    } | null;
  } | null;
  appointmentDate?: string;
  appointmentTime?: string;
  createdAt?: string | null;
  userId?: number | null;
  userProfilePic?: string | null;
  staffId?: number | null;
  subscription_id?: number | null;
  service_ids: number[] | null;
  staffImage?: string | null;
  staffIsOwner?: boolean;
  tipRecipientType?: "staff" | "business";
  tipRecipientName?: string;
  canTip?: boolean;
  /** false = business has no Stripe Connect: no in-app pay or tip */
  businessPaymentsEnabled?: boolean;
  /** Customer chose No Tip on the pay-and-tip sheet; never ask again. */
  tipDeclined?: boolean;
  tip?: PaidTip | null;
  pendingTip?: PendingTip | null;
  images?: Array<{
    id: number;
    name: string;
    url: string;
    mime_type?: string | null;
    size?: number | null;
  }>;
  cancellationPolicy?: AppointmentCancellationPolicy | null;
  membershipPolicy?: MembershipPolicy | null;
  visitStatus?: AppointmentVisitStatus | string | null;
  visitRestoreReason?: string | null;
  hasSavedCard?: boolean;
  cardLastFour?: string | null;
  outcomeMarkedAt?: string | null;
  outcomeMarkedById?: number | null;
  canMarkOutcome?: boolean;
  canCorrectOutcome?: boolean;
  canRestoreVisit?: boolean;
  /** Check-in (client 12-10): server flag, arrival / take times, walk-in */
  canCheckIn?: boolean;
  checkedInAt?: string | null;
  takenAt?: string | null;
  completedAt?: string | null;
  leftAt?: string | null;
  isWalkIn?: boolean;
  canMarkNoShow?: boolean;
  outcomeSummary?: OutcomeSummary | null;
  /** "I paid at the salon" claim and how the business answered it */
  inPersonPayment?: InPersonPayment | null;
  /** Checkout receipt (null before completion): paid / covered / unpaid + method */
  receipt?: VisitReceipt | null;
  canConfirmInPersonPayment?: boolean;
  canRejectInPersonPayment?: boolean;
  /** This visit's review (one per appointment) */
  review?: AppointmentReview | null;
  /** Profile Promotion amounts as booked (null = no offer) */
  promotion?: PromotionAmounts | null;
  /** Services the offer discounted */
  promotionServices?: PromotionServiceLine[];
  /** false = guest booked by the owner (no FreshPass app) */
  customerHasAppAccount?: boolean | null;
  userEmail?: string | null;
}

interface ApiBookingResponse {
  id: number;
  businessId: number;
  /** Business closed its account; business* fields still filled */
  businessIsDeleted?: boolean;
  /** Assigned pro left; staff* fields still filled */
  staffIsDeleted?: boolean;
  owner?: {
    id: number;
    name: string;
    profile_pic: string | null;
  };
  businessTitle: string;
  businessAddress: string;
  businessLatitude: string;
  businessLongitude: string;
  businessLogoUrl: string | null;
  businessAverageRating: number;
  businessTimezone?: string | null;
  business?: {
    id: number;
    title: string;
    logo_url?: string | null;
    complete_address?: string | null;
    working_with_business_id?: number | null;
    working_with_business?: AffiliatedBusiness | null;
  } | null;
  userId: number;
  user: string;
  userProfilePic: string | null;
  /** null for guests booked without an email */
  userEmail: string | null;
  customerHasAppAccount?: boolean | null;
  appointmentType: "service" | "subscription";
  paymentMethod: string;
  subscriptionId: number | null;
  subscription: any | null;
  subscriptionPlanType: string | null;
  subscriptionPlanDescription: string | null;
  services: Array<{
    id: number;
    name: string;
    description: string | null;
    label?: string | null;
    image?: string | null;
    image_url?: string | null;
    /** What is charged (after any offer) */
    price: string;
    originalPrice?: number | string | null;
    discount?: number | string | null;
    duration: {
      hours: number;
      minutes: number;
    };
  }>;
  totalPrice: number;
  subscriptionServices: any;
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
  paidAmount: string | null;
  /** Dollars from the reward balance (0 when none) */
  rewardAmount?: number | string | null;
  owesPayment?: boolean;
  paymentDueNow?: boolean;
  paidAt?: string | null;
  notes: string | null;
  inspiration?: {
    reel?: {
      id: number;
      caption?: string | null;
      look_tag?: string | null;
      thumbnail_url?: string | null;
      playback_url?: string | null;
      business_id?: number | null;
    } | null;
    try_on?: {
      id: number;
      image_url?: string | null;
      view?: string | null;
      created_at?: string | null;
    } | null;
  } | null;
  cancelReason: string | null;
  cancelDate: string | null;
  createdAt: string;
  deleted_at: string | null;
  images?: Array<{
    id: number;
    name: string;
    url: string;
    mime_type?: string | null;
    size?: number | null;
  }>;
  tipRecipientType?: "staff" | "business";
  tipRecipientStaffId?: number | null;
  tipRecipientName?: string;
  canTip?: boolean;
  businessPaymentsEnabled?: boolean;
  tipDeclined?: boolean;
  tip?: PaidTip | null;
  pendingTip?: PendingTip | null;
  cancellationPolicy?: AppointmentCancellationPolicy | null;
  membershipPolicy?: MembershipPolicy | null;
  visitStatus?: AppointmentVisitStatus | string | null;
  visitRestoreReason?: string | null;
  hasSavedCard?: boolean;
  cardLastFour?: string | null;
  card_last_four?: string | null;
  outcomeMarkedAt?: string | null;
  outcomeMarkedById?: number | null;
  canMarkOutcome?: boolean;
  canCorrectOutcome?: boolean;
  canRestoreVisit?: boolean;
  canCheckIn?: boolean;
  checkedInAt?: string | null;
  takenAt?: string | null;
  completedAt?: string | null;
  leftAt?: string | null;
  isWalkIn?: boolean;
  canMarkNoShow?: boolean;
  outcomeSummary?: OutcomeSummary | null;
  inPersonPayment?: InPersonPayment | null;
  /** Checkout receipt (null before completion): paid / covered / unpaid + method */
  receipt?: VisitReceipt | null;
  canConfirmInPersonPayment?: boolean;
  canRejectInPersonPayment?: boolean;
  review?: AppointmentReview | null;
  /** Profile Promotion as booked: id, title, source, originalPrice, discount, finalPrice, conflict */
  promotion?: unknown;
}

export default function BookingDetailsById() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { showBanner } = useNotificationContext();
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const user = useAppSelector((state: any) => state.user);
  const { downloadMedia, downloadingUrl } = useDownloadMedia();
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [cancelFeeNotice, setCancelFeeNotice] = useState<string | null>(null);
  // Late reschedule fee prompt (reschedule-preview chargeAmount > 0).
  const [rescheduleFeeMessage, setRescheduleFeeMessage] = useState<
    string | null
  >(null);
  const [correctionSheetVisible, setCorrectionSheetVisible] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [correctionConfirming, setCorrectionConfirming] = useState(false);
  const [correctionPreview, setCorrectionPreview] =
    useState<OutcomeCorrectionPreview | null>(null);
  const [restoreVisitSheetVisible, setRestoreVisitSheetVisible] =
    useState(false);
  const [restoreVisitSubmitting, setRestoreVisitSubmitting] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const hasShownReviewPromptForVisit = useRef(false);
  const [shareSheetVisible, setShareSheetVisible] = useState(false);
  const [shareImageUrl, setShareImageUrl] = useState<string | null>(null);
  const [shareToUserModalVisible, setShareToUserModalVisible] = useState(false);
  const [potentialContacts, setPotentialContacts] = useState<
    PotentialContact[]
  >([]);
  const [potentialPage, setPotentialPage] = useState(1);
  const [potentialLastPage, setPotentialLastPage] = useState(1);
  const [potentialLoading, setPotentialLoading] = useState(false);
  const [potentialLoadingMore, setPotentialLoadingMore] = useState(false);
  const [potentialError, setPotentialError] = useState(false);
  const [shareSending, setShareSending] = useState(false);
  const [booking, setBooking] = useState<BookingItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payAndTipModalVisible, setPayAndTipModalVisible] = useState(false);
  // Reward balance confirm before "Pay now" (only when the balance is > 0).
  // `tip` = tip sent with this payment; `shownTip` = tip shown in the summary.
  const [rewardConfirm, setRewardConfirm] = useState<{
    tip: number | null | undefined;
    shownTip: number;
  } | null>(null);
  const [policyExpanded, setPolicyExpanded] = useState(false);

  const bookingId = params.bookingId as string;
  // Set by payment_request / review_request notifications so the tap lands in
  // the relevant flow instead of just the details screen.
  const shouldOpenPay = params.openPay === "1";
  const shouldOpenReview = params.openReview === "1";
  const hasHandledNotificationAction = useRef(false);
  // Blocks a second "Pay" tap on the reward confirm sheet from starting a
  // second payment sheet while the first one is loading.
  const rewardPayingRef = useRef(false);
  // Reward of this screen's last payment sheet that was opened with the
  // balance and not completed. Own details leave a held balance out, but the
  // next call gives it back first, so the retry offers the same balance.
  // Kept per appointment in rewardHoldMemory so it outlives this screen and
  // is shared with View & Pay (same payment sheet).
  const [heldRewardCents, setHeldRewardCentsState] = useState(() =>
    getRewardHold(bookingId, user.id ?? null),
  );
  const heldRewardCentsRef = useRef(heldRewardCents);
  // newHold: a new sheet took it now (its 24h starts again)
  const setHeldRewardCents = (cents: number, newHold = true) => {
    setRewardHold(bookingId, user.id ?? null, cents, newHold);
    heldRewardCentsRef.current = cents;
    setHeldRewardCentsState(cents);
  };
  // A hold saved late by View & Pay (after its refresh) shows here.
  useEffect(
    () =>
      subscribeRewardHold(() => {
        const held = getRewardHold(
          bookingId,
          store.getState().user.id ?? null,
        );
        heldRewardCentsRef.current = held;
        setHeldRewardCentsState(held);
      }),
    [bookingId],
  );
  // Last "Use my reward balance" choice on the confirm sheet (kept on retry).
  const [lastUseReward, setLastUseReward] = useState(true);
  const userRole = useAppSelector((state) => state.user.userRole);
  let staffClientname = "";
  // No staff on the appointment (Solo plans have no staff list) — the owner
  // serves it, so show them instead of "Anyone".
  const isServedByOwner =
    booking?.staffId == null && !!booking?.owner?.name?.trim();
  if (userRole === "customer") {
    const base = booking?.staffName ?? "Anyone";
    staffClientname = isServedByOwner
      ? (booking?.owner?.name?.trim() ?? base)
      : booking?.staffIsOwner && base.toLowerCase() !== "anyone"
        ? `${base} · ${t("owner")}`
        : base;
  } else {
    staffClientname = booking?.user ?? t("apptDetUser");
  }
  // "Anyone" stays the English sentinel for checks; show it translated.
  const staffClientDisplayName =
    staffClientname.toLowerCase() === "anyone"
      ? t("bkFlowAnyone")
      : staffClientname;

  const handlePersonPress = useCallback(() => {
    if (!booking) {
      return;
    }

    if (userRole === "customer") {
      const staffId = booking.staffId;
      if (!staffId || staffClientname.toLowerCase() === "anyone") {
        return;
      }

      router.push({
        pathname: "/(main)/staffDetail",
        params: { id: String(staffId) },
      });
    } else {
      const customerId = booking.userId;
      if (!customerId) {
        return;
      }

      router.push({
        pathname: "/(main)/customerDetail",
        params: { id: String(customerId) },
      });
    }
  }, [booking, router, staffClientname, userRole]);

  const hasAssignedStaff =
    (userRole === "business" || userRole === "staff") &&
    booking?.staffId != null;

  const assignedStaffDisplayName = useMemo(() => {
    const name =
      typeof booking?.staffName === "string" ? booking.staffName.trim() : "";
    if (!name || name.toLowerCase() === "anyone") {
      return null;
    }
    if (booking?.staffIsOwner) {
      return `${name} · ${t("owner")}`;
    }
    return name;
  }, [booking?.staffIsOwner, booking?.staffName, t]);

  const assignedStaffImageUri = useMemo(() => {
    const resolved = resolveApiImageUrl(booking?.staffImage);
    const fallback = getDefaultAvatarImage();
    return resolved || fallback || null;
  }, [booking?.staffImage]);

  // Business can open staff detail, except when assigned staff is the owner.
  const canOpenAssignedStaff =
    userRole === "business" && booking?.staffIsOwner !== true;

  const handleAssignedStaffPress = useCallback(() => {
    if (!canOpenAssignedStaff) {
      return;
    }

    const staffId = booking?.staffId;
    if (staffId == null) {
      return;
    }

    router.push({
      pathname: "/(main)/staffDetail",
      params: { id: String(staffId) },
    });
  }, [booking?.staffId, canOpenAssignedStaff, router]);

  const mapApiStatusToBookingStatus = (apiStatus: string): BookingStatus => {
    switch (apiStatus.toLowerCase()) {
      case "scheduled":
        return "ongoing";
      case "pending":
        return "active";
      case "completed":
        return "complete";
      case "cancelled":
        return "cancelled";
      case "expired":
        return "expired";
      case "awaiting_outcome":
        return "awaiting_outcome";
      case "no_show":
        return "no_show";
      case "checked_in":
        return "checked_in";
      case "in_service":
        return "in_service";
      case "waiting":
        return "waiting";
      case "customer_left":
        return "customer_left";
      default:
        return "active";
    }
  };

  const formatDuration = (
    services: ApiBookingResponse["services"],
    subscriptionServices: any,
  ): string => {
    let allServices: any[] = [];

    // Handle services array
    if (Array.isArray(services) && services.length > 0) {
      allServices = services;
    }

    // Handle subscriptionServices - can be array or object
    if (subscriptionServices) {
      if (
        Array.isArray(subscriptionServices) &&
        subscriptionServices.length > 0
      ) {
        allServices = subscriptionServices;
      } else if (
        typeof subscriptionServices === "object" &&
        !Array.isArray(subscriptionServices)
      ) {
        // If it's an object, try to extract services from it
        const values = Object.values(subscriptionServices);
        if (values.length > 0 && Array.isArray(values[0])) {
          allServices = values[0] as any[];
        }
      }
    }

    if (allServices.length === 0) {
      return "---";
    }

    let totalHours = 0;
    let totalMinutes = 0;

    allServices.forEach((service: any) => {
      if (service.duration) {
        totalHours += service.duration.hours || 0;
        totalMinutes += service.duration.minutes || 0;
      }
    });

    // Convert minutes to hours if needed
    totalHours += Math.floor(totalMinutes / 60);
    totalMinutes = totalMinutes % 60;

    if (totalHours > 0 && totalMinutes > 0) {
      return `${totalHours}h ${totalMinutes}m`;
    } else if (totalHours > 0) {
      return `${totalHours}h`;
    } else if (totalMinutes > 0) {
      return `${totalMinutes}m`;
    }
    return "---";
  };

  const formatPrice = (price: number | string | null): string => {
    if (price === null || price === undefined) {
      return "---";
    }
    const numPrice = typeof price === "string" ? parseFloat(price) : price;
    if (isNaN(numPrice)) {
      return "---";
    }
    return `$${numPrice.toFixed(2)} USD`;
  };

  const getPrice = (apiData: ApiBookingResponse): number | string | null => {
    if (apiData.appointmentType === "subscription") {
      return apiData.paidAmount;
    }
    const totalPrice = apiData?.totalPrice;
    // Check if totalPrice is an empty object or invalid
    if (
      totalPrice === null ||
      totalPrice === undefined ||
      (typeof totalPrice === "object" &&
        Object.keys(totalPrice).length === 0) ||
      (typeof totalPrice !== "number" && typeof totalPrice !== "string")
    ) {
      return null;
    }
    return totalPrice;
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
      const dateObj = new Date(year, month - 1, day, hours, minutes);

      // Format as "Day, Mon DD at H:MM AM/PM"
      return t("apptDetDateAtTime", {
        date: dayjs(dateObj).format("ddd, MMM D"),
        time: dayjs(dateObj).format("h:mm A"),
      });
    } catch (error) {
      return t("apptDetDateAtTime", { date, time });
    }
  };

  const mapApiResponseToBookingItem = (
    apiData: ApiBookingResponse,
  ): BookingItem => {
    const services = Array.isArray(apiData.services) ? apiData.services : [];
    const subscriptionServices = Array.isArray(apiData.subscriptionServices)
      ? apiData.subscriptionServices
      : [];

    const allServices =
      apiData.appointmentType === "subscription"
        ? subscriptionServices
        : services;

    const serviceName =
      allServices.length > 0
        ? allServices.map((s: any) => s.name).join(" + ")
        : "---";

    const service_ids = allServices.map((s: any) => s.id);

    const serviceDescription =
      allServices.find((s: any) => s?.description)?.description ??
      apiData.subscriptionPlanDescription ??
      null;

    const serviceLabels = allServices
      .map((s: any) => (typeof s?.label === "string" ? s.label.trim() : ""))
      .filter(Boolean);

    const firstServiceImage =
      allServices
        .map((s: any) => s?.image_url || s?.image || null)
        .find((uri: string | null) => !!uri) ?? null;

    const duration = formatDuration(services, apiData.subscriptionServices);

    const dateTime = formatAppointmentDateTime(
      apiData.appointmentDate,
      apiData.appointmentTime,
    );

    const price = getPrice(apiData);
    const planName =
      typeof apiData.subscription === "string"
        ? apiData.subscription
        : apiData.subscription?.name ||
          apiData.subscription?.title ||
          "---";

    const businessLogo = apiData.businessLogoUrl
      ? apiData.businessLogoUrl.startsWith("http://") ||
        apiData.businessLogoUrl.startsWith("https://")
        ? apiData.businessLogoUrl
        : process.env.EXPO_PUBLIC_API_BASE_URL + apiData.businessLogoUrl
      : (getDefaultBusinessLogo());

    const resolvedServiceImage = firstServiceImage
      ? firstServiceImage.startsWith("http://") ||
        firstServiceImage.startsWith("https://")
        ? firstServiceImage
        : process.env.EXPO_PUBLIC_API_BASE_URL + firstServiceImage
      : businessLogo;

    return {
      id: apiData.id.toString(),
      serviceName: serviceName || "---",
      serviceDescription,
      serviceLabels,
      serviceImageUrl: resolvedServiceImage,
      membershipType: apiData.subscriptionPlanType || "---",
      staffName: apiData.staffName || "Anyone",
      location: apiData.businessAddress || t("mcLocationBusiness"),
      dateTime: dateTime,
      duration: duration,
      user: apiData.user ?? t("apptDetUser"),
      price: formatPrice(price),
      serviceTotal:
        typeof price === "number"
          ? price
          : typeof price === "string"
            ? Number.parseFloat(price)
            : null,
      status: mapApiStatusToBookingStatus(apiData.status),
      businessId: apiData.businessId,
      businessName: apiData.businessTitle || "---",
      businessAddress: apiData.businessAddress || t("mcLocationBusiness"),
      businessLatitude: apiData.businessLatitude || undefined,
      businessLongitude: apiData.businessLongitude || undefined,
      businessTimezone: apiData.businessTimezone ?? null,
      businessLogoUrl: businessLogo,
      businessAverageRating: apiData.businessAverageRating || 0,
      workingWithBusiness:
        apiData.business?.working_with_business ?? null,
      paymentMethod: apiData.paymentMethod,
      paidAmount: apiData.paidAmount,
      rewardAmount: Number(apiData.rewardAmount) || 0,
      owesPayment:
        apiData.owesPayment ??
        // Older responses have no owesPayment; settling a pay-later
        // appointment rewrites the method to pay_now, so this matches.
        !(apiData.paymentMethod === "pay_now" && apiData.paidAmount != null),
      paymentDueNow: apiData.paymentDueNow ?? false,
      paidAt: apiData.paidAt ?? null,
      subscriptionVisits: apiData.subscriptionVisits || null,
      planName,
      planDescription: apiData.subscriptionPlanDescription ?? null,
      type: apiData.appointmentType,
      owner: apiData.owner,
      notes: apiData.notes ?? null,
      inspiration: apiData.inspiration ?? null,
      appointmentDate: apiData.appointmentDate,
      appointmentTime: apiData.appointmentTime,
      createdAt: apiData.createdAt ?? null,
      userId: apiData.userId ?? null,
      userProfilePic: apiData.userProfilePic ?? null,
      staffId: apiData.staffId ?? null,
      staffIsOwner: apiData.staffIsOwner === true,
      businessIsDeleted: apiData.businessIsDeleted === true,
      staffIsDeleted: apiData.staffIsDeleted === true,
      staffImage: apiData.staffImage ?? null,
      subscription_id: apiData.subscriptionId,
      service_ids: service_ids,
      tipRecipientType: apiData.tipRecipientType,
      tipRecipientName: apiData.tipRecipientName,
      canTip: apiData.canTip ?? false,
      businessPaymentsEnabled: isPaymentsEnabled(
        apiData.businessPaymentsEnabled,
      ),
      tipDeclined: apiData.tipDeclined ?? false,
      tip: apiData.tip ?? null,
      pendingTip: apiData.pendingTip ?? null,
      cancellationPolicy: apiData.cancellationPolicy ?? null,
      membershipPolicy: apiData.membershipPolicy ?? null,
      visitStatus: apiData.visitStatus ?? null,
      visitRestoreReason: apiData.visitRestoreReason ?? null,
      hasSavedCard: apiData.hasSavedCard ?? false,
      cardLastFour: normalizeCardLastFour(
        apiData.cardLastFour ?? apiData.card_last_four,
      ),
      outcomeMarkedAt: apiData.outcomeMarkedAt ?? null,
      outcomeMarkedById: apiData.outcomeMarkedById ?? null,
      canMarkOutcome: apiData.canMarkOutcome ?? false,
      canCorrectOutcome: apiData.canCorrectOutcome ?? false,
      canRestoreVisit: apiData.canRestoreVisit ?? false,
      canCheckIn: apiData.canCheckIn,
      checkedInAt: apiData.checkedInAt ?? null,
      takenAt: apiData.takenAt ?? null,
      completedAt: apiData.completedAt ?? null,
      leftAt: apiData.leftAt ?? null,
      isWalkIn: apiData.isWalkIn === true,
      canMarkNoShow: apiData.canMarkNoShow,
      outcomeSummary: apiData.outcomeSummary ?? null,
      inPersonPayment: apiData.inPersonPayment ?? null,
      receipt: apiData.receipt ?? null,
      canConfirmInPersonPayment: apiData.canConfirmInPersonPayment ?? false,
      canRejectInPersonPayment: apiData.canRejectInPersonPayment ?? false,
      review: apiData.review ?? null,
      promotion: readPromotionAmounts(
        apiData.promotion,
        apiData.inPersonPayment as any,
      ),
      promotionServices: promotionServiceLines(services),
      customerHasAppAccount: apiData.customerHasAppAccount ?? null,
      userEmail: apiData.userEmail ?? null,
      images:
        Array.isArray(apiData.images) && apiData.images.length > 0
          ? apiData.images.map((img: any) => ({
              id: img.id,
              name: img.name ?? "",
              url: img.url ?? "",
              mime_type: img.mime_type ?? null,
              size: img.size ?? null,
            }))
          : undefined,
    };
  };

  const fetchBookingDetails = async () => {
    if (!bookingId) {
      setError(t("bookingIdRequired"));
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: ApiBookingResponse;
      }>(appointmentsEndpoints.getById(bookingId));

      if (response.success && response.data) {
        const mappedBooking = mapApiResponseToBookingItem(response.data);
        setBooking(mappedBooking);
      } else {
        setError(response.message || t("apptDetFetchFailed"));
      }
    } catch (err: any) {
      setError(err?.message || t("apptDetFetchFailed"));
    } finally {
      setLoading(false);
    }
  };

  // Refetch without touching the loading state, so background refreshes don't
  // replace the screen with a spinner.
  const refreshBookingSilently = async (): Promise<BookingItem | null> => {
    if (!bookingId) return null;

    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: ApiBookingResponse;
      }>(appointmentsEndpoints.getById(bookingId));

      if (response.success && response.data) {
        const mappedBooking = mapApiResponseToBookingItem(response.data);
        setBooking(mappedBooking);
        return mappedBooking;
      }
    } catch {
      // Leave the current booking on screen; the next focus refetch corrects it.
    }

    return null;
  };

  const refreshUntilTipAvailable = async () => {
    for (const delayMs of TIP_AVAILABILITY_POLL_DELAYS_MS) {
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      const updated = await refreshBookingSilently();
      // Tip settled: can tip, already tipped, or chose No Tip on pay-and-tip.
      if (
        updated?.canTip ||
        updated?.tip ||
        (updated?.tipDeclined ?? false)
      ) {
        return;
      }
    }
  };

  useFocusEffect(
    useCallback(() => {
      // Held reward may have changed on View & Pay for this appointment.
      const held = getRewardHold(
        bookingId,
        store.getState().user.id ?? null,
      );
      heldRewardCentsRef.current = held;
      setHeldRewardCentsState(held);
      fetchBookingDetails();
    }, []),
  );

  const getStatusBadgeStyle = (status: BookingStatus) => {
    switch (status) {
      case "ongoing":
        return styles.statusOngoing;
      case "active":
        return styles.statusActive;
      case "complete":
      case "checked_in":
      case "in_service":
        return styles.statusComplete;
      case "awaiting_outcome":
      case "waiting":
        return styles.statusAwaitingOutcome;
      case "cancelled":
      case "expired":
      case "no_show":
      case "customer_left":
        return styles.statusCancelled;
      default:
        return styles.statusActive;
    }
  };

  const getStatusTextStyle = (status: BookingStatus) => {
    switch (status) {
      case "ongoing":
        return styles.statusTextOngoing;
      case "active":
        return styles.statusTextActive;
      case "complete":
      case "checked_in":
      case "in_service":
        return styles.statusTextComplete;
      case "awaiting_outcome":
      case "waiting":
        return styles.statusTextAwaitingOutcome;
      case "cancelled":
      case "expired":
      case "no_show":
      case "customer_left":
        return styles.statusTextCancelled;
      default:
        return styles.statusTextActive;
    }
  };

  const getStatusLabel = (status: BookingStatus, customerName?: string) => {
    switch (status) {
      case "ongoing":
        return t("upcomingApt");
      case "active":
        return t("active");
      case "complete":
        return t("apptDetStatusComplete");
      case "awaiting_outcome":
        return t("statusAwaitingOutcome");
      case "no_show":
        return t("statusNoShow");
      case "checked_in":
        return t("ciCheckedIn");
      case "in_service":
        return t("ciInService");
      case "waiting":
        return t("ciWaiting");
      case "customer_left":
        return t("ciCustomerLeftStatus");
      case "cancelled":
        if (userRole === "staff" || userRole === "business") {
          return t("apptDetNameCanceled", { name: customerName || t("customer") });
        }
        return t("apptDetYouCanceled");
      case "expired":
        return t("expired");
      default:
        return t("active");
    }
  };

  const isCancelled =
    booking?.status === "cancelled" ||
    booking?.status === "expired" ||
    booking?.status === "no_show" ||
    booking?.status === "customer_left";
  const isComplete = booking?.status === "complete";
  const isAwaitingOutcome = booking?.status === "awaiting_outcome";
  // Completed visits: payment, tip and review all live in View & Pay.
  const canShowViewAndPay = userRole === "customer" && isComplete;

  const openViewAndPay = (step?: "review") => {
    if (!bookingId) return;
    router.push({
      pathname: "/(main)/viewAndPay" as any,
      params: {
        appointmentId: bookingId,
        fromDetails: "1",
        ...(step ? { step } : {}),
      },
    });
  };

  // Customer can't message a business that closed its account
  const showChatAction = !(
    userRole === "customer" && booking?.businessIsDeleted === true
  );

  // Book Again shows only when the server says this visit can be rebooked.
  const [canBookAgain, setCanBookAgain] = useState(false);
  useEffect(() => {
    const isPast =
      booking?.status === "complete" ||
      booking?.status === "cancelled" ||
      booking?.status === "expired" ||
      booking?.status === "no_show";
    // Closed business: nothing to rebook. A departed pro still allows it —
    // Book Again offers another professional (backend 12-08).
    const businessGone = booking?.businessIsDeleted === true;
    if (!booking?.id || userRole !== "customer" || !isPast || businessGone) {
      setCanBookAgain(false);
      return;
    }
    let cancelled = false;
    fetchBookAgain(booking.id)
      .then((data) => {
        if (!cancelled) setCanBookAgain(!!data.canBookAgain);
      })
      .catch(() => {
        if (!cancelled) setCanBookAgain(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    booking?.id,
    booking?.status,
    booking?.businessIsDeleted,
    userRole,
  ]);

  const paidTipBreakdown = useMemo(() => {
    if (!booking?.tip) return null;

    const tipAmount = booking.tip.amount;
    const serviceAmount = Number.isFinite(booking.serviceTotal)
      ? (booking.serviceTotal as number)
      : Number.parseFloat(String(booking.price)) || 0;
    const paidRaw = Number.parseFloat(String(booking.paidAmount ?? ""));
    const combined = serviceAmount + tipAmount;
    // Prefer backend paidAmount only when it already covers service + tip.
    // Otherwise paidAmount can be service-only or tip-only after a separate tip charge.
    const totalPaid =
      Number.isFinite(paidRaw) && paidRaw >= combined - 0.02
        ? paidRaw
        : combined;

    return {
      serviceAmount,
      tipAmount,
      totalPaid,
      recipientName: formatTipRecipientName(booking.tip.recipientName),
      currency: booking.tip.currency || "usd",
    };
  }, [booking]);

  const tipReceiptImageUri = useMemo(
    () => resolveApiImageUrl(booking?.staffImage),
    [booking?.staffImage],
  );

  // Show review modal only when: status complete, customer, and no review exists yet (reviews API returns empty data)
  useEffect(() => {
    if (
      !loading &&
      booking &&
      isComplete &&
      userRole === "customer" &&
      !hasShownReviewPromptForVisit.current &&
      // A payment notification must land in the payment sheet, not behind a
      // review modal. Once the payment is settled the prompt can show again.
      !(shouldOpenPay && booking.owesPayment) &&
      booking.businessId != null &&
      user?.id != null
    ) {
      checkAndShowReviewPrompt();
    }
  }, [loading, booking, isComplete, userRole, user?.id]);

  // One review per visit: View & Pay says whether this visit can still be reviewed.
  const checkAndShowReviewPrompt = async () => {
    if (!bookingId) return;
    try {
      const visit = await fetchViewAndPay(bookingId);
      hasShownReviewPromptForVisit.current = true;
      if (visit.review.canReview && !visit.review.review) {
        setShowReviewModal(true);
      }
    } catch {
      hasShownReviewPromptForVisit.current = true;
    }
  };

  const formatAppointmentParts = () => {
    if (!booking?.appointmentDate || !booking?.appointmentTime) {
      return { dateLabel: booking?.dateTime ?? "---", timeLabel: "" };
    }
    try {
      const [month, day, year] = booking.appointmentDate.split("/").map(Number);
      const [hours, minutes] = booking.appointmentTime.split(":").map(Number);
      const dateObj = new Date(year, month - 1, day, hours, minutes);

      const start = dayjs(dateObj);
      const dateLabel = start.format("MMMM D, YYYY");

      let durationMinutes = 0;
      if (booking.duration) {
        const hMatch = booking.duration.match(/(\d+)h/);
        const mMatch = booking.duration.match(/(\d+)m/);
        if (hMatch) durationMinutes += parseInt(hMatch[1]) * 60;
        if (mMatch) durationMinutes += parseInt(mMatch[1]);
      }

      let timeLabel = start.format("h:mm A");
      if (durationMinutes > 0) {
        const end = start.add(durationMinutes, "minute");
        if (start.format("A") === end.format("A")) {
          timeLabel = `${start.format("h:mm")} – ${end.format("h:mm A")}`;
        } else {
          timeLabel = `${start.format("h:mm A")} – ${end.format("h:mm A")}`;
        }
      }

      return { dateLabel, timeLabel };
    } catch {
      return { dateLabel: booking.dateTime ?? "---", timeLabel: "" };
    }
  };

  const { dateLabel, timeLabel } = formatAppointmentParts();

  const formatBookedOn = (createdAt?: string | null) => {
    if (!createdAt) return null;
    try {
      let d = new Date(createdAt);
      if (Number.isNaN(d.getTime()) && createdAt.includes("/")) {
        const [month, day, year] = createdAt.split("/").map(Number);
        d = new Date(year, month - 1, day);
      }
      if (Number.isNaN(d.getTime())) return null;
      return t("apptDetBookedOn", {
        date: dayjs(d).format("MMM D, YYYY"),
      });
    } catch {
      return null;
    }
  };

  const bookedOnLabel = formatBookedOn(booking?.createdAt);

  const isSubscription = booking?.type === "subscription";
  const serviceCardTitle = isSubscription
    ? booking?.planName || booking?.serviceName || "---"
    : booking?.serviceName || "---";
  const serviceCardSubtitle = (() => {
    if (isSubscription) {
      const parts: string[] = [];
      if (booking?.membershipType && booking.membershipType !== "---") {
        parts.push(booking.membershipType);
      }
      if (booking?.serviceName && booking.serviceName !== "---") {
        parts.push(booking.serviceName);
      }
      return parts.length ? `(${parts.join(", ")})` : null;
    }
    if (booking?.serviceLabels && booking.serviceLabels.length > 0) {
      return `(${booking.serviceLabels.join(", ")})`;
    }
    return null;
  })();
  const serviceCardDescription =
    (isSubscription
      ? booking?.planDescription
      : booking?.serviceDescription) || null;

  // Checkout receipt: how the business recorded the payment.
  const receipt = booking?.receipt ?? null;
  // Paid at the shop (cash / the shop's card machine): paidAmount stays null.
  const shopMethod =
    receipt?.status === "paid" &&
    (receipt.method === "cash" || receipt.method === "card_terminal")
      ? receipt.method
      : booking?.inPersonPayment?.status === "confirmed"
        ? (booking.inPersonPayment.method ?? "cash")
        : null;
  const isCashPaid = !!booking && !isSubscription && !!shopMethod;

  // Paid online with part of the service from the reward balance (receipt
  // values first): service, reward −R, card = service − R; tip separate.
  const rewardPaidBreakdown = (() => {
    if (!booking || isSubscription || booking.owesPayment) return null;
    const rewardAmount =
      Number(receipt?.rewardAmount ?? booking.rewardAmount) || 0;
    if (rewardAmount <= 0) return null;
    const receiptService = Number(receipt?.serviceAmount);
    const serviceAmount =
      Number.isFinite(receiptService) && receiptService > 0
        ? receiptService
        : Number.isFinite(booking.serviceTotal)
          ? (booking.serviceTotal as number)
          : Number.parseFloat(String(booking.price)) || 0;
    const tipAmount = paidTipBreakdown?.tipAmount ?? 0;
    const round2 = (n: number) => Math.round(n * 100) / 100;
    return {
      serviceAmount,
      rewardAmount,
      cardAmount: Math.max(0, round2(serviceAmount - rewardAmount)),
      totalPaid: round2(serviceAmount + tipAmount),
    };
  })();

  const paymentHeadline = (() => {
    if (!booking) return "";
    if (isSubscription) {
      return booking.planName || t("apptDetPlan");
    }
    if (isCashPaid || (!booking.owesPayment && booking.paidAmount != null)) {
      return userRole === "customer"
        ? t("apptDetYouPaid")
        : t("apptDetNamePaid", { name: staffClientDisplayName });
    }
    return userRole === "customer" ? t("apptDetIWillPay") : t("apptDetCustomerWillPay");
  })();

  const paymentSubline = (() => {
    if (!booking || isSubscription) return null;
    if (isCashPaid) {
      return shopMethod === "card_terminal"
        ? t("apptDetPaidCardAtBusiness")
        : t("apptDetPaidCashAtBusiness");
    }
    if (receipt?.status === "unpaid") {
      return receipt.method === "freshpass"
        ? t("ckAwaitingInApp")
        : t("ckMethodUnpaid");
    }
    if (booking.paymentMethod === "pay_now" && !booking.owesPayment) {
      return t("bkDonePaidOnline");
    }
    return t("apptDetInPersonAtBusiness");
  })();

  // A salon claim is never a payment: it stays "waiting" until the pro confirms.
  const inPersonStatus = booking?.inPersonPayment?.status;
  const isPaidBadge =
    !!booking &&
    (receipt
      ? receipt.status !== "unpaid"
      : !booking.owesPayment &&
        (booking.paidAmount != null || inPersonStatus === "confirmed"));
  const paymentBadgeLabel = isPaidBadge
    ? receipt?.status === "covered"
      ? t("ckBadgeCovered")
      : shopMethod === "card_terminal"
        ? t("avPaidCardTitle")
        : shopMethod === "cash"
          ? t("avPaidCashTitle")
          : t("paidLabel")
    : inPersonStatus === "claimed"
      ? t("avBadgeAwaiting")
      : // Walk-ins have no card on file: "Unpaid" until paid (client rule
        // 12-10); "Pay later" stays for bookings with a saved card.
        (booking?.status === "complete" && booking.owesPayment) ||
          booking?.isWalkIn
        ? t("ckBadgeUnpaid")
        : t("payLaterLabel");

  const savedCardLabel =
    !isSubscription && !isCashPaid && booking?.cardLastFour
      ? t("savedCardLastFour", { lastFour: booking.cardLastFour })
      : null;

  const inspirationReel = booking?.inspiration?.reel ?? null;
  const canOpenInspirationReel = inspirationReel?.id != null;

  const handleOpenInspirationReel = useCallback(() => {
    if (!inspirationReel?.id) return;
    router.push({
      pathname: "/(main)/reelsFeed",
      params: { first_reel_id: String(inspirationReel.id) },
    });
  }, [inspirationReel?.id, router]);

  const openReschedulePicker = (lateFeeAccepted: boolean) => {
    if (!booking) return;
    const baseParams: Record<string, string> = {
      business_id: booking.businessId?.toString() ?? "",
      is_reschedule: "1",
      booking_id: booking.id ?? "",
      appointment_type:
        booking.type === "subscription" ? "subscription" : "service",
      notes: booking.notes ?? "",
      appointment_date: booking.appointmentDate ?? "",
      appointment_time: booking.appointmentTime ?? "",
      staff_id: booking.staffId != null ? String(booking.staffId) : "anyone",
    };
    if (lateFeeAccepted) {
      baseParams.late_fee_accepted = "1";
    }
    if (booking.type === "service" && booking.service_ids?.length) {
      baseParams.service_ids = JSON.stringify(booking.service_ids);
    }
    if (booking.type === "subscription" && booking.subscription_id != null) {
      baseParams.subscription_id = String(booking.subscription_id);
    }
    router.push({
      pathname: "/(main)/bookingNow",
      params: baseParams,
    });
  };

  // A late reschedule counts as a late cancellation: check the fee first and
  // ask the customer to agree before opening the picker.
  const handleReschedulePress = async () => {
    if (!booking || !bookingId) return;
    // The late fee is the customer's; the salon moving the visit owes nothing.
    if (userRole !== "customer") {
      openReschedulePicker(false);
      return;
    }

    dispatch(setActionLoader(true));
    try {
      const response = await ApiService.get<{
        success: boolean;
        message?: string;
        data?: { chargeAmount?: number; message?: string };
      }>(appointmentsEndpoints.reschedulePreview(bookingId));

      const chargeAmount = Number(response?.data?.chargeAmount ?? 0);
      if (chargeAmount > 0) {
        setRescheduleFeeMessage(response?.data?.message ?? "");
        return;
      }
      openReschedulePicker(false);
    } catch (error: any) {
      Logger.error("Reschedule preview error:", error);
      // The reschedule PUT still refuses an unconfirmed late fee (422), and
      // bookingNow asks for confirmation then, so let the customer continue.
      openReschedulePicker(false);
    } finally {
      dispatch(setActionLoader(false));
    }
  };

  const handleConfirmRescheduleFee = () => {
    setRescheduleFeeMessage(null);
    openReschedulePicker(true);
  };

  const getAppointmentStartMinutes = (): {
    day: string;
    minutes: number;
  } | null => {
    if (!booking?.appointmentDate || !booking?.appointmentTime) return null;
    try {
      const [month, day, year] = booking.appointmentDate.split("/").map(Number);
      const [hours, minutes] = booking.appointmentTime.split(":").map(Number);
      if (
        !month ||
        !day ||
        !year ||
        Number.isNaN(hours) ||
        Number.isNaN(minutes)
      ) {
        return null;
      }
      const dayStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      return { day: dayStr, minutes: hours * 60 + minutes };
    } catch {
      return null;
    }
  };

  const apptSlot = getAppointmentStartMinutes();
  const salonWall = salonNow(null, booking?.businessTimezone);

  const isBeforeAppointmentStart = (() => {
    if (!apptSlot) return true;
    if (salonWall.day < apptSlot.day) return true;
    if (salonWall.day > apptSlot.day) return false;
    return salonWall.minutes < apptSlot.minutes;
  })();

  const RESCHEDULE_CUTOFF_MINUTES = 30;
  const isBeforeRescheduleCutoff = (() => {
    if (!apptSlot) return true;
    if (salonWall.day < apptSlot.day) return true;
    if (salonWall.day > apptSlot.day) return false;
    return salonWall.minutes < apptSlot.minutes - RESCHEDULE_CUTOFF_MINUTES;
  })();

  // Cancel: customer, owner, and assigned staff (MD §6.3). Hidden after
  // appointment start, and after outcome / cancel / complete.
  // Server cancels only scheduled / pending: never checked in, in service,
  // waiting or left (check-in guide §12).
  const canShowBottomCancel =
    (booking?.status === "ongoing" || booking?.status === "active") &&
    isBeforeAppointmentStart;
  // Reschedule: customer (hidden within 30 minutes of start) and business
  // owner (until start). Staff still cancel + rebook.
  const canShowBottomReschedule =
    (userRole === "customer"
      ? isBeforeRescheduleCutoff
      : userRole === "business" && isBeforeAppointmentStart) &&
    !isCancelled &&
    !isComplete &&
    !isAwaitingOutcome &&
    booking?.status === "ongoing";
  // Check In Client (client 12-10): today's booking that hasn't started its
  // visit yet. The server's canCheckIn decides once it sends it.
  const isTodayBooking = !!apptSlot && apptSlot.day === salonWall.day;
  const canShowCheckIn =
    booking?.canCheckIn ??
    ((userRole === "business" || userRole === "staff") &&
      booking?.status === "ongoing" &&
      isTodayBooking);
  // Checked in / in service: the client is here, never a no-show.
  const isCheckedIn =
    booking?.status === "checked_in" || booking?.status === "in_service";
  // Mark Completed / Mark No-Show only when backend allows (canMarkOutcome).
  const canShowOutcomeActions = !!booking?.canMarkOutcome;
  const canShowCorrectOutcome = !!booking?.canCorrectOutcome;
  const canShowRestoreVisit = !!booking?.canRestoreVisit;
  const canShowBottomButtonRow =
    canShowBottomReschedule || canShowBottomCancel;
  const canShowBottomBar =
    canShowCheckIn ||
    canShowOutcomeActions ||
    canShowCorrectOutcome ||
    canShowRestoreVisit;

  // No Stripe Connect yet: the salon takes payment and tips in person
  const canPayInApp = booking?.businessPaymentsEnabled !== false;
  // Pay Now sits beside chat at the top while the customer still owes.
  const canShowPayNow =
    !isCancelled &&
    !canShowViewAndPay &&
    canPayInApp &&
    userRole === "customer" &&
    booking?.type === "service" &&
    !!booking?.owesPayment;

  const isCustomerView = userRole === "customer";
  const statusSubtitle = (() => {
    switch (booking?.status) {
      case "ongoing":
      case "active":
        return isCustomerView
          ? t("bookingStatusSubScheduledCustomer")
          : t("bookingStatusSubScheduled");
      case "awaiting_outcome":
        return isCustomerView
          ? t("bookingStatusSubAwaitingCustomer")
          : t("bookingStatusSubAwaitingBusiness");
      case "checked_in": {
        const at = formatClock(booking?.checkedInAt, booking?.businessTimezone);
        return at ? t("ciCheckedInAt", { time: at }) : null;
      }
      case "waiting": {
        const at = formatClock(booking?.checkedInAt, booking?.businessTimezone);
        return at ? t("ciCheckedInAt", { time: at }) : null;
      }
      case "customer_left": {
        const at = formatClock(booking?.leftAt, booking?.businessTimezone);
        return at ? t("ciLeftAt", { time: at }) : null;
      }
      case "in_service": {
        const at = formatClock(booking?.takenAt, booking?.businessTimezone);
        if (booking?.isWalkIn) {
          return at ? t("ciWalkInTakenAt", { time: at }) : t("ciWalkIn");
        }
        return at ? t("ciTakenAt", { time: at }) : null;
      }
      case "complete":
        if (booking?.isWalkIn) {
          const at = formatClock(booking?.completedAt, booking?.businessTimezone);
          return at
            ? t("ciWalkInCompletedAt", { time: at })
            : t("bookingStatusSubComplete");
        }
        return t("bookingStatusSubComplete");
      case "no_show":
        return t("bookingStatusSubNoShow");
      case "cancelled":
        return t("bookingStatusSubCancelled");
      case "expired":
        return t("bookingStatusSubExpired");
      default:
        return null;
    }
  })();
  const statusIconName = isComplete
    ? "checkmark-circle-outline"
    : isCancelled
      ? "close-circle-outline"
      : "time-outline";

  const canOpenPerson = isCustomerView
    ? booking?.staffId != null &&
      staffClientname.toLowerCase() !== "anyone"
    : booking?.userId != null;
  const personAvatarUri = canOpenPerson && isCustomerView
    ? resolveApiImageUrl(booking?.staffImage)
    : null;

  // Four equal tiles across the images card, sized from the live width.
  const MAX_VISIBLE_IMAGES = 4;
  const imageTileSize = Math.floor(
    (windowWidth -
      moderateWidthScale(15) * 2 -
      moderateWidthScale(14) * 2 -
      2 -
      moderateWidthScale(8) * (MAX_VISIBLE_IMAGES - 1)) /
      MAX_VISIBLE_IMAGES,
  );
  const imageActionSize = Math.min(
    moderateWidthScale(30),
    Math.round(imageTileSize * 0.4),
  );

  const cancellationPolicySummary = (() => {
    const policy = booking?.cancellationPolicy;
    if (!policy) return null;
    const until = formatPolicyDateTime(policy.freeCancellationUntil);
    const freePart =
      policy.cancellationFeePercent === 0
        ? t("policySummaryFreeAnyTime")
        : until
          ? t("policySummaryFreeUntil", { date: until })
          : t("policySummaryNoFree");
    const feeParts: string[] = [];
    if (policy.cancellationFeePercent > 0) {
      feeParts.push(
        t("policySummaryLateFee", {
          percent: String(policy.cancellationFeePercent),
        }),
      );
    }
    if (policy.noShowFeePercent > 0) {
      feeParts.push(
        t("policySummaryNoShow", { percent: String(policy.noShowFeePercent) }),
      );
    }
    return [freePart, feeParts.join(" ")].filter(Boolean).join("\n");
  })();

  const visitStatusLabel = getVisitStatusLabel(booking?.visitStatus, t);

  const businessName = booking?.businessName || booking?.location || "---";
  const businessLatitude = booking?.businessLatitude
    ? parseFloat(booking.businessLatitude)
    : undefined;
  const businessLongitude = booking?.businessLongitude
    ? parseFloat(booking.businessLongitude)
    : undefined;

  const handleContactPress = () => {
    Logger.log("booking", booking);
    const ownerId =
      userRole === "customer" ? booking?.owner?.id : (booking?.userId ?? null);

    const ownerName =
      userRole === "customer" ? booking?.owner?.name : (booking?.user ?? "");

    const pic =
      userRole === "customer"
        ? booking?.owner?.profile_pic
        : (booking?.userProfilePic ?? "");

    router.push({
      pathname: "/(main)/chatBox",
      params: {
        id: String(ownerId),
        chatItem: JSON.stringify({
          id: String(ownerId),
          name: ownerName,
          image: pic,
        }),
      },
    });
  };

  const handleShareImage = useCallback(async (url: string) => {
    setShareImageUrl(url);
    setShareSheetVisible(true);
  }, []);

  const handleNativeShare = useCallback(async () => {
    if (!shareImageUrl) return;
    try {
      await Share.share({
        message: shareImageUrl,
        url: shareImageUrl,
      });
    } catch (_err) {}
    setShareSheetVisible(false);
    setShareImageUrl(null);
  }, [shareImageUrl]);

  const fetchPotentialContacts = useCallback(
    async (pageNum: number, append: boolean) => {
      try {
        setPotentialError(false);
        if (append) setPotentialLoadingMore(true);
        else setPotentialLoading(true);
        const url = chatEndpoints.potentialContacts({
          page: pageNum,
          per_page: 20,
        });
        const res = await ApiService.get<PotentialContactsResponse>(url);
        const list = res.data?.data ?? [];
        const meta = res.data?.meta;
        if (append) {
          setPotentialContacts((prev) => [...prev, ...list]);
        } else {
          setPotentialContacts(list);
        }
        setPotentialPage(meta?.current_page ?? pageNum);
        setPotentialLastPage(meta?.last_page ?? 1);
      } catch {
        if (!append) setPotentialError(true);
      } finally {
        setPotentialLoading(false);
        setPotentialLoadingMore(false);
      }
    },
    [],
  );

  const openShareToUserModal = useCallback(() => {
    setShareSheetVisible(false);
    setShareToUserModalVisible(true);
    setPotentialContacts([]);
    setPotentialPage(1);
    setPotentialLastPage(1);
    setPotentialError(false);
    fetchPotentialContacts(1, false);
  }, [fetchPotentialContacts]);

  const onPotentialContactPress = useCallback(
    async (contact: PotentialContact) => {
      if (!shareImageUrl?.trim()) return;
      setShareSending(true);
      try {
        const formData = new FormData();
        formData.append("receiver_id", String(Number(contact.id)));
        formData.append("message", shareImageUrl);

        const res = await ApiService.post<SendMessageResponse>(
          SEND_MESSAGE_URL,
          formData,
          {
            headers: {
              "Content-Type": false as any,
            },
          },
        );

        if (res?.success) {
          setShareToUserModalVisible(false);
          setShareImageUrl(null);
          showBanner(
            t("success"),
            t("messageSentSuccessfully"),
            "success",
            3000,
          );
        } else {
          showBanner(
            t("error"),
            t("somethingWentWrong") || "Something went wrong.",
            "error",
            3000,
          );
        }
      } catch {
        showBanner(
          t("error"),
          t("somethingWentWrong") || "Something went wrong.",
          "error",
          3000,
        );
      } finally {
        setShareSending(false);
      }
    },
    [shareImageUrl, showBanner, t],
  );

  const onPotentialEndReached = useCallback(() => {
    if (
      potentialLoadingMore ||
      potentialLoading ||
      potentialPage >= potentialLastPage
    )
      return;
    fetchPotentialContacts(potentialPage + 1, true);
  }, [
    potentialLoadingMore,
    potentialLoading,
    potentialPage,
    potentialLastPage,
    fetchPotentialContacts,
  ]);

  const handleOpenFullImage = useCallback(
    (initialIndex: number) => {
      if (!booking?.images?.length) return;
      const urls = booking.images.map((img) => img.url);
      dispatch(openFullImageModal({ images: urls, initialIndex }));
    },
    [booking?.images, dispatch],
  );

  // Handle location navigation to Google Maps
  const handleLocationPress = async () => {
    if (!businessLatitude || !businessLongitude) {
      Alert.alert(t("error"), t("locationCoordinatesNotAvailable"));
      return;
    }

    const encodedName = encodeURIComponent(businessName);
    const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${businessLatitude},${businessLongitude}&query_place_id=${encodedName}`;

    try {
      const canOpen = await Linking.canOpenURL(googleMapsUrl);
      if (canOpen) {
        await Linking.openURL(googleMapsUrl);
      } else {
        // Fallback to Apple Maps on iOS if Google Maps not available
        if (Platform.OS === "ios") {
          const appleMapsUrl = `http://maps.apple.com/?ll=${businessLatitude},${businessLongitude}&q=${encodedName}`;
          await Linking.openURL(appleMapsUrl);
        } else {
          Alert.alert(t("error"), t("unableToOpenMaps"));
        }
      }
    } catch (error) {
      Alert.alert(t("error"), t("unableToOpenMaps"));
    }
  };

  const handleSupportPress = () => {
    router.push({
      pathname: "/(main)/supportRequest",
      params: {
        appointmentId: bookingId ?? "",
        businessName: booking?.businessName ?? "",
        appointmentMeta: [serviceCardTitle, dateLabel, timeLabel]
          .filter((part) => part && part !== "---")
          .join(" · "),
      },
    });
  };

  // Handle cancel booking modal
  const handleOpenCancelModal = async () => {
    if (!bookingId) return;

    dispatch(setActionLoader(true));
    try {
      const response = await ApiService.get<{
        success: boolean;
        message?: string;
        data?: { message?: string };
      }>(appointmentsEndpoints.cancellationPreview(bookingId));

      setCancelFeeNotice(
        response?.data?.message || response?.message || null,
      );
      setCancelModalVisible(true);
    } catch (error: any) {
      Logger.error("Cancellation preview error:", error);
      setCancelFeeNotice(null);
      setCancelModalVisible(true);
      if (error?.message) {
        showBanner(t("error"), error.message, "warning", 2500);
      }
    } finally {
      dispatch(setActionLoader(false));
    }
  };

  const handleCloseCancelModal = () => {
    setCancelModalVisible(false);
    setCancelFeeNotice(null);
  };

  // Booked → Checked In: same appointment, time and pro (client 12-10).
  const checkingInRef = useRef(false);
  const handleCheckIn = async () => {
    if (!bookingId || checkingInRef.current) return;
    checkingInRef.current = true;
    dispatch(setActionLoader(true));
    try {
      await checkInBooking(bookingId);
      showBanner(
        t("ciCheckedIn"),
        t("ciCheckedInDone", { name: booking?.user || t("customer") }),
        "success",
        2500,
      );
      await fetchBookingDetails();
    } catch (error) {
      showBanner(
        t("apiFailed"),
        (error as Error)?.message || t("ciCheckInError"),
        "error",
        3000,
      );
    } finally {
      checkingInRef.current = false;
      dispatch(setActionLoader(false));
    }
  };

  // Update status (Completed / No-show) and the salon payment are step
  // screens of their own (appointmentOutcome).
  const openOutcomeFlow = (outcome: "completed" | "no_show") => {
    if (!bookingId) return;
    router.push({
      pathname: "/(main)/appointmentOutcome" as any,
      params: { bookingId, outcome, from: "details" },
    });
  };

  const openInPersonPaymentFlow = (step: "payment" | "reject") => {
    if (!bookingId) return;
    router.push({
      pathname: "/(main)/appointmentOutcome" as any,
      params: { bookingId, step, from: "details" },
    });
  };

  const openCorrectionPreview = async () => {
    if (!bookingId) return;
    setCorrectionPreview(null);
    setCorrectionError(null);
    dispatch(setActionLoader(true));
    try {
      const response = await ApiService.get<{
        success: boolean;
        message?: string;
        data: OutcomeCorrectionPreview;
      }>(appointmentsEndpoints.correctionPreview(bookingId));
      if (response.success && response.data) {
        setCorrectionPreview(response.data);
        setCorrectionSheetVisible(true);
      } else {
        showBanner(
          t("error"),
          response.message || t("apptDetCorrectionPreviewFailed"),
          "error",
          2500,
        );
      }
    } catch (error: any) {
      Logger.error("Correction preview error:", error);
      showBanner(
        t("error"),
        error?.response?.data?.message ||
          error?.message ||
          t("apptDetCorrectionPreviewFailed"),
        "error",
        2500,
      );
    } finally {
      dispatch(setActionLoader(false));
    }
  };

  const handleConfirmCorrection = async () => {
    if (!bookingId || correctionConfirming) return;
    setCorrectionError(null);
    setCorrectionConfirming(true);
    try {
      const stripeHeaders = await getStripeModeHeaders();
      const response = await ApiService.post<{
        success: boolean;
        message?: string;
      }>(appointmentsEndpoints.correctOutcome(bookingId), {}, {
        headers: stripeHeaders,
      });
      if (response.success) {
        showBanner(
          t("success"),
          response.message || t("apptDetCorrectedToCompleted"),
          "success",
          2500,
        );
        setCorrectionSheetVisible(false);
        setCorrectionPreview(null);
        await fetchBookingDetails();
      } else {
        setCorrectionError(response.message || t("apptDetCorrectOutcomeFailed"));
      }
    } catch (error: any) {
      Logger.error("Correct outcome error:", error);
      setCorrectionError(
        error?.data?.message ||
          error?.response?.data?.message ||
          error?.message ||
          t("apptDetCorrectOutcomeFailed"),
      );
    } finally {
      setCorrectionConfirming(false);
    }
  };

  const handleRestoreVisit = async (reason: string) => {
    if (!bookingId || restoreVisitSubmitting) return;
    setRestoreVisitSubmitting(true);
    try {
      const response = await ApiService.post<{
        success: boolean;
        message?: string;
      }>(appointmentsEndpoints.restoreVisit(bookingId), { reason });
      if (response.success) {
        showBanner(
          t("success"),
          response.message || t("restoreVisitSuccess"),
          "success",
          2500,
        );
        setRestoreVisitSheetVisible(false);
        await fetchBookingDetails();
      } else {
        showBanner(
          t("error"),
          response.message || t("restoreVisitFailed"),
          "error",
          3000,
        );
      }
    } catch (error: any) {
      Logger.error("Restore visit error:", error);
      showBanner(
        t("error"),
        error?.response?.data?.message ||
          error?.message ||
          t("restoreVisitFailed"),
        "error",
        3000,
      );
    } finally {
      setRestoreVisitSubmitting(false);
    }
  };

  const handleCancelBooking = async (reason: string) => {
    if (!bookingId) {
      showBanner(t("error"), t("bookingIdRequired"), "error", 2500);
      return;
    }

    dispatch(setActionLoader(true));

    try {
      const response = await ApiService.patch<{
        success: boolean;
        message: string;
        data?: any;
      }>(appointmentsEndpoints.cancel(bookingId), {
        cancel_reason: reason,
      });

      if (response.success) {
        showBanner(t("success"), t("bookingCancelledSuccess"), "success", 2500);
        // Prefer cancel response (includes outcomeSummary) so the card shows immediately.
        if (response.data) {
          setBooking(mapApiResponseToBookingItem(response.data));
        } else {
          await fetchBookingDetails();
        }
      } else {
        showBanner(
          t("error"),
          response.message || t("failedToCancelBooking"),
          "error",
          2500,
        );
      }
    } catch (error: any) {
      showBanner(
        t("error"),
        error?.message || t("failedToCancelBookingTryAgain"),
        "error",
        2500,
      );
    } finally {
      dispatch(setActionLoader(false));
    }
  };

  const handlePayOnline = async (
    tipAmount?: number | null,
    useRewardBalance = false,
  ) => {
    if (!booking?.id) {
      showBanner(
        t("error"),
        t("apptDetAppointmentIdMissing"),
        "error",
        4000,
      );
      return;
    }

    const appointmentId = Number(booking.id);
    if (Number.isNaN(appointmentId)) {
      showBanner(t("error"), t("apptDetInvalidAppointmentId"), "error", 4000);
      return;
    }

    // Reward held for this sheet (cents); null until the sheet is created.
    let sheetRewardCents: number | null = null;
    let paymentCompleted = false;
    dispatch(setActionLoader(true));
    try {
      const {
        paymentIntent,
        setupIntent,
        customerSessionClientSecret,
        ephemeralKey,
        customer,
        connectedAccountId,
        rewardAmount,
      } = await fetchAppointmentPaymentSheetParams(
        appointmentId,
        tipAmount,
        useRewardBalance ? { useRewardBalance: true } : undefined,
      );
      sheetRewardCents = useRewardBalance
        ? dollarsToCents(rewardAmount ?? 0)
        : 0;
      dispatch(setActionLoader(false));
      await new Promise((resolve) => setTimeout(resolve, 1000));

      try {
        await setStripeAccount(connectedAccountId);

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
          throw new Error(initError.message || t("apptDetPaymentInitFailed"));
        }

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

        paymentCompleted = true;
        showBanner(
          t("success"),
          t("apptDetPaymentSuccessConfirmed"),
          "success",
          3000,
        );
        // Not awaited: the Stripe account must be released straight away, and
        // the tip card can appear once the webhook settles the payment.
        void refreshUntilTipAvailable();
      } finally {
        await setStripeAccount(null);
      }
    } catch (err: any) {
      let errorMessage = t("apptDetPaymentProcessFailed");
      if (err.data?.message) {
        errorMessage = err.data.message;
      } else if (err.data?.error) {
        errorMessage = err.data.error;
      } else if (err.message) {
        errorMessage = err.message;
      }
      showBanner(t("apptDetPaymentFailed"), errorMessage, "error", 4000);
    } finally {
      dispatch(setActionLoader(false));
      // A new sheet gave back the earlier hold first.
      const hadHeld = heldRewardCentsRef.current > 0;
      if (paymentCompleted) setHeldRewardCents(0);
      // Held / spent balance changed: keep the shown balance current.
      if (useRewardBalance || hadHeld) {
        const storeBeforeCents =
          Number(store.getState().user.reward_balance_cents) || 0;
        void refreshOwnInviteRewardDetails().then((details) => {
          if (paymentCompleted || !details) return;
          if (sheetRewardCents != null) {
            // Closed / failed sheet: its hold is out of the refreshed balance
            // but comes back on the next call, so count it for the retry.
            setHeldRewardCents(sheetRewardCents);
          } else if (hadHeld) {
            // No sheet, but the server may still have given the earlier hold
            // back: don't count what is now in the store twice.
            const rose =
              (Number(details.rewardBalanceCents) || 0) - storeBeforeCents;
            if (rose > 0) {
              setHeldRewardCents(
                Math.max(0, heldRewardCentsRef.current - rose),
                false,
              );
            }
          }
        });
      }
    }
  };

  // Store balance + this screen's held reward (see heldRewardCents).
  const rewardBalanceCents =
    (Number(user.reward_balance_cents) || 0) + heldRewardCents;
  // Read at call time (not render time) so a refresh that just finished is
  // used, e.g. the notification auto-pay path.
  const currentRewardBalanceCents = () =>
    (Number(store.getState().user.reward_balance_cents) || 0) +
    heldRewardCentsRef.current;
  const rewardServiceAmount = booking
    ? Number.isFinite(booking.serviceTotal)
      ? (booking.serviceTotal as number)
      : Number.parseFloat(String(booking.price).replace(/[^0-9.]/g, "")) || 0
    : 0;

  /**
   * Pay-later "Pay now": with a reward balance, show the split first
   * (toggle default ON). With no balance the flow stays as before.
   */
  const payOnlineWithRewardCheck = (tipAmount?: number | null) => {
    if (currentRewardBalanceCents() > 0 && userRole === "customer") {
      // A tip committed at booking is already in the amount due.
      const bookingTip =
        booking?.pendingTip?.source === "booking" &&
        booking.pendingTip.amount > 0
          ? booking.pendingTip.amount
          : 0;
      setRewardConfirm({
        tip: tipAmount,
        shownTip:
          tipAmount != null && tipAmount > 0 ? tipAmount : bookingTip,
      });
      return;
    }
    void handlePayOnline(tipAmount);
  };

  const handleRewardConfirm = (useRewardBalance: boolean) => {
    const pending = rewardConfirm;
    if (!pending || rewardPayingRef.current) return;
    rewardPayingRef.current = true;
    setLastUseReward(useRewardBalance);
    setRewardConfirm(null);
    void handlePayOnline(pending.tip, useRewardBalance).finally(() => {
      rewardPayingRef.current = false;
    });
  };

  /**
   * Completed unpaid pay-later: tip chooser then one sheet.
   * Skip chooser when a tip was already committed at booking.
   * All other owesPayment cases keep the existing direct pay sheet.
   */
  const startPayOnlineFlow = () => {
    if (!booking) return;

    if (canShowViewAndPay) {
      openViewAndPay();
      return;
    }

    if (!canPayInApp) return;

    if (booking.paymentDueNow) {
      const hasBookingPendingTip =
        booking.pendingTip?.source === "booking" &&
        booking.pendingTip.amount > 0;

      if (hasBookingPendingTip) {
        payOnlineWithRewardCheck(null);
        return;
      }

      setPayAndTipModalVisible(true);
      return;
    }

    payOnlineWithRewardCheck();
  };

  const handlePayAndTipContinue = (tipAmount: number | null) => {
    setPayAndTipModalVisible(false);
    if (currentRewardBalanceCents() > 0 && userRole === "customer") {
      // Let the tip sheet finish closing before the next sheet opens (iOS).
      setTimeout(() => payOnlineWithRewardCheck(tipAmount), 400);
      return;
    }
    void handlePayOnline(tipAmount);
  };

  // Pay-later customer booking that can be paid now: load the current balance.
  const canPayNowForReward =
    userRole === "customer" &&
    !user.isGuest &&
    !!booking?.owesPayment &&
    booking?.businessPaymentsEnabled !== false;
  useEffect(() => {
    if (!canPayNowForReward) return;
    void refreshOwnInviteRewardDetails();
  }, [canPayNowForReward, booking?.id]);

  // Act on the notification the customer tapped, once the booking has loaded.
  // The ref keeps a re-render from reopening the Stripe sheet.
  useEffect(() => {
    if (!booking || loading || hasHandledNotificationAction.current) return;

    if (shouldOpenPay && booking.owesPayment) {
      hasHandledNotificationAction.current = true;
      if (canPayNowForReward) {
        // Load the latest balance first so the reward confirm sheet shows
        // even when the reward was earned after the last details fetch.
        void refreshOwnInviteRewardDetails().finally(() =>
          startPayOnlineFlow(),
        );
      } else {
        startPayOnlineFlow();
      }
    } else if (shouldOpenReview) {
      hasHandledNotificationAction.current = true;
      void checkAndShowReviewPrompt();
    }
  }, [booking, loading]);

  const renderContent = () => {
    if (loading) {
      return (
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color={theme.darkGreen} />
        </View>
      );
    }
    if (error) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <RetryButton onPress={fetchBookingDetails} loading={loading} />
        </View>
      );
    }
    if (!booking) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{t("noBookingDataFound")}</Text>
        </View>
      );
    }
    return (
      <>
        <KeyboardAwareScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          bottomOffset={moderateHeightScale(32)}
          contentContainerStyle={[
            styles.scrollContent,
            // No bottom bar → keep the last card clear of the home indicator.
            !canShowBottomBar && {
              paddingBottom: insets.bottom + moderateHeightScale(40),
            },
          ]}
        >
          {/* Top actions: Pay Now + Chat (no chat with a closed business) */}
          {canShowViewAndPay || showChatAction ? (
          <View style={styles.topActionsRow}>
            {canShowViewAndPay ? (
              <TouchableOpacity
                style={[styles.topActionCard, styles.topActionPrimary]}
                activeOpacity={0.8}
                onPress={() => openViewAndPay()}
                accessibilityRole="button"
              >
                <Ionicons
                  name="receipt-outline"
                  size={moderateWidthScale(24)}
                  color={theme.white}
                />
                <View style={styles.topActionTextWrap}>
                  <Text
                    style={[styles.topActionTitle, styles.topActionTitlePrimary]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t("viewAndPay")}
                  </Text>
                  <Text
                    style={[
                      styles.topActionSubtitle,
                      styles.topActionSubtitlePrimary,
                    ]}
                    numberOfLines={2}
                  >
                    {booking.inPersonPayment?.status === "claimed"
                      ? t("avCardSubAwaiting")
                      : booking.owesPayment
                        ? t("completeYourPayment")
                        : t("avCardSubDone")}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : canShowPayNow ? (
              <TouchableOpacity
                style={[styles.topActionCard, styles.topActionPrimary]}
                activeOpacity={0.8}
                ph-label="appointment_pay_now"
                onPress={startPayOnlineFlow}
                accessibilityRole="button"
              >
                <Ionicons
                  name="card-outline"
                  size={moderateWidthScale(24)}
                  color={theme.white}
                />
                <View style={styles.topActionTextWrap}>
                  <Text
                    style={[styles.topActionTitle, styles.topActionTitlePrimary]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t("payNow")}
                  </Text>
                  <Text
                    style={[
                      styles.topActionSubtitle,
                      styles.topActionSubtitlePrimary,
                    ]}
                    numberOfLines={2}
                  >
                    {t("completeYourPayment")}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : null}
            {showChatAction ? (
              <TouchableOpacity
                style={[styles.topActionCard, styles.topActionSecondary]}
                activeOpacity={0.7}
                onPress={handleContactPress}
                accessibilityRole="button"
              >
                <ContactIcon
                  width={moderateWidthScale(22)}
                  height={moderateWidthScale(22)}
                  color={theme.darkGreen}
                />
                <View style={styles.topActionTextWrap}>
                  <Text
                    style={[styles.topActionTitle, styles.topActionTitleSecondary]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {isCustomerView
                      ? t("chatWithBusiness")
                      : t("chatWithCustomer")}
                  </Text>
                  <Text
                    style={[
                      styles.topActionSubtitle,
                      styles.topActionSubtitleSecondary,
                    ]}
                    numberOfLines={1}
                  >
                    {t("messageName", {
                      name: isCustomerView ? businessName : staffClientDisplayName,
                    })}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={moderateWidthScale(16)}
                  color={theme.darkGreen}
                />
              </TouchableOpacity>
            ) : null}
          </View>
          ) : null}

          {/* Status + Booking ID */}
          <View
            style={[styles.statusBanner, getStatusBadgeStyle(booking.status)]}
          >
            <View style={styles.statusBannerMain}>
              <View style={styles.statusBannerIcon}>
                <Ionicons
                  name={statusIconName}
                  size={moderateWidthScale(22)}
                  color={getStatusTextStyle(booking.status).color}
                />
              </View>
              <View style={styles.statusBannerTextCol}>
                <Text
                  style={[
                    styles.statusBannerTitle,
                    getStatusTextStyle(booking.status),
                  ]}
                  numberOfLines={2}
                >
                  {getStatusLabel(booking.status, booking.user)}
                </Text>
                {statusSubtitle ? (
                  <Text style={styles.statusBannerSubtitle} numberOfLines={2}>
                    {statusSubtitle}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={styles.statusBannerDivider} />
            <View style={styles.bookingIdBlock}>
              <Text style={styles.bookingIdText}>{`#FP${booking.id}`}</Text>
              {bookedOnLabel ? (
                <Text style={styles.bookedOnText}>{bookedOnLabel}</Text>
              ) : null}
            </View>
          </View>

          {booking.outcomeSummary ? (
            <OutcomeSummaryCard
              summary={booking.outcomeSummary}
              inPersonPayment={booking.inPersonPayment}
              isBusinessView={
                userRole === "business" || userRole === "staff"
              }
            />
          ) : null}

          {!isCustomerView &&
          (booking.inPersonPayment || booking.canConfirmInPersonPayment) ? (
            <InPersonPaymentCard
              payment={booking.inPersonPayment}
              customerName={booking.user}
              amount={
                Number.isFinite(booking.serviceTotal)
                  ? (booking.serviceTotal as number)
                  : null
              }
              canConfirm={!!booking.canConfirmInPersonPayment}
              canReject={!!booking.canRejectInPersonPayment}
              onConfirm={() => openInPersonPaymentFlow("payment")}
              onReject={() => openInPersonPaymentFlow("reject")}
            />
          ) : null}

          {/* Service / Plan card — price has its own column so it never overflows */}
          <View style={[styles.serviceCard, styles.cardShadow]}>
            <View style={styles.serviceCardRow}>
              <View style={styles.serviceIconWrap}>
                <Ionicons
                  name="cut-outline"
                  size={moderateWidthScale(28)}
                  color={theme.darkGreen}
                />
              </View>
              <View style={styles.serviceInfo}>
                <Text style={styles.serviceTitle} numberOfLines={3}>
                  {serviceCardTitle}
                </Text>
                <View style={styles.tagsRow}>
                  <View style={styles.tagPill}>
                    <Ionicons
                      name="time-outline"
                      size={moderateWidthScale(12)}
                      color={theme.darkGreen}
                    />
                    <Text style={styles.tagText}>{booking.duration}</Text>
                  </View>
                  {isSubscription ? (
                    <View style={styles.tagPill}>
                      <Ionicons
                        name="pricetag-outline"
                        size={moderateWidthScale(12)}
                        color={theme.darkGreen}
                      />
                      <Text style={styles.tagText}>{t("apptDetPlan")}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={styles.servicePriceCol}>
                <Text
                  style={styles.servicePriceText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {booking.price}
                </Text>
                {!isSubscription &&
                booking.promotion &&
                booking.promotion.discount > 0 ? (
                  <Text style={styles.serviceOriginalPriceText} numberOfLines={1}>
                    {formatPrice(booking.promotion.originalPrice)}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>

          {/* Profile Promotion as booked (never changes with the offer) */}
          {!isSubscription && booking.promotion ? (
            <PromotionBreakdownCard
              amounts={booking.promotion}
              services={booking.promotionServices ?? []}
              format={(n) => formatPrice(n)}
              showConflict={!isCustomerView}
            />
          ) : null}

          {/* Info rows list */}
          <View style={[styles.infoListCard, styles.cardShadow]}>
            <InfoRow
              icon={
                <PersonIcon
                  width={moderateWidthScale(18)}
                  height={moderateWidthScale(18)}
                  color={theme.darkGreen}
                />
              }
              label={isCustomerView ? t("myBarber") : t("myCustomer")}
              onPress={canOpenPerson ? handlePersonPress : undefined}
              styles={styles}
              theme={theme}
            >
              {personAvatarUri ? (
                <AppImage
                  uri={personAvatarUri}
                  style={styles.infoListAvatar}
                  resizeMode="cover"
                  fallback={
                    <View
                      style={[styles.infoListAvatar, styles.infoListAvatarEmpty]}
                    >
                      <Ionicons
                        name="person"
                        size={moderateWidthScale(16)}
                        color={theme.lightGreen5}
                      />
                    </View>
                  }
                />
              ) : null}
              <View style={{ flexShrink: 1 }}>
                <Text
                  style={[styles.infoListValue, styles.infoListValueName]}
                  numberOfLines={2}
                >
                  {staffClientDisplayName}
                </Text>
                {/* Guest booked by the owner: no app, confirmations by email (if any) */}
                {!isCustomerView && booking.customerHasAppAccount === false ? (
                  <Text style={styles.infoListGuestTag} numberOfLines={1}>
                    {booking.userEmail?.trim()
                      ? t("oaNoAppEmailOnly")
                      : t("oaNoApp")}
                  </Text>
                ) : null}
              </View>
            </InfoRow>

            {hasAssignedStaff ? (
              <InfoRow
                icon={
                  <Ionicons
                    name="person-circle-outline"
                    size={moderateWidthScale(18)}
                    color={theme.darkGreen}
                  />
                }
                label={t("assignedStaff")}
                onPress={
                  canOpenAssignedStaff ? handleAssignedStaffPress : undefined
                }
                styles={styles}
                theme={theme}
              >
                <Text
                  style={[styles.infoListValue, styles.infoListValueName]}
                  numberOfLines={2}
                >
                  {assignedStaffDisplayName || "---"}
                </Text>
              </InfoRow>
            ) : null}

            <InfoRow
              icon={
                <CalendarIcon
                  width={moderateWidthScale(18)}
                  height={moderateWidthScale(18)}
                  color={theme.darkGreen}
                />
              }
              label={t("date")}
              styles={styles}
              theme={theme}
            >
              <Text style={styles.infoListValue}>{dateLabel}</Text>
            </InfoRow>

            <InfoRow
              icon={
                <Ionicons
                  name="time-outline"
                  size={moderateWidthScale(18)}
                  color={theme.darkGreen}
                />
              }
              label={t("time")}
              styles={styles}
              theme={theme}
            >
              <Text style={styles.infoListValue}>
                {timeLabel || booking.duration}
              </Text>
            </InfoRow>

            <InfoRow
              icon={
                <Ionicons
                  name="document-text-outline"
                  size={moderateWidthScale(18)}
                  color={theme.darkGreen}
                />
              }
              label={t("appointmentStatus")}
              styles={styles}
              theme={theme}
            >
              <View
                style={[
                  styles.infoListBadge,
                  {
                    backgroundColor: getStatusBadgeStyle(booking.status)
                      .backgroundColor,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.infoListBadgeText,
                    { color: getStatusTextStyle(booking.status).color },
                  ]}
                  numberOfLines={1}
                >
                  {getStatusLabel(booking.status, booking.user)}
                </Text>
              </View>
            </InfoRow>

            <InfoRow
              icon={
                <WalletIcon
                  width={moderateWidthScale(18)}
                  height={moderateWidthScale(18)}
                  color={theme.darkGreen}
                />
              }
              label={t("paymentStatus")}
              onPress={
                canShowViewAndPay
                  ? () => openViewAndPay()
                  : canShowPayNow
                    ? startPayOnlineFlow
                    : undefined
              }
              isLast
              styles={styles}
              theme={theme}
            >
              <View
                style={[
                  styles.infoListBadge,
                  {
                    backgroundColor: isPaidBadge
                      ? theme.apptMintBg
                      : theme.orangeBrown30,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.infoListBadgeText,
                    {
                      color: isPaidBadge
                        ? theme.apptMintAccent
                        : theme.orangeBrownText,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {paymentBadgeLabel}
                </Text>
              </View>
            </InfoRow>
          </View>

          {/* Attached images — first four in one row, rest via View all */}
          {booking.images &&
            Array.isArray(booking.images) &&
            booking.images.length > 0 && (
              <View style={[styles.imagesSection, styles.cardShadow]}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.imagesSectionTitle} numberOfLines={1}>
                    {`${t("attachedImages")} (${booking.images.length})`}
                  </Text>
                  <TouchableOpacity
                    style={styles.viewAllButton}
                    onPress={() => handleOpenFullImage(0)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                  >
                    <Text style={styles.viewAllText}>{t("viewAll")}</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={moderateWidthScale(14)}
                      color={theme.darkGreen}
                    />
                  </TouchableOpacity>
                </View>
                <View style={styles.imagesRow}>
                  {booking.images
                    .slice(0, MAX_VISIBLE_IMAGES)
                    .map((img, index) => {
                      const hiddenCount =
                        index === MAX_VISIBLE_IMAGES - 1
                          ? booking.images!.length - MAX_VISIBLE_IMAGES
                          : 0;
                      const actionStyle = {
                        width: imageActionSize,
                        height: imageActionSize,
                        borderRadius: imageActionSize / 2,
                      };
                      return (
                        <View
                          key={img.id || index}
                          style={[
                            styles.imageCard,
                            { width: imageTileSize, height: imageTileSize },
                          ]}
                        >
                          <TouchableOpacity
                            style={StyleSheet.absoluteFill}
                            onPress={() => handleOpenFullImage(index)}
                            activeOpacity={0.9}
                          >
                            <AppImage
                              uri={img.url}
                              style={styles.imageCardImage}
                              resizeMode="cover"
                            />
                          </TouchableOpacity>
                          {hiddenCount > 0 ? (
                            <TouchableOpacity
                              style={styles.imageMoreOverlay}
                              onPress={() => handleOpenFullImage(index)}
                              activeOpacity={0.8}
                            >
                              <Text style={styles.imageMoreText}>
                                {`+${hiddenCount}`}
                              </Text>
                            </TouchableOpacity>
                          ) : (
                            <>
                              <TouchableOpacity
                                style={[styles.imageShareIcon, actionStyle]}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  handleShareImage(img.url);
                                }}
                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                activeOpacity={0.7}
                              >
                                <Feather
                                  name="share-2"
                                  size={Math.round(imageActionSize * 0.5)}
                                  color={theme.white}
                                />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.imageDownloadIcon, actionStyle]}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  downloadMedia(img.url);
                                }}
                                disabled={downloadingUrl === img.url}
                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                activeOpacity={0.7}
                              >
                                {downloadingUrl === img.url ? (
                                  <ActivityIndicator
                                    size="small"
                                    color={theme.white}
                                  />
                                ) : (
                                  <Feather
                                    name="download"
                                    size={Math.round(imageActionSize * 0.5)}
                                    color={theme.white}
                                  />
                                )}
                              </TouchableOpacity>
                            </>
                          )}
                        </View>
                      );
                    })}
                </View>
              </View>
            )}

          {/* Location / Business */}
          <View style={[styles.locationCard, styles.cardShadow]}>
            <TouchableOpacity
              style={styles.locationTouchable}
              activeOpacity={0.7}
              onPress={() => {
                if (booking.businessId != null) {
                  router.push({
                    pathname: "/(main)/businessDetail",
                    params: { business_id: booking.businessId.toString() },
                  });
                }
              }}
              disabled={booking.businessId == null}
            >
              <Ionicons
                name="location-sharp"
                size={moderateWidthScale(22)}
                color={theme.red}
              />
              <View style={styles.locationInfo}>
                <Text style={styles.locationName} numberOfLines={1}>
                  {booking.businessName}
                </Text>
                <Text style={styles.locationAddress} numberOfLines={2}>
                  {booking.businessAddress}
                </Text>
              </View>
            </TouchableOpacity>
            {businessLatitude && businessLongitude ? (
              <TouchableOpacity
                style={styles.getDirectionsButton}
                onPress={handleLocationPress}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <Text style={styles.getDirectionsText} numberOfLines={1}>
                  {t("getDirections")}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={moderateWidthScale(14)}
                  color={theme.darkGreen}
                />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Book Again (past visits the server says can be rebooked) */}
          {isCustomerView && canBookAgain ? (
            <View style={styles.inlineActionsRow}>
              <TouchableOpacity
                style={[styles.inlineActionButton, styles.rescheduleButton]}
                activeOpacity={0.7}
                onPress={() =>
                  router.push({
                    pathname: "/(main)/bookAgain" as any,
                    params: { appointmentId: booking.id },
                  })
                }
                accessibilityRole="button"
              >
                <Ionicons
                  name="repeat"
                  size={moderateWidthScale(20)}
                  color={theme.darkGreen}
                />
                <Text
                  style={styles.rescheduleButtonText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {t("bookAgain")}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Reschedule / Cancel */}
          {canShowBottomButtonRow ? (
            <View style={styles.inlineActionsRow}>
              {canShowBottomReschedule ? (
                <TouchableOpacity
                  style={[styles.inlineActionButton, styles.rescheduleButton]}
                  activeOpacity={0.7}
                  onPress={handleReschedulePress}
                  accessibilityRole="button"
                >
                  <CalendarIcon
                    width={moderateWidthScale(20)}
                    height={moderateWidthScale(20)}
                    color={theme.darkGreen}
                  />
                  <Text
                    style={styles.rescheduleButtonText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t("reschedule")}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {canShowBottomCancel ? (
                <TouchableOpacity
                  style={[styles.inlineActionButton, styles.cancelButton]}
                  activeOpacity={0.7}
                  onPress={handleOpenCancelModal}
                  accessibilityRole="button"
                >
                  <Ionicons
                    name="close"
                    size={moderateWidthScale(22)}
                    color={theme.red}
                  />
                  <Text
                    style={styles.cancelButtonText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {t("cancelAppointment")}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {/* Agreed cancellation policy — summary, tap for the details */}
          {userRole === "customer" &&
            booking.cancellationPolicy &&
            booking.type !== "subscription" &&
            (booking.status === "ongoing" || booking.status === "active") && (
              <TouchableOpacity
                style={styles.policyCard}
                activeOpacity={0.8}
                onPress={() => setPolicyExpanded((prev) => !prev)}
                accessibilityRole="button"
                accessibilityState={{ expanded: policyExpanded }}
              >
                <View style={styles.policyHeaderRow}>
                  <View style={styles.policyIconWrap}>
                    <Ionicons
                      name="document-outline"
                      size={moderateWidthScale(20)}
                      color={theme.darkGreen}
                    />
                  </View>
                  <View style={styles.policyTextCol}>
                    <Text style={styles.policyTitle}>
                      {t("cancellationPolicy")}
                    </Text>
                    {cancellationPolicySummary ? (
                      <Text style={styles.policySummary}>
                        {cancellationPolicySummary}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name={policyExpanded ? "chevron-up" : "chevron-down"}
                    size={moderateWidthScale(18)}
                    color={theme.darkGreen}
                  />
                </View>
                {policyExpanded ? (
                  <View style={styles.policyDetails}>
                    <View style={styles.cancellationPolicyRow}>
                      <Text style={styles.cancellationPolicyRowLabel}>
                        {t("freeCancellation")}
                      </Text>
                      <Text style={styles.cancellationPolicyRowValue}>
                        {getFreeCancellationLabel(
                          booking.cancellationPolicy,
                          t,
                        )}
                      </Text>
                    </View>
                    <View style={styles.cancellationPolicyRow}>
                      <Text style={styles.cancellationPolicyRowLabel}>
                        {t("lateCancellationFee")}
                      </Text>
                      <Text style={styles.cancellationPolicyRowValue}>
                        {`${booking.cancellationPolicy.cancellationFeePercent}%`}
                      </Text>
                    </View>
                    <View style={styles.cancellationPolicyRow}>
                      <Text style={styles.cancellationPolicyRowLabel}>
                        {t("noShowFee")}
                      </Text>
                      <Text style={styles.cancellationPolicyRowValue}>
                        {`${booking.cancellationPolicy.noShowFeePercent}%`}
                      </Text>
                    </View>
                  </View>
                ) : null}
              </TouchableOpacity>
            )}

          {/* Payment */}
          <View style={[styles.paymentCard, styles.cardShadow]}>
            <View style={styles.paymentLeft}>
              <View style={styles.paymentIconCircle}>
                <WalletIcon
                  width={moderateWidthScale(18)}
                  height={moderateWidthScale(18)}
                  color={theme.darkGreen}
                />
              </View>
              <View style={styles.paymentTextCol}>
                <Text style={styles.paymentLabel}>
                  {isSubscription ? t("planName") : t("paymentMethod")}
                </Text>
                <Text style={styles.paymentTitle}>{paymentHeadline}</Text>
                {paymentSubline ? (
                  <Text style={styles.paymentSubtitle}>{paymentSubline}</Text>
                ) : null}
                {savedCardLabel ? (
                  <Text
                    style={styles.paymentSubtitle}
                    numberOfLines={1}
                  >
                    {savedCardLabel}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={styles.paymentDivider} />
            <View style={styles.paymentRight}>
              <Text style={styles.paymentLabel}>
                {isSubscription ? t("remaining") : t("totalAmount")}
              </Text>
              {booking.type === "service" ? (
                rewardPaidBreakdown ||
                (paidTipBreakdown &&
                  (isCashPaid ||
                    (!booking.owesPayment && booking.paidAmount != null))) ? (
                  <View style={styles.paymentBreakdownCard}>
                    <View style={styles.paymentBreakdownRow}>
                      <Text style={styles.paymentBreakdownLabel}>
                        {t("service")}
                      </Text>
                      <Text style={styles.paymentBreakdownValue}>
                        {formatPrice(
                          rewardPaidBreakdown?.serviceAmount ??
                            paidTipBreakdown?.serviceAmount ??
                            null,
                        )}
                      </Text>
                    </View>
                    {rewardPaidBreakdown ? (
                      <>
                        <View style={styles.paymentBreakdownRow}>
                          <Text style={styles.paymentBreakdownLabel}>
                            {t("rwPayRewardLine")}
                          </Text>
                          <Text style={styles.paymentBreakdownValue}>
                            {`\u2212${formatPrice(rewardPaidBreakdown.rewardAmount)}`}
                          </Text>
                        </View>
                        <View style={styles.paymentBreakdownRow}>
                          <Text style={styles.paymentBreakdownLabel}>
                            {t("rwPayCardPaid")}
                          </Text>
                          <Text style={styles.paymentBreakdownValue}>
                            {formatPrice(rewardPaidBreakdown.cardAmount)}
                          </Text>
                        </View>
                      </>
                    ) : null}
                    {paidTipBreakdown ? (
                      <View style={styles.paymentBreakdownRow}>
                        <Text style={styles.paymentBreakdownLabel}>
                          {t("avTipFor", {
                            name: paidTipBreakdown.recipientName,
                          })}
                          {receipt?.tipMethod === "card_terminal"
                            ? ` · ${t("ckMethodCardShort")}`
                            : booking.tip?.paymentChannel === "in_person"
                              ? ` · ${t("avTipCashShort")}`
                              : ""}
                        </Text>
                        <Text style={styles.paymentBreakdownValue}>
                          {formatTipAmount(
                            paidTipBreakdown.tipAmount,
                            paidTipBreakdown.currency,
                          )}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.paymentBreakdownDivider} />
                    <View style={styles.paymentBreakdownRow}>
                      <Text style={styles.paymentBreakdownTotalLabel}>
                        {t("ckTotalPaid")}
                      </Text>
                      <Text style={styles.paymentBreakdownTotalValue}>
                        {formatPrice(
                          rewardPaidBreakdown?.totalPaid ??
                            paidTipBreakdown?.totalPaid ??
                            null,
                        )}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <Text style={styles.paymentAmount}>
                    {isCashPaid &&
                    (receipt?.totalCollected ?? booking.inPersonPayment?.totalAmount) != null
                      ? formatPrice(
                          (receipt?.totalCollected ??
                            booking.inPersonPayment?.totalAmount) as number,
                        )
                      : !booking.owesPayment && booking.paidAmount != null
                        ? formatPrice(booking.paidAmount)
                        : booking.price}
                  </Text>
                )
              ) : (
                <Text style={styles.paymentAmount}>
                  {booking.subscriptionVisits
                    ? t("apptDetVisitsLeft", {
                        remaining:
                          booking.subscriptionVisits.bookable ??
                          booking.subscriptionVisits.remaining,
                        total: booking.subscriptionVisits.total,
                      })
                    : booking.price}
                </Text>
              )}
            </View>
          </View>

          {/* Inspiration from reel / AI try-on */}
          {booking.inspiration &&
            (booking.inspiration.reel || booking.inspiration.try_on) && (
              <TouchableOpacity
                style={[styles.inspirationCard, styles.cardShadow]}
                activeOpacity={canOpenInspirationReel ? 0.85 : 1}
                disabled={!canOpenInspirationReel}
                onPress={handleOpenInspirationReel}
              >
                <View style={styles.inspirationHeader}>
                  <View style={styles.paymentIconCircle}>
                    <Ionicons
                      name="color-wand-outline"
                      size={moderateWidthScale(18)}
                      color={theme.darkGreen}
                    />
                  </View>
                  <Text style={styles.inspirationTitle}>
                    {t("inspirationLook")}
                  </Text>
                  {canOpenInspirationReel ? (
                    <Ionicons
                      name="chevron-forward"
                      size={moderateWidthScale(18)}
                      color={theme.lightGreen}
                      style={{ marginLeft: "auto" }}
                    />
                  ) : null}
                </View>
                {booking.inspiration.try_on?.image_url ? (
                  <View style={styles.inspirationRow}>
                    <AppImage
                      uri={
                        resolveApiImageUrl(
                          booking.inspiration.try_on.image_url,
                        ) || ""
                      }
                      style={styles.inspirationThumb}
                    />
                    <View style={styles.inspirationMeta}>
                      <Text style={styles.inspirationLookTag}>
                        {t("aiTryOnLook")}
                        {booking.inspiration.try_on.view
                          ? ` · ${booking.inspiration.try_on.view}`
                          : ""}
                      </Text>
                      {booking.inspiration.reel?.look_tag ? (
                        <Text
                          style={styles.inspirationCaption}
                          numberOfLines={2}
                        >
                          {booking.inspiration.reel.look_tag}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : booking.inspiration.reel ? (
                  <View style={styles.inspirationRow}>
                    <View style={styles.inspirationThumbWrap}>
                      {resolveApiImageUrl(
                        booking.inspiration.reel.thumbnail_url,
                      ) ? (
                        <AppImage
                          uri={resolveApiImageUrl(
                            booking.inspiration.reel.thumbnail_url,
                          )!}
                          style={styles.inspirationThumb}
                        />
                      ) : (
                        <View
                          style={[
                            styles.inspirationThumb,
                            {
                              alignItems: "center",
                              justifyContent: "center",
                            },
                          ]}
                        >
                          <Ionicons
                            name="videocam-outline"
                            size={moderateWidthScale(22)}
                            color={theme.lightGreen}
                          />
                        </View>
                      )}
                      {canOpenInspirationReel ? (
                        <View style={styles.inspirationPlayBadge}>
                          <Ionicons
                            name="play"
                            size={moderateWidthScale(14)}
                            color={theme.white}
                          />
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.inspirationMeta}>
                      <Text style={styles.inspirationLookTag} numberOfLines={1}>
                        {booking.inspiration.reel.look_tag ||
                          t("reelInspiration")}
                      </Text>
                      {booking.inspiration.reel.caption ? (
                        <Text
                          style={styles.inspirationCaption}
                          numberOfLines={2}
                        >
                          {booking.inspiration.reel.caption}
                        </Text>
                      ) : null}
                      {canOpenInspirationReel ? (
                        <Text style={styles.inspirationCaption}>
                          {t("tapToWatchReel")}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </TouchableOpacity>
            )}

          {/* Notes */}
          {booking.notes != null && String(booking.notes).trim() !== "" && (
            <View style={[styles.notesCard, styles.cardShadow]}>
              <View style={styles.paymentIconCircle}>
                <Ionicons
                  name="document-text-outline"
                  size={moderateWidthScale(18)}
                  color={theme.darkGreen}
                />
              </View>
              <View style={styles.notesTextCol}>
                <Text style={styles.notesLabel}>{t("apptDetCustomerNotes")}</Text>
                <Text style={styles.notesText}>{booking.notes}</Text>
              </View>
            </View>
          )}

          {/* Support */}
          <TouchableOpacity
            activeOpacity={0.7}
            style={[styles.actionCard, styles.actionCardSecondary]}
            onPress={handleSupportPress}
          >
            <SupportIcon
              width={moderateWidthScale(20)}
              height={moderateWidthScale(20)}
              color={theme.buttonBack}
            />
            <View style={styles.actionCardTextWrap}>
              <Text
                style={[
                  styles.actionCardTitle,
                  styles.actionCardTitleSecondary,
                ]}
                numberOfLines={1}
              >
                {t("apptDetFreshPassSupport")}
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={moderateWidthScale(14)}
              color={theme.buttonBack}
              style={styles.actionCardChevron}
            />
          </TouchableOpacity>

          {/* Paid tip receipt */}
          {userRole === "customer" && booking.tip && paidTipBreakdown && (
            <View style={styles.tipReceiptSection}>
              <View style={styles.tipReceiptCard}>
                <View style={styles.tipReceiptTopRow}>
                  <View style={styles.tipReceiptAvatarWrap}>
                    <View style={styles.tipReceiptAvatar}>
                      {tipReceiptImageUri ? (
                        <AppImage
                          uri={tipReceiptImageUri}
                          style={styles.tipReceiptAvatarImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <Text style={styles.tipReceiptInitial}>
                          {paidTipBreakdown.recipientName
                            .charAt(0)
                            .toUpperCase() || "?"}
                        </Text>
                      )}
                    </View>
                    <View style={styles.tipReceiptBadge}>
                      <Ionicons
                        name="heart"
                        size={moderateWidthScale(10)}
                        color={theme.buttonText}
                      />
                    </View>
                  </View>

                  <View style={styles.tipReceiptInfo}>
                    <Text style={styles.tipReceiptEyebrow}>
                      {t("apptDetThankYou")}
                    </Text>
                    <Text style={styles.tipReceiptTitle}>
                      {paidTipBreakdown.recipientName}
                    </Text>
                    <Text style={styles.tipReceiptSubtitle}>
                      {booking.tip?.paymentChannel === "in_person"
                        ? t("avTipCashChannel")
                        : t("apptDetReceivedAppreciation")}
                    </Text>
                  </View>

                  <View style={styles.tipReceiptAmountPill}>
                    <Text style={styles.tipReceiptAmount}>
                      {formatTipAmount(
                        paidTipBreakdown.tipAmount,
                        paidTipBreakdown.currency,
                      )}
                    </Text>
                  </View>
                </View>

                <View style={styles.tipReceiptFooter}>
                  <Ionicons
                    name="checkmark-circle"
                    size={moderateWidthScale(16)}
                    color={theme.buttonBack}
                  />
                  <Text style={styles.tipReceiptFooterText}>
                    {t("apptDetTipSharedSuccess", {
                      amount: formatTipAmount(
                        paidTipBreakdown.tipAmount,
                        paidTipBreakdown.currency,
                      ),
                    })}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* Standalone tip */}
          {userRole === "customer" &&
            !canShowViewAndPay &&
            canPayInApp &&
            booking.canTip &&
            !(booking.tipDeclined ?? false) &&
            !booking.paymentDueNow && (
              <TipSection
                appointmentId={Number(booking.id)}
                initialCanTip={booking.canTip}
                initialTip={booking.tip}
                fallbackRecipientName={booking.tipRecipientName}
                fallbackRecipientType={booking.tipRecipientType}
                fallbackRecipientImage={booking.staffImage}
                onTipComplete={fetchBookingDetails}
              />
            )}

          {/* Membership policy */}
          {userRole === "customer" &&
            booking.membershipPolicy &&
            booking.type === "subscription" &&
            (booking.status === "ongoing" || booking.status === "active") && (
              <View style={styles.cancellationPolicyCard}>
                <View style={styles.cancellationPolicyAccent} />
                <View style={styles.cancellationPolicyHeader}>
                  <View style={styles.cancellationPolicyIconWrap}>
                    <MaterialCommunityIcons
                      name="shield-check-outline"
                      size={iconScale(18)}
                      color={theme.white}
                    />
                  </View>
                  <Text style={styles.cancellationPolicyTitle}>
                    {t("cancellationPolicy")}
                  </Text>
                </View>

                <View style={styles.cancellationPolicyRow}>
                  <Text style={styles.cancellationPolicyRowLabel}>
                    {t("freeCancellation")}
                  </Text>
                  <Text style={styles.cancellationPolicyRowValue}>
                    {getMembershipFreeCancellationLabel(
                      booking.membershipPolicy,
                      t,
                    )}
                  </Text>
                </View>

                <View style={styles.cancellationPolicyRow}>
                  <Text style={styles.cancellationPolicyRowLabel}>
                    {t("lateCancellation")}
                  </Text>
                  <Text style={styles.cancellationPolicyRowValue}>
                    {booking.membershipPolicy.lateCancelForfeitsVisit
                      ? t("usesOneVisit")
                      : t("visitReturned")}
                  </Text>
                </View>

                <View style={styles.cancellationPolicyRow}>
                  <Text style={styles.cancellationPolicyRowLabel}>
                    {t("statusNoShow")}
                  </Text>
                  <Text style={styles.cancellationPolicyRowValue}>
                    {booking.membershipPolicy.noShowForfeitsVisit
                      ? t("usesOneVisit")
                      : t("visitReturned")}
                  </Text>
                </View>

                {booking.membershipPolicy.text ? (
                  <Text style={styles.cancellationPolicyBodyText}>
                    {booking.membershipPolicy.text}
                  </Text>
                ) : null}
              </View>
            )}

          {visitStatusLabel &&
            (isCancelled || isComplete) &&
            booking.type === "subscription" && (
              <View style={styles.visitStatusCard}>
                <Text style={styles.visitStatusLabel}>{visitStatusLabel}</Text>
                {booking.visitRestoreReason ? (
                  <Text style={styles.visitStatusReason}>
                    {booking.visitRestoreReason}
                  </Text>
                ) : null}
              </View>
            )}

        </KeyboardAwareScrollView>

        {canShowBottomBar && (
          <View
            style={[
              styles.bottomActions,
              { paddingBottom: Math.max(insets.bottom, moderateHeightScale(14)) },
            ]}
          >
            {canShowCheckIn && !canShowOutcomeActions ? (
              <Button
                title={t("ciCheckInClient")}
                onPress={handleCheckIn}
                containerStyle={styles.completeButton}
              />
            ) : null}
            {canShowOutcomeActions ? (
              <View style={styles.outcomeActionsRow}>
                <TouchableOpacity
                  style={[styles.outcomeActionButton, styles.outcomeCompletedButton]}
                  activeOpacity={0.7}
                  onPress={() => openOutcomeFlow("completed")}
                >
                  <Text style={styles.outcomeCompletedButtonText}>
                    {t("ckCompleteCheckout")}
                  </Text>
                </TouchableOpacity>
                {!(booking?.canMarkNoShow ?? !isCheckedIn) ? null : (
                  <TouchableOpacity
                    style={[styles.outcomeActionButton, styles.outcomeNoShowButton]}
                    activeOpacity={0.7}
                    onPress={() => openOutcomeFlow("no_show")}
                  >
                    <Text style={styles.outcomeNoShowButtonText}>
                      {t("markNoShow")}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : null}
            {canShowCorrectOutcome ? (
              <Button
                title={t("correctToCompleted")}
                onPress={openCorrectionPreview}
                containerStyle={styles.completeButton}
              />
            ) : null}
            {canShowRestoreVisit ? (
              <Button
                title={t("restoreVisit")}
                onPress={() => setRestoreVisitSheetVisible(true)}
                containerStyle={styles.completeButton}
              />
            ) : null}
          </View>
        )}

        <CancelBookingBottomSheet
          visible={cancelModalVisible}
          onClose={handleCloseCancelModal}
          onSubmit={handleCancelBooking}
          feeNotice={cancelFeeNotice}
          userRole={userRole}
        />

        <OutcomeConfirmSheet
          visible={rescheduleFeeMessage != null}
          onClose={() => setRescheduleFeeMessage(null)}
          onConfirm={handleConfirmRescheduleFee}
          title={t("lateRescheduleFeeTitle")}
          question={t("lateRescheduleFeeQuestion")}
          message={rescheduleFeeMessage ?? ""}
          confirmLabel={t("acceptFeeAndContinue")}
        />

        <RestoreVisitSheet
          visible={restoreVisitSheetVisible}
          onClose={() => {
            if (!restoreVisitSubmitting) {
              setRestoreVisitSheetVisible(false);
            }
          }}
          onSubmit={handleRestoreVisit}
          submitting={restoreVisitSubmitting}
        />

        <OutcomeConfirmSheet
          visible={correctionSheetVisible}
          onClose={() => {
            if (!correctionConfirming) {
              setCorrectionSheetVisible(false);
              setCorrectionPreview(null);
              setCorrectionError(null);
            }
          }}
          onConfirm={handleConfirmCorrection}
          title={t("correctNoShowTitle")}
          question={t("correctNoShowQuestion")}
          message={correctionPreview?.message || ""}
          confirmLabel={t("changeToCompleted")}
          confirming={correctionConfirming}
          submitting={correctionConfirming}
          errorMessage={correctionError}
        />

        <ReviewPromptModal
          visible={showReviewModal}
          onClose={() => setShowReviewModal(false)}
          onWriteReview={() => {
            setShowReviewModal(false);
            openViewAndPay("review");
          }}
          businessName={businessName}
        />

        <ShareOptionsBottomSheet
          visible={shareSheetVisible}
          onClose={() => {
            setShareSheetVisible(false);
          }}
          onSelectInAppUser={openShareToUserModal}
          onSelectNativeShare={handleNativeShare}
        />

        <PotentialContactsModal
          visible={shareToUserModalVisible}
          onClose={() => {
            setShareToUserModalVisible(false);
            setShareImageUrl(null);
          }}
          contacts={potentialContacts}
          loading={potentialLoading}
          loadingMore={potentialLoadingMore}
          error={potentialError}
          onRetry={() => fetchPotentialContacts(1, false)}
          onContactPress={onPotentialContactPress}
          onEndReached={onPotentialEndReached}
          sending={shareSending}
        />

        <PayAndTipModal
          visible={payAndTipModalVisible}
          appointmentId={Number(booking.id)}
          serviceAmount={booking.serviceTotal}
          fallbackRecipientName={
            booking.tipRecipientName || booking.staffName
          }
          onClose={() => setPayAndTipModalVisible(false)}
          onContinue={handlePayAndTipContinue}
        />

        <RewardPayConfirmSheet
          visible={rewardConfirm != null}
          serviceAmount={rewardServiceAmount}
          tipAmount={rewardConfirm?.shownTip ?? 0}
          balanceCents={rewardBalanceCents}
          defaultUseReward={lastUseReward}
          onClose={() => setRewardConfirm(null)}
          onConfirm={handleRewardConfirm}
        />
      </>
    );
  };

  return (
    <View style={styles.screen}>
      <StackHeader title={t("appointmentDetails")} showLine={false} />
      <View style={styles.sheet}>{renderContent()}</View>
    </View>
  );
}
