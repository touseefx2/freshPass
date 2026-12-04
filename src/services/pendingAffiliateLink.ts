import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import i18n from "i18next";
import { InteractionManager } from "react-native";
import Logger from "@/src/services/logger";
import { showToast } from "@/src/services/api";
import { reportAffiliateClick } from "@/src/services/affiliateService";
import { store } from "@/src/state/store";
import { setGuestModeModalVisible } from "@/src/state/slices/generalSlice";
import { switchActiveMode } from "@/src/state/thunks/userModeThunks";

/**
 * Affiliate tracking links (Phase 7, A4):
 *   https://getfreshpass.com/a/k3j9x0q2m7ab   (dev builds: dev.getfreshpass.com too)
 * The code is held until home is up. Signed in → the click is reported
 * (POST /api/affiliate/clicks/{code}) and the product it returns opens.
 * Signed out or guest → the code is kept (also on disk, so it survives a
 * restart) and reported right after the next sign-in, as the guide asks.
 * The same flow takes the `ref` of an /open?type=product link while signed out.
 */

const CODE = /^[a-z0-9]{12}$/i;
const AFFILIATE_LINK =
  /^https?:\/\/(?:[\w-]+\.)*getfreshpass\.com\/a\/([a-z0-9]{12})\/?(?:[?#].*)?$/i;
/** Path-only form ("/a/{code}"), in case the OS hands the path without the host. */
const AFFILIATE_PATH = /^\/a\/([a-z0-9]{12})\/?(?:[?#].*)?$/i;

const STORAGE_KEY = "pendingAffiliateCode";
const OPEN_DELAY_MS = 100;
// Let the dashboard remount for customer mode before opening the product
const MODE_SWITCH_DELAY_MS = 150;
// The same link handed in twice in a row (cold start + Linking event) runs once
const REPEAT_WINDOW_MS = 3000;
// A code kept for a later sign-in is dropped after this (stale-link guard only; the server decides if the click counts)
const STORED_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// Plain object (not module `let`s) so the state is shared safely everywhere
const state: {
  code?: string;
  /** Disk copy read once per launch */
  loaded: boolean;
  /** A flush is running (idempotent) */
  running: boolean;
  /** A call came in while a flush ran: run once more afterwards */
  rerun: boolean;
  /** When the current code was saved (for the disk copy's TTL) */
  savedAt: number;
  /** Code the guest sign-in popup was already shown for */
  guestPromptCode?: string;
  /** Code a customer-mode switch was already tried for (never loops) */
  modeSwitchCode?: string;
  lastCode?: string;
  lastAt: number;
} = { loaded: false, running: false, rerun: false, savedAt: 0, lastAt: 0 };

/** Lower-case 12-letter/digit code, or null. */
export function normalizeAffiliateLinkCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const clean = code.trim();
  return CODE.test(clean) ? clean.toLowerCase() : null;
}

/** True for https://(dev.)getfreshpass.com/a/{12 letters/digits} (or "/a/{code}"). */
export function isAffiliateLink(url: string): boolean {
  const trimmed = url.trim();
  return AFFILIATE_LINK.test(trimmed) || AFFILIATE_PATH.test(trimmed);
}

/** The affiliate code (lower-case) of an /a/{code} link, or null. */
export function parseAffiliateLinkCode(url: string): string | null {
  const trimmed = url.trim();
  const match = trimmed.match(AFFILIATE_LINK) ?? trimmed.match(AFFILIATE_PATH);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Holds an affiliate code until the user is signed in and home is up.
 * `skipGuestPrompt`: the product is already on screen (e.g. /open?type=product
 * as a guest), so no sign-in popup for this code later.
 */
export function savePendingAffiliateCode(
  code: unknown,
  options?: { skipGuestPrompt?: boolean },
): void {
  const clean = normalizeAffiliateLinkCode(code);
  if (!clean) {
    Logger.warn("savePendingAffiliateCode: bad code", code);
    return;
  }
  state.code = clean;
  state.savedAt = Date.now();
  state.loaded = true;
  state.guestPromptCode = options?.skipGuestPrompt ? clean : undefined;
  // A fresh link is a fresh attempt (customer-mode switch included)
  state.modeSwitchCode = undefined;
  persistCode();
  Logger.log("------>savePendingAffiliateCode", clean);
}

/** Disk copy: { code, prompted, savedAt } so a restart keeps "asked once". */
function persistCode(): void {
  const code = state.code;
  if (!code) return;
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      code,
      prompted: state.guestPromptCode === code,
      savedAt: state.savedAt,
    }),
  ).catch((error) =>
    Logger.warn("savePendingAffiliateCode: storage failed", error),
  );
}

function clearPendingAffiliateCode(code: string): void {
  if (state.code === code) state.code = undefined;
  if (state.guestPromptCode === code) state.guestPromptCode = undefined;
  if (state.modeSwitchCode === code) state.modeSwitchCode = undefined;
  if (state.code) return; // a newer link is waiting: keep its disk copy
  AsyncStorage.removeItem(STORAGE_KEY).catch(() => {
    // nothing to do: the next launch reports it once more at worst
  });
}

/** Reads the code kept on disk by an earlier launch (once). */
async function loadStoredCode(): Promise<void> {
  if (state.loaded) return;
  state.loaded = true;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    let stored: { code?: unknown; prompted?: unknown; savedAt?: unknown } = {};
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object") stored = parsed as typeof stored;
    } catch {
      // Older plain-string copy: no "asked" flag, no date
    }
    const code = normalizeAffiliateLinkCode(stored.code);
    const savedAt = typeof stored.savedAt === "number" ? stored.savedAt : 0;
    if (!code || Date.now() - savedAt > STORED_TTL_MS) {
      // Unreadable or expired: drop it (unless a newer link is held)
      if (!state.code) {
        AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
      }
      return;
    }
    // A link saved meanwhile wins over the old disk copy
    if (state.code) return;
    state.code = code;
    state.savedAt = savedAt;
    if (stored.prompted === true) state.guestPromptCode = code;
  } catch (error) {
    Logger.warn("loadStoredCode (affiliate) failed:", error);
  }
}

function afterInteractions(run: () => void, delay = OPEN_DELAY_MS): void {
  InteractionManager.runAfterInteractions(() => {
    setTimeout(run, delay);
  });
}

function translate(key: string, fallback: string): string {
  return i18n.isInitialized ? i18n.t(key) : fallback;
}

function openProduct(productId: number): void {
  afterInteractions(() =>
    router.push({
      pathname: "/(main)/marketplace/product",
      params: { productId: String(productId) },
    } as any),
  );
  Logger.log("------>openPendingAffiliateLink -> product", productId);
}

async function flush(): Promise<void> {
  await loadStoredCode();
  const code = state.code;
  if (!code) return;

  const user = store.getState().user;
  if (user.isGuest) {
    // The click only counts for a signed-in user: ask once per link, the
    // code waits for sign-in
    if (state.guestPromptCode === code) return;
    state.guestPromptCode = code;
    persistCode();
    afterInteractions(() => store.dispatch(setGuestModeModalVisible(true)));
    return;
  }
  // Signed out (sign-in screens): keep it for after login
  if (!user.accessToken || !user.userRole) return;

  const now = Date.now();
  if (state.lastCode === code && now - state.lastAt < REPEAT_WINDOW_MS) {
    clearPendingAffiliateCode(code);
    return;
  }

  // Owner / staff in business mode: shopping is a customer action
  if (
    user.userRole !== "customer" &&
    user.can_switch_mode &&
    state.modeSwitchCode !== code
  ) {
    state.modeSwitchCode = code;
    try {
      await store.dispatch(switchActiveMode("customer")).unwrap();
      router.replace("/(main)/dashboard/(home)" as any);
      afterInteractions(() => openPendingAffiliateLink(), MODE_SWITCH_DELAY_MS);
      return;
    } catch (error) {
      Logger.warn("Affiliate link mode switch failed:", error);
    }
  }

  state.lastCode = code;
  state.lastAt = now;
  try {
    const { product_id } = await reportAffiliateClick(code);
    clearPendingAffiliateCode(code);
    Logger.log("------>openPendingAffiliateLink click reported", {
      code,
      product_id,
    });
    if (product_id != null) openProduct(product_id);
  } catch (error) {
    const status = (error as { status?: number } | undefined)?.status;
    // Session ended mid-call (signed out app-wide): report after next sign-in
    if (status === 401) {
      state.lastCode = undefined;
      return;
    }
    clearPendingAffiliateCode(code);
    Logger.warn("Affiliate click failed:", code, error);
    if (status === 404) {
      // Unknown code: nothing to open
      showToast(
        translate("afpLinkUnavailableTitle", "Link not available"),
        translate(
          "afpLinkUnavailable",
          "This product link isn't available anymore.",
        ),
        "info",
      );
      return;
    }
    const serverMessage = (error as { data?: { message?: unknown } } | undefined)
      ?.data?.message;
    showToast(
      translate("somethingWentWrong", "Something went wrong"),
      typeof serverMessage === "string" && serverMessage.trim()
        ? serverMessage
        : translate(
            "afpLinkOpenFailed",
            "We couldn't open this product link. Please try again.",
          ),
      "error",
    );
  } finally {
    state.lastAt = Date.now();
  }
}

/**
 * Called once home is up (resetToDashboardHome) and for warm links.
 * A call while one runs is not lost: the flush runs once more afterwards
 * if a code is still waiting (e.g. a second link tapped meanwhile).
 */
export function openPendingAffiliateLink(): void {
  if (state.running) {
    state.rerun = true;
    return;
  }
  state.running = true;
  state.rerun = false;
  void flush()
    .catch((error) => Logger.warn("openPendingAffiliateLink failed:", error))
    .finally(() => {
      state.running = false;
      if (state.rerun && state.code) {
        state.rerun = false;
        openPendingAffiliateLink();
      }
      state.rerun = false;
    });
}
