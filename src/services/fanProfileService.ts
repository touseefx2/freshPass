import { ApiService } from "@/src/services/api";
import { fanProfileEndpoints, userEndpoints } from "@/src/services/endpoints";
import { prepareImageForUpload } from "@/src/utils/prepareImageForUpload";
import { resolveApiImageUrl } from "@/src/utils/media";
import { LocalStorageService } from "@/src/services/storage";
import type { FeedReel, PageMeta } from "@/src/types/reels";
import type {
  FanProfile,
  FanProfileUpdate,
  FanProfileView,
  FanRank,
} from "@/src/types/fanProfile";
import type { PageMetaLite, RankValue } from "@/src/types/rank";

/**
 * Public fan profiles (backend Phase 4 + Phase 9 §2–3):
 * own profile, public view, follow / block, member reels.
 */

type Envelope<T> = { success: boolean; message?: string; data: T };
type AnyRecord = Record<string, unknown>;

const asRecord = (v: unknown): AnyRecord | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as AnyRecord) : null;
const toNum = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const toText = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v : null;

const RANKS: RankValue[] = ["member", "ambassador", "affiliate"];

function normalizeRank(raw: unknown): FanRank | null {
  const r = asRecord(raw);
  if (!r) return null;
  const value = RANKS.includes(r.value as RankValue)
    ? (r.value as RankValue)
    : "member";
  return {
    value,
    label: toText(r.label) ?? value,
    badge: toText(r.badge),
    badge_label: toText(r.badge_label),
  };
}

export function normalizeFanProfile(raw: unknown): FanProfile | null {
  const p = asRecord(raw);
  if (!p || p.user_id == null) return null;
  return {
    id: toNum(p.id),
    user_id: toNum(p.user_id),
    username: toText(p.username) ?? "",
    display_name: toText(p.display_name),
    bio: toText(p.bio),
    // List rows may leave it out; they only list profiles you can open
    is_public:
      p.is_public == null ? true : p.is_public === true || p.is_public === 1,
    followers_count: toNum(p.followers_count),
    following_count: toNum(p.following_count),
    reels_count: p.reels_count == null ? null : toNum(p.reels_count),
    photo_url: resolveApiImageUrl(toText(p.photo_url)),
    rank: normalizeRank(p.rank),
    created_at: toText(p.created_at),
    privacy_consent_at: toText(p.privacy_consent_at),
  };
}

/** Rows in followers / following / blocked can be the profile itself or wrap it. */
function normalizeListRow(raw: unknown): FanProfile | null {
  const r = asRecord(raw);
  if (!r) return null;
  return normalizeFanProfile(r.profile ?? r.fan_profile ?? r);
}

function profileFrom(response: unknown): FanProfile | null {
  return normalizeFanProfile(asRecord(asRecord(response)?.data)?.profile);
}

/**
 * Own public profile counts as set up only once the member agreed to the
 * privacy consent: the server creates new profiles with is_public true but no
 * consent. Consent = privacy_consent_at, or the agreement this phone saved on
 * the setup screen (profiles made before the server sent that date).
 */
export async function isFanProfileSetUp(
  profile: FanProfile,
  userId: number | string | null | undefined,
): Promise<boolean> {
  if (!profile.is_public) return false;
  if (profile.privacy_consent_at) return true;
  if (userId == null) return false;
  try {
    return (
      (await LocalStorageService.getItem(`fanProfileConsent:${userId}`)) === "1"
    );
  } catch {
    return false;
  }
}

/** GET /api/fan-profile — creates the profile on first use. */
export async function fetchMyFanProfile(): Promise<FanProfile> {
  const response = await ApiService.get<Envelope<unknown>>(
    fanProfileEndpoints.mine,
  );
  const profile = profileFrom(response);
  if (!profile) throw new Error(response?.message || "");
  return profile;
}

/** PUT /api/fan-profile — 422 errors.username when taken. */
export async function updateMyFanProfile(
  update: FanProfileUpdate,
): Promise<FanProfile> {
  const response = await ApiService.put<Envelope<unknown>>(
    fanProfileEndpoints.mine,
    update,
  );
  const profile = profileFrom(response);
  if (!profile) throw new Error(response?.message || "");
  return profile;
}

/** GET /api/fan-profile/{username} — 404 when private, missing or blocked. */
export async function fetchFanProfile(username: string): Promise<FanProfileView> {
  const response = await ApiService.get<Envelope<unknown>>(
    fanProfileEndpoints.byUsername(username),
  );
  const data = asRecord(response?.data);
  const profile = normalizeFanProfile(data?.profile);
  if (!profile) throw new Error(response?.message || "");
  return { profile, is_following: data?.is_following === true };
}

/** GET /api/fan-profile/{username}/reels — cursor paged, feed reel objects. */
export async function fetchFanReels(
  username: string,
  cursor?: string | null,
  perPage = 12,
): Promise<{ reels: FeedReel[]; meta: PageMeta }> {
  const response = await ApiService.get<Envelope<unknown>>(
    fanProfileEndpoints.reels(username, cursor, perPage),
  );
  const data = asRecord(response?.data) ?? {};
  const meta = asRecord(data.meta) ?? {};
  return {
    reels: Array.isArray(data.data) ? (data.data as FeedReel[]) : [],
    meta: {
      per_page: toNum(meta.per_page, perPage),
      has_more: meta.has_more === true,
      next_cursor: toText(meta.next_cursor),
    },
  };
}

/**
 * GET /api/fan-profile/username-available. The member's own name counts as
 * available. A badly formed name is a 422 on `username` (thrown).
 */
export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const response = await ApiService.get<Envelope<unknown>>(
    fanProfileEndpoints.usernameAvailable(username),
  );
  return asRecord(response?.data)?.available === true;
}

export async function followMember(userId: number): Promise<void> {
  await ApiService.post(fanProfileEndpoints.follow(userId));
}

export async function unfollowMember(userId: number): Promise<void> {
  await ApiService.delete(fanProfileEndpoints.follow(userId));
}

export async function blockMember(userId: number): Promise<void> {
  await ApiService.post(fanProfileEndpoints.block(userId));
}

export async function unblockMember(userId: number): Promise<void> {
  await ApiService.delete(fanProfileEndpoints.block(userId));
}

function parseProfileList(response: unknown, page: number, perPage: number) {
  const data = asRecord(asRecord(response)?.data);
  // Dev sends { data: { followers: [...] } } / { data: { following: [...] } };
  // also accept a Laravel paginator ({ data: [...], meta })
  const rows = Array.isArray(data?.followers)
    ? data!.followers
    : Array.isArray(data?.following)
      ? data!.following
      : Array.isArray(data?.data)
        ? data!.data
        : Array.isArray(data?.profiles)
          ? data!.profiles
          : Array.isArray(asRecord(response)?.data)
            ? (asRecord(response)!.data as unknown[])
            : [];
  // { data: { followers, pagination: { current_page, last_page, … } } }
  const meta = asRecord(data?.pagination) ?? asRecord(data?.meta) ?? data ?? {};
  const profiles = (rows as unknown[])
    .map(normalizeListRow)
    .filter((p): p is FanProfile => p != null);
  // No paging info: a full page may have more after it
  const fallbackLast = rows.length >= perPage ? page + 1 : page;
  const lastPage = Math.max(1, toNum(meta.last_page, fallbackLast));
  return {
    profiles,
    meta: {
      current_page: toNum(meta.current_page, page),
      per_page: toNum(meta.per_page, perPage),
      total: toNum(meta.total, profiles.length),
      last_page: lastPage,
    } as PageMetaLite,
  };
}

/** GET /api/fan-profile/followers */
export async function fetchFanFollowers(page = 1, perPage = 20) {
  const response = await ApiService.get<unknown>(
    fanProfileEndpoints.followers(page, perPage),
  );
  return parseProfileList(response, page, perPage);
}

/** GET /api/fan-profile/following — members I follow */
export async function fetchFanFollowing(page = 1, perPage = 20) {
  const response = await ApiService.get<unknown>(
    fanProfileEndpoints.following(page, perPage),
  );
  return parseProfileList(response, page, perPage);
}

/** GET /api/fan-profile/blocked */
export async function fetchBlockedMembers(): Promise<FanProfile[]> {
  const response = await ApiService.get<unknown>(fanProfileEndpoints.blocked);
  const data = asRecord(asRecord(response)?.data);
  const rows = Array.isArray(data?.profiles)
    ? data!.profiles
    : Array.isArray(data?.blocked)
      ? data!.blocked
      : Array.isArray(data?.data)
        ? data!.data
        : Array.isArray(asRecord(response)?.data)
          ? (asRecord(response)!.data as unknown[])
          : [];
  return (rows as unknown[])
    .map(normalizeListRow)
    .filter((p): p is FanProfile => p != null);
}

/**
 * Change the account photo (the fan profile has no photo of its own):
 * POST /api/user with the avatar file, same as Edit Profile.
 * Returns the new profile_image_url.
 */
export async function uploadAccountAvatar(
  uri: string,
  name: string,
): Promise<string | null> {
  const body = new FormData();
  body.append("name", name);
  const prepared = await prepareImageForUpload(uri, "profile_image");
  body.append("avatar", prepared as any);
  const response = await ApiService.post<
    Envelope<{ profile_image_url?: string | null }>
  >(userEndpoints.update, body, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  if (response && response.success === false) {
    throw new Error(response.message || "");
  }
  return response?.data?.profile_image_url ?? null;
}
