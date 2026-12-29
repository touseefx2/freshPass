import { AppState, Platform } from "react-native";
import { ApiService } from "@/src/services/api";
import { appReviewPromptEndpoints } from "@/src/services/endpoints";
import Logger from "@/src/services/logger";

/**
 * Rate FreshPass itself with the Apple / Google popup (client chose it 12-29).
 * The server decides who is asked and when (`should_show`); the app only asks
 * the server, opens the popup and reports "shown". Apple / Google may still
 * show nothing and never tell us if the user rated or closed it.
 * Must stay silent on errors and must never be opened from a button.
 */

// One object, not module `let`s: React Compiler can drop those reads
const launch = { checked: false, fromLinkOrPush: false };

/** Delay after home mounts, so the popup never lands on a loading screen. */
export const APP_REVIEW_PROMPT_DELAY_MS = 3000;

/** The app was opened by a push tap: the user came for something else. */
export function skipAppReviewForThisLaunch(): void {
  launch.fromLinkOrPush = true;
}

/** Launch URL check: a normal icon launch is just the bare scheme. */
export function noteLaunchUrlForAppReview(url: string | null | undefined): void {
  if (!url || url.includes("expo-development-client")) return;
  const path = url.replace(/^[a-z][\w+.-]*:\/\//i, "").replace(/^\/+/, "");
  if (path) skipAppReviewForThisLaunch();
}

/**
 * Call once the customer home has loaded; one answer per app start.
 * `canShow` is checked again right before the popup, in case the user moved on
 * (booking, checkout, business mode) while the server was answering.
 */
export async function maybeAskForAppReview(
  canShow: () => boolean,
): Promise<void> {
  if (launch.checked || launch.fromLinkOrPush) return;
  const canShowNow = () => AppState.currentState === "active" && canShow();
  if (!canShowNow()) return;
  launch.checked = true;

  try {
    // Loaded here, not at the top: a build without the native library would
    // crash at startup on a top-level import
    const StoreReview =
      require("expo-store-review") as typeof import("expo-store-review");
    if (!(await StoreReview.isAvailableAsync())) return;

    const response = await ApiService.get<any>(appReviewPromptEndpoints.prompt);
    if (response?.data?.should_show !== true) return;
    if (!canShowNow()) {
      // Another popup opened meanwhile: home asks again once it closes
      launch.checked = false;
      return;
    }

    await StoreReview.requestReview();
    await ApiService.post(appReviewPromptEndpoints.prompt, {
      action: "shown",
      platform: Platform.OS,
    });
  } catch (error) {
    Logger.log("App review prompt skipped:", error);
  }
}
