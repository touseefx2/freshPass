import { router } from "expo-router";
import { InteractionManager } from "react-native";
import Logger from "@/src/services/logger";
import {
  openPendingBusinessLink,
  parseBusinessSlug,
  safeSitePageUrl,
  setPendingBusinessSlug,
  sitePageHref,
} from "@/src/services/pendingBusinessLink";
import { store } from "@/src/state/store";

/**
 * Trackable share links (Ambassador, Phase 5):
 *   https://getfreshpass.com/s/ab12cd34   (dev builds: dev.getfreshpass.com too)
 * The app claims /s/{code}, so it resolves the link itself: it fetches the link
 * (the server records the click and redirects) and opens the final target:
 *   /r/{id}                 → the reel in the feed
 *   /b/{slug} or /{slug}    → Business Detail (same slug resolve as page links)
 *   /products/{id}          → Marketplace product
 * Anything else, a non-OK answer or a network error → the page in the site WebView.
 * Held like the other links until home is up; guests are fine (public link),
 * signed-out users wait for sign-in.
 */
type PendingShare = { code: string; url: string };

const CODE = /^[a-z0-9]{8}$/i;
const SHARE_PATH =
  /^https?:\/\/(?:[\w-]+\.)*getfreshpass\.com\/s\/([a-z0-9]{8})\/?(?:[?#].*)?$/i;
const SITE_ORIGIN = /^https?:\/\/(?:[\w-]+\.)*getfreshpass\.com/i;

const OPEN_DELAY_MS = 100;
const RESOLVE_TIMEOUT_MS = 10000;
// The same link handed in twice in a row (cold start + Linking event) runs once
const REPEAT_WINDOW_MS = 3000;

// Plain object (not module `let`s) so the state is shared safely everywhere
const state: {
  pending?: PendingShare;
  activeCode?: string;
  lastCode?: string;
  lastAt: number;
} = { lastAt: 0 };

/** Site origin the app talks to (dev builds → dev host), for code-only links. */
function defaultSiteOrigin(): string {
  const base = process.env.EXPO_PUBLIC_API_BASE_URL ?? "";
  const match = base.trim().match(SITE_ORIGIN);
  return (match ? match[0] : "https://getfreshpass.com").replace(
    /^http:\/\//i,
    "https://",
  );
}

/** True for https://(dev.)getfreshpass.com/s/{8 letters/digits}. */
export function isShareLink(url: string): boolean {
  return SHARE_PATH.test(url.trim());
}

/** The share code (lower-case) of a /s/{code} link, or null. */
export function parseShareCode(url: string): string | null {
  const match = url.trim().match(SHARE_PATH);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Holds a share code until home is up. `url` = the incoming link (its host is
 * used to resolve, so a link opens on the server that made it).
 */
export function savePendingShareCode(code: string, url?: string): void {
  const clean = typeof code === "string" ? code.trim() : "";
  if (!CODE.test(clean)) {
    Logger.warn("savePendingShareCode: bad code", code);
    return;
  }
  const lower = clean.toLowerCase();
  const origin = (url ?? "").trim().match(SITE_ORIGIN)?.[0];
  const safeOrigin = (origin ?? defaultSiteOrigin()).replace(
    /^http:\/\//i,
    "https://",
  );
  state.pending = { code: lower, url: `${safeOrigin}/s/${lower}` };
  Logger.log("------>savePendingShareCode", lower);
}

function pathSegments(url: string): string[] | null {
  const match = url.trim().match(SITE_ORIGIN);
  if (!match) return null;
  const path = url.trim().slice(match[0].length).split(/[?#]/)[0];
  if (path && !path.startsWith("/")) return null; // e.g. getfreshpass.com.evil.io
  return path
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
}

function afterInteractions(run: () => void): void {
  InteractionManager.runAfterInteractions(() => {
    setTimeout(run, OPEN_DELAY_MS);
  });
}

function openSitePage(url: string): void {
  const safeUrl = safeSitePageUrl(url);
  if (!safeUrl) return;
  afterInteractions(() => router.push(sitePageHref(safeUrl) as any));
}

/**
 * Product id from an "Open in the app" page: its /products/{id} link or an
 * /open?type=product&model_id={id} link. Null when the page has neither.
 */
function productIdFromPage(html: string): string | null {
  const page = html.slice(0, 200000);
  const direct = page.match(/getfreshpass\.com\/products\/(\d+)/i);
  if (direct) return direct[1];
  const open = page.match(/[?&](?:amp;)?type=product[^"'\s<>]*?[?&](?:amp;)?model_id=(\d+)/i)
    ?? page.match(/[?&](?:amp;)?model_id=(\d+)[^"'\s<>]*?[?&](?:amp;)?type=product\b/i);
  return open ? open[1] : null;
}

/** Opens the final (redirected) target; false if it is not one the app knows. */
function openTarget(finalUrl: string): boolean {
  const segments = pathSegments(finalUrl);
  if (!segments || segments.length === 0) return false;
  const first = segments[0].toLowerCase();

  // /r/{id} → reel
  if (first === "r" && segments.length === 2 && /^\d+$/.test(segments[1])) {
    const reelId = segments[1];
    afterInteractions(() =>
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: reelId },
      } as any),
    );
    Logger.log("------>openPendingShareLink -> reel", reelId);
    return true;
  }

  // /products/{id} → Marketplace product
  if (
    first === "products" &&
    segments.length === 2 &&
    /^\d+$/.test(segments[1])
  ) {
    const productId = segments[1];
    afterInteractions(() =>
      router.push({
        pathname: "/(main)/marketplace/product",
        params: { productId },
      } as any),
    );
    Logger.log("------>openPendingShareLink -> product", productId);
    return true;
  }

  // /b/{slug} → business (the slug resolve shows the page itself on 404)
  const pageUrl = safeSitePageUrl(finalUrl) ?? "";
  if (first === "b" && segments.length === 2 && segments[1].trim()) {
    setPendingBusinessSlug(segments[1].trim(), pageUrl);
    openPendingBusinessLink();
    Logger.log("------>openPendingShareLink -> business", segments[1]);
    return true;
  }

  // /{slug} or /businesses/{slug} → business (known site pages skipped)
  const slug = parseBusinessSlug(finalUrl);
  if (slug) {
    setPendingBusinessSlug(slug, pageUrl);
    openPendingBusinessLink();
    Logger.log("------>openPendingShareLink -> business", slug);
    return true;
  }

  return false;
}

async function resolveShareLink({ code, url }: PendingShare): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RESOLVE_TIMEOUT_MS);
  try {
    // The server records the click, then redirects to the real page
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
    });
    const finalUrl = response.url || url;
    Logger.log("------>resolveShareLink", {
      code,
      status: response.status,
      finalUrl,
    });
    // Redirected = valid code. Route by where it points even when that web
    // page itself fails (dev /b/{slug} pages 404 but the app can open them)
    if (finalUrl !== url && openTarget(finalUrl)) return;
    // Product links now answer with an "Open in the app" page (no redirect):
    // take the product from that page's own links
    if (response.ok) {
      const productId = productIdFromPage(await response.text());
      if (productId && openTarget(
          `${url.match(SITE_ORIGIN)?.[0] ?? defaultSiteOrigin()}/products/${productId}`,
        )) {
        return;
      }
    }
    // Unknown target / 404 (deleted content) → the link's page in the WebView
    openSitePage(url);
  } catch (error) {
    Logger.warn("resolveShareLink failed:", code, error);
    openSitePage(url);
  } finally {
    clearTimeout(timer);
  }
}

/** Called once home is up (resetToDashboardHome) and for warm links. */
export function openPendingShareLink(): void {
  const pending = state.pending;
  if (!pending) return;
  const user = store.getState().user;
  // Signed out (sign-in screens): keep it for after login
  if (!user.isGuest && !user.accessToken) return;

  state.pending = undefined;
  const now = Date.now();
  if (
    state.activeCode === pending.code ||
    (state.lastCode === pending.code && now - state.lastAt < REPEAT_WINDOW_MS)
  ) {
    return;
  }
  state.activeCode = pending.code;
  state.lastCode = pending.code;
  state.lastAt = now;

  void resolveShareLink(pending).finally(() => {
    if (state.activeCode === pending.code) state.activeCode = undefined;
    state.lastAt = Date.now();
  });
}
