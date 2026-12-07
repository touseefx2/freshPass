import { ApiService } from "@/src/services/api";
import { notificationsEndpoints } from "@/src/services/endpoints";

export type NotificationPreferences = {
  appointment_reminders: boolean;
  messages: boolean;
  ai_memories: boolean;
  new_reels: boolean;
  promotions: boolean;
  last_minute_openings: boolean;
  new_services: boolean;
  new_memberships: boolean;
  daily_cap_per_business: number;
  biz_new_follower: boolean;
  biz_reel_likes: boolean;
  biz_reel_comments: boolean;
  biz_reel_bookings: boolean;
  biz_orders: boolean;
  biz_low_stock: boolean;
  biz_job_applications: boolean;
  /** Rank news (type `rank`): phone alert only, the list entry stays */
  rank_updates: boolean;
  /** Affiliate requests, commissions, payouts (type `affiliate`) */
  affiliate_updates: boolean;
  /** Weekly Challenge (type `challenge`), pros */
  challenge_updates: boolean;
};

export type NotificationPreferencesUpdate = Partial<NotificationPreferences>;

type Envelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
};

const DEFAULTS: NotificationPreferences = {
  appointment_reminders: true,
  messages: true,
  ai_memories: true,
  new_reels: true,
  promotions: true,
  last_minute_openings: true,
  new_services: true,
  new_memberships: true,
  daily_cap_per_business: 3,
  biz_new_follower: true,
  biz_reel_likes: true,
  biz_reel_comments: true,
  biz_reel_bookings: true,
  biz_orders: true,
  biz_low_stock: true,
  biz_job_applications: true,
  rank_updates: true,
  affiliate_updates: true,
  challenge_updates: true,
};

function normalize(
  raw: Partial<NotificationPreferences> | null | undefined,
): NotificationPreferences {
  const cap = Number(raw?.daily_cap_per_business);
  return {
    appointment_reminders:
      raw?.appointment_reminders ?? DEFAULTS.appointment_reminders,
    messages: raw?.messages ?? DEFAULTS.messages,
    ai_memories: raw?.ai_memories ?? DEFAULTS.ai_memories,
    new_reels: raw?.new_reels ?? DEFAULTS.new_reels,
    promotions: raw?.promotions ?? DEFAULTS.promotions,
    last_minute_openings:
      raw?.last_minute_openings ?? DEFAULTS.last_minute_openings,
    new_services: raw?.new_services ?? DEFAULTS.new_services,
    new_memberships: raw?.new_memberships ?? DEFAULTS.new_memberships,
    daily_cap_per_business:
      Number.isFinite(cap) && cap >= 1 && cap <= 20
        ? Math.floor(cap)
        : DEFAULTS.daily_cap_per_business,
    biz_new_follower: raw?.biz_new_follower ?? DEFAULTS.biz_new_follower,
    biz_reel_likes: raw?.biz_reel_likes ?? DEFAULTS.biz_reel_likes,
    biz_reel_comments: raw?.biz_reel_comments ?? DEFAULTS.biz_reel_comments,
    biz_reel_bookings: raw?.biz_reel_bookings ?? DEFAULTS.biz_reel_bookings,
    biz_orders: raw?.biz_orders ?? DEFAULTS.biz_orders,
    biz_low_stock: raw?.biz_low_stock ?? DEFAULTS.biz_low_stock,
    biz_job_applications:
      raw?.biz_job_applications ?? DEFAULTS.biz_job_applications,
    rank_updates: raw?.rank_updates ?? DEFAULTS.rank_updates,
    affiliate_updates: raw?.affiliate_updates ?? DEFAULTS.affiliate_updates,
    challenge_updates: raw?.challenge_updates ?? DEFAULTS.challenge_updates,
  };
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const response = await ApiService.get<
    Envelope<NotificationPreferences> | NotificationPreferences
  >(notificationsEndpoints.preferences);
  const data =
    response && typeof response === "object" && "data" in response
      ? (response as Envelope<NotificationPreferences>).data
      : (response as NotificationPreferences);
  return normalize(data);
}

export async function updateNotificationPreferences(
  patch: NotificationPreferencesUpdate,
): Promise<NotificationPreferences> {
  const response = await ApiService.put<
    Envelope<NotificationPreferences> | NotificationPreferences
  >(notificationsEndpoints.preferences, patch);
  const data =
    response && typeof response === "object" && "data" in response
      ? (response as Envelope<NotificationPreferences>).data
      : (response as NotificationPreferences);
  return normalize(data);
}
