import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import Logger from "@/src/services/logger";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { fetchNotificationUnreadCount } from "../state/thunks/notificationThunks";
import { useAppDispatch, useAppSelector } from "../hooks/hooks";
import { useTranslation } from "react-i18next";
import {
  isStaffRemovedNotification,
  navigateFromPushNotification,
  openSignInAfterStaffRemoval,
  withPushNotificationType,
} from "@/src/services/notificationNavigation";
import { syncExpoPushTokenToBackend } from "@/src/services/pushTokenService";
import { getActiveChatUserId } from "@/src/services/activeChatTracker";
import { notifyAppointmentsChanged } from "@/src/services/appointmentChangeEvents";
import { notifyBusinessOrdersChanged } from "@/src/services/orderService";
import { emitAffiliateSignal } from "@/src/services/affiliateService";

// Pushes that can change an appointment's status (see notificationNavigation)
const APPOINTMENT_PUSH_TYPES = [
  "appointment",
  "appointment_outcomes",
  "appointment_checkout",
];

/**
 * Configure how notifications are presented when app is in foreground,
 * and handle when a notification is received or tapped.
 * Mounted at app root so push notifications work across the app.
 */
export default function ExpoNotificationHandler() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const accessToken = useAppSelector((state) => state.user.accessToken);
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const userRole = useAppSelector((state) => state.user.userRole);
  // Read inside the listener without re-subscribing on every mode switch
  const isBusinessModeRef = useRef(false);
  isBusinessModeRef.current = userRole === "business";
  const { showBanner } = useNotificationContext();
  const { t } = useTranslation();
  const responseListenerRef = useRef<Notifications.EventSubscription | null>(
    null,
  );
  const receivedListenerRef = useRef<Notifications.EventSubscription | null>(
    null,
  );
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  // Keep Expo push token registered while signed in (login alone is not enough —
  // reinstall / new build clears it and nothing put it back until next login).
  useEffect(() => {
    if (!accessToken || isGuest) {
      return;
    }

    void syncExpoPushTokenToBackend({ force: true });

    const onAppStateChange = (nextState: AppStateStatus) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextState === "active"
      ) {
        // Re-sync if Expo handed a new token, or after user enabled permission in Settings
        void syncExpoPushTokenToBackend();
      }
      appStateRef.current = nextState;
    };

    const subscription = AppState.addEventListener("change", onAppStateChange);
    return () => subscription.remove();
  }, [accessToken, isGuest]);

  useEffect(() => {
    // Show notification when app is in foreground (banner + sound),
    // but suppress chat message notifications when already viewing that chat
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        const data = notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        if (data?.type === "message") {
          const senderId = String(data.model_id ?? data.sender_id ?? "");
          if (senderId && senderId === getActiveChatUserId()) {
            return {
              shouldPlaySound: false,
              shouldSetBadge: false,
              shouldShowBanner: false,
              shouldShowList: false,
              shouldAnimate: false,
            };
          }
        }
        return {
          shouldPlaySound: true,
          shouldSetBadge: true,
          shouldShowBanner: true,
          shouldShowList: true,
          shouldAnimate: true,
        };
      },
    });

    // Fired when notification is received while app is open
    receivedListenerRef.current = Notifications.addNotificationReceivedListener(
      (notification) => {
        Logger.log(
          "------>Notification received:",
          notification.request.content,
        );

        if (!accessToken) return;

        // Notification tab badge only — chat badge/list refresh via socket (users.{id}).
        dispatch(fetchNotificationUnreadCount());
        // New / cancelled / completed booking → open appointment lists reload
        const pushType = (
          notification.request.content.data as { type?: unknown } | undefined
        )?.type;
        if (
          typeof pushType === "string" &&
          APPOINTMENT_PUSH_TYPES.includes(pushType)
        ) {
          notifyAppointmentsChanged();
        }
        // New paid order / refund → home + Business Management Orders badge.
        // Return policy seller pushes come as type "order" (business mode).
        if (
          pushType === "business_order" ||
          (pushType === "order" && isBusinessModeRef.current)
        ) {
          notifyBusinessOrdersChanged();
        }
        // Affiliate push (application answered, commission, payout) → open
        // promotions / dashboard / payouts screens reload
        if (pushType === "affiliate") {
          const pushData = notification.request.content.data as
            | { subType?: unknown; sub_type?: unknown }
            | undefined;
          const subType = pushData?.subType ?? pushData?.sub_type;
          emitAffiliateSignal(
            typeof subType === "string" &&
              subType.startsWith("affiliate_application_")
              ? "applicationReviewed"
              : "payoutAccountChanged",
          );
        }
      },
    );

    // Cold start (killed app) is handled in app/index.tsx after splash navigation.

    // Fired when user taps on notification (app in background or foreground).
    // Killed-app cold start is handled in app/index.tsx via pendingNotificationNavigation.
    responseListenerRef.current =
      Notifications.addNotificationResponseReceivedListener((response) => {
        // Moderation pushes have no `type` — filled in from subType
        const data = withPushNotificationType(
          response.notification.request.content.data as
            | Record<string, unknown>
            | undefined,
        );
        Logger.log(
          "------>Notification tapped (background/foreground), data:",
          data,
        );
        if (accessToken) {
          void navigateFromPushNotification(router, data, {
            onModeSwitched: (mode) =>
              showBanner(
                mode === "customer"
                  ? t("modeSwitchedCustomerTitle")
                  : t("modeSwitchedBusinessTitle"),
                t("modeSwitchBackHint"),
                "info",
                2500,
              ),
          });
        } else if (isStaffRemovedNotification(data)) {
          // Removed from a team: already signed out — sign in, then business setup
          openSignInAfterStaffRemoval(router);
        }
      });

    return () => {
      if (receivedListenerRef.current) {
        receivedListenerRef.current.remove();
        receivedListenerRef.current = null;
      }
      if (responseListenerRef.current) {
        responseListenerRef.current.remove();
        responseListenerRef.current = null;
      }
    };
  }, [showBanner, router, accessToken, dispatch, t]);

  return null;
}
