import Logger from "@/src/services/logger";
import { noteLaunchUrlForAppReview } from "@/src/services/appReviewPromptService";
import {
  isAppShellReady,
  isBookingLink,
  openPendingBookingLink,
  parseBookingLink,
  setPendingBookingLink,
} from "@/src/services/pendingBookingLink";
import {
  isSiteHomeLink,
  isSiteReelLink,
  openPendingBusinessLink,
  parseBusinessSlug,
  parseSiteReelId,
  safeSitePageUrl,
  setPendingBusinessSlug,
  setPendingSitePage,
  sitePageHref,
} from "@/src/services/pendingBusinessLink";
import {
  isShareLink,
  openPendingShareLink,
  parseShareCode,
  savePendingShareCode,
} from "@/src/services/pendingShareLink";
import {
  isAffiliateLink,
  openPendingAffiliateLink,
  parseAffiliateLinkCode,
  savePendingAffiliateCode,
} from "@/src/services/pendingAffiliateLink";
import {
  holdInviteFromLink,
  isInviteLink,
  isInviteNoticeUserSignedIn,
  openPendingInviteNotice,
  parseInviteLinkCode,
} from "@/src/services/pendingInviteCode";
import {
  isOfferEmailClickLink,
  isOfferLink,
  openOfferEmailClickInBrowser,
  openPendingOfferLink,
  parseOfferLink,
  setPendingOfferLink,
} from "@/src/services/pendingOfferLink";
import {
  openPendingReelLink,
  setPendingReelLink,
} from "@/src/services/pendingReelLink";
import {
  isOpenLink,
  openPendingOpenLink,
  parseOpenLink,
  setPendingOpenLink,
} from "@/src/services/pendingOpenLink";

/** Stripe billing portal "return" link: com.freshpass://dashboard/subscription */
function isSubscriptionReturnLink(path: string): boolean {
  const withoutScheme = path
    .split(/[?#]/)[0]
    .replace(/^[a-z][\w+.-]*:\/\//i, "");
  return /^\/?dashboard\/subscription\/?$/.test(withoutScheme);
}

/**
 * Every incoming link passes through here before Expo Router opens it.
 * Booking links never open their screen directly: they wait until the app is
 * ready (splash done, home mounted, signed in) and then open booking on top of home.
 * Invite a Pro links never open a screen: the code is held for business signup.
 * The billing-portal return link only opens its screen while the app is running.
 * Reel links (/r/{id}) are held the same way, so back from the reel goes home.
 */
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string {
  try {
    if (initial) noteLaunchUrlForAppReview(path);

    // Back from the card page. Warm: Expo Router reuses Manage Subscription
    // (already on top) and it refetches on foreground. Cold start: run the
    // splash like any launch instead of opening the screen before sign-in.
    if (isSubscriptionReturnLink(path)) return initial ? "/" : path;

    if (isInviteLink(path)) {
      // Kept for business signup. Bad / missing code → just open the app
      holdInviteFromLink(parseInviteLinkCode(path));

      // Cold start: run the splash; home shows the notice if signed in
      if (initial) return "/";

      // App already running: signed in → "This invite is for new businesses".
      // Signed out / guest → clear the notice now (code stays held), so a
      // later sign-in to an existing account never shows it. Signed in but
      // home not up yet (mid-onboarding) → home shows it.
      // "" = stay on the current screen.
      if (isAppShellReady() || !isInviteNoticeUserSignedIn()) {
        openPendingInviteNotice();
      }
      return "";
    }

    // Offer email button (/o/{token}): only the website can resolve the
    // token, so open it in the browser (it redirects to /offers/{id}?claim=…)
    if (isOfferEmailClickLink(path)) {
      openOfferEmailClickInBrowser(path);
      return initial ? "/" : "";
    }

    // Shared offer link (/offers/{id}): held until home is up, like booking
    if (isOfferLink(path)) {
      const target = parseOfferLink(path);
      if (!target) return initial ? "/" : "";
      setPendingOfferLink(target);
      if (initial) return "/";
      if (isAppShellReady()) openPendingOfferLink();
      return "";
    }

    // Email button via the website /open page (?type=ai_tools…): held until
    // home is up, then opened like a push tap
    if (isOpenLink(path)) {
      setPendingOpenLink(parseOpenLink(path));
      if (initial) return "/";
      if (isAppShellReady()) openPendingOpenLink();
      return "";
    }

    if (isBookingLink(path)) {
      // Bad / missing businessId → just open the app
      setPendingBookingLink(parseBookingLink(path));

      // Cold start: run the splash; it opens home and then booking
      if (initial) return "/";

      // App already running: open now if home is up, otherwise it waits for
      // the splash / login. "" = stay on the current screen.
      if (isAppShellReady()) openPendingBookingLink();
      return "";
    }

    // Share link (getfreshpass.com/s/{code}): held until home is up, then
    // the app follows the redirect (click counted) and opens the reel /
    // business / product, or the page in the WebView
    if (isShareLink(path)) {
      const code = parseShareCode(path);
      if (!code) return initial ? "/" : "";
      savePendingShareCode(code, path);
      if (initial) return "/";
      if (isAppShellReady()) openPendingShareLink();
      return "";
    }

    // Affiliate tracking link (getfreshpass.com/a/{code}): held until home is
    // up (kept for after sign-in when signed out / guest), then the click is
    // reported and the product it belongs to opens
    if (isAffiliateLink(path)) {
      const code = parseAffiliateLinkCode(path);
      if (!code) return initial ? "/" : "";
      savePendingAffiliateCode(code);
      if (initial) return "/";
      if (isAppShellReady()) openPendingAffiliateLink();
      return "";
    }

    // Business page link (getfreshpass.com/{slug} or /businesses/{slug}):
    // held until home is up, then the slug is resolved and Business Detail opens
    const businessSlug = parseBusinessSlug(path);
    if (businessSlug) {
      setPendingBusinessSlug(businessSlug, path);
      if (initial) return "/";
      if (isAppShellReady()) openPendingBusinessLink();
      return "";
    }

    // getfreshpass.com/ itself → just open the app
    if (isSiteHomeLink(path)) return initial ? "/" : "";

    // Reel share link (/r/{id}): held until home is up, then the reel opens
    // on top of home (cold start used to open it alone, with a dead back)
    if (isSiteReelLink(path)) {
      const reelId = parseSiteReelId(path);
      if (!reelId) return initial ? "/" : "";
      setPendingReelLink(reelId);
      if (initial) return "/";
      if (isAppShellReady()) openPendingReelLink();
      return "";
    }

    // Any other getfreshpass.com page (Android / iOS send most site links
    // here now): shown in the app's WebView, since the browser would loop
    // back. Cold start: after the splash, once home is up.
    const sitePageUrl = safeSitePageUrl(path);
    if (sitePageUrl) {
      if (!initial) return sitePageHref(sitePageUrl);
      setPendingSitePage(sitePageUrl);
      return "/";
    }

    return path;
  } catch (error) {
    Logger.warn("redirectSystemPath failed:", error);
    return initial ? "/" : path;
  }
}
