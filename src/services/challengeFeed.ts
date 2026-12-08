import dayjs from "dayjs";
import Logger from "@/src/services/logger";
import { getPublicReel } from "@/src/services/reelsService";
import {
  fetchCategoryEntries,
  fetchChallengeWinners,
  fetchCurrentChallenge,
  fetchSpotlight,
} from "@/src/services/challengeService";
import type {
  Challenge,
  ChallengeCategory,
  ChallengeEntry,
} from "@/src/types/challenge";
import type { FeedReel } from "@/src/types/reels";

/**
 * Customer Challenges tab in the reel feed (client Phase 2C pp 24–28):
 * competing reels of every open category mixed in one swipe list, or the
 * category winners during the spotlight. Built on the current challenge
 * APIs: entries are loaded per category, then each reel by id for the full
 * feed data (likes, follow, product...). A single feed endpoint from the
 * backend will replace this.
 */

export type ChallengeFeedEntry = {
  entryId: number;
  challengeCategoryId: number;
  categoryName: string;
  /** Final verified votes; only shown on winners */
  votesCount: number;
};

export type ChallengeFeedPhase = "vote" | "winners" | "empty";

/** An entry whose reel is not loaded yet (loaded as the member swipes). */
export type ChallengeFeedItem = {
  entry: ChallengeEntry;
  challengeCategoryId: number;
  categoryName: string;
};

export type ChallengeFeed = {
  phase: ChallengeFeedPhase;
  challenge: Challenge | null;
  reels: FeedReel[];
  /** reel id → its challenge entry */
  entries: Record<number, ChallengeFeedEntry>;
  /** challenge category id (string) → entry id the member voted for */
  myVotes: Record<string, number>;
  votingOpen: boolean;
  /** Entries still to load, in swipe order (loadMoreChallengeReels) */
  pending: ChallengeFeedItem[];
};

const EMPTY_FEED: ChallengeFeed = {
  phase: "empty",
  challenge: null,
  reels: [],
  entries: {},
  myVotes: {},
  votingOpen: false,
  pending: [],
};

/** Doc p25: a category opens with at least 3 distinct professionals. */
const DEFAULT_MIN_ENTRIES = 3;
const ENTRIES_PER_PAGE = 50;
const MAX_ENTRY_PAGES = 4;
const HYDRATE_CONCURRENCY = 6;
/** Reels loaded per step: the first screenful, then more near the end */
const HYDRATE_BATCH = 12;

type Coords = { latitude?: number; longitude?: number } | undefined;

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return out;
}

function isCategoryOpen(c: ChallengeCategory): boolean {
  if (c.is_cancelled) return false;
  const min = c.minimum_entries > 0 ? c.minimum_entries : DEFAULT_MIN_ENTRIES;
  return c.entries_count >= min;
}

async function loadCategoryEntries(
  category: ChallengeCategory,
): Promise<{ entries: ChallengeEntry[]; myVote: number | null }> {
  const entries: ChallengeEntry[] = [];
  let myVote: number | null = null;
  for (let page = 1; page <= MAX_ENTRY_PAGES; page += 1) {
    const res = await fetchCategoryEntries(category.id, page, ENTRIES_PER_PAGE);
    entries.push(...res.entries);
    if (res.my_voted_entry_id != null) myVote = res.my_voted_entry_id;
    if (res.pagination.current_page >= res.pagination.last_page) break;
  }
  if (entries.length >= MAX_ENTRY_PAGES * ENTRIES_PER_PAGE) {
    Logger.warn(
      `Challenge category ${category.id}: only the first ${entries.length} entries are shown`,
    );
  }
  // Server order is most votes first; that would leak a ranking while the
  // vote is live, so the feed goes by entry time instead
  entries.sort((a, b) =>
    String(a.submitted_at ?? "").localeCompare(String(b.submitted_at ?? "")),
  );
  return { entries, myVote };
}

/** Round robin so every category shows up early in the swipe. */
function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i += 1) {
    lists.forEach((l) => {
      if (i < l.length) out.push(l[i]);
    });
  }
  return out;
}

async function hydrate(
  items: ChallengeFeedItem[],
  coords: Coords,
): Promise<Pick<ChallengeFeed, "reels" | "entries">> {
  const loaded = await mapLimit(items, HYDRATE_CONCURRENCY, async (item) => {
    const reelId = item.entry.reel?.id;
    if (!reelId) return null;
    try {
      return { item, reel: await getPublicReel(reelId, coords) };
    } catch (error) {
      // Removed / hidden reel: leave it out of the swipe
      Logger.error(`Challenge reel ${reelId} could not be loaded:`, error);
      return null;
    }
  });
  const reels: FeedReel[] = [];
  const entries: Record<number, ChallengeFeedEntry> = {};
  loaded.forEach((row) => {
    if (!row || entries[row.reel.id]) return;
    reels.push(row.reel);
    entries[row.reel.id] = {
      entryId: row.item.entry.id,
      challengeCategoryId: row.item.challengeCategoryId,
      categoryName: row.item.categoryName,
      votesCount: row.item.entry.votes_count,
    };
  });
  return { reels, entries };
}

export type ChallengeFeedPage = Pick<
  ChallengeFeed,
  "reels" | "entries" | "pending"
>;

/**
 * Loads the next HYDRATE_BATCH reels of `pending` (one GET per reel).
 * A batch where every reel failed (removed / hidden) moves on to the next,
 * so the swipe never stops early.
 */
export async function loadMoreChallengeReels(
  pending: ChallengeFeedItem[],
  coords: Coords,
): Promise<ChallengeFeedPage> {
  let rest = pending;
  while (rest.length > 0) {
    const batch = rest.slice(0, HYDRATE_BATCH);
    rest = rest.slice(HYDRATE_BATCH);
    const page = await hydrate(batch, coords);
    if (page.reels.length > 0) return { ...page, pending: rest };
  }
  return { reels: [], entries: {}, pending: [] };
}

function inSpotlight(challenge: Challenge): boolean {
  if (challenge.status !== "completed") return false;
  const now = dayjs();
  if (challenge.winners_announce_at && now.isBefore(challenge.winners_announce_at)) {
    return false;
  }
  return !challenge.spotlight_ends_at || now.isBefore(challenge.spotlight_ends_at);
}

async function loadWinners(
  challenge: Challenge | null,
  categories: ChallengeCategory[],
): Promise<ChallengeEntry[]> {
  try {
    const spotlight = await fetchSpotlight();
    if (spotlight.length > 0) return spotlight;
  } catch (error) {
    Logger.error("Challenge spotlight could not be loaded:", error);
  }
  if (!challenge || !inSpotlight(challenge)) return [];
  const fromCategories = categories
    .map((c): ChallengeEntry | null =>
      c.winner
        ? {
            ...c.winner,
            challenge_category_id: c.winner.challenge_category_id ?? c.id,
            category: c.winner.category ?? c.category,
          }
        : null,
    )
    .filter((e): e is ChallengeEntry => e != null);
  if (fromCategories.length > 0) return fromCategories;
  try {
    return (await fetchChallengeWinners(challenge.id)).winners;
  } catch (error) {
    Logger.error("Challenge winners could not be loaded:", error);
    return [];
  }
}

export async function loadChallengeFeed(coords: Coords): Promise<ChallengeFeed> {
  const overview = await fetchCurrentChallenge();
  const { challenge, categories } = overview;

  const winners = await loadWinners(challenge, categories);
  if (winners.length > 0) {
    const names = new Map(categories.map((c) => [c.id, c.category.name]));
    const { reels, entries, pending } = await loadMoreChallengeReels(
      winners.map((entry) => {
        const catId = entry.challenge_category_id ?? 0;
        return {
          entry,
          challengeCategoryId: catId,
          categoryName: entry.category?.name ?? names.get(catId) ?? "",
        };
      }),
      coords,
    );
    if (reels.length > 0) {
      return {
        phase: "winners",
        challenge,
        reels,
        entries,
        myVotes: overview.my_votes,
        votingOpen: false,
        pending,
      };
    }
  }

  if (!challenge || challenge.status === "completed") return EMPTY_FEED;

  const open = categories.filter(isCategoryOpen);
  if (open.length === 0) return { ...EMPTY_FEED, challenge };

  const perCategory = await Promise.all(
    open.map(async (category) => {
      try {
        return { category, ...(await loadCategoryEntries(category)) };
      } catch (error) {
        Logger.error(`Challenge entries for ${category.id} failed:`, error);
        return { category, entries: [] as ChallengeEntry[], myVote: null };
      }
    }),
  );

  const myVotes = { ...overview.my_votes };
  perCategory.forEach(({ category, myVote }) => {
    if (myVote != null) myVotes[String(category.id)] = myVote;
  });

  const { reels, entries, pending } = await loadMoreChallengeReels(
    interleave(
      perCategory.map(({ category, entries: list }) =>
        list.map((entry) => ({
          entry,
          challengeCategoryId: category.id,
          categoryName: category.category.name,
        })),
      ),
    ),
    coords,
  );

  if (reels.length === 0) return { ...EMPTY_FEED, challenge };
  return {
    phase: "vote",
    challenge,
    reels,
    entries,
    myVotes,
    votingOpen: challenge.accepts_votes,
    pending,
  };
}

/** "Voting opens Saturday" day name in the app language, or "" if unknown. */
export function votingOpensDay(challenge: Challenge | null): string {
  const at = challenge?.voting_opens_at;
  if (!at) return "";
  const d = dayjs(at);
  return d.isValid() ? d.format("dddd") : "";
}
