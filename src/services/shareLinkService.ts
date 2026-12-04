import i18n from "i18next";
import { ApiService } from "@/src/services/api";
import { shareLinkEndpoints } from "@/src/services/endpoints";
import type {
  ShareLink,
  ShareLinkClick,
  ShareLinkStats,
  ShareLinkSummary,
  ShareLinkType,
} from "@/src/types/sharedReel";

/**
 * Trackable share links (backend Phase 5 Part A). Signed-in users only —
 * guests never call these (a 401 signs the user out app-wide).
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

const TYPES: ShareLinkType[] = ["reel", "business", "product"];

export function normalizeShareLink(raw: unknown): ShareLink | null {
  const r = asRecord(raw);
  const url = toText(r?.share_url);
  if (!r || r.id == null || !url) return null;
  const type = TYPES.includes(r.type as ShareLinkType)
    ? (r.type as ShareLinkType)
    : "reel";
  return {
    id: toNum(r.id),
    type,
    shareable_id: toNum(r.shareable_id),
    share_code: toText(r.share_code) ?? "",
    share_url: url,
    clicks_count: toNum(r.clicks_count),
    conversions_count: toNum(r.conversions_count),
    shareable_summary: (asRecord(r.shareable_summary) ?? {}) as ShareLinkSummary,
    created_at: toText(r.created_at),
  };
}

function normalizeClick(raw: unknown): ShareLinkClick | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    visitor_user_id: toNumOrNull(r.visitor_user_id),
    conversion_type: toText(r.conversion_type),
    converted_at: toText(r.converted_at),
    created_at: toText(r.created_at) ?? "",
  };
}

// One link per item per user (the server returns the existing one), so keep
// it for the session. Plain object + functions, never read inside a hook body.
const linkCache: { entries: Map<string, Promise<ShareLink>> } = {
  entries: new Map(),
};

export function clearShareLinkCache(): void {
  linkCache.entries.clear();
}

/** POST /api/share-links — cached per "type:id"; a failure is not cached. */
export function createShareLink(
  type: ShareLinkType,
  id: number | string,
): Promise<ShareLink> {
  const key = `${type}:${id}`;
  const cached = linkCache.entries.get(key);
  if (cached) return cached;
  const request = (async () => {
    const response = await ApiService.post<Envelope<unknown>>(
      shareLinkEndpoints.create,
      { type, id: Number(id) },
    );
    const data = asRecord(response?.data);
    const link = normalizeShareLink(data?.link) ?? normalizeShareLink(data);
    if (!link) {
      throw new Error(
        toText(asRecord(response)?.message) ?? i18n.t("shlCreateFailed"),
      );
    }
    return link;
  })();
  linkCache.entries.set(key, request);
  request.catch(() => {
    if (linkCache.entries.get(key) === request) linkCache.entries.delete(key);
  });
  return request;
}

/** GET /api/share-links — newest first */
export async function fetchShareLinks(
  page = 1,
  perPage = 20,
): Promise<{
  links: ShareLink[];
  meta: { current_page: number; last_page: number };
}> {
  const response = await ApiService.get<Envelope<unknown>>(
    shareLinkEndpoints.list(page, perPage),
  );
  const d = asRecord(response?.data) ?? {};
  const list = Array.isArray(d.links)
    ? d.links
    : Array.isArray(d.data)
      ? d.data
      : [];
  const links = list
    .map(normalizeShareLink)
    .filter((l): l is ShareLink => l != null);
  const top = asRecord(response);
  const meta =
    asRecord(d.pagination) ??
    asRecord(d.meta) ??
    asRecord(top?.pagination) ??
    asRecord(top?.meta);
  return {
    links,
    meta: meta
      ? {
          current_page: toNum(meta.current_page, page),
          last_page: Math.max(1, toNum(meta.last_page, page)),
        }
      : // No paging info: a full page may have more behind it; a short or
        // empty page is the end.
        {
          current_page: page,
          last_page: links.length >= perPage ? page + 1 : page,
        },
  };
}

/** GET /api/share-links/{id}/stats — 404 when the link is not yours */
export async function fetchShareLinkStats(
  id: number | string,
): Promise<ShareLinkStats> {
  const response = await ApiService.get<Envelope<unknown>>(
    shareLinkEndpoints.stats(id),
  );
  const d = asRecord(response?.data) ?? {};
  const link = normalizeShareLink(d.link);
  if (!link) {
    throw new Error(
      toText(asRecord(response)?.message) ?? i18n.t("shlStatsLoadFailed"),
    );
  }
  const stats = asRecord(d.stats) ?? {};
  const clicks = Array.isArray(stats.recent_clicks) ? stats.recent_clicks : [];
  return {
    link,
    clicks: toNum(stats.clicks, link.clicks_count),
    conversions: toNum(stats.conversions, link.conversions_count),
    conversion_rate: toNumOrNull(stats.conversion_rate),
    recent_clicks: clicks
      .map(normalizeClick)
      .filter((c): c is ShareLinkClick => c != null),
  };
}
