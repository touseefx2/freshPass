import { Tabs, useSegments } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { useTheme, useAppSelector, useAppDispatch } from "@/src/hooks/hooks";
import { useMemo, useEffect, useState, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Platform, StyleSheet, View, Text } from "react-native";
import { useStore } from "react-redux";
import type { RootState } from "@/src/state/store";
import { MaterialIcons } from "@expo/vector-icons";
import { Theme } from "@/src/theme/colors";
import {
  HomeIcon,
  CalendarIcon,
  ChatIcon,
  NotificationIcon,
  AccountIcon,
  ExploreIcon,
} from "@/assets/icons";
import {
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import { fontSize, fonts } from "@/src/theme/fonts";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AiChatBot from "@/src/components/AiChatBot";
import BusinessCreateMediaMenu from "@/src/components/businessCreateMediaMenu";
import {
  consumeCreateReelSheetRequest,
  hasCreateReelSheetRequest,
  subscribeToCreateReelSheet,
} from "@/src/services/createReelRequest";
import GoldFrame from "@/src/components/GoldFrame";
import { useGoldFrames } from "@/src/hooks/useGoldFrames";
import { useTileOrderSync } from "@/src/hooks/useTileOrderSync";
import { markGoldTapped } from "@/src/utils/goldFrames";
import { setUserDetails } from "@/src/state/slices/userSlice";
import {
  resetChatContacts,
  setModeSwitchModalVisible,
} from "@/src/state/slices/generalSlice";
import {
  syncModeFromServer,
  type ServerModeState,
} from "@/src/state/thunks/userModeThunks";
import { getUserMode } from "@/src/services/userModeService";
import { pickInviteRewardDetails } from "@/src/services/rewardsService";
import { resetToDashboardHome } from "@/src/utils/navigation";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { ApiService } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { userEndpoints } from "@/src/services/endpoints";
import { getEcho } from "@/src/services/echo";
import { refreshChatInbox } from "@/src/state/thunks/chatThunks";
import { parseDateOfBirth } from "@/src/constant/functions";
import type { UserAffiliationFields } from "@/src/types/affiliation";
import {
  pickUserModeDetails,
  type UserModeDetailsFields,
} from "@/src/services/userModeService";

/** Lets the jump to Home settle before the reel sheet opens */
const REEL_SHEET_OPEN_DELAY_MS = 300;

const CHAT_MESSAGE_SENT = ".message.sent";
/** Broadcast after every mode switch, on any of the user's devices */
const MODE_CHANGED = ".mode.changed";

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    tabBar: {
      backgroundColor: theme.white,
      borderTopWidth: 1,
      borderTopColor: theme.borderLight,
      paddingTop: moderateHeightScale(8),
    },
    tabBarLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      marginTop: moderateHeightScale(4),
    },
    iconContainer: {
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(6),
      borderRadius: moderateWidthScale(20),
    },
    iconBackground: {
      backgroundColor: theme.lightGreen2,
    },
    badgeContainer: {
      position: "absolute",
      top: moderateHeightScale(-2),
      right: moderateWidthScale(1),
      backgroundColor: theme.red,
      borderRadius: moderateWidthScale(8),
      minWidth: widthScale(16),
      height: widthScale(16),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(4),
      overflow: "hidden",
    },
    badgeText: {
      color: theme.white,
      fontSize: fontSize.size8,
      fontFamily: fonts.fontMedium,
      textAlign: "center",
      textAlignVertical: "center",
      includeFontPadding: false,
      lineHeight: widthScale(16),
    },
    createTabFrame: {
      marginTop: moderateHeightScale(-6),
    },
    createTabIcon: {
      width: CREATE_TAB_SIZE,
      height: CREATE_TAB_SIZE,
      borderRadius: CREATE_TAB_RADIUS,
      backgroundColor: theme.buttonBack,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 3,
      borderTopColor: theme.white,
      borderLeftColor: theme.white,
      borderRightColor: theme.orangeBrown,
      borderBottomColor: theme.orangeBrown,
    },
  });

/** One scaler for both sides keeps the + (and its gold ring) round */
const CREATE_TAB_SIZE = widthScale(44);
const CREATE_TAB_RADIUS = CREATE_TAB_SIZE / 2;

export default function DashboardLayout() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors as Theme), [colors]);
  const theme = colors as Theme;
  const insets = useSafeAreaInsets();
  const isButtonMode = Platform.OS === "android" && insets.bottom > 30;
  const tabBarHeight = isButtonMode
    ? moderateHeightScale(110)
    : moderateHeightScale(80);
  // Field selectors (not the whole user slice) so unrelated user updates
  // don't re-render the tab bar.
  const userId = useAppSelector((state) => state.user.id);
  const userAccessToken = useAppSelector((state) => state.user.accessToken);
  const segments = useSegments() as string[];
  const unreadCount = useAppSelector((state) => state.user.unreadCount);
  const totalUnreadChat = useAppSelector((state) => state.user.totalUnreadChat);
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const userRole = useAppSelector((state) => state.user.userRole);
  const isCustomer = userRole === "customer" && !isGuest;
  const isBusiness = userRole === "business";
  // Staff get the owner's tab bar: + quick menu in the center, Profile in the header
  const hasCreateTab = isBusiness || userRole === "staff";
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { showBanner } = useNotificationContext();
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  // Gold frame on + while something inside the menu isn't done yet
  const gold = useGoldFrames();
  useTileOrderSync();

  const [startAtReelPicker, setStartAtReelPicker] = useState(false);
  const isFocused = useIsFocused();
  // The sheet's plan check needs the owner's status; staff have no plan
  const reelSheetReady = useAppSelector(
    (state) =>
      state.user.userRole === "staff" ||
      (state.user.userRole === "business" && !!state.user.businessStatus),
  );

  const closeCreateMenu = useCallback(() => {
    setCreateMenuOpen(false);
    setStartAtReelPicker(false);
  }, []);
  const toggleCreateMenu = useCallback(() => {
    setStartAtReelPicker(false);
    setCreateMenuOpen((open) => !open);
  }, []);

  // Weekly reel reminder tapped → + menu opens on "Create a Reel"
  useEffect(() => {
    if (!isFocused || !reelSheetReady) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (!hasCreateReelSheetRequest()) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!consumeCreateReelSheetRequest()) return;
        setStartAtReelPicker(true);
        setCreateMenuOpen(true);
      }, REEL_SHEET_OPEN_DELAY_MS);
    };
    check();
    const unsubscribe = subscribeToCreateReelSheet(check);
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [isFocused, reelSheetReady]);

  useEffect(() => {
    if (!isCustomer) return;
    fetchUserDetails();
  }, [isCustomer, dispatch]);

  // Mode switched elsewhere (another device): follow it here too
  const applyServerMode = useCallback(
    async (server: ServerModeState) => {
      const mode = await dispatch(syncModeFromServer(server)).unwrap();
      if (!mode) return;
      dispatch(setModeSwitchModalVisible(false));
      resetToDashboardHome();
      showBanner(
        mode === "customer"
          ? t("modeSwitchedCustomerTitle")
          : t("modeSwitchedBusinessTitle"),
        t("modeChangedOnAnotherDevice"),
        "info",
        3000,
      );
    },
    [dispatch, showBanner, t],
  );
  const applyServerModeRef = useRef(applyServerMode);
  applyServerModeRef.current = applyServerMode;

  // The socket can miss `.mode.changed` while backgrounded — re-check on return
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      const { can_switch_mode, isGuest: guest, accessToken } =
        store.getState().user;
      if (!can_switch_mode || guest || !accessToken) return;
      getUserMode()
        .then((response) => {
          if (response?.success && response.data) {
            void applyServerModeRef.current({
              active_mode: response.data.active_mode,
              can_switch: response.data.can_switch,
            });
          }
        })
        .catch(() => {});
    });
    return () => subscription.remove();
  }, [store]);

  // Socket: users.{userId} for inbox updates. Only when !isGuest. Close on logout (isGuest) or unmount; keep on in background.
  useEffect(() => {
    if (isGuest || !userId || !userAccessToken) {
      if (isGuest) dispatch(resetChatContacts());
      return;
    }
    const echo = getEcho(userAccessToken);
    if (!echo) {
      Logger.log("[InboxSocket] getEcho returned null — no socket");
      return;
    }
    const channelName = `users.${userId}`;
    Logger.log("[InboxSocket] subscribe", channelName);
    const channel = echo.private(channelName);

    if (__DEV__) {
      const chAny = channel as unknown as {
        subscribed?: (cb: () => void) => void;
        error?: (cb: (err: unknown) => void) => void;
      };
      chAny.subscribed?.(() => {
        Logger.log("[InboxSocket] subscribed OK", channelName);
      });
      chAny.error?.((err) => {
        Logger.log("[InboxSocket] subscription ERROR", channelName, err);
      });
    }

    channel.listen(CHAT_MESSAGE_SENT, () => {
      dispatch(refreshChatInbox());
    });

    channel.listen(MODE_CHANGED, (payload: ServerModeState) => {
      void applyServerModeRef.current(payload ?? {});
    });

    return () => {
      channel.stopListening(CHAT_MESSAGE_SENT);
      channel.stopListening(MODE_CHANGED);
      echo.leave(channelName);
    };
  }, [isGuest, userId, userAccessToken, dispatch]);

  const fetchUserDetails = async () => {
    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: {
          name: string;
          email: string;
          phone: string | null;
          country_code: string | null;
          email_notifications: boolean | null;
          profile_image_url: string | null;
          business: { id: number; title: string };
          ai_quota?: number;
          date_of_birth: string | null;
        } & UserAffiliationFields &
          UserModeDetailsFields;
      }>(userEndpoints.details);

      if (response.success && response.data) {
        Logger.log("------>response.data ai_quota", response.data.ai_quota);
        dispatch(
          setUserDetails({
            name: response.data.name,
            email: response.data.email,
            phone: response.data.phone,
            country_code: response.data.country_code,
            email_notifications: response.data.email_notifications,
            profile_image_url: response.data.profile_image_url,
            business_id: response.data.business?.id ?? undefined,
            business_name: response.data.business?.title ?? undefined,
            working_with_business_id:
              response.data.working_with_business_id ?? null,
            working_with_business:
              response.data.working_with_business ?? null,
            working_with_business_request:
              response.data.working_with_business_request ?? null,
            ...pickUserModeDetails(response.data),
            ...pickInviteRewardDetails(response.data),
            dateOfBirth: response.data.date_of_birth
              ? parseDateOfBirth(response.data.date_of_birth)
              : null,
          }),
        );
      }
    } catch {
      // Silent fail
    }
  };

  const isUserReviewsScreen =
    Array.isArray(segments) &&
    segments.includes("(home)") &&
    segments.includes("userReviews");
  const isBusinessEarningsScreen =
    Array.isArray(segments) && segments.includes("businessEarnings");
  const isStaffDetailScreen =
    Array.isArray(segments) && segments.includes("staffDetail");
  const isAiRequestsScreen =
    Array.isArray(segments) && segments.includes("aiRequests");
  const isAiResultsScreen =
    Array.isArray(segments) && segments.includes("aiResults");
  const isAppointmentDetailScreen =
    Array.isArray(segments) &&
    segments.includes("(home)") &&
    segments.includes("appointmentDetail");
  const isCalendarAppointmentDetailScreen =
    Array.isArray(segments) &&
    segments.includes("(calendar)") &&
    segments.includes("appointmentDetail");
  const isChatBoxScreen =
    Array.isArray(segments) && segments.includes("chatBox");
  const isProfileScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("(profile)");
  const isBusinessProfileSettingsScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("(businessProfileSettings)");
  const isNotificationSettingsScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("notificationSettings");
  const isLanguageChangeScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("languageChange");
  const isCountryChangeScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("countryChange");
  const isRulesAndTermsScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("rulesAndTerms");
  const isWorkHistoryScreen =
    Array.isArray(segments) &&
    segments.includes("(home)") &&
    segments.includes("workHistory");
  const isStaffAvailabilityScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("staffAvailability");
  const isStaffWorkImagesScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("staffWorkImages");
  const isBusinessListScreen =
    Array.isArray(segments) &&
    segments.includes("(home)") &&
    segments.includes("businessList");
  const isBusinessDetailScreen =
    Array.isArray(segments) &&
    segments.includes("(home)") &&
    segments.includes("businessDetail");
  const isSubscriptionScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    (segments.includes("subscription") || segments.includes("paymentMethod"));
  const isSubscriptionCustomerScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("subscriptionCustomer");
  const isLocationScreen =
    Array.isArray(segments) &&
    segments.includes("(explore)") &&
    segments.includes("location");
  const isSearchScreen =
    Array.isArray(segments) &&
    segments.includes("(explore)") &&
    segments.includes("search");
  const isFavoritesScreen =
    Array.isArray(segments) &&
    segments.includes("(home)") &&
    segments.includes("favourite");
  const isCustomersScreen =
    Array.isArray(segments) && segments.includes("customers");
  const isFollowersScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("followers");
  const isBarberProfileScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("barberProfile");
  const isMyAppointmentsScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("myAppointments");
  const isAllAppointmentsScreen =
    Array.isArray(segments) &&
    segments.includes("(account)") &&
    segments.includes("allAppointments");
  // Check if we should hide the AI chat button and tab bar on certain screens
  const shouldHideAiChat =
    isUserReviewsScreen ||
    isBusinessEarningsScreen ||
    isStaffDetailScreen ||
    isAiRequestsScreen ||
    isAiResultsScreen ||
    isAppointmentDetailScreen ||
    isCalendarAppointmentDetailScreen ||
    isProfileScreen ||
    isRulesAndTermsScreen ||
    isNotificationSettingsScreen ||
    isLanguageChangeScreen ||
    isCountryChangeScreen ||
    isBusinessProfileSettingsScreen ||
    isChatBoxScreen ||
    isWorkHistoryScreen ||
    isStaffAvailabilityScreen ||
    isStaffWorkImagesScreen ||
    isBusinessListScreen ||
    isBusinessDetailScreen ||
    isSubscriptionScreen ||
    isSubscriptionCustomerScreen ||
    isLocationScreen ||
    isSearchScreen ||
    isFavoritesScreen ||
    isCustomersScreen ||
    isFollowersScreen ||
    isBarberProfileScreen ||
    isMyAppointmentsScreen ||
    isAllAppointmentsScreen;

  useEffect(() => {
    if (shouldHideAiChat && createMenuOpen) {
      closeCreateMenu();
    }
  }, [shouldHideAiChat, createMenuOpen, closeCreateMenu]);

  return (
    <>
      <Tabs
        initialRouteName={"(home)"}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.buttonBack,
          tabBarInactiveTintColor: theme.lightGreen,
          tabBarStyle: [
            styles.tabBar,
            {
              height: tabBarHeight,
            },
            shouldHideAiChat && { display: "none" },
          ],
          tabBarLabelStyle: styles.tabBarLabel,
          tabBarHideOnKeyboard: true,
        }}
      >
        <Tabs.Screen
          name="(home)"
          options={{
            title: t("tabHome"),
            tabBarIcon: ({ color, size, focused }) => (
              <View
                ph-label="tab_home"
                style={[styles.iconContainer, focused && styles.iconBackground]}
              >
                <HomeIcon
                  width={size}
                  height={size}
                  color={theme.darkGreen}
                  focused={focused}
                />
              </View>
            ),
          }}
        />

        <Tabs.Screen
          name="(explore)"
          options={{
            title:
              isCustomer || isGuest ? t("tabExplore") : t("tabNotification"),
            tabBarIcon: ({ color, size, focused }) => (
              <View
                ph-label={
                  isCustomer || isGuest ? "tab_explore" : "tab_notifications"
                }
                style={[styles.iconContainer, focused && styles.iconBackground]}
              >
                {isCustomer || isGuest ? (
                  <ExploreIcon
                    width={size}
                    height={size}
                    color={theme.darkGreen}
                    focused={focused}
                  />
                ) : (
                  <>
                    <NotificationIcon
                      width={size}
                      height={size}
                      color={theme.darkGreen}
                      focused={focused}
                    />

                    {unreadCount > 0 && (
                      <View
                        style={[
                          styles.badgeContainer,
                          {
                            top: moderateHeightScale(1),
                            right: moderateWidthScale(5),
                          },
                        ]}
                      >
                        <Text style={styles.badgeText}>
                          {unreadCount > 9 ? "9+" : unreadCount.toString()}
                        </Text>
                      </View>
                    )}
                  </>
                )}
              </View>
            ),
          }}
        />

        <Tabs.Screen
          name="(create)"
          options={{
            href: hasCreateTab ? undefined : null,
            title: "",
            tabBarLabel: () => null,
            // Tabs draws the icon twice (focused copy hidden); this tab is
            // never focused, so only the visible copy carries the gold glow.
            // With the menu open the glow moves to the menu (client sample).
            tabBarIcon: ({ focused }) => (
              <GoldFrame
                framed={!focused && gold.plusFramed && !createMenuOpen}
                radius={CREATE_TAB_RADIUS}
                borderWidth={3}
                tone="gold"
                style={styles.createTabFrame}
              >
                <View ph-label="tab_create" style={styles.createTabIcon}>
                  <MaterialIcons
                    name={createMenuOpen ? "close" : "add"}
                    size={moderateWidthScale(28)}
                    color={theme.buttonText}
                  />
                </View>
              </GoldFrame>
            ),
          }}
          listeners={{
            tabPress: (e) => {
              e.preventDefault();
              if (!hasCreateTab) return;
              // First tap ends the + glow (client 11-06)
              markGoldTapped("plus");
              toggleCreateMenu();
            },
          }}
        />

        <Tabs.Screen
          name="(calendar)"
          options={{
            title:
              isCustomer || isGuest ? t("tabAppointments") : t("tabCalendar"),
            tabBarIcon: ({ color, size, focused }) => (
              <View
                ph-label="tab_calendar"
                style={[styles.iconContainer, focused && styles.iconBackground]}
              >
                <CalendarIcon
                  width={size}
                  height={size}
                  color={theme.darkGreen}
                  focused={focused}
                />
              </View>
            ),
          }}
        />

        <Tabs.Screen
          name="(chat)"
          options={{
            title: t("tabChat"),
            tabBarIcon: ({ color, size, focused }) => (
              <View
                ph-label="tab_chat"
                style={[styles.iconContainer, focused && styles.iconBackground]}
              >
                <ChatIcon
                  width={size}
                  height={size}
                  color={theme.darkGreen}
                  focused={focused}
                />
                {totalUnreadChat > 0 && (
                  <View style={styles.badgeContainer}>
                    <Text style={styles.badgeText}>
                      {totalUnreadChat > 9 ? "9+" : totalUnreadChat.toString()}
                    </Text>
                  </View>
                )}
              </View>
            ),
          }}
        />

        <Tabs.Screen
          name="(account)"
          options={{
            href: hasCreateTab ? null : undefined,
            title: t("tabProfile"),
            tabBarIcon: ({ color, size, focused }) => (
              <View
                ph-label="tab_profile"
                style={[styles.iconContainer, focused && styles.iconBackground]}
              >
                <AccountIcon
                  width={size}
                  height={size}
                  color={theme.darkGreen}
                  focused={focused}
                />
              </View>
            ),
          }}
        />
      </Tabs>
      {hasCreateTab && (
        <BusinessCreateMediaMenu
          visible={createMenuOpen}
          onClose={closeCreateMenu}
          tabBarHeight={tabBarHeight}
          startAtReelPicker={startAtReelPicker}
        />
      )}
      {/* Floating AI ChatBot Button */}
      {!shouldHideAiChat && <AiChatBot />}
    </>
  );
}
