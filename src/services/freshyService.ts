import { ApiService } from "@/src/services/api";
import { businessEndpoints, freshyEndpoints } from "@/src/services/endpoints";

/**
 * Freshy = the official FreshPass host account (admin reels). Its profile is
 * the normal business details call plus `freshy_profile`, and its own updates.
 */

export type FreshyUpdateType = "announcement" | "challenge" | "program" | "academy";

export type FreshyUpdate = {
  id: number;
  type: string;
  type_label: string | null;
  title: string | null;
  summary: string | null;
  body: string | null;
  has_more: boolean;
  published_at: string | null;
};

export type FreshyProfileBlock = {
  title: string | null;
  badge: string | null;
  latest_announcement: FreshyUpdate | null;
  details: {
    role: string | null;
    what_i_do: string | null;
    for: string | null;
  } | null;
  about: {
    meet: string | null;
    mission: string | null;
    expect: string[];
  } | null;
  reels_count: number | null;
  updates_count: number | null;
};

export type FreshyProfile = {
  id: number;
  title: string;
  logoUrl: string | null;
  isOfficial: boolean;
  description: string | null;
  profile: FreshyProfileBlock | null;
};

const text = (value: unknown): string | null => {
  if (value == null) return null;
  const s = String(value).trim();
  return s ? s : null;
};

const toUpdate = (raw: any): FreshyUpdate | null => {
  if (raw?.id == null) return null;
  return {
    id: Number(raw.id),
    type: String(raw.type ?? "").trim().toLowerCase(),
    type_label: text(raw.type_label),
    title: text(raw.title),
    summary: text(raw.summary),
    body: text(raw.body),
    has_more: !!raw.has_more,
    published_at: text(raw.published_at),
  };
};

const toProfileBlock = (raw: any): FreshyProfileBlock | null => {
  if (!raw || typeof raw !== "object") return null;
  const expect = Array.isArray(raw.about?.expect)
    ? (raw.about.expect.map(text).filter(Boolean) as string[])
    : [];
  return {
    title: text(raw.title),
    badge: text(raw.badge),
    latest_announcement: toUpdate(raw.latest_announcement),
    details: raw.details
      ? {
          role: text(raw.details.role),
          what_i_do: text(raw.details.what_i_do),
          for: text(raw.details.for),
        }
      : null,
    about: raw.about
      ? { meet: text(raw.about.meet), mission: text(raw.about.mission), expect }
      : null,
    reels_count:
      raw.reels_count != null && Number.isFinite(Number(raw.reels_count))
        ? Number(raw.reels_count)
        : null,
    updates_count:
      raw.updates_count != null && Number.isFinite(Number(raw.updates_count))
        ? Number(raw.updates_count)
        : null,
  };
};

/**
 * A business that must open the Freshy profile instead of businessDetail.
 * Only `freshy_profile` (null for every other business) — `is_official` is
 * also the verified badge on normal businesses, so it is not used here.
 */
export const isFreshyBusiness = (business: any): boolean =>
  !!business?.freshy_profile;

/** GET /api/business/details?business_id= → header + freshy_profile. */
export async function fetchFreshyProfile(
  businessId: string | number,
): Promise<FreshyProfile> {
  const response = await ApiService.get<any>(
    businessEndpoints.businessDetails(businessId),
  );
  const business = response?.data?.business;
  if (!business) throw new Error("Freshy profile not found");
  return {
    id: Number(business.id ?? businessId),
    title: text(business.title) ?? "Freshy",
    logoUrl: text(business.logo_url) ?? text(business.image_url),
    isOfficial: business.is_official !== false,
    description: text(business.description),
    profile: toProfileBlock(business.freshy_profile),
  };
}

/** GET /api/freshy/updates — newest first, page based. */
export async function fetchFreshyUpdates(params: {
  page?: number;
  per_page?: number;
  type?: FreshyUpdateType;
}): Promise<{ updates: FreshyUpdate[]; currentPage: number; lastPage: number; total: number }> {
  const response = await ApiService.get<any>(
    freshyEndpoints.updates({ per_page: 10, ...params }),
  );
  const list = Array.isArray(response?.data?.data) ? response.data.data : [];
  const meta = response?.data?.meta ?? {};
  const currentPage = Number(meta.current_page ?? params.page ?? 1);
  return {
    updates: list.map(toUpdate).filter(Boolean) as FreshyUpdate[],
    currentPage,
    lastPage: Number(meta.last_page ?? currentPage),
    total: Number(meta.total ?? list.length),
  };
}

/** GET /api/freshy/updates/{id} — throws (status 404) when hidden / deleted. */
export async function fetchFreshyUpdate(id: number | string): Promise<FreshyUpdate> {
  const response = await ApiService.get<any>(freshyEndpoints.update(id));
  const update = toUpdate(response?.data);
  if (!update) {
    const error: any = new Error("Freshy update not found");
    error.status = 404;
    throw error;
  }
  return update;
}
