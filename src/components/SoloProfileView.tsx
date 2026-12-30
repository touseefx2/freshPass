import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import Animated, { useAnimatedRef } from "react-native-reanimated";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import AppImage from "@/src/components/AppImage";
import AppVersionLabel from "@/src/components/AppVersionLabel";
import {
  ManagementTileGrid,
  useShopEarnTiles,
  type ManagementTile,
  type ManagementTileKey,
} from "@/src/components/BusinessManagementGrid";
import FreshyForProsCard from "@/src/components/FreshyForProsCard";
import { useAffiliateCommerceEnabled } from "@/src/hooks/useAffiliateCommerceEnabled";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import { isSoloSubscription } from "@/src/state/slices/userSlice";
import {
  fetchBusinessSummary,
  fetchStaffBusinessSummary,
  type StaffBusinessSummary,
} from "@/src/services/staffBusinessService";

export type SoloRowKey =
  | "personal"
  | "barberProfile"
  | "schedule"
  | "services"
  | "portfolio"
  | "mediaLibrary"
  | "aiTools"
  | "businessProfile"
  | "appointments"
  | "products"
  | "orders"
  | "hiring"
  | "myDeals"
  | "masterClasses"
  | "socialMedia"
  | "marketing"
  | "team"
  | "affiliation"
  | "publicProfile"
  | "availability"
  | "myAppointments"
  | "uploadWork"
  | "leaveRequest"
  | "paymentMethods"
  | "language"
  | "notifications"
  | "rules"
  | "feedback"
  | "logout"
  | "delete";

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

type SoloRow = {
  key: SoloRowKey;
  title: string;
  subtitle: string;
  icon: IconName;
  tileBg: string;
  iconColor: string;
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
  ja: "日本語",
  ar: "العربية",
};

function RowItem({
  row,
  onPress,
  disabled,
  loading,
  isDelete,
  theme,
  styles,
}: {
  row: SoloRow;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  isDelete?: boolean;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${row.title}, ${row.subtitle}`}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      style={[styles.row, isDelete && styles.rowDelete]}
    >
      <View style={[styles.tile, { backgroundColor: row.tileBg }]}>
        {loading ? (
          <ActivityIndicator size="small" color={row.iconColor} />
        ) : (
          <MaterialCommunityIcons
            name={row.icon}
            size={moderateWidthScale(22)}
            color={row.iconColor}
          />
        )}
      </View>

      <View style={styles.rowText}>
        <Text
          style={[styles.rowTitle, isDelete && styles.rowTitleDelete]}
          numberOfLines={1}
        >
          {row.title}
        </Text>
        <Text style={styles.rowSubtitle} numberOfLines={1}>
          {row.subtitle}
        </Text>
      </View>

      <MaterialCommunityIcons
        name="chevron-right"
        size={moderateWidthScale(22)}
        color={isDelete ? theme.red : theme.darkGreen}
      />
    </TouchableOpacity>
  );
}

function Section({
  title,
  rows,
  onRowPress,
  theme,
  styles,
}: {
  title: string;
  rows: SoloRow[];
  onRowPress: (key: SoloRowKey) => void;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.sectionRows}>
        {rows.map((row) => (
          <RowItem
            key={row.key}
            row={row}
            onPress={() => onRowPress(row.key)}
            theme={theme}
            styles={styles}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * Business owner on a Solo plan, or with no active plan: one flat Profile
 * page — the owner is the business. Staff get the same page with their own rows.
 */
export default function SoloProfileView({
  onRowPress,
  deleteLoading,
  variant = "solo",
}: {
  onRowPress: (key: SoloRowKey) => void;
  deleteLoading: boolean;
  variant?: "solo" | "staff";
}) {
  const isStaff = variant === "staff";
  const router = useRouter();
  // The page scrolls while a tile is dragged near its edge
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  // Affiliate tools only while the admin switch is on (QA guide Part 1)
  const affiliateCommerceOn = useAffiliateCommerceEnabled();
  const shopEarnTiles = useShopEarnTiles();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const user = useAppSelector((state) => state.user);
  const language = useAppSelector((state) => state.general.language);
  const businessId = user.business_id ?? user.businessStatus?.business_id;

  const [summary, setSummary] = useState<StaffBusinessSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(
    isStaff || !!businessId,
  );

  useEffect(() => {
    if (!isStaff && !businessId) return;
    let active = true;
    setSummaryLoading(true);
    // Staff: the business they work for
    (isStaff
      ? fetchStaffBusinessSummary(user.business_id)
      : fetchBusinessSummary(businessId!)
    )
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((error) => {
        Logger.error("Failed to load profile business summary:", error);
      })
      .finally(() => {
        if (active) setSummaryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isStaff, businessId, user.business_id]);

  const hasSoloPlan = isStaff || isSoloSubscription(user.businessStatus);
  const planBadge = isStaff
    ? t("staff")
    : hasSoloPlan
      ? t("soloProfessional")
      : t("noActivePlan");
  const avatarUri = resolveApiImageUrl(user.profile_image_url);
  const displayName = user.name || summary?.name || user.business_name || "";
  const hasReviews = (summary?.ratingsCount ?? 0) > 0;
  // Staff: the line under the badge names their business, not a rating
  const ratingText = isStaff
    ? summary?.name || user.business_name || ""
    : hasReviews
      ? t("reviewsCount", {
          rating: summary!.averageRating.toFixed(1),
          count: summary!.ratingsCount,
        })
      : t("noReviewsYet");

  const dark = { tileBg: theme.darkGreen, iconColor: theme.white };
  const affiliatedShop = user.working_with_business?.title;
  const pendingShop = user.working_with_business_request?.host_business?.title;
  const affiliationStatus = affiliatedShop
    ? t("soloAffiliationWorkingAt", { name: affiliatedShop })
    : pendingShop
      ? t("soloAffiliationPending", { name: pendingShop })
      : undefined;

  // Every item as a tile, same design as the Business plan Profile. Owner
  // order follows the client's sample, with the solo-only items first.
  const soloTile = (key: ManagementTileKey & SoloRowKey): ManagementTile => ({
    key,
    onPress: () => onRowPress(key),
  });
  // Staff keep their own names
  const staffTiles: ManagementTile[] = [
    soloTile("availability"),
    soloTile("myAppointments"),
    soloTile("uploadWork"),
    { ...soloTile("mediaLibrary"), title: t("myReels") },
    soloTile("aiTools"),
    soloTile("leaveRequest"),
    ...shopEarnTiles,
  ];
  const ownerTiles: ManagementTile[] = [
    soloTile("barberProfile"),
    soloTile("schedule"),
    soloTile("portfolio"),
    soloTile("businessProfile"),
    soloTile("services"),
    soloTile("team"),
    soloTile("appointments"),
    {
      key: "masterClasses",
      // Opened here so the parent's row handler stays untouched
      onPress: () => router.push("/(main)/masterClasses" as any),
    },
    {
      key: "marketing",
      onPress: () => router.push("/(main)/marketing" as any),
    },
    soloTile("products"),
    soloTile("orders"),
    soloTile("hiring"),
    {
      // Solo side of affiliation: link yourself to the shop you work at
      ...soloTile("affiliation"),
      title: t("soloAffiliationTitle"),
      note: affiliationStatus,
    },
    {
      // Member videos sent to this pro; owners only (not in staffTiles)
      key: "customerSubmissions",
      onPress: () => router.push("/(main)/customerSubmissions" as any),
    },
    {
      // Weekly Challenge entry; owners only (not in staffTiles)
      key: "weeklyChallenge",
      onPress: () => router.push("/(main)/challenges/pro" as any),
    },
    // Affiliates promoting this pro's products; owners only (not in staffTiles)
    ...(affiliateCommerceOn
      ? [
          {
            key: "affiliateApplications" as const,
            onPress: () =>
              router.push(
                "/(main)/dashboard/(account)/(businessProfileSettings)/affiliateApplications" as any,
              ),
          },
          {
            key: "affiliateSales" as const,
            onPress: () =>
              router.push(
                "/(main)/dashboard/(account)/(businessProfileSettings)/affiliateSales" as any,
              ),
          },
        ]
      : []),
    ...shopEarnTiles,
    soloTile("mediaLibrary"),
    soloTile("aiTools"),
  ];

  const settingsRows: SoloRow[] = [
    {
      key: "paymentMethods",
      title: t("walletProfileRow"),
      subtitle: t("walletProfileRowSub"),
      icon: "credit-card-outline",
      tileBg: theme.selectCard,
      iconColor: theme.white,
    },
    {
      key: "language",
      title: t("language"),
      subtitle: LANGUAGE_NAMES[language] ?? LANGUAGE_NAMES.en,
      icon: "web",
      ...dark,
    },
    {
      key: "notifications",
      title: t("notificationSettings"),
      subtitle: t("notificationSettingsSub"),
      icon: "bell",
      tileBg: theme.selectCard,
      iconColor: theme.white,
    },
    {
      key: "rules",
      title: t("rulesAndTerms"),
      subtitle: t("rulesAndTermsSub"),
      icon: "file-document-outline",
      tileBg: theme.apptGoldBg,
      iconColor: theme.darkGreen,
    },
    {
      key: "feedback",
      title: t("feedback"),
      subtitle: t("feedbackSub"),
      icon: "message-processing-outline",
      ...dark,
    },
    {
      key: "logout",
      title: t("logOut"),
      subtitle: t("logOutSub"),
      icon: "logout",
      ...dark,
    },
  ];

  const deleteRow: SoloRow = {
    key: "delete",
    title: t("deleteAccount"),
    subtitle: t("deleteAccountSub"),
    icon: "trash-can-outline",
    tileBg: theme.lightRed,
    iconColor: theme.red,
  };

  return (
    <Animated.ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {t("profilePageTitle")}
        </Text>
        <Text style={styles.subtitle}>
          {isStaff ? t("manageAccountPreferences") : t("soloProfileSubtitle")}
        </Text>
      </View>

      {/* Profile card */}
      <TouchableOpacity
        onPress={() => onRowPress("personal")}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={[displayName, planBadge, ratingText]
          .filter(Boolean)
          .join(", ")}
        accessibilityHint={t("soloProfileCardHint")}
        style={styles.profileCard}
      >
        <View style={styles.avatarWrap}>
          <View style={styles.avatar}>
            {avatarUri ? (
              <AppImage uri={avatarUri} style={styles.avatarImage} />
            ) : (
              <Feather
                name="user"
                size={moderateWidthScale(30)}
                color={theme.lightGreen}
              />
            )}
          </View>
          <View style={styles.cameraBadge}>
            <MaterialCommunityIcons
              name="camera"
              size={moderateWidthScale(13)}
              color={theme.white}
            />
          </View>
        </View>

        <View style={styles.profileText}>
          <Text style={styles.profileName} numberOfLines={1}>
            {displayName}
          </Text>
          <View style={[styles.soloBadge, !hasSoloPlan && styles.noPlanBadge]}>
            <Text
              style={[
                styles.soloBadgeText,
                !hasSoloPlan && styles.noPlanBadgeText,
              ]}
            >
              {planBadge}
            </Text>
          </View>
          {summaryLoading && !summary ? (
            <View style={styles.ratingPlaceholder} />
          ) : (
            <View style={styles.ratingRow}>
              <MaterialCommunityIcons
                name={
                  isStaff
                    ? "storefront-outline"
                    : hasReviews
                      ? "star"
                      : "star-outline"
                }
                size={moderateWidthScale(16)}
                color={theme.orangeBrown}
              />
              <Text style={styles.ratingText} numberOfLines={1}>
                {ratingText}
              </Text>
            </View>
          )}
        </View>

        <MaterialCommunityIcons
          name="chevron-right"
          size={moderateWidthScale(24)}
          color={theme.darkGreen}
        />
      </TouchableOpacity>

      {/* Freshy tutorial reels for pros (client sample, Dec 6) */}
      <FreshyForProsCard style={styles.freshyCard} />

      <View style={styles.section}>
        {isStaff ? (
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("profileSectionAccount")}
          </Text>
        ) : (
          <>
            <Text style={styles.gridTitle} accessibilityRole="header">
              {t("businessManagement")}
            </Text>
            <Text style={styles.gridSubtitle}>{t("bmSubtitle")}</Text>
          </>
        )}
        <ManagementTileGrid
          tiles={isStaff ? staffTiles : ownerTiles}
          scrollableRef={scrollRef}
        />
      </View>
      <Section
        title={t("profileSectionSettings")}
        rows={settingsRows}
        onRowPress={onRowPress}
        theme={theme}
        styles={styles}
      />

      {/* Destructive action kept apart from the settings list */}
      <View style={styles.deleteBlock}>
        <RowItem
          row={deleteRow}
          onPress={() => onRowPress("delete")}
          disabled={deleteLoading}
          loading={deleteLoading}
          isDelete
          theme={theme}
          styles={styles}
        />
      </View>
      <AppVersionLabel />
    </Animated.ScrollView>
  );
}

const createStyles = (theme: Theme) => {
  const cardShadow = Platform.select({
    ios: {
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(2) },
      shadowOpacity: 0.08,
      shadowRadius: moderateWidthScale(6),
    },
    android: {
      elevation: 2,
      shadowColor: theme.darkGreen,
    },
    default: {
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(2) },
      shadowOpacity: 0.08,
      shadowRadius: moderateWidthScale(6),
    },
  });

  return StyleSheet.create({
    scroll: {
      flex: 1,
    },
    content: {
      paddingTop: moderateHeightScale(16),
      paddingHorizontal: moderateWidthScale(16),
      paddingBottom: moderateHeightScale(56),
    },
    header: {
      marginBottom: moderateHeightScale(14),
      paddingHorizontal: moderateWidthScale(2),
    },
    title: {
      fontSize: fontSize.size26,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(4),
    },
    subtitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },

    /* ── Profile card ── */
    profileCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(16),
      borderRadius: moderateWidthScale(20),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.surfaceRaised,
      ...cardShadow,
    },
    avatarWrap: {
      width: moderateWidthScale(72),
      height: moderateWidthScale(72),
    },
    avatar: {
      width: "100%",
      height: "100%",
      borderRadius: moderateWidthScale(36),
      backgroundColor: theme.emptyProfileImage,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    avatarImage: {
      width: "100%",
      height: "100%",
    },
    cameraBadge: {
      position: "absolute",
      right: -moderateWidthScale(2),
      bottom: -moderateWidthScale(2),
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(13),
      borderWidth: 2,
      borderColor: theme.surfaceRaised,
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    profileText: {
      flex: 1,
      minWidth: 0,
      gap: moderateHeightScale(6),
    },
    profileName: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    soloBadge: {
      alignSelf: "flex-start",
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(8),
      backgroundColor: theme.orangeBrown30,
    },
    soloBadgeText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    noPlanBadge: {
      backgroundColor: theme.lightRed,
    },
    noPlanBadgeText: {
      color: theme.red,
    },
    ratingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
    },
    ratingText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    ratingPlaceholder: {
      width: moderateWidthScale(110),
      height: moderateHeightScale(16),
      borderRadius: moderateWidthScale(6),
      backgroundColor: theme.lightGreen1,
    },

    /* ── Sections + rows ── */
    freshyCard: {
      marginTop: moderateHeightScale(12),
    },
    section: {
      marginTop: moderateHeightScale(24),
    },
    gridTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      paddingHorizontal: moderateWidthScale(2),
    },
    gridSubtitle: {
      marginTop: moderateHeightScale(2),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
      paddingHorizontal: moderateWidthScale(2),
    },
    sectionTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(2),
    },
    sectionRows: {
      gap: moderateHeightScale(10),
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
      minHeight: moderateHeightScale(68),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(11),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.surfaceRaised,
      ...cardShadow,
    },
    rowDelete: {
      borderColor: theme.lightRed30,
    },
    tile: {
      width: moderateWidthScale(46),
      height: moderateWidthScale(46),
      borderRadius: moderateWidthScale(14),
      alignItems: "center",
      justifyContent: "center",
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: moderateHeightScale(2),
    },
    rowTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    rowTitleDelete: {
      color: theme.red,
    },
    rowSubtitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    deleteBlock: {
      marginTop: moderateHeightScale(20),
    },
  });
};
