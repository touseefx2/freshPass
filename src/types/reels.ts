import type { MediaVideo } from "@/src/types/media";
import type { ShopProduct } from "@/src/types/shopProduct";
import type { PhoneSong } from "@/src/utils/phoneMusic";
import type {
  OwnerReelRetailerProduct,
  ReelRetailerProduct,
  ReelRetailerReview,
} from "@/src/types/shopEarn";

/** Master class attached to a reel (subset returned by the reel endpoints). */
export type ReelMasterClass = {
  id: number;
  label: string;
  title: string;
  price: number | null;
  discounted_price: number | null;
  enrollment_price: number | null;
  date: string | null;
  time: string | null;
  /** ISO 8601 with the salon's offset — exact start instant (already sent by backend (MasterClassResource)). */
  starts_at?: string | null;
  capacity: number | null;
  seats_taken: number;
  seats_left: number | null;
  format: "in_person" | "online";
  media: {
    id: number;
    type: "image" | "video";
    url: string | null;
    thumbnail_url: string | null;
  } | null;
  business: {
    id: number;
    title: string;
    image_url: string | null;
    instructor_name: string | null;
  } | null;
  status: string;
  can_enroll: boolean;
};

/** `in_review`: a retailer product reel waiting for FreshPass (Shop & Earn). */
export type ReelStatus = "draft" | "in_review" | "published" | "removed";

export type ReelCategory = {
  id: number;
  name: string;
  slug?: string;
  image_url?: string | null;
};

export type ReelService = {
  id: number;
  name: string;
  price?: string | number | null;
};

export type ReelBusiness = {
  id: number;
  title: string;
  slug?: string;
  image_url?: string | null;
  city?: string | null;
  state?: string | null;
  followers_count?: number;
  is_official?: boolean;
  is_verified?: boolean;
  /** Server: the signed-in user owns or works at this business (either mode) */
  is_own_business?: boolean;
};

/** Staff member who posted a feed reel, while they still work at its business */
export type ReelPostedBy = {
  staff_id: number;
  name: string;
  image_url?: string | null;
};

export type ReelStats = {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
};

export type ReelViewer = {
  liked: boolean;
  saved: boolean;
  following: boolean;
};

export type ReelVideo = {
  playback_url: string;
  thumbnail_url?: string | null;
  duration_seconds?: number | null;
  width?: number | null;
  height?: number | null;
  /** FreshPass removed the sound (copyright); `playback_url` is already silent */
  audio_muted?: boolean;
};

/** Linked promotion on a reel (returned by backend when active/open) */
export type ReelPromotion = {
  id: number;
  title: string;
  savings_label?: string | null;
  chip_label?: string | null;
  audience_label?: string | null;
  booking_ends_at?: string | null;
  business?: { id: number; title: string } | null;
};

/** Owner reel object (create/list/get mine) */
export type OwnerReel = {
  id: number;
  business_id: number;
  status: ReelStatus;
  caption: string;
  look_tag: string | null;
  promotion_text: string | null;
  promotion?: ReelPromotion | null;
  product_tag: string | null;
  product_id?: number | null;
  product?: ShopProduct | null;
  master_class_id?: number | null;
  master_class?: ReelMasterClass | null;
  published_at: string | null;
  category: ReelCategory | null;
  service: ReelService | null;
  video: MediaVideo | ReelVideo;
  stats: ReelStats;
  /** Present while Shotstack render is in flight / finished */
  generation_status?: GenerationStatus | null;
  generation_error?: string | null;
  /** User id of whoever made it; null on reels made before this was saved */
  created_by?: number | null;
  /** True when the logged-in user made it — staff may only change their own */
  is_mine?: boolean;
  created_at?: string;
  updated_at?: string;
  /** Member tagged in the reel (accepted shared video / member post) */
  featured_member?: ReelFeaturedMember | null;
  /** true when the tagged member posted it */
  posted_by_member?: boolean;
  /** Affiliate's product reel code */
  affiliate_code?: string | null;
  /** Shop & Earn: product of an outside retailer tagged on this reel */
  retailer_product_id?: number | null;
  retailer_product?: OwnerReelRetailerProduct | null;
  /** Its promotion (status, note from FreshPass); null before the first publish */
  review?: ReelRetailerReview | null;
};

/** Public feed reel object */
export type FeedReel = {
  id: number;
  caption: string;
  look_tag: string | null;
  promotion_text: string | null;
  promotion?: ReelPromotion | null;
  product_tag: string | null;
  product_id?: number | null;
  product?: ShopProduct | null;
  master_class_id?: number | null;
  master_class?: ReelMasterClass | null;
  published_at: string | null;
  video: ReelVideo;
  category: ReelCategory | null;
  service: ReelService | null;
  business: ReelBusiness;
  /** null for owner / Freshy reels and staff who left — show the business only */
  posted_by?: ReelPostedBy | null;
  /** Posted by the admin (ads / news) — lives only in the Freshy section */
  is_freshy?: boolean;
  /** Own-reels feed only: the logged-in user made it (see `canChangeReel`) */
  is_mine?: boolean;
  distance_mi?: number | null;
  stats: ReelStats;
  viewer: ReelViewer;
  share_url?: string | null;
  /** Member tagged in the reel (shared video / member post); null when nobody */
  featured_member?: ReelFeaturedMember | null;
  /** true when the tagged member posted it — show the member as the poster */
  posted_by_member?: boolean;
  /** Affiliate's product reel: report a click before opening the product */
  affiliate_code?: string | null;
  /** Shop & Earn product; null when there is none or Buy doesn't work now */
  retailer_product?: ReelRetailerProduct | null;
};

/** Member tagged on a reel (Phase 5 / Phase 9 §7.4). */
export type ReelFeaturedMember = {
  id: number;
  name: string;
  /** null unless the member has a public fan profile */
  username: string | null;
};

export type ReelCategoryCard = {
  id: number;
  name: string;
  slug?: string;
  image_url?: string | null;
  total_views: number;
  cover_reel: FeedReel;
  /** App-made card for the Freshy section (id = FRESHY_SECTION_ID) */
  is_freshy?: boolean;
};

export type PageMeta = {
  current_page?: number;
  per_page: number;
  total?: number;
  last_page?: number;
  from?: number | null;
  to?: number | null;
  has_more: boolean;
  next_cursor?: string | null;
  tab?: "for_you" | "following";
  following_count?: number;
  requires_login?: boolean;
  /** Present when listing my-looks with type=all */
  cursors?: {
    reels?: string | null;
    ai?: string | null;
  };
};

/** GET /api/reels/{id}/look — drives the I Want This Look sheet */
export type ReelLookResponse = {
  reel_id: number;
  look_tag: string | null;
  category: { id: number; name: string } | null;
  try_on: {
    available: boolean;
    recommended: boolean;
    requires_login: boolean;
    prompt: string | null;
    credits_required: number;
    credits_balance: number;
    can_afford: boolean;
    reason: "sign_in_required" | "insufficient_credits" | string | null;
  };
  save: {
    saved: boolean;
    requires_login: boolean;
  };
  book: {
    business_id: number | null;
    business_title: string | null;
    service_id: number | null;
    service_name: string | null;
  };
  find_another_pro: {
    category_id: number | null;
    look_tag: string | null;
  };
};

export type ReelTryOnJobStatus = "processing" | "completed" | "failed";

export type ReelTryOnViewImages = {
  front?: { url?: string } | null;
  left?: { url?: string } | null;
  right?: { url?: string } | null;
  back?: { url?: string } | null;
};

export type ReelTryOnStartResponse = {
  job_id: string;
  reel_id: number;
  prompt?: string | null;
  status: ReelTryOnJobStatus;
  estimated_time_minutes?: number;
  credits_charged?: number;
  credits_balance?: number;
};

export type ReelTryOnStatusResponse = {
  job_id: string;
  reel_id: number;
  status: ReelTryOnJobStatus;
  images: ReelTryOnViewImages | null;
  prompt?: string | null;
};

export type SavedAiLook = {
  id: number;
  image_url: string;
  view: string;
  created_at?: string;
  reel?: FeedReel | null;
};

export type MyLookListItem =
  | {
      type: "reel";
      saved_at?: string;
      reel: FeedReel;
      look?: null;
    }
  | {
      type: "ai_look";
      saved_at?: string;
      reel?: FeedReel | null;
      look: SavedAiLook;
    };

export type CreateReelPayload = {
  media_asset_id: number;
  category_id: number;
  caption: string;
  service_id?: number;
  look_tag?: string;
  promotion_text?: string;
  product_tag?: string;
  product_id?: number | null;
  master_class_id?: number | null;
  publish?: boolean;
  /** Shop & Earn; never together with a product, a class or a challenge */
  retailer_product_id?: number;
  /** Post & Enter Challenge: publish + enter in one call (needs publish) */
  enter_challenge_id?: number;
};

export type UpdateReelPayload = {
  media_asset_id?: number;
  category_id?: number;
  caption?: string;
  service_id?: number | null;
  look_tag?: string | null;
  promotion_text?: string | null;
  product_tag?: string | null;
  product_id?: number | null;
  master_class_id?: number | null;
  /** Shop & Earn: only a draft can change it; null takes the product off */
  retailer_product_id?: number | null;
};

export type FunnelWindow = {
  all_time: number;
  last_7_days: number;
  last_30_days: number;
};

export type ReelWatchStats = {
  plays: number;
  avg_watch_seconds: number;
  avg_completion_pct: number;
  full_watches: number;
};

export type ReelPerformanceStats = {
  funnel: {
    view: FunnelWindow;
    look_tap: FunnelWindow;
    tryon_tap: FunnelWindow;
    tryon_completed: FunnelWindow;
    follow: FunnelWindow;
    profile_tap: FunnelWindow;
    service_view: FunnelWindow;
    booking_started: FunnelWindow;
    booking_completed: FunnelWindow;
    membership_view: FunnelWindow;
    subscription_started: FunnelWindow;
    subscription_completed: FunnelWindow;
  };
  /** Watch time from `/watch` reports (not windowed). All zeros until apps send it. */
  watch?: ReelWatchStats;
  engagement: {
    likes: number;
    comments: number;
    shares: number;
    saves: number;
  };
  bookings: {
    total: number;
    upcoming: number;
    completed: number;
    cancelled: number;
  };
  views_by_day: Array<{ date: string; views: number }>;
  reels?: { total: number; published: number };
  top_reels?: Array<{
    id: number;
    caption: string;
    status: ReelStatus;
    thumbnail_url: string | null;
    views: number;
    bookings: number;
  }>;
};

export type LikeResponse = {
  success: boolean;
  data: { liked: boolean; likes: number };
};

export type SaveResponse = {
  success: boolean;
  data: { saved: boolean; saves: number };
};

export type ShareResponse = {
  success: boolean;
  data: { share_url: string; shares: number };
};

export type FollowResponse = {
  success: boolean;
  data: { following: boolean; followers: number };
};

export type ReportResponse = {
  success: boolean;
  data: { already: boolean };
};

export type ReelEventType =
  | "profile_tap"
  | "service_view"
  | "booking_started"
  | "membership_view";

/** Top-level reel comment (R-13). */
export type ReelComment = {
  id: number;
  body: string;
  created_at: string;
  user: {
    id: number;
    name: string;
    avatar_url?: string | null;
  };
  is_mine: boolean;
};

export type ReportReason = {
  value: string;
  label: string;
};

/** Reasons that need a note before the report can be submitted. */
export const REPORT_REASONS_REQUIRING_NOTE = ["copyright", "other"];

/** Shotstack reel templates (GET /api/reel-templates) */
export type ReelTemplateMediaAcceptedType = "image" | "video";

/** One media slot on a Shotstack template (phase2 accepted_types shape) */
export type ReelTemplateMediaField = {
  key: string;
  label: string;
  accepted_types: ReelTemplateMediaAcceptedType[];
};

export type ReelTemplate = {
  id: number;
  name: string;
  slug: string;
  preview_video_url: string | null;
  thumbnail_url: string | null;
  category: string;
  merge_fields: string[];
  text_fields: string[];
  /** New API: objects with accepted_types. Legacy: string keys. */
  media_fields: ReelTemplateMediaField[] | string[];
  media_count: number;
  has_music: boolean;
  music_name: string | null;
  /** The template's song (title + url); newer templates only */
  music?: AutoReelMusic | null;
  /** Finished reel length; newer templates only */
  length_seconds?: number | null;
  is_active: boolean;
  created_at: string;
};

/** Normalize legacy string[] or new object[] media_fields */
export function normalizeReelTemplateMediaFields(
  fields: ReelTemplate["media_fields"] | null | undefined,
): ReelTemplateMediaField[] {
  if (!fields?.length) return [];
  return fields.map((field, index) => {
    if (typeof field === "string") {
      return {
        key: field,
        label: `Slot ${index + 1}`,
        // Legacy templates had no type info; media upload is video-first
        accepted_types: ["video", "image"],
      };
    }
    const types = (field.accepted_types ?? []).filter(
      (t): t is ReelTemplateMediaAcceptedType =>
        t === "image" || t === "video",
    );
    return {
      key: field.key,
      label: field.label?.trim() || `Slot ${index + 1}`,
      accepted_types: types.length > 0 ? types : ["image", "video"],
    };
  });
}

export type GenerateReelPayload = {
  template_id: number;
  media_asset_ids: number[];
  texts: Record<string, string>;
  category_id: number;
  caption: string;
} & Partial<ReelMusicFields>;

export type GenerateReelResponse = {
  reel_id: number;
  generation_status: "pending";
};

/** Shotstack template reel generation state */
export type GenerationStatus =
  | "pending"
  | "rendering"
  | "ready"
  | "failed";

export type GenerationStatusResponse = {
  reel_id: number;
  generation_status: GenerationStatus;
  generation_error: string | null;
  video_url: string | null;
  progress: number | null;
};

/** AI Auto Reels — GET /api/auto-reels/templates */
export type AutoReelTemplateKind = "haircut" | "custom";

/** One named place in a design template (photo / video / text). */
export type AutoReelSlot = {
  key: string;
  kind: "image" | "video" | "text";
  label: string;
  hint: string | null;
  /** What the AI looks for in the video (or what to film) */
  find: string | null;
  accepts: ("image" | "video")[];
  /** Video slots: shortest clip the slot takes */
  min_seconds: number | null;
  /** Text slots */
  max_length: number | null;
  prefill: "business_name" | null;
  /** When it is on screen in the finished reel (seconds) */
  appears: { start: number; end: number }[];
};

/** What a design template asks for: one video (AI picks moments) or one photo per slot. */
export type AutoReelTemplateNeeds = "video" | "photos";

export type AutoReelTemplate = {
  id: number;
  name: string;
  description: string | null;
  preview_image_url: string | null;
  /** Sample of the finished reel, when the server has one */
  preview_video_url?: string | null;
  kind: AutoReelTemplateKind;
  /** false → today's "one video in, finished reel out" template */
  has_design?: boolean;
  needs?: AutoReelTemplateNeeds | null;
  min_video_seconds?: number | null;
  slots?: AutoReelSlot[] | null;
  /** false → silent design: the user must pick music or "No music" */
  has_sound?: boolean | null;
  /** Length of the finished reel (designs) */
  length_seconds?: number | null;
  /** Longest source video for this template; null = the server's global max */
  max_source_seconds?: number | null;
  /** Number of photo / video slots ("6 clips") */
  clip_count?: number | null;
  /** Stages the template needs, e.g. ["before", "progress", "after"] */
  stages?: string[] | null;
  /** The template's own music track, if it has one */
  music?: AutoReelMusic | null;
};

/** Design template with slots (has_design + needs). */
export function isDesignTemplate(
  tpl: Pick<AutoReelTemplate, "has_design" | "needs"> | null | undefined,
): boolean {
  return !!tpl?.has_design && (tpl.needs === "video" || tpl.needs === "photos");
}

/**
 * One-video design: the user gives one video and the server picks the
 * moments and builds the reel itself (`auto_build: true`) — no details step,
 * no review unless the AI misses a stage.
 */
export function isAutoBuildTemplate(
  tpl: Pick<AutoReelTemplate, "has_design" | "needs"> | null | undefined,
): boolean {
  return !!tpl?.has_design && tpl.needs === "video";
}

/** Server-wide longest auto reel source when a template doesn't set its own (5 min). */
export const AUTO_BUILD_SOURCE_MAX_SECONDS = 300;

/** Regenerations per reel, and the (hidden) cap on edit renders per reel. */
export const AUTO_REEL_MAX_REGENERATIONS = 5;
export const AUTO_REEL_MAX_EDIT_RENDERS = 20;

/** Longest video this template takes (its own max, else the 5-minute default). */
export function templateSourceMaxSeconds(
  tpl: Pick<AutoReelTemplate, "max_source_seconds"> | null | undefined,
): number {
  const max = tpl?.max_source_seconds;
  return typeof max === "number" && max > 0 ? max : AUTO_BUILD_SOURCE_MAX_SECONDS;
}

/**
 * Shortest video a one-video design takes: at least the finished reel's
 * length, so every part can come from a different moment (no clip is
 * stretched or played twice). The server's `min_video_seconds` is often
 * lower (the longest single slot) — the higher of the two wins.
 */
export function templateSourceMinSeconds(
  tpl: Pick<AutoReelTemplate, "min_video_seconds" | "length_seconds"> | null | undefined,
): number | null {
  const min = Math.max(tpl?.min_video_seconds ?? 0, tpl?.length_seconds ?? 0);
  return min > 0 ? Math.ceil(min) : null;
}

/**
 * The longest source in minutes for labels ("up to 5 min"), rounded down to
 * 0.1 so it never reads longer than the app allows (150 s → 2.5).
 */
export function templateSourceMaxMinutes(
  tpl: Pick<AutoReelTemplate, "max_source_seconds"> | null | undefined,
): number {
  return Math.floor((templateSourceMaxSeconds(tpl) / 60) * 10) / 10;
}

/** "6 clips": the template's count, else its photo / video slots. */
export function templateClipCount(
  tpl: Pick<AutoReelTemplate, "clip_count" | "slots"> | null | undefined,
): number | null {
  if (typeof tpl?.clip_count === "number" && tpl.clip_count > 0) {
    return tpl.clip_count;
  }
  const count = (tpl?.slots ?? []).filter((s) => s.kind !== "text").length;
  return count > 0 ? count : null;
}

/** GET /api/auto-reels/credits — the business's reel credits this month. */
export type ReelCredits = {
  remaining: number;
  monthly_limit: number;
};

/** Slots the user fills with a photo / video (not text). */
export function mediaSlots(slots: AutoReelSlot[] | null | undefined): AutoReelSlot[] {
  return (slots ?? []).filter((s) => s.kind !== "text");
}

export function textSlots(slots: AutoReelSlot[] | null | undefined): AutoReelSlot[] {
  return (slots ?? []).filter((s) => s.kind === "text");
}

export type AutoReelStatus =
  | "pending"
  | "analyzing"
  /** Server is getting the video ready — shown like `analyzing` */
  | "preprocessing"
  /**
   * Video design: AI picked the moments — the user reviews them, then builds.
   * Auto build stops here only when the AI missed a stage (`design.missing_stages`).
   */
  | "review"
  | "rendering"
  | "ready"
  | "failed";

export type AutoReelRenderStatus =
  | "queued"
  | "fetching"
  | "preprocessing"
  | "rendering"
  | "saving"
  | "done";

export type AutoReelErrorCode =
  | "not_suitable"
  | "not_found"
  | "too_many_moments"
  | "source_too_long"
  | "source_missing"
  | "analysis_failed"
  | "render_failed"
  | "store_failed"
  /** Shorter than the template's min_video_seconds */
  | "source_too_short"
  /** Building the design failed — retry rebuilds with the same choices */
  | "build_failed";

/** The AI's moment for one photo / video slot of a video design. */
export type AutoReelPick = {
  /** Photo slots: second the still is taken from; video slots: where the clip starts */
  at: number | null;
  /** false → the AI couldn't find it; the user must choose a moment or attach a file */
  found: boolean;
  /** Set when the user's own file was used */
  media_asset_id?: number | null;
  /** Auto build: the stage it shows ("before" / "progress" / "after") */
  stage?: string | null;
  /** Auto build: how sure the AI is (0–1) */
  confidence?: number | null;
  /** Auto build: short words on what the clip shows */
  description?: string | null;
};

/**
 * What was last built for one photo / video slot (`design.choices`): a moment
 * of the uploaded video, or the user's own file. Read loosely — older reels
 * may not send it.
 */
export type AutoReelChoice = {
  at?: number | null;
  media_asset_id?: number | null;
};

/** `autoReel.design` on a video design (filled once it reaches `review`). */
export type AutoReelDesign = {
  /** In reel order */
  slots: AutoReelSlot[];
  /** The uploaded source video */
  video_url: string | null;
  video_seconds?: number | null;
  picks: Record<string, AutoReelPick>;
  /** Starting values for the text slots */
  texts: Record<string, string> | null;
  has_sound?: boolean | null;
  length_seconds?: number | null;
  /** The last build's choice per photo / video slot (edit starts from these) */
  choices?: Record<string, AutoReelChoice | null> | null;
  /** Music in the current reel (null = none); not sent on older reels */
  music?: AutoReelMusic | null;
  /** The user's own song in the current reel (null = none) */
  phone_music?: { media_asset_id: number; start_seconds?: number | null } | null;
  /** Auto build: stages the AI couldn't find (empty when all were found) */
  missing_stages?: string[] | null;
  /** Auto build: message to show when stages are missing */
  missing_stages_message?: string | null;
  /** Auto build: the AI's suggestions (null on other reels) */
  suggestions?: { caption?: string | null } | null;
};

/** Library track for a silent design (`null` = "No music"). */
export type AutoReelMusic = {
  url: string;
  title: string;
  artist: string;
  license: string;
  license_version: string | null;
  source_url: string | null;
  /**
   * App only: a song from the user's phone (`url` is then its local file).
   * Never sent as `music` — build the request with `reelMusicFields`.
   */
  phone?: PhoneSong;
};

/**
 * Music in a create / build / generate request: a library track, null = no
 * music, or an uploaded phone song with the copyright confirmation (never both).
 * All left out = the template's song / the reel's current music.
 */
export type ReelMusicFields =
  | { music: AutoReelMusic | null; phone_music_asset_id?: never }
  | {
      music?: never;
      phone_music_asset_id: number;
      /** Second of the song the reel starts from (left out = the beginning) */
      music_start_seconds?: number;
      copyright_confirmed: true;
      copyright_wording_version: string;
    };

/**
 * POST /api/auto-reels/{id}/build — from `review`: one choice per photo/video
 * slot + every text. From `ready` / `failed` (Edit, 1 credit): only the slots
 * that changed; the server keeps the rest.
 */
export type BuildAutoReelPayload = {
  slots?: Record<string, { at: number } | { media_asset_id: number }>;
  texts?: Record<string, string>;
} & Partial<ReelMusicFields>;

/** Draft reel attached to a ready auto reel */
export type AutoReelDraft = {
  id: number;
  status: ReelStatus;
  caption: string | null;
  is_mine?: boolean;
  created_by?: number | null;
  category: ReelCategory | null;
  service: ReelService | null;
  video: {
    id: number;
    playback_url: string;
    thumbnail_url: string | null;
    duration_seconds: number | null;
  } | null;
};

export type AutoReel = {
  id: number;
  status: AutoReelStatus;
  template: Pick<AutoReelTemplate, "id" | "name" | "kind"> | null;
  error_code: AutoReelErrorCode | string | null;
  error_message: string | null;
  render_status: AutoReelRenderStatus | null;
  has_before: boolean | null;
  has_reveal: boolean | null;
  total_seconds: number | null;
  source_media_asset_id: number | null;
  /** Design templates: slots, the AI's picks and texts (video designs, from `review`) */
  design?: AutoReelDesign | null;
  /**
   * The finished video (set once `ready`). Play this — the reel is only made
   * when the user publishes. Older results fall back to their draft's video.
   */
  video?: AutoReelVideo | null;
  /** Reel made from it: null until published, null again if that reel is deleted */
  reel_id: number | null;
  reel: AutoReelDraft | null;
  /** User id of whoever started it */
  created_by?: number | null;
  /** True when the logged-in user started it — staff may only retry their own */
  is_mine?: boolean;
  /** Regenerations used / left on this reel (max 5) */
  regenerations_used?: number | null;
  regenerations_left?: number | null;
  /** Edit renders done from ready / failed (max 20) */
  edit_renders?: number | null;
  /** The business's credits left this month (null when not loaded) */
  credits_remaining?: number | null;
  created_at: string;
  updated_at: string;
};

/** Finished auto reel video (MediaAssetResource subset) */
export type AutoReelVideo = {
  id: number;
  playback_url: string;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  width?: number | null;
  height?: number | null;
};

/** POST /api/auto-reels/{id}/publish — every field optional (start values are reused) */
export type PublishAutoReelPayload = {
  caption?: string;
  category_id?: number;
  service_id?: number | null;
  look_tag?: string | null;
  promotion_text?: string | null;
  product_tag?: string | null;
  product_id?: number | null;
  master_class_id?: number | null;
};

/** Video to play/download: the auto reel's own video, else an older result's draft video */
export function autoReelVideo(
  autoReel: Pick<AutoReel, "video" | "reel"> | null | undefined,
): AutoReelVideo | null {
  if (autoReel?.video?.playback_url) return autoReel.video;
  const draftVideo = autoReel?.reel?.video;
  return draftVideo?.playback_url
    ? {
        id: draftVideo.id,
        playback_url: draftVideo.playback_url,
        thumbnail_url: draftVideo.thumbnail_url,
        duration_seconds: draftVideo.duration_seconds,
      }
    : null;
}

export type CreateAutoReelPayload = {
  /** One video (non-design and video designs); not sent for photo designs */
  media_asset_id?: number;
  template_id: number;
  /** Required unless `auto_build` (then it's picked on Publish) */
  category_id?: number;
  /** One-video designs: the server picks the moments and builds the reel itself */
  auto_build?: boolean;
  service_id?: number;
  caption?: string;
  /** Photo designs: uploaded media id per slot key */
  slot_media?: Record<string, number>;
  texts?: Record<string, string>;
} & Partial<ReelMusicFields>;

/**
 * Owner can change any reel in the business; staff only the ones they made
 * (`is_mine`). Old reels with created_by null count as the business's (owner only).
 */
export function canChangeReel(
  item: { is_mine?: boolean } | null | undefined,
  userRole: string | null | undefined,
): boolean {
  if (userRole !== "staff") return true;
  return item?.is_mine === true;
}

export function isAutoReelInProgress(status: AutoReelStatus | null | undefined) {
  return (
    status === "pending" ||
    status === "analyzing" ||
    status === "preprocessing" ||
    status === "rendering"
  );
}

/** Auto build stopped at `review`: stages the AI couldn't find ([] otherwise). */
export function autoReelMissingStages(
  autoReel: Pick<AutoReel, "status" | "design"> | null | undefined,
): string[] {
  if (autoReel?.status !== "review") return [];
  const stages = autoReel.design?.missing_stages;
  return Array.isArray(stages) ? stages.filter((s) => typeof s === "string") : [];
}

/** Made with `auto_build` — it has the AI's suggestions (and can be regenerated). */
export function isAutoBuiltReel(
  autoReel: Pick<AutoReel, "design"> | null | undefined,
): boolean {
  return autoReel?.design?.suggestions != null;
}

/** Regenerations left on this reel (the server's count, else 5 − used). */
export function autoReelRegenerationsLeft(
  autoReel: Pick<AutoReel, "regenerations_left" | "regenerations_used"> | null | undefined,
): number {
  if (typeof autoReel?.regenerations_left === "number") {
    return Math.max(0, autoReel.regenerations_left);
  }
  const used =
    typeof autoReel?.regenerations_used === "number" ? autoReel.regenerations_used : 0;
  return Math.max(0, AUTO_REEL_MAX_REGENERATIONS - used);
}

/** Edit renders left on this reel (hidden cap of 20). */
export function autoReelEditsLeft(
  autoReel: Pick<AutoReel, "edit_renders"> | null | undefined,
): number {
  const done = typeof autoReel?.edit_renders === "number" ? autoReel.edit_renders : 0;
  return Math.max(0, AUTO_REEL_MAX_EDIT_RENDERS - done);
}

/** Failures where POST /retry is worth offering (server-side problems). */
export const AUTO_REEL_RETRYABLE_ERRORS: readonly string[] = [
  "analysis_failed",
  "render_failed",
  "store_failed",
  "build_failed",
];

/** First 422 message per key under `prefix`, e.g. { BEFORE_MEDIA: "…" } from errors["slots.BEFORE_MEDIA"]. */
export function keyedFieldErrors(
  error: any,
  prefix: string,
): Record<string, string> {
  const errors = error?.data?.errors ?? error?.response?.errors ?? {};
  const out: Record<string, string> = {};
  for (const [field, value] of Object.entries(errors)) {
    if (!field.startsWith(`${prefix}.`)) continue;
    // "slots.KEY" or "slots.KEY.media_asset_id" → KEY
    const key = field.slice(prefix.length + 1).split(".")[0];
    const message = Array.isArray(value) ? value[0] : value;
    if (key && typeof message === "string" && !out[key]) out[key] = message;
  }
  return out;
}

/** 422 fields about a phone song and its copyright confirmation */
const PHONE_MUSIC_ERROR_FIELDS: readonly string[] = [
  "phone_music_asset_id",
  "music_start_seconds",
  "copyright_confirmed",
  "copyright_wording_version",
];

/** 422 on `music`, `music.url`, `music.license`… or on a phone song */
export function musicFieldError(error: any): string | null {
  const errors = error?.data?.errors ?? {};
  for (const [field, value] of Object.entries(errors)) {
    if (
      field !== "music" &&
      !field.startsWith("music.") &&
      !PHONE_MUSIC_ERROR_FIELDS.includes(field)
    ) {
      continue;
    }
    const message = Array.isArray(value) ? value[0] : value;
    if (typeof message === "string") return message;
  }
  return null;
}
