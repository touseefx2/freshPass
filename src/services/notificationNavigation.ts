import type { Router } from "expo-router";
import { InteractionManager } from "react-native";
import Logger from "@/src/services/logger";
import { store } from "@/src/state/store";
import {
  setCanSwitchMode,
  getAccountRole,
  isStripeOnboardingCompleted,
  normalizeUserMode,
  type UserMode,
} from "@/src/state/slices/userSlice";
import {
  setBusinessPlansModalVisible,
  setRole,
  setStripeConnectModalVisible,
} from "@/src/state/slices/generalSlice";
import { setCurrentStep } from "@/src/state/slices/completeProfileSlice";
import { MAIN_ROUTES } from "@/src/constant/routes";
import {
  switchActiveMode,
  syncModeFromServer,
  type SwitchActiveModeError,
} from "@/src/state/thunks/userModeThunks";
import { resetToDashboardHome, resetToRoute } from "@/src/utils/navigation";
import { requestOpenCheckedInList } from "@/src/services/checkInService";
import { fetchUserStatus } from "@/src/state/thunks/businessThunks";
import { fetchProductById } from "@/src/services/productService";
import { addProduct, updateProduct } from "@/src/state/slices/inventorySlice";
import i18n from "i18next";
import {
  ApiService,
  showToast,
  signOutRemovedStaff,
  signOutSuspendedAccount,
} from "@/src/services/api";
import { getUserMode } from "@/src/services/userModeService";
import { requestCreateReelSheet } from "@/src/services/createReelRequest";
import { requestAwaitingOutcomeScroll } from "@/src/services/homeScrollRequest";
import { appointmentsEndpoints } from "@/src/services/endpoints";
import { fetchSlotOfferDetail } from "@/src/services/slotOfferService";
import { clearGivesBackBannerCache } from "@/src/services/givesBackService";
import {
  emitAffiliateSignal,
  reportAffiliateClick,
} from "@/src/services/affiliateService";
import {
  normalizeAffiliateLinkCode,
  openPendingAffiliateLink,
  savePendingAffiliateCode,
} from "@/src/services/pendingAffiliateLink";

export type NotificationSubType =
  | "appointment_scheduled"
  | "appointment_rescheduled"
  | "appointment_cancelled"
  | "appointment_cancelled_refunded"
  | "appointment_reminder"
  | "appointment_completed"
  | "appointment_outcome_needed"
  | "walk_in_waiting"
  | "appointment_outcome_summary"
  | "appointment_no_show"
  | "appointment_outcome_corrected"
  | "appointment_fee_charge_failed"
  | "appointment_cancelled_fee_charged"
  | "appointment_cancelled_visit_forfeited"
  | "membership_visit_restored"
  | "payment_request"
  | "review_request"
  | "tip_request"
  | "in_person_payment_claimed"
  | "in_person_payment_confirmed"
  | "in_person_payment_rejected"
  | "subscription_usage"
  | "affiliation_request"
  | "affiliation_request_sent"
  | "affiliation_approved"
  | "affiliation_rejected"
  | "affiliation_request_cancelled"
  | "affiliation_removed"
  | "plan_upgraded"
  | "solo_switch"
  | "business_availability_sync"
  | "customer_subscription_purchased"
  | "follow_new_reel"
  | "follow_new_service"
  | "follow_new_membership"
  | "follow_last_minute_opening"
  | "business_new_follower"
  | "business_reel_comment"
  | "business_reel_booking"
  | "business_reel_likes"
  // Weekly "Get discovered on FreshPass" nudge (owner, Solo, staff; no reel_id)
  | "business_reel_reminder"
  // Admin added / updated a Photo Reel or AI auto reel template (owner, Solo, staff)
  | "reel_template_added"
  | "reel_template_updated"
  | "appointment_checkout_failed"
  | "order_shipped"
  | "order_shipping_details_updated"
  | "order_ready_for_pickup"
  | "order_picked_up"
  | "order_cancelled"
  | "business_order_paid"
  | "business_order_refunded"
  // Cancellation / refund requests (customer: type "order"; seller: type "business_order",
  // or type "order" for return policy pushes — their sub_types are not in the guide)
  | "order_refund_declined"
  | "order_refund_reviewed"
  | "business_order_refund_requested"
  | "business_order_refund_escalated"
  | "business_order_refund_reviewed"
  | "business_order_refund_failed"
  | "product_low_stock"
  | "product_out_of_stock"
  // FreshPass flagged / removed / restored a Marketplace product (type "business_product", data.action)
  | "product_moderated"
  | "business_job_application"
  // Applicant (type "job_application", mode customer): owner changed the status
  | "job_application_shortlisted"
  | "job_application_hired"
  | "job_application_not_selected"
  // Master Classes: pro (type "master_class") / student (type "class_enrollment")
  | "master_class_published"
  | "master_class_listing_ending"
  | "master_class_listing_ended"
  | "master_class_new_enrollment"
  | "master_class_student_cancelled"
  | "master_class_moderated"
  | "master_class_refund_failed"
  | "class_enrollment_confirmed"
  | "class_rescheduled"
  | "class_cancelled"
  | "class_enrollment_refunded"
  | "class_reminder"
  | "moderation_warning"
  | "posting_suspended"
  | "posting_restored"
  | "account_suspended"
  | "account_restored"
  // Copyright (type "moderation"; data.reel_id, strikes: also strikes, reel_action, suspended_until)
  | "reel_muted"
  | "reel_unmuted"
  | "copyright_strike"
  | "copyright_strike_reversed"
  | "account_banned"
  | "staff_removed"
  | "staff_paused"
  | "staff_restored"
  // Invite a Pro reward added (type "reward", mode "customer"; model_id = invite id, data.amount_cents)
  | "invite_reward_earned"
  // Ambassador ranks (type "rank", no mode → customer)
  | "rank_eligible"
  | "rank_application_submitted"
  | "rank_approved"
  | "rank_declined"
  | "rank_suspended"
  | "rank_reinstated"
  | "points_earned"
  // Member-to-pro shared videos (type "shared_reel"; model_id / data.shared_reel_id = shared video id).
  // Pro (mode business): received / reminder. Member (mode customer): accepted (data.reel_id) / declined / expired
  | "shared_reel_received"
  | "shared_reel_reminder"
  | "shared_reel_accepted"
  | "shared_reel_declined"
  | "shared_reel_expired"
  // Weekly Challenge (type "challenge", mode "business", owner only; model_id = data.challenge_cycle_id = challenge id)
  | "challenge_invitation"
  | "challenge_entry_closed"
  | "challenge_category_cancelled"
  | "challenge_winner"
  // Affiliate program (type "affiliate"). Pro (mode business, owner only):
  // affiliate_application_received (data.affiliate_application_id, product_id).
  // Affiliate (mode customer): application approved / declined (+ reason),
  // commission_earned (affiliate_commission_id, amount), payout_completed / payout_failed (affiliate_payout_id, amount)
  | "affiliate_application_received"
  | "affiliate_application_approved"
  | "affiliate_application_declined"
  | "commission_earned"
  | "payout_completed"
  | "payout_failed";

/** Business moved to Solo (paused) / back to Business (restored): type and sub_type both */
const STAFF_PAUSE_TYPES: string[] = ["staff_paused", "staff_restored"];

/** sub_types of `type: "moderation"` (FreshPass warnings / suspensions). */
const MODERATION_SUB_TYPES: string[] = [
  "moderation_warning",
  "posting_suspended",
  "posting_restored",
  "account_suspended",
  "account_restored",
  "reel_muted",
  "reel_unmuted",
  "copyright_strike",
  "copyright_strike_reversed",
  "account_banned",
];

/** The server signed this account out: suspended, or closed for good. */
const SIGNED_OUT_SUB_TYPES: string[] = ["account_suspended", "account_banned"];

/** Moderation alerts about one reel (`data.reel_id`): a tap opens it. */
const MODERATED_REEL_SUB_TYPES: string[] = [
  "moderation_warning",
  "posting_suspended",
  "reel_muted",
  "reel_unmuted",
  "copyright_strike",
  "copyright_strike_reversed",
];

/** A business removed this user from its team (type and sub_type both). */
const STAFF_REMOVED = "staff_removed";

/**
 * Moderation / staff_removed pushes may carry no `type` (only `subType`) — fill it in so the push
 * tap / cold-start paths, which key on `type`, route them like list rows.
 */
export function withPushNotificationType<
  T extends NotificationNavigationData | undefined,
>(data: T): T {
  if (!data || data.type) return data;
  const subType = data.subType ?? data.sub_type;
  if (typeof subType === "string" && MODERATION_SUB_TYPES.includes(subType)) {
    return { ...data, type: "moderation" };
  }
  if (subType === STAFF_REMOVED) {
    return { ...data, type: STAFF_REMOVED };
  }
  if (typeof subType === "string" && STAFF_PAUSE_TYPES.includes(subType)) {
    return { ...data, type: subType };
  }
  // New-follower push carries only subType (list rows have type "business_follower")
  if (subType === "business_new_follower") {
    return { ...data, type: "business_follower" };
  }
  return data;
}

export function isStaffRemovedNotification(
  data: NotificationNavigationData | undefined,
): boolean {
  if (!data) return false;
  return (
    data.type === STAFF_REMOVED ||
    (data.subType ?? data.sub_type) === STAFF_REMOVED
  );
}

export type NotificationNavigationData = {
  type?: string | null;
  model_id?: number | null;
  subType?: string | null;
  sub_type?: string | null;
  job_id?: string | null;
  /** Push only: "business" | "customer" side this alert belongs to; null = either */
  mode?: string | null;
  sender?: {
    id: number;
    name?: string;
    profile_image_url?: string | null;
  } | null;
} & Record<string, unknown>;

function getNotificationSubType(
  data: NotificationNavigationData,
): NotificationSubType | null {
  const raw = data.subType ?? data.sub_type ?? null;
  if (typeof raw !== "string" || !raw.trim()) {
    return null;
  }
  return raw as NotificationSubType;
}

/** Coerce notification payload ids that may arrive as number or numeric string. */
function pickNumber(
  data: NotificationNavigationData,
  ...keys: string[]
): number | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const n = Number(value);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

/**
 * Single-screen targets are pushed straight on top of the notification list
 * (no back() first): on business the list is a tab, and back() would drop to
 * Home, so the target's back button would land there instead of the list.
 */
function openReelPlayer(
  router: Router,
  reelId: number,
  options?: { openComments?: boolean },
): void {
  router.push({
    pathname: "/(main)/reelsFeed",
    params: {
      first_reel_id: String(reelId),
      from_notification: "1",
      ...(options?.openComments ? { open_comments: "1" } : {}),
    },
  } as any);
}


function openBusinessProfile(
  router: Router,
  businessId: number,
  options?: { scrollTo?: string },
): void {
  router.push({
    pathname: "/(main)/businessDetail",
    params: {
      business_id: String(businessId),
      ...(options?.scrollTo ? { scroll_to: options.scrollTo } : {}),
    },
  } as any);
}


function openOwnerReelsList(
  router: Router,
  options?: { fromInAppList?: boolean; highlightReelId?: number },
): void {
  const go = () => {
    router.push("/(main)/dashboard/(account)" as any);
    setTimeout(() => {
      router.push({
        pathname: "/(main)/aiTools/toolList",
        ...(options?.highlightReelId
          ? { params: { highlightReelId: String(options.highlightReelId) } }
          : {}),
      } as any);
    }, AI_MEMORY_CHAIN_STEP_MS);
  };

  if (options?.fromInAppList) {
    if (router.canGoBack()) {
      router.back();
    }
    setTimeout(go, AI_MEMORY_BACK_DELAY_MS);
    return;
  }
  go();
}

/**
 * Outcome summary tap (client 11-23): when every appointment already has an
 * outcome, Home has nothing to show — say so instead of opening it. If the
 * check fails, open Home as before.
 */
async function openAwaitingOutcomes(fromInAppList?: boolean): Promise<void> {
  let nothingPending = false;
  try {
    const res = await ApiService.get<any>(
      appointmentsEndpoints.awaitingOutcome({ per_page: 1, page: 1 }),
    );
    const list = Array.isArray(res?.data?.data)
      ? res.data.data
      : Array.isArray(res?.data)
        ? res.data
        : null;
    const count = Number(res?.data?.count);
    nothingPending =
      res?.success === true &&
      list != null &&
      list.length === 0 &&
      !(Number.isFinite(count) && count > 0);
  } catch (error) {
    Logger.log("Awaiting outcome check failed, opening Home:", error);
  }

  if (nothingPending) {
    showToast(
      i18n.t("allOutcomesMarkedTitle"),
      i18n.t("allOutcomesMarked"),
      "info",
    );
    if (!fromInAppList) resetToDashboardHome();
    return;
  }
  requestAwaitingOutcomeScroll();
  resetToDashboardHome();
}

/**
 * Navigate based on notification data (push payload or API notification item).
 * Used by ExpoNotificationHandler (push tap), Notifications screen (list item tap),
 * and pendingNotificationNavigation (cold start after splash).
 * - type "message" + model_id + sender → chatBox
 * - type "appointment" + model_id → bookingDetailsById
 * - type "appointment_outcomes" → Home, scrolled to "Needs your attention" (model_id = business id);
 *   nothing pending any more → "already marked" message, stays on the list
 * - type "appointment_checkout" + subType appointment_checkout_failed → bookingNow (if business_id) or notification list — never appointment details
 * - type "ai_memory" → Profile → AI Tools → Memories (panel: back first, then chain)
 * - type "airequest" + job_id → aiRequests, then aiResults for that job
 * - type "reel_generation" + reel_id (business) → aiResults for that Shotstack reel
 * - type "auto_reel" + auto_reel_id (business/staff) → autoReel (ready: preview + publish draft; failed: error + retry;
 *   review: video design — the user checks the AI's picks and builds the reel)
 * - type "manageSubscriptionList" → no navigation (Stripe Connect Setup Complete; informational only)
 * - type "customer_subscription" | "subscription" + customer_id (business role; a customer's membership) →
 *   businessCustomerDetail (older customer_subscription rows: model_id = customer id)
 * - type "subscription" (customer role) → Profile → Customer subscriptions
 * - type "subscription" without customer_id (business role; own plan) → Profile → Subscription
 * - type "availability" (staff) → Profile → Staff availability
 * - type "availability" (business) → Profile → Business setup availability
 * - type "affiliation" (host) → Profile → Affiliation requests
 * - type "affiliation" (solo) → Profile → Edit profile
 * - type "business" | "service" + model_id (customer role) → businessDetail
 * - type "follow" + sub_type follow_new_reel → reelsFeed; else → businessDetail
 * - type "business_follower" → follower's businessCustomerDetail (else Followers list)
 * - type "business_reel" + comment → reelsFeed+comments; booking → appointment; likes → reelStats;
 *   weekly reminder → Home + "Create a Reel" sheet (same as + → Create Reel)
 * - type "order" + order_id / model_id (customer role) → shop order screen (every order_* subType)
 * - type "order" + order_id / model_id (business role: return policy seller pushes) → owner order screen
 * - type "business_order" (owner: new paid order / refunds / refund requests) → owner order screen
 * - type "business_product" (owner: low / out of stock / product_moderated) → edit product; products list if deleted
 * - type "business_job" (owner: new job application) → that post's manage screen with its applicants
 * - type "job_application" (applicant, customer mode: shortlisted / hired / not selected) → My job applications
 * - type "master_class" (pro, business mode; master_class_id / model_id = class) → Master Classes class detail;
 *   subType master_class_listing_ending → renew payment screen
 * - type "class_enrollment" (student, customer mode; model_id = enrollment) → My classes enrollment screen
 * - type "reward" + sub_type invite_reward_earned (customer mode; model_id = invite id) → Reward balance + history
 * - type "rank" (customer; push has no mode → customer): points_earned → Points history; rank_declined →
 *   My Rank + application history; rank_approved → My Rank + "You're now…" popup; other rank_* → My Rank
 * - type "shared_reel": pro (business owner) received / reminder → Customer Submissions (pending);
 *   member (customer) accepted + reel_id → reelsFeed (no reel_id → My Reels "Sent"); declined / expired → My Reels "Sent"
 * - type "challenge" (business owner only; mode business): challenge_winner / challenge_category_cancelled →
 *   challenges/[challenge_cycle_id] (no id → challenges/pro); challenge_invitation / challenge_entry_closed / other → challenges/pro
 * - type "affiliate": pro (business owner) affiliate_application_received → Affiliate Applications (pending);
 *   affiliate (customer) application approved / declined → affiliate/promotions; commission_* → affiliate/commissions;
 *   payout_* → affiliate/payouts. Push without mode: member side → customer, received → business
 * - type "product" (website /open?type=product&model_id&ref; customer): ref = affiliate code → click reported
 *   (errors ignored) → marketplace product; guest → ref kept for after sign-in, product opens
 * - type "affiliate_payouts" (Stripe onboarding return /open link; customer) → affiliate/payouts (refetch signal)
 * - type "moderation" (push: subType only): warning / posting_suspended / reel_muted / reel_unmuted /
 *   copyright_strike(_reversed) + reel_id → reelsFeed (404 → stay);
 *   account_suspended / account_banned → sign out if still signed in; restored → nothing
 * - type "staff_removed" (removed from a team; model_id = old business, never opened): signed out → sign-in as
 *   business; old staff session still held → sign out → sign-in; business not set up → completeProfile; no plan → plan picker
 * - type "staff_paused" | "staff_restored" (staff; business moved to Solo / back to Business) → refetch status → Home
 * - type "subscription" events (promotion removed/ended, plan change scheduled) → Profile → Subscription (refetches on focus)
 * - type "stripe_connect_reminder" (owner, not connected yet) → Stripe Connect setup modal; already connected → nothing
 * - type "stripe_connect_action_required" (owner, Stripe needs more details) → Stripe Connect onboarding screen (no local status check)
 * - otherwise → notification screen (unless options.skipNotificationScreen is true, e.g. when already on that screen)
 */
const AI_MEMORY_CHAIN_STEP_MS = 15;
const AI_MEMORY_BACK_DELAY_MS = 50;

const AFFILIATION_REQUESTS_PATH =
  "/(main)/dashboard/(account)/(businessProfileSettings)/affiliationRequests";
const EDIT_PROFILE_PATH =
  "/(main)/dashboard/(account)/(profile)/editProfile";
const STAFF_AVAILABILITY_PATH =
  "/(main)/dashboard/(account)/staffAvailability";
const BUSINESS_AVAILABILITY_PATH =
  "/(main)/dashboard/(account)/(businessProfileSettings)/setupAvailability";
const AFFILIATE_APPLICATIONS_PATH =
  "/(main)/dashboard/(account)/(businessProfileSettings)/affiliateApplications";
const AFFILIATE_PROMOTIONS_PATH = "/(main)/affiliate/promotions";
const AFFILIATE_PROMOTION_PATH = "/(main)/affiliate/promotion";
const AFFILIATE_COMMISSIONS_PATH = "/(main)/affiliate/commissions";
const AFFILIATE_PAYOUTS_PATH = "/(main)/affiliate/payouts";

function navigateToAiMemoriesViaProfileAndTools(router: Router): void {
  router.push("/(main)/dashboard/(account)");
  setTimeout(() => {
    router.push({
      pathname: "/(main)/aiTools/toolList",
      params: { mode: "aiTools" },
    });
    setTimeout(() => {
      router.push("/(main)/aiMemories");
    }, AI_MEMORY_CHAIN_STEP_MS);
  }, AI_MEMORY_CHAIN_STEP_MS);
}

/** Profile tab first, then nested destination (back stack matches in-app path). */
function navigateViaProfile(router: Router, path: string): void {
  router.push("/(main)/dashboard/(account)");
  setTimeout(() => {
    router.push(path as any);
  }, AI_MEMORY_CHAIN_STEP_MS);
}

function navigateViaProfileFromNotification(
  router: Router,
  path: string,
  fromInAppList?: boolean,
): void {
  if (fromInAppList) {
    if (router.canGoBack()) {
      router.back();
    }
    setTimeout(() => {
      navigateViaProfile(router, path);
    }, AI_MEMORY_BACK_DELAY_MS);
    return;
  }
  navigateViaProfile(router, path);
}

function navigateFromNotificationList(
  router: Router,
  path: string,
  fromInAppList?: boolean,
): void {
  // Fallback to the list itself while already on it — stay put
  if (fromInAppList && path === "/(main)/notification") return;
  if (fromInAppList) {
    if (router.canGoBack()) {
      router.back();
    }
    setTimeout(() => {
      router.push(path as any);
    }, AI_MEMORY_BACK_DELAY_MS);
    return;
  }
  router.push(path as any);
}

const PRODUCTS_PATH =
  "/(main)/dashboard/(account)/(businessProfileSettings)/products";

async function openProductForRestock(router: Router, productId: number) {
  try {
    const product = await fetchProductById(productId);
    const inStore = store
      .getState()
      .inventory.products.some((p) => p.id === product.id);
    store.dispatch(inStore ? updateProduct(product) : addProduct(product));
    router.push({
      pathname:
        "/(main)/dashboard/(account)/(businessProfileSettings)/editProduct" as any,
      params: { id: product.id },
    });
  } catch (error) {
    // Deleted since the alert (404) or offline — the list reloads itself
    Logger.error("Failed to open product from notification:", error);
    router.push(PRODUCTS_PATH as any);
  }
}

async function openLastMinuteDeal(
  router: Router,
  slotOfferId: number | null,
  businessId: number | null,
) {
  if (slotOfferId != null) {
    try {
      const deal = await fetchSlotOfferDetail(slotOfferId);
      if (deal) {
        router.push({
          pathname: "/(main)/slotOfferDetail",
          params: { id: String(slotOfferId) },
        } as any);
        Logger.log(
          "------>navigateFromNotificationData (follow_last_minute_opening) -> slotOfferDetail",
          { slot_offer_id: slotOfferId },
        );
        return;
      }
    } catch {
      // deal may have been removed or expired
    }
  }
  if (businessId != null) {
    openBusinessProfile(router, businessId);
    Logger.log(
      "------>navigateFromNotificationData (follow_last_minute_opening) deal gone -> businessDetail",
      { business_id: businessId },
    );
  }
}

/**
 * Signed out after being removed from a team: open sign-in as a business. After
 * sign-in the unfinished-business prompt (OnboardingHandler) opens business setup.
 */
export function openSignInAfterStaffRemoval(router: Router): void {
  store.dispatch(setRole("business"));
  router.push(`/(main)/${MAIN_ROUTES.SOCIAL_LOGIN}` as any);
}

/**
 * `staff_removed`: the account is now a business that isn't set up yet.
 * - still holding the old staff session (token already revoked) → sign out → sign-in
 * - business setup not finished → business setup at its next step
 * - set up but no plan yet → plan picker
 */
async function openSetupAfterStaffRemoval(
  router: Router,
  fromInAppList?: boolean,
): Promise<void> {
  const user = store.getState().user;
  if (!user.accessToken) {
    openSignInAfterStaffRemoval(router);
    return;
  }
  const accountRole = getAccountRole(user);
  if (accountRole === "staff") {
    await signOutRemovedStaff();
    setTimeout(() => {
      openSignInAfterStaffRemoval(router);
    }, AI_MEMORY_BACK_DELAY_MS);
    return;
  }
  const { businessStatus } = user;
  // Status still loading: OnboardingHandler / plans auto-open take over once it lands
  if (accountRole !== "business" || !businessStatus) return;

  const go = () => {
    if (!businessStatus.onboarding_completed) {
      store.dispatch(setCurrentStep(businessStatus.next_step || 1));
      router.push(`/(main)/${MAIN_ROUTES.COMPLETE_PROFILE}` as any);
    } else if (businessStatus.has_subscription === false) {
      store.dispatch(setBusinessPlansModalVisible(true));
    }
  };
  if (fromInAppList) {
    if (router.canGoBack()) {
      router.back();
    }
    setTimeout(go, AI_MEMORY_BACK_DELAY_MS);
    return;
  }
  go();
}

/** Side a push belongs to when it carries no `mode` (null = navigate as-is). */
function defaultPushMode(data: NotificationNavigationData): UserMode | null {
  if (data.type === "rank") return normalizeUserMode("customer");
  if (data.type === "affiliate") {
    return normalizeUserMode(
      getNotificationSubType(data) === "affiliate_application_received"
        ? "business"
        : "customer",
    );
  }
  return null;
}

/** Affiliate side (customer): the screen for an affiliate sub_type, or null. */
function affiliateMemberPath(subType: string | null): string | null {
  if (!subType) return null;
  if (subType.startsWith("affiliate_application_")) {
    return AFFILIATE_PROMOTIONS_PATH;
  }
  if (subType.startsWith("commission_")) return AFFILIATE_COMMISSIONS_PATH;
  if (subType.startsWith("payout_")) return AFFILIATE_PAYOUTS_PATH;
  return null;
}

/**
 * Website /open?type=product&model_id&ref: report the affiliate click first
 * (signed in; errors ignored, the product still opens), then the product.
 * Guests keep the code for after sign-in (the click only counts signed in).
 */
async function openProductFromLink(
  router: Router,
  productId: number | null,
  ref: unknown,
): Promise<void> {
  const code = normalizeAffiliateLinkCode(ref);
  const { isGuest, accessToken } = store.getState().user;
  let targetId = productId;
  if (code && !isGuest && accessToken) {
    try {
      const result = await reportAffiliateClick(code);
      targetId = targetId ?? result.product_id;
    } catch (error) {
      Logger.warn("Affiliate click (open link) failed:", error);
    }
  } else if (code) {
    savePendingAffiliateCode(code, { skipGuestPrompt: productId != null });
    // No product to show: the guest gets the sign-in popup instead
    if (productId == null) {
      openPendingAffiliateLink();
      return;
    }
  }
  if (targetId == null) return;
  router.push({
    pathname: "/(main)/marketplace/product",
    params: { productId: String(targetId) },
  } as any);
  Logger.log("------>navigateFromNotificationData (product) -> marketplace/product", {
    product_id: targetId,
    ref: code,
  });
}

/** Let the dashboard remount for the new mode before pushing the target screen */
const MODE_SWITCH_NAVIGATION_DELAY_MS = 150;

/**
 * Push tap (background or cold start). The payload's `mode` says which side the
 * alert belongs to; when it isn't the active mode, switch first so the target
 * opens on the right side (e.g. a customer booking alert while in business mode).
 * `mode` missing/null (older or mode-neutral alerts) → navigate as-is.
 */
export async function navigateFromPushNotification(
  router: Router,
  data: NotificationNavigationData | undefined,
  options?: {
    onModeSwitched?: (mode: UserMode) => void;
    /** Unknown type → stay put instead of opening the notification list */
    skipNotificationScreen?: boolean;
  },
): Promise<void> {
  if (!data?.type) return;
  const navOptions = options?.skipNotificationScreen
    ? { skipNotificationScreen: true }
    : undefined;

  // Already signed out by the server — no mode switch (it needs a token)
  if (
    SIGNED_OUT_SUB_TYPES.includes(getNotificationSubType(data) ?? "") ||
    isStaffRemovedNotification(data)
  ) {
    navigateFromNotificationData(router, data, navOptions);
    return;
  }

  // Rank pushes carry no mode; they are always about the customer side.
  // Affiliate pushes send one, but fall back to their side if it is missing
  const targetMode =
    normalizeUserMode(data.mode) ?? defaultPushMode(data);
  let user = store.getState().user;
  const isSignedIn = !!user.accessToken && !user.isGuest;

  // Switch flag not stored yet (it starts false: old install, details not
  // loaded on cold start) — ask the server before deciding
  if (
    targetMode &&
    isSignedIn &&
    !user.can_switch_mode &&
    getAccountRole(user) !== "customer"
  ) {
    try {
      const response = await getUserMode();
      if (response?.data) {
        store.dispatch(setCanSwitchMode(response.data.can_switch === true));
        await store.dispatch(syncModeFromServer(response.data));
        user = store.getState().user;
      }
    } catch (error) {
      Logger.warn("Push mode check failed:", error);
    }
  }

  const currentMode: UserMode = user.active_mode ?? "business";

  // Not the local menu gate (canUseModeSwitch): the server answers
  // onboarding_incomplete itself, and businessStatus may not be loaded yet
  const canSwitch = user.can_switch_mode === true && isSignedIn;

  if (targetMode && targetMode !== currentMode && canSwitch) {
    try {
      await store.dispatch(switchActiveMode(targetMode)).unwrap();
      Logger.log("------>navigateFromPushNotification switched mode", {
        from: currentMode,
        to: targetMode,
      });
      options?.onModeSwitched?.(targetMode);
      resetToDashboardHome();
      InteractionManager.runAfterInteractions(() => {
        setTimeout(() => {
          navigateFromNotificationData(router, data, navOptions);
        }, MODE_SWITCH_NAVIGATION_DELAY_MS);
      });
      return;
    } catch (error) {
      // The target belongs to the other side and would not load here — stay
      // put and show why. No-internet already showed its own toast.
      Logger.error("Push mode switch failed:", error);
      const failure = error as SwitchActiveModeError | undefined;
      if (!failure?.isNoInternet) {
        // i18n may not be ready on cold start, and the server message may be empty
        const title = i18n.isInitialized
          ? i18n.t("modeSwitchFailed")
          : "Couldn't switch mode. Please try again.";
        showToast(title, failure?.message || "", "error");
      }
      return;
    }
  }

  navigateFromNotificationData(router, data, navOptions);
}

export function navigateFromNotificationData(
  router: Router,
  data: NotificationNavigationData | undefined,
  options?: { skipNotificationScreen?: boolean; fromInAppList?: boolean },
): void {
  if (!data || !data?.type) return;
  Logger.log("------>navigateFromNotificationData", data);

  const type = data.type as string | undefined;
  const subType = getNotificationSubType(data);

  if (type === "moderation") {
    if (SIGNED_OUT_SUB_TYPES.includes(subType ?? "")) {
      // The server deleted the token; if this device still holds it, sign
      // out now (no API call) and land on the sign-in screen.
      if (store.getState().user.accessToken) {
        void signOutSuspendedAccount();
      }
      return;
    }
    const reelId = pickNumber(data, "reel_id");
    if (MODERATED_REEL_SUB_TYPES.includes(subType ?? "") && reelId != null) {
      openReelPlayer(router, reelId);
    }
    // posting_restored / account_restored: nothing to open (row is marked read)
    return;
  }

  // FreshPass Gives Back goal reached → Home, where the banner now shows
  // the unlocked "Recommend a Family" button
  if (type === "gives_back_unlocked") {
    clearGivesBackBannerCache();
    resetToDashboardHome();
    return;
  }

  if (isStaffRemovedNotification(data)) {
    // model_id / business_id is the OLD business — never open it
    void openSetupAfterStaffRemoval(router, options?.fromInAppList);
    return;
  }

  if (type === "stripe_connect_reminder") {
    const { userRole, businessStatus } = store.getState().user;
    if (
      userRole === "business" &&
      !isStripeOnboardingCompleted(businessStatus)
    ) {
      store.dispatch(setStripeConnectModalVisible(true));
    }
    Logger.log(
      "------>navigateFromNotificationData (stripe_connect_reminder) -> Stripe Connect modal",
    );
    return;
  }

  if (type === "stripe_connect_action_required") {
    // Local status may still say "completed" — the push is the newer truth
    if (store.getState().user.userRole === "business") {
      router.push("/(main)/stripeConnectOnboarding" as any);
    }
    Logger.log(
      "------>navigateFromNotificationData (stripe_connect_action_required) -> Stripe Connect onboarding",
    );
    return;
  }

  if (type === "update_location") {
    navigateFromNotificationList(
      router,
      "/(main)/dashboard/(account)/(businessProfileSettings)/location",
      options?.fromInAppList,
    );
    return;
  }

  if (type === "affiliation") {
    const hostSubTypes: NotificationSubType[] = [
      "affiliation_request",
      "affiliation_request_cancelled",
    ];
    const soloSubTypes: NotificationSubType[] = [
      "affiliation_request_sent",
      "affiliation_approved",
      "affiliation_rejected",
    ];
    const currentUser = store.getState().user;
    const notificationSoloUserId =
      typeof data.solo_user_id === "number" ? data.solo_user_id : null;
    const isSolo =
      notificationSoloUserId === currentUser.id ||
      currentUser.businessStatus?.subscription_is_single === true;

    const goToAffiliationRequests =
      hostSubTypes.includes(subType as NotificationSubType) ||
      (subType === "affiliation_removed" && !isSolo);

    if (goToAffiliationRequests) {
      navigateViaProfileFromNotification(
        router,
        AFFILIATION_REQUESTS_PATH,
        options?.fromInAppList,
      );
      Logger.log(
        "------>navigateFromNotificationData (affiliation) -> account -> affiliationRequests",
        {
          subType,
          fromInAppList: options?.fromInAppList ?? false,
        },
      );
      return;
    }

    const goToEditProfile =
      soloSubTypes.includes(subType as NotificationSubType) ||
      subType === "affiliation_removed";

    if (goToEditProfile) {
      navigateViaProfileFromNotification(
        router,
        EDIT_PROFILE_PATH,
        options?.fromInAppList,
      );
      Logger.log(
        "------>navigateFromNotificationData (affiliation) -> account -> editProfile",
        {
          subType,
          fromInAppList: options?.fromInAppList ?? false,
        },
      );
      return;
    }

    navigateFromNotificationList(
      router,
      "/(main)/notification",
      options?.fromInAppList,
    );
    return;
  }

  if (type === "message") {
    const modelId = data.model_id as number | undefined;
    const sender = data.sender as
      | { id: number; name?: string; profile_image_url?: string | null }
      | undefined;
    if (modelId != null && sender != null) {
      const chatItem = {
        id: String(modelId),
        name: sender.name ?? "-----",
        image: sender.profile_image_url ?? "",
      };
      router.push({
        pathname: "/(main)/chatBox",
        params: { id: String(modelId), chatItem: JSON.stringify(chatItem) },
      });
      Logger.log("------>navigateFromNotificationData (message) -> chatBox", {
        id: modelId,
        chatItem,
      });
      return;
    }
  }

  // Summary of several finished appointments — model_id is the BUSINESS id, not
  // an appointment. Open Home and scroll to "Needs your attention".
  if (type === "appointment_outcomes") {
    void openAwaitingOutcomes(options?.fromInAppList);
    Logger.log(
      "------>navigateFromNotificationData (appointment_outcomes) -> home (awaiting outcome)",
      { subType, count: data.count },
    );
    return;
  }

  // Pay-now checkout failed after payment — no appointment exists. Do NOT open
  // appointment details. Prefer business booking screen when business_id is present.
  if (type === "appointment_checkout") {
    if (subType === "appointment_checkout_failed") {
      const businessId = pickNumber(data, "business_id");
      if (businessId != null) {
        router.push({
          pathname: "/(main)/bookingNow",
          params: { business_id: String(businessId) },
        });
        Logger.log(
          "------>navigateFromNotificationData (appointment_checkout_failed) -> bookingNow",
          { business_id: businessId, checkoutId: data.model_id },
        );
        return;
      }
      navigateFromNotificationList(
        router,
        "/(main)/notification",
        options?.fromInAppList,
      );
      Logger.log(
        "------>navigateFromNotificationData (appointment_checkout_failed) -> notification list",
        { checkoutId: data.model_id },
      );
      return;
    }

    navigateFromNotificationList(
      router,
      "/(main)/notification",
      options?.fromInAppList,
    );
    return;
  }

  if (type === "appointment") {
    // A walk-in waits for this pro → Calendar, Checked-in list on Specific
    // Pro, refreshed (check-in guide §11).
    if (
      subType === "walk_in_waiting" ||
      data.action === "open_checked_in_list"
    ) {
      requestOpenCheckedInList();
      resetToRoute("/(main)/dashboard/(calendar)" as any);
      Logger.log("------>navigateFromNotificationData -> checked-in list", {
        appointmentId: data.model_id,
      });
      return;
    }
    const modelId = pickNumber(data, "model_id", "appointment_id") ?? undefined;
    if (modelId != null) {
      // One completion alert → View & Pay (pay, tip, review in one place).
      // Old payment / tip / review requests still sit in notification lists
      // and go there too. Business / staff never get View & Pay.
      const isCustomer = store.getState().user.userRole === "customer";
      const opensViewAndPay =
        data.action === "view_and_pay" ||
        subType === "appointment_completed" ||
        subType === "payment_request" ||
        subType === "tip_request" ||
        subType === "review_request";
      if (isCustomer && opensViewAndPay) {
        router.push({
          pathname: "/(main)/viewAndPay" as any,
          params: {
            appointmentId: String(modelId),
            ...(subType === "review_request" ? { step: "review" } : {}),
          },
        });
        Logger.log("------>navigateFromNotificationData -> viewAndPay", {
          appointmentId: modelId,
          subType,
          action: data.action,
        });
        return;
      }

      switch (subType) {
        case "review_request":
          router.push({
            pathname: "/(main)/bookingDetailsById",
            params: { bookingId: String(modelId), openReview: "1" },
          });
          Logger.log(
            "------>navigateFromNotificationData (review_request) -> bookingDetailsById",
            { bookingId: modelId },
          );
          return;

        case "tip_request":
          router.push({
            pathname: "/(main)/bookingDetailsById",
            params: { bookingId: String(modelId) },
          });
          Logger.log(
            "------>navigateFromNotificationData (tip_request) -> bookingDetailsById",
            { bookingId: modelId },
          );
          return;

        case "payment_request":
          router.push({
            pathname: "/(main)/bookingDetailsById",
            params: { bookingId: String(modelId), openPay: "1" },
          });
          Logger.log(
            "------>navigateFromNotificationData (payment_request) -> bookingDetailsById",
            { bookingId: modelId },
          );
          return;

        case "appointment_outcome_needed":
          router.push({
            pathname: "/(main)/bookingDetailsById",
            params: {
              bookingId: String(modelId),
              openOutcome: "1",
            },
          });
          Logger.log(
            "------>navigateFromNotificationData (appointment_outcome_needed) -> bookingDetailsById",
            { bookingId: modelId },
          );
          return;

        default:
          router.push({
            pathname: "/(main)/bookingDetailsById",
            params: { bookingId: String(modelId) },
          });
          Logger.log(
            "------>navigateFromNotificationData (appointment) -> bookingDetailsById",
            { bookingId: modelId, subType },
          );
          return;
      }
    }
  }

  // Product order updates (shipped, shipping details, ready for pickup,
  // picked up, cancelled, return approved / received, refund declined /
  // reviewed) — customer: their order screen. Return policy pushes also use
  // type "order" for the seller (return requested, problem reported, return
  // shipped, escalated, reviewed, refund failed) — business mode: the owner's
  // order screen (data.mode already switched the side above)
  if (type === "order") {
    const orderId = pickNumber(data, "order_id", "model_id");
    const userRole = store.getState().user.userRole;
    if (orderId != null && userRole === "customer") {
      router.push({
        pathname: "/(main)/shop/orderDetail" as any,
        params: { orderId: String(orderId) },
      });
      Logger.log("------>navigateFromNotificationData (order) -> shop/orderDetail", {
        order_id: orderId,
        subType,
      });
      return;
    }
    if (orderId != null && userRole === "business") {
      router.push({
        pathname:
          "/(main)/dashboard/(account)/(businessProfileSettings)/orderDetail" as any,
        params: { id: String(orderId) },
      });
      Logger.log(
        "------>navigateFromNotificationData (order, business mode) -> owner orderDetail",
        { order_id: orderId, subType },
      );
      return;
    }
  }

  if (type === "ai_memory") {
    if (options?.fromInAppList) {
      if (router.canGoBack()) {
        router.back();
      }
      setTimeout(() => {
        navigateToAiMemoriesViaProfileAndTools(router);
      }, AI_MEMORY_BACK_DELAY_MS);
    } else {
      navigateToAiMemoriesViaProfileAndTools(router);
    }
    Logger.log(
      "------>navigateFromNotificationData (ai_memory) -> account -> toolList -> aiMemories",
      { fromInAppList: options?.fromInAppList ?? false },
    );
    return;
  }

  if (type === "airequest") {
    const jobId = data.job_id as string | undefined;
    if (jobId) {
       
        router.push({
          pathname: "/aiResults",
          params: { jobId, fromNotification: "1" },
        });
     
      Logger.log(
        "------>navigateFromNotificationData (airequest) -> aiRequests -> aiResults",
        { jobId },
      );
      return;
    }
  }

  // Shotstack template reel finished (business only) → AI Result (same as airequest)
  if (type === "reel_generation") {
    const userRole = store.getState().user.userRole;
    const reelId = pickNumber(data, "reel_id", "model_id");
    const status =
      typeof data.status === "string" ? data.status.toLowerCase() : "";

    if ((userRole !== "business" && userRole !== "staff") || reelId == null) {
      Logger.log(
        "------>navigateFromNotificationData (reel_generation) -> skipped",
        { userRole, reelId },
      );
      return;
    }

    router.push({
      pathname: "/aiResults",
      params: { reelId: String(reelId), fromNotification: "1" },
    });
    Logger.log(
      "------>navigateFromNotificationData (reel_generation) -> aiResults",
      { reel_id: reelId, status },
    );
    return;
  }

  // AI Auto Reel finished (ready / failed) or waiting for review (video
  // designs) — separate from reel_generation
  if (type === "auto_reel") {
    const userRole = store.getState().user.userRole;
    const autoReelId = pickNumber(data, "auto_reel_id", "model_id");
    const reelId = pickNumber(data, "reel_id");
    const status =
      typeof data.status === "string" ? data.status.toLowerCase() : "";

    if (
      (userRole !== "business" && userRole !== "staff") ||
      (autoReelId == null && reelId == null)
    ) {
      Logger.log("------>navigateFromNotificationData (auto_reel) -> skipped", {
        userRole,
        autoReelId,
        reelId,
      });
      return;
    }

    if (autoReelId != null) {
      router.push({
        pathname: "/(main)/autoReel" as any,
        params: { autoReelId: String(autoReelId) },
      });
    } else {
      router.push({
        pathname: "/(main)/publishReel" as any,
        params: { reelId: String(reelId) },
      });
    }
    Logger.log("------>navigateFromNotificationData (auto_reel) -> autoReel", {
      auto_reel_id: autoReelId,
      reel_id: reelId,
      status,
    });
    return;
  }

  // New / updated template from admin → open that template. template_kind
  // matters: Photo Reel and AI auto reel templates have separate ids. Both
  // screens fall back to their template list when the template is gone.
  if (type === "reel_template") {
    const userRole = store.getState().user.userRole;
    const templateId = pickNumber(data, "template_id", "model_id");

    if ((userRole !== "business" && userRole !== "staff") || templateId == null) {
      Logger.log(
        "------>navigateFromNotificationData (reel_template) -> skipped",
        { userRole, templateId },
      );
      return;
    }

    const isAutoReel = data.template_kind === "auto_reel";
    router.push({
      pathname: (isAutoReel
        ? "/(main)/reelTemplates"
        : "/(main)/templateReels") as any,
      params: { templateId: String(templateId) },
    });
    Logger.log(
      `------>navigateFromNotificationData (reel_template) -> ${
        isAutoReel ? "reelTemplates" : "templateReels"
      }`,
      { template_id: templateId, template_kind: data.template_kind },
    );
    return;
  }

  if (type === "business" || type === "service") {
    const modelId = data.model_id as number | undefined;
    const userRole = store.getState().user.userRole;
    if (userRole === "customer" && modelId != null) {
      router.push({
        pathname: "/(main)/businessDetail",
        params: { business_id: String(modelId) },
      });
      Logger.log(
        `------>navigateFromNotificationData (${type}) -> businessDetail`,
        { business_id: modelId },
      );
      return;
    }
  }

  // Stripe Connect Setup Complete — informational only; do not navigate
  if (type === "manageSubscriptionList") {
    Logger.log(
      "------>navigateFromNotificationData (manageSubscriptionList) -> skipped (no navigation)",
    );
    return;
  }

  // A customer's membership (new / canceled / ended / refunded / paused) → that
  // customer. customer_id is only sent for customers' memberships, never for the
  // owner's own plan. Older "New subscriber" rows (customer_subscription) carry
  // the customer in model_id; other older rows fall through to Subscription.
  // Plain push so back returns to the notification list.
  if (type === "customer_subscription" || type === "subscription") {
    const customerId =
      pickNumber(data, "customer_id") ??
      (type === "customer_subscription" ? pickNumber(data, "model_id") : null);
    if (
      customerId != null &&
      store.getState().user.userRole === "business"
    ) {
      router.push({
        pathname: "/(main)/businessCustomerDetail",
        params: { id: String(customerId) },
      } as any);
      Logger.log(
        `------>navigateFromNotificationData (${type}) -> businessCustomerDetail`,
        { customer_id: customerId, event: data.event },
      );
      return;
    }
  }

  if (type === "subscription") {
    const userRole = store.getState().user.userRole;
    const event = (data as Record<string, unknown>).event as
      | string
      | undefined;
    const isPaymentFailed = event === "subscription_payment_failed";

    const subscriptionPath =
      isPaymentFailed && userRole === "customer"
        ? "/(main)/paymentMethods"
        : userRole === "business"
          ? "/(main)/dashboard/(account)/subscription"
          : userRole === "customer"
            ? "/(main)/dashboard/(account)/subscriptionCustomer"
            : null;

    if (subscriptionPath) {
      const navigateToSubscriptions = () => {
        router.push("/(main)/dashboard/(account)");
        setTimeout(() => {
          router.push(subscriptionPath);
        }, AI_MEMORY_CHAIN_STEP_MS);
      };

      if (options?.fromInAppList) {
        // Plain push of the main-stack copy so back returns to the list
        // (client 11-23: back from Payment received went to Profile menu)
        const listPath =
          subscriptionPath === "/(main)/dashboard/(account)/subscription"
            ? "/(main)/businessSubscription"
            : subscriptionPath ===
                "/(main)/dashboard/(account)/subscriptionCustomer"
              ? "/(main)/customerSubscription"
              : subscriptionPath;
        router.push(listPath as any);
      } else {
        navigateToSubscriptions();
      }

      Logger.log(
        `------>navigateFromNotificationData (subscription) -> account -> ${
          subscriptionPath.split("/").pop()
        }`,
        {
          model_id: data.model_id,
          event,
          userRole,
          fromInAppList: options?.fromInAppList ?? false,
        },
      );
      return;
    }
  }

  // Staff: re-read status (is_paused) and show home, where the paused card lives
  if (type && STAFF_PAUSE_TYPES.includes(type)) {
    void store.dispatch(fetchUserStatus({ showError: false }));
    resetToDashboardHome();
    Logger.log(`------>navigateFromNotificationData (${type}) -> home`);
    return;
  }

  if (type === "availability") {
    const userRole = store.getState().user.userRole;
    const availabilityPath =
      userRole === "staff"
        ? STAFF_AVAILABILITY_PATH
        : userRole === "business"
          ? BUSINESS_AVAILABILITY_PATH
          : null;

    if (availabilityPath) {
      navigateViaProfileFromNotification(
        router,
        availabilityPath,
        options?.fromInAppList,
      );
      Logger.log(
        `------>navigateFromNotificationData (availability) -> account -> ${
          userRole === "staff" ? "staffAvailability" : "setupAvailability"
        }`,
        {
          subType,
          userRole,
          fromInAppList: options?.fromInAppList ?? false,
        },
      );
      return;
    }
  }

  // R-16 · Follow notifications (customer following a business)
  if (type === "follow") {
    const businessId = pickNumber(data, "business_id", "model_id");
    const reelId = pickNumber(data, "reel_id");

    if (subType === "follow_new_reel" && reelId != null) {
      openReelPlayer(router, reelId);
      Logger.log(
        "------>navigateFromNotificationData (follow_new_reel) -> reelsFeed",
        { reel_id: reelId },
      );
      return;
    }

    if (subType === "follow_last_minute_opening") {
      const slotOfferId = pickNumber(data, "slot_offer_id");
      void openLastMinuteDeal(router, slotOfferId, businessId);
      return;
    }

    if (subType === "follow_new_membership" && businessId != null) {
      openBusinessProfile(router, businessId, { scrollTo: "memberships" });
      Logger.log(
        "------>navigateFromNotificationData (follow_new_membership) -> businessDetail memberships",
        { business_id: businessId },
      );
      return;
    }

    // follow_new_service + unknown follow subtypes → business profile
    if (businessId != null) {
      openBusinessProfile(router, businessId);
      Logger.log(
        `------>navigateFromNotificationData (follow/${subType ?? "unknown"}) -> businessDetail`,
        { business_id: businessId },
      );
      return;
    }
  }

  // R-23 · New follower alert for the business owner → that follower's detail
  // (client 11-23), else the Followers list. Both sit on the main stack so
  // back returns to the notification list.
  if (type === "business_follower") {
    // Backend 11-23: data.follower_id + sender = the follower
    const followerId =
      pickNumber(data, "follower_id") ??
      (data.sender?.id != null ? Number(data.sender.id) : null);
    if (followerId != null && Number.isFinite(followerId)) {
      router.push({
        pathname: "/(main)/businessCustomerDetail",
        params: { id: String(followerId) },
      } as any);
    } else {
      router.push("/(main)/businessFollowers" as any);
    }
    Logger.log(
      "------>navigateFromNotificationData (business_new_follower) -> follower",
      { followerId },
    );
    return;
  }

  // Owner: new paid order, a refund, or a customer's cancellation / refund
  // request (requested, escalated, reviewed, failed) — all open the order
  if (type === "business_order") {
    const orderId = pickNumber(data, "order_id", "model_id");
    if (orderId != null) {
      router.push({
        pathname:
          "/(main)/dashboard/(account)/(businessProfileSettings)/orderDetail" as any,
        params: { id: String(orderId) },
      });
      return;
    }
  }

  // Applicant: the owner shortlisted / hired / didn't select them (guide
  // 12-09). Their applications list shows the status and has Message.
  if (type === "job_application") {
    router.push("/(main)/jobs/myApplications" as any);
    Logger.log(
      "------>navigateFromNotificationData (job_application) -> myApplications",
      { application_id: data.application_id, subType },
    );
    return;
  }

  // Owner: someone applied. The post's screen lists the applicant with their
  // answers and a Message button (the chat needs a name the payload lacks).
  if (type === "business_job") {
    const jobPostId = pickNumber(data, "job_post_id");
    if (jobPostId != null) {
      router.push({
        pathname:
          "/(main)/dashboard/(account)/(businessProfileSettings)/jobPostDetail" as any,
        params: { id: String(jobPostId) },
      });
      Logger.log(
        "------>navigateFromNotificationData (business_job) -> jobPostDetail",
        { job_post_id: jobPostId, application_id: data.application_id },
      );
      return;
    }
    router.push(
      "/(main)/dashboard/(account)/(businessProfileSettings)/jobPosts" as any,
    );
    return;
  }

  // Pro (business mode): class published / listing ending or ended / new
  // enrollment / student cancelled / moderated / refund failed → the class.
  // The 3-day "listing ends soon" reminder opens the renew screen instead.
  if (type === "master_class") {
    const classId = pickNumber(data, "master_class_id", "model_id");
    const userRole = store.getState().user.userRole;
    if (classId != null && userRole === "business") {
      if (subType === "master_class_listing_ending") {
        router.push({
          pathname: "/(main)/masterClasses/publish" as any,
          params: { id: String(classId), mode: "renew" },
        });
      } else {
        router.push({
          pathname: "/(main)/masterClasses/detail" as any,
          params: { id: String(classId) },
        });
      }
      Logger.log("------>navigateFromNotificationData (master_class)", {
        master_class_id: classId,
        subType,
      });
      return;
    }
  }

  // Student (customer mode): confirmed / rescheduled / cancelled / refunded /
  // 24 h reminder → that enrollment (model_id is the enrollment id)
  if (type === "class_enrollment") {
    const enrollmentId = pickNumber(
      data,
      "model_id",
      "class_enrollment_id",
      "enrollment_id",
    );
    const userRole = store.getState().user.userRole;
    if (enrollmentId != null && userRole === "customer") {
      router.push({
        pathname: "/(main)/classes/enrollment" as any,
        params: { id: String(enrollmentId) },
      });
      Logger.log("------>navigateFromNotificationData (class_enrollment)", {
        enrollment_id: enrollmentId,
        master_class_id: data.master_class_id,
        subType,
      });
      return;
    }
  }

  // Invite a Pro reward added: balance + history, pushed straight on top
  // (mode "customer" was already switched to by navigateFromPushNotification)
  if (type === "reward") {
    const { userRole, isGuest } = store.getState().user;
    if (userRole === "customer" && !isGuest) {
      router.push("/(main)/rewards" as any);
      Logger.log("------>navigateFromNotificationData (reward) -> rewards", {
        model_id: data.model_id,
        subType,
      });
      return;
    }
  }

  // Ambassador ranks (Phase 3). In-app list taps do not switch mode, so a
  // business-mode tap falls through to the list.
  if (type === "rank") {
    const { userRole, isGuest } = store.getState().user;
    if (userRole === "customer" && !isGuest) {
      if (subType === "points_earned") {
        router.push("/(main)/rank/points" as any);
      } else {
        router.push({
          pathname: "/(main)/rank",
          params:
            subType === "rank_declined"
              ? { focus: "applications" }
              : subType === "rank_approved"
                ? { celebrate: "1" }
                : {},
        } as any);
      }
      Logger.log("------>navigateFromNotificationData (rank)", { subType });
      return;
    }
  }

  // Member-to-pro shared videos (Phase 5). In-app list taps do not switch
  // mode, so a tap on the other side falls through to the list.
  if (type === "shared_reel") {
    const { userRole, isGuest } = store.getState().user;
    if (
      (subType === "shared_reel_received" ||
        subType === "shared_reel_reminder") &&
      userRole === "business"
    ) {
      router.push({
        pathname: "/(main)/customerSubmissions",
        params: { status: "pending" },
      } as any);
      Logger.log("------>navigateFromNotificationData (shared_reel) -> customerSubmissions", {
        subType,
        shared_reel_id: data.shared_reel_id ?? data.model_id,
      });
      return;
    }
    if (
      (subType === "shared_reel_accepted" ||
        subType === "shared_reel_declined" ||
        subType === "shared_reel_expired") &&
      userRole === "customer" &&
      !isGuest
    ) {
      const reelId =
        subType === "shared_reel_accepted" ? pickNumber(data, "reel_id") : null;
      if (reelId != null) {
        openReelPlayer(router, reelId);
      } else {
        router.push({
          pathname: "/(main)/myReels",
          params: { tab: "sent" },
        } as any);
      }
      Logger.log("------>navigateFromNotificationData (shared_reel)", {
        subType,
        reel_id: reelId,
      });
      return;
    }
  }

  // Weekly Challenge (Phase 6): business owners only (not staff, customers
  // or guests). In-app list taps do not switch mode, so a tap on another
  // side falls through to the list.
  if (type === "challenge") {
    const { userRole, isGuest } = store.getState().user;
    if (userRole === "business" && !isGuest) {
      const challengeId =
        subType === "challenge_winner" ||
        subType === "challenge_category_cancelled"
          ? pickNumber(data, "challenge_cycle_id", "model_id")
          : null;
      if (challengeId != null) {
        router.push({
          pathname: "/(main)/challenges/[id]",
          params: { id: String(challengeId) },
        } as any);
      } else if (subType === "challenge_invitation") {
        // Sunday invite → the "You're invited!" card (client p21)
        router.push({
          pathname: "/(main)/challenges/pro",
          params: { tab: "invitations" },
        } as any);
      } else {
        router.push("/(main)/challenges/pro" as any);
      }
      Logger.log("------>navigateFromNotificationData (challenge)", {
        subType,
        challenge_cycle_id: challengeId,
      });
      return;
    }
  }

  // Affiliate program (Phase 7). In-app list taps do not switch mode, so a
  // tap on the other side falls through to the list.
  if (type === "affiliate") {
    const { userRole, isGuest } = store.getState().user;
    if (subType === "affiliate_application_received") {
      if (userRole === "business" && !isGuest) {
        router.push({
          pathname: AFFILIATE_APPLICATIONS_PATH,
          params: { status: "pending" },
        } as any);
        Logger.log(
          "------>navigateFromNotificationData (affiliate) -> affiliateApplications",
          {
            affiliate_application_id: data.affiliate_application_id,
            product_id: data.product_id,
          },
        );
        return;
      }
    } else if (userRole === "customer" && !isGuest) {
      // Approved with an id → that promotion's tracking link screen
      const approvedId =
        subType === "affiliate_application_approved"
          ? pickNumber(data, "affiliate_application_id", "model_id")
          : null;
      if (approvedId != null) {
        router.navigate({
          pathname: AFFILIATE_PROMOTION_PATH,
          params: { applicationId: String(approvedId) },
        } as any);
        Logger.log("------>navigateFromNotificationData (affiliate) -> promotion", {
          subType,
          affiliate_application_id: approvedId,
        });
        return;
      }
      const path = affiliateMemberPath(subType);
      if (path) {
        if (path === AFFILIATE_PAYOUTS_PATH) {
          emitAffiliateSignal("payoutAccountChanged");
        }
        // navigate (not push): an affiliate screen already on top is reused
        router.navigate(path as any);
        Logger.log(`------>navigateFromNotificationData (affiliate) -> ${path}`, {
          subType,
        });
        return;
      }
    }
  }

  // Website /open?type=product&model_id=…&ref={affiliate code}
  if (type === "product") {
    const productId = pickNumber(data, "model_id", "product_id");
    if (productId != null || data.ref) {
      void openProductFromLink(router, productId, data.ref);
      return;
    }
  }

  // Back from Stripe payout onboarding (/open?type=affiliate_payouts): an open
  // payouts screen refetches on the signal; navigate (not push) so a payouts
  // screen already on top is reused instead of stacking a second copy
  if (type === "affiliate_payouts") {
    const { userRole, isGuest } = store.getState().user;
    if (userRole === "customer" && !isGuest) {
      emitAffiliateSignal("payoutAccountChanged");
      router.navigate(AFFILIATE_PAYOUTS_PATH as any);
      Logger.log("------>navigateFromNotificationData (affiliate_payouts) -> payouts");
      return;
    }
  }

  // Owner: low / out of stock → edit product to restock; product_moderated
  // (flag / remove / restore / featured) → the same screen, which shows the
  // moderation note. The edit screen reads the inventory store, so load the
  // current product first. Admin-removed products still load for the owner;
  // a deleted one (404) falls back to the products list.
  if (type === "business_product") {
    const productId = pickNumber(data, "product_id", "model_id");
    if (productId != null) {
      void openProductForRestock(router, productId);
      return;
    }
  }

  // R-23 · Owner alerts about their reels (comment / booking / likes digest)
  if (type === "business_reel") {
    if (subType === "business_reel_comment") {
      const reelId = pickNumber(data, "reel_id", "model_id");
      if (reelId != null) {
        openReelPlayer(router, reelId, { openComments: true });
        Logger.log(
          "------>navigateFromNotificationData (business_reel_comment) -> reelsFeed + comments",
          { reel_id: reelId, comment_id: data.comment_id },
        );
        return;
      }
    }

    if (subType === "business_reel_booking") {
      const appointmentId = pickNumber(data, "appointment_id");
      if (appointmentId != null) {
        router.push({
          pathname: "/(main)/bookingDetailsById",
          params: { bookingId: String(appointmentId) },
        });
        Logger.log(
          "------>navigateFromNotificationData (business_reel_booking) -> bookingDetailsById",
          { appointment_id: appointmentId },
        );
        return;
      }
    }

    if (subType === "business_reel_likes") {
      const reelId = pickNumber(data, "top_reel_id", "model_id");
      if (reelId != null) {
        router.push({
          pathname: "/(main)/reelStats" as any,
          params: { id: String(reelId) },
        });
        Logger.log(
          "------>navigateFromNotificationData (business_reel_likes) -> reelStats",
          { reel_id: reelId },
        );
        return;
      }
    }

    if (subType === "business_reel_reminder") {
      const { userRole } = store.getState().user;
      if (userRole === "business" || userRole === "staff") {
        requestCreateReelSheet();
        resetToDashboardHome();
        Logger.log(
          "------>navigateFromNotificationData (business_reel_reminder) -> Create a Reel sheet",
        );
        return;
      }
    }

    // Unknown business_reel subtype → owner's reels list
    openOwnerReelsList(router, { fromInAppList: options?.fromInAppList });
    Logger.log(
      `------>navigateFromNotificationData (business_reel/${subType ?? "unknown"}) -> mediaLibrary`,
    );
    return;
  }

  // Low-credit email "Buy More Credits" (/open?type=ai_tools) → AI Tools,
  // which has the Buy credits button
  if (type === "ai_tools") {
    router.push({
      pathname: "/(main)/aiTools/toolList" as any,
      params: { mode: "aiTools" },
    });
    Logger.log("------>navigateFromNotificationData (ai_tools) -> toolList");
    return;
  }

  if (!options?.skipNotificationScreen) {
    router.push("/(main)/notification" as any);
  }
}
