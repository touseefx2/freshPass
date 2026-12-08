import dayjs from "dayjs";
import { ApiService } from "@/src/services/api";
import { challengeEndpoints } from "@/src/services/endpoints";
import { normalizeChallenge } from "@/src/services/challengeService";
import type { Challenge } from "@/src/types/challenge";
import type { FeedReel } from "@/src/types/reels";

/**
 * Customer Challenges tab in the reel feed (client Phase 2C pp 24–28), from
 * GET /api/challenges/feed (2C guide §6): one mixed, paged reel list whose
 * order is fixed per member for the week. Vote button only when the server
 * says `can_vote`.
 */

export type ChallengeFeedEntry = {
  entryId: number;
  challengeCategoryId: number;
  categoryName: string;
  canVote: boolean;
  /** Final votes; null except for winners */
  votesCount: number | null;
};

/** "vote" covers entries_open (no button yet) and voting. */
export type ChallengeFeedPhase = "vote" | "winners" | "empty";

export type ChallengeFeed = {
  phase: ChallengeFeedPhase;
  /** Server phase: entries_open | voting | winners | none */
  serverPhase: string;
  challenge: Challenge | null;
  reels: FeedReel[];
  /** reel id → its challenge entry */
  entries: Record<number, ChallengeFeedEntry>;
  /** challenge category id (string) → entry id the member voted for */
  myVotes: Record<string, number>;
  votingOpen: boolean;
  votingOpensAt: string | null;
  noQualifyingWinners: boolean;
  /** Next page to load, or null at the end */
  nextPage: number | null;
};

export type ChallengeFeedPage = Pick<
  ChallengeFeed,
  "reels" | "entries" | "nextPage"
>;

const PER_PAGE = 10;

type AnyRecord = Record<string, unknown>;
const asRecord = (v: unknown): AnyRecord | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as AnyRecord) : null;
const toNumOrNull = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const toText = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v : null;
const toBool = (v: unknown): boolean =>
  v === true || v === 1 || v === "1" || v === "true";

/** `{ "44": 501 }`; PHP sends `[]` when empty. */
function readMyVotes(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const r = asRecord(raw);
  if (!r) return out;
  Object.keys(r).forEach((key) => {
    const entry = toNumOrNull(r[key]);
    if (entry != null) out[key] = entry;
  });
  return out;
}

type RawFeed = {
  root: AnyRecord;
  page: ChallengeFeedPage;
  /** Votes already cast, from the items' my_vote_state */
  itemVotes: Record<string, number>;
};

async function fetchFeedPage(page: number): Promise<RawFeed> {
  const response = await ApiService.get<unknown>(
    challengeEndpoints.feed(page, PER_PAGE),
  );
  const outer = asRecord(response) ?? {};
  // Top-level fields sit next to `data`, or inside one `data` wrapper
  const inner = asRecord(outer.data);
  const root = inner && Array.isArray(inner.data) ? inner : outer;
  const items = Array.isArray(root.data) ? root.data : [];
  const reels: FeedReel[] = [];
  const entries: Record<number, ChallengeFeedEntry> = {};
  const itemVotes: Record<string, number> = {};
  items.forEach((raw) => {
    const r = asRecord(raw);
    const reelId = toNumOrNull(r?.id);
    const entryId = toNumOrNull(r?.entry_id);
    if (!r || reelId == null || entryId == null || entries[reelId]) return;
    const catId = toNumOrNull(r.challenge_category_id) ?? 0;
    reels.push(r as unknown as FeedReel);
    entries[reelId] = {
      entryId,
      challengeCategoryId: catId,
      categoryName: toText(r.challenge_category_name) ?? "",
      canVote: toBool(r.can_vote),
      votesCount: toNumOrNull(r.votes_count),
    };
    if (r.my_vote_state === "voted_this") itemVotes[String(catId)] = entryId;
  });
  const meta = asRecord(root.pagination) ?? asRecord(root.meta);
  const current = toNumOrNull(meta?.current_page) ?? page;
  const last = toNumOrNull(meta?.last_page);
  const hasMore =
    meta?.has_more != null ? toBool(meta.has_more) : last != null && current < last;
  return {
    root,
    page: { reels, entries, nextPage: hasMore ? current + 1 : null },
    itemVotes,
  };
}

export async function loadChallengeFeed(): Promise<ChallengeFeed> {
  const { root, page, itemVotes } = await fetchFeedPage(1);
  const serverPhase = toText(root.phase) ?? "none";
  const phase: ChallengeFeedPhase =
    page.reels.length === 0 || serverPhase === "none"
      ? "empty"
      : serverPhase === "winners"
        ? "winners"
        : "vote";
  return {
    ...page,
    phase,
    serverPhase,
    challenge: normalizeChallenge(root.challenge),
    myVotes: { ...itemVotes, ...readMyVotes(root.my_votes) },
    votingOpen: serverPhase === "voting" && toBool(root.accepts_votes),
    votingOpensAt: toText(root.voting_opens_at),
    noQualifyingWinners: toBool(root.no_qualifying_winners),
  };
}

export async function loadMoreChallengeReels(
  nextPage: number,
): Promise<ChallengeFeedPage> {
  return (await fetchFeedPage(nextPage)).page;
}

/** "Voting opens Saturday" day name in the app language, or "" if unknown. */
export function votingOpensDay(feed: ChallengeFeed | null): string {
  const at = feed?.votingOpensAt ?? feed?.challenge?.voting_opens_at;
  if (!at) return "";
  const d = dayjs(at);
  return d.isValid() ? d.format("dddd") : "";
}
