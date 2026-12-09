import { Href, router } from "expo-router";
import { MAIN_ROUTES } from "@/src/constant/routes";
import { openPendingAffiliateLink } from "@/src/services/pendingAffiliateLink";
import { openPendingBookingLink } from "@/src/services/pendingBookingLink";
import { openPendingBusinessLink } from "@/src/services/pendingBusinessLink";
import { openPendingInviteNotice } from "@/src/services/pendingInviteCode";
import { openPendingOfferLink } from "@/src/services/pendingOfferLink";
import { openPendingOpenLink } from "@/src/services/pendingOpenLink";
import { openPendingReelLink } from "@/src/services/pendingReelLink";
import { openPendingShareLink } from "@/src/services/pendingShareLink";

/**
 * Clears the auth/onboarding stack and navigates to a single destination.
 * Use after login or when entering the main app so swipe-back cannot return
 * to role selection, social login, or login screens.
 */
export function resetToRoute(href: Href) {
  if (router.canDismiss()) {
    router.dismissAll();
  }
  router.replace(href);
}

export function resetToDashboardHome() {
  resetToRoute(`/(main)/${MAIN_ROUTES.DASHBOARD}/(home)` as Href);
  // Home is up (after splash / login) — open a held "Book Again" link, if any
  openPendingBookingLink();
  // An invite link was just opened while signed in → one-time notice
  openPendingInviteNotice();
  // A shared offer link (/offers/{id}) waiting for home
  openPendingOfferLink();
  // An email /open?type=… link (e.g. Buy More Credits) waiting for home
  openPendingOpenLink();
  // A business page link (getfreshpass.com/{slug}) waiting for home
  openPendingBusinessLink();
  // A share link (getfreshpass.com/s/{code}) waiting for home
  openPendingShareLink();
  // A reel link (getfreshpass.com/r/{id}) waiting for home
  openPendingReelLink();
  // An affiliate link (getfreshpass.com/a/{code}) waiting for home / sign-in
  openPendingAffiliateLink();
}

/** Profile tab → a Business Management screen, so back returns to Profile. */
export function openBusinessSettingsScreen(screen: string, stepMs = 5) {
  router.push("/(main)/dashboard/(account)" as Href);
  setTimeout(() => {
    router.push(
      `/(main)/dashboard/(account)/(businessProfileSettings)/${screen}` as Href,
    );
  }, stepMs);
}
