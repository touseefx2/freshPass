import i18n from "i18next";
import { ApiService } from "@/src/services/api";
import { sharedReelEndpoints } from "@/src/services/endpoints";
import {
  prepareSharedVideo,
  uploadVideoMultipart,
} from "@/src/services/videoUploadService";
import type { PickedVideo } from "@/src/hooks/usePickVideo";
import type {
  AcceptSharedReelBody,
  SharedReel,
  SharedReelPage,
  SharedReelStatus,
} from "@/src/types/sharedReel";

/**
 * Member-to-pro video sharing (backend Phase 5 Part B).
 * Limits (length, waiting videos, points) are never hard-coded: the server's
 * 422 / 403 message is shown as sent.
 */

type Envelope<T> = { success: boolean; message?: string; data: T };
type AnyRecord = Record<string, unknown>;

const asRecord = (v: unknown): AnyRecord | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as AnyRecord) : null;
const toNum = (v: unknown, fallback = 0): number => {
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
const toBool = (v: unknown): boolean => v === true || v === 1 || v === "1";

const STATUSES: SharedReelStatus[] = [
  "pending",
  "accepted",
  "declined",
  "expired",
];

export function normalizeSharedReel(raw: unknown): SharedReel | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const status = STATUSES.includes(r.status as SharedReelStatus)
    ? (r.status as SharedReelStatus)
    : "pending";
  const video = asRecord(r.video) ?? {};
  const member = asRecord(r.member);
  const business = asRecord(r.business);
  const playback = toText(video.playback_url) ?? toText(video.url);
  return {
    id: toNum(r.id),
    status,
    status_label: toText(r.status_label) ?? status,
    sent_at: toText(r.sent_at) ?? toText(r.created_at),
    expires_at: toText(r.expires_at),
    reviewed_at: toText(r.reviewed_at),
    decline_reason: toText(r.decline_reason),
    can_resend: toBool(r.can_resend),
    video: {
      // Missing flag: treat a playable URL as ready
      is_ready: video.is_ready == null ? !!playback : toBool(video.is_ready),
      playback_url: playback,
      thumbnail_url: toText(video.thumbnail_url),
      duration_seconds: toNumOrNull(video.duration_seconds),
    },
    member:
      member && member.id != null
        ? {
            id: toNum(member.id),
            name: toText(member.name) ?? "",
            username: toText(member.username),
          }
        : null,
    business:
      business && business.id != null
        ? {
            id: toNum(business.id),
            title: toText(business.title) ?? toText(business.name) ?? "",
            image_url: toText(business.image_url),
          }
        : null,
    reel_id: toNumOrNull(r.reel_id),
  };
}

/** `data.shared_reel` (tolerates the object sent straight in `data`). */
function readSharedReel(response: unknown): SharedReel {
  const data = asRecord(asRecord(response)?.data);
  const item =
    normalizeSharedReel(data?.shared_reel) ?? normalizeSharedReel(data);
  if (!item) {
    throw new Error(
      toText(asRecord(response)?.message) ?? i18n.t("srGenericError"),
    );
  }
  return item;
}

function readPage(
  response: unknown,
  page: number,
  withPendingCount: boolean,
): SharedReelPage {
  const d = asRecord(asRecord(response)?.data) ?? {};
  const list = Array.isArray(d.shared_reels)
    ? d.shared_reels
    : Array.isArray(d.data)
      ? d.data
      : [];
  const items = list
    .map(normalizeSharedReel)
    .filter((x): x is SharedReel => x != null);
  const meta = asRecord(d.pagination) ?? asRecord(d.meta);
  return {
    items,
    pendingCount:
      withPendingCount && d.pending_count != null
        ? toNum(d.pending_count)
        : null,
    meta: meta
      ? {
          current_page: toNum(meta.current_page, page),
          last_page: Math.max(1, toNum(meta.last_page, page)),
          total: toNum(meta.total, items.length),
        }
      : // No paging info: everything came in one page
        { current_page: page, last_page: page, total: items.length },
  };
}

export type SendSharedReelPhase = "preparing" | "uploading";

/**
 * POST /api/shared-reels (multipart). Compresses like reels do, then uploads.
 * `onProgress` gets the overall ratio 0..1 (preparing ≈ first 30 %) and the
 * current phase. Abort with `signal` → rejects with UploadCancelledError
 * (check with `isUploadAbort`).
 */
export async function sendSharedReel(params: {
  businessId: number;
  video: PickedVideo;
  onProgress?: (ratio: number, phase: SendSharedReelPhase) => void;
  signal?: AbortSignal;
}): Promise<SharedReel> {
  const { businessId, video, onProgress, signal } = params;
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
    business_id: String(businessId),
    source_type: video.sourceType,
    duration_seconds: String(durationSeconds),
    permission_granted: "1",
  };
  if (prepared.width != null) fields.width = String(Math.round(prepared.width));
  if (prepared.height != null) {
    fields.height = String(Math.round(prepared.height));
  }

  onProgress?.(PREP_SHARE, "uploading");
  const response = await uploadVideoMultipart({
    url: sharedReelEndpoints.create,
    fields,
    file: { uri: prepared.uri, name: prepared.name, type: prepared.type },
    onProgress: (r) =>
      onProgress?.(PREP_SHARE + r * (1 - PREP_SHARE), "uploading"),
    signal,
  });
  return readSharedReel(response);
}

/** GET /api/shared-reels/sent — member, newest first */
export async function fetchSentSharedReels(
  page = 1,
  perPage = 20,
): Promise<SharedReelPage> {
  const response = await ApiService.get<Envelope<unknown>>(
    sharedReelEndpoints.sent(page, perPage),
  );
  return readPage(response, page, true);
}

/** POST /api/shared-reels/{id}/resend — declined / expired only, no new upload */
export async function resendSharedReel(
  id: number,
  businessId: number,
): Promise<SharedReel> {
  const response = await ApiService.post<Envelope<unknown>>(
    sharedReelEndpoints.resend(id),
    { business_id: businessId, permission_granted: true },
  );
  return readSharedReel(response);
}

/** GET /api/shared-reels/received — pro (business mode); 403 without a business */
export async function fetchReceivedSharedReels(
  status: SharedReelStatus | undefined,
  page = 1,
  perPage = 20,
): Promise<SharedReelPage> {
  const response = await ApiService.get<Envelope<unknown>>(
    sharedReelEndpoints.received(status, page, perPage),
  );
  return readPage(response, page, false);
}

/** POST /api/shared-reels/{id}/accept — posts the reel with the member tagged */
export async function acceptSharedReel(
  id: number,
  body: AcceptSharedReelBody,
): Promise<SharedReel> {
  const payload: AnyRecord = {
    category_id: body.category_id,
    caption: body.caption.trim(),
  };
  if (body.service_id != null) payload.service_id = body.service_id;
  const response = await ApiService.post<Envelope<unknown>>(
    sharedReelEndpoints.accept(id),
    payload,
  );
  return readSharedReel(response);
}

/** POST /api/shared-reels/{id}/decline — reason is optional, shown to the member */
export async function declineSharedReel(
  id: number,
  reason?: string,
): Promise<SharedReel> {
  const trimmed = reason?.trim() ?? "";
  const response = await ApiService.post<Envelope<unknown>>(
    sharedReelEndpoints.decline(id),
    trimmed ? { reason: trimmed } : {},
  );
  return readSharedReel(response);
}

/**
 * Share a Reel opened from My Reels → success "View my reels" goes back and
 * asks the My Reels screen below to show its Sent tab (read once on focus).
 */
const myReelsSentRequest = { pending: false };
export function requestMyReelsSentTab(): void {
  myReelsSentRequest.pending = true;
}
export function takeMyReelsSentTabRequest(): boolean {
  const pending = myReelsSentRequest.pending;
  myReelsSentRequest.pending = false;
  return pending;
}
