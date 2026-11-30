import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import {
  fetchAppleStorePrices,
  type AppleAddonProduct,
  type AppleStorePrice,
} from "@/src/services/iapService";
import Logger from "@/src/services/logger";

/**
 * iPhone shows what Apple really charges in the user's country (Canada = CAD
 * etc.) instead of the backend USD price. Every getter returns null when Apple
 * has no price (Android, still loading, SKU missing) → caller shows backend price.
 */
const useAppleStorePrices = (skus: string[], type: "subs" | "in-app") => {
  const [prices, setPrices] = useState<Record<string, AppleStorePrice>>({});
  const skuKey =
    Platform.OS === "ios"
      ? [...new Set(skus.map((s) => s.trim()).filter(Boolean))].sort().join("|")
      : "";

  useEffect(() => {
    if (!skuKey) return;
    let cancelled = false;
    fetchAppleStorePrices(skuKey.split("|"), type)
      .then((next) => {
        if (!cancelled) setPrices(next);
      })
      .catch((error) => {
        Logger.warn("Could not load App Store prices", error);
      });
    return () => {
      cancelled = true;
    };
  }, [skuKey, type]);

  return prices;
};

/** AI credit pack: Apple's local price text, e.g. "$12.99" on a Canadian account */
export const useAppleProductPrice = (
  sku: string | null | undefined,
): string | null => {
  const prices = useAppleStorePrices(sku ? [sku] : [], "in-app");
  return (sku && prices[sku.trim()]?.displayPrice) || null;
};

type PlanWithAppleIds = {
  appleProductId?: string | null;
  app_store_product_id?: string | null;
  appleAddonProducts?: AppleAddonProduct[] | null;
};

const baseSku = (plan: PlanWithAppleIds) =>
  (plan.appleProductId ?? plan.app_store_product_id ?? "").trim();

/** Same pick as resolveIosBusinessPlanProductId: plan + add-on is its own SKU. */
const addOnSku = (plan: PlanWithAppleIds, serviceIds: number[]) =>
  plan.appleAddonProducts
    ?.find(
      (addon) =>
        addon.active !== false &&
        serviceIds.includes(addon.additionalServiceId) &&
        Boolean(addon.productId?.trim()),
    )
    ?.productId?.trim() ?? "";

const formatCurrency = (value: number, currency: string) => {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
};

/** Business plans: plan price, promotion add-on price, total — from Apple. */
export const useApplePlanPrices = (plans: PlanWithAppleIds[]) => {
  const skus = plans.flatMap((plan) => [
    baseSku(plan),
    ...(plan.appleAddonProducts ?? []).map((addon) => addon.productId ?? ""),
  ]);
  const prices = useAppleStorePrices(skus, "subs");

  return useMemo(() => {
    /** Plan alone */
    const planPrice = (plan: PlanWithAppleIds): string | null =>
      prices[baseSku(plan)]?.displayPrice ?? null;

    /** (Plan + add-on SKU) minus the plan SKU */
    const addOnPrice = (
      plan: PlanWithAppleIds,
      serviceId: number,
    ): string | null => {
      const base = prices[baseSku(plan)];
      const combined = prices[addOnSku(plan, [serviceId])];
      if (
        base?.price == null ||
        combined?.price == null ||
        !combined.currency ||
        combined.currency !== base.currency
      ) {
        return null;
      }
      return formatCurrency(
        Math.max(0, combined.price - base.price),
        combined.currency,
      );
    };

    /** What Apple's sheet charges for this plan + selected add-ons */
    const totalPrice = (
      plan: PlanWithAppleIds,
      serviceIds: number[],
    ): string | null =>
      serviceIds.length === 0
        ? planPrice(plan)
        : (prices[addOnSku(plan, serviceIds)]?.displayPrice ?? null);

    return { planPrice, addOnPrice, totalPrice };
  }, [prices]);
};
