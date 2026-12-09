import { router } from "expo-router";
import { InteractionManager } from "react-native";
import Logger from "@/src/services/logger";
import { store } from "@/src/state/store";

/**
 * Reel share link (getfreshpass.com/r/{id}, e.g. tapped in WhatsApp).
 * Held like the other links until home is up, then the reel opens on top of
 * home, so the reels back button returns there. Guests can watch reels;
 * signed-out users wait for sign-in / guest.
 */
let pendingReelId: string | undefined;

const OPEN_DELAY_MS = 100;
/** The same link can arrive twice for one tap (warm open) → one feed only */
const SAME_LINK_MS = 2000;
let lastOpened: { id: string; at: number } | undefined;

export function setPendingReelLink(reelId: string | null): void {
  pendingReelId = reelId ?? undefined;
  Logger.log("------>setPendingReelLink", reelId);
}

/** Called once home is up (resetToDashboardHome) and for warm links. */
export function openPendingReelLink(): void {
  const reelId = pendingReelId;
  if (!reelId) return;
  const user = store.getState().user;
  if (!user.isGuest && !user.accessToken) return;

  pendingReelId = undefined;
  const now = Date.now();
  if (lastOpened?.id === reelId && now - lastOpened.at < SAME_LINK_MS) return;
  lastOpened = { id: reelId, at: now };
  InteractionManager.runAfterInteractions(() => {
    setTimeout(() => {
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: reelId },
      } as any);
    }, OPEN_DELAY_MS);
  });
}
