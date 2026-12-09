import React, { useMemo, useState, useRef, useCallback } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  StyleSheet,
  Text,
  View,
  SectionList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StatusBar,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from "react-native";
import { useTheme, useAppDispatch, useAppSelector } from "@/src/hooks/hooks";
import { useTranslation } from "react-i18next";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
  heightScale,
} from "@/src/theme/dimensions";
import DashboardHeader from "@/src/components/DashboardHeader";
import { useRouter } from "expo-router";
import {
  NotificationBellOutlineIcon,
  ProposalDocumentIcon,
  MessageBubbleOutlineIcon,
  WalletIcon,
  DollarCheckIcon,
  StarIcon,
  CircleTickIcon,
  SubscriptionTicketIcon,
  CalendarIcon,
} from "@/assets/icons";
import { ApiService, checkInternetConnection } from "@/src/services/api";
import { notificationsEndpoints } from "@/src/services/endpoints";
import { Skeleton } from "@/src/components/skeletons";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { useFocusEffect } from "expo-router";
import { fetchNotificationUnreadCount } from "@/src/state/thunks/notificationThunks";
import { navigateFromNotificationData } from "@/src/services/notificationNavigation";
import { getNotificationMode } from "@/src/services/userModeService";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import StackHeader from "@/src/components/StackHeader";
import EmptyState from "@/src/components/emptyState";
import { useSafeAreaInsets } from "react-native-safe-area-context";

dayjs.extend(relativeTime);

type NotificationIconType =
  | "notification"
  | "proposal"
  | "message"
  | "payment"
  | "tip"
  | "review"
  | "completed"
  | "subscription"
  | "schedule"
  | "affiliation"
  | "rank"
  | "shared_reel"
  | "challenge"
  | "affiliate";

type NotificationItem = {
  id: string;
  title: string;
  description: string;
  timeLabel: string;
  icon: NotificationIconType;
  isRead: boolean;
  highlight?: string;
  createdAt: string; // full ISO datetime e.g. "2024-01-17T09:30:00Z"
  apiId: number; // API notification ID for marking as read
  type?: string | null;
  sub_type?: string | null;
  model_id?: number | null;
  data?: Record<string, unknown> | null;
  sender?: {
    id: number;
    name?: string;
    profile_image_url?: string | null;
  } | null;
};

/**
 * Reel notifications carry category_name / all_categories / is_freshy in
 * `data` (missing on older rows). Server category names are shown as-is.
 */
function getReelTags(data: NotificationItem["data"]): {
  isFreshy: boolean;
  category: string | null;
  allCategories: boolean;
} {
  const isFreshy = data?.is_freshy === true;
  const allCategories = data?.all_categories === true;
  const name =
    typeof data?.category_name === "string" ? data.category_name.trim() : "";
  return { isFreshy, category: name || null, allCategories };
}

type NotificationSection = {
  title: string;
  data: NotificationItem[];
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      flex: 1,
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(20),
    },
    listContent: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(20),
    },
    list: {
      flex: 1,
    },
    sectionHeaderContainer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: moderateHeightScale(12),
    },
    sectionHeader: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    markAllAsReadText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      textDecorationLine: "underline",
      textDecorationColor: theme.lightGreen,
    },
    markAllAsReadContainer: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    sectionContainer: {
      marginBottom: moderateHeightScale(24),
    },
    notificationRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      paddingVertical: moderateHeightScale(14),
      gap: moderateWidthScale(12),
    },
    iconRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
    },
    leftTimelineDotContainer: {
      width: moderateWidthScale(10),
    },
    timelineOuterDot: {
      width: moderateWidthScale(8),
      height: moderateWidthScale(8),
      borderRadius: moderateWidthScale(8 / 2),
      borderWidth: 2.2,
      borderColor: theme.orangeBrown,
      alignItems: "center",
      justifyContent: "center",
    },
    iconContainer: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(40 / 2),
      alignItems: "center",
      justifyContent: "center",
    },
    unreadIconContainer: {
      backgroundColor: theme.orangeBrown30,
    },
    readIconContainer: {
      backgroundColor: theme.lightGreen13,
    },
    contentContainer: {
      flex: 1,
    },
    rowHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: moderateHeightScale(4),
    },
    notificationTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      flexShrink: 1,
      marginRight: moderateWidthScale(8),
    },
    timeText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
      flexShrink: 0,
    },
    freshyIconContainer: {
      borderWidth: 1.5,
      borderColor: theme.goldBorder,
    },
    tagRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: moderateWidthScale(6),
      marginTop: moderateHeightScale(8),
    },
    tag: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      maxWidth: "100%",
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(3),
      borderRadius: moderateWidthScale(999),
    },
    freshyTag: {
      backgroundColor: theme.goldBorder,
    },
    categoryTag: {
      backgroundColor: theme.lightGreen13,
    },
    freshyTagText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    categoryTagText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      flexShrink: 1,
    },
    messageText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    messageHighlight: {
      fontFamily: fonts.fontMedium,
    },
    loadingFooter: {
      paddingVertical: moderateHeightScale(20),
      alignItems: "center",
      justifyContent: "center",
    },
    emptyStateContainer: {
      flexGrow: 1,
      justifyContent: "center",
    },
    screenTitle: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginHorizontal: moderateWidthScale(20),
      marginBottom: moderateHeightScale(12),
    },
    guestContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(20),
    },
    guestContent: {
      alignItems: "center",
      width: "100%",
      maxWidth: widthScale(340),
    },
    guestIconContainer: {
      width: widthScale(70),
      height: heightScale(70),
      borderRadius: widthScale(70 / 2),
      backgroundColor: theme.orangeBrown30,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: moderateHeightScale(20),
    },
    guestTitle: {
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.text,
      textAlign: "center",
      marginBottom: moderateHeightScale(16),
    },
    guestMessage: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.text,
      textAlign: "center",
      lineHeight: moderateHeightScale(24),
      marginBottom: moderateHeightScale(32),
      paddingHorizontal: moderateWidthScale(8),
    },
    buttonContainer: {
      width: "100%",
      marginBottom: moderateHeightScale(20),
    },
  });

type ApiNotification = {
  id: number;
  user_id: number;
  type?: string | null;
  sub_type?: string | null;
  model_id?: number | null;
  data?: Record<string, unknown> | null;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
  updated_at: string;
  sender?: {
    id: number;
    name?: string;
    email?: string;
    profile_image_url?: string | null;
  } | null;
};

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const dispatch = useAppDispatch();
  const router = useRouter();
  const userRole = useAppSelector((state) => state.user.userRole);
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const accessToken = useAppSelector((state) => state.user.accessToken);
  // Same race as chat: after guest Sign In, logout clears isGuest before
  // navigation finishes — calling with only the env guest token 401s.
  const canFetchNotifications = !isGuest && Boolean(accessToken);
  // Business/Staff: only the active mode's notifications (+ legacy ones without a mode)
  // Selector returns a primitive ("business" | "customer" | undefined), so
  // unrelated user-slice updates don't re-render this screen.
  const notificationMode = useAppSelector((state) =>
    getNotificationMode(state.user),
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [markAllAsReadLoading, setMarkAllAsReadLoading] = useState(false);
  const loadingMoreRef = useRef(false);
  const currentPageRef = useRef(1);
  const totalPagesRef = useRef(1);
  const hasScrolledRef = useRef(false);

  // Determine the icon from sub_type where one exists, since titles are copy
  // the backend is free to reword.
  const getIconType = (
    subType: string | null,
    type: string | null,
    title: string,
  ): NotificationIconType => {
    switch (subType) {
      case "payment_request":
        return "payment";
      case "tip_request":
        return "tip";
      case "review_request":
        return "review";
      case "appointment_completed":
        return "completed";
      case "subscription_usage":
        return "subscription";
      case "appointment_scheduled":
      case "appointment_rescheduled":
      case "appointment_cancelled":
      case "appointment_cancelled_refunded":
        return "schedule";
      case "appointment_reminder":
        return "notification";
      case "appointment_checkout_failed":
        return "payment";
      // Master Classes
      case "class_enrollment_confirmed":
      case "class_rescheduled":
      case "class_reminder":
      case "master_class_listing_ending":
      case "master_class_listing_ended":
        return "schedule";
      case "class_cancelled":
      case "class_enrollment_refunded":
      case "master_class_refund_failed":
        return "payment";
      case "master_class_published":
      case "master_class_new_enrollment":
        return "completed";
      // Invite a Pro reward added to the balance
      case "invite_reward_earned":
        return "tip";
    }

    if (type === "message") {
      return "message";
    }
    if (type === "affiliation") {
      return "affiliation";
    }
    if (type === "rank") {
      return "rank";
    }
    if (type === "shared_reel") {
      return "shared_reel";
    }
    if (type === "challenge") {
      return "challenge";
    }
    if (type === "affiliate") {
      return "affiliate";
    }
    if (type === "update_location") {
      return "schedule";
    }
    // Proposals carry no sub_type, so the title is still the only signal.
    if (title.toLowerCase().includes("proposal")) {
      return "proposal";
    }
    return "notification";
  };

  // Format time label
  const formatTimeLabel = (createdAt: string): string => {
    const now = dayjs();
    const created = dayjs(createdAt);
    const diffInMinutes = now.diff(created, "minute");
    const diffInHours = now.diff(created, "hour");
    const diffInDays = now.diff(created, "day");

    if (diffInMinutes < 60) {
      return t("notifListMinAgo", { count: diffInMinutes });
    } else if (diffInHours < 24) {
      return t("notifListHrAgo", { count: diffInHours });
    } else if (diffInDays < 7) {
      return t("jobDaysAgo", { count: diffInDays });
    } else {
      // US format: MM/DD/YYYY
      return created.format("MM/DD/YYYY");
    }
  };

  // Map API notification to NotificationItem
  const mapApiNotification = (apiNotif: ApiNotification): NotificationItem => {
    // The sub type may arrive at the root or nested in data, depending on how
    // the row was written.
    const subType =
      apiNotif.sub_type ??
      (typeof apiNotif.data?.subType === "string"
        ? apiNotif.data.subType
        : null) ??
      (typeof apiNotif.data?.sub_type === "string"
        ? apiNotif.data.sub_type
        : null);

    return {
      id: apiNotif.id.toString(),
      apiId: apiNotif.id,
      title: apiNotif.title,
      description: apiNotif.message,
      timeLabel: formatTimeLabel(apiNotif.created_at),
      icon: getIconType(subType, apiNotif.type ?? null, apiNotif.title),
      isRead: apiNotif.is_read,
      createdAt: apiNotif.created_at,
      type: apiNotif.type ?? null,
      sub_type: subType,
      model_id: apiNotif.model_id ?? null,
      data: apiNotif.data ?? null,
      sender: apiNotif.sender ?? null,
    };
  };

  // Fetch notifications from API
  const fetchNotifications = async (
    page: number = 1,
    append: boolean = false,
  ) => {
    if (!canFetchNotifications) {
      setLoading(false);
      setLoadingMore(false);
      loadingMoreRef.current = false;
      return;
    }

    if (append) {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    } else {
      setLoading(true);
    }

    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: {
          data: ApiNotification[];
          current_page: number;
          per_page: number;
          total: number;
          last_page: number;
        };
      }>(
        notificationsEndpoints.list({
          page,
          per_page: 16,
          mode: notificationMode,
        }),
      );

      if (response.success && response.data) {
        const mappedNotifications = response.data.data.map(mapApiNotification);
        if (append) {
          setNotifications((prev) => [...prev, ...mappedNotifications]);
        } else {
          setNotifications(mappedNotifications);
        }
        const nextPage = response.data.current_page;
        const lastPage = response.data.last_page;
        currentPageRef.current = nextPage;
        totalPagesRef.current = lastPage;
      }
    } catch (error: any) {
      showBanner(
        t("apiFailed"),
        error?.message || t("failedToFetchNotifications"),
        "error",
        2500,
      );
    } finally {
      setLoading(false);
      setLoadingMore(false);
      loadingMoreRef.current = false;
    }
  };

  // Mark notification as read
  const handleMarkAsRead = async (notificationId: number, itemId: string) => {
    if (!canFetchNotifications) {
      return;
    }
    try {
      const response = await ApiService.post<{
        success: boolean;
        message: string;
      }>(notificationsEndpoints.markAsRead(notificationId));

      if (response.success) {
        // Update local state
        setNotifications((prev) =>
          prev.map((notif) =>
            notif.id === itemId ? { ...notif, isRead: true } : notif,
          ),
        );
        // Fetch updated unread count
        dispatch(fetchNotificationUnreadCount());
      }
    } catch (error: any) {
      showBanner(
        t("apiFailed"),
        error?.message || t("failedToMarkNotificationRead"),
        "error",
        2500,
      );
    }
  };

  // Mark all notifications as read
  const handleMarkAllAsRead = async () => {
    if (!canFetchNotifications) {
      return;
    }
    setMarkAllAsReadLoading(true);
    try {
      const response = await ApiService.post<{
        success: boolean;
        message: string;
      }>(notificationsEndpoints.markAllAsRead(notificationMode));

      if (response.success) {
        fetchNotifications(1, false);
        dispatch(fetchNotificationUnreadCount());
      }
    } catch (error: any) {
      showBanner(
        t("apiFailed"),
        error?.message || t("failedToMarkAllNotificationsRead"),
        "error",
        2500,
      );
    } finally {
      setMarkAllAsReadLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (canFetchNotifications) {
        hasScrolledRef.current = false;
        currentPageRef.current = 1;
        totalPagesRef.current = 1;
        fetchNotifications(1, false);
        dispatch(fetchNotificationUnreadCount());
      } else {
        setLoading(false);
      }
    }, [canFetchNotifications, notificationMode]),
  );

  const handleRefresh = async () => {
    if (!canFetchNotifications) {
      setRefreshing(false);
      return;
    }

    setRefreshing(true);

    try {
      // Check internet connection first
      const hasInternet = await checkInternetConnection();

      if (!hasInternet) {
        showBanner(
          t("noInternetConnection"),
          t("pleaseCheckInternetConnection"),
          "error",
          2500,
        );
        setRefreshing(false);
        return;
      }

      hasScrolledRef.current = false;
      // Call both APIs in parallel
      await Promise.all([
        fetchNotifications(1, false),
        dispatch(fetchNotificationUnreadCount()),
      ]);
    } catch (error: any) {
      // Error handling is done in individual functions
    } finally {
      setRefreshing(false);
    }
  };

  const loadMore = useCallback(() => {
    if (!canFetchNotifications) {
      return;
    }
    if (loading || loadingMoreRef.current) {
      return;
    }
    if (currentPageRef.current >= totalPagesRef.current) {
      return;
    }
    if (!hasScrolledRef.current) {
      return;
    }
    fetchNotifications(currentPageRef.current + 1, true);
  }, [canFetchNotifications, loading]);

  // Android SectionList often misses onEndReached — also load near the end on scroll.
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      if (contentOffset.y > 20) {
        hasScrolledRef.current = true;
      }
      const distanceFromEnd =
        contentSize.height - layoutMeasurement.height - contentOffset.y;
      if (distanceFromEnd < moderateHeightScale(160)) {
        loadMore();
      }
    },
    [loadMore],
  );

  const sections = useMemo<NotificationSection[]>(() => {
    if (notifications.length === 0) {
      return [];
    }

    const today = new Date();

    const isSameDay = (a: Date, b: Date) =>
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate();

    const formatDateTitle = (date: Date) => {
      const yesterday = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - 1,
      );

      if (isSameDay(date, today)) {
        return t("today");
      }

      if (isSameDay(date, yesterday)) {
        return t("yesterday");
      }

      // US format: MM/DD/YYYY
      const day = `${date.getDate()}`.padStart(2, "0");
      const month = `${date.getMonth() + 1}`.padStart(2, "0");
      const year = date.getFullYear();
      return `${month}/${day}/${year}`;
    };

    // Group notifications by calendar date derived from createdAt
    const grouped = new Map<string, NotificationItem[]>();
    notifications.forEach((item) => {
      const dateObj = new Date(item.createdAt);
      const key = `${dateObj.getFullYear()}-${`${
        dateObj.getMonth() + 1
      }`.padStart(2, "0")}-${`${dateObj.getDate()}`.padStart(2, "0")}`;
      const list = grouped.get(key) ?? [];
      list.push(item);
      grouped.set(key, list);
    });

    // Sort dates descending (latest first)
    const sortedDates = Array.from(grouped.keys()).sort((a, b) =>
      a < b ? 1 : a > b ? -1 : 0,
    );

    return sortedDates.map((isoDate) => {
      // new Date("YYYY-MM-DD") is UTC midnight = the previous day in US
      // time zones, so build the local date from its parts.
      const [y, m, d] = isoDate.split("-").map(Number);
      const dateObj = new Date(y, m - 1, d);
      const items = [...(grouped.get(isoDate) ?? [])].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      return {
        title: formatDateTitle(dateObj),
        data: items,
      };
    });
  }, [notifications, t]);

  const renderIcon = (icon: NotificationIconType) => {
    switch (icon) {
      case "proposal":
        return (
          <ProposalDocumentIcon
            width={24}
            height={24}
            color={theme.darkGreen}
          />
        );
      case "message":
        return (
          <MessageBubbleOutlineIcon
            width={24}
            height={24}
            color={theme.darkGreen}
          />
        );
      case "payment":
        return <WalletIcon width={24} height={24} color={theme.darkGreen} />;
      case "tip":
        return (
          <DollarCheckIcon width={24} height={24} color={theme.darkGreen} />
        );
      case "review":
        return <StarIcon width={24} height={24} color={theme.darkGreen} />;
      case "completed":
        return (
          <CircleTickIcon width={24} height={24} color={theme.darkGreen} />
        );
      case "subscription":
        return (
          <SubscriptionTicketIcon
            width={24}
            height={24}
            color={theme.darkGreen}
          />
        );
      case "schedule":
        return <CalendarIcon width={24} height={24} color={theme.darkGreen} />;
      case "affiliation":
        return (
          <CircleTickIcon width={24} height={24} color={theme.darkGreen} />
        );
      case "rank":
        return (
          <MaterialCommunityIcons
            name="star-four-points-outline"
            size={24}
            color={theme.darkGreen}
          />
        );
      case "shared_reel":
        return (
          <MaterialCommunityIcons
            name="video-account"
            size={24}
            color={theme.darkGreen}
          />
        );
      case "challenge":
        return (
          <MaterialCommunityIcons
            name="trophy-outline"
            size={24}
            color={theme.darkGreen}
          />
        );
      case "affiliate":
        return (
          <MaterialCommunityIcons
            name="handshake-outline"
            size={24}
            color={theme.darkGreen}
          />
        );
      default:
        return (
          <NotificationBellOutlineIcon
            width={24}
            height={24}
            color={theme.darkGreen}
          />
        );
    }
  };

  const renderFooter = () => {
    if (!loadingMore) return null;
    return (
      <View style={styles.loadingFooter}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  };

  // const handleSignIn = async () => {
  //   await ApiService.logout();
  // };

  // if (isGuest) {
  //   return (
  //     <View style={styles.container}>
  //       <DashboardHeader />
  //       <Text
  //         style={[styles.screenTitle, { paddingTop: moderateHeightScale(20) }]}
  //       >
  //         Notifications
  //       </Text>
  //       <View style={styles.guestContainer}>
  //         <View style={styles.guestContent}>
  //           <View style={styles.guestIconContainer}>
  //             <Feather
  //               name="user"
  //               size={moderateWidthScale(36)}
  //               color={theme.darkGreen}
  //             />
  //           </View>

  //           <Text style={styles.guestTitle}>{t("guestMode")}</Text>

  //           <Text style={styles.guestMessage}>{t("guestModeMessage")}</Text>

  //           <View style={styles.buttonContainer}>
  //             <Button title={t("signIn")} onPress={handleSignIn} />
  //           </View>
  //         </View>
  //       </View>
  //     </View>
  //   );
  // }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      {userRole === "customer" || isGuest ? (
        <StackHeader title={t("notificationsTitle")} />
      ) : (
        <DashboardHeader />
      )}
      {loading && notifications.length === 0 ? (
        <View style={styles.content}>
          <Skeleton screenType="Notifications" styles={styles} />
        </View>
      ) : notifications.length === 0 ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.emptyStateContainer}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
        >
          <EmptyState
            icon="notifications-none"
            title={t("noNotificationsYet")}
            subtitle={t("notificationsEmptySubtitle")}
          />
        </ScrollView>
      ) : (
        <SectionList
          style={styles.list}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingBottom: insets.bottom + moderateHeightScale(40),
            },
          ]}
          sections={sections}
          showsVerticalScrollIndicator={false}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          renderSectionHeader={({ section }) => {
            const sectionIndex = sections.findIndex(
              (s) => s.title === section.title,
            );
            return (
              <View style={styles.sectionHeaderContainer}>
                <Text style={styles.sectionHeader}>{section.title}</Text>
                {sectionIndex === 0 && (
                  <TouchableOpacity
                    onPress={handleMarkAllAsRead}
                    disabled={markAllAsReadLoading}
                    activeOpacity={0.7}
                  >
                    <View style={styles.markAllAsReadContainer}>
                      {markAllAsReadLoading && (
                        <ActivityIndicator
                          size="small"
                          color={theme.darkGreen}
                        />
                      )}
                      <Text style={styles.markAllAsReadText}>
                        {t("notifListMarkAllRead")}
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
          renderItem={({ item }) => {
            const reelTags = getReelTags(item.data);
            const categoryLabel = reelTags.allCategories
              ? t("all")
              : reelTags.category;
            return (
              <TouchableOpacity
                style={styles.notificationRow}
                onPress={() => {
                  navigateFromNotificationData(
                    router,
                    {
                      ...(item.data ?? {}),
                      type: item.type,
                      sub_type: item.sub_type,
                      model_id: item.model_id,
                      sender: item.sender,
                    },
                    {
                      skipNotificationScreen: true,
                      fromInAppList: true,
                    },
                  );
                  if (!item.isRead) {
                    handleMarkAsRead(item.apiId, item.id);
                  }
                }}
                activeOpacity={0.7}
              >
                <View style={styles.iconRow}>
                  <View style={styles.leftTimelineDotContainer}>
                    {!item.isRead && <View style={styles.timelineOuterDot} />}
                  </View>
                  <View
                    style={[
                      styles.iconContainer,
                      item.isRead
                        ? styles.readIconContainer
                        : styles.unreadIconContainer,
                      reelTags.isFreshy && styles.freshyIconContainer,
                    ]}
                  >
                    {reelTags.isFreshy ? (
                      <MaterialCommunityIcons
                        name="bullhorn-outline"
                        size={22}
                        color={theme.darkGreen}
                      />
                    ) : (
                      renderIcon(item.icon)
                    )}
                  </View>
                </View>
                <View style={styles.contentContainer}>
                  <View style={styles.rowHeader}>
                    <Text style={styles.notificationTitle}>{item.title}</Text>
                    <Text style={styles.timeText}>{item.timeLabel}</Text>
                  </View>
                  <Text style={styles.messageText}>
                    {item.description}
                    {item.highlight && (
                      <Text style={styles.messageHighlight}>
                        {item.highlight}
                      </Text>
                    )}
                  </Text>
                  {reelTags.isFreshy || categoryLabel ? (
                    <View style={styles.tagRow}>
                      {reelTags.isFreshy ? (
                        <View style={[styles.tag, styles.freshyTag]}>
                          <MaterialCommunityIcons
                            name="check-decagram"
                            size={12}
                            color={theme.white}
                          />
                          <Text style={styles.freshyTagText}>
                            {t("freshySection")}
                          </Text>
                        </View>
                      ) : null}
                      {categoryLabel ? (
                        <View style={[styles.tag, styles.categoryTag]}>
                          <MaterialCommunityIcons
                            name="tag-outline"
                            size={12}
                            color={theme.darkGreen}
                          />
                          <Text
                            style={styles.categoryTagText}
                            numberOfLines={1}
                          >
                            {categoryLabel}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          }}
          ListFooterComponent={renderFooter}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
          stickySectionHeadersEnabled={false}
        />
      )}
    </View>
  );
}
