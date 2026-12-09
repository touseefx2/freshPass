import React, {
  useMemo,
  useCallback,
  useState,
  useEffect,
  useRef,
} from "react";
import { useFocusEffect, useRouter } from "expo-router";
import {
  StyleSheet,
  View,
  ScrollView,
  StatusBar,
  RefreshControl,
  AppState,
} from "react-native";
import LottieView from "lottie-react-native";
import { useTheme, useAppDispatch, useAppSelector } from "@/src/hooks/hooks";
import { useStore } from "react-redux";
import type { RootState } from "@/src/state/store";
import {
  pickUserModeDetails,
  type UserModeDetailsFields,
} from "@/src/services/userModeService";
import { useTranslation } from "react-i18next";
import { Theme } from "@/src/theme/colors";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import SummaryStats from "./components/SummaryStats";
import AppointmentsSection from "./components/AppointmentsSection";
import type { AwaitingOutcomeAppointment } from "./components/AwaitingOutcomeSection";
import WorkHistory from "./components/WorkHistory";
import BusinessHomeContent from "./business/BusinessHomeContent";
import StaffHomeContent from "./business/StaffHomeContent";
import DashboardHeader from "../../DashboardHeader";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import RetryButton from "@/src/components/retryButton";
import {
  setUserDetails,
  setBusinessStatus,
  UserRole,
  BusinessStatus,
} from "@/src/state/slices/userSlice";
import {
  ApiService,
  checkInternetConnection,
  isRequestCanceled,
} from "@/src/services/api";
import type { UserAffiliationFields } from "@/src/types/affiliation";
import Logger from "@/src/services/logger";
import { subscribeToAppointmentChanges } from "@/src/services/appointmentChangeEvents";
import {
  consumeAwaitingOutcomeScroll,
  subscribeToAwaitingOutcomeScroll,
} from "@/src/services/homeScrollRequest";
import {
  userEndpoints,
  dashboardEndpoints,
  appointmentsEndpoints,
  chatEndpoints,
} from "@/src/services/endpoints";
import { fetchUserStatus } from "@/src/state/thunks/businessThunks";
import { fetchNotificationUnreadCount } from "@/src/state/thunks/notificationThunks";
import { Appointment } from "@/src/components/appointmentDetail";
import {
  setTotalUnreadChat,
} from "@/src/state/slices/userSlice";
import { IMAGES } from "@/src/constant/images";
import { parseDateOfBirth } from "@/src/constant/functions";

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    line: {
      width: "100%",
      height: 1,
      backgroundColor: theme.borderLight,
    },
    scrollContent: {
      paddingVertical: moderateHeightScale(15),
    },
    businessScrollContent: {
      paddingTop: moderateHeightScale(15),
      paddingBottom: moderateHeightScale(36),
    },
    statsContainer: {
      paddingHorizontal: moderateWidthScale(20),
    },
    appointmentsContainer: {
      paddingHorizontal: moderateWidthScale(20),
    },
    staffWorkHistory: {
      marginTop: moderateHeightScale(24),
    },
    workHistoryContainer: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(15),
    },
    loaderContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: theme.background,
    },
    lottieLoader: {
      width: moderateWidthScale(350),
      height: moderateWidthScale(350),
    },
  });

interface DashboardStatsData {
  monthly_revenue?: number;
  appointments: {
    completed: number;
    upcoming: number;
    cancelled?: number;
  };
  rating?: {
    overall_rating: number;
  };
}

export default function HomeScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const store = useStore<RootState>();
  const { showBanner } = useNotificationContext();
  const userRole = useAppSelector((state) => state.user.userRole) as UserRole;
  const businessStatus = useAppSelector((state) => state.user.businessStatus);
  const isLoading = useAppSelector((state) => state.user.businessStatusLoading);
  const apiError = useAppSelector((state) => state.user.businessStatusError);

  const [dashboardStats, setDashboardStats] =
    useState<DashboardStatsData | null>(null);
  const [appointmentsData, setAppointmentsData] = useState<
    Appointment[] | null
  >(null);
  const [appointmentsTotalCount, setAppointmentsTotalCount] = useState(0);
  const [workHistoryData, setWorkHistoryData] = useState<Appointment[] | null>(
    null,
  );
  const [workHistoryTotalCount, setWorkHistoryTotalCount] = useState(0);
  const [awaitingOutcomeData, setAwaitingOutcomeData] = useState<
    AwaitingOutcomeAppointment[] | null
  >(null);
  const [awaitingOutcomeLoading, setAwaitingOutcomeLoading] = useState(false);
  const [awaitingOutcomeCount, setAwaitingOutcomeCount] = useState(0);
  const [awaitingOutcomeError, setAwaitingOutcomeError] = useState(false);
  // appointment_outcomes push tap → scroll to "Needs your attention" once loaded
  const [scrollToAwaitingOutcome, setScrollToAwaitingOutcome] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const scrollContentRef = useRef<View>(null);
  const awaitingOutcomeRef = useRef<View>(null);
  // Bumped on pull-to-refresh so "Payments to confirm" reloads too.
  const [paymentsRefreshKey, setPaymentsRefreshKey] = useState(0);
  // Business home: bumped after a good status fetch (focus, pull, retry) so the
  // period sections reload; 0 = status not loaded yet.
  const [businessHomeRefreshKey, setBusinessHomeRefreshKey] = useState(0);
  const isBusinessHome = userRole === "business";
  // Popup asks to finish onboarding; nothing to load behind it yet
  const businessOnboardingIncomplete =
    isBusinessHome && businessStatus?.onboarding_completed === false;
  // Staff get the same period dashboard, scoped to their own work
  const isStaffHome = userRole === "staff";
  const [refreshing, setRefreshing] = useState(false);

  const handleFetchUserStatus = async (): Promise<boolean> => {
    try {
      await dispatch(fetchUserStatus({ showError: true })).unwrap();
      // Server says this account is in customer mode — Home swaps to the client
      // screen, so skip the business-only calls below.
      if (store.getState().user.active_mode === "customer") return false;
      // Business not set up yet: the onboarding popup covers Home, and the
      // business calls would only fail (403) or return the wrong data.
      const { userRole: role, businessStatus: status } = store.getState().user;
      if (role === "business" && status?.onboarding_completed === false) {
        return false;
      }
      return true;
    } catch (error: any) {
      if (isRequestCanceled(error)) return false;
      showBanner(
        t("apiFailed"),
        error || t("failedToFetchBusinessStatus"),
        "error",
        2500,
      );
      return false; // Failed
    }
  };

  const handleFetchUserDetails = async () => {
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
          business: {
            id: number;
            title: string;
          };
          ai_quota?: number;
          date_of_birth: string | null;
        } & UserAffiliationFields &
          UserModeDetailsFields;
      }>(userEndpoints.details);

      if (response.success && response.data) {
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
            dateOfBirth: response.data.date_of_birth
              ? parseDateOfBirth(response.data.date_of_birth)
              : null,
            ...pickUserModeDetails(response.data),
          }),
        );
      }
    } catch (error: any) {}
  };

  const handleFetchChatUnreadCount = async () => {
    try {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: {
          unread_count: number;
        };
      }>(chatEndpoints.unreadCount);

      if (response.success && response.data) {
        dispatch(setTotalUnreadChat(response.data.unread_count));
      }
    } catch (error: any) {
      // Silent fail - no banner or console
    }
  };

  const handleFetchDashboardStats = async () => {
    try {
      // Role-based endpoint - same endpoint but backend handles role
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: DashboardStatsData;
      }>(dashboardEndpoints.stats());

      if (response.success && response.data) {
        setDashboardStats(response.data);
      }
    } catch (error: any) {
      if (isRequestCanceled(error)) return;
      showBanner(
        t("apiFailed"),
        error?.message || t("failedToFetchDashboardStats"),
        "error",
        2500,
      );
    }
  };

  const handleFetchAppointments = async () => {
    try {
      // Role-based appointment fetching
      let params: {
        status?: string;
        per_page: number;
        direction: string;
        staff_id?: number;
      } = {
        status: "scheduled",
        per_page: 10,
        direction: "desc",
      };

      // For staff role, fetch appointments assigned to this staff
      if (userRole === "staff") {
        // Backend should filter by current staff user automatically
        params.status = "scheduled";
      }
      // For client role, fetch client's appointments
      else if (userRole === "customer") {
        params.status = "scheduled";
      }
      // For business, fetch all scheduled appointments
      else {
        params.status = "scheduled";
      }

      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: {
          data: Appointment[];
          meta: {
            current_page: number;
            per_page: number;
            total: number;
            last_page: number;
          };
        };
      }>(appointmentsEndpoints.list(params));

      if (response.success && response.data) {
        setAppointmentsData(response.data.data);
        setAppointmentsTotalCount(response.data.meta.total);
      }
    } catch (error: any) {
      if (isRequestCanceled(error)) return;
      showBanner(
        t("apiFailed"),
        error?.message || t("failedToFetchAppointments"),
        "error",
        2500,
      );
    }
  };

  const handleFetchWorkHistory = async () => {
    try {
      // Role-based work history fetching
      let params: {
        status?: string;
        per_page: number;
        direction: string;
        staff_id?: number;
      } = {
        per_page: 10,
        direction: "desc",
      };

      // For staff role, fetch completed appointments
      if (userRole === "staff") {
        params.status = "without_scheduled";
      }
      // For client role, fetch past appointments
      else if (userRole === "customer") {
        params.status = "without_scheduled";
      }
      // For business, fetch without_scheduled (past appointments)
      else {
        params.status = "without_scheduled";
      }

      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: {
          data: Appointment[];
          meta: {
            current_page: number;
            per_page: number;
            total: number;
            last_page: number;
          };
        };
      }>(appointmentsEndpoints.list(params));

      if (response.success && response.data) {
        setWorkHistoryData(response.data.data);
        setWorkHistoryTotalCount(response.data.meta.total);
      }
    } catch (error: any) {
      if (isRequestCanceled(error)) return;
      showBanner(
        t("apiFailed"),
        error?.message || t("failedToFetchWorkHistory"),
        "error",
        2500,
      );
    }
  };

  const handleFetchAwaitingOutcome = async () => {
    if (userRole !== "business" && userRole !== "staff") return;
    setAwaitingOutcomeLoading(true);
    try {
      const response = await ApiService.get<{
        success: boolean;
        message?: string;
        data: {
          data: AwaitingOutcomeAppointment[];
          count?: number;
        };
      }>(appointmentsEndpoints.awaitingOutcome({ per_page: 20, page: 1 }));

      if (response.success && response.data) {
        const list = Array.isArray(response.data.data)
          ? response.data.data
          : Array.isArray(response.data)
            ? (response.data as unknown as AwaitingOutcomeAppointment[])
            : [];
        const count = Number((response.data as any)?.count);
        setAwaitingOutcomeData(list);
        setAwaitingOutcomeCount(
          Number.isFinite(count) && count >= list.length ? count : list.length,
        );
        setAwaitingOutcomeError(false);
      } else {
        // Keep what is already shown; section shows Retry only if it has nothing
        setAwaitingOutcomeError(true);
      }
    } catch (error: any) {
      if (isRequestCanceled(error)) return;
      Logger.error("Awaiting outcome fetch error:", error);
      setAwaitingOutcomeError(true);
    } finally {
      setAwaitingOutcomeLoading(false);
    }
  };

  const handleRefresh = useCallback(async () => {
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

      await fetchInitialData();
    } catch (error: any) {
    } finally {
      setRefreshing(false);
    }
  }, []);

  const fetchInitialData = async () => {
    const statusSuccess = await handleFetchUserStatus();
    // Only proceed with other APIs if status fetch succeeded
    if (statusSuccess) {
      handleFetchUserDetails();
      dispatch(fetchNotificationUnreadCount());
      handleFetchChatUnreadCount();
      handleFetchAwaitingOutcome();
      setPaymentsRefreshKey((key) => key + 1);
      if (userRole === "business") {
        // Stats, revenue, appointments and staff load per period in BusinessHomeContent
        setBusinessHomeRefreshKey((key) => key + 1);
        return;
      }
      if (userRole === "staff") {
        // Stats, revenue and appointments load per period in StaffHomeContent
        setBusinessHomeRefreshKey((key) => key + 1);
        handleFetchWorkHistory();
        return;
      }
      handleFetchDashboardStats();
      handleFetchAppointments();
      handleFetchWorkHistory();
    }
  };

  useEffect(() => {
    const subscription = AppState.addEventListener(
      "change",
      async (nextAppState) => {
        if (nextAppState === "active") {
          Logger.log("app comes to foreground");
          // Refresh data when app comes to foreground
          handleFetchUserStatus();
          dispatch(fetchNotificationUnreadCount());
          handleFetchChatUnreadCount();
          // Pro home counts/lists: bookings made while the app was in background
          setBusinessHomeRefreshKey((key) => key + 1);
        }
      },
    );

    return () => {
      subscription.remove();
    };
  }, []);

  // New / cancelled / completed booking (push or own write) → reload pro home
  // counts + appointment list while the home screen stays open.
  useEffect(() => {
    if (userRole !== "business" && userRole !== "staff") return;
    return subscribeToAppointmentChanges(() => {
      setBusinessHomeRefreshKey((key) => key + 1);
      handleFetchAwaitingOutcome();
    });
  }, [userRole]);

  useFocusEffect(
    useCallback(() => {
      if (userRole === "business" || userRole === "staff") {
        fetchInitialData();
      }
    }, [userRole]),
  );

  const showLoadingState =
    (isLoading && !businessStatus && !apiError) ||
    (!businessStatus && !apiError);
  const showErrorState = apiError && !isLoading;

  useEffect(() => {
    const check = () => {
      if (consumeAwaitingOutcomeScroll()) setScrollToAwaitingOutcome(true);
    };
    check();
    return subscribeToAwaitingOutcomeScroll(check);
  }, []);

  useEffect(() => {
    if (
      !scrollToAwaitingOutcome ||
      showLoadingState ||
      (awaitingOutcomeData == null && !awaitingOutcomeError) ||
      awaitingOutcomeLoading
    ) {
      return;
    }
    // Let the sections above finish laying out before measuring
    const timer = setTimeout(() => {
      const section = awaitingOutcomeRef.current;
      const content = scrollContentRef.current;
      if (!section || !content) return;
      setScrollToAwaitingOutcome(false);
      section.measureLayout(content, (_x, y) => {
        scrollRef.current?.scrollTo({
          y: Math.max(0, y - moderateHeightScale(12)),
          animated: true,
        });
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [
    scrollToAwaitingOutcome,
    showLoadingState,
    awaitingOutcomeData,
    awaitingOutcomeLoading,
    awaitingOutcomeError,
  ]);

  return (
    <View style={styles.container}>
      <StatusBar
        backgroundColor={theme.darkGreen}
        barStyle="light-content"
        translucent
      />
      <DashboardHeader />
      {showLoadingState || showErrorState ? (
        <View style={styles.loaderContainer}>
          {showErrorState ? (
            <RetryButton onPress={fetchInitialData} loading={isLoading} />
          ) : (
            <LottieView
              source={IMAGES.plusLoader}
              autoPlay
              loop
              style={styles.lottieLoader}
            />
          )}
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={
            isBusinessHome || isStaffHome
              ? styles.businessScrollContent
              : styles.scrollContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
        >
          <View ref={scrollContentRef}>
            {isBusinessHome ? (
              businessOnboardingIncomplete ? null : (
                <BusinessHomeContent
                  refreshKey={businessHomeRefreshKey}
                  awaitingOutcomeData={awaitingOutcomeData}
                  awaitingOutcomeLoading={awaitingOutcomeLoading}
                  awaitingOutcomeCount={awaitingOutcomeCount}
                  awaitingOutcomeError={awaitingOutcomeError}
                  onRefreshAwaitingOutcome={handleFetchAwaitingOutcome}
                  awaitingOutcomeRef={awaitingOutcomeRef}
                  paymentsRefreshKey={paymentsRefreshKey}
                  onError={(message) =>
                    showBanner(
                      t("apiFailed"),
                      message || t("failedToFetchDashboardStats"),
                      "error",
                      2500,
                  )
                }
              />
              )
            ) : isStaffHome ? (
              <>
                <StaffHomeContent
                  refreshKey={businessHomeRefreshKey}
                  awaitingOutcomeData={awaitingOutcomeData}
                  awaitingOutcomeLoading={awaitingOutcomeLoading}
                awaitingOutcomeCount={awaitingOutcomeCount}
                awaitingOutcomeError={awaitingOutcomeError}
                  onRefreshAwaitingOutcome={handleFetchAwaitingOutcome}
                  awaitingOutcomeRef={awaitingOutcomeRef}
                  paymentsRefreshKey={paymentsRefreshKey}
                  onError={(message) =>
                    showBanner(
                      t("apiFailed"),
                      message || t("failedToFetchDashboardStats"),
                      "error",
                      2500,
                    )
                  }
                />
                <View style={styles.staffWorkHistory}>
                  <View style={styles.line} />
                  <View style={styles.workHistoryContainer}>
                    <WorkHistory
                      data={workHistoryData}
                      totalCount={workHistoryTotalCount}
                      callApi={handleFetchWorkHistory}
                      onSeeAll={() =>
                        router.push({
                          pathname:
                            "/(main)/homeMyAppointments" as any,
                          params: { status: "all" },
                        })
                      }
                    />
                  </View>
                </View>
              </>
            ) : (
              <>
                {/* Summary Statistics */}
                <View style={styles.statsContainer}>
                  <SummaryStats
                    callApi={handleFetchDashboardStats}
                    data={dashboardStats}
                  />
                </View>

                <View style={styles.appointmentsContainer}>
                  <AppointmentsSection
                    data={appointmentsData}
                    totalCount={appointmentsTotalCount}
                    callApi={handleFetchAppointments}
                  />
                </View>

                <View style={styles.line} />

                {/* Work History - All roles */}
                <View style={styles.workHistoryContainer}>
                  <WorkHistory
                    data={workHistoryData}
                    totalCount={workHistoryTotalCount}
                    callApi={handleFetchWorkHistory}
                  />
                </View>
              </>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
