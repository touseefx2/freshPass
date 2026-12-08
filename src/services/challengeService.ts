import i18n from "i18next";
import { ApiService } from "@/src/services/api";
import { challengeEndpoints } from "@/src/services/endpoints";
import type { OwnerReel } from "@/src/types/reels";
import type {
  Challenge,
  ChallengeCategory,
  ChallengeEntriesPage,
  ChallengeEntry,
  ChallengeInvitation,
  ChallengeOverview,
  ChallengePagination,
  ChallengeProStatus,
  ChallengeServiceCategory,
  ChallengeVoteResult,
  ChallengeWinners,
  PastChallengesPage,
  SubmitChallengeEntryBody,
} from "@/src/types/challenge";

/**
 * Weekly Challenge (backend Phase 6).
 * The weekly schedule, points per vote and monthly cap all come from the
 * server; 422 messages are passed on as sent (ApiService keeps `.status`
 * and `.data` on the thrown Error, so callers can check for 404 / 403).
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
  // Only unwrap when the outer level is just a wrapper
  return inner && Object.keys(d).length === 1 ? inner : d;
}

function readMessage(response: unknown): string | null {
  return toText(asRecord(response)?.message);
}

function readPagination(
  raw: unknown,
  page: number,
  count: number,
): ChallengePagination {
  const meta = asRecord(raw);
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

// ── Normalisers ──

export function normalizeChallenge(raw: unknown): Challenge | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const status = toText(r.status) ?? "";
  return {
    id: toNum(r.id),
    title: toText(r.title) ?? "",
    week_number: toNumOrNull(r.week_number),
    week_start_date: toText(r.week_start_date),
    status,
    status_label: toText(r.status_label) ?? "",
    // Missing flag: fall back on the status the server sent
    accepts_entries:
      r.accepts_entries == null
        ? status === "open"
        : toBool(r.accepts_entries),
    accepts_votes:
      r.accepts_votes == null ? status === "voting" : toBool(r.accepts_votes),
    entries_close_at: toText(r.entries_close_at),
    voting_opens_at: toText(r.voting_opens_at),
    voting_closes_at: toText(r.voting_closes_at),
    winners_announce_at: toText(r.winners_announce_at),
    spotlight_starts_at: toText(r.spotlight_starts_at),
    spotlight_ends_at: toText(r.spotlight_ends_at),
    entries_count: toNum(r.entries_count),
    votes_count: toNum(r.votes_count),
    reward_text: toText(r.reward_text),
  };
}

function normalizeServiceCategory(
  raw: unknown,
): ChallengeServiceCategory | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    name: toText(r.name) ?? toText(r.title) ?? "",
    image_url: toText(r.image_url) ?? toText(r.image),
  };
}

export function normalizeChallengeEntry(raw: unknown): ChallengeEntry | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const business = asRecord(r.business);
  const reel = asRecord(r.reel);
  const video = asRecord(reel?.video) ?? {};
  return {
    id: toNum(r.id),
    challenge_cycle_id: toNumOrNull(r.challenge_cycle_id),
    challenge_category_id: toNumOrNull(r.challenge_category_id),
    category: normalizeServiceCategory(r.category),
    votes_count: toNum(r.votes_count),
    status: toText(r.status),
    submitted_at: toText(r.submitted_at) ?? toText(r.created_at),
    business:
      business && business.id != null
        ? {
            id: toNum(business.id),
            title: toText(business.title) ?? toText(business.name) ?? "",
            image_url: toText(business.image_url),
          }
        : null,
    reel:
      reel && reel.id != null
        ? {
            id: toNum(reel.id),
            caption: toText(reel.caption),
            share_url: toText(reel.share_url),
            video: {
              playback_url: toText(video.playback_url) ?? toText(video.url),
              thumbnail_url: toText(video.thumbnail_url),
              duration_seconds: toNumOrNull(video.duration_seconds),
            },
          }
        : null,
  };
}

export function normalizeChallengeCategory(
  raw: unknown,
): ChallengeCategory | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  const category = normalizeServiceCategory(r.category) ?? {
    id: 0,
    name: toText(r.name) ?? "",
    image_url: null,
  };
  return {
    id: toNum(r.id),
    category,
    minimum_entries: toNum(r.minimum_entries),
    entries_count: toNum(r.entries_count),
    votes_count: toNum(r.votes_count),
    is_cancelled: toBool(r.is_cancelled),
    cancellation_reason: toText(r.cancellation_reason),
    winner: normalizeChallengeEntry(r.winner),
  };
}

const entryList = (list: unknown[]): ChallengeEntry[] =>
  list
    .map(normalizeChallengeEntry)
    .filter((e): e is ChallengeEntry => e != null);

const categoryList = (list: unknown[]): ChallengeCategory[] =>
  list
    .map(normalizeChallengeCategory)
    .filter((c): c is ChallengeCategory => c != null);

/**
 * `my_votes` is `{ "88": 501 }`. PHP sends `[]` when empty; a list of
 * `{ challenge_category_id, challenge_entry_id }` is tolerated too.
 */
function normalizeMyVotes(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (Array.isArray(raw)) {
    raw.forEach((item) => {
      const r = asRecord(item);
      if (!r) return;
      const cat = toNumOrNull(r.challenge_category_id ?? r.category_id);
      const entry = toNumOrNull(r.challenge_entry_id ?? r.entry_id);
      if (cat != null && entry != null) out[String(cat)] = entry;
    });
    return out;
  }
  const r = asRecord(raw);
  if (!r) return out;
  Object.keys(r).forEach((key) => {
    const entry = toNumOrNull(r[key]);
    if (entry != null) out[key] = entry;
  });
  return out;
}

function readOverview(response: unknown): ChallengeOverview {
  const d = readData(response);
  return {
    challenge: normalizeChallenge(d.challenge),
    categories: categoryList(toList(d.categories)),
    my_votes: normalizeMyVotes(d.my_votes),
  };
}

// ── Member side ──

/** GET /api/challenges/current — challenge is null before the first one. */
export async function fetchCurrentChallenge(): Promise<ChallengeOverview> {
  const response = await ApiService.get<Envelope<unknown>>(
    challengeEndpoints.current,
  );
  return readOverview(response);
}

/** GET /api/challenges/{id} — throws with `.status === 404` if missing. */
export async function fetchChallenge(
  id: number | string,
): Promise<ChallengeOverview> {
  const response = await ApiService.get<Envelope<unknown>>(
    challengeEndpoints.byId(id),
  );
  return readOverview(response);
}

/** GET /api/challenges/categories/{id}/entries — most votes first. */
export async function fetchCategoryEntries(
  categoryId: number | string,
  page = 1,
  perPage = 20,
): Promise<ChallengeEntriesPage> {
  const response = await ApiService.get<Envelope<unknown>>(
    challengeEndpoints.entries(categoryId, page, perPage),
  );
  const d = readData(response);
  const entries = entryList(toList(d.entries, d.data));
  return {
    entries,
    my_voted_entry_id: toNumOrNull(d.my_voted_entry_id),
    pagination: readPagination(d.pagination ?? d.meta, page, entries.length),
  };
}

/**
 * POST /api/challenges/entries/{id}/vote. 422 messages (voting closed, own
 * entry, already voted) reach the caller as the Error message.
 * Emits the "voted" signal on success.
 */
export async function voteForEntry(
  entryId: number,
): Promise<ChallengeVoteResult> {
  const response = await ApiService.post<Envelope<unknown>>(
    challengeEndpoints.vote(entryId),
  );
  if (response && response.success === false) {
    throw new Error(readMessage(response) ?? i18n.t("somethingWentWrong"));
  }
  const d = readData(response);
  const result: ChallengeVoteResult = {
    challenge_entry_id: toNum(d.challenge_entry_id, entryId),
    votes_count: toNum(d.votes_count),
    message: readMessage(response),
  };
  emitChallengeSignal("voted", {
    entryId: result.challenge_entry_id,
    votesCount: result.votes_count,
  });
  return result;
}

/** GET /api/challenges/{id}/winners — 404 before winners are announced. */
export async function fetchChallengeWinners(
  id: number | string,
): Promise<ChallengeWinners> {
  const response = await ApiService.get<Envelope<unknown>>(
    challengeEndpoints.winners(id),
  );
  const d = readData(response);
  return {
    challenge: normalizeChallenge(d.challenge),
    winners: entryList(toList(d.winners, d.entries)),
  };
}

/** GET /api/challenges/spotlight — empty outside the spotlight day. */
export async function fetchSpotlight(): Promise<ChallengeEntry[]> {
  const response = await ApiService.get<Envelope<unknown>>(
    challengeEndpoints.spotlight,
  );
  const outer = asRecord(response)?.data;
  if (Array.isArray(outer)) return entryList(outer);
  const d = readData(response);
  return entryList(toList(d.winners, d.entries, d.data));
}

/** GET /api/challenges/past — completed challenges, newest first. */
export async function fetchPastChallenges(
  page = 1,
  perPage = 10,
): Promise<PastChallengesPage> {
  const response = await ApiService.get<Envelope<unknown>>(
    challengeEndpoints.past(page, perPage),
  );
  const d = readData(response);
  const challenges = toList(d.challenges, d.data)
    .map(normalizeChallenge)
    .filter((c): c is Challenge => c != null);
  return {
    challenges,
    pagination: readPagination(
      d.pagination ?? d.meta,
      page,
      challenges.length,
    ),
  };
}

// ── Pro side (business owners only) ──

/** GET /api/challenges/pro — throws with `.status === 403` without a business. */
export async function fetchProChallenge(): Promise<ChallengeProStatus> {
  const response = await ApiService.get<Envelope<unknown>>(
    challengeEndpoints.pro,
  );
  const d = readData(response);
  return {
    eligible: toBool(d.eligible),
    challenge: normalizeChallenge(d.challenge),
    categories: categoryList(toList(d.categories)),
    my_entry: normalizeChallengeEntry(d.my_entry),
    invitation: !("invitation" in d)
      ? undefined
      : normalizeInvitation(d.invitation),
    pending_invitations_count: toNumOrNull(d.pending_invitations_count),
  };
}

function normalizeInvitation(raw: unknown): ChallengeInvitation | null {
  const r = asRecord(raw);
  if (!r || r.id == null) return null;
  return {
    id: toNum(r.id),
    status: toText(r.status) ?? "pending",
    title: toText(r.title),
    expires_at: toText(r.expires_at),
    sent_at: toText(r.sent_at),
  };
}

/**
 * POST /api/challenges/{id}/entries. Cannot be changed afterwards.
 * 422 messages reach the caller as the Error message.
 * Emits the "entered" signal on success.
 */
export async function submitChallengeEntry(
  challengeId: number | string,
  body: SubmitChallengeEntryBody,
): Promise<ChallengeEntry> {
  const response = await ApiService.post<Envelope<unknown>>(
    challengeEndpoints.submitEntry(challengeId),
    body.challenge_category_id != null
      ? { challenge_category_id: body.challenge_category_id, reel_id: body.reel_id }
      : { reel_id: body.reel_id },
  );
  if (response && response.success === false) {
    throw new Error(readMessage(response) ?? i18n.t("somethingWentWrong"));
  }
  const d = readData(response);
  const entry = normalizeChallengeEntry(d.entry) ?? normalizeChallengeEntry(d);
  if (!entry) {
    throw new Error(readMessage(response) ?? i18n.t("somethingWentWrong"));
  }
  emitChallengeSignal("entered", {
    entryId: entry.id,
    challengeCategoryId: entry.challenge_category_id ?? undefined,
  });
  return entry;
}

// ── Pro invitation (client Phase 2C pp 21/22/30) ──
// The server has no invitation object yet: this week's invitation is read
// from GET /api/challenges/pro. Open challenge + eligible + no entry =
// pending; an entry = submitted; entries closed = expired.

export type InvitationState =
  | "none"
  | "pending"
  | "submitted"
  | "expired"
  | "not_eligible";

export function getInvitationState(
  status: ChallengeProStatus | null,
): InvitationState {
  const challenge = status?.challenge;
  if (!status || !challenge) return "none";
  if (status.my_entry) return "submitted";
  // Server invitation (2C guide §2); null = not eligible this week
  if (status.invitation !== undefined) {
    const inv = status.invitation;
    if (!inv) return challenge.accepts_entries ? "not_eligible" : "expired";
    if (inv.status === "submitted") return "submitted";
    if (inv.status === "expired") return "expired";
    return challenge.accepts_entries ? "pending" : "expired";
  }
  if (!challenge.accepts_entries) return "expired";
  if (!status.eligible) return "not_eligible";
  return "pending";
}

/** Badge count for the Invitations tab and the Weekly Challenge tile. */
export function pendingInvitationCount(
  status: ChallengeProStatus | null,
): number {
  if (status?.pending_invitations_count != null) {
    return status.pending_invitations_count;
  }
  return getInvitationState(status) === "pending" ? 1 : 0;
}

/**
 * The challenge category a reel enters, decided here so the pro never picks
 * one (p22: "resolve category internally"). A reel posted to a category that
 * runs this week enters it; a reel posted to all categories enters the
 * business's own category, or the only one running. null = can't enter.
 */
export function resolveEntryCategory(
  reelCategoryId: number | null | undefined,
  categories: ChallengeCategory[],
  businessCategoryId: number | null | undefined,
): ChallengeCategory | null {
  const open = categories.filter((c) => !c.is_cancelled);
  if (open.length === 0) return null;
  if (reelCategoryId != null) {
    return open.find((c) => c.category.id === reelCategoryId) ?? null;
  }
  if (businessCategoryId != null) {
    const own = open.find((c) => c.category.id === businessCategoryId);
    if (own) return own;
  }
  return open.length === 1 ? open[0] : null;
}

/**
 * Enter a published reel. The server takes the category from the reel and
 * re-checks deadline / entry / plan; its 422 message reaches the caller.
 * A retry with the same reel returns the saved entry (200).
 */
export async function enterChallengeWithReel(
  challengeId: number,
  reelId: number,
): Promise<ChallengeEntry> {
  return submitChallengeEntry(challengeId, { reel_id: reelId });
}

export type EligibleReelsPage = {
  reels: OwnerReel[];
  acceptsEntries: boolean;
  alreadyEntered: boolean;
  hasMore: boolean;
};

/** GET /api/challenges/pro/eligible-reels: own reels that can enter, newest first. */
export async function fetchEligibleReels(
  page = 1,
  perPage = 20,
): Promise<EligibleReelsPage> {
  const response = await ApiService.get<Envelope<unknown>>(
    challengeEndpoints.eligibleReels(page, perPage),
  );
  const root = asRecord(response) ?? {};
  // Fields may sit at the top level or inside `data`
  const d = Array.isArray(root.data) ? root : readData(response);
  const meta = asRecord(d.meta) ?? asRecord(root.meta);
  const reels = toList(d.data, root.data).filter(
    (r): r is OwnerReel => asRecord(r)?.id != null,
  );
  return {
    reels,
    acceptsEntries: d.accepts_entries == null ? true : toBool(d.accepts_entries),
    alreadyEntered: toBool(d.already_entered),
    hasMore: meta ? toBool(meta.has_more) : false,
  };
}

// "Upload New Reel" (p22): the enter page marks the next Reel Studio publish
// as "Post & Enter Challenge"; the studio's publish step reads it once. An
// object, not a module `let` (React Compiler, see memory note).
const challengeUpload: { challengeId: number | null } = { challengeId: null };

export function startChallengeUpload(challengeId: number): void {
  challengeUpload.challengeId = challengeId;
}

export function getChallengeUpload(): number | null {
  return challengeUpload.challengeId;
}

export function clearChallengeUpload(): void {
  challengeUpload.challengeId = null;
}

// ── Helpers (plain functions) ──

/**
 * Index of the current timeline step from the status:
 * 0 entering, 1 entries closed, 2 voting, 3 winners.
 * An unknown status falls back on the accepts_* flags, then on the times.
 */
export function getChallengeStep(challenge: Challenge | null): number {
  if (!challenge) return 0;
  switch (challenge.status) {
    case "open":
      return 0;
    case "entries_closed":
      return 1;
    case "voting":
      return 2;
    case "completed":
      return 3;
    default:
      break;
  }
  if (challenge.accepts_votes) return 2;
  if (challenge.accepts_entries) return 0;
  const now = Date.now();
  const passed = (iso: string | null) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return Number.isFinite(t) && t <= now;
  };
  if (passed(challenge.winners_announce_at)) return 3;
  if (passed(challenge.voting_opens_at)) return 2;
  if (passed(challenge.entries_close_at)) return 1;
  return 0;
}

/** Cancelled categories are shown greyed and never open for voting. */
export function isCategoryVotable(category: ChallengeCategory): boolean {
  return !category.is_cancelled;
}

/** Entry id the member voted for in this challenge category, or null. */
export function getMyVote(
  myVotes: Record<string, number>,
  challengeCategoryId: number,
): number | null {
  const v = myVotes[String(challengeCategoryId)];
  return typeof v === "number" ? v : null;
}

// ── Small signals between screens ──
// The category screen tells the overview to reload after a vote, and the pro
// form after an entry. voteForEntry / submitChallengeEntry emit these.
export type ChallengeSignal = "voted" | "entered";
export type ChallengeSignalDetail = {
  entryId?: number;
  votesCount?: number;
  challengeCategoryId?: number;
};
type ChallengeListener = (
  signal: ChallengeSignal,
  detail: ChallengeSignalDetail,
) => void;
const challengeListeners = new Set<ChallengeListener>();

export function subscribeToChallengeSignals(
  listener: ChallengeListener,
): () => void {
  challengeListeners.add(listener);
  return () => {
    challengeListeners.delete(listener);
  };
}

export function emitChallengeSignal(
  signal: ChallengeSignal,
  detail: ChallengeSignalDetail = {},
): void {
  challengeListeners.forEach((listener) => {
    try {
      listener(signal, detail);
    } catch {
      // a broken listener must never break the caller
    }
  });
}
