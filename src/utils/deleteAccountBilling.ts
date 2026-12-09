import { ApiService } from "@/src/services/api";
import { businessEndpoints } from "@/src/services/endpoints";
import Logger from "@/src/services/logger";
import {
  isStripeCancelled,
  subscriptionGrantsAccess,
  subscriptionHasEnded,
  type SubscriptionAccessFields,
} from "@/src/utils/subscriptionLifecycle";

type BillingRow = SubscriptionAccessFields & {
  paymentProvider?: string | null;
};

type SubscriptionListResponse = {
  success?: boolean;
  data?: { data?: BillingRow[] };
};

/**
 * What a delete will do to the user's billing, shown in the delete popup.
 * Backend (DELETE /api/user/account) cancels Stripe plans + memberships itself;
 * Apple plans it can't cancel, so the owner must do it in iPhone Settings.
 */
export type DeleteBillingInfo = {
  /** Business plan that still renews; null = none */
  plan: "apple" | "stripe" | null;
  /** Salon memberships the user holds that are still running */
  hasMemberships: boolean;
  /** Owner plan check failed → show the generic Apple reminder */
  planUnknown: boolean;
};

const rowsOf = (response: SubscriptionListResponse | null | undefined) =>
  Array.isArray(response?.data?.data) ? response.data.data : [];

/** Has access now and isn't already cancelled (running out paid days). */
const isStillBilling = (row: BillingRow) =>
  subscriptionGrantsAccess(row) &&
  !isStripeCancelled(row.stripeStatus) &&
  !subscriptionHasEnded(row);

/**
 * scope=account: backend ignores the current mode and returns only what this
 * account pays for (owner in customer mode, plan bought before onboarding,
 * own memberships — never the salon's members). Empty when there's no plan,
 * so both calls run for every role.
 */
export const fetchDeleteBillingInfo = async (): Promise<DeleteBillingInfo> => {
  const [planResult, membershipResult] = await Promise.allSettled([
    ApiService.get<SubscriptionListResponse>(
      `${businessEndpoints.subscriptions("active", "business")}&scope=account`,
    ),
    ApiService.get<SubscriptionListResponse>(
      `${businessEndpoints.subscriptions("active", "user")}&scope=account&per_page=50`,
    ),
  ]);

  let plan: DeleteBillingInfo["plan"] = null;
  let planUnknown = false;
  if (planResult.status === "fulfilled") {
    const row = rowsOf(planResult.value).find(isStillBilling);
    if (row) {
      plan =
        row.paymentProvider?.trim().toLowerCase() === "apple"
          ? "apple"
          : "stripe";
    }
  } else {
    Logger.warn("Delete account: plan check failed", planResult.reason);
    planUnknown = true;
  }

  let hasMemberships = false;
  if (membershipResult.status === "fulfilled") {
    hasMemberships = rowsOf(membershipResult.value).some(isStillBilling);
  } else {
    Logger.warn(
      "Delete account: membership check failed",
      membershipResult.reason,
    );
  }

  return { plan, hasMemberships, planUnknown };
};
