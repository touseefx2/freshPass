import i18n from "i18next";
import { ApiService } from "@/src/services/api";
import { memberReelEndpoints } from "@/src/services/endpoints";
import {
  prepareSharedVideo,
  uploadVideoMultipart,
} from "@/src/services/videoUploadService";
import type { PickedVideo } from "@/src/hooks/usePickVideo";
import type {
  AffiliatePagination,
  MemberReel,
  MemberReelPro,
  MemberReelsPage,
  MemberReelStatus,
  MemberReelType,
  PostMemberReelResult,
} from "@/src/types/affiliateProgram";
import type { FeedReel } from "@/src/types/reels";

/**
 * Reels posted by Ambassadors and Affiliates (backend Phase 9 §7).
 * They show on the member's fan profile and My Reels, not in For You.
 * `can_post` and `max_seconds` come from GET /api/member-reels — never
 * hard-code them; the server's 422 / 403 message is shown as sent.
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

/** `data`, or `data.data` when the dev API wraps it once more. */
function readData(response: unknown): AnyRecord {
  const d = asRecord(asRecord(response)?.data) ?? {};
  const inner = asRecord(d.data);
  return inner && Object.keys(d).length === 1 ? inner : d;
}

function readMessage(response: unknown): string | null {
  return toText(asRecord(response)?.message);
}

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
  if (!meta) return { current_page: page, last_page: page, total: count };
  return {
    current_page: toNum(meta.current_page, page),
    last_page: Math.max(1, toNum(meta.last_page, page)),
    total: toNum(meta.total, count),
  };
}

const STATUSES: MemberReelStatus[] = [
  "processing",
  "published",
  "held",
  "failed",
  "removed",
];

function readStatus(r: AnyRecord): MemberReelStatus {
  if (STATUSES.includes(r.status as MemberReelStatus)) {
    return r.status as MemberReelStatus;
  }
  // Missing / unknown status: go by the video's own status
  const video = String(r.video_status ?? "").toLowerCase();
  if (video === "failed") return "failed";
  if (video && video !== "ready" && video !== "published") return "processing";
  return "published";
}

/**
 * Member reel = the feed reel object + status / video_status /
 * video_failure_reason / type. Missing feed parts get safe defaults so the
 * existing reel player and grid tiles can use it as a FeedReel.
 */
export function normalizeMemberReel(raw: unknown): MemberReel | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const video = asRecord(r.video) ?? {};
  const stats = asRecord(r.stats) ?? {};
  const viewer = asRecord(r.viewer) ?? {};
  const business = asRecord(r.business) ?? {};
  const type = r.type === "look" || r.type === "product" ? r.type : null;
  return {
    ...(r as unknown as FeedReel),
    id: toNum(r.id),
    caption: typeof r.caption === "string" ? r.caption : "",
    look_tag: toText(r.look_tag),
    promotion_text: toText(r.promotion_text),
    product_tag: toText(r.product_tag),
    published_at: toText(r.published_at),
    category: (asRecord(r.category) as FeedReel["category"]) ?? null,
    service: (asRecord(r.service) as FeedReel["service"]) ?? null,
    video: {
      ...(video as Partial<FeedReel["video"]>),
      playback_url: toText(video.playback_url) ?? toText(video.url) ?? "",
      thumbnail_url: toText(video.thumbnail_url),
      duration_seconds: toNumOrNull(video.duration_seconds),
    },
    business: {
      ...(business as Partial<FeedReel["business"]>),
      id: toNum(business.id),
      title: toText(business.title) ?? toText(business.name) ?? "",
    },
    stats: {
      views: toNum(stats.views),
      likes: toNum(stats.likes),
      comments: toNum(stats.comments),
      shares: toNum(stats.shares),
      saves: toNum(stats.saves),
    },
    viewer: {
      liked: toBool(viewer.liked),
      saved: toBool(viewer.saved),
      following: toBool(viewer.following),
    },
    posted_by_member:
      r.posted_by_member == null ? true : toBool(r.posted_by_member),
    affiliate_code: toText(r.affiliate_code),
    status: readStatus(r),
    video_status: toText(r.video_status),
    video_failure_reason: toText(r.video_failure_reason),
    type: type as MemberReelType | null,
  };
}

function normalizePro(raw: unknown): MemberReelPro | null {
  const r = asRecord(raw);
  if (!r) return null;
  const nested = asRecord(r.business);
  const src = nested ?? r;
  const id = toNumOrNull(r.business_id ?? src.id);
  if (id == null) return null;
  const services = (Array.isArray(r.services) ? r.services : [])
    .map((s) => {
      const row = asRecord(s);
      const sid = toNumOrNull(row?.id ?? row?.service_id);
      const name = toText(row?.name) ?? toText(row?.title);
      return sid != null && name ? { id: sid, name } : null;
    })
    .filter((s): s is { id: number; name: string } => s != null);
  return {
    id,
    title:
      toText(src.title) ?? toText(src.name) ?? toText(r.business_name) ?? "",
    image_url: toText(src.image_url) ?? toText(src.logo_url),
    last_visit_date: toText(r.last_visit_date),
    services,
  };
}

function readReel(response: unknown): MemberReel | null {
  const d = readData(response);
  return normalizeMemberReel(d.reel) ?? normalizeMemberReel(d);
}

/** True for the 404 of an endpoint the backend has not shipped yet. */
export function isNotAvailableYet(error: unknown): boolean {
  return (error as { status?: number } | null)?.status === 404;
}

// ── List / get / delete ──

/** §7.2 GET /api/member-reels — own posted reels + can_post + max_seconds */
export async function fetchMemberReels(
  page = 1,
  perPage = 20,
): Promise<MemberReelsPage> {
  const response = await ApiService.get<Envelope<unknown>>(
    memberReelEndpoints.list(page, perPage),
  );
  const d = readData(response);
  const reels = toList(d.reels, d.data)
    .map(normalizeMemberReel)
    .filter((x): x is MemberReel => x != null);
  const maxSeconds = toNumOrNull(d.max_seconds);
  return {
    can_post: toBool(d.can_post),
    max_seconds: maxSeconds != null && maxSeconds > 0 ? maxSeconds : null,
    reels,
    pagination: readPagination(d, page, reels.length),
  };
}

/** §7.2 GET /api/member-reels/{id} — poll while `status === "processing"` */
export async function fetchMemberReel(id: number | string): Promise<MemberReel> {
  const response = await ApiService.get<Envelope<unknown>>(
    memberReelEndpoints.byId(id),
  );
  const reel = readReel(response);
  if (!reel) {
    throw new Error(readMessage(response) ?? i18n.t("somethingWentWrong"));
  }
  return reel;
}

/** §7.2 DELETE /api/member-reels/{id}. Emits "deleted". */
export async function deleteMemberReel(id: number): Promise<void> {
  const response = await ApiService.delete<Envelope<unknown>>(
    memberReelEndpoints.remove(id),
  );
  ensureSuccess(response);
  emitMemberReelSignal("deleted", { reelId: id });
}

/**
 * GET /api/member-reels/pros — pros with a completed visit (look reels).
 * Not live on dev yet: throws with `.status === 404` (check with
 * `isNotAvailableYet`) so screens can show a "not available yet" state.
 */
export async function fetchMemberReelPros(): Promise<MemberReelPro[]> {
  const response = await ApiService.get<unknown>(memberReelEndpoints.pros);
  const outer = asRecord(response)?.data;
  const d = readData(response);
  const list = Array.isArray(outer)
    ? outer
    : toList(d.pros, d.businesses, d.data);
  const seen = new Set<number>();
  return list
    .map(normalizePro)
    .filter((p): p is MemberReelPro => {
      if (!p || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
}

// ── Post (§7.1) ──

export type PostMemberReelPhase = "preparing" | "uploading";

type UploadCallbacks = {
  /** Overall 0..1 (preparing ≈ first 30 %) and the current phase */
  onProgress?: (ratio: number, phase: PostMemberReelPhase) => void;
  /** Abort → rejects with UploadCancelledError (check with isUploadAbort) */
  signal?: AbortSignal;
};

export type PostLookReelParams = UploadCallbacks & {
  kind: "look";
  video: PickedVideo;
  /** A pro from the member's completed visits */
  businessId: number;
  categoryId: number;
  /** Optional, one of that pro's services */
  serviceId?: number | null;
  /** Required, max 2200 */
  caption: string;
};

/** "Create My Own Reel" for an approved product */
export type PostProductReelParams = UploadCallbacks & {
  kind: "product";
  applicationId: number;
  video: PickedVideo;
  categoryId: number;
  caption: string;
  reuseProReel?: false;
};

/** "Use the Pro's Reel": no file, no category (application must have reel_reuse_requested) */
export type RepostProReelParams = {
  kind: "product";
  applicationId: number;
  reuseProReel: true;
  caption: string;
};

export type PostMemberReelParams =
  | PostLookReelParams
  | PostProductReelParams
  | RepostProReelParams;

function readPostResult(response: unknown): PostMemberReelResult {
  ensureSuccess(response);
  return { reel: readReel(response), message: readMessage(response) };
}

/**
 * POST /api/member-reels (multipart/form-data). The tracking link on product
 * reels is added by the server. A fresh upload may come back `processing`:
 * poll fetchMemberReel(id) until it changes. Emits "posted" on success.
 */
export async function postMemberReel(
  params: PostMemberReelParams,
): Promise<PostMemberReelResult> {
  const caption = params.caption.trim();

  if (params.kind === "product" && params.reuseProReel === true) {
    // Repost: same multipart endpoint, just without a file or category
    const body = new FormData();
    body.append("type", "product");
    body.append("application_id", String(params.applicationId));
    body.append("reuse_pro_reel", "1");
    body.append("caption", caption);
    const response = await ApiService.post<Envelope<unknown>>(
      memberReelEndpoints.create,
      body,
      { headers: { "Content-Type": "multipart/form-data" } },
    );
    const result = readPostResult(response);
    emitMemberReelSignal("posted", { reelId: result.reel?.id });
    return result;
  }

  const { video, onProgress, signal } = params;
  const PREP_SHARE = 0.3;

  onProgress?.(0, "preparing");
  const prepared = await prepareSharedVideo(video.uri, {
    fileName: video.fileName,
    mimeType: video.mimeType,
    width: video.width,
    height: video.height,
    durationSeconds: video.durationSeconds,
    onProgress: (r) => onProgress?.(r * PREP_SHARE, "preparing"),
    signal,
  });

  const seconds = prepared.durationSeconds ?? video.durationSeconds;
  if (seconds == null || !(seconds > 0)) {
    throw new Error(i18n.t("srVideoLengthUnknown"));
  }
  // Rounded up; a hair of tolerance so a 60.04 s recording is still sent as 60
  const durationSeconds = Math.max(1, Math.ceil(seconds - 0.1));

  const fields: Record<string, string> = {
    type: params.kind,
    category_id: String(params.categoryId),
    caption,
    source_type: video.sourceType,
    duration_seconds: String(durationSeconds),
  };
  if (params.kind === "look") {
    fields.business_id = String(params.businessId);
    if (params.serviceId != null) fields.service_id = String(params.serviceId);
  } else {
    fields.application_id = String(params.applicationId);
  }
  if (prepared.width != null) fields.width = String(Math.round(prepared.width));
  if (prepared.height != null) {
    fields.height = String(Math.round(prepared.height));
  }

  onProgress?.(PREP_SHARE, "uploading");
  const response = await uploadVideoMultipart({
    url: memberReelEndpoints.create,
    fields,
    file: { uri: prepared.uri, name: prepared.name, type: prepared.type },
    onProgress: (r) =>
      onProgress?.(PREP_SHARE + r * (1 - PREP_SHARE), "uploading"),
    signal,
  });
  const result = readPostResult(response);
  emitMemberReelSignal("posted", { reelId: result.reel?.id });
  return result;
}

// ── Small signals between screens ──
// The post screen / delete tells My Reels "Posted" to reload.
export type MemberReelSignal = "posted" | "deleted";
export type MemberReelSignalDetail = { reelId?: number };
type MemberReelListener = (
  signal: MemberReelSignal,
  detail: MemberReelSignalDetail,
) => void;
const memberReelListeners = new Set<MemberReelListener>();

export function subscribeToMemberReelSignals(
  listener: MemberReelListener,
): () => void {
  memberReelListeners.add(listener);
  return () => {
    memberReelListeners.delete(listener);
  };
}

export function emitMemberReelSignal(
  signal: MemberReelSignal,
  detail: MemberReelSignalDetail = {},
): void {
  memberReelListeners.forEach((listener) => {
    try {
      listener(signal, detail);
    } catch {
      // a broken listener must never break the caller
    }
  });
}
