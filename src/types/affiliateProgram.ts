/**
 * Affiliate product promotion (backend Phase 7) and member-posted reels
 * (Phase 9 §7–8). Rates, the minimum payout, windows and max reel length are
 * admin settings: always read them from the responses, never hard-code.
 * Payouts are automatic; there is no request-payout or pay-affiliates call.
 */

import type { FeedReel } from "@/src/types/reels";

export type AffiliatePagination = {
  current_page: number;
  last_page: number;
  total: number;
};

export type AffiliateBusiness = {
  id: number;
  title: string;
  image_url: string | null;
};

// ── A1. Promotable products ──

export type AffiliateProduct = {
  id: number;
  name: string;
  brand: string | null;
  category: string | null;
  image_url: string | null;
  price: number;
  commission_percentage: number;
  business: AffiliateBusiness | null;
};

export type AffiliateProductsPage = {
  products: AffiliateProduct[];
  pagination: AffiliatePagination;
};

// ── A2/A3/B3. Applications ──

export type AffiliateApplicationStatus =
  | "pending"
  | "approved"
  | "declined"
  | "revoked";

/** Only present while the application is approved. */
export type AffiliateTrackingLink = {
  /** https://<domain>/a/{code} */
  url: string;
  /** 12 lowercase letters and digits */
  code: string;
  clicks_count: number;
  orders_count: number;
  /** Commission earned through this link, reversed sales left out (§8.2).
   * null = not sent (the pro list B3 may leave it out) */
  earned_amount: number | null;
};

/** Applicant. Photo / followers / reels come from §8.3 (pro list only). */
export type AffiliateApplicant = {
  id: number;
  name: string;
  /** null unless the affiliate's fan profile is public */
  username: string | null;
  photo_url: string | null;
  followers_count: number | null;
  reels_count: number | null;
};

export type AffiliateApplicationProduct = {
  id: number;
  name: string;
  image_url: string | null;
  price: number | null;
};

export type AffiliateReelPreview = {
  id: number;
  caption: string | null;
  thumbnail_url: string | null;
  /** Playable MP4 (same as feed `video.playback_url`), for Download Reel */
  video_url: string | null;
  /** null while the video is still processing */
  duration_seconds: number | null;
};

export type AffiliateApplication = {
  id: number;
  status: AffiliateApplicationStatus;
  /** Server text; show this rather than mapping `status` */
  status_label: string;
  applied_at: string | null;
  reviewed_at: string | null;
  review_reason: string | null;
  commission_percentage: number | null;
  product: AffiliateApplicationProduct | null;
  business: AffiliateBusiness | null;
  affiliate: AffiliateApplicant | null;
  reel_reuse_requested: boolean;
  reel: AffiliateReelPreview | null;
  /** The affiliate's promotion plan (QA Fix 09; null until the server sends it) */
  promotion_plan: string | null;
  tracking_link: AffiliateTrackingLink | null;
};

export type AffiliateApplicationsPage = {
  applications: AffiliateApplication[];
  pagination: AffiliatePagination;
};

/** POST /api/affiliate/applications */
export type ApplyAffiliateBody = {
  product_id: number;
  /** Optional: true → reel_id must be one of the pro's published reels */
  reuse_reel?: boolean;
  reel_id?: number;
  /** How the member will promote it; sent only when non-empty */
  promotion_plan?: string;
};

/** POST /api/affiliate/clicks/{code} → open this product */
export type AffiliateClickResult = {
  product_id: number | null;
};

// ── A5. Earnings ──

export type AffiliatePayoutAccountStatus =
  | "not_started"
  | "incomplete"
  | "pending_verification"
  | "ready";

/** A8 status (also inside the earnings summary). */
export type AffiliatePayoutAccount = {
  status: AffiliatePayoutAccountStatus;
  can_receive_payouts: boolean;
  /** FreshPass paused payouts */
  on_hold: boolean;
};

/** §8.2 */
export type AffiliateThisMonth = {
  sales: number;
  earned: number;
  paid: number;
};

export type AffiliateEarnings = {
  available: number;
  /** Not yet available, including on hold */
  pending: number;
  /** Reversed after being paid; taken off the next payout */
  owed: number;
  paid: number;
  /** available − owed */
  payable: number;
  /** Admin setting; null when the server left it out */
  minimum_payout: number | null;
  payout_account: AffiliatePayoutAccount | null;
  /** null on servers before §8.2 */
  this_month: AffiliateThisMonth | null;
};

// ── A6. Commissions ──

export type AffiliateCommissionStatus =
  | "pending"
  | "pending_delivery"
  | "return_window"
  | "available"
  | "paid"
  | "on_hold"
  | "reversed";

export type AffiliateCommission = {
  id: number;
  order_id: number | null;
  status: AffiliateCommissionStatus;
  status_label: string;
  product: AffiliateApplicationProduct | null;
  business: AffiliateBusiness | null;
  eligible_sale_amount: number;
  discount_amount: number;
  commission_rate: number;
  commission_amount: number;
  return_window_closes_at: string | null;
  available_at: string | null;
  paid_at: string | null;
  reversed_at: string | null;
  reversal_reason: string | null;
  owed_back: number;
  created_at: string | null;
};

export type AffiliateCommissionsParams = {
  status?: AffiliateCommissionStatus;
  /** YYYY-MM-DD, by sale date (§8.2) */
  from?: string;
  to?: string;
  page?: number;
  perPage?: number;
};

export type AffiliateCommissionsPage = {
  commissions: AffiliateCommission[];
  pagination: AffiliatePagination;
};

// ── A7. Payouts ──

export type AffiliatePayoutStatus = "processing" | "paid" | "failed";

export type AffiliatePayout = {
  id: number;
  amount: number;
  currency: string;
  status: AffiliatePayoutStatus;
  paid_at: string | null;
  failed_at: string | null;
  created_at: string | null;
};

export type AffiliatePayoutsPage = {
  payouts: AffiliatePayout[];
  pagination: AffiliatePagination;
};

// ── Part B. Pro side ──

/** B1 */
export type ProductAffiliateSettings = {
  is_promotable: boolean;
  /** null when promotion was never set up */
  commission_percentage: number | null;
  min_percentage: number | null;
  max_percentage: number | null;
};

/** B2 — commission_percentage is required when turning it on */
export type UpdateProductAffiliateBody = {
  is_promotable: boolean;
  commission_percentage?: number | null;
};

export type BusinessAffiliateApplicationsParams = {
  status?: AffiliateApplicationStatus;
  productId?: number | string;
  page?: number;
  perPage?: number;
};

/** §8.3: always covers every status, whatever filter is applied */
export type AffiliateApplicationCounts = Record<
  AffiliateApplicationStatus,
  number
>;

export type BusinessAffiliateApplicationsPage = AffiliateApplicationsPage & {
  /** null when the server sent no counts */
  counts: AffiliateApplicationCounts | null;
};

// ── §8.1 Product detail: Affiliate Promotion card ──

export type AffiliateMyApplication = {
  id: number;
  status: AffiliateApplicationStatus;
  status_label: string;
};

/** `affiliatePromotion` on GET /api/products/{id}; null when not open to affiliates */
export type AffiliatePromotion = {
  commission_percentage: number;
  /** Uses today's price; the real commission uses the price paid */
  commission_per_sale: number | null;
  /** The pro's reels for this product (View Pro's Reel + reuse choice) */
  pro_reels: AffiliateReelPreview[];
  my_application: AffiliateMyApplication | null;
  /** Show Apply to Promote only when true */
  can_apply: boolean;
};

// ── Phase 9 §7. Member reels ──

export type MemberReelType = "look" | "product";

/** "held" = kept back for review, not live */
export type MemberReelStatus =
  | "processing"
  | "published"
  | "held"
  | "failed"
  | "removed";

/** The feed reel object plus the member-reel fields (§7.3). */
export type MemberReel = FeedReel & {
  status: MemberReelStatus;
  video_status: string | null;
  video_failure_reason: string | null;
  type: MemberReelType | null;
};

export type MemberReelsPage = {
  /** Show / lock Post a Reel; matches can_publish_reels from GET /api/rank */
  can_post: boolean;
  /** Max video length in seconds; null when the server left it out */
  max_seconds: number | null;
  reels: MemberReel[];
  pagination: AffiliatePagination;
};

/**
 * A pro the member had a completed visit with (GET /api/member-reels/pros,
 * newest visit first): business_id, title, image_url, last_visit_date, services.
 */
export type MemberReelPro = {
  /** business_id to send with a look reel */
  id: number;
  title: string;
  image_url: string | null;
  last_visit_date: string | null;
  /** That pro's services as sent with the list (may be empty) */
  services: { id: number; name: string }[];
};

export type PostMemberReelResult = {
  reel: MemberReel | null;
  /** Server message ("Reel posted." / "Reel saved. It goes live …") */
  message: string | null;
};

// ── Pro: Affiliate Sales & Commissions (QA guide Part 4 §3) ──

export type BusinessAffiliateSalesPeriod = "this_month" | "all";

export type BusinessAffiliateSalesSummary = {
  orders: number;
  revenue: number;
  commissions: number;
  commissions_due: number;
  commissions_paid: number;
  platform_fees: number;
  seller_net: number;
};

export type BusinessAffiliateSalesProduct = {
  id: number | null;
  name: string;
  image_url: string | null;
  orders: number;
  revenue: number;
  commission: number;
};

export type BusinessTopAffiliate = {
  id: number;
  name: string;
  /** null for a private profile */
  username: string | null;
  photo_url: string | null;
  orders: number;
  revenue: number;
  commission: number;
};

export type BusinessAffiliateSale = {
  id: number;
  order_id: number | null;
  sold_at: string | null;
  /** null if the product was deleted */
  product: { id: number; name: string; image_url: string | null } | null;
  affiliate: { id: number; name: string; username: string | null } | null;
  sale_amount: number;
  refunded_amount: number;
  commission_rate: number;
  commission_amount: number;
  platform_fee: number;
  seller_net: number;
  status: string;
  status_label: string;
};

export type BusinessAffiliateSales = {
  currency: string;
  summary: BusinessAffiliateSalesSummary;
  /** First daily payout that could include a waiting commission; null = none delivered yet */
  next_payout_at: string | null;
  products: BusinessAffiliateSalesProduct[];
  top_affiliates: BusinessTopAffiliate[];
  sales: BusinessAffiliateSale[];
  pagination: AffiliatePagination;
};
