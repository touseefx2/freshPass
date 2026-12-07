import i18n from "i18next";
import { ApiService } from "@/src/services/api";
import {
  affiliateEndpoints,
  businessAffiliateEndpoints,
} from "@/src/services/endpoints";
import type {
  AffiliateApplicant,
  AffiliateApplication,
  AffiliateApplicationCounts,
  AffiliateApplicationProduct,
  AffiliateApplicationsPage,
  AffiliateApplicationStatus,
  AffiliateBusiness,
  AffiliateClickResult,
  AffiliateCommission,
  AffiliateCommissionsPage,
  AffiliateCommissionsParams,
  AffiliateCommissionStatus,
  AffiliateEarnings,
  AffiliatePagination,
  AffiliatePayout,
  AffiliatePayoutAccount,
  AffiliatePayoutAccountStatus,
  AffiliatePayoutsPage,
  AffiliatePayoutStatus,
  AffiliateProduct,
  AffiliateProductsPage,
  AffiliateReelPreview,
  AffiliateThisMonth,
  AffiliateTrackingLink,
  ApplyAffiliateBody,
  BusinessAffiliateApplicationsPage,
  BusinessAffiliateApplicationsParams,
  BusinessAffiliateSale,
  BusinessAffiliateSales,
  BusinessAffiliateSalesPeriod,
  BusinessAffiliateSalesProduct,
  BusinessTopAffiliate,
  ProductAffiliateSettings,
  UpdateProductAffiliateBody,
} from "@/src/types/affiliateProgram";

/**
 * Affiliate product promotion (backend Phase 7 + Phase 9 §8).
 * Rates, the minimum payout and every window are admin settings read from the
 * responses. Payouts are automatic: there is no request-payout call.
 * Errors from ApiService keep `.status` and `.data`, so callers can check
 * 403 / 404 and read 422 messages with getApiFieldError / err.message.
 */

type Envelope<T> = { success: boolean; message?: string; data: T };
type AnyRecord = Record<string, unknown>;

const asRecord = (v: unknown): AnyRecord | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as AnyRecord) : null;
const toNum = (v: unknown, fallback = 0): number => {
  if (v == null || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const toNumOrNull = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const toText = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v : null;
const toBool = (v: unknown): boolean =>
  v === true || v === 1 || v === "1" || v === "true";
const toList = (...candidates: unknown[]): unknown[] => {
  for (const c of candidates) if (Array.isArray(c)) return c;
  return [];
};
const pickEnum = <T extends string>(
  v: unknown,
  allowed: readonly T[],
  fallback: T,
): T => (allowed.includes(v as T) ? (v as T) : fallback);

/** `data`, or `data.data` when the dev API wraps it once more. */
function readData(response: unknown): AnyRecord {
  const d = asRecord(asRecord(response)?.data) ?? {};
  const inner = asRecord(d.data);
  // Only unwrap when the outer level is just a wrapper
  return inner && Object.keys(d).length === 1 ? inner : d;
}

function readMessage(response: unknown): string | null {
  return toText(asRecord(response)?.message);
}

/** `success: false` in a 2xx body → throw with the server's message. */
function ensureSuccess(response: unknown): void {
  if (asRecord(response)?.success === false) {
    throw new Error(readMessage(response) ?? i18n.t("somethingWentWrong"));
  }
}

function readPagination(
  d: AnyRecord,
  page: number,
  count: number,
): AffiliatePagination {
  const meta = asRecord(d.pagination) ?? asRecord(d.meta);
  if (!meta) {
    // No paging info: everything came in one page
    return { current_page: page, last_page: page, total: count };
  }
  return {
    current_page: toNum(meta.current_page, page),
    last_page: Math.max(1, toNum(meta.last_page, page)),
    total: toNum(meta.total, count),
  };
}

const APPLICATION_STATUSES = [
  "pending",
  "approved",
  "declined",
  "revoked",
] as const satisfies readonly AffiliateApplicationStatus[];

const COMMISSION_STATUSES = [
  "pending",
  "pending_delivery",
  "return_window",
  "available",
  "paid",
  "on_hold",
  "reversed",
] as const satisfies readonly AffiliateCommissionStatus[];

const PAYOUT_STATUSES = [
  "processing",
  "paid",
  "failed",
] as const satisfies readonly AffiliatePayoutStatus[];

const ACCOUNT_STATUSES = [
  "not_started",
  "incomplete",
  "pending_verification",
  "ready",
] as const satisfies readonly AffiliatePayoutAccountStatus[];

/** Tracking codes are 12 lowercase letters and digits (Phase 7 step 3). */
export const AFFILIATE_CODE_PATTERN = /^[a-z0-9]{12}$/;

export function isValidAffiliateCode(code: unknown): code is string {
  return typeof code === "string" && AFFILIATE_CODE_PATTERN.test(code);
}

// ── Normalisers ──

function normalizeBusiness(raw: unknown): AffiliateBusiness | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    title: toText(r.title) ?? toText(r.name) ?? "",
    image_url: toText(r.image_url),
  };
}

function normalizeAppProduct(raw: unknown): AffiliateApplicationProduct | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    name: toText(r.name) ?? "",
    image_url: toText(r.image_url),
    price: toNumOrNull(r.price),
  };
}

export function normalizeAffiliateReelPreview(
  raw: unknown,
): AffiliateReelPreview | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const video = asRecord(r.video);
  return {
    id: toNum(r.id),
    caption: toText(r.caption),
    thumbnail_url: toText(r.thumbnail_url) ?? toText(video?.thumbnail_url),
    video_url: toText(r.video_url) ?? toText(video?.playback_url),
    duration_seconds: toNumOrNull(r.duration_seconds ?? video?.duration_seconds),
  };
}

function normalizeApplicant(raw: unknown): AffiliateApplicant | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    name: toText(r.name) ?? "",
    username: toText(r.username),
    photo_url: toText(r.photo_url),
    followers_count: toNumOrNull(r.followers_count),
    reels_count: toNumOrNull(r.reels_count),
  };
}

function normalizeTrackingLink(raw: unknown): AffiliateTrackingLink | null {
  const r = asRecord(raw);
  const url = toText(r?.url);
  const code = toText(r?.code);
  if (!r || (!url && !code)) return null;
  return {
    url: url ?? "",
    code: code ?? "",
    clicks_count: toNum(r.clicks_count),
    orders_count: toNum(r.orders_count),
    earned_amount: toNumOrNull(r.earned_amount),
  };
}

export function normalizeAffiliateProduct(
  raw: unknown,
): AffiliateProduct | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    name: toText(r.name) ?? "",
    brand: toText(r.brand),
    category: toText(r.category),
    image_url: toText(r.image_url) ?? toText(r.imageUri),
    price: toNum(r.price),
    commission_percentage: toNum(r.commission_percentage),
    business: normalizeBusiness(r.business),
  };
}

export function normalizeAffiliateApplication(
  raw: unknown,
): AffiliateApplication | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const status = pickEnum(r.status, APPLICATION_STATUSES, "pending");
  return {
    id: toNum(r.id),
    status,
    status_label: toText(r.status_label) ?? status,
    applied_at: toText(r.applied_at) ?? toText(r.created_at),
    reviewed_at: toText(r.reviewed_at),
    review_reason: toText(r.review_reason),
    commission_percentage: toNumOrNull(r.commission_percentage),
    product: normalizeAppProduct(r.product),
    business: normalizeBusiness(r.business),
    affiliate: normalizeApplicant(r.affiliate),
    reel_reuse_requested: toBool(r.reel_reuse_requested),
    reel: normalizeAffiliateReelPreview(r.reel),
    // QA Fix 09: the plan sent with A2 (not in the guide yet; asked)
    promotion_plan: toText(r.promotion_plan) ?? toText(r.plan),
    // Only kept while approved, as the guide says
    tracking_link:
      status === "approved" ? normalizeTrackingLink(r.tracking_link) : null,
  };
}

export function normalizePayoutAccount(
  raw: unknown,
): AffiliatePayoutAccount | null {
  const r = asRecord(raw);
  if (!r) return null;
  return {
    status: pickEnum(r.status, ACCOUNT_STATUSES, "not_started"),
    can_receive_payouts: toBool(r.can_receive_payouts),
    on_hold: toBool(r.on_hold),
  };
}

function normalizeThisMonth(raw: unknown): AffiliateThisMonth | null {
  const r = asRecord(raw);
  if (!r) return null;
  return {
    sales: toNum(r.sales),
    earned: toNum(r.earned),
    paid: toNum(r.paid),
  };
}

export function normalizeAffiliateEarnings(raw: unknown): AffiliateEarnings {
  const r = asRecord(raw) ?? {};
  const available = toNum(r.available);
  const owed = toNum(r.owed);
  return {
    available,
    pending: toNum(r.pending),
    owed,
    paid: toNum(r.paid),
    payable: r.payable == null ? available - owed : toNum(r.payable),
    minimum_payout: toNumOrNull(r.minimum_payout),
    payout_account: normalizePayoutAccount(r.payout_account),
    this_month: normalizeThisMonth(r.this_month),
  };
}

export function normalizeAffiliateCommission(
  raw: unknown,
): AffiliateCommission | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const status = pickEnum(r.status, COMMISSION_STATUSES, "pending");
  return {
    id: toNum(r.id),
    order_id: toNumOrNull(r.order_id),
    status,
    status_label: toText(r.status_label) ?? status,
    product: normalizeAppProduct(r.product),
    business: normalizeBusiness(r.business),
    eligible_sale_amount: toNum(r.eligible_sale_amount),
    discount_amount: toNum(r.discount_amount),
    commission_rate: toNum(r.commission_rate),
    commission_amount: toNum(r.commission_amount),
    return_window_closes_at: toText(r.return_window_closes_at),
    available_at: toText(r.available_at),
    paid_at: toText(r.paid_at),
    reversed_at: toText(r.reversed_at),
    reversal_reason: toText(r.reversal_reason),
    owed_back: toNum(r.owed_back),
    created_at: toText(r.created_at),
  };
}

export function normalizeAffiliatePayout(raw: unknown): AffiliatePayout | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    amount: toNum(r.amount),
    // Upper case for Intl / formatRewardMoney
    currency: (toText(r.currency) ?? "USD").toUpperCase(),
    status: pickEnum(r.status, PAYOUT_STATUSES, "processing"),
    paid_at: toText(r.paid_at),
    failed_at: toText(r.failed_at),
    created_at: toText(r.created_at),
  };
}

export function normalizeProductAffiliateSettings(
  raw: unknown,
): ProductAffiliateSettings {
  const r = asRecord(raw) ?? {};
  return {
    is_promotable: toBool(r.is_promotable),
    commission_percentage: toNumOrNull(r.commission_percentage),
    min_percentage: toNumOrNull(r.min_percentage),
    max_percentage: toNumOrNull(r.max_percentage),
  };
}

function normalizeCounts(raw: unknown): AffiliateApplicationCounts | null {
  const r = asRecord(raw);
  if (!r) return null;
  return {
    pending: toNum(r.pending),
    approved: toNum(r.approved),
    declined: toNum(r.declined),
    revoked: toNum(r.revoked),
  };
}

const applicationList = (list: unknown[]): AffiliateApplication[] =>
  list
    .map(normalizeAffiliateApplication)
    .filter((a): a is AffiliateApplication => a != null);

/** `data.application`, or the object sent straight in `data`; null if neither. */
function readApplication(response: unknown): AffiliateApplication | null {
  const d = readData(response);
  return (
    normalizeAffiliateApplication(d.application) ??
    normalizeAffiliateApplication(d)
  );
}

/**
 * Rough commission on today's price (the real one uses the price paid).
 * Rounded to cents; null when either number is missing.
 */
export function estimateCommissionPerSale(
  price: number | null | undefined,
  percentage: number | null | undefined,
): number | null {
  if (price == null || percentage == null) return null;
  if (!Number.isFinite(price) || !Number.isFinite(percentage)) return null;
  return Math.round(price * percentage) / 100;
}

// ── Part A. Affiliate side ──

/** A1. GET /api/affiliate/products — listed Marketplace products open to affiliates */
export async function fetchAffiliateProducts(
  params: { search?: string | null; page?: number; perPage?: number } = {},
): Promise<AffiliateProductsPage> {
  const page = params.page ?? 1;
  const response = await ApiService.get<Envelope<unknown>>(
    affiliateEndpoints.products(params.search, page, params.perPage ?? 20),
  );
  const d = readData(response);
  const products = toList(d.products, d.data)
    .map(normalizeAffiliateProduct)
    .filter((p): p is AffiliateProduct => p != null);
  return { products, pagination: readPagination(d, page, products.length) };
}

/**
 * A2. POST /api/affiliate/applications. 422 messages (not an Affiliate, own
 * product, already applied, bad reel) reach the caller as the Error message.
 * Emits "applied" on success. `application` is null if the server sent none.
 */
export async function applyToPromoteProduct(
  body: ApplyAffiliateBody,
): Promise<{ application: AffiliateApplication | null; message: string | null }> {
  const payload: AnyRecord = { product_id: body.product_id };
  const plan = body.promotion_plan?.trim();
  if (plan) payload.promotion_plan = plan;
  if (body.reuse_reel) {
    payload.reuse_reel = true;
    if (body.reel_id != null) payload.reel_id = body.reel_id;
  }
  const response = await ApiService.post<Envelope<unknown>>(
    affiliateEndpoints.createApplication,
    payload,
  );
  ensureSuccess(response);
  const application = readApplication(response);
  emitAffiliateSignal("applied", {
    applicationId: application?.id,
    productId: body.product_id,
  });
  return { application, message: readMessage(response) };
}

/** A3. GET /api/affiliate/applications — status omitted = all */
export async function fetchAffiliateApplications(
  params: {
    status?: AffiliateApplicationStatus;
    page?: number;
    perPage?: number;
  } = {},
): Promise<AffiliateApplicationsPage> {
  const page = params.page ?? 1;
  const response = await ApiService.get<Envelope<unknown>>(
    affiliateEndpoints.applications(params.status, page, params.perPage ?? 20),
  );
  const d = readData(response);
  const applications = applicationList(toList(d.applications, d.data));
  return {
    applications,
    pagination: readPagination(d, page, applications.length),
  };
}

/**
 * One approved promotion by id. A3 has no single-item GET, so walk the
 * approved list (up to 5 pages of 50). `isCurrent` lets a screen stop early
 * when its request went stale. Null = not found (or stale).
 */
export async function findApprovedApplication(
  applicationId: number,
  isCurrent: () => boolean = () => true,
): Promise<AffiliateApplication | null> {
  const PER_PAGE = 50;
  const MAX_PAGES = 5;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await fetchAffiliateApplications({
      status: "approved",
      page,
      perPage: PER_PAGE,
    });
    if (!isCurrent()) return null;
    const found = result.applications.find((a) => a.id === applicationId);
    if (found) return found;
    if (page >= result.pagination.last_page) break;
  }
  return null;
}

/**
 * A4. POST /api/affiliate/clicks/{code} — signed-in users only (needs a
 * token). Throws with `.status === 404` for an unknown code. The server
 * silently ignores own-link clicks and stopped links (still 2xx).
 */
export async function reportAffiliateClick(
  code: string,
): Promise<AffiliateClickResult> {
  const response = await ApiService.post<Envelope<unknown>>(
    affiliateEndpoints.click(code),
  );
  ensureSuccess(response);
  const d = readData(response);
  return { product_id: toNumOrNull(d.product_id) };
}

/** A5. GET /api/affiliate/earnings (+ this_month, §8.2) */
export async function fetchAffiliateEarnings(): Promise<AffiliateEarnings> {
  const response = await ApiService.get<Envelope<unknown>>(
    affiliateEndpoints.earnings,
  );
  return normalizeAffiliateEarnings(readData(response));
}

/** A6. GET /api/affiliate/commissions — from / to = YYYY-MM-DD (sale date) */
export async function fetchAffiliateCommissions(
  params: AffiliateCommissionsParams = {},
): Promise<AffiliateCommissionsPage> {
  const page = params.page ?? 1;
  const response = await ApiService.get<Envelope<unknown>>(
    affiliateEndpoints.commissions({
      status: params.status,
      from: params.from,
      to: params.to,
      page,
      perPage: params.perPage ?? 20,
    }),
  );
  const d = readData(response);
  const commissions = toList(d.commissions, d.data)
    .map(normalizeAffiliateCommission)
    .filter((c): c is AffiliateCommission => c != null);
  return {
    commissions,
    pagination: readPagination(d, page, commissions.length),
  };
}

/** A7. GET /api/affiliate/payouts — failed ones retry on the next daily run */
export async function fetchAffiliatePayouts(
  page = 1,
  perPage = 20,
): Promise<AffiliatePayoutsPage> {
  const response = await ApiService.get<Envelope<unknown>>(
    affiliateEndpoints.payouts(page, perPage),
  );
  const d = readData(response);
  const payouts = toList(d.payouts, d.data)
    .map(normalizeAffiliatePayout)
    .filter((p): p is AffiliatePayout => p != null);
  return { payouts, pagination: readPagination(d, page, payouts.length) };
}

/**
 * A8. GET /api/affiliate/payout-account — also refreshes the Stripe status,
 * so call it when the affiliate comes back from Stripe.
 */
export async function fetchPayoutAccount(): Promise<AffiliatePayoutAccount> {
  const response = await ApiService.get<Envelope<unknown>>(
    affiliateEndpoints.payoutAccount,
  );
  const d = readData(response);
  return (
    normalizePayoutAccount(d.payout_account) ??
    normalizePayoutAccount(d) ?? {
      status: "not_started",
      can_receive_payouts: false,
      on_hold: false,
    }
  );
}

/**
 * A8. POST /api/affiliate/payout-account/onboarding → Stripe URL to open.
 * Single use and short-lived: ask for a new one every time.
 * Throws with `.status === 403` when the user is not an Affiliate.
 */
export async function startPayoutOnboarding(returnUrl: string): Promise<string> {
  const response = await ApiService.post<Envelope<unknown>>(
    affiliateEndpoints.payoutOnboarding,
    { return_url: returnUrl },
  );
  ensureSuccess(response);
  const url = toText(readData(response).url);
  if (!url) {
    throw new Error(readMessage(response) ?? i18n.t("somethingWentWrong"));
  }
  return url;
}

// ── Part B. Pro side (business owners, business mode) ──

/** B1. GET …/products/{id} — throws with `.status === 404` if not the pro's product */
export async function fetchProductAffiliateSettings(
  productId: number | string,
): Promise<ProductAffiliateSettings> {
  const response = await ApiService.get<Envelope<unknown>>(
    businessAffiliateEndpoints.productSettings(productId),
  );
  const d = readData(response);
  return normalizeProductAffiliateSettings(asRecord(d.settings) ?? d);
}

/**
 * B2. PUT …/products/{id}. commission_percentage is required when turning it
 * on (min–max from B1); 422 field errors under `commission_percentage`.
 * Returns the saved settings (falls back on what was sent when the server
 * answers without them).
 */
export async function updateProductAffiliateSettings(
  productId: number | string,
  body: UpdateProductAffiliateBody,
  previous?: ProductAffiliateSettings | null,
): Promise<ProductAffiliateSettings> {
  const payload: AnyRecord = { is_promotable: body.is_promotable };
  if (body.commission_percentage != null) {
    payload.commission_percentage = body.commission_percentage;
  }
  const response = await ApiService.put<Envelope<unknown>>(
    businessAffiliateEndpoints.productSettings(productId),
    payload,
  );
  ensureSuccess(response);
  const d = readData(response);
  const source = asRecord(d.settings) ?? d;
  if (source.is_promotable != null) {
    return normalizeProductAffiliateSettings(source);
  }
  return {
    is_promotable: body.is_promotable,
    commission_percentage:
      body.commission_percentage ?? previous?.commission_percentage ?? null,
    min_percentage: previous?.min_percentage ?? null,
    max_percentage: previous?.max_percentage ?? null,
  };
}

/** B3. GET /api/business/affiliates/applications (+ counts, applicant fields §8.3) */
export async function fetchBusinessAffiliateApplications(
  params: BusinessAffiliateApplicationsParams = {},
): Promise<BusinessAffiliateApplicationsPage> {
  const page = params.page ?? 1;
  const response = await ApiService.get<Envelope<unknown>>(
    businessAffiliateEndpoints.applications({
      status: params.status,
      productId: params.productId,
      page,
      perPage: params.perPage ?? 20,
    }),
  );
  const d = readData(response);
  const applications = applicationList(toList(d.applications, d.data));
  return {
    applications,
    pagination: readPagination(d, page, applications.length),
    counts: normalizeCounts(d.counts),
  };
}

type ReviewAction = "approve" | "decline" | "revoke";

async function reviewApplication(
  action: ReviewAction,
  id: number,
  reason?: string,
): Promise<{ application: AffiliateApplication | null; message: string | null }> {
  const url =
    action === "approve"
      ? businessAffiliateEndpoints.approve(id)
      : action === "decline"
        ? businessAffiliateEndpoints.decline(id)
        : businessAffiliateEndpoints.revoke(id);
  const trimmed = reason?.trim() ?? "";
  const body = action !== "approve" && trimmed ? { reason: trimmed } : {};
  const response = await ApiService.post<Envelope<unknown>>(url, body);
  ensureSuccess(response);
  const application = readApplication(response);
  emitAffiliateSignal("applicationReviewed", {
    applicationId: id,
    action,
  });
  return { application, message: readMessage(response) };
}

/** B4. Pending only; 422 "This request was already answered." otherwise */
export function approveAffiliateApplication(id: number) {
  return reviewApplication("approve", id);
}

/** B4. Pending only; optional reason (max 255) is shown to the affiliate */
export function declineAffiliateApplication(id: number, reason?: string) {
  return reviewApplication("decline", id, reason);
}

/** B4. Approved only; stops the link, earned commissions are kept */
export function revokeAffiliateApplication(id: number, reason?: string) {
  return reviewApplication("revoke", id, reason);
}

// ── Small signals between screens ──
// "applied": apply screen → promotions / product card reload.
// "payoutAccountChanged": the /open?type=affiliate_payouts return link (or a
//   screen that saw a new status) → payouts / dashboard reload.
// "applicationReviewed": pro list after approve / decline / revoke.
export type AffiliateSignal =
  | "applied"
  | "payoutAccountChanged"
  | "applicationReviewed";
export type AffiliateSignalDetail = {
  applicationId?: number;
  productId?: number;
  action?: ReviewAction;
};
type AffiliateListener = (
  signal: AffiliateSignal,
  detail: AffiliateSignalDetail,
) => void;
const affiliateListeners = new Set<AffiliateListener>();

export function subscribeToAffiliateSignals(
  listener: AffiliateListener,
): () => void {
  affiliateListeners.add(listener);
  return () => {
    affiliateListeners.delete(listener);
  };
}

export function emitAffiliateSignal(
  signal: AffiliateSignal,
  detail: AffiliateSignalDetail = {},
): void {
  affiliateListeners.forEach((listener) => {
    try {
      listener(signal, detail);
    } catch {
      // a broken listener must never break the caller
    }
  });
}

// ── Pro: Affiliate Sales & Commissions (QA guide Part 4 §3) ──

function normalizeSalesProduct(raw: unknown): BusinessAffiliateSalesProduct | null {
  const r = asRecord(raw);
  if (!r) return null;
  return {
    id: toNumOrNull(r.id),
    name: toText(r.name) ?? "",
    image_url: toText(r.image_url),
    orders: toNum(r.orders),
    revenue: toNum(r.revenue),
    commission: toNum(r.commission),
  };
}

function normalizeTopAffiliate(raw: unknown): BusinessTopAffiliate | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    name: toText(r.name) ?? "",
    username: toText(r.username),
    photo_url: toText(r.photo_url),
    orders: toNum(r.orders),
    revenue: toNum(r.revenue),
    commission: toNum(r.commission),
  };
}

function normalizeSale(raw: unknown): BusinessAffiliateSale | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const product = asRecord(r.product);
  const affiliate = asRecord(r.affiliate);
  return {
    id: toNum(r.id),
    order_id: toNumOrNull(r.order_id),
    sold_at: toText(r.sold_at),
    product:
      product && product.id != null
        ? {
            id: toNum(product.id),
            name: toText(product.name) ?? "",
            image_url: toText(product.image_url),
          }
        : null,
    affiliate:
      affiliate && affiliate.id != null
        ? {
            id: toNum(affiliate.id),
            name: toText(affiliate.name) ?? "",
            username: toText(affiliate.username),
          }
        : null,
    sale_amount: toNum(r.sale_amount),
    refunded_amount: toNum(r.refunded_amount),
    commission_rate: toNum(r.commission_rate),
    commission_amount: toNum(r.commission_amount),
    platform_fee: toNum(r.platform_fee),
    seller_net: toNum(r.seller_net),
    status: toText(r.status) ?? "",
    status_label: toText(r.status_label) ?? toText(r.status) ?? "",
  };
}

const listOf = <T>(raw: unknown, fn: (item: unknown) => T | null): T[] =>
  Array.isArray(raw) ? raw.map(fn).filter((x): x is T => x != null) : [];

/**
 * GET /api/business/affiliates/sales (owner, business mode). 403
 * `affiliate_commerce_disabled` while the admin switch is off.
 */
export async function fetchBusinessAffiliateSales(
  params: { period?: BusinessAffiliateSalesPeriod; page?: number; perPage?: number } = {},
): Promise<BusinessAffiliateSales> {
  const page = params.page ?? 1;
  const response = await ApiService.get<Envelope<unknown>>(
    businessAffiliateEndpoints.sales({
      period: params.period === "this_month" ? "this_month" : null,
      page,
      perPage: params.perPage ?? 20,
    }),
  );
  ensureSuccess(response);
  const d = readData(response);
  const summary = asRecord(d.summary) ?? {};
  const sales = listOf(d.sales, normalizeSale);
  return {
    currency: (toText(d.currency) ?? "USD").toUpperCase(),
    summary: {
      orders: toNum(summary.orders),
      revenue: toNum(summary.revenue),
      commissions: toNum(summary.commissions),
      commissions_due: toNum(summary.commissions_due),
      commissions_paid: toNum(summary.commissions_paid),
      platform_fees: toNum(summary.platform_fees),
      seller_net: toNum(summary.seller_net),
    },
    next_payout_at: toText(d.next_payout_at),
    products: listOf(d.products, normalizeSalesProduct),
    top_affiliates: listOf(d.top_affiliates, normalizeTopAffiliate),
    sales,
    pagination: readPagination(d, page, sales.length),
  };
}
