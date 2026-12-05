import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  StackActions,
  useIsFocused,
  useNavigation,
  useRoute,
} from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import StackHeader from "@/src/components/StackHeader";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { useSignedIn } from "@/src/components/affiliate/affiliateParts";
import { fetchRank, getCachedRank } from "@/src/services/rankService";
import Logger from "@/src/services/logger";

const DASHBOARD_PATH = "/(main)/affiliate";

/**
 * QA Fix 07 (client): while live affiliate commerce is off
 * (`affiliate_commerce_enabled` not true) no affiliate money / link screen
 * may open. The dashboard already shows "Product Promotion – Coming Soon";
 * this gate covers the screens opened straight from a notification or link
 * (Tracking Link, My Promotions, Commissions, Payouts, Products, Apply) by
 * replacing them with the dashboard. The child screen only mounts (and calls
 * the affiliate endpoints) once the switch is known to be on.
 */
export default function AffiliateCommerceGate({
  title,
  insideAffiliateStack = true,
  children,
}: {
  /** Header title while the switch is being checked */
  title: string;
  /** false for screens outside app/(main)/affiliate (memberReels/post) */
  insideAffiliateStack?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const navigation = useNavigation();
  const route = useRoute();
  const isFocused = useIsFocused();
  const signedIn = useSignedIn();
  // Switch is off: leave, but only while this screen is the focused one, so
  // a screen pushed on top is never the one replaced
  const [blocked, setBlocked] = useState(false);
  const [allowed, setAllowed] = useState<boolean>(
    () => getCachedRank()?.affiliate_commerce_enabled === true,
  );

  useEffect(() => {
    // Signed-out: the screen shows its own sign-in state
    if (!signedIn) return;
    let active = true;
    fetchRank()
      .then((rank) => {
        if (!active) return;
        if (rank.affiliate_commerce_enabled === true) setAllowed(true);
        else setBlocked(true);
      })
      .catch((err) => {
        if (!active) return;
        Logger.warn("Affiliate gate: rank failed:", err);
        // No answer: trust a cached "on", else let the dashboard (with its
        // own error + Retry) decide
        if (getCachedRank()?.affiliate_commerce_enabled === true) setAllowed(true);
        else setBlocked(true);
      });
    return () => {
      active = false;
    };
  }, [signedIn]);

  useEffect(() => {
    if (!blocked || !isFocused) return;
    setBlocked(false);
    if (!insideAffiliateStack) {
      router.replace(DASHBOARD_PATH as any);
      return;
    }
    const state = navigation.getState();
    if (!state) {
      router.replace(DASHBOARD_PATH as any);
      return;
    }
    const index = state.routes.findIndex((r) => r.key === route.key);
    if (index > 0 && state.routes[index - 1]?.name === "index") {
      // Coming Soon dashboard is right below: go back to it (no second copy)
      navigation.goBack();
    } else {
      // Swap only this screen for the dashboard
      navigation.dispatch({
        ...StackActions.replace("index"),
        source: route.key,
        target: state.key,
      });
    }
  }, [blocked, isFocused, insideAffiliateStack, navigation, route.key, router]);

  if (!signedIn || allowed) return <>{children}</>;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StackHeader title={title} />
      <ClassStateView loading message={t("loading")} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
