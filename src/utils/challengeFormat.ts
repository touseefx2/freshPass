import dayjs from "dayjs";
import i18n from "i18next";
import type { Challenge } from "@/src/types/challenge";

/**
 * Weekly Challenge dates. The server sends ISO 8601 (UTC); dayjs shows them
 * in the phone's local time, in the app language (dayjs locale follows
 * i18n, see src/i18n/index.ts).
 */

function parse(iso: string | null | undefined): dayjs.Dayjs | null {
  if (!iso) return null;
  const d = dayjs(iso);
  return d.isValid() ? d : null;
}

/** "Fri, Dec 11 · 11:59 PM" in local time; "" for a missing / bad date. */
export function formatChallengeTime(iso: string | null | undefined): string {
  const d = parse(iso);
  return d ? d.format("ddd, MMM D · h:mm A") : "";
}

/** "Fri, Dec 11" in local time; "" for a missing / bad date. */
export function formatChallengeDay(iso: string | null | undefined): string {
  const d = parse(iso);
  return d ? d.format("ddd, MMM D") : "";
}

/** The server's status_label, or a translated fallback for the status. */
export function challengeStatusLabel(
  challenge: Pick<Challenge, "status" | "status_label">,
): string {
  if (challenge.status_label) return challenge.status_label;
  switch (challenge.status) {
    case "open":
      return i18n.t("wcStatusOpen");
    case "entries_closed":
      return i18n.t("wcStatusEntriesClosed");
    case "voting":
      return i18n.t("wcStatusVoting");
    case "completed":
      return i18n.t("wcStatusCompleted");
    default:
      return challenge.status;
  }
}

/** "Fri" in local time; "" for a missing / bad date. */
export function formatChallengeWeekday(iso: string | null | undefined): string {
  const d = parse(iso);
  return d ? d.format("ddd") : "";
}

/**
 * "Sun – Fri" between two times (local); one day when both fall on the same
 * day; whichever end is known when the other is missing.
 */
export function formatChallengeDayRange(
  from: string | null | undefined,
  to: string | null | undefined,
): string {
  const a = parse(from);
  const b = parse(to);
  if (a && b) {
    return a.isSame(b, "day") ? a.format("ddd") : `${a.format("ddd")} – ${b.format("ddd")}`;
  }
  return (a ?? b)?.format("ddd") ?? "";
}

/** 12400 → "12.4K" (reel views on the entry picker). */
export function formatCompactCount(n: number | null | undefined): string {
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(v);
}

/** 52 → "0:52" (reel length on the entry picker); "" when unknown. */
export function formatClipLength(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return "";
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
