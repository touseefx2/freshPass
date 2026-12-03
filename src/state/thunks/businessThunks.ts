import { createAsyncThunk } from "@reduxjs/toolkit";
import i18n from "i18next";
import { AppDispatch, RootState } from "../store";
import {
  setActiveMode,
  setBusinessStatus,
  setBusinessStatusLoading,
  setBusinessStatusError,
  setUserDetails,
} from "../slices/userSlice";
import { ApiService } from "@/src/services/api";
import {
  businessEndpoints,
  userEndpoints,
} from "@/src/services/endpoints";
import { BusinessStatus, deriveHasAddStaff, DEFAULT_OWNER_AS_STAFF, normalizeOwnerAsStaff } from "../slices/userSlice";
import type { SetupProgress } from "../slices/userSlice";
import { syncGoldTaps, withRecentGoldMarks } from "@/src/utils/goldFrames";
import { canApplyServerMode } from "@/src/services/userModeService";

interface fetchUserStatusOptions {
  showError?: boolean;
}

export const fetchUserStatus = createAsyncThunk<
  BusinessStatus | null,
  fetchUserStatusOptions | undefined,
  { dispatch: AppDispatch; state: RootState }
>("user/status", async (options, { dispatch, rejectWithValue, getState }) => {
  const { showError = true } = options || {};

  dispatch(setBusinessStatusLoading(true));
  dispatch(setBusinessStatusError(false));
  const requestStartedAt = Date.now();

  /**
   * Business/Staff in customer mode get a slim status ({ user_role, active_mode, active }).
   * Never store it as business status — it has no onboarding fields and would trip
   * the onboarding gate. Sync the mode instead (e.g. switched on another device).
   */
  const handleCustomerModeStatus = (data?: { active_mode?: string | null }) => {
    if (data?.active_mode !== "customer") return false;
    if (canApplyServerMode()) {
      dispatch(setActiveMode("customer"));
    }
    return true;
  };

  try {
    const state = getState();
    const userRole = state.user.userRole;

    // For staff users, response structure is different
    if (userRole === "staff") {
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: {
          business: {
            id: number;
            title: string;
          };
          active: boolean;
          active_mode?: string | null;
          is_paused?: boolean;
          setup_progress?: SetupProgress | null;
        };
        active: boolean;
      }>(userEndpoints.status);

      if (handleCustomerModeStatus(response?.data)) {
        return null;
      }

      if (response.success && response.data) {
        const businessStatusData: BusinessStatus = {
          onboarding_completed: false,
          current_step: null,
          next_step: null,
          business_category: null,
          stripe_onboarding_status: "",
          stripe_onboarding_link: null,
          has_seen_stripe_connect_congrats: true,
          has_subscription: false,
          subscription_status: "",
          subscription_plan_name: null,
          subscription_is_single: false,
          hasAddStaff: false,
          active: response.data.active ?? response?.active ?? false,
          business_id: response.data.business?.id,
          business_name: response.data.business?.title,
          working_with_business_id: null,
          working_with_business: null,
          working_with_business_request: null,
          owner_as_staff: DEFAULT_OWNER_AS_STAFF,
          is_paused: response.data.is_paused === true,
          setup_progress: withRecentGoldMarks(
            response.data.setup_progress,
            requestStartedAt,
          ),
        };
        dispatch(setBusinessStatus(businessStatusData));
        syncGoldTaps(response.data.setup_progress);
        dispatch(setBusinessStatusError(false));

        // Set business_id and business_name in user state
        if (response.data.business?.id && response.data.business?.title) {
          dispatch(
            setUserDetails({
              business_id: response.data.business.id,
              business_name: response.data.business.title,
            }),
          );
        }

        return businessStatusData;
      }
      return null;
    } else if (userRole === "business") {
      // For business users, use existing structure
      const response = await ApiService.get<{
        success: boolean;
        message: string;
        data: Omit<BusinessStatus, "hasAddStaff"> & {
          active_mode?: string | null;
        };
      }>(userEndpoints.status);

      if (handleCustomerModeStatus(response?.data)) {
        return null;
      }

      // No onboarding field = slim (customer-mode) status that slipped past the
      // check above, e.g. mid mode switch. Storing it would flash the
      // "Complete Your Onboarding" popup until the next status call.
      if (typeof response?.data?.onboarding_completed !== "boolean") {
        return null;
      }

      if (response.success && response.data) {
        // Ensure active field exists, default to false if not provided
        const businessStatusData = {
          ...response.data,
          active: response.data.active ?? false,
          has_seen_stripe_connect_congrats:
            response.data.has_seen_stripe_connect_congrats === true,
          owner_as_staff: normalizeOwnerAsStaff(response.data.owner_as_staff),
          setup_progress: withRecentGoldMarks(
            response.data.setup_progress,
            requestStartedAt,
          ),
        };

        dispatch(setBusinessStatus(businessStatusData));
        syncGoldTaps(response.data.setup_progress);
        dispatch(setBusinessStatusError(false));

        // Set business_id and business_name in user state
        if (response.data.business_id && response.data.business_name) {
          dispatch(
            setUserDetails({
              business_id: response.data.business_id,
              business_name: response.data.business_name,
              working_with_business_id:
                response.data.working_with_business_id ?? null,
              working_with_business:
                response.data.working_with_business ?? null,
              working_with_business_request:
                response.data.working_with_business_request ?? null,
            }),
          );
        }

        const subscription_plan_name =
          businessStatusData.subscription_plan_name ?? null;
        const subscription_is_single =
          businessStatusData.subscription_is_single ?? false;

        return {
          ...businessStatusData,
          subscription_plan_name,
          subscription_is_single,
          hasAddStaff: deriveHasAddStaff(
            businessStatusData.subscription_status,
            subscription_is_single,
          ),
          owner_as_staff: businessStatusData.owner_as_staff,
        };
      }
      return null;
    }

    // Return null for other user roles (customer, etc.)
    return null;
  } catch (error: any) {
    dispatch(setBusinessStatusError(true));
    dispatch(setBusinessStatusLoading(false));

    if (showError) {
      // Error will be handled by the component using the thunk
      return rejectWithValue(
        error.message || i18n.t("failedToFetchBusinessStatus"),
      );
    }
    throw error;
  } finally {
    dispatch(setBusinessStatusLoading(false));
  }
});

/** Mark Stripe-connected congrats as seen for this business (idempotent, server-persisted). */
export const markStripeConnectCongratsSeen = createAsyncThunk<
  boolean,
  void,
  { dispatch: AppDispatch; state: RootState }
>("business/markStripeConnectCongratsSeen", async (_, { dispatch, getState }) => {
  const current = getState().user.businessStatus;
  if (current && !current.has_seen_stripe_connect_congrats) {
    dispatch(
      setBusinessStatus({
        ...current,
        has_seen_stripe_connect_congrats: true,
      }),
    );
  }

  try {
    const response = await ApiService.post<{
      success: boolean;
      message: string;
      data?: { has_seen_stripe_connect_congrats?: boolean };
    }>(businessEndpoints.stripeConnectCongratsSeen, {});

    if (response.success) {
      const latest = getState().user.businessStatus;
      if (latest) {
        dispatch(
          setBusinessStatus({
            ...latest,
            has_seen_stripe_connect_congrats: true,
          }),
        );
      }
      return true;
    }
    return false;
  } catch {
    // Idempotent retry on next show is fine — do not block UX
    return false;
  }
});
