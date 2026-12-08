import { Platform } from "react-native";
import {
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  getPendingTransactionsIOS,
  initConnection,
  isEligibleForIntroOfferIOS,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  showManageSubscriptionsIOS,
  type Product,
  type ProductSubscription,
  type Purchase,
  type PurchaseError,
} from "react-native-iap";
import { ApiService } from "@/src/services/api";
import { iapEndpoints } from "@/src/services/endpoints";
import Logger from "@/src/services/logger";
import i18n from "i18next";
import { LocalStorageService } from "@/src/services/storage";
import type { UserMode } from "@/src/state/slices/userSlice";

/** i18n key — translate when thrown. */
export const APP_STORE_CONFIG_NOT_SET_ERROR_KEY = "appStoreConfigNotSet";

export type AppleAddonProduct = {
  productId: string;
  name?: string;
  additionalServiceId: number;
  additionalServiceName?: string;
  active?: boolean;
};

export type IosBusinessPlanProductSource = {
  appleProductId?: string | null;
  appleAddonProducts?: AppleAddonProduct[] | null;
};

export type IapPurchaseKind = "business_subscription" | "ai_service";

interface VerifyAiIapResponse {
  success: boolean;
  message: string;
  data?: {
    granted?: boolean;
    credits?: number;
    /** New balance of the credited mode (see `mode`) */
    ai_quota?: number;
    mode?: UserMode;
  };
}

interface VerifyBusinessPlanIapResponse {
  success: boolean;
  message: string;
  data?: {
    has_subscription?: boolean;
    subscription_status?: string;
  };
}

const PURCHASE_TIMEOUT_MS = 120_000;
const VERIFY_RETRY_DELAYS_MS = [2_000, 5_000, 15_000];

let connectionInitialized = false;
let accountTokenPromise: Promise<string | undefined> | undefined;
let recoveryListener:
  | ReturnType<typeof purchaseUpdatedListener>
  | undefined;
let recoverInFlight: Promise<number> | null = null;

const inFlightProductIds = new Set<string>();
const verifyingTransactionIds = new Set<string>();

const isUserCancelled = (error: PurchaseError | Error): boolean => {
  const code = String(
    "code" in error && error.code != null ? error.code : "",
  ).toLowerCase();
  const message = String(error.message ?? "").toLowerCase();
  return (
    code.includes("cancel") ||
    message.includes("cancel") ||
    code === "user-cancelled"
  );
};

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const isRetryableVerifyError = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } })?.response
    ?.status;

  if (typeof status === "number") {
    return status >= 500;
  }

  return true;
};

const verifyWithRetry = async <T>(run: () => Promise<T>): Promise<T> => {
  let lastError: unknown;

  for (let attempt = 0; attempt <= VERIFY_RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      const canRetry =
        isRetryableVerifyError(error) &&
        attempt < VERIFY_RETRY_DELAYS_MS.length;

      if (!canRetry) {
        throw error;
      }

      await sleep(VERIFY_RETRY_DELAYS_MS[attempt]);
    }
  }

  throw lastError;
};

const getPurchaseTransactionId = (purchase: Purchase): string =>
  String(purchase.transactionId ?? purchase.id ?? purchase.productId ?? "");

/**
 * Business plans are the only auto-renewing Apple products (AI credits are
 * consumable). Live SKUs (com.freshpass.business.monthly, ...solo.addon.monthly)
 * don't contain "business.plan", so the subscription group decides — e.g. a
 * plan change made in Apple's sheet must verify as a plan, not as credits.
 */
const isBusinessSubscriptionPurchase = (purchase: Purchase): boolean => {
  const iosPurchase = purchase as Purchase & {
    subscriptionGroupIdIOS?: string | null;
    expirationDateIOS?: number | null;
  };
  return (
    Boolean(purchase.productId?.includes("business.plan")) ||
    Boolean(iosPurchase.subscriptionGroupIdIOS) ||
    iosPurchase.expirationDateIOS != null
  );
};

/** Apple's own manage-subscriptions sheet; resolves when it closes. */
export const showAppleManageSubscriptions = async () => {
  await ensureIapConnection();
  await showManageSubscriptionsIOS();
};

export const ensureIapConnection = async () => {
  if (Platform.OS !== "ios") {
    throw new Error(i18n.t("iapSvcIosOnly"));
  }

  if (connectionInitialized) {
    return;
  }

  const result = await initConnection();
  if (!result) {
    throw new Error(i18n.t("iapSvcInitFailed"));
  }

  connectionInitialized = true;
};

export const getAppleAccountToken = async (): Promise<string | undefined> => {
  if (!accountTokenPromise) {
    accountTokenPromise = ApiService.get<{
      success: boolean;
      data?: { appAccountToken?: string };
    }>(iapEndpoints.accountToken)
      .then((response) => response?.data?.appAccountToken)
      .catch((error) => {
        Logger.warn("Could not fetch the Apple account token", error);
        accountTokenPromise = undefined;
        return undefined;
      });
  }

  return accountTokenPromise;
};

/** Dropped on logout so the next user never purchases under the previous one's id. */
export const resetAppleAccountToken = () => {
  accountTokenPromise = undefined;
};

/** Base SKU from `appleProductId`; add-on checkbox uses matching `appleAddonProducts.productId`. */
export const resolveIosBusinessPlanProductId = (
  plan: IosBusinessPlanProductSource,
  selectedAddOnIds: number[],
): string => {
  if (selectedAddOnIds.length === 0) {
    const productId = plan.appleProductId?.trim();
    if (!productId) {
      throw new Error(i18n.t(APP_STORE_CONFIG_NOT_SET_ERROR_KEY));
    }
    return productId;
  }

  const addonProductId = plan.appleAddonProducts?.find(
    (addon) =>
      addon.active !== false &&
      selectedAddOnIds.includes(addon.additionalServiceId) &&
      Boolean(addon.productId?.trim()),
  )?.productId?.trim();

  if (!addonProductId) {
    throw new Error(i18n.t(APP_STORE_CONFIG_NOT_SET_ERROR_KEY));
  }

  return addonProductId;
};

export const resolveIosAppleProductId = (
  appleProductId?: string | null,
): string => {
  const productId = appleProductId?.trim();
  if (!productId) {
    throw new Error(i18n.t(APP_STORE_CONFIG_NOT_SET_ERROR_KEY));
  }
  return productId;
};

/** Apple's price for one SKU in the user's App Store country (e.g. CAD in Canada). */
export type AppleStorePrice = {
  /** Ready to show, already in local currency — the same text Apple's sheet shows */
  displayPrice: string;
  price: number | null;
  currency: string | null;
};

/**
 * Apple sets its own price per country, so the backend USD price is wrong
 * outside the US. iOS only; SKUs Apple doesn't return are left out.
 * type: "subs" = business plans, "in-app" = AI credit packs.
 */
export const fetchAppleStorePrices = async (
  productIds: string[],
  type: "subs" | "in-app",
): Promise<Record<string, AppleStorePrice>> => {
  const skus = [...new Set(productIds.map((id) => id.trim()).filter(Boolean))];
  if (Platform.OS !== "ios" || skus.length === 0) return {};

  await ensureIapConnection();
  const products = (await fetchProducts({ skus, type })) ?? [];
  const prices: Record<string, AppleStorePrice> = {};
  for (const product of products) {
    if (!product?.id || !product.displayPrice) continue;
    prices[product.id] = {
      displayPrice: product.displayPrice,
      price: typeof product.price === "number" ? product.price : null,
      currency: product.currency || null,
    };
  }
  return prices;
};

/**
 * Apple gives the 14-day trial once per Apple ID per subscription group, no
 * matter which FreshPass account is logged in, so our backend alone can't
 * know. true/false = Apple's answer; null = unknown (check failed / no group).
 */
export const fetchAppleIntroOfferEligibility = async (
  productIds: string[],
): Promise<boolean | null> => {
  const skus = [...new Set(productIds.map((id) => id.trim()).filter(Boolean))];
  if (Platform.OS !== "ios" || skus.length === 0) return null;

  try {
    await ensureIapConnection();
    const products = (await fetchProducts({ skus, type: "subs" })) ?? [];
    // All FreshPass plans share one group, so any product's group will do
    const groupId = products
      .map(
        (product) =>
          (product as { subscriptionGroupIdIOS?: string | null })
            .subscriptionGroupIdIOS,
      )
      .find((id): id is string => Boolean(id));
    if (!groupId) {
      Logger.warn("Apple trial check: no subscription group id on products");
      return null;
    }
    return await isEligibleForIntroOfferIOS(groupId);
  } catch (error) {
    Logger.warn("Apple trial check failed", error);
    return null;
  }
};

const getProductOrThrow = async (
  productId: string,
  kind: IapPurchaseKind,
): Promise<Product | ProductSubscription> => {
  const products =
    (await fetchProducts({
      skus: [productId],
      type: kind === "business_subscription" ? "subs" : "in-app",
    })) ?? [];

  const matchedProduct = products.find((p) => p.id === productId);

  if (!matchedProduct) {
    throw new Error(
      "IAP product not found in App Store Connect. Verify product identifier and status.",
    );
  }

  return matchedProduct;
};

interface VerifyBusinessPlanIapPayload {
  transaction_id: string;
}

const verifyAiIapPurchase = async (transactionId: string, mode?: UserMode) => {
  return ApiService.post<VerifyAiIapResponse>(iapEndpoints.verifyAi, {
    transaction_id: transactionId,
    ...(mode && { mode }),
  });
};

/**
 * Credits go to the mode the purchase started in. Remember it per product
 * until verified, so a recovery verify on a later launch (maybe in the other
 * mode) still sends the right one.
 */
const PENDING_PURCHASE_MODES_KEY = "iapPendingPurchaseModes";

const readPendingPurchaseModes = async (): Promise<Record<string, UserMode>> => {
  try {
    const raw = await LocalStorageService.getItem(PENDING_PURCHASE_MODES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, UserMode>) : {};
  } catch {
    return {};
  }
};

const setPendingPurchaseMode = async (
  productId: string,
  mode: UserMode | undefined,
) => {
  try {
    const modes = await readPendingPurchaseModes();
    if (mode) modes[productId] = mode;
    else delete modes[productId];
    await LocalStorageService.setItem(
      PENDING_PURCHASE_MODES_KEY,
      JSON.stringify(modes),
    );
  } catch (error) {
    Logger.warn("Could not save IAP purchase mode", error);
  }
};

const getPendingPurchaseMode = async (
  productId: string,
): Promise<UserMode | undefined> => (await readPendingPurchaseModes())[productId];

const verifyBusinessPlanIapPurchase = async (
  payload: VerifyBusinessPlanIapPayload,
) => {
  return ApiService.post<VerifyBusinessPlanIapResponse>(
    iapEndpoints.verifyBusinessSubscription,
    payload,
  );
};

/**
 * react-native-iap v15 delivers purchases via listeners, not requestPurchase return value.
 */
const requestIosPurchase = (
  productId: string,
  kind: IapPurchaseKind,
  appAccountToken?: string,
): Promise<Purchase> =>
  new Promise((resolve, reject) => {
    let settled = false;
    let updateSub: ReturnType<typeof purchaseUpdatedListener> | undefined;
    let errorSub: ReturnType<typeof purchaseErrorListener> | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    inFlightProductIds.add(productId);

    const cleanup = () => {
      inFlightProductIds.delete(productId);
      updateSub?.remove();
      errorSub?.remove();
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };

    const settleResolve = (purchase: Purchase) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(purchase);
    };

    const settleReject = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    updateSub = purchaseUpdatedListener((purchase) => {
      if (purchase.productId !== productId) {
        return;
      }
      settleResolve(purchase);
    });

    errorSub = purchaseErrorListener((error: PurchaseError) => {
      if (isUserCancelled(error)) {
        settleReject(new Error("Purchase cancelled"));
        return;
      }
      settleReject(
        new Error(error.message || i18n.t("iapSvcPurchaseFailed")),
      );
    });

    timeoutId = setTimeout(() => {
      settleReject(new Error(i18n.t("iapSvcPurchaseTimedOut")));
    }, PURCHASE_TIMEOUT_MS);

    const purchaseType = kind === "business_subscription" ? "subs" : "in-app";

    void requestPurchase({
      request: {
        apple: { sku: productId, appAccountToken },
        google: { skus: [productId] },
      },
      type: purchaseType,
    }).catch((error: unknown) => {
      if (isUserCancelled(error as PurchaseError)) {
        settleReject(new Error("Purchase cancelled"));
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : i18n.t("iapSvcStartPurchaseFailed");
      settleReject(new Error(message));
    });
  });

const recoverPurchase = async (purchase: Purchase): Promise<boolean> => {
  const productId = purchase.productId;
  if (!productId) {
    return false;
  }

  if (inFlightProductIds.has(productId)) {
    return false;
  }

  const transactionId = getPurchaseTransactionId(purchase);
  if (!transactionId) {
    return false;
  }

  if (verifyingTransactionIds.has(transactionId)) {
    return false;
  }

  verifyingTransactionIds.add(transactionId);

  try {
    const isSubscription = isBusinessSubscriptionPurchase(purchase);

    if (isSubscription) {
      const verifyResponse = await verifyWithRetry(() =>
        verifyBusinessPlanIapPurchase({ transaction_id: transactionId }),
      );

      if (!verifyResponse.success) {
        throw new Error(
          verifyResponse.message || i18n.t("iapSvcVerifyFailed"),
        );
      }

      await finishTransaction({ purchase, isConsumable: false });
    } else {
      const mode = await getPendingPurchaseMode(productId);
      const verifyResponse = await verifyWithRetry(() =>
        verifyAiIapPurchase(transactionId, mode),
      );

      if (!verifyResponse.success) {
        throw new Error(
          verifyResponse.message || i18n.t("iapSvcVerifyFailed"),
        );
      }

      await finishTransaction({ purchase, isConsumable: true });
      await setPendingPurchaseMode(productId, undefined);
    }

    return true;
  } catch (error) {
    Logger.warn("Could not recover IAP purchase", {
      productId,
      transactionId,
      error,
    });
    return false;
  } finally {
    verifyingTransactionIds.delete(transactionId);
  }
};

export const recoverPendingIosPurchases = async ({
  includeEntitlements = false,
}: { includeEntitlements?: boolean } = {}): Promise<number> => {
  if (Platform.OS !== "ios") {
    return 0;
  }

  if (recoverInFlight) {
    return recoverInFlight;
  }

  recoverInFlight = (async () => {
    try {
      await ensureIapConnection();
    } catch (error) {
      Logger.warn("Could not initialize IAP for recovery", error);
      return 0;
    }

    const pending = await getPendingTransactionsIOS().catch(() => []);
    const entitlements = includeEntitlements
      ? await getAvailablePurchases({
          alsoPublishToEventListenerIOS: false,
        }).catch(() => [])
      : [];

    const byTransactionId = new Map<string, Purchase>();
    for (const purchase of [...pending, ...entitlements]) {
      const transactionId = getPurchaseTransactionId(purchase);
      if (transactionId && !byTransactionId.has(transactionId)) {
        byTransactionId.set(transactionId, purchase);
      }
    }

    let recovered = 0;
    for (const purchase of byTransactionId.values()) {
      const didRecover = await recoverPurchase(purchase);
      if (didRecover) {
        recovered += 1;
      }
    }

    return recovered;
  })().finally(() => {
    recoverInFlight = null;
  });

  return recoverInFlight;
};

export const startIapRecoveryListener = () => {
  if (Platform.OS !== "ios" || recoveryListener) {
    return;
  }

  void ensureIapConnection().catch((error) => {
    Logger.warn("Could not initialize IAP recovery listener", error);
  });

  recoveryListener = purchaseUpdatedListener((purchase) => {
    void recoverPurchase(purchase);
  });
};

export const stopIapRecoveryListener = () => {
  recoveryListener?.remove();
  recoveryListener = undefined;
};

/**
 * AI credits IAP. `mode` (Business/Staff only) is the mode active when Buy was
 * tapped — the server credits that balance even if the user switches meanwhile.
 */
export const purchaseAndVerifyIosIap = async (params: {
  productId: string;
  mode?: UserMode;
}) => {
  const { productId, mode } = params;
  const kind: IapPurchaseKind = "ai_service";

  await ensureIapConnection();
  await getProductOrThrow(productId, kind);

  const appAccountToken = await getAppleAccountToken();
  // Saved before the purchase so a killed app still verifies the right mode
  await setPendingPurchaseMode(productId, mode);
  const purchase = await requestIosPurchase(productId, kind, appAccountToken);

  const transactionId = getPurchaseTransactionId(purchase);

  const verifyResponse = await verifyWithRetry(() =>
    verifyAiIapPurchase(transactionId, mode),
  );

  if (!verifyResponse.success) {
    throw new Error(
      verifyResponse.message || i18n.t("iapSvcVerifyFailed"),
    );
  }

  await finishTransaction({
    purchase,
    isConsumable: true,
  });
  await setPendingPurchaseMode(productId, undefined);

  return verifyResponse;
};

/** Business plan IAP — separate verify route and full payload. */
export const purchaseAndVerifyBusinessPlanIosIap = async (params: {
  productId: string;
  planId: number;
  additionalServiceIds?: number[];
}) => {
  const { productId } = params;
  const kind: IapPurchaseKind = "business_subscription";

  await ensureIapConnection();
  await getProductOrThrow(productId, kind);

  // The token ties the Apple subscription to this account; without it the
  // backend can't match or move the plan, so never open Apple's sheet.
  const appAccountToken = await getAppleAccountToken();
  if (!appAccountToken) {
    // Drop the cached empty answer so a retry fetches the token again
    resetAppleAccountToken();
    throw new Error(i18n.t("iapSvcAccountLinkFailed"));
  }
  const purchase = await requestIosPurchase(productId, kind, appAccountToken);

  const transactionId = getPurchaseTransactionId(purchase);

  const verifyResponse = await verifyWithRetry(() =>
    verifyBusinessPlanIapPurchase({ transaction_id: transactionId }),
  );

  if (!verifyResponse.success) {
    throw new Error(
      verifyResponse.message || i18n.t("iapSvcVerifyFailed"),
    );
  }

  await finishTransaction({
    purchase,
    isConsumable: false,
  });

  return verifyResponse;
};
