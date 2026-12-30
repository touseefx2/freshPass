import React, { useMemo, useState } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Extrapolation, type AnimatedRef } from "react-native-reanimated";
import Sortable, { type SortableGridRenderItem } from "react-native-sortables";
import { useTranslation } from "react-i18next";
import { useChallengeInvitationBadge } from "@/src/components/challenges/proChallengeParts";
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { useBusinessOrdersCount } from "@/src/hooks/useBusinessOrdersCount";
import { useHiringPlanGate } from "@/src/hooks/useHiringPlanGate";
import { useAffiliateCommerceEnabled } from "@/src/hooks/useAffiliateCommerceEnabled";
import { useShopEarnAccess } from "@/src/hooks/useShopEarnAccess";
import { saveTileOrders } from "@/src/services/tileOrderService";
import { markGoldTapped, setTileOrder } from "@/src/state/slices/generalSlice";
import { canShowStaffManagement } from "@/src/state/slices/userSlice";
import { Theme } from "@/src/theme/colors";
import { moderateHeightScale, moderateWidthScale } from "@/src/theme/dimensions";
import { fontSize, fonts } from "@/src/theme/fonts";
import { goldTapOwner } from "@/src/utils/goldFrames";
import {
  applyTileOrder,
  mergeTileOrder,
  tileOrderOwner,
} from "@/src/utils/tileOrder";

const SETTINGS_ROUTE = "/(main)/dashboard/(account)/(businessProfileSettings)";
/** Kept per user on this phone only (never sent to the server) */
const MASTER_CLASSES_OPENED_KEY = "masterClassesOpened";

type IconVariant = "dark" | "accent" | "cream" | "gold";

/** Look of every Business Management tile (client PDF, Design 1) */
const TILE_META = {
  barberProfile: { titleKey: "myBarberProfile", icon: "person", family: "material", variant: "dark" },
  schedule: { titleKey: "mySchedule", icon: "event-available", family: "material", variant: "accent" },
  portfolio: { titleKey: "myPortfolio", icon: "photo-library", family: "material", variant: "dark" },
  businessProfile: { titleKey: "businessProfileTitle", icon: "storefront", family: "material", variant: "dark" },
  services: { titleKey: "servicesAndMemberships", icon: "content-cut", family: "material", variant: "accent" },
  team: { titleKey: "manageTeamTitle", icon: "account-group", family: "community", variant: "dark" },
  appointments: { titleKey: "appointments", icon: "event-note", family: "material", variant: "cream" },
  masterClasses: { titleKey: "mcTeachAndEarn", icon: "school-outline", family: "community", variant: "dark" },
  marketing: { titleKey: "bmMarketing", icon: "campaign", family: "material", variant: "accent" },
  socialMedia: { titleKey: "bmSocialMedia", icon: "share-variant", family: "community", variant: "dark" },
  products: { titleKey: "productsInventoryShort", icon: "inventory-2", family: "material", variant: "dark" },
  orders: { titleKey: "ordersTitle", icon: "receipt-long", family: "material", variant: "dark" },
  hiring: { titleKey: "jobHiringTitle", icon: "work-outline", family: "material", variant: "accent" },
  myDeals: { titleKey: "sdMyDeals", icon: "local-offer", family: "material", variant: "accent" },
  offers: { titleKey: "proListTitle", icon: "sell", family: "material", variant: "dark" },
  affiliation: { titleKey: "bmAffiliationRequests", icon: "handshake", family: "community", variant: "dark" },
  customerSubmissions: { titleKey: "srCustomerSubmissions", icon: "video-camera-front", family: "material", variant: "accent" },
  weeklyChallenge: { titleKey: "wcWeeklyChallenge", icon: "emoji-events", family: "material", variant: "dark" },
  affiliateApplications: { titleKey: "afpAffiliateApplications", icon: "loyalty", family: "material", variant: "accent" },
  affiliateSales: { titleKey: "afpSalesTile", icon: "point-of-sale", family: "material", variant: "dark" },
  shopEarn: { titleKey: "saeAffiliateMarketplace", icon: "storefront-plus-outline", family: "community", variant: "accent" },
  shopEarnEarnings: { titleKey: "saeSalesCommissions", icon: "chart-box-outline", family: "community", variant: "dark" },
  mediaLibrary: { titleKey: "mediaLibrary", icon: "video-library", family: "material", variant: "dark" },
  aiTools: { titleKey: "aiTools", icon: "smart-toy", family: "material", variant: "dark" },
  publicProfile: { titleKey: "viewBusinessProfile", icon: "visibility", family: "material", variant: "cream" },
  availability: { titleKey: "mySchedule", icon: "event-available", family: "material", variant: "dark" },
  myAppointments: { titleKey: "myAppointments", icon: "event-note", family: "material", variant: "accent" },
  uploadWork: { titleKey: "myPortfolio", icon: "photo-library", family: "material", variant: "dark" },
  leaveRequest: { titleKey: "leaveRequest", icon: "event-busy", family: "material", variant: "accent" },
  // Customer Profile "My activity"
  personal: { titleKey: "personalInformation", icon: "person", family: "material", variant: "dark" },
  // Icon colours follow the client's Profile sample (QA report Fix 01)
  myRank: { titleKey: "rankMyRank", icon: "crown", family: "community", variant: "gold" },
  fanProfile: { titleKey: "fanPublicProfile", icon: "account-star-outline", family: "community", variant: "dark" },
  myReels: { titleKey: "myReels", icon: "smart-display", family: "material", variant: "accent" },
  myOrders: { titleKey: "myOrders", icon: "receipt-long", family: "material", variant: "dark" },
  savedProducts: { titleKey: "mpSavedTitle", icon: "favorite-border", family: "material", variant: "accent" },
  affiliate: { titleKey: "profileTileAffiliate", icon: "workspace-premium", family: "material", variant: "cream" },
  myLooks: { titleKey: "myLooks", icon: "bookmark", family: "material", variant: "cream" },
  following: { titleKey: "following", icon: "person-add", family: "material", variant: "dark" },
  subscriptions: { titleKey: "memberships", icon: "crown", family: "community", variant: "dark" },
  reviews: { titleKey: "reviews", icon: "star", family: "material", variant: "accent" },
  myClasses: { titleKey: "mcMyClasses", icon: "school-outline", family: "community", variant: "dark" },
  myJobApplications: { titleKey: "jobMyApplications", icon: "work-outline", family: "material", variant: "cream" },
  invitePro: { titleKey: "ipScreenTitle", icon: "account-plus-outline", family: "community", variant: "accent" },
  paymentMethods: { titleKey: "walletProfileRow", icon: "credit-card", family: "material", variant: "dark" },
} as const satisfies Record<
  string,
  {
    titleKey: string;
    icon: string;
    family: "material" | "community";
    variant: IconVariant;
  }
>;

export type ManagementTileKey = keyof typeof TILE_META;

export type ManagementTile = {
  key: ManagementTileKey;
  /** Replaces the tile's usual title */
  title?: string;
  /** Short status line under the title */
  note?: string;
  /** Small gray lock in the corner; the tile stays tappable */
  locked?: boolean;
  /** Progress bar + label under the title (My Rank) */
  progress?: { ratio: number; label: string };
  onPress: () => void;
};

/**
 * Tiles in 3 columns. Master Classes has its NEW look until the owner opens it
 * once; Orders shows the live count.
 *
 * Hold a tile and drag it to rearrange. The order is kept per login and role;
 * `tiles` is the default order.
 */
export function ManagementTileGrid({
  tiles,
  scrollableRef,
}: {
  tiles: ManagementTile[];
  /** The page's Animated.ScrollView: it scrolls while a tile is dragged */
  scrollableRef?: AnimatedRef<any>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const dispatch = useAppDispatch();
  const styles = useMemo(() => createStyles(theme), [colors]);

  const userId = useAppSelector((s) => s.user.id);
  const userRole = useAppSelector((s) => s.user.userRole);
  const tapOwner = goldTapOwner(userRole, userId);
  const masterClassesOpened = useAppSelector(
    (s) =>
      tapOwner != null &&
      !!s.general.goldTapped?.[tapOwner]?.includes(MASTER_CLASSES_OPENED_KEY),
  );
  // Orders API is owner-only: staff have no Orders tile, so no call for them
  const ordersCount =
    useBusinessOrdersCount(tiles.some((tile) => tile.key === "orders")) ?? 0;
  // Pending Weekly Challenge invitation (client p21): stays until entered / closed
  const challengeCount = useChallengeInvitationBadge(
    tiles.some((tile) => tile.key === "weeklyChallenge"),
  );

  const orderOwner = tileOrderOwner(userRole, userId);
  const savedOrder = useAppSelector((s) =>
    orderOwner ? s.general.tileOrder?.[orderOwner] : undefined,
  );
  const orderedTiles = applyTileOrder(tiles, savedOrder);

  // Every tile is as tall as the tallest one, so rows stay even in any order.
  // Measured on the content, whose height doesn't depend on the result.
  // Kept per tile, so rows get shorter again when the tallest one does.
  const [contentHeights, setContentHeights] = useState<Record<string, number>>(
    {},
  );
  const contentHeight = Math.max(
    0,
    ...tiles.map((tile) => contentHeights[tile.key] ?? 0),
  );
  const faceHeight = Math.max(
    MIN_FACE_HEIGHT,
    contentHeight + (FACE_PADDING_Y + FACE_MAX_BORDER) * 2,
  );

  const handleDragEnd = ({ data }: { data: ManagementTile[] }) => {
    if (!orderOwner) return;
    if (data.every((tile, index) => tile.key === orderedTiles[index]?.key)) {
      return;
    }
    dispatch(
      setTileOrder({
        owner: orderOwner,
        keys: mergeTileOrder(
          data.map((tile) => tile.key),
          savedOrder,
        ),
      }),
    );
    void saveTileOrders();
  };

  const renderTile: SortableGridRenderItem<ManagementTile> = ({
    item: tile,
  }) => {
    const meta = TILE_META[tile.key];
    const title = tile.title ?? t(meta.titleKey);
    const featured = tile.key === "masterClasses" && !masterClassesOpened;
    const badge =
      tile.key === "orders"
        ? ordersCount
        : tile.key === "weeklyChallenge"
          ? challengeCount
          : 0;
    const gold = meta.variant === "gold";
    const iconBg =
      meta.variant === "dark"
        ? theme.darkGreen
        : meta.variant === "accent"
          ? theme.selectCard
          : gold
            ? theme.goldBorder
            : theme.orangeBrown015;
    const iconColor =
      featured || meta.variant !== "cream" ? theme.white : theme.darkGreen;
    const Icon: any =
      meta.family === "community" ? MaterialCommunityIcons : MaterialIcons;
    const a11yLabel = [
      title,
      tile.note,
      tile.progress?.label,
      tile.locked ? t("profileTileLocked") : null,
      badge > 0 ? String(badge) : null,
      featured ? t("mcNewTag") : null,
    ]
      .filter(Boolean)
      .join(", ");

    const open = () => {
      if (tile.key === "masterClasses" && tapOwner) {
        dispatch(
          markGoldTapped({
            owner: tapOwner,
            key: MASTER_CLASSES_OPENED_KEY,
          }),
        );
      }
      tile.onPress();
    };

    return (
      <Sortable.Touchable
        onTap={open}
        accessible
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        // Screen readers can't do the tap gesture itself
        accessibilityActions={[{ name: "activate" }]}
        onAccessibilityAction={open}
      >
        <View style={styles.shadow}>
          <View
            style={[
              styles.base,
              featured && styles.baseFeatured,
              gold && styles.baseGold,
            ]}
          >
            <View
              style={[
                styles.face,
                { minHeight: faceHeight },
                featured && styles.faceFeatured,
                gold && styles.faceGold,
              ]}
            >
              <View
                style={styles.faceContent}
                onLayout={(event) => {
                  const height = Math.ceil(event.nativeEvent.layout.height);
                  setContentHeights((current) =>
                    current[tile.key] === height
                      ? current
                      : { ...current, [tile.key]: height },
                  );
                }}
              >
                {featured ? (
                  <Icon
                    name={meta.icon}
                    size={moderateWidthScale(38)}
                    color={theme.white}
                  />
                ) : (
                  <View
                    style={[
                      styles.iconWrap,
                      { backgroundColor: iconBg },
                      meta.variant === "cream" && styles.iconWrapCream,
                    ]}
                  >
                    <Icon
                      name={meta.icon}
                      size={moderateWidthScale(24)}
                      color={iconColor}
                    />
                  </View>
                )}
                <Text
                  style={[styles.title, featured && styles.titleFeatured]}
                  numberOfLines={2}
                  maxFontSizeMultiplier={1.2}
                >
                  {title}
                </Text>
                {tile.note ? (
                  <Text
                    style={styles.note}
                    numberOfLines={2}
                    maxFontSizeMultiplier={1.2}
                  >
                    {tile.note}
                  </Text>
                ) : null}
                {tile.progress ? (
                  <View style={styles.progressBlock}>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${Math.round(
                              Math.max(0, Math.min(1, tile.progress.ratio)) *
                                100,
                            )}%`,
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={styles.progressLabel}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      maxFontSizeMultiplier={1.2}
                    >
                      {tile.progress.label}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
          {tile.locked ? (
            <View style={styles.lockBadge} pointerEvents="none">
              <MaterialIcons
                name="lock"
                size={moderateWidthScale(13)}
                color={theme.lightGreen5}
              />
            </View>
          ) : null}
          {featured ? (
            <View style={styles.newTag} pointerEvents="none">
              <Text style={styles.newTagText}>{t("mcNewTag")}</Text>
            </View>
          ) : null}
          {badge > 0 ? (
            <View style={styles.badge} pointerEvents="none">
              <Text style={styles.badgeText}>
                {badge > 9 ? "9+" : badge}
              </Text>
            </View>
          ) : null}
        </View>
      </Sortable.Touchable>
    );
  };

  return (
    <View style={styles.grid}>
      <Sortable.Grid
        data={orderedTiles}
        renderItem={renderTile}
        columns={3}
        columnGap={moderateWidthScale(8)}
        rowGap={moderateHeightScale(10)}
        sortEnabled={!!orderOwner}
        hapticsEnabled
        dragActivationDelay={250}
        activeItemScale={1.05}
        inactiveItemOpacity={1}
        onDragEnd={handleDragEnd}
        scrollableRef={scrollableRef}
        // Calm page scroll: a tile picked up low on the screen mustn't race off
        autoScrollActivationOffset={50}
        autoScrollMaxVelocity={450}
        autoScrollExtrapolation={Extrapolation.CLAMP}
      />
    </View>
  );
}

/**
 * Shop & Earn tiles (retailer products): only for pros on the pilot list.
 * Shared by the Business, Solo and staff Profile pages.
 */
export function useShopEarnTiles(): ManagementTile[] {
  const router = useRouter();
  const access = useShopEarnAccess();
  return [
    ...(access.catalog
      ? [
          {
            key: "shopEarn" as const,
            onPress: () => router.push("/(main)/shopEarn" as any),
          },
        ]
      : []),
    ...(access.earnings
      ? [
          {
            key: "shopEarnEarnings" as const,
            onPress: () => router.push("/(main)/shopEarn/earnings" as any),
          },
        ]
      : []),
  ];
}

/** Business plan owner: every Business Management item on the Profile page. */
export default function BusinessManagementGrid({
  scrollableRef,
}: {
  scrollableRef?: AnimatedRef<any>;
}) {
  const router = useRouter();
  // Affiliate tools only while the admin switch is on (QA guide Part 1)
  const affiliateCommerceOn = useAffiliateCommerceEnabled();
  const shopEarnTiles = useShopEarnTiles();
  const businessStatus = useAppSelector((s) => s.user.businessStatus);
  const userBusinessId = useAppSelector((s) => s.user.business_id);
  const { ensureCanHire, planModals } = useHiringPlanGate();

  const open = (screen: string) =>
    router.push(`${SETTINGS_ROUTE}/${screen}` as any);
  const businessId = userBusinessId ?? businessStatus?.business_id;

  const tiles: ManagementTile[] = [
    { key: "businessProfile", onPress: () => open("businessProfileMenu") },
    { key: "services", onPress: () => open("servicesAndMemberships") },
    ...(canShowStaffManagement(businessStatus)
      ? [{ key: "team" as const, onPress: () => open("team") }]
      : []),
    {
      key: "appointments",
      onPress: () =>
        router.push("/(main)/dashboard/(account)/allAppointments" as any),
    },
    {
      key: "masterClasses",
      onPress: () => router.push("/(main)/masterClasses" as any),
    },
    {
      key: "marketing",
      onPress: () => router.push("/(main)/marketing" as any),
    },
    { key: "products", onPress: () => open("products") },
    { key: "orders", onPress: () => open("orders") },
    {
      key: "hiring",
      onPress: () => {
        if (ensureCanHire()) open("jobPosts");
      },
    },
    ...(businessStatus?.subscription_status === "active" &&
    businessStatus?.subscription_is_single === false
      ? [
          {
            key: "affiliation" as const,
            onPress: () => open("affiliationRequests"),
          },
        ]
      : []),
    // Member videos sent to this pro (owners only: this grid is never shown to staff)
    {
      key: "customerSubmissions",
      onPress: () => router.push("/(main)/customerSubmissions" as any),
    },
    // Weekly Challenge entry (owners only: this grid is never shown to staff)
    {
      key: "weeklyChallenge",
      onPress: () => router.push("/(main)/challenges/pro" as any),
    },
    // Affiliates promoting this pro's products (owners only: never shown to staff)
    ...(affiliateCommerceOn
      ? [
          {
            key: "affiliateApplications" as const,
            onPress: () => open("affiliateApplications"),
          },
          {
            key: "affiliateSales" as const,
            onPress: () => open("affiliateSales"),
          },
        ]
      : []),
    ...shopEarnTiles,
    {
      key: "mediaLibrary",
      onPress: () => router.push("/(main)/aiTools/toolList" as any),
    },
    {
      key: "aiTools",
      onPress: () =>
        router.push({
          pathname: "/(main)/aiTools/toolList",
          params: { mode: "aiTools" },
        } as any),
    },
  ];

  return (
    <>
      <ManagementTileGrid tiles={tiles} scrollableRef={scrollableRef} />
      {planModals}
    </>
  );
}

const TILE_RADIUS = moderateWidthScale(14);
const MIN_FACE_HEIGHT = Math.ceil(moderateHeightScale(112));
const FACE_PADDING_Y = moderateHeightScale(10);
/** Border of the gold / featured tiles */
const FACE_MAX_BORDER = 2;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    // The drag library counts positions from the left; in Arabic a mirrored
    // grid would drop tiles in the wrong column
    grid: {
      direction: "ltr",
    },
    shadow: {
      borderRadius: TILE_RADIUS,
      ...Platform.select({
        ios: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.18,
          shadowRadius: moderateWidthScale(6),
        },
        android: { elevation: 4, shadowColor: theme.darkGreen },
        default: {},
      }),
    },
    base: {
      borderRadius: TILE_RADIUS,
      paddingBottom: moderateHeightScale(2.5),
      backgroundColor: theme.lightGreen16,
    },
    baseFeatured: {
      backgroundColor: theme.orangeBrown,
    },
    baseGold: {
      backgroundColor: theme.goldenBuy,
    },
    face: {
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(4),
      paddingVertical: FACE_PADDING_Y,
      borderRadius: TILE_RADIUS,
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.background,
    },
    faceContent: {
      alignItems: "center",
      gap: moderateHeightScale(5),
    },
    faceFeatured: {
      backgroundColor: theme.darkGreen,
      borderWidth: FACE_MAX_BORDER,
      borderColor: theme.orangeBrown,
    },
    faceGold: {
      borderWidth: FACE_MAX_BORDER,
      borderColor: theme.goldBorder,
    },
    progressBlock: {
      alignSelf: "stretch",
      alignItems: "center",
      gap: moderateHeightScale(3),
      paddingHorizontal: moderateWidthScale(6),
    },
    progressTrack: {
      alignSelf: "stretch",
      height: moderateHeightScale(6),
      borderRadius: moderateHeightScale(3),
      backgroundColor: theme.lightGreen1,
      overflow: "hidden",
    },
    progressFill: {
      height: "100%",
      borderRadius: moderateHeightScale(3),
      backgroundColor: theme.successGreen,
    },
    progressLabel: {
      alignSelf: "stretch",
      fontSize: fontSize.size11,
      lineHeight: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.textMuted,
      textAlign: "center",
    },
    lockBadge: {
      position: "absolute",
      top: moderateHeightScale(6),
      right: moderateWidthScale(6),
      width: moderateWidthScale(22),
      height: moderateWidthScale(22),
      borderRadius: moderateWidthScale(11),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.lightGreen015,
    },
    iconWrap: {
      width: moderateWidthScale(44),
      height: moderateWidthScale(44),
      borderRadius: moderateWidthScale(12),
      alignItems: "center",
      justifyContent: "center",
    },
    iconWrapCream: {
      borderWidth: 1,
      borderColor: theme.lightGreen1,
    },
    title: {
      // Full tile width: a shrink-wrapped label can clip its 2nd line on Android
      alignSelf: "stretch",
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      lineHeight: fontSize.size16,
      textAlign: "center",
    },
    titleFeatured: {
      color: theme.white,
    },
    note: {
      alignSelf: "stretch",
      fontSize: fontSize.size11,
      lineHeight: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      textAlign: "center",
    },
    newTag: {
      position: "absolute",
      top: 0,
      right: 0,
      paddingHorizontal: moderateWidthScale(7),
      paddingVertical: moderateHeightScale(2),
      borderTopRightRadius: TILE_RADIUS,
      borderBottomLeftRadius: moderateWidthScale(8),
      backgroundColor: theme.orangeBrown,
    },
    newTagText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      letterSpacing: 0.4,
    },
    badge: {
      position: "absolute",
      top: moderateHeightScale(4),
      right: moderateWidthScale(4),
      minWidth: moderateWidthScale(20),
      height: moderateWidthScale(20),
      borderRadius: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(4),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.red,
    },
    badgeText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
  });
