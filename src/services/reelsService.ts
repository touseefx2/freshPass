import i18n from "i18next";
import { ApiService } from "@/src/services/api";
import {
  autoReelEndpoints,
  myLooksEndpoints,
  reelTemplateEndpoints,
  reelsEndpoints,
  reportsEndpoints,
  tryOnEndpoints,
} from "@/src/services/endpoints";
import Logger from "@/src/services/logger";
import { markGoldDone } from "@/src/utils/goldFrames";
import { prepareImageForUpload } from "@/src/utils/prepareImageForUpload";
import type {
  AutoReel,
  AutoReelTemplate,
  BuildAutoReelPayload,
  CreateAutoReelPayload,
  PublishAutoReelPayload,
  CreateReelPayload,
  FeedReel,
  GenerateReelPayload,
  GenerateReelResponse,
  GenerationStatusResponse,
  LikeResponse,
  MyLookListItem,
  OwnerReel,
  PageMeta,
  ReelCategoryCard,
  ReelComment,
  ReelEventType,
  ReelLookResponse,
  ReelCredits,
  ReelPerformanceStats,
  ReelTemplate,
  ReelTryOnStartResponse,
  ReelTryOnStatusResponse,
  ReportReason,
  ReportResponse,
  SaveResponse,
  SavedAiLook,
  ShareResponse,
  UpdateReelPayload,
} from "@/src/types/reels";

export const REELS_MINE_PER_PAGE = 20;
export const REELS_FEED_PER_PAGE = 10;
export const REELS_COMMENTS_PER_PAGE = 20;
export const MY_LOOKS_PER_PAGE = 20;

type Envelope<T> = {
  success: boolean;
  message?: string;
  data: T;
};

/** Active Shotstack reel templates (optional category filter). */
export async function listReelTemplates(
  category?: string,
): Promise<ReelTemplate[]> {
  const response = await ApiService.get<Envelope<ReelTemplate[]>>(
    reelTemplateEndpoints.list({ category }),
  );
  return response?.data ?? [];
}

/** POST /api/reels/generate — counts toward the monthly reel limit (422 on `reel`). */
export async function generateReelFromTemplate(
  payload: GenerateReelPayload,
): Promise<GenerateReelResponse> {
  const response = await ApiService.post<Envelope<GenerateReelResponse>>(
    reelTemplateEndpoints.generate,
    payload,
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcStartGenerationFailed"));
  }
  return response.data;
}

export const AUTO_REELS_PER_PAGE = 20;

/** Active auto-reel templates, already in display order. Admins change them often — don't cache. */
export async function listAutoReelTemplates(): Promise<AutoReelTemplate[]> {
  const response = await ApiService.get<Envelope<AutoReelTemplate[]>>(
    autoReelEndpoints.templates,
  );
  return response?.data ?? [];
}

/** POST /api/auto-reels → 202 with status "pending". */
export async function createAutoReel(
  payload: CreateAutoReelPayload,
): Promise<AutoReel> {
  const response = await ApiService.post<Envelope<AutoReel>>(
    autoReelEndpoints.create,
    payload,
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcStartAutoReelFailed"));
  }
  return response.data;
}

export async function getAutoReel(id: number | string): Promise<AutoReel> {
  const response = await ApiService.get<Envelope<AutoReel>>(
    autoReelEndpoints.getById(id),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcAutoReelNotFound"));
  }
  return response.data;
}

/** Business's auto reels, newest first. */
export async function listAutoReels(
  page: number = 1,
  status?: string,
  perPage: number = AUTO_REELS_PER_PAGE,
  mine: boolean = false,
): Promise<{ autoReels: AutoReel[]; meta: PageMeta }> {
  const response = await ApiService.get<
    Envelope<{ data: AutoReel[]; meta: PageMeta }>
  >(autoReelEndpoints.list({ page, per_page: perPage, status, mine }));
  return {
    autoReels: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {
      per_page: perPage,
      has_more: false,
      current_page: page,
    },
  };
}

/** Only for failed auto reels. Counts toward the monthly reel limit again. */
export async function retryAutoReel(id: number | string): Promise<AutoReel> {
  const response = await ApiService.post<Envelope<AutoReel>>(
    autoReelEndpoints.retry(id),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcRetryAutoReelFailed"));
  }
  return response.data;
}

/**
 * Publish a finished auto reel as a reel. Body is optional — fields left out
 * use the values chosen when the auto reel was started. Doesn't count toward
 * the monthly limit (already counted when made). Returns the auto reel with `reel` set.
 */
export async function publishAutoReel(
  id: number | string,
  payload: PublishAutoReelPayload = {},
): Promise<AutoReel> {
  const response = await ApiService.post<Envelope<AutoReel>>(
    autoReelEndpoints.publish(id),
    payload,
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcPublishFailed"));
  }
  markGoldDone("createReel");
  return response.data;
}

/**
 * Video design in `review` → build it with the user's choices (one per
 * photo/video slot, every text, music for silent designs). 202 → `pending`;
 * poll to `ready` as usual. 422s are keyed `slots.KEY` / `texts.KEY` / `music`.
 * From `ready` / `failed` this is Edit: only the changed slots are needed (every
 * text still is, and music on silent designs — the server keeps neither); it
 * costs 1 credit and is capped at 20 per reel.
 */
export async function buildAutoReel(
  id: number | string,
  payload: BuildAutoReelPayload,
): Promise<AutoReel> {
  const response = await ApiService.post<Envelope<AutoReel>>(
    autoReelEndpoints.build(id),
    payload,
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcBuildFailed"));
  }
  return response.data;
}

/**
 * Auto-built reel (`ready` / `failed`) → a new version with other moments
 * from the same analysis. 202 → `rendering`. 1 credit, max 5 per reel.
 */
export async function regenerateAutoReel(id: number | string): Promise<AutoReel> {
  const response = await ApiService.post<Envelope<AutoReel>>(
    autoReelEndpoints.regenerate(id),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcRegenerateFailed"));
  }
  return response.data;
}

/**
 * The business's reel credits this month (create / regenerate / edit cost 1).
 * null when they can't be loaded — callers then rely on the server's 422.
 */
export async function getReelCredits(): Promise<ReelCredits | null> {
  try {
    const response = await ApiService.get<Envelope<ReelCredits>>(
      autoReelEndpoints.credits,
    );
    const data = response?.data;
    if (data && typeof data.remaining === "number") return data;
    return null;
  } catch (error) {
    Logger.warn("Reel credits not available:", error);
    return null;
  }
}

export async function getGenerationStatus(
  reelId: number | string,
): Promise<GenerationStatusResponse> {
  const response = await ApiService.get<Envelope<GenerationStatusResponse>>(
    reelTemplateEndpoints.generationStatus(reelId),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcGetStatusFailed"));
  }
  return response.data;
}

export async function createReel(
  payload: CreateReelPayload,
): Promise<OwnerReel> {
  const response = await ApiService.post<Envelope<OwnerReel>>(
    reelsEndpoints.create,
    payload,
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcCreateFailed"));
  }
  if (response.data.status === "published") markGoldDone("createReel");
  return response.data;
}

/** Business reels; `mine` = only the ones the logged-in user created. */
export async function listMyReels(
  page: number = 1,
  status?: string,
  perPage: number = REELS_MINE_PER_PAGE,
  mine: boolean = false,
): Promise<{ reels: OwnerReel[]; meta: PageMeta }> {
  const response = await ApiService.get<
    Envelope<{ data: OwnerReel[]; meta: PageMeta }>
  >(reelsEndpoints.mine({ page, per_page: perPage, status, mine }));
  return {
    reels: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {
      per_page: perPage,
      has_more: false,
      current_page: page,
    },
  };
}

export async function getMyReel(id: number | string): Promise<OwnerReel> {
  const response = await ApiService.get<Envelope<OwnerReel>>(
    reelsEndpoints.mineById(id),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcReelNotFound"));
  }
  return response.data;
}

export async function updateReel(
  id: number | string,
  payload: UpdateReelPayload,
): Promise<OwnerReel> {
  const response = await ApiService.put<Envelope<OwnerReel>>(
    reelsEndpoints.update(id),
    payload,
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcUpdateFailed"));
  }
  return response.data;
}

export async function publishReel(id: number | string): Promise<OwnerReel> {
  const response = await ApiService.post<Envelope<OwnerReel>>(
    reelsEndpoints.publish(id),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcPublishFailed"));
  }
  markGoldDone("createReel");
  return response.data;
}

export async function unpublishReel(id: number | string): Promise<OwnerReel> {
  const response = await ApiService.post<Envelope<OwnerReel>>(
    reelsEndpoints.unpublish(id),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcUnpublishFailed"));
  }
  return response.data;
}

export async function deleteReel(id: number | string): Promise<void> {
  await ApiService.delete(reelsEndpoints.delete(id));
}

/** `mine` = only the caller's reels (owner's "My reels"); staff always get their own. */
export async function getBusinessReelStats(
  mine: boolean = false,
): Promise<ReelPerformanceStats> {
  const response = await ApiService.get<Envelope<ReelPerformanceStats>>(
    reelsEndpoints.mineStats({ mine }),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcLoadStatsFailed"));
  }
  return response.data;
}

export async function getReelStats(
  id: number | string,
): Promise<ReelPerformanceStats> {
  const response = await ApiService.get<Envelope<ReelPerformanceStats>>(
    reelsEndpoints.mineReelStats(id),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcLoadReelStatsFailed"));
  }
  return response.data;
}

export async function fetchReelCategories(): Promise<ReelCategoryCard[]> {
  const response = await ApiService.get<Envelope<ReelCategoryCard[]>>(
    reelsEndpoints.categories,
  );
  return response?.data ?? [];
}

export async function fetchReelFeed(params: {
  category_id?: number | string;
  first_reel_id?: number | string;
  per_page?: number;
  cursor?: string;
  latitude?: number;
  longitude?: number;
  tab?: "for_you" | "following";
}): Promise<{ reels: FeedReel[]; meta: PageMeta }> {
  const response = await ApiService.get<
    Envelope<{ data: FeedReel[]; meta: PageMeta }>
  >(
    reelsEndpoints.feed({
      ...params,
      per_page: params.per_page ?? REELS_FEED_PER_PAGE,
    }),
  );
  return {
    reels: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {
      per_page: params.per_page ?? REELS_FEED_PER_PAGE,
      has_more: false,
      next_cursor: null,
    },
  };
}

/**
 * Freshy section (admin reels) sits in the category list under this id.
 * Not a real category: never sent as category_id, no dwell report.
 */
export const FRESHY_SECTION_ID = -1;

export const isFreshySection = (categoryId?: number | string | null) =>
  categoryId != null && String(categoryId) === String(FRESHY_SECTION_ID);

export async function fetchFreshyFeed(params: {
  per_page?: number;
  cursor?: string;
  latitude?: number;
  longitude?: number;
}): Promise<{ reels: FeedReel[]; meta: PageMeta }> {
  const response = await ApiService.get<
    Envelope<{ data: FeedReel[]; meta: PageMeta }>
  >(
    reelsEndpoints.freshyFeed({
      ...params,
      per_page: params.per_page ?? REELS_FEED_PER_PAGE,
    }),
  );
  return {
    // Everything here is a Freshy reel, even if the flag is missing
    reels: (response?.data?.data ?? []).map((r) => ({ ...r, is_freshy: true })),
    meta: response?.data?.meta ?? {
      per_page: params.per_page ?? REELS_FEED_PER_PAGE,
      has_more: false,
      next_cursor: null,
    },
  };
}

/** Freshy card for the reels sections, or null when it has no reels / fails. */
async function fetchFreshyCard(name: string): Promise<ReelCategoryCard | null> {
  try {
    const { reels } = await fetchFreshyFeed({ per_page: 1 });
    const cover = reels[0];
    if (!cover) return null;
    return {
      id: FRESHY_SECTION_ID,
      name,
      total_views: 0,
      cover_reel: cover,
      is_freshy: true,
    };
  } catch (error) {
    Logger.error("Failed to load Freshy reels:", error);
    return null;
  }
}

/**
 * Reel sections for the home row and category swipe: Freshy first (when it
 * has reels), then the pro categories. Pickers keep using fetchReelCategories.
 */
export async function fetchReelSections(
  freshyName: string,
): Promise<ReelCategoryCard[]> {
  const [categories, freshy] = await Promise.all([
    fetchReelCategories(),
    fetchFreshyCard(freshyName),
  ]);
  return freshy ? [freshy, ...categories] : categories;
}

export async function getPublicReel(
  id: number | string,
  coords?: { latitude?: number; longitude?: number },
): Promise<FeedReel> {
  const response = await ApiService.get<Envelope<FeedReel>>(
    reelsEndpoints.getById(id, coords),
  );
  if (!response?.data) {
    const notFound = new Error(
      response?.message || i18n.t("reelsSvcReelNotFound"),
    );
    (notFound as any).status = 404;
    throw notFound;
  }
  return response.data;
}

/** Fire-and-forget view count. Ignores 429. `counted` = this play adds to the public total. */
export async function recordReelView(
  id: number | string,
): Promise<{ views: number; counted: boolean } | null> {
  try {
    const response = await ApiService.post<
      Envelope<{ views?: number; counted?: boolean }>
    >(reelsEndpoints.view(id));
    if (!response?.data) return null;
    return {
      views: response.data.views ?? 0,
      counted: Boolean(response.data.counted),
    };
  } catch (error: any) {
    if (error?.response?.status === 429 || error?.status === 429) return null;
    Logger.error(`Failed to record reel view ${id}:`, error);
    return null;
  }
}

/**
 * Fire-and-forget: how long one play lasted (sent when the viewer leaves the reel).
 * `watchedMs` = time actually playing (loops in, pauses out). Never retried.
 */
export async function recordReelWatch(
  id: number | string,
  watchedMs: number,
  durationMs: number,
): Promise<void> {
  try {
    await ApiService.post(reelsEndpoints.watch(id), {
      watched_ms: Math.max(0, Math.round(watchedMs)),
      duration_ms: Math.round(durationMs),
    });
  } catch (error: any) {
    const status = error?.response?.status ?? error?.status;
    if (status === 429 || status === 404) return;
    Logger.error(`Failed to record reel watch ${id}:`, error);
  }
}

/**
 * R-24: report how long a viewer stayed in a category.
 * Call once when leaving (swipe away or leave feed). Send 0 if they watched nothing.
 * Guests get 200 with nothing stored — no auth branch needed.
 */
export async function reportCategoryDwell(
  categoryId: number | string,
  reelsSeen: number,
): Promise<void> {
  const clamped = Math.min(500, Math.max(0, Math.floor(reelsSeen)));
  try {
    await ApiService.post(reelsEndpoints.categoryDwell(categoryId), {
      reels_seen: clamped,
    });
  } catch (error: any) {
    const status = error?.response?.status ?? error?.status;
    if (status === 429 || status === 404) return;
    Logger.error(`Failed to report category dwell ${categoryId}:`, error);
  }
}

/** Fire-and-forget conversion events. */
export async function reportReelEvent(
  id: number | string,
  event: ReelEventType,
): Promise<void> {
  try {
    await ApiService.post(reelsEndpoints.events(id), { event });
  } catch (error: any) {
    if (error?.response?.status === 429 || error?.status === 429) return;
    if (error?.response?.status === 404 || error?.status === 404) return;
    Logger.error(`Failed to report reel event ${event} for ${id}:`, error);
  }
}

export async function likeReel(
  id: number | string,
): Promise<{ liked: boolean; likes: number }> {
  const response = await ApiService.post<LikeResponse>(reelsEndpoints.like(id));
  return {
    liked: response?.data?.liked ?? true,
    likes: response?.data?.likes ?? 0,
  };
}

export async function unlikeReel(
  id: number | string,
): Promise<{ liked: boolean; likes: number }> {
  const response = await ApiService.delete<LikeResponse>(
    reelsEndpoints.like(id),
  );
  return {
    liked: response?.data?.liked ?? false,
    likes: response?.data?.likes ?? 0,
  };
}

export async function saveReel(
  id: number | string,
): Promise<{ saved: boolean; saves: number }> {
  const response = await ApiService.post<SaveResponse>(reelsEndpoints.save(id));
  return {
    saved: response?.data?.saved ?? true,
    saves: response?.data?.saves ?? 0,
  };
}

export async function unsaveReel(
  id: number | string,
): Promise<{ saved: boolean; saves: number }> {
  const response = await ApiService.delete<SaveResponse>(
    reelsEndpoints.save(id),
  );
  return {
    saved: response?.data?.saved ?? false,
    saves: response?.data?.saves ?? 0,
  };
}

/** Saved reels, most recently saved first. Cursor paged. Default type=reels. */
export async function fetchMyLooks(params?: {
  cursor?: string;
  per_page?: number;
  latitude?: number;
  longitude?: number;
  type?: "reels" | "ai" | "all";
  cursor_reels?: string;
  cursor_ai?: string;
}): Promise<{
  reels: FeedReel[];
  items: MyLookListItem[];
  meta: PageMeta;
}> {
  const perPage = params?.per_page ?? MY_LOOKS_PER_PAGE;
  const type = params?.type ?? "reels";
  const response = await ApiService.get<
    Envelope<{ data: (FeedReel | MyLookListItem)[]; meta: PageMeta }>
  >(
    myLooksEndpoints.list({
      ...params,
      type,
      per_page: perPage,
    }),
  );
  const raw = response?.data?.data ?? [];
  const meta = response?.data?.meta ?? {
    per_page: perPage,
    has_more: false,
    next_cursor: null,
  };

  if (type === "reels") {
    const reels = raw as FeedReel[];
    return {
      reels,
      items: reels.map((reel) => ({ type: "reel" as const, reel })),
      meta,
    };
  }

  const items = (raw as MyLookListItem[]).map((row) => {
    if (row?.type === "ai_look") return row;
    if (row?.type === "reel") return row;
    // Defensive: plain reel objects if server omits wrapper for type=ai
    const asReel = row as unknown as FeedReel;
    if (asReel && typeof asReel === "object" && "id" in asReel && "video" in asReel) {
      return { type: "reel" as const, reel: asReel };
    }
    return row;
  });

  const reels = items
    .map((item) =>
      item.type === "reel" ? item.reel : item.reel ?? null,
    )
    .filter((r): r is FeedReel => !!r);

  return { reels, items, meta };
}

/** GET /api/reels/{id}/look — also records look_tap. */
export async function fetchReelLook(
  id: number | string,
): Promise<ReelLookResponse> {
  const response = await ApiService.get<Envelope<ReelLookResponse>>(
    reelsEndpoints.look(id),
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcLoadLookOptionsFailed"));
  }
  return response.data;
}

/**
 * POST /api/reels/{id}/try-on — multipart source_image only.
 * Credits are debited server-side; do not update quota locally beyond re-read.
 */
export async function startReelTryOn(
  id: number | string,
  sourceImageUri: string,
): Promise<ReelTryOnStartResponse> {
  const formData = new FormData();
  const prepared = await prepareImageForUpload(sourceImageUri, "source_image");
  formData.append("source_image", prepared as any);

  const response = await ApiService.post<Envelope<ReelTryOnStartResponse>>(
    reelsEndpoints.tryOn(id),
    formData,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  const data = response?.data ?? (response as unknown as ReelTryOnStartResponse);
  if (!data?.job_id) {
    throw new Error(
      (response as any)?.message || i18n.t("reelsSvcStartTryOnFailed"),
    );
  }
  return data as ReelTryOnStartResponse;
}

/** GET /api/try-ons/{job_id} */
export async function getReelTryOnStatus(
  jobId: string,
): Promise<ReelTryOnStatusResponse> {
  const response = await ApiService.get<Envelope<ReelTryOnStatusResponse>>(
    tryOnEndpoints.getByJobId(jobId),
  );
  const data = response?.data ?? (response as unknown as ReelTryOnStatusResponse);
  if (!data?.job_id) {
    throw new Error(
      (response as any)?.message || i18n.t("reelsSvcLoadTryOnStatusFailed"),
    );
  }
  return data as ReelTryOnStatusResponse;
}

export async function saveAiLook(params: {
  jobId: string;
  view?: string;
}): Promise<SavedAiLook> {
  const response = await ApiService.post<Envelope<SavedAiLook>>(
    myLooksEndpoints.saveAi,
    {
      job_id: params.jobId,
      ...(params.view ? { view: params.view } : {}),
    },
  );
  if (!response?.data) {
    throw new Error(response?.message || i18n.t("reelsSvcSaveLookFailed"));
  }
  return response.data;
}

export async function deleteAiLook(id: number | string): Promise<void> {
  await ApiService.delete(myLooksEndpoints.deleteAi(id));
}

/**
 * Counts a share. Fire-and-forget — the link is already on the item, so a
 * failure here must never block the share sheet.
 */
export async function shareReel(
  id: number | string,
): Promise<{ share_url: string | null; shares: number | null }> {
  try {
    const response = await ApiService.post<ShareResponse>(
      reelsEndpoints.share(id),
    );
    return {
      share_url: response?.data?.share_url ?? null,
      shares: response?.data?.shares ?? null,
    };
  } catch (error: any) {
    const status = error?.response?.status ?? error?.status;
    if (status === 429 || status === 404) return { share_url: null, shares: null };
    Logger.error(`Failed to count reel share ${id}:`, error);
    return { share_url: null, shares: null };
  }
}

export async function listReelComments(
  id: number | string,
  params?: { cursor?: string; per_page?: number },
): Promise<{ comments: ReelComment[]; meta: PageMeta }> {
  const perPage = params?.per_page ?? REELS_COMMENTS_PER_PAGE;
  const response = await ApiService.get<any>(
    reelsEndpoints.comments(id, { cursor: params?.cursor, per_page: perPage }),
  );
  // Backend may return either { data: { data, meta } } or { data: [], meta }.
  const root = response?.data;
  const comments: ReelComment[] = Array.isArray(root)
    ? root
    : Array.isArray(root?.data)
      ? root.data
      : [];
  const meta: PageMeta =
    (Array.isArray(root) ? response?.meta : root?.meta) ?? {
      per_page: perPage,
      has_more: false,
      next_cursor: null,
    };
  return { comments, meta };
}

export async function postReelComment(
  id: number | string,
  body: string,
): Promise<ReelComment> {
  const response = await ApiService.post<any>(reelsEndpoints.comments(id), {
    body,
  });
  const created = response?.data?.data ?? response?.data;
  if (!created || typeof created !== "object" || !("id" in created)) {
    throw new Error(response?.message || i18n.t("reelsSvcPostCommentFailed"));
  }
  return created as ReelComment;
}

export async function deleteReelComment(
  id: number | string,
  commentId: number | string,
): Promise<void> {
  await ApiService.delete(reelsEndpoints.commentDelete(id, commentId));
}

export async function reportReel(
  id: number | string,
  reason: string,
  note?: string,
): Promise<{ already: boolean }> {
  const response = await ApiService.post<ReportResponse>(
    reelsEndpoints.report(id),
    { reason, ...(note?.trim() ? { note: note.trim() } : {}) },
  );
  return { already: response?.data?.already ?? false };
}

export async function reportReelComment(
  id: number | string,
  commentId: number | string,
  reason: string,
  note?: string,
): Promise<{ already: boolean }> {
  const response = await ApiService.post<ReportResponse>(
    reelsEndpoints.commentReport(id, commentId),
    { reason, ...(note?.trim() ? { note: note.trim() } : {}) },
  );
  return { already: response?.data?.already ?? false };
}

/** Fetched every time the report sheet opens — the server owns the list and labels. */
export async function fetchReportReasons(): Promise<ReportReason[]> {
  const response = await ApiService.get<Envelope<ReportReason[]>>(
    reportsEndpoints.reasons,
  );
  return response?.data ?? [];
}
