/**
 * Weekly Challenge (backend Phase 6).
 * Every time is ISO 8601 (UTC) from the server; show it in the phone's local
 * time. The schedule, points and limits are never hard-coded in the app.
 */

/** Known statuses; an unknown string from the server is kept as-is. */
export type ChallengeStatus =
  | "open"
  | "entries_closed"
  | "voting"
  | "completed"
  | (string & {});

export type Challenge = {
  id: number;
  title: string;
  week_number: number | null;
  /** Date only, e.g. "2026-12-06" */
  week_start_date: string | null;
  status: ChallengeStatus;
  status_label: string;
  accepts_entries: boolean;
  accepts_votes: boolean;
  entries_close_at: string | null;
  voting_opens_at: string | null;
  voting_closes_at: string | null;
  winners_announce_at: string | null;
  spotlight_starts_at: string | null;
  spotlight_ends_at: string | null;
  entries_count: number;
  votes_count: number;
  /** Invitation reward line set by admins, e.g. "Win a featured spot..." */
  reward_text: string | null;
};

/** The service category (Barber, Nails, ...) a challenge category runs for. */
export type ChallengeServiceCategory = {
  id: number;
  name: string;
  image_url: string | null;
};

export type ChallengeEntryBusiness = {
  id: number;
  title: string;
  image_url: string | null;
};

export type ChallengeEntryVideo = {
  playback_url: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
};

export type ChallengeEntryReel = {
  id: number;
  caption: string | null;
  share_url: string | null;
  video: ChallengeEntryVideo;
};

export type ChallengeEntry = {
  id: number;
  challenge_cycle_id: number | null;
  /** Challenge category id (the id `my_votes` is keyed by) */
  challenge_category_id: number | null;
  /** Only sent on winners, spotlight, my_entry and a new entry */
  category: ChallengeServiceCategory | null;
  votes_count: number;
  /** pending | submitted | eligible | closed | won | not_won (my_entry, new entry) */
  status: string | null;
  submitted_at: string | null;
  business: ChallengeEntryBusiness | null;
  reel: ChallengeEntryReel | null;
};

export type ChallengeCategory = {
  /** Challenge category id (send as challenge_category_id) */
  id: number;
  category: ChallengeServiceCategory;
  minimum_entries: number;
  entries_count: number;
  votes_count: number;
  is_cancelled: boolean;
  cancellation_reason: string | null;
  winner: ChallengeEntry | null;
};

export type ChallengeOverview = {
  /** null before the first challenge ever runs */
  challenge: Challenge | null;
  categories: ChallengeCategory[];
  /** challenge category id (as string key) → entry id the member voted for */
  my_votes: Record<string, number>;
};

export type ChallengePagination = {
  current_page: number;
  last_page: number;
  total: number;
};

export type ChallengeEntriesPage = {
  entries: ChallengeEntry[];
  my_voted_entry_id: number | null;
  pagination: ChallengePagination;
};

export type ChallengeVoteResult = {
  challenge_entry_id: number;
  votes_count: number;
  /** Server message, e.g. "Vote recorded." */
  message: string | null;
};

export type ChallengeWinners = {
  challenge: Challenge | null;
  winners: ChallengeEntry[];
};

export type PastChallengesPage = {
  challenges: Challenge[];
  pagination: ChallengePagination;
};

export type ChallengeProStatus = {
  eligible: boolean;
  challenge: Challenge | null;
  categories: ChallengeCategory[];
  /** This week's entry (with category) or null */
  my_entry: ChallengeEntry | null;
  /** null = not eligible this week; undefined = older server without it */
  invitation?: ChallengeInvitation | null;
  /** Badge count from the server (null on an older server) */
  pending_invitations_count: number | null;
};

export type ChallengeInvitation = {
  id: number;
  status: "pending" | "submitted" | "expired" | (string & {});
  title: string | null;
  expires_at: string | null;
  sent_at: string | null;
};

export type SubmitChallengeEntryBody = {
  /** Optional now: the server takes the category from the reel */
  challenge_category_id?: number;
  reel_id: number;
};
