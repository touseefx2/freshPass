import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { fetchRank, getCachedRank } from "@/src/services/rankService";
import { useAppSelector } from "@/src/hooks/hooks";
import Logger from "@/src/services/logger";

/**
 * Pro side of the affiliate commerce switch (`affiliate_commerce_enabled` on
 * GET /api/rank). Off → hide the Affiliate Applications tile and the product
 * affiliate settings (the server refuses them with 403 anyway). Re-read each
 * time the screen gains focus, so turning it on needs no app update.
 */
export function useAffiliateCommerceEnabled(): boolean {
  const signedIn = useAppSelector(
    (state) => !!state.user.accessToken && !state.user.isGuest,
  );
  const [enabled, setEnabled] = useState<boolean>(
    () => getCachedRank()?.affiliate_commerce_enabled === true,
  );

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) return;
      let active = true;
      fetchRank()
        .then((rank) => {
          if (active) setEnabled(rank.affiliate_commerce_enabled === true);
        })
        .catch((err) => {
          // Keep the last known value on a failed check
          Logger.warn("Affiliate switch check failed:", err);
        });
      return () => {
        active = false;
      };
    }, [signedIn]),
  );

  return signedIn && enabled;
}
