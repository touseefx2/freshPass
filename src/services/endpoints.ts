/**
 * API Endpoints Configuration
 * Centralized endpoint definitions for all API routes
 * Note: Endpoints are relative paths since axios instance has baseURL configured
 */

/**
 * Staff endpoints
 */
export const staffEndpoints = {
  register: `/staff/auth/register`,
  details: (id: string | number) => `/api/staff/${id}/details`,
  delete: (id: number) => `/api/staff/${id}`,
  update: (id: string | number) => `/api/staff/${id}`,
  profile: `/api/staff/details`,
  availabilityHours: `/api/staff/availability-hours`,
  invite: `/api/staff/invite`,
  resendInvitation: (staffId: string | number) =>
    `/api/staff/${staffId}/resend-invitation`,
  ownerEnable: `/api/staff/owner/enable`,
  ownerDisable: `/api/staff/owner/disable`,
  list: (active?: string) => {
    if (active) {
      return `/api/staff?active=${active}`;
    }
    return `/api/staff`;
  },
  leaves: `/api/leaves`,
  leavesList: (params: { start_date: string; end_date: string }) => {
    const queryParams = new URLSearchParams();
    queryParams.append("start_date", params.start_date);
    queryParams.append("end_date", params.end_date);

    return `/api/leaves?${queryParams.toString()}`;
  },
  leaveCancel: (id: number) => `/api/leaves/${id}`,
  breaks: `/api/breaks`,
  workImages: `/api/staff/work-images`,
  /** Save display order (first = main photo) — body { imageIds } */
  workImagesOrder: `/api/staff/work-images/order`,
  workImage: (imageId: number | string) =>
    `/api/staff/work-images/${imageId}`,
  /** Logged-in user's work images (owner or staff) — no staff id required */
  myWorkImages: (page = 1, perPage = 20) => {
    const queryParams = new URLSearchParams();
    queryParams.append("page", page.toString());
    queryParams.append("per_page", perPage.toString());
    return `/api/staff/work-images?${queryParams.toString()}`;
  },
  images: (
    staffId: number | string,
    page = 1,
    perPage = 20,
  ) => {
    const queryParams = new URLSearchParams();
    queryParams.append("page", page.toString());
    queryParams.append("per_page", perPage.toString());
    return `/api/staff/${staffId}/images?${queryParams.toString()}`;
  },
};

/**
 * Customer endpoints
 */
export const customerEndpoints = {
  // Authentication
  register: `/customer/auth/register`,
};

/**
 * Business endpoints
 */
export const businessEndpoints = {
  register: `/api/register`,
  /** One referral code check at business signup (public): 4 digits = sales rep, else customer invite → { type, code, name } */
  signupCode: (code: string) => `/api/signup-codes/${encodeURIComponent(code)}`,
  /** Sales rep code check at business signup (public) */
  agentCode: (code: string) => `/api/agent-codes/${encodeURIComponent(code)}`,
  /** Invite a Pro code check at business signup (public): { invite_code, inviter_first_name } */
  inviteCode: (code: string) => `/api/invite-codes/${encodeURIComponent(code)}`,
  /** Business page link slug → business_id (public; old slugs too) */
  resolveSlug: (slug: string) => `/api/businesses/resolve/${encodeURIComponent(slug)}`,
  // iPhone: newest unclaimed invite click from this IP (48h); each click once
  inviteCodeDeferred: `/api/invite-codes/deferred`,
  login: `/api/login`,
  logout: `/api/logout`,
  businessSearch: (search?: string, page = 1, perPage = 20) => {
    const queryParams = new URLSearchParams();
    if (search?.trim()) queryParams.append("search", search.trim());
    queryParams.append("page", page.toString());
    queryParams.append("per_page", perPage.toString());
    return `/api/businesses?${queryParams.toString()}`;
  },
  forgotPassword: `/api/forgot-password`,
  socialLogin: `/api/social-login`,
  categories: `/api/categories`,
  /** Categories offered in AI try-on (slug + asksGender) */
  tryOnCategories: (locale?: string) =>
    `/api/categories/try-on${locale ? `?locale=${encodeURIComponent(locale)}` : ""}`,
  onboarding: `/api/business/onboarding`,
  serviceTemplates: (categoryId: number) =>
    `/api/service-templates?category_id=${categoryId}`,
  services: `/api/services?status=active`,
  /** Public read of a business's services — staff use this for their owner's business */
  servicesForBusiness: (businessId: number | string) =>
    `/api/services?business_id=${businessId}`,
  profile: `/api/business/profile`,
  businesses: (categoryIds?: number | number[]) => {
    if (categoryIds) {
      const ids = Array.isArray(categoryIds) ? categoryIds : [categoryIds];
      return `/api/businesses?category_ids=${ids.join(",")}`;
    }
    return `/api/businesses`;
  },
  moduleData: (module: string, businessId?: number) => {
    const queryParams = new URLSearchParams();
    queryParams.append("module", module);
    if (businessId) {
      queryParams.append("business_id", businessId.toString());
    }
    return `/api/business/module-data?${queryParams.toString()}`;
  },
  subscriptionPlans: (
    planType: string = "business",
    status: string = "active",
    sort: string = "price",
    direction: string = "asc",
  ) =>
    `/api/subscription-plans?plan_type=${planType}&status=${status}&sort=${sort}&direction=${direction}`,
  trialStatus: `/api/business/trial-status`,
  additionalServices: (type: "customer" | "business" = "business") =>
    `/api/additional-services?type=${type}`,
  subscribe: (planId: number) => `/api/subscription-plans/${planId}/subscribe`,
  subscriptions: (status?: string, type?: string) => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (type) params.set("type", type);
    const query = params.toString();
    return query ? `/api/subscriptions?${query}` : `/api/subscriptions`;
  },
  cancelTrial: (subscriptionId: number) =>
    `/api/subscriptions/${subscriptionId}/cancel-trial`,
  cancelSubscription: (subscriptionId: number) =>
    `/api/subscriptions/${subscriptionId}/cancel`,
  /** POST, Stripe only: Deals add-on ends at period end (no refund) */
  removePromotionAddOn: `/api/business/unfeature`,
  /** POST, Stripe only: undo a pending removal (or add the promotion) */
  keepPromotionAddOn: `/api/business/feature`,
  /** POST, Stripe only → { url }: card-update-only Stripe page */
  subscriptionBillingPortal: (subscriptionId: number) =>
    `/api/subscriptions/${subscriptionId}/billing-portal`,
  /** POST, Stripe only → { clientSecret }: SetupIntent for the in-app card form (pending backend) */
  subscriptionSetupIntent: (subscriptionId: number) =>
    `/api/subscriptions/${subscriptionId}/setup-intent`,
  /** POST { payment_method_id } → { cardLastFour, cardBrand }: default card for renewals (pending backend) */
  subscriptionPaymentMethod: (subscriptionId: number) =>
    `/api/subscriptions/${subscriptionId}/payment-method`,
  businessDetails: (businessId: string | number) =>
    `/api/business/details?business_id=${businessId}`,
  ownerWorkImages: (
    businessId: string | number,
    page = 1,
    perPage = 20,
  ) => {
    const queryParams = new URLSearchParams();
    queryParams.append("page", page.toString());
    queryParams.append("per_page", perPage.toString());
    return `/api/businesses/${businessId}/owner-work-images?${queryParams.toString()}`;
  },
  favorite: (businessId: string | number) =>
    `/api/businesses/${businessId}/favorite`,
  follow: (businessId: string | number) =>
    `/api/businesses/${businessId}/follow`,
  generateSubscription: `/api/subscription/generate`,
  stripeConnectCongratsSeen: `/api/business/stripe-connect-congrats/seen`,
  cancellationPolicy: `/api/business/cancellation-policy`,
};

/**
 * User endpoints
 */
export const userEndpoints = {
  details: `/api/user/details`,
  detailsById: (id: string | number) => `/api/user/details/${id}`,
  update: `/api/user`,
  changePassword: `/api/user/change-password`,
  deleteAccount: `/api/user/account`,
  status: `/api/user/status`,
  pushToken: `/api/user/push-token`,
  /** GET: current mode + both AI balances · POST { mode }: switch business ↔ customer */
  mode: `/api/user/mode`,
  /** GET: saved Profile tile order per role · PUT { role, order } */
  tileOrder: `/api/user/tile-order`,
};

/**
 * Reward balance (Invite a Pro): balance + every change, newest first
 */
export const rewardEndpoints = {
  list: (params?: { page?: number; per_page?: number }) => {
    const q = new URLSearchParams();
    if (params?.page != null) q.append("page", String(params.page));
    if (params?.per_page != null) q.append("per_page", String(params.per_page));
    const query = q.toString();
    return `/api/rewards${query ? `?${query}` : ""}`;
  },
};

/**
 * Stripe payment endpoints
 */
export const stripeEndpoints = {
  config: `/api/config/stripe`,
  paymentSheet: `/api/payment-sheet`,
  paymentSheetAiTools: `/api/payment-sheet/ai-tools`,
  profile: `/api/staff/details`,
  connectAccountSession: `/api/stripe/connect/account-session`,
  connectStatus: `/api/stripe/connect/status`,
};

/**
 * Wallet (saved payment methods) endpoints
 */
export const walletEndpoints = {
  list: `/api/payment-methods`,
  setupIntent: `/api/payment-methods/setup-intent`,
  setDefault: `/api/payment-methods/default`,
  delete: (paymentMethodId: string) =>
    `/api/payment-methods/${encodeURIComponent(paymentMethodId)}`,
};

/**
 * Apple In-App Purchase endpoints
 */
export const iapEndpoints = {
  verifyAi: `/api/iap/apple/verify`,
  verifyBusinessSubscription: `/api/iap/apple/verify/business-subscription`,
  accountToken: `/api/iap/apple/account-token`,
};

/**
 * Dashboard endpoints
 */
export const dashboardEndpoints = {
  /** A month string, or a period ({ month } or { from_date, to_date }). None = all-time. */
  stats: (
    period?:
      | string
      | { month?: string; from_date?: string; to_date?: string },
  ) => {
    const queryParams = new URLSearchParams();
    if (typeof period === "string") {
      if (period) queryParams.append("month", period);
    } else if (period?.month) {
      queryParams.append("month", period.month);
    } else if (period?.from_date && period?.to_date) {
      queryParams.append("from_date", period.from_date);
      queryParams.append("to_date", period.to_date);
    }
    const query = queryParams.toString();
    return `/api/dashboard/stats${query ? `?${query}` : ""}`;
  },
};

/**
 * Business earnings endpoints
 */
/** Never send `month` with `from_date`/`to_date` — the server returns 422. */
function appendEarningsPeriod(
  queryParams: URLSearchParams,
  params?: { month?: string; from_date?: string; to_date?: string },
) {
  if (params?.month) {
    queryParams.append("month", params.month);
  } else if (params?.from_date && params?.to_date) {
    queryParams.append("from_date", params.from_date);
    queryParams.append("to_date", params.to_date);
  }
}

export const businessEarningsEndpoints = {
  report: (params?: {
    month?: string;
    from_date?: string;
    to_date?: string;
    revenue_source?: string;
    payment_status?: string;
    transaction_type?: string;
    staff_id?: string | number;
  }) => {
    const queryParams = new URLSearchParams();
    appendEarningsPeriod(queryParams, params);
    if (params?.revenue_source && params.revenue_source !== "all") {
      queryParams.append("revenue_source", params.revenue_source);
    }
    if (params?.payment_status && params.payment_status !== "all") {
      queryParams.append("payment_status", params.payment_status);
    }
    if (params?.transaction_type && params.transaction_type !== "all") {
      queryParams.append("transaction_type", params.transaction_type);
    }
    if (
      params?.staff_id != null &&
      params.staff_id !== "" &&
      params.staff_id !== "all"
    ) {
      queryParams.append("staff_id", String(params.staff_id));
    }
    const query = queryParams.toString();
    return `/api/business/earnings${query ? `?${query}` : ""}`;
  },
  months: (months: number = 12, staffId?: string | number) => {
    const queryParams = new URLSearchParams();
    queryParams.append("months", String(months));
    if (staffId != null && staffId !== "" && staffId !== "all") {
      queryParams.append("staff_id", String(staffId));
    }
    return `/api/business/earnings/months?${queryParams.toString()}`;
  },
  staff: (params?: {
    month?: string;
    from_date?: string;
    to_date?: string;
    revenue_source?: string;
    payment_status?: string;
    transaction_type?: string;
  }) => {
    const queryParams = new URLSearchParams();
    appendEarningsPeriod(queryParams, params);
    if (params?.revenue_source && params.revenue_source !== "all") {
      queryParams.append("revenue_source", params.revenue_source);
    }
    if (params?.payment_status && params.payment_status !== "all") {
      queryParams.append("payment_status", params.payment_status);
    }
    if (params?.transaction_type && params.transaction_type !== "all") {
      queryParams.append("transaction_type", params.transaction_type);
    }
    const query = queryParams.toString();
    return `/api/business/earnings/staff${query ? `?${query}` : ""}`;
  },
  transactions: (params?: {
    month?: string;
    from_date?: string;
    to_date?: string;
    revenue_source?: string;
    payment_status?: string;
    transaction_type?: string;
    staff_id?: string | number;
    /** Adds shop visits, cash tips and membership visits to the online rows */
    include_in_person?: boolean;
    page?: number;
    per_page?: number;
  }) => {
    const queryParams = new URLSearchParams();
    appendEarningsPeriod(queryParams, params);
    if (params?.include_in_person) queryParams.append("include_in_person", "1");
    if (params?.revenue_source && params.revenue_source !== "all") {
      queryParams.append("revenue_source", params.revenue_source);
    }
    if (params?.payment_status && params.payment_status !== "all") {
      queryParams.append("payment_status", params.payment_status);
    }
    if (params?.transaction_type && params.transaction_type !== "all") {
      queryParams.append("transaction_type", params.transaction_type);
    }
    if (
      params?.staff_id != null &&
      params.staff_id !== "" &&
      params.staff_id !== "all"
    ) {
      queryParams.append("staff_id", String(params.staff_id));
    }
    if (params?.page != null) queryParams.append("page", params.page.toString());
    if (params?.per_page != null) {
      queryParams.append("per_page", params.per_page.toString());
    }
    const query = queryParams.toString();
    return `/api/business/earnings/transactions${query ? `?${query}` : ""}`;
  },
};

export interface AvailableSlotStaff {
  id: number;
  name: string | null;
}

/** Deal or profile offer on one free time (server-priced). */
export interface AvailableSlotOffer {
  type: "slot_offer" | "promotion";
  /** slot_offer_id or promotion_id to send back when booking */
  id: number;
  /** Staff the offer is for (always set for slot_offer). */
  staff_id: number | null;
  percent_off: number;
  offer_price: number;
  normal_price: number;
}

export interface AvailableSlot {
  start: string;
  end: string;
  available_staff?: AvailableSlotStaff[];
  offer?: AvailableSlotOffer | null;
}

/**
 * Resolve staff_id for appointment create/reschedule.
 * For "Anyone", only returns assignedStaffId from the assign-anyone-staff API (no frontend random pick).
 */
export function resolveAppointmentStaffId(params: {
  selectedStaff: string;
  assignedStaffId: number | null;
}): number | undefined {
  if (params.selectedStaff !== "anyone") {
    const id = parseInt(params.selectedStaff, 10);
    return Number.isNaN(id) ? undefined : id;
  }
  if (params.assignedStaffId != null) {
    return params.assignedStaffId;
  }
  return undefined;
}

export const appointmentsEndpoints = {
  list: (params?: {
    status?: string;
    search?: string;
    sort?: string;
    direction?: string;
    per_page?: number;
    page?: number;
    from_date?: string;
    to_date?: string;
    appointment_from_date?: string;
    appointment_to_date?: string;
    staff_id?: number;
    appointment_type?: string;
    /** "I paid at the salon" claims: claimed (waiting), confirmed, rejected; unpaid = no payment recorded */
    in_person_payment_status?: "claimed" | "confirmed" | "rejected" | "unpaid";
  }) => {
    const queryParams = new URLSearchParams();

    if (params?.status) queryParams.append("status", params.status);
    if (params?.search) queryParams.append("search", params.search);
    if (params?.sort) queryParams.append("sort", params.sort);
    if (params?.direction) queryParams.append("direction", params.direction);
    if (params?.per_page)
      queryParams.append("per_page", params.per_page.toString());
    if (params?.page) queryParams.append("page", params.page.toString());
    if (params?.from_date) queryParams.append("from_date", params.from_date);
    if (params?.to_date) queryParams.append("to_date", params.to_date);
    if (params?.appointment_from_date)
      queryParams.append("appointment_from_date", params.appointment_from_date);
    if (params?.appointment_to_date)
      queryParams.append("appointment_to_date", params.appointment_to_date);
    if (params?.staff_id)
      queryParams.append("staff_id", params.staff_id.toString());
    if (params?.appointment_type)
      queryParams.append("appointment_type", params.appointment_type);
    if (params?.in_person_payment_status)
      queryParams.append(
        "in_person_payment_status",
        params.in_person_payment_status,
      );

    const queryString = queryParams.toString();
    return `/api/appointments${queryString ? `?${queryString}` : ""}`;
  },
  create: `/api/appointments`,
  // ── Check-in / walk-in (backend guide 12-10) ──
  /** Today's bookings that can still be checked in (salon's date). */
  checkInBookings: (search?: string) =>
    `/api/appointments/check-in/bookings${
      search ? `?search=${encodeURIComponent(search)}` : ""
    }`,
  checkIn: (id: string | number) => `/api/appointments/${id}/check-in`,
  walkIns: `/api/appointments/walk-ins`,
  checkedInList: `/api/appointments/checked-in-list`,
  takeClient: (id: string | number) => `/api/appointments/${id}/take`,
  assignPro: (id: string | number) => `/api/appointments/${id}/assign`,
  customerLeft: (id: string | number) =>
    `/api/appointments/${id}/customer-left`,
  /** Owner's Daily Close; no date = today at the salon. */
  dailyClose: (date?: string) =>
    `/api/appointments/daily-close${date ? `?date=${date}` : ""}`,
  /** Round-robin staff assignment when customer selects "Anyone". */
  assignAnyoneStaff: `/api/appointments/assign-anyone-staff`,
  getById: (bookingId: string | number) => `/api/appointments/${bookingId}`,
  cancel: (bookingId: string | number) =>
    `/api/appointments/${bookingId}/cancel`,
  complete: (bookingId: string | number) =>
    `/api/appointments/${bookingId}/complete`,
  reschedule: (appointmentId: string | number) =>
    `/api/appointments/${appointmentId}/reschedule`,
  tipDetails: (appointmentId: string | number) =>
    `/api/appointments/${appointmentId}/tip`,
  tipPaymentSheet: (appointmentId: string | number) =>
    `/api/appointments/${appointmentId}/tip/payment-sheet`,
  cancellationPolicyQuote: (params: {
    business_id: number;
    appointment_date: string;
    appointment_time: string;
    service_ids?: number[];
    appointment_type?: "service" | "subscription";
    slot_offer_id?: number;
    staff_id?: number;
    /** Profile Promotions: quote gains `promotion` with the offer price */
    promotion_id?: number;
    promotion_source?: string;
    /** Private (email) offer: claim code from the email link */
    promotion_claim?: string;
  }) => {
    const q = new URLSearchParams({
      business_id: String(params.business_id),
      appointment_date: params.appointment_date,
      appointment_time: params.appointment_time,
    });
    if (params.appointment_type) {
      q.append("appointment_type", params.appointment_type);
    }
    (params.service_ids ?? []).forEach((id) =>
      q.append("service_ids[]", String(id)),
    );
    if (params.slot_offer_id != null) {
      q.append("slot_offer_id", String(params.slot_offer_id));
    }
    if (params.staff_id != null) {
      q.append("staff_id", String(params.staff_id));
    }
    if (params.promotion_id != null) {
      q.append("promotion_id", String(params.promotion_id));
      if (params.promotion_source) {
        q.append("promotion_source", params.promotion_source);
      }
      if (params.promotion_claim) {
        q.append("promotion_claim", params.promotion_claim);
      }
    }
    return `/api/appointments/cancellation-policy?${q.toString()}`;
  },
  cardSetup: `/api/appointments/card-setup`,
  /** Pay-now service booking: validates slot and returns payment sheet (no appointment yet). */
  checkout: `/api/appointments/checkout`,
  /** Poll after payment succeeds; may finish booking if webhook has not run yet. */
  checkoutStatus: (checkoutId: string | number) =>
    `/api/appointments/checkout/${checkoutId}`,
  cancellationPreview: (id: string | number) =>
    `/api/appointments/${id}/cancellation-preview`,
  /** Optional new values: a booking made with an offer gains `promotion`. */
  reschedulePreview: (
    id: string | number,
    params?: {
      appointment_date?: string;
      appointment_time?: string;
      staff_id?: number;
      service_ids?: number[];
    },
  ) => {
    const q = new URLSearchParams();
    if (params?.appointment_date) q.append("appointment_date", params.appointment_date);
    if (params?.appointment_time) q.append("appointment_time", params.appointment_time);
    if (params?.staff_id != null) q.append("staff_id", String(params.staff_id));
    (params?.service_ids ?? []).forEach((sid) =>
      q.append("service_ids[]", String(sid)),
    );
    const query = q.toString();
    return `/api/appointments/${id}/reschedule-preview${query ? `?${query}` : ""}`;
  },
  awaitingOutcome: (params?: { per_page?: number; page?: number }) => {
    const q = new URLSearchParams();
    if (params?.per_page != null)
      q.append("per_page", String(params.per_page));
    if (params?.page != null) q.append("page", String(params.page));
    const query = q.toString();
    return `/api/appointments/awaiting-outcome${query ? `?${query}` : ""}`;
  },
  outcomePreview: (
    id: string | number,
    outcome: "completed" | "no_show",
  ) => `/api/appointments/${id}/outcome-preview?outcome=${outcome}`,
  markOutcome: (id: string | number) => `/api/appointments/${id}/outcome`,
  correctionPreview: (id: string | number) =>
    `/api/appointments/${id}/outcome-correction-preview`,
  correctOutcome: (id: string | number) =>
    `/api/appointments/${id}/outcome/correct`,
  restoreVisit: (id: string | number) =>
    `/api/appointments/${id}/restore-visit`,
  /** Customer, completed visits only: payment + tip + review in one answer */
  viewAndPay: (id: string | number) => `/api/appointments/${id}/view-and-pay`,
  /** Customer: "I paid at the salon" */
  paidInPerson: (id: string | number) =>
    `/api/appointments/${id}/paid-in-person`,
  /** Owner / assigned pro: payment received at the shop (claim or walk-in) */
  confirmInPersonPayment: (id: string | number) =>
    `/api/appointments/${id}/in-person-payment/confirm`,
  /** Owner / assigned pro: the salon payment never arrived (claims only) */
  rejectInPersonPayment: (id: string | number) =>
    `/api/appointments/${id}/in-person-payment/reject`,
  /** Customer: prefill for booking the same visit again (books nothing) */
  bookAgain: (id: string | number) => `/api/appointments/${id}/book-again`,
  availableSlots: (params: {
    business_id: number;
    date: string;
    staff_id?: number;
    slot_minutes?: number;
    exclude_appointment_id?: number;
    /** Free times for these services' full length (owner booking). */
    service_ids?: number[];
    /** Profile Promotions: only the offer's dates, days, hours and staff */
    promotion_id?: number;
  }) => {
    const queryParams = new URLSearchParams();
    queryParams.append("business_id", params.business_id.toString());
    queryParams.append("date", params.date);
    if (params.staff_id != null)
      queryParams.append("staff_id", params.staff_id.toString());
    (params.service_ids ?? []).forEach((id) =>
      queryParams.append("service_ids[]", String(id)),
    );
    if (params.slot_minutes != null)
      queryParams.append("slot_minutes", params.slot_minutes.toString());
    if (params.exclude_appointment_id != null)
      queryParams.append(
        "exclude_appointment_id",
        params.exclude_appointment_id.toString(),
      );
    if (params.promotion_id != null)
      queryParams.append("promotion_id", params.promotion_id.toString());
    return `/api/available-slots?${queryParams.toString()}`;
  },
};

/**
 * Reviews endpoints
 */
export const reviewsEndpoints = {
  list: (params?: {
    page?: number;
    per_page?: number;
    business_id?: number | string;
    user_id?: number | string;
    /** Only reviews of visits this staff member did */
    staff_id?: number | string;
  }) => {
    const queryParams = new URLSearchParams();

    if (params?.page) queryParams.append("page", params.page.toString());
    if (params?.per_page)
      queryParams.append("per_page", params.per_page.toString());
    if (params?.business_id)
      queryParams.append("business_id", params.business_id.toString());
    if (params?.user_id)
      queryParams.append("user_id", params.user_id.toString());
    if (params?.staff_id)
      queryParams.append("staff_id", params.staff_id.toString());

    const queryString = queryParams.toString();
    return `/api/reviews${queryString ? `?${queryString}` : ""}`;
  },
  create: `/api/reviews`,
  suggestions: `/api/review-suggestions`,
};

/**
 * Notifications endpoints
 */
export const notificationsEndpoints = {
  /** `mode` (Business/Staff only): that side's notifications + legacy ones without a mode */
  list: (params?: {
    page?: number;
    per_page?: number;
    mode?: "business" | "customer";
  }) => {
    const queryParams = new URLSearchParams();

    if (params?.page) queryParams.append("page", params.page.toString());
    if (params?.per_page)
      queryParams.append("per_page", params.per_page.toString());
    if (params?.mode) queryParams.append("mode", params.mode);

    const queryString = queryParams.toString();
    return `/api/notifications${queryString ? `?${queryString}` : ""}`;
  },
  markAsRead: (notificationId: number) =>
    `/api/notifications/${notificationId}/read`,
  markAllAsRead: (mode?: "business" | "customer") =>
    `/api/notifications/mark-all-read${mode ? `?mode=${mode}` : ""}`,
  unreadCount: (mode?: "business" | "customer") =>
    `/api/notifications/unread-count${mode ? `?mode=${mode}` : ""}`,
  preferences: `/api/notification-preferences`,
};

/**
 * Solo-owner affiliation requests managed by host businesses.
 */
export const affiliationEndpoints = {
  list: (params?: {
    status?: "pending" | "approved" | "rejected" | "removed" | "all";
    page?: number;
    per_page?: number;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append("status", params.status);
    if (params?.page) queryParams.append("page", params.page.toString());
    if (params?.per_page)
      queryParams.append("per_page", params.per_page.toString());
    const queryString = queryParams.toString();
    return `/api/affiliation-requests${queryString ? `?${queryString}` : ""}`;
  },
  approve: (requestId: number) =>
    `/api/affiliation-requests/${requestId}/approve`,
  reject: (requestId: number) =>
    `/api/affiliation-requests/${requestId}/reject`,
  remove: (requestId: number) =>
    `/api/affiliation-requests/${requestId}/remove`,
};

/**
 * Email verification endpoints
 */
export const emailVerificationEndpoints = {
  verify: `/api/email/verify`,
  resendNotification: `/api/email/verification-notification`,
  changeEmail: `/api/email/change`,
};

/**
 * Social media endpoints
 */
export const socialMediaEndpoints = {
  generatePost: `/api/social-media/generate-post`,
  generateCollage: `/api/social-media/generate-collage`,
  generateReel: `/api/social-media/generate-reel`,
};

/**
 * Hair tryon endpoints
 */
export const hairTryonEndpoints = {
  generateWithReplicate: `/api/hair_tryon/generate_with_replicate`,
  hairPipeline: `/api/hair_tryon/hair_pipeline`,
};

/**
 * In-app chat endpoints (conversations / messages)
 */
export const chatEndpoints = {
  unreadCount: `/api/chat/unread-count`,
  potentialContacts: (params?: { page?: number; per_page?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.page != null)
      queryParams.append("page", params.page.toString());
    if (params?.per_page != null)
      queryParams.append("per_page", params.per_page.toString());
    const query = queryParams.toString();
    return `/api/chat/potential-contacts${query ? `?${query}` : ""}`;
  },
};

/**
 * Client chat endpoints
 */
export const clientChatEndpoints = {
  chatStream: `/api/client_chat/chat/stream`,
};

/**
 * Freshy voice endpoints (main FreshPass API)
 */
export const voiceEndpoints = {
  balance: `/api/voice/balance`,
};

/**
 * Explore / search endpoints
 */
export const exploreEndpoints = {
  serviceBusinessList: (
    search: string,
    options?: {
      businesses_only?: boolean;
      exclude_business_id?: number;
    },
  ) => {
    const queryParams = new URLSearchParams();
    queryParams.append("search", search);
    if (options?.businesses_only === true) {
      queryParams.append("businesses_only", "true");
    }
    if (options?.exclude_business_id != null) {
      queryParams.append(
        "exclude_business_id",
        String(options.exclude_business_id),
      );
    }
    return `/api/service-business-list?${queryParams.toString()}`;
  },
};

/**
 * AI requests endpoints
 */
export const aiRequestsEndpoints = {
  list: (params?: { page?: number; per_page?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.append("page", params.page.toString());
    if (params?.per_page)
      queryParams.append("per_page", params.per_page.toString());
    const query = queryParams.toString();
    return `/api/ai-requests${query ? `?${query}` : ""}`;
  },
  getByJobId: (jobId: string) => `/api/ai-requests/${jobId}`,
};

/**
 * AI transactions endpoints
 */
export const aiTransactionsEndpoints = {
  list: (params?: { page?: number; per_page?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.append("page", params.page.toString());
    if (params?.per_page)
      queryParams.append("per_page", params.per_page.toString());
    const query = queryParams.toString();
    return `/api/ai/transactions${query ? `?${query}` : ""}`;
  },
};

/**
 * Business customers endpoints
 */
export const customersEndpoints = {
  list: (params?: {
    search?: string;
    subscription_state?: string;
    sort?: string;
    direction?: "asc" | "desc";
    page?: number;
    per_page?: number;
    from_date?: string;
    to_date?: string;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.search) queryParams.append("search", params.search);
    if (params?.subscription_state) {
      queryParams.append("subscription_state", params.subscription_state);
    }
    if (params?.sort) queryParams.append("sort", params.sort);
    if (params?.direction) queryParams.append("direction", params.direction);
    if (params?.page != null) queryParams.append("page", params.page.toString());
    if (params?.per_page != null) {
      queryParams.append("per_page", params.per_page.toString());
    }
    if (params?.from_date) queryParams.append("from_date", params.from_date);
    if (params?.to_date) queryParams.append("to_date", params.to_date);
    const query = queryParams.toString();
    return `/api/customers${query ? `?${query}` : ""}`;
  },
  detail: (id: string | number) => `/api/customers/${id}`,
};

/**
 * Favorites endpoints
 */
export const favoritesEndpoints = {
  list: (params?: { page?: number; per_page?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.append("page", params.page.toString());
    if (params?.per_page)
      queryParams.append("per_page", params.per_page.toString());
    const query = queryParams.toString();
    return `/api/favorites${query ? `?${query}` : ""}`;
  },
};

/**
 * General / landing endpoints
 */
export const generalEndpoints = {
  proTipCards: `/api/pro-tip-cards`,
  proTipCardDetail: (slug: string) => `/api/pro-tip-cards/${slug}`,
  checkEmail: `/api/check-email`,
};

/**
 * Memories (AI outputs) endpoints
 */
export const memoriesEndpoints = {
  list: (params?: { page?: number; per_page?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.page != null)
      queryParams.append("page", params.page.toString());
    if (params?.per_page != null)
      queryParams.append("per_page", params.per_page.toString());
    const query = queryParams.toString();
    return `/api/memories${query ? `?${query}` : ""}`;
  },
};

/**
 * Media library (business video) endpoints — R-01 / R-02
 */
export const mediaEndpoints = {
  list: (params?: {
    page?: number;
    per_page?: number;
    status?: string;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.page != null)
      queryParams.append("page", params.page.toString());
    if (params?.per_page != null)
      queryParams.append("per_page", params.per_page.toString());
    if (params?.status) queryParams.append("status", params.status);
    const query = queryParams.toString();
    return `/api/media${query ? `?${query}` : ""}`;
  },
  getById: (id: number | string) => `/api/media/${id}`,
  upload: `/api/media`,
  /** Copy a finished Generate Reel AI job into the business media library (R-19) */
  fromAi: `/api/media/from-ai`,
  deleteOne: (id: number | string) => `/api/media/${id}`,
  deleteBulk: `/api/media`,
  limits: `/api/media/limits`,
};

/**
 * Shotstack template reels — pick a template, fill its media/text slots, render
 */
export const reelTemplateEndpoints = {
  list: (params?: { category?: string; per_page?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.category) queryParams.append("category", params.category);
    if (params?.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    const query = queryParams.toString();
    return `/api/reel-templates${query ? `?${query}` : ""}`;
  },
  getById: (id: number | string) => `/api/reel-templates/${id}`,
  generate: `/api/reels/generate`,
  generationStatus: (reelId: number | string) =>
    `/api/reels/${reelId}/generation-status`,
};

/**
 * AI Auto Reels — raw video (≤ 3 min) + template → draft reel (≤ 30 s)
 */
export const autoReelEndpoints = {
  templates: `/api/auto-reels/templates`,
  create: `/api/auto-reels`,
  list: (params?: {
    page?: number;
    per_page?: number;
    status?: string;
    /** Only the auto reels the logged-in user started */
    mine?: boolean;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.page != null)
      queryParams.append("page", params.page.toString());
    if (params?.per_page != null)
      queryParams.append("per_page", params.per_page.toString());
    if (params?.status) queryParams.append("status", params.status);
    if (params?.mine) queryParams.append("mine", "1");
    const query = queryParams.toString();
    return `/api/auto-reels${query ? `?${query}` : ""}`;
  },
  getById: (id: number | string) => `/api/auto-reels/${id}`,
  retry: (id: number | string) => `/api/auto-reels/${id}/retry`,
  /** Make (or re-publish) the reel from a finished auto reel */
  publish: (id: number | string) => `/api/auto-reels/${id}/publish`,
  /** Video design in `review`: build with the user's slot choices; from `ready` / `failed` it's Edit */
  build: (id: number | string) => `/api/auto-reels/${id}/build`,
  /** Auto-built reel: a new version from the same analysis (1 credit, max 5 per reel) */
  regenerate: (id: number | string) => `/api/auto-reels/${id}/regenerate`,
  /** The business's reel credits this month */
  credits: `/api/auto-reels/credits`,
};

/**
 * Reels endpoints — R-03 / R-04 / R-09 / R-10 / R-11
 */
export const reelsEndpoints = {
  create: `/api/reels`,
  mine: (params?: {
    status?: string;
    page?: number;
    per_page?: number;
    group_by?: string;
    /** Only the reels the logged-in user created (else the whole business) */
    mine?: boolean;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append("status", params.status);
    if (params?.group_by) queryParams.append("group_by", params.group_by);
    if (params?.mine) queryParams.append("mine", "1");
    if (params?.page != null)
      queryParams.append("page", params.page.toString());
    if (params?.per_page != null)
      queryParams.append("per_page", params.per_page.toString());
    const query = queryParams.toString();
    return `/api/reels/mine${query ? `?${query}` : ""}`;
  },
  mineById: (id: number | string) => `/api/reels/mine/${id}`,
  update: (id: number | string) => `/api/reels/${id}`,
  publish: (id: number | string) => `/api/reels/${id}/publish`,
  unpublish: (id: number | string) => `/api/reels/${id}/unpublish`,
  delete: (id: number | string) => `/api/reels/${id}`,
  /** Owner: whole business, or own with mine. Staff: always their own. */
  mineStats: (params?: { mine?: boolean }) =>
    `/api/reels/mine/stats${params?.mine ? "?mine=1" : ""}`,
  mineReelStats: (id: number | string) => `/api/reels/mine/${id}/stats`,
  categories: `/api/reels/categories`,
  /** R-24: category dwell — call once when leaving a category */
  categoryDwell: (categoryId: number | string) =>
    `/api/reels/categories/${categoryId}/dwell`,
  feed: (params?: {
    category_id?: number | string;
    first_reel_id?: number | string;
    per_page?: number;
    cursor?: string;
    latitude?: number;
    longitude?: number;
    tab?: "for_you" | "following";
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.category_id != null)
      queryParams.append("category_id", String(params.category_id));
    if (params?.first_reel_id != null)
      queryParams.append("first_reel_id", String(params.first_reel_id));
    if (params?.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    if (params?.cursor) queryParams.append("cursor", params.cursor);
    if (params?.latitude != null)
      queryParams.append("latitude", String(params.latitude));
    if (params?.longitude != null)
      queryParams.append("longitude", String(params.longitude));
    if (params?.tab) queryParams.append("tab", params.tab);
    const query = queryParams.toString();
    return `/api/reels/feed${query ? `?${query}` : ""}`;
  },
  /** Freshy section: admin's reels (ads / news), newest first. Never in `feed`. */
  freshyFeed: (params?: {
    per_page?: number;
    cursor?: string;
    latitude?: number;
    longitude?: number;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    if (params?.cursor) queryParams.append("cursor", params.cursor);
    if (params?.latitude != null)
      queryParams.append("latitude", String(params.latitude));
    if (params?.longitude != null)
      queryParams.append("longitude", String(params.longitude));
    const query = queryParams.toString();
    return `/api/reels/feed/freshy${query ? `?${query}` : ""}`;
  },
  getById: (
    id: number | string,
    params?: { latitude?: number; longitude?: number },
  ) => {
    const queryParams = new URLSearchParams();
    if (params?.latitude != null)
      queryParams.append("latitude", String(params.latitude));
    if (params?.longitude != null)
      queryParams.append("longitude", String(params.longitude));
    const query = queryParams.toString();
    return `/api/reels/${id}${query ? `?${query}` : ""}`;
  },
  view: (id: number | string) => `/api/reels/${id}/view`,
  watch: (id: number | string) => `/api/reels/${id}/watch`,
  events: (id: number | string) => `/api/reels/${id}/events`,
  like: (id: number | string) => `/api/reels/${id}/like`,
  save: (id: number | string) => `/api/reels/${id}/save`,
  share: (id: number | string) => `/api/reels/${id}/share`,
  report: (id: number | string) => `/api/reels/${id}/report`,
  comments: (
    id: number | string,
    params?: { per_page?: number; cursor?: string },
  ) => {
    const queryParams = new URLSearchParams();
    if (params?.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    if (params?.cursor) queryParams.append("cursor", params.cursor);
    const query = queryParams.toString();
    return `/api/reels/${id}/comments${query ? `?${query}` : ""}`;
  },
  commentDelete: (id: number | string, commentId: number | string) =>
    `/api/reels/${id}/comments/${commentId}`,
  commentReport: (id: number | string, commentId: number | string) =>
    `/api/reels/${id}/comments/${commentId}/report`,
  /** I Want This Look sheet payload + look_tap analytics */
  look: (id: number | string) => `/api/reels/${id}/look`,
  /** Reel-tied AI try-on (multipart source_image) */
  tryOn: (id: number | string) => `/api/reels/${id}/try-on`,
};

/** Available Now — public customer list of businesses with free time left today. */
export const availableNowEndpoints = {
  list: (params?: {
    category_id?: number | null;
    latitude?: number;
    longitude?: number;
    /** Miles (backend 1–100, default 25). */
    radius_mi?: number;
    within_minutes?: number;
    page?: number;
    per_page?: number;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.category_id != null)
      queryParams.append("category_id", String(params.category_id));
    if (params?.latitude != null && params?.longitude != null) {
      queryParams.append("latitude", String(params.latitude));
      queryParams.append("longitude", String(params.longitude));
      if (params.radius_mi != null)
        queryParams.append("radius_mi", String(params.radius_mi));
    }
    if (params?.within_minutes != null)
      queryParams.append("within_minutes", String(params.within_minutes));
    if (params?.page != null) queryParams.append("page", String(params.page));
    if (params?.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    const query = queryParams.toString();
    return `/api/available-now${query ? `?${query}` : ""}`;
  },
};

/** Poll reel try-on job status */
export const tryOnEndpoints = {
  getByJobId: (jobId: string) => `/api/try-ons/${jobId}`,
};

/**
 * Saved reels — R-12 "My Looks"
 */
export const myLooksEndpoints = {
  list: (params?: {
    per_page?: number;
    cursor?: string;
    latitude?: number;
    longitude?: number;
    type?: "reels" | "ai" | "all";
    cursor_reels?: string;
    cursor_ai?: string;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    if (params?.cursor) queryParams.append("cursor", params.cursor);
    if (params?.latitude != null)
      queryParams.append("latitude", String(params.latitude));
    if (params?.longitude != null)
      queryParams.append("longitude", String(params.longitude));
    if (params?.type) queryParams.append("type", params.type);
    if (params?.cursor_reels)
      queryParams.append("cursor_reels", params.cursor_reels);
    if (params?.cursor_ai) queryParams.append("cursor_ai", params.cursor_ai);
    const query = queryParams.toString();
    return `/api/my-looks${query ? `?${query}` : ""}`;
  },
  saveAi: `/api/my-looks/ai`,
  deleteAi: (id: number | string) => `/api/my-looks/ai/${id}`,
};

/**
 * Follow businesses — R-15
 */
export const followingEndpoints = {
  list: (params?: { page?: number; per_page?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.page != null) queryParams.append("page", String(params.page));
    if (params?.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    const query = queryParams.toString();
    return `/api/following${query ? `?${query}` : ""}`;
  },
};

/**
 * Business followers (owner reads who follows their business)
 */
export const businessFollowersEndpoints = {
  list: (params?: {
    page?: number;
    per_page?: number;
    search?: string;
    business_id?: number | string;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.page != null) queryParams.append("page", String(params.page));
    if (params?.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    if (params?.search) queryParams.append("search", params.search);
    if (params?.business_id != null)
      queryParams.append("business_id", String(params.business_id));
    const query = queryParams.toString();
    return `/api/business/followers${query ? `?${query}` : ""}`;
  },
};

/**
 * Flagged content — R-14
 */
export const reportsEndpoints = {
  reasons: `/api/reports/reasons`,
  reasonsFor: (type: string) =>
    `/api/reports/reasons?type=${encodeURIComponent(type)}`,
  submit: `/api/reports`,
};

/**
 * App feedback (Account settings → Feedback), emailed to the admin
 */
export const feedbackEndpoints = {
  list: `/api/feedback`,
  submit: `/api/feedback`,
};

/**
 * Ask users to rate FreshPass in the App Store / Google Play (server decides who and when)
 */
export const appReviewPromptEndpoints = {
  prompt: `/api/app-review-prompt`,
};

/**
 * FreshPass Support (in-app requests)
 */
export const supportEndpoints = {
  topics: `/api/support-requests/topics`,
  submit: `/api/support-requests`,
};

/**
 * FreshPass Gives Back (subscriber goal banner + family recommendations)
 */
export const givesBackEndpoints = {
  banner: `/api/gives-back/banner`,
  recommend: `/api/gives-back/recommend`,
  mine: (page = 1, perPage = 15) =>
    `/api/gives-back/my-recommendations?page=${page}&per_page=${perPage}`,
};

/**
 * Product inventory endpoints
 */
export const productEndpoints = {
  mine: (params?: {
    category?: string;
    stock?: string;
    published?: string;
    page?: number;
    per_page?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.category) q.append("category", params.category);
    if (params?.stock) q.append("stock", params.stock);
    if (params?.published) q.append("published", params.published);
    if (params?.page != null) q.append("page", String(params.page));
    if (params?.per_page != null) q.append("per_page", String(params.per_page));
    const query = q.toString();
    return `/api/products/mine${query ? `?${query}` : ""}`;
  },
  mineById: (id: string | number) => `/api/products/mine/${id}`,
  /** Customer/guest: the product as it is now (404 once deleted or unpublished). */
  byId: (id: string | number) => `/api/products/${id}`,
  create: `/api/products`,
  update: (id: string | number) => `/api/products/${id}`,
  delete: (id: string | number, force?: boolean) =>
    `/api/products/${id}${force ? "?force=true" : ""}`,
  checkout: `/api/payment-sheet/product-checkout`,
  deliveryOptions: `/api/business/delivery-options`,
};

/**
 * Customer order endpoints
 */
export const orderEndpoints = {
  list: (params?: {
    status?: string;
    per_page?: number;
    page?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.status) q.append("status", params.status);
    if (params?.per_page != null) q.append("per_page", String(params.per_page));
    if (params?.page != null) q.append("page", String(params.page));
    const query = q.toString();
    return `/api/orders${query ? `?${query}` : ""}`;
  },
  getById: (id: string | number) => `/api/orders/${id}`,
  business: (params?: {
    status?: string;
    search?: string;
    from?: string;
    to?: string;
    sort?: string;
    per_page?: number;
    page?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.status) q.append("status", params.status);
    if (params?.search) q.append("search", params.search);
    if (params?.from) q.append("from", params.from);
    if (params?.to) q.append("to", params.to);
    if (params?.sort) q.append("sort", params.sort);
    if (params?.per_page != null) q.append("per_page", String(params.per_page));
    if (params?.page != null) q.append("page", String(params.page));
    const query = q.toString();
    return `/api/orders/business${query ? `?${query}` : ""}`;
  },
  businessById: (id: string | number) => `/api/orders/business/${id}`,
  businessStats: `/api/orders/business/stats`,
  updateStatus: (id: string | number) => `/api/orders/${id}/status`,
  shippingDetails: (id: string | number) =>
    `/api/orders/${id}/shipping-details`,
  /** Customer: Cancel Order (before shipment) or Request Return (within the return window). */
  refundRequest: (id: string | number) => `/api/orders/${id}/refund-request`,
  /** Customer: Report a Problem (damaged, wrong item, never arrived) on a delivered order. */
  report: (id: string | number) => `/api/orders/${id}/report`,
  /** Customer: tracking number for an approved return sent by shipping. */
  tracking: (id: string | number) => `/api/orders/${id}/tracking`,
  /** Customer: ask FreshPass to review (declined, or seller missed 3 business days). */
  escalate: (id: string | number) =>
    `/api/orders/${id}/refund-request/escalate`,
  /** Seller: approve / decline the customer's request. */
  businessRefundRequest: (id: string | number) =>
    `/api/orders/business/${id}/refund-request`,
  /** Seller: refund an order cancelled without a refund (`canRefund`). */
  businessRefund: (id: string | number) =>
    `/api/orders/business/${id}/refund`,
  /** Seller: the returned item arrived → refund (`canConfirmReceipt`). */
  businessConfirmReceipt: (id: string | number) =>
    `/api/orders/business/${id}/confirm-receipt`,
};

const marketplacePageQuery = (params?: {
  search?: string;
  category?: string;
  filter?: string;
  page?: number;
  per_page?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.search) q.append("search", params.search);
  if (params?.category) q.append("category", params.category);
  if (params?.filter) q.append("filter", params.filter);
  if (params?.page != null) q.append("page", String(params.page));
  if (params?.per_page != null) q.append("per_page", String(params.per_page));
  const query = q.toString();
  return query ? `?${query}` : "";
};

/**
 * Marketplace catalog, categories, favourites and product reviews.
 * Catalog / categories / reviews work with the guest token too.
 */
export const marketplaceEndpoints = {
  products: (params?: {
    search?: string;
    category?: string;
    filter?: string;
    page?: number;
    per_page?: number;
  }) => `/api/products${marketplacePageQuery(params)}`,
  /** `inMarketplace` = only categories that have live Marketplace products. */
  categories: (inMarketplace?: boolean) =>
    `/api/product-categories${inMarketplace ? "?in_marketplace=1" : ""}`,
  favorite: (id: string | number) => `/api/products/${id}/favorite`,
  favorites: (params?: { page?: number; per_page?: number }) =>
    `/api/products/favorites${marketplacePageQuery(params)}`,
  reviews: (
    id: string | number,
    params?: { page?: number; per_page?: number },
  ) => `/api/products/${id}/reviews${marketplacePageQuery(params)}`,
  /** POST (multipart) writes / replaces, DELETE removes the own review. */
  review: (id: string | number) => `/api/products/${id}/reviews`,
};

/**
 * Shop & Earn, customer side: products sold by outside retailers. Their ids
 * can equal salon product ids, so they never use /api/products/{id}.
 */
export const retailerProductEndpoints = {
  list: (params?: Record<string, string | number | undefined>) =>
    `/api/products${shopEarnQuery({ seller: "retailer", ...params })}`,
  favorites: (params?: { page?: number; per_page?: number }) =>
    `/api/products/favorites${shopEarnQuery({ seller: "retailer", ...params })}`,
  detail: (id: string | number, promotionId?: number | null) =>
    `/api/retailer-products/${id}${shopEarnQuery({ promotion_id: promotionId ?? undefined })}`,
  /** POST at every Buy tap; the answer's url is used once. */
  shop: (id: string | number) => `/api/retailer-products/${id}/shop`,
  favorite: (id: string | number) => `/api/retailer-products/${id}/favorite`,
};

/** Shop & Earn, pro side (pilot pros, business mode). */
export const shopEarnEndpoints = {
  products: (params?: Record<string, string | number | undefined>) =>
    `/api/shop-earn/products${shopEarnQuery(params)}`,
  product: (id: string | number) => `/api/shop-earn/products/${id}`,
  promotions: (params?: Record<string, string | number | undefined>) =>
    `/api/shop-earn/promotions${shopEarnQuery(params)}`,
  /** POST creates (no id), PUT changes a recommendation. */
  promotion: (id?: string | number) =>
    `/api/shop-earn/promotions${id != null ? `/${id}` : ""}`,
  withdraw: (id: string | number) => `/api/shop-earn/promotions/${id}/withdraw`,
  earnings: (params?: Record<string, string | number | undefined>) =>
    `/api/shop-earn/earnings${shopEarnQuery(params)}`,
  statements: (params?: { page?: number; per_page?: number }) =>
    `/api/shop-earn/statements${shopEarnQuery(params)}`,
  statement: (
    id: string | number,
    params?: { page?: number; per_page?: number },
  ) => `/api/shop-earn/statements/${id}${shopEarnQuery(params)}`,
};

function shopEarnQuery(
  params?: Record<string, string | number | undefined>,
): string {
  const q = new URLSearchParams();
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (value == null || value === "") return;
    q.append(key, String(value));
  });
  const query = q.toString();
  return query ? `?${query}` : "";
}

/** Account-saved Marketplace cart (signed-in customers only). */
export const cartEndpoints = {
  cart: `/api/cart`,
  count: `/api/cart/count`,
  items: `/api/cart/items`,
  /** Cart line id, not the product id. */
  item: (id: string | number) => `/api/cart/items/${id}`,
};

/**
 * Hiring (job posts). Customer reads work with the public token too;
 * owner writes need business mode.
 */
const jobPageQuery = (params?: {
  status?: string;
  page?: number;
  per_page?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.status) q.append("status", params.status);
  if (params?.page != null) q.append("page", String(params.page));
  if (params?.per_page != null) q.append("per_page", String(params.per_page));
  const query = q.toString();
  return query ? `?${query}` : "";
};

/** Find Jobs query: only the values that are set; booleans as 1 / 0. */
const jobSearchQuery = (params: Record<string, unknown>) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value == null || value === "") return;
    q.append(
      key,
      typeof value === "boolean" ? (value ? "1" : "0") : String(value),
    );
  });
  const query = q.toString();
  return query ? `?${query}` : "";
};

export const jobEndpoints = {
  /** Find Jobs: open posts from every business (guest token works). */
  list: (params: Record<string, unknown>) =>
    `/api/job-posts${jobSearchQuery(params)}`,
  /** Signed-in user's saved posts, most recently saved first. */
  saved: (params?: { page?: number; per_page?: number }) =>
    `/api/job-posts/saved${jobPageQuery(params)}`,
  /** POST = save, DELETE = unsave. */
  save: (id: string | number) => `/api/job-posts/${id}/save`,
  /** PATCH { status } — owner, business mode. */
  applicationStatus: (postId: string | number, applicationId: string | number) =>
    `/api/job-posts/mine/${postId}/applications/${applicationId}`,
  /** Open posts of one business, newest first. */
  businessPosts: (
    businessId: string | number,
    params?: { page?: number; per_page?: number },
  ) => `/api/businesses/${businessId}/job-posts${jobPageQuery(params)}`,
  /** 404 once closed, expired, removed or deleted. */
  byId: (id: string | number) => `/api/job-posts/${id}`,
  apply: (id: string | number) => `/api/job-posts/${id}/apply`,
  myApplications: (params?: { page?: number; per_page?: number }) =>
    `/api/job-applications/mine${jobPageQuery(params)}`,
  mine: (params?: { status?: string; page?: number; per_page?: number }) =>
    `/api/job-posts/mine${jobPageQuery(params)}`,
  mineById: (id: string | number) => `/api/job-posts/mine/${id}`,
  applications: (
    id: string | number,
    params?: { status?: string; page?: number; per_page?: number },
  ) => `/api/job-posts/mine/${id}/applications${jobPageQuery(params)}`,
  create: `/api/job-posts`,
  update: (id: string | number) => `/api/job-posts/${id}`,
  delete: (id: string | number) => `/api/job-posts/${id}`,
};

/**
 * Slot Offers (Last-Minute Deals) endpoints
 */
export const slotOfferEndpoints = {
  create: `/api/slot-offers`,
  patch: (id: number | string) => `/api/slot-offers/${id}`,
  mine: (params?: {
    status?: string;
    per_page?: number;
    page?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.status) q.append("status", params.status);
    if (params?.per_page != null) q.append("per_page", String(params.per_page));
    if (params?.page != null) q.append("page", String(params.page));
    const query = q.toString();
    return `/api/slot-offers/mine${query ? `?${query}` : ""}`;
  },
  list: (params?: {
    category_id?: number;
    category_ids?: number[];
    date?: string;
    min_price?: number;
    max_price?: number;
    per_page?: number;
    page?: number;
    latitude?: number | null;
    longitude?: number | null;
  }) => {
    const q = new URLSearchParams();
    if (params?.category_id != null)
      q.append("category_id", String(params.category_id));
    (params?.category_ids ?? []).forEach((id) =>
      q.append("category_ids[]", String(id)),
    );
    if (params?.date) q.append("date", params.date);
    if (params?.min_price != null)
      q.append("min_price", String(params.min_price));
    if (params?.max_price != null)
      q.append("max_price", String(params.max_price));
    if (params?.per_page != null) q.append("per_page", String(params.per_page));
    if (params?.page != null) q.append("page", String(params.page));
    // Send both or neither (server: 20 miles from the customer).
    if (
      typeof params?.latitude === "number" &&
      Number.isFinite(params.latitude) &&
      typeof params?.longitude === "number" &&
      Number.isFinite(params.longitude)
    ) {
      q.append("latitude", String(params.latitude));
      q.append("longitude", String(params.longitude));
    }
    const query = q.toString();
    return `/api/slot-offers${query ? `?${query}` : ""}`;
  },
  detail: (id: number | string) => `/api/slot-offers/${id}`,
};

// ── Master Classes (backend guide 13) ───────────────────────────────

function mcQuery(params: Record<string, unknown>): string {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    if (Array.isArray(value)) {
      if (value.length) q.append(key, value.join(","));
      return;
    }
    q.append(key, String(value));
  });
  const query = q.toString();
  return query ? `?${query}` : "";
}

export const masterClassEndpoints = {
  /** Pro: own classes per tab, with `counts`. */
  mine: (params: { tab: string; page?: number; per_page?: number }) =>
    `/api/master-classes/mine${mcQuery(params)}`,
  create: `/api/master-classes`,
  byId: (id: number | string) => `/api/master-classes/${id}`,
  duplicate: (id: number | string) => `/api/master-classes/${id}/duplicate`,
  cancel: (id: number | string) => `/api/master-classes/${id}/cancel`,
  enrollments: (
    id: number | string,
    params: { page?: number; per_page?: number } = {},
  ) => `/api/master-classes/${id}/enrollments${mcQuery(params)}`,
  /** Public: classes listed in Deals right now (category_ids comma-separated). */
  list: (
    params: {
      latitude?: number;
      longitude?: number;
      radius_mi?: number;
      category_ids?: number[];
      business_id?: number;
      page?: number;
      per_page?: number;
    } = {},
  ) => `/api/master-classes${mcQuery(params)}`,
  /** $50 listing fee (publish or renew), platform account. */
  listingPaymentSheet: `/api/payment-sheet/class-listing`,
  /** Student seat, direct charge on the pro's account. */
  enrollmentPaymentSheet: `/api/payment-sheet/class-enrollment`,
};

export const classEnrollmentEndpoints = {
  list: (params: { status?: string; page?: number; per_page?: number } = {}) =>
    `/api/class-enrollments${mcQuery(params)}`,
  byId: (id: number | string) => `/api/class-enrollments/${id}`,
  cancel: (id: number | string) => `/api/class-enrollments/${id}/cancel`,
};

/** Profile Promotions (owner offers, included in the plan — not an IAP). */
export const promotionEndpoints = {
  mine: (params: { status?: string; page?: number; per_page?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.status) q.append("status", params.status);
    if (params.page != null) q.append("page", String(params.page));
    if (params.per_page != null) q.append("per_page", String(params.per_page));
    const query = q.toString();
    return `/api/promotions/mine${query ? `?${query}` : ""}`;
  },
  mineById: (id: number | string) => `/api/promotions/mine/${id}`,
  create: `/api/promotions`,
  /** POST (multipart with image) or PATCH (no image) */
  update: (id: number | string) => `/api/promotions/${id}`,
  status: (id: number | string) => `/api/promotions/${id}/status`,
  remove: (id: number | string) => `/api/promotions/${id}`,
  /** Customer: chip + open offers on a business profile (guest token ok) */
  forBusiness: (businessId: number | string, source = "profile") =>
    `/api/businesses/${businessId}/promotions?source=${encodeURIComponent(source)}`,
  /** Customer: one offer (counts a view) */
  publicById: (id: number | string, source?: string, claim?: string) => {
    const q = new URLSearchParams();
    if (claim) q.append("claim", claim);
    if (source) q.append("source", source);
    const query = q.toString();
    return `/api/promotions/${id}${query ? `?${query}` : ""}`;
  },
};

/** Ambassador & Affiliate ranks (Phase 3): points, invitations, applications. */
export const rankEndpoints = {
  profile: `/api/rank`,
  invitations: `/api/rank/invitations`,
  invitationShown: (id: number | string) => `/api/rank/invitations/${id}/shown`,
  invitationDismiss: (id: number | string) =>
    `/api/rank/invitations/${id}/dismiss`,
  apply: `/api/rank/apply`,
  applications: `/api/rank/applications`,
  applicationSeen: (id: number | string) =>
    `/api/rank/applications/${id}/seen`,
  points: (page = 1, perPage = 20) =>
    `/api/rank/points?page=${page}&per_page=${perPage}`,
};

/** Public fan profiles, member follow + block (Phase 4, Phase 9 §2–3). */
export const fanProfileEndpoints = {
  mine: `/api/fan-profile`,
  byUsername: (username: string) =>
    `/api/fan-profile/${encodeURIComponent(username)}`,
  reels: (username: string, cursor?: string | null, perPage = 12) => {
    const q = new URLSearchParams();
    q.append("per_page", String(perPage));
    if (cursor) q.append("cursor", cursor);
    return `/api/fan-profile/${encodeURIComponent(username)}/reels?${q.toString()}`;
  },
  follow: (userId: number | string) => `/api/fan-profile/follow/${userId}`,
  block: (userId: number | string) => `/api/fan-profile/block/${userId}`,
  followers: (page = 1, perPage = 20) =>
    `/api/fan-profile/followers?page=${page}&per_page=${perPage}`,
  following: (page = 1, perPage = 20) =>
    `/api/fan-profile/following?page=${page}&per_page=${perPage}`,
  blocked: `/api/fan-profile/blocked`,
  usernameAvailable: (username: string) =>
    `/api/fan-profile/username-available?username=${encodeURIComponent(username)}`,
};

/** Trackable share links for a reel, business or product (Phase 5 Part A). */
export const shareLinkEndpoints = {
  /** POST { type, id } — returns the existing link when there is one */
  create: `/api/share-links`,
  list: (page = 1, perPage = 20) =>
    `/api/share-links?page=${page}&per_page=${perPage}`,
  stats: (id: number | string) => `/api/share-links/${id}/stats`,
};

/** Member-to-pro video sharing (Phase 5 Part B). */
export const sharedReelEndpoints = {
  /** Member, multipart */
  create: `/api/shared-reels`,
  sent: (page = 1, perPage = 20) =>
    `/api/shared-reels/sent?page=${page}&per_page=${perPage}`,
  resend: (id: number | string) => `/api/shared-reels/${id}/resend`,
  /** Pro (business mode); status omitted = all */
  received: (status?: string, page = 1, perPage = 20) => {
    const q = new URLSearchParams();
    if (status) q.append("status", status);
    q.append("page", String(page));
    q.append("per_page", String(perPage));
    return `/api/shared-reels/received?${q.toString()}`;
  },
  accept: (id: number | string) => `/api/shared-reels/${id}/accept`,
  decline: (id: number | string) => `/api/shared-reels/${id}/decline`,
};

/** Weekly Challenge (Phase 6): members vote, pros enter. */
export const challengeEndpoints = {
  current: `/api/challenges/current`,
  byId: (id: number | string) => `/api/challenges/${id}`,
  entries: (categoryId: number | string, page = 1, perPage = 20) =>
    `/api/challenges/categories/${categoryId}/entries?page=${page}&per_page=${perPage}`,
  /** POST, no body */
  vote: (entryId: number | string) => `/api/challenges/entries/${entryId}/vote`,
  /** 404 until winners are announced */
  winners: (id: number | string) => `/api/challenges/${id}/winners`,
  spotlight: `/api/challenges/spotlight`,
  past: (page = 1, perPage = 10) =>
    `/api/challenges/past?page=${page}&per_page=${perPage}`,
  /** Business owners only (403 without a business) */
  pro: `/api/challenges/pro`,
  /** POST { reel_id } (challenge_category_id optional, from the reel) */
  submitEntry: (challengeId: number | string) =>
    `/api/challenges/${challengeId}/entries`,
  /** Pro's own reels that can enter this week (2C guide §3) */
  eligibleReels: (page = 1, perPage = 20) =>
    `/api/challenges/pro/eligible-reels?page=${page}&per_page=${perPage}`,
  /** Members: one mixed reel list for the Challenges tab (2C guide §6) */
  feed: (page = 1, perPage = 10) =>
    `/api/challenges/feed?page=${page}&per_page=${perPage}`,
};

/** Affiliate product promotion, affiliate side (Phase 7 Part A, Phase 9 §8). */
export const affiliateEndpoints = {
  products: (search?: string | null, page = 1, perPage = 20) => {
    const q = new URLSearchParams();
    const term = search?.trim();
    if (term) q.append("search", term);
    q.append("page", String(page));
    q.append("per_page", String(perPage));
    return `/api/affiliate/products?${q.toString()}`;
  },
  /** POST { product_id, reuse_reel?, reel_id? } */
  createApplication: `/api/affiliate/applications`,
  /** status omitted = all */
  applications: (status?: string | null, page = 1, perPage = 20) => {
    const q = new URLSearchParams();
    if (status) q.append("status", status);
    q.append("page", String(page));
    q.append("per_page", String(perPage));
    return `/api/affiliate/applications?${q.toString()}`;
  },
  /** POST, no body → { product_id } */
  click: (code: string) =>
    `/api/affiliate/clicks/${encodeURIComponent(code)}`,
  earnings: `/api/affiliate/earnings`,
  /** from / to = YYYY-MM-DD by sale date */
  commissions: (
    params: {
      status?: string | null;
      from?: string | null;
      to?: string | null;
      page?: number;
      perPage?: number;
    } = {},
  ) => {
    const q = new URLSearchParams();
    if (params.status) q.append("status", params.status);
    if (params.from) q.append("from", params.from);
    if (params.to) q.append("to", params.to);
    q.append("page", String(params.page ?? 1));
    q.append("per_page", String(params.perPage ?? 20));
    return `/api/affiliate/commissions?${q.toString()}`;
  },
  payouts: (page = 1, perPage = 20) =>
    `/api/affiliate/payouts?page=${page}&per_page=${perPage}`,
  /** GET, refreshes the Stripe status */
  payoutAccount: `/api/affiliate/payout-account`,
  /** POST { return_url } → { url } (single use, short-lived) */
  payoutOnboarding: `/api/affiliate/payout-account/onboarding`,
};

/** Affiliate product promotion, pro side (Phase 7 Part B, business owners). */
export const businessAffiliateEndpoints = {
  /** GET settings, PUT { is_promotable, commission_percentage } */
  productSettings: (productId: number | string) =>
    `/api/business/affiliates/products/${productId}`,
  applications: (
    params: {
      status?: string | null;
      productId?: number | string | null;
      page?: number;
      perPage?: number;
    } = {},
  ) => {
    const q = new URLSearchParams();
    if (params.status) q.append("status", params.status);
    if (params.productId != null && params.productId !== "") {
      q.append("product_id", String(params.productId));
    }
    q.append("page", String(params.page ?? 1));
    q.append("per_page", String(params.perPage ?? 20));
    return `/api/business/affiliates/applications?${q.toString()}`;
  },
  approve: (id: number | string) =>
    `/api/business/affiliates/applications/${id}/approve`,
  /** Optional { reason } (max 255) */
  decline: (id: number | string) =>
    `/api/business/affiliates/applications/${id}/decline`,
  /** Optional { reason } (max 255) */
  revoke: (id: number | string) =>
    `/api/business/affiliates/applications/${id}/revoke`,
  /** Seller summary (QA guide Part 4 §3); no period = all time */
  sales: (
    params: { period?: "this_month" | null; page?: number; perPage?: number } = {},
  ) => {
    const q = new URLSearchParams();
    if (params.period) q.append("period", params.period);
    q.append("page", String(params.page ?? 1));
    q.append("per_page", String(params.perPage ?? 20));
    return `/api/business/affiliates/sales?${q.toString()}`;
  },
};

/** Reels posted by Ambassadors / Affiliates (Phase 9 §7). */
export const memberReelEndpoints = {
  list: (page = 1, perPage = 20) =>
    `/api/member-reels?page=${page}&per_page=${perPage}`,
  /** POST multipart (look / product own video) */
  create: `/api/member-reels`,
  byId: (id: number | string) => `/api/member-reels/${id}`,
  /** DELETE */
  remove: (id: number | string) => `/api/member-reels/${id}`,
  /** Pros with a completed visit (backend: coming; 404 until live) */
  pros: `/api/member-reels/pros`,
};

/** Freshy how-to videos, uploaded by the admin. Not part of any reel feed. */
export const tutorialEndpoints = {
  list: (audience: "pros" | "customers") =>
    `/api/tutorials?audience=${audience}`,
};

/** Freshy official profile: updates list + one update (public or user token). */
export const freshyEndpoints = {
  updates: (params: { page?: number; per_page?: number; type?: string }) => {
    const queryParams = new URLSearchParams();
    if (params.page != null) queryParams.append("page", String(params.page));
    if (params.per_page != null)
      queryParams.append("per_page", String(params.per_page));
    if (params.type) queryParams.append("type", params.type);
    const query = queryParams.toString();
    return `/api/freshy/updates${query ? `?${query}` : ""}`;
  },
  update: (id: number | string) => `/api/freshy/updates/${id}`,
};
