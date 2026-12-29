import React, { useEffect } from "react";
import { AppState } from "react-native";
import { useNavigation, useRouter } from "expo-router";
import { useAppSelector } from "@/src/hooks/hooks";
import { handleNotificationPermission } from "@/src/services/notificationPermissionService";
import {
  APP_REVIEW_PROMPT_DELAY_MS,
  maybeAskForAppReview,
} from "@/src/services/appReviewPromptService";
import { MAIN_ROUTES } from "@/src/constant/routes";
import { resetToRoute } from "@/src/utils/navigation";
import HomeScreen from "@/src/components/dashboard/home";
import HomeClientScreen from "@/src/components/dashboard/homeClient";

export default function Home() {
  const router = useRouter();
  const navigation = useNavigation();
  const userRole = useAppSelector((state) => state.user.userRole);
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const accessToken = useAppSelector((state) => state.user.accessToken);

  // Guard against stale/partially-restored local storage (e.g. an accessToken
  // surviving a reinstall/update without a matching userRole). Without this,
  // the screen below would fall through to the business HomeScreen and spin
  // on an infinite loader forever since it only fetches data for business/staff.
  const isValidRole =
    userRole === "business" || userRole === "customer" || userRole === "staff";
  const hasStaleSession = !!accessToken && !isValidRole && !isGuest;

  useEffect(() => {
    if (hasStaleSession) {
      resetToRoute(`/(main)/${MAIN_ROUTES.ROLE}` as any);
    }
  }, [hasStaleSession]);

  useEffect(() => {
    if (accessToken) {
      getNotificationPermission();
    }
  }, []);

  // Rate FreshPass popup: customers only (owners / staff in customer mode too),
  // and only while home is the screen on top. Waits for our Enable Location
  // popup, the mode switch menu and any phone permission dialog to close, then
  // the delay starts again
  const otherPopupOpen = useAppSelector(
    (state) =>
      state.general.locationPromptVisible ||
      state.general.modeSwitchModalVisible,
  );
  useEffect(() => {
    if (userRole !== "customer" || isGuest || !accessToken) return;
    if (otherPopupOpen) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startOrStop = (appState: string) => {
      clearTimeout(timer);
      if (appState !== "active") return;
      timer = setTimeout(() => {
        void maybeAskForAppReview(() => active && navigation.isFocused());
      }, APP_REVIEW_PROMPT_DELAY_MS);
    };
    startOrStop(AppState.currentState);
    const sub = AppState.addEventListener("change", startOrStop);
    return () => {
      active = false;
      clearTimeout(timer);
      sub.remove();
    };
  }, [userRole, isGuest, accessToken, otherPopupOpen, navigation]);

  const getNotificationPermission = async () => {
    const granted = await handleNotificationPermission();
  };

  if (hasStaleSession) {
    return null;
  }

  if (userRole === "customer" || isGuest) {
    return <HomeClientScreen />;
  }

  return <HomeScreen />;
}
