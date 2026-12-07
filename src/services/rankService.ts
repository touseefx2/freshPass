import { ApiService } from "@/src/services/api";
import { rankEndpoints } from "@/src/services/endpoints";
import type {
  ApplyRank,
  PageMetaLite,
  PointsEntry,
  PointsEntryStatus,
  PointsPerActivity,
  RankApplication,
  RankApplicationStatus,
  RankData,
  RankInvitation,
  RankLearn,
  RankProfile,
  RankValue,
} from "@/src/types/rank";

/**
 * Ambassador & Affiliate ranks (backend Phase 3).
 * Every number (points, thresholds) and lock comes from the server.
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

const RANKS: RankValue[] = ["member", "ambassador", "affiliate"];
const toRank = (v: unknown): RankValue =>
  RANKS.includes(v as RankValue) ? (v as RankValue) : "member";
const toApplyRank = (v: unknown): ApplyRank =>
  v === "affiliate" ? "affiliate" : "ambassador";

function normalizeProfile(raw: unknown): RankProfile {
  const p = asRecord(raw) ?? {};
  const current = toRank(p.current_rank);
  return {
    current_rank: current,
    current_rank_label: toText(p.current_rank_label) ?? current,
    confirmed_points: toNum(p.confirmed_points),
    lifetime_confirmed_points: toNum(p.lifetime_confirmed_points),
    post_ambassador_points: toNum(p.post_ambassador_points),
    is_suspended: toBool(p.is_suspended),
    suspension_reason: toText(p.suspension_reason),
    suspension_expires_at: toText(p.suspension_expires_at),
    can_publish_reels: toBool(p.can_publish_reels),
    can_promote_products: toBool(p.can_promote_products),
    is_stripe_connected: toBool(p.is_stripe_connected),
    demoted_at: toText(p.demoted_at),
    demotion_reason: toText(p.demotion_reason),
    pending_points: toNumOrNull(p.pending_points),
  };
}

export function normalizeRankInvitation(raw: unknown): RankInvitation | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    rank: toApplyRank(r.rank),
    rank_label: toText(r.rank_label) ?? String(r.rank ?? ""),
    shown_at: toText(r.shown_at),
  };
}

function normalizeActivity(raw: unknown): PointsPerActivity | null {
  const r = asRecord(raw);
  if (!r) return null;
  const label = toText(r.label) ?? toText(r.activity);
  if (!label) return null;
  return {
    activity: toText(r.activity) ?? label,
    label,
    points: toNum(r.points),
    note: toText(r.note),
    monthly_limit: toNumOrNull(r.monthly_limit),
    used_this_month: toNumOrNull(r.used_this_month),
    limit_unit:
      r.limit_unit === "points" || r.limit_unit === "times"
        ? r.limit_unit
        : null,
  };
}

function normalizeLearn(raw: unknown): RankLearn | null {
  const r = asRecord(raw);
  if (!r || !Array.isArray(r.sections)) return null;
  const sections = r.sections
    .map((item) => {
      const sec = asRecord(item);
      const title = toText(sec?.title);
      const body = toText(sec?.body);
      return title || body ? { title: title ?? "", body: body ?? "" } : null;
    })
    .filter((sec): sec is { title: string; body: string } => sec != null);
  if (sections.length === 0) return null;
  return { title: toText(r.title), sections };
}

function normalizeRankData(raw: unknown): RankData {
  const d = asRecord(raw) ?? {};
  const thresholds = asRecord(d.thresholds) ?? {};
  const invitations = Array.isArray(d.pending_invitations)
    ? d.pending_invitations
    : [];
  const activities = Array.isArray(d.points_per_activity)
    ? d.points_per_activity
    : [];
  const profile = normalizeProfile(d.profile);
  // pending_points may come next to `profile` instead of inside it
  if (profile.pending_points == null) {
    profile.pending_points = toNumOrNull(d.pending_points);
  }
  return {
    profile,
    thresholds: {
      ambassador: toNum(thresholds.ambassador),
      affiliate: toNum(thresholds.affiliate),
    },
    can_apply_ambassador: toBool(d.can_apply_ambassador),
    can_apply_affiliate: toBool(d.can_apply_affiliate),
    pending_invitations: invitations
      .map(normalizeRankInvitation)
      .filter((i): i is RankInvitation => i != null),
    points_per_activity: activities
      .map(normalizeActivity)
      // Turned off in admin (0 points) → no hint
      .filter((a): a is PointsPerActivity => a != null && a.points > 0),
    terms_url: toText(d.terms_url),
    learn: normalizeLearn(d.learn),
    // Live affiliate commerce (QA Fix 07): off until the server says true
    affiliate_commerce_enabled: toBool(d.affiliate_commerce_enabled),
  };
}

function normalizeApplication(raw: unknown): RankApplication | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const status = (["applied", "approved", "declined"] as const).includes(
    r.status as RankApplicationStatus,
  )
    ? (r.status as RankApplicationStatus)
    : "applied";
  return {
    id: toNum(r.id),
    rank: toApplyRank(r.rank),
    rank_label: toText(r.rank_label) ?? String(r.rank ?? ""),
    status,
    reason: toText(r.reason) ?? "",
    promotion_plan: toText(r.promotion_plan),
    channels: Array.isArray(r.channels)
      ? r.channels.filter((c): c is string => typeof c === "string")
      : null,
    terms_accepted_at: toText(r.terms_accepted_at),
    reviewed_at: toText(r.reviewed_at),
    review_reason: toText(r.review_reason),
    declined_cooldown_until: toText(r.declined_cooldown_until),
    seen_at: toText(r.seen_at),
    created_at: toText(r.created_at),
  };
}

function normalizePointsEntry(raw: unknown): PointsEntry | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const status = (["pending", "confirmed", "reversed"] as const).includes(
    r.status as PointsEntryStatus,
  )
    ? (r.status as PointsEntryStatus)
    : "confirmed";
  return {
    id: toNum(r.id),
    activity_type: toText(r.activity_type) ?? "",
    activity_label:
      toText(r.activity_label) ?? toText(r.activity_type) ?? "",
    points: toNum(r.points),
    status,
    confirmed_at: toText(r.confirmed_at),
    reversed_at: toText(r.reversed_at),
    created_at: toText(r.created_at),
  };
}

// Last rank answer, so the Profile and My Rank screens show it at once
// while a fresh one loads. Plain functions (not read inside a hook body).
let cachedRank: RankData | null = null;
export function getCachedRank(): RankData | null {
  return cachedRank;
}
export function clearRankCache(): void {
  cachedRank = null;
}

/** GET /api/rank */
export async function fetchRank(): Promise<RankData> {
  const response = await ApiService.get<Envelope<unknown>>(rankEndpoints.profile);
  const data = normalizeRankData(response?.data);
  cachedRank = data;
  return data;
}

/** GET /api/rank/invitations — not dismissed yet */
export async function fetchRankInvitations(): Promise<RankInvitation[]> {
  const response = await ApiService.get<Envelope<unknown>>(
    rankEndpoints.invitations,
  );
  const list = asRecord(response?.data)?.invitations;
  return Array.isArray(list)
    ? list
        .map(normalizeRankInvitation)
        .filter((i): i is RankInvitation => i != null)
    : [];
}

/** POST /api/rank/invitations/{id}/shown */
export async function markRankInvitationShown(id: number): Promise<void> {
  await ApiService.post(rankEndpoints.invitationShown(id));
}

/** POST /api/rank/invitations/{id}/dismiss */
export async function dismissRankInvitation(id: number): Promise<void> {
  await ApiService.post(rankEndpoints.invitationDismiss(id));
}

export type RankApplyInput = {
  rank: ApplyRank;
  /** Required for Ambassador; optional for Affiliate (not sent when empty) */
  reason: string;
  promotion_plan?: string;
  channels?: string[];
};

/** POST /api/rank/apply (201) */
export async function applyForRank(
  input: RankApplyInput,
): Promise<RankApplication | null> {
  const reason = input.reason.trim();
  const body: AnyRecord = { rank: input.rank, terms_accepted: true };
  // Affiliate: reason is optional now (the p23 form has no reason box)
  if (input.rank !== "affiliate" || reason) body.reason = reason;
  if (input.rank === "affiliate") {
    body.promotion_plan = (input.promotion_plan ?? "").trim();
    body.channels = input.channels ?? [];
  }
  const response = await ApiService.post<Envelope<unknown>>(
    rankEndpoints.apply,
    body,
  );
  if (response && response.success === false) {
    throw new Error(response.message || "");
  }
  return normalizeApplication(asRecord(response?.data)?.application);
}

/** GET /api/rank/applications — newest first */
export async function fetchRankApplications(): Promise<RankApplication[]> {
  const response = await ApiService.get<Envelope<unknown>>(
    rankEndpoints.applications,
  );
  const list = asRecord(response?.data)?.applications;
  return Array.isArray(list)
    ? list
        .map(normalizeApplication)
        .filter((a): a is RankApplication => a != null)
    : [];
}

/** GET /api/rank/points — paginated ledger */
export async function fetchPointsHistory(
  page = 1,
  perPage = 20,
): Promise<{ entries: PointsEntry[]; meta: PageMetaLite }> {
  const response = await ApiService.get<Envelope<unknown>>(
    rankEndpoints.points(page, perPage),
  );
  const d = asRecord(response?.data) ?? {};
  const meta = asRecord(d.meta) ?? {};
  const entries = Array.isArray(d.entries)
    ? d.entries
        .map(normalizePointsEntry)
        .filter((e): e is PointsEntry => e != null)
    : [];
  return {
    entries,
    meta: {
      current_page: toNum(meta.current_page, page),
      per_page: toNum(meta.per_page, perPage),
      total: toNum(meta.total, entries.length),
      last_page: Math.max(1, toNum(meta.last_page, page)),
    },
  };
}

/** Progress toward the next rank, from the server's own numbers. */
export function getRankProgress(data: RankData): {
  next: "ambassador" | "affiliate" | null;
  current: number;
  target: number;
  ratio: number;
} {
  const { profile, thresholds } = data;
  if (profile.current_rank === "member") {
    const target = thresholds.ambassador;
    const current = profile.confirmed_points;
    return {
      next: "ambassador",
      current,
      target,
      ratio: target > 0 ? Math.min(1, current / target) : 0,
    };
  }
  if (profile.current_rank === "ambassador") {
    const target = thresholds.affiliate;
    const current = profile.post_ambassador_points;
    return {
      next: "affiliate",
      current,
      target,
      ratio: target > 0 ? Math.min(1, current / target) : 0,
    };
  }
  return { next: null, current: 0, target: 0, ratio: 1 };
}

/** Points for one activity once the backend sends the list; null otherwise. */
export function getActivityPoints(
  data: RankData | null,
  activity: string,
): number | null {
  const found = data?.points_per_activity.find((a) => a.activity === activity);
  return found && found.points > 0 ? found.points : null;
}

// ── Small signals between screens ──
// My Rank asks the celebration handler to look for invitations (the guide:
// "poll on app launch or when navigating to the rank screen"), and the apply
// form tells My Rank to reload after a submit.
type Signal = "checkInvitations" | "rankChanged";
const signalListeners = new Set<(signal: Signal) => void>();

export function subscribeToRankSignals(
  listener: (signal: Signal) => void,
): () => void {
  signalListeners.add(listener);
  return () => {
    signalListeners.delete(listener);
  };
}

export function emitRankSignal(signal: Signal): void {
  signalListeners.forEach((listener) => {
    try {
      listener(signal);
    } catch {
      // a broken listener must never break the caller
    }
  });
}

// ── "You're now an Ambassador" shown once per approved application ──
// The server keeps it (`seen_at` + POST /api/rank/applications/{id}/seen).
// Ids marked during this session are also kept in memory, so a list fetched
// before the POST never brings the same popup back.

const APPROVAL_FRESH_DAYS = 30;
const seenThisSession = new Set<string>();
const sessionKey = (userId: number | string, id: number) => `${userId}:${id}`;

/**
 * Newest approval from the last 30 days, if not shown yet (server `seen_at`).
 * An older one is never shown once a newer one was (it is out of date).
 */
export async function findUnseenApproval(
  apps: RankApplication[],
  userId: number | string | null | undefined,
): Promise<RankApplication | null> {
  if (userId == null) return null;
  const cutoff = Date.now() - APPROVAL_FRESH_DAYS * 24 * 60 * 60 * 1000;
  const fresh = apps
    .filter((a) => a.status === "approved")
    .filter((a) => {
      const at = Date.parse(a.reviewed_at ?? a.created_at ?? "");
      return Number.isFinite(at) && at >= cutoff;
    })
    .sort(
      (a, b) =>
        Date.parse(b.reviewed_at ?? b.created_at ?? "") -
        Date.parse(a.reviewed_at ?? a.created_at ?? ""),
    );
  if (fresh.length === 0) return null;
  const newest = fresh[0];
  if (newest.seen_at != null) return null;
  return seenThisSession.has(sessionKey(userId, newest.id)) ? null : newest;
}

/** POST …/seen for each id (the server keeps the first date) */
export async function markApprovalsSeen(
  userId: number | string | null | undefined,
  ids: number[],
): Promise<void> {
  if (userId == null || ids.length === 0) return;
  const fresh = Array.from(new Set(ids)).filter(
    (id) => !seenThisSession.has(sessionKey(userId, id)),
  );
  fresh.forEach((id) => seenThisSession.add(sessionKey(userId, id)));
  await Promise.all(
    fresh.map((id) =>
      ApiService.post(rankEndpoints.applicationSeen(id)).catch(() => undefined),
    ),
  );
}
