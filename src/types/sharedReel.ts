/**
 * Member-to-Pro reel sharing and shareable links (backend Phase 5).
 * Every limit (length, waiting videos, points) comes from the server.
 */

export type SharedReelStatus = "pending" | "accepted" | "declined" | "expired";

export type SharedReelVideo = {
  /** false for a few moments after upload while the video is processed */
  is_ready: boolean;
  playback_url: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
};

export type SharedReelMember = {
  id: number;
  name: string;
  /** null unless the member has a public fan profile */
  username: string | null;
};

export type SharedReelBusiness = {
  id: number;
  title: string;
  image_url: string | null;
};

export type SharedReel = {
  id: number;
  status: SharedReelStatus;
  status_label: string;
  sent_at: string | null;
  expires_at: string | null;
  reviewed_at: string | null;
  decline_reason: string | null;
  can_resend: boolean;
  video: SharedReelVideo;
  member: SharedReelMember | null;
  business: SharedReelBusiness | null;
  /** Set once accepted; open with the existing reel endpoints */
  reel_id: number | null;
  /** Last completed visit's service, or the one the pro picked when posting */
  service: { id: number; name: string } | null;
  /** The member's first video a pro posted ("set up public profile" offer) */
  is_first_feature: boolean;
};

export type SharedReelPageMeta = {
  current_page: number;
  last_page: number;
  total: number;
};

export type SharedReelPage = {
  items: SharedReel[];
  /** Member "sent" list only; null on the pro's received list */
  pendingCount: number | null;
  meta: SharedReelPageMeta;
};

/** POST /api/shared-reels/{id}/accept */
export type AcceptSharedReelBody = {
  category_id: number;
  caption: string;
  service_id?: number;
};

// ── Shareable links (Part A) ──

export type ShareLinkType = "reel" | "business" | "product";

/** Differs by type: reel → caption, business_name; business → name, slug; product → name, price */
export type ShareLinkSummary = {
  caption?: string | null;
  business_name?: string | null;
  name?: string | null;
  slug?: string | null;
  price?: string | number | null;
  [key: string]: unknown;
};

export type ShareLink = {
  id: number;
  type: ShareLinkType;
  shareable_id: number;
  share_code: string;
  share_url: string;
  clicks_count: number;
  conversions_count: number;
  shareable_summary: ShareLinkSummary;
  created_at: string | null;
};

export type ShareLinkClick = {
  id: number;
  visitor_user_id: number | null;
  conversion_type: string | null;
  converted_at: string | null;
  created_at: string;
};

export type ShareLinkStats = {
  link: ShareLink;
  clicks: number;
  conversions: number;
  /** Percent (e.g. 13.3); null when the server sends none */
  conversion_rate: number | null;
  recent_clicks: ShareLinkClick[];
};
