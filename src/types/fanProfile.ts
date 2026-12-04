import type { RankValue } from "@/src/types/rank";

/** Public fan profiles (backend Phase 4 + Phase 9 §2). */

export type FanRank = {
  value: RankValue;
  label: string;
  /** null for Members and while the badge is suspended — hide the badge then. */
  badge: string | null;
  badge_label: string | null;
};

export type FanProfile = {
  id: number;
  user_id: number;
  username: string;
  display_name: string | null;
  bio: string | null;
  is_public: boolean;
  followers_count: number;
  following_count: number;
  /** Not on list rows (followers / following / blocked). */
  reels_count: number | null;
  photo_url: string | null;
  rank: FanRank | null;
  created_at: string | null;
  /** Own profile only: when the member agreed to the privacy terms (null = not yet) */
  privacy_consent_at: string | null;
};

export type FanProfileView = {
  profile: FanProfile;
  is_following: boolean;
};

export type FanProfileUpdate = {
  username?: string;
  display_name?: string;
  bio?: string;
  is_public?: boolean;
  privacy_consent?: boolean;
};

export const FAN_USERNAME_MIN = 3;
export const FAN_USERNAME_MAX = 30;
export const FAN_DISPLAY_NAME_MAX = 50;
export const FAN_BIO_MAX = 150;
export const FAN_USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;
