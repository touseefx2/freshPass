/**
 * Ambassador & Affiliate ranks (backend Phase 3 + Phase 9 §4/§5).
 * Points, thresholds and locks always come from GET /api/rank — never hard-code.
 */

export type RankValue = "member" | "ambassador" | "affiliate";
export type ApplyRank = Exclude<RankValue, "member">;

export type RankProfile = {
  current_rank: RankValue;
  current_rank_label: string;
  confirmed_points: number;
  lifetime_confirmed_points: number;
  /** Points earned since becoming Ambassador (counts toward Affiliate). */
  post_ambassador_points: number;
  is_suspended: boolean;
  suspension_reason: string | null;
  suspension_expires_at: string | null;
  can_publish_reels: boolean;
  can_promote_products: boolean;
  is_stripe_connected: boolean;
  demoted_at: string | null;
  demotion_reason: string | null;
  /** Points earned but not confirmed yet (never fill the bar); null = not sent */
  pending_points: number | null;
};

export type RankThresholds = {
  ambassador: number;
  affiliate: number;
};

/** GET /api/rank `points_per_activity` (live admin values; 0-point rows are dropped). */
export type PointsPerActivity = {
  activity: string;
  label: string;
  points: number;
  /** Server hint shown under the label (e.g. a monthly limit), when sent */
  note: string | null;
  /** Monthly cap and how much of it this member used (QA Fix 03), when sent */
  monthly_limit: number | null;
  used_this_month: number | null;
  /** "times" (1/2 visits) or "points" (12/40 points); null = no cap */
  limit_unit: "times" | "points" | null;
};

export type RankLearn = {
  title: string | null;
  sections: { title: string; body: string }[];
};

export type RankInvitation = {
  id: number;
  rank: ApplyRank;
  rank_label: string;
  shown_at: string | null;
};

export type RankData = {
  profile: RankProfile;
  thresholds: RankThresholds;
  can_apply_ambassador: boolean;
  can_apply_affiliate: boolean;
  pending_invitations: RankInvitation[];
  points_per_activity: PointsPerActivity[];
  /** Program Terms & Conditions page, when the server sends one (asked 12-06) */
  terms_url: string | null;
  /** "Learn About the Program" text, sections in order (null = not sent) */
  learn: RankLearn | null;
  /**
   * Live affiliate commerce (products, links, commissions, payouts). Off by
   * default: the client's p26 "Product Promotion – Coming Soon" shows until
   * the server sends true (asked 12-06, not in the guides yet).
   */
  affiliate_commerce_enabled: boolean;
};

export type RankApplicationStatus = "applied" | "approved" | "declined";

export type RankApplication = {
  id: number;
  rank: ApplyRank;
  rank_label: string;
  status: RankApplicationStatus;
  reason: string;
  promotion_plan: string | null;
  channels: string[] | null;
  terms_accepted_at: string | null;
  reviewed_at: string | null;
  review_reason: string | null;
  declined_cooldown_until: string | null;
  /** Decision popup shown (POST …/seen); null = not shown yet */
  seen_at: string | null;
  created_at: string | null;
};

export type PointsEntryStatus = "pending" | "confirmed" | "reversed";

export type PointsEntry = {
  id: number;
  activity_type: string;
  activity_label: string;
  points: number;
  status: PointsEntryStatus;
  confirmed_at: string | null;
  reversed_at: string | null;
  created_at: string | null;
};

export type PageMetaLite = {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
};

/** Affiliate apply channels — exactly what the backend accepts (12-04). */
export const RANK_APPLY_CHANNELS = [
  "freshpass",
  "instagram",
  "tiktok",
  "facebook",
  "youtube",
] as const;
export type RankApplyChannel = (typeof RANK_APPLY_CHANNELS)[number];

export const RANK_REASON_MAX = 300;
export const RANK_PROMOTION_PLAN_MAX = 300;
