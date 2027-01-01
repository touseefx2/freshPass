import axios, {
  AxiosInstance,
  AxiosRequestConfig,
  AxiosResponse,
  AxiosError,
  InternalAxiosRequestConfig,
} from "axios";
import NetInfo from "@react-native-community/netinfo";
import { persistor, store } from "@/src/state/store";
import { setTokens, resetUser } from "@/src/state/slices/userSlice";
import {
  clearGeneral,
  setActionLoader,
  setAiChatDataConsentAccepted,
  setAiHairTryOnConsentAccepted,
  setAiVoiceDataConsentAccepted,
  setGoldTapped,
  setIsFirstShowTryOn,
  setIsVisitFirst,
  setRegisterEmail,
  setSavedPassword,
} from "@/src/state/slices/generalSlice";
import { resetCompleteProfile } from "../state/slices/completeProfileSlice";
import { Alert, Platform } from "react-native";
import { router } from "expo-router";
import { MAIN_ROUTES } from "../constant/routes";
import Logger from "./logger";
import i18n from "i18next";
import { businessEndpoints } from "./endpoints";
import { resetCategories } from "../state/slices/categoriesSlice";
import { resetBusiness } from "../state/slices/bsnsSlice";
import { resetChat } from "../state/slices/chatSlice";
import { clearInventory } from "../state/slices/inventorySlice";
import { clearMarketCart } from "../state/slices/marketCartSlice";
import {
  isAppointmentWriteUrl,
  notifyAppointmentsChanged,
} from "./appointmentChangeEvents";
// Get base URL from environment
const BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || "";

// Get guest token from environment
const getGuestToken = (): string | null => {
  return process.env.EXPO_PUBLIC_AUTH_TOKEN || null;
};

// Create axios instance
const apiClient: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 120000, // 2 minutes (120 seconds)
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

// Flag to prevent multiple simultaneous refresh token requests
let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value?: any) => void;
  reject: (error?: any) => void;
}> = [];

// Prevent concurrent/recursive logout (e.g. multiple 401s, or logout API itself returning 401)
let isLoggingOut = false;

// Track all pending API requests for cancellation
const pendingRequests = new Set<AbortController>();

// Callback for handling session expiration (401 errors)
let onSessionExpired: (() => void) | null = null;

/**
 * Set callback to handle session expiration
 * This will be called when a 401 error occurs
 */
export const setSessionExpiredHandler = (callback: () => void) => {
  onSessionExpired = callback;
};

// Callback for showing toast notifications
let onShowToast:
  | ((
      title: string,
      message: string,
      type: "success" | "error" | "warning" | "info",
    ) => void)
  | null = null;

/**
 * Set callback to handle toast notifications
 * This will be called when we need to show toast messages
 */
export const setToastHandler = (
  callback: (
    title: string,
    message: string,
    type: "success" | "error" | "warning" | "info",
  ) => void,
) => {
  onShowToast = callback;
};

/** Toast from outside React (services); no-op until the handler is mounted */
export const showToast = (
  title: string,
  message: string,
  type: "success" | "error" | "warning" | "info",
) => {
  onShowToast?.(title, message, type);
};

/**
 * Check internet connectivity using NetInfo
 * Returns true if internet is available, false otherwise
 * Note: This is a best-effort check. For local network requests, we're more lenient.
 * NetInfo often returns isConnected: null (unknown) on iOS Simulator — treat that
 * as online and let axios surface real network failures.
 */
export const checkInternetConnection = async (): Promise<boolean> => {
  try {
    if (Platform.OS === "web") {
      // For web, check navigator.onLine
      return navigator.onLine;
    }

    // Fetch network state
    const state = await NetInfo.fetch();

    // Only block when NetInfo is explicitly offline.
    // null/undefined (unknown) and true must allow the request — blocking on
    // null caused false "No internet connection" errors on simulator/device.
    if (state.isConnected === false) {
      return false;
    }

    return true;
  } catch (error) {
    Logger.error("Error checking internet connection:", error);
    // On error, allow the request to proceed - let axios handle network errors
    return true;
  }
};

// Process queued requests after token refresh
const processQueue = (
  error: AxiosError | null,
  token: string | null = null,
) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

/**
 * Get access token from Redux userSlice (login only, never the guest token)
 */
export const getAccessToken = (): string | null => {
  try {
    const state = store.getState();
    return state.user?.accessToken || null;
  } catch (error) {
    Logger.error("❌ Failed to get access token:", error);
    return null;
  }
};

/**
 * Get refresh token from Redux userSlice
 */
const getRefreshToken = (): string | null => {
  try {
    const state = store.getState();
    return state.user?.refreshToken || null;
  } catch (error) {
    Logger.error("❌ Failed to get refresh token:", error);
    return null;
  }
};

/**
 * Refresh access token using refresh token
 */
const refreshAccessToken = async (): Promise<string | null> => {
  try {
    const refreshToken = getRefreshToken();
    if (!refreshToken) {
      throw new Error("No refresh token available");
    }

    // Determine which refresh endpoint to use based on current context
    // You may need to adjust this based on your API structure
    const refreshEndpoint = `${BASE_URL}/auth/refresh`;

    const response = await axios.post(refreshEndpoint, {
      refreshToken,
    });

    const { accessToken, refreshToken: newRefreshToken } = response.data;

    if (accessToken) {
      // Update tokens in Redux
      store.dispatch(
        setTokens({
          accessToken: accessToken,
          refreshToken: newRefreshToken || undefined,
        }),
      );
      return accessToken;
    }

    throw new Error("Invalid refresh token response");
  } catch (error) {
    Logger.error("❌ Failed to refresh token:", error);
    handleLogout();
    throw error;
  }
};

/**
 * Cancel all pending API requests
 */
const cancelAllPendingRequests = () => {
  pendingRequests.forEach((controller) => {
    try {
      controller.abort();
    } catch (error) {
      Logger.error("Error aborting request:", error);
    }
  });
  pendingRequests.clear();
};

/**
 * True when a request was aborted/canceled (logout, navigation, etc.).
 * Callers should skip banners and error UI for these.
 */
export const isRequestCanceled = (error: any): boolean => {
  if (!error) return false;
  const message = String(error.message ?? "").toLowerCase();
  return (
    axios.isCancel(error) ||
    error.code === "ERR_CANCELED" ||
    error.name === "CanceledError" ||
    error.name === "AbortError" ||
    message === "canceled" ||
    message === "cancelled"
  );
};

/**
 * Create and track an AbortController for a request
 */
const createAbortController = (): AbortController => {
  const controller = new AbortController();
  pendingRequests.add(controller);
  return controller;
};

/**
 * Remove AbortController from tracking when request completes
 */
const removeAbortController = (controller: AbortController) => {
  pendingRequests.delete(controller);
};

/**
 * Handle logout - optionally call API to revoke token and clear Expo push token, then clear Redux state and persisted cache.
 * For guest users, skips the API and only clears state and navigates to role/sign-in screen.
 * Shows general action loader until API completes; only clears state and navigates on API success.
 *
 * @param options.skipApi - when true, skips calling the backend logout endpoint even for non-guest users.
 *   Use this for session expiry / deleted user (401) — the token is already invalid, so calling
 *   logout would itself 401 and re-enter this handler, leaving ActionLoader stuck forever.
 */
const handleLogout = async (options?: { skipApi?: boolean }) => {
  if (isLoggingOut) {
    return;
  }
  isLoggingOut = true;

  try {
    // Stop in-flight home/dashboard requests so their section loaders don't keep spinning
    cancelAllPendingRequests();

    const isGuest = store.getState().user.isGuest;

    if (!isGuest && !options?.skipApi) {
      try {
        store.dispatch(setActionLoader(true));
        const response = await apiClient.post(businessEndpoints.logout);
        if (response.status !== 200) {
        }
      } catch (err) {
        Logger.error("Logout API failed", err);
      } finally {
        store.dispatch(setActionLoader(false));
      }
    } else {
      // Session-expiry / skipApi path: ensure any leftover ActionLoader is dismissed
      store.dispatch(setActionLoader(false));
    }

    // Fields intentionally kept across logout (skipped in clearGeneral) — snapshot
    // before purge so we can re-persist them after storage is wiped.
    const {
      registerEmail,
      savedPassword,
      isVisitFirst,
      isFirstShowTryOn,
      aiHairTryOnConsentAccepted,
      aiChatDataConsentAccepted,
      aiVoiceDataConsentAccepted,
      goldTapped,
    } = store.getState().general;

    // Clear Redux state (in-memory)
    store.dispatch(resetCompleteProfile());
    store.dispatch(clearGeneral());
    store.dispatch(resetCategories());
    store.dispatch(resetBusiness());
    store.dispatch(resetChat());
    store.dispatch(clearInventory());
    store.dispatch(clearMarketCart());
    store.dispatch(resetUser());
    // Rank answer is cached outside Redux; never show it to the next account
    try {
      const { clearRankCache } = await import("./rankService");
      clearRankCache();
    } catch (err) {
      Logger.warn("Rank cache clear failed:", err);
    }
    // Share links belong to the account that made them
    try {
      const { clearShareLinkCache } = await import("./shareLinkService");
      clearShareLinkCache();
    } catch (err) {
      Logger.warn("Share link cache clear failed:", err);
    }
    // Next login must re-register the device push token
    try {
      const { clearLastSentExpoPushToken } = await import("./pushTokenService");
      await clearLastSentExpoPushToken();
    } catch (err) {
      Logger.error("Logout: clear last push token failed", err);
    }
    // Purge persisted cache so rehydration doesn't restore old user/general data
    try {
      await persistor.purge();
    } catch (err) {
      Logger.error("Logout: persistor.purge failed", err);
    }

    // Re-apply preserved general fields so redux-persist writes them again.
    // Reset to defaults first so Immer sees a real change (same-value dispatch
    // would skip and leave storage empty after purge).
    store.dispatch(setIsVisitFirst(true));
    store.dispatch(setIsFirstShowTryOn(false));
    store.dispatch(setSavedPassword(null));
    store.dispatch(setAiHairTryOnConsentAccepted(false));
    store.dispatch(setAiChatDataConsentAccepted(false));
    store.dispatch(setAiVoiceDataConsentAccepted(false));
    if (registerEmail != null) {
      store.dispatch(setRegisterEmail(""));
    }

    store.dispatch(setIsVisitFirst(isVisitFirst));
    store.dispatch(setIsFirstShowTryOn(isFirstShowTryOn));
    store.dispatch(setSavedPassword(savedPassword));
    store.dispatch(
      setAiHairTryOnConsentAccepted(aiHairTryOnConsentAccepted),
    );
    store.dispatch(setAiChatDataConsentAccepted(aiChatDataConsentAccepted));
    store.dispatch(
      setAiVoiceDataConsentAccepted(aiVoiceDataConsentAccepted),
    );
    if (registerEmail != null) {
      store.dispatch(setRegisterEmail(registerEmail));
    }
    // Gold buttons already tapped stay quiet on the next login (new object,
    // so redux-persist writes it again after the purge)
    store.dispatch(setGoldTapped({ ...(goldTapped ?? {}) }));

    try {
      await persistor.flush();
    } catch (err) {
      Logger.error("Logout: persistor.flush failed", err);
    }

    router.replace(`/(main)/${MAIN_ROUTES.ROLE}`);
  } finally {
    isLoggingOut = false;
  }
};

/**
 * Server message when a call was refused with 403 `account_suspended`
 * (FreshPass moderation), else null. Works on axios errors and on the errors
 * ApiService rethrows (`status` + `data`).
 */
export const getAccountSuspendedMessage = (error: any): string | null => {
  const status = error?.status ?? error?.response?.status;
  const body = error?.data ?? error?.response?.data;
  if (status !== 403 || body?.data?.error_code !== "account_suspended") {
    return null;
  }
  return (
    body?.message ||
    body?.error ||
    i18n.t("apiSvcAccountSuspendedMsg")
  );
};

/**
 * Account suspended (403 elsewhere, or the `account_suspended` push tapped while
 * still signed in): sign out like a dead token, then show why on the sign-in screen.
 */
export const signOutSuspendedAccount = async (message?: string) => {
  await handleLogout({ skipApi: true });
  Alert.alert(
    i18n.isInitialized ? i18n.t("accountSuspendedTitle") : "Account suspended",
    message || i18n.t("apiSvcAccountSuspendedMsg"),
  );
};

/**
 * `staff_removed` tapped while this device still holds the old staff session:
 * the server already revoked every token, so sign out without calling the API.
 */
export const signOutRemovedStaff = async () => {
  await handleLogout({ skipApi: true });
};

/**
 * Get readable error message from API response
 */
const getErrorMessage = (error: AxiosError): string => {
  // Handle network errors
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return i18n.t("apiSvcErrTimeout");
    }
    if (error.message === "Network Error") {
      return i18n.t("apiSvcErrNetwork");
    }
    return i18n.t("apiSvcErrCannotConnect");
  }

  const { status, data } = error.response;

  // Handle specific status codes
  switch (status) {
    case 400:
      return (
        (data as any)?.message ||
        (data as any)?.error ||
        i18n.t("apiSvcErrInvalidRequest")
      );
    case 401:
      return i18n.t("apiSvcErrUnauthorizedLogin");
    case 403:
      // Prefer the server's reason, e.g. "You can only change reels you created."
      return (
        (data as any)?.message ||
        i18n.t("apiSvcErrNoPermission")
      );
    case 404:
      return i18n.t("apiSvcErrNotFound");
    case 409:
      return (
        (data as any)?.message ||
        (data as any)?.error ||
        i18n.t("apiSvcErrRestartApp")
      );
    case 422:
      return (
        (data as any)?.message ||
        (data as any)?.error ||
        i18n.t("apiSvcErrValidation")
      );
    case 429:
      return i18n.t("apiSvcErrTooManyRequests");
    case 500:
      return i18n.t("apiSvcErrServer");
    case 502:
      return i18n.t("apiSvcErrBadGateway");
    case 503:
      return i18n.t("apiSvcErrUnavailable");
    default:
      return (
        (data as any)?.message ||
        (data as any)?.error ||
        i18n.t("apiSvcErrStatus", { status })
      );
  }
};

/** Same token every API call uses: user's login token, else the guest token. */
export const getApiBearerToken = (): string | null =>
  getAccessToken() || getGuestToken();

/** Main FreshPass API base URL (no trailing slash). */
export const API_BASE_URL = BASE_URL.endsWith("/")
  ? BASE_URL.slice(0, -1)
  : BASE_URL;

// Request interceptor - Add access token or guest token to headers
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    try {
      // Only add token if Authorization header is not already set (for guest calls)
      if (!config.headers?.Authorization) {
        const accessToken = getAccessToken();
        if (accessToken && config.headers) {
          // Use access token if available
          config.headers.Authorization = `Bearer ${accessToken}`;
        } else {
          // Fallback to guest token if no access token
          const guestToken = getGuestToken();
          if (guestToken && config.headers) {
            config.headers.Authorization = `Bearer ${guestToken}`;
          }
        }
      }
    } catch (error) {
      Logger.error("❌ Failed to add token to request:", error);
    }
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  },
);

// Response interceptor - Handle errors and token refresh
apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    // Handle 401 Unauthorized - Session expired / user deleted / invalid token
    if (error.response?.status === 401) {
      const requestUrl = originalRequest?.url || "";
      const isLogoutRequest = requestUrl.includes(businessEndpoints.logout);

      // Already logging out, or logout endpoint itself returned 401 — don't recurse
      if (!isLoggingOut && !isLogoutRequest) {
        // skipApi: token is dead; calling /api/logout would 401 again and hang ActionLoader
        await handleLogout({ skipApi: true });

        if (onSessionExpired) {
          onSessionExpired();
        }
      }

      const sessionError = new Error(i18n.t("apiSvcErrSessionExpired"));
      (sessionError as any).status = 401;
      (sessionError as any).isSessionExpired = true;
      return Promise.reject(sessionError);
    }

    // 403 account_suspended: the server already deleted every token. Sign-in
    // calls show the message on their own screen; anywhere else it's a 401
    // with the server's message (no /api/logout — it would only 401).
    const suspendedMessage = getAccountSuspendedMessage({
      status: error.response?.status,
      data: error.response?.data,
    });
    if (suspendedMessage) {
      const requestUrl = originalRequest?.url || "";
      const isSignInRequest =
        requestUrl.includes(businessEndpoints.login) ||
        requestUrl.includes(businessEndpoints.socialLogin);
      if (!isSignInRequest && !isLoggingOut) {
        await signOutSuspendedAccount(suspendedMessage);
      }
      const suspendedError = new Error(suspendedMessage);
      (suspendedError as any).status = 403;
      (suspendedError as any).data = error.response?.data;
      (suspendedError as any).isAccountSuspended = true;
      return Promise.reject(suspendedError);
    }

    // Handle 401 Unauthorized - Try to refresh token (COMMENTED OUT)
    // if (error.response?.status === 401 && !originalRequest._retry) {
    //   if (isRefreshing) {
    //     // If already refreshing, queue this request
    //     return new Promise((resolve, reject) => {
    //       failedQueue.push({ resolve, reject });
    //     })
    //       .then((token) => {
    //         if (originalRequest.headers && token) {
    //           originalRequest.headers.Authorization = `Bearer ${token}`;
    //         }
    //         return apiClient(originalRequest);
    //       })
    //       .catch((err) => {
    //         return Promise.reject(err);
    //       });
    //   }

    //   originalRequest._retry = true;
    //   isRefreshing = true;

    //   try {
    //     const newToken = await refreshAccessToken();
    //     processQueue(null, newToken);

    //     if (originalRequest.headers && newToken) {
    //       originalRequest.headers.Authorization = `Bearer ${newToken}`;
    //     }

    //     return apiClient(originalRequest);
    //   } catch (refreshError) {
    //     processQueue(refreshError as AxiosError, null);
    //     await handleLogout();
    //     return Promise.reject(refreshError);
    //   } finally {
    //     isRefreshing = false;
    //   }
    // }

    // Aborted/canceled on logout or navigation — silent, never show timeout banner
    if (isRequestCanceled(error)) {
      return Promise.reject(error);
    }

    // Real request timeouts only (do not treat every no-response error as timeout —
    // that falsely flagged aborted home/explore calls after guest Sign In)
    const errorMessageLower = error.message?.toLowerCase() ?? "";
    const isTimeout =
      error.code === "ECONNABORTED" || errorMessageLower.includes("timeout");

    if (isTimeout && onShowToast) {
      onShowToast(
        i18n.t("apiSvcRequestTimeoutTitle"),
        i18n.t("apiSvcRequestTimeoutMsg"),
        "error",
      );
    }

    // For other errors, return readable error message. Own-business refusals
    // (403, and the booking 422) get one translated message on every screen.
    const errorCode = (error.response?.data as any)?.data?.error_code;
    const errorMessage =
      errorCode === "own_business" && i18n.isInitialized
        ? i18n.t("ownBusinessBlockedMessage")
        : getErrorMessage(error);
    const customError = new Error(errorMessage);
    (customError as any).status = error.response?.status;
    (customError as any).data = error.response?.data;

    return Promise.reject(customError);
  },
);

/**
 * Helper functions for API logging
 */
const getFullUrl = (route: string): string => {
  // Remove trailing slash from BASE_URL and leading slash from route if needed
  const baseUrl = BASE_URL.endsWith("/") ? BASE_URL.slice(0, -1) : BASE_URL;
  const cleanRoute = route.startsWith("/") ? route : `/${route}`;
  return `${baseUrl}${cleanRoute}`;
};

const logApiRequest = (
  method: string,
  route: string,
  body?: any,
  config?: AxiosRequestConfig,
) => {
  if (__DEV__) {
    const fullUrl = getFullUrl(route);
    const accessToken = getAccessToken();
    const authHeader = config?.headers?.Authorization;
    const logData: any = {
      url: fullUrl,
      route: route,
      baseURL: BASE_URL,
      accessToken: accessToken ?? null,
      authorization:
        authHeader ??
        (accessToken
          ? `Bearer ${accessToken}`
          : getGuestToken()
            ? `Bearer ${getGuestToken()}`
            : null),
    };

    if (body !== undefined) {
      logData.body = body;
    }
    if (config) {
      logData.config = config;
    }

    Logger.log(`🚀 API ${method} Request:`, JSON.stringify(logData));
  }
};

const logApiResponse = (
  method: string,
  url: string,
  route: string,
  status: number,
  data: any,
) => {
  if (__DEV__) {
    const fullUrl = getFullUrl(route);
    Logger.log(`✅ API ${method} Response:`, {
      url: fullUrl,
      status: status,
      data: JSON.stringify(data),
    });
  }
};

const logApiError = (
  method: string,
  url: string,
  route: string,
  error: any,
) => {
  if (__DEV__) {
    const fullUrl = getFullUrl(route);
    Logger.error(`❌ API ${method} Error:`, {
      url: fullUrl,
      error: error.message,
      status: error.response?.status,
      data: error.response?.data,
    });
  }
};

/**
 * API Service Class
 * Provides unified methods for all API calls
 */
export class ApiService {
  /**
   * GET request
   */
  static async get<T = any>(
    url: string,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    logApiRequest("GET", url, undefined, config);

    const abortController = createAbortController();
    const requestConfig = {
      ...config,
      signal: abortController.signal,
    };

    try {
      const response = await apiClient.get<T>(url, requestConfig);
      logApiResponse("GET", url, url, response.status, response.data);
      removeAbortController(abortController);
      return response.data;
    } catch (error: any) {
      removeAbortController(abortController);
      // Don't log error if request was aborted
      if (error.name !== "AbortError" && error.code !== "ERR_CANCELED") {
        logApiError("GET", url, url, error);
      }
      throw error;
    }
  }

  /**
   * POST request
   */
  static async post<T = any>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    logApiRequest("POST", url, data, config);

    const abortController = createAbortController();
    const requestConfig = {
      ...config,
      signal: abortController.signal,
    };

    // Check internet connection before making POST request
    const hasInternet = await checkInternetConnection();
    if (!hasInternet) {
      removeAbortController(abortController);
      const error = new Error(i18n.t("apiSvcErrNoInternet"));
      (error as any).isNoInternet = true;

      // Show toast for no internet connection
      if (onShowToast) {
        onShowToast(
          i18n.t("noInternetConnection"),
          i18n.t("pleaseCheckInternetConnection"),
          "error",
        );
      }

      logApiError("POST", url, url, error);
      throw error;
    }

    try {
      const response = await apiClient.post<T>(url, data, requestConfig);
      logApiResponse("POST", url, url, response.status, response.data);
      removeAbortController(abortController);
      if (isAppointmentWriteUrl(url)) notifyAppointmentsChanged();
      return response.data;
    } catch (error: any) {
      removeAbortController(abortController);
      // Don't log error if request was aborted
      if (error.name !== "AbortError" && error.code !== "ERR_CANCELED") {
        logApiError("POST", url, url, error);
      }
      throw error;
    }
  }

  /**
   * PUT request
   */
  static async put<T = any>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    logApiRequest("PUT", url, data, config);

    const abortController = createAbortController();
    const requestConfig = {
      ...config,
      signal: abortController.signal,
    };

    try {
      const response = await apiClient.put<T>(url, data, requestConfig);
      logApiResponse("PUT", url, url, response.status, response.data);
      removeAbortController(abortController);
      if (isAppointmentWriteUrl(url)) notifyAppointmentsChanged();
      return response.data;
    } catch (error: any) {
      removeAbortController(abortController);
      // Don't log error if request was aborted
      if (error.name !== "AbortError" && error.code !== "ERR_CANCELED") {
        logApiError("PUT", url, url, error);
      }
      throw error;
    }
  }

  /**
   * PATCH request
   */
  static async patch<T = any>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    logApiRequest("PATCH", url, data, config);

    const abortController = createAbortController();
    const requestConfig = {
      ...config,
      signal: abortController.signal,
    };

    try {
      const response = await apiClient.patch<T>(url, data, requestConfig);
      logApiResponse("PATCH", url, url, response.status, response.data);
      removeAbortController(abortController);
      if (isAppointmentWriteUrl(url)) notifyAppointmentsChanged();
      return response.data;
    } catch (error: any) {
      removeAbortController(abortController);
      // Don't log error if request was aborted
      if (error.name !== "AbortError" && error.code !== "ERR_CANCELED") {
        logApiError("PATCH", url, url, error);
      }
      throw error;
    }
  }

  /**
   * DELETE request
   */
  static async delete<T = any>(
    url: string,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    logApiRequest("DELETE", url, undefined, config);

    const abortController = createAbortController();
    const requestConfig = {
      ...config,
      signal: abortController.signal,
    };

    try {
      const response = await apiClient.delete<T>(url, requestConfig);
      logApiResponse("DELETE", url, url, response.status, response.data);
      removeAbortController(abortController);
      if (isAppointmentWriteUrl(url)) notifyAppointmentsChanged();
      return response.data;
    } catch (error: any) {
      removeAbortController(abortController);
      // Don't log error if request was aborted
      if (error.name !== "AbortError" && error.code !== "ERR_CANCELED") {
        logApiError("DELETE", url, url, error);
      }
      throw error;
    }
  }

  /**
   * Logout user (only clears tokens)
   * For complete logout with Redux reset, use performLogout from logoutService
   */
  static async logout(): Promise<void> {
    await handleLogout();
  }

  /**
   * Logout user locally without calling the backend logout API.
   * Useful after irreversible actions like account deletion where the server
   * has already invalidated the session.
   */
  static async logoutWithoutApi(): Promise<void> {
    await handleLogout({ skipApi: true });
  }
}

// Export the axios instance for advanced usage if needed
export default apiClient;
