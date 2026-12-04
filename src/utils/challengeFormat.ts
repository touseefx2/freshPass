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
