import React, { useMemo } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import BusinessSettingsHub, {
  BusinessSettingsHubItem,
} from "@/src/components/BusinessSettingsHub";
import { useAppSelector } from "@/src/hooks/hooks";
import { usesSoloProfileLayout } from "@/src/state/slices/userSlice";

/** Business Profile section: info, location, hours, description, portfolio and subscription. */
export default function BusinessProfileMenuScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const user = useAppSelector((state) => state.user);
  const businessStatus = user.businessStatus;
  // Solo profile already shows these as My Schedule / My Portfolio
  const isSoloLayout = usesSoloProfileLayout(businessStatus);

  const businessId = user.business_id ?? user.businessStatus?.business_id;

  const items = useMemo((): BusinessSettingsHubItem[] => {
    const allItems: BusinessSettingsHubItem[] = [
      ...(businessId
        ? [
            {
              key: "viewBusinessProfile",
              title: t("viewBusinessProfile"),
              iconName: "visibility",
              onPress: () =>
                router.push({
                  pathname: "/(main)/businessDetail",
                  params: {
                    business_id: businessId.toString(),
                    viewMode: "true",
                  },
                } as any),
            },
          ]
        : []),
      {
        key: "businessInformation",
        title: t("businessInformation"),
        iconName: "storefront",
        onPress: () => router.push("./businessProfile"),
      },
      {
        key: "businessLocation",
        title: t("businessLocation"),
        iconName: "place",
        onPress: () => router.push("./location"),
      },
      {
        key: "businessHours",
        title: t("businessHoursTitle"),
        iconName: "calendar-month",
        onPress: () => router.push("./setupAvailability"),
      },
      {
        key: "aboutYourBusiness",
        title: t("aboutYourBusiness"),
        iconName: "notebook-edit-outline",
        iconFamily: "community",
        onPress: () => router.push("./description"),
      },
      {
        key: "businessPortfolio",
        title: t("businessPortfolio"),
        iconName: "image-outline",
        iconFamily: "community",
        onPress: () => router.push("./portfolio"),
      },
    ];
    const baseItems = isSoloLayout
      ? allItems.filter(
          (item) =>
            item.key !== "businessHours" && item.key !== "businessPortfolio",
        )
      : allItems;

    // Client 12-02: followers belong to the business, so they live here
    // (not in My Profile, which read as the barber's personal followers)
    baseItems.push({
      key: "businessFollowers",
      title: t("businessFollowers"),
      iconName: "group",
      onPress: () => router.push("/(main)/dashboard/(account)/followers"),
    });

    // The FreshPass plan (free trial) no longer waits for Stripe Connect
    baseItems.push({
      key: "freshpassSubscription",
      title: t("freshpassSubscription"),
      iconName: "crown",
      iconFamily: "community",
      onPress: () =>
        router.push("/(main)/dashboard/(account)/subscription"),
    });

    return baseItems;
  }, [t, router, isSoloLayout, businessId]);

  return (
    <BusinessSettingsHub
      title={t("businessProfileTitle")}
      subtitle={t("businessProfileHubSubtitle")}
      items={items}
    />
  );
}
