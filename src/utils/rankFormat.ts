import dayjs from "dayjs";
import i18n from "i18next";
import type { RankValue } from "@/src/types/rank";

/** 1,250 — grouping in the app language. */
export function formatPoints(value: number): string {
  const n = Math.round(Number(value) || 0);
  try {
    return n.toLocaleString(i18n.language || undefined);
  } catch {
    return String(n);
  }
}

/** "Dec 4, 2026" or null for a missing / bad date. */
export function formatRankDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = dayjs(iso);
  return d.isValid() ? d.format("MMM D, YYYY") : null;
}

/** Translated rank name for ranks the server has not labelled for us. */
export function rankName(rank: RankValue): string {
  return i18n.t(
    rank === "affiliate"
      ? "rankNameAffiliate"
      : rank === "ambassador"
        ? "rankNameAmbassador"
        : "rankNameMember",
  );
}

export const RANK_ORDER: RankValue[] = ["member", "ambassador", "affiliate"];
