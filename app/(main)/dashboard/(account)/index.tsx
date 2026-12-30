import React, { useCallback, useMemo, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useTheme, useAppDispatch, useAppSelector } from "@/src/hooks/hooks";
import { useTranslation } from "react-i18next";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import BuyBusinessPlanModal from "@/src/components/BuyBusinessPlanModal";
import { useHiringPlanGate } from "@/src/hooks/useHiringPlanGate";
import { useDealsPlanGate } from "@/src/hooks/useDealsPlanGate";
import DashboardHeader from "@/src/components/DashboardHeader";
import { MaterialIcons, MaterialCommunityIcons, Entypo } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import Animated, { useAnimatedRef } from "react-native-reanimated";
import { ApiService } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { userEndpoints } from "@/src/services/endpoints";
import { showAppleManageSubscriptions } from "@/src/services/iapService";
import {
  fetchDeleteBillingInfo,
  type DeleteBillingInfo,
} from "@/src/utils/deleteAccountBilling";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import DashboardHeaderClient from "@/src/components/DashboardHeaderClient";
import {
  setBusinessPlansModalVisible,
} from "@/src/state/slices/generalSlice";
import {
  isBusinessSubscriptionActive,
  isSoloSubscription,
  usesSoloProfileLayout,
} from "@/src/state/slices/userSlice";
import SoloProfileView from "@/src/components/SoloProfileView";
import BusinessManagementGrid, {
  ManagementTileGrid,
  type ManagementTile,
  type ManagementTileKey,
} from "@/src/components/BusinessManagementGrid";
import AppImage from "@/src/components/AppImage";
import AppVersionLabel from "@/src/components/AppVersionLabel";
import { resolveApiImageUrl } from "@/src/utils/media";
import {
  fetchRank,
  getCachedRank,
  getRankProgress,
} from "@/src/services/rankService";
import { formatPoints } from "@/src/utils/rankFormat";
import type { RankData } from "@/src/types/rank";
import FreshyForProsCard from "@/src/components/FreshyForProsCard";

const CARD_WIDTH_PERCENT = "48%";

/** Solo profile rows that open a Business Management screen directly. */
const SOLO_BUSINESS_ROUTES: Record<string, string> = {
  schedule: "setupAvailability",
  services: "servicesAndMemberships",
  portfolio: "portfolio",
  businessProfile: "businessProfileMenu",
  products: "products",
  orders: "orders",
  hiring: "jobPosts",
  socialMedia: "socialMedia",
  team: "team",
};

type IconVariant = "dark" | "accent" | "cream";
type IconFamily = "material" | "community";

function getIconVariant(index: number): IconVariant {
  const variants: IconVariant[] = ["dark", "accent", "cream"];
  return variants[index % 3];
}

/* ── 2-column grid card (guest Profile, same as before) ── */
function ProfileSettingCard({
  title,
  iconName,
  iconFamily = "community",
  onPress,
  disabled,
  isDelete,
  loading,
  theme,
  styles,
  iconVariant,
}: {
  title: string;
  iconName: React.ComponentProps<typeof MaterialCommunityIcons>["name"] | string;
  iconFamily?: IconFamily;
  onPress: () => void;
  disabled?: boolean;
  isDelete?: boolean;
  loading?: boolean;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
  iconVariant: IconVariant;
}) {
  const [pressed, setPressed] = useState(false);
  const iconSize = moderateWidthScale(27);
  const thickness = moderateHeightScale(2.5);
  const radius = moderateWidthScale(18);

  const iconBg =
    isDelete
      ? theme.lightRed
      : iconVariant === "dark"
        ? theme.darkGreen
        : iconVariant === "accent"
          ? theme.selectCard
          : theme.orangeBrown015;

  const iconColor =
    isDelete
      ? theme.red
      : iconVariant === "cream"
        ? theme.darkGreen
        : theme.white;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={styles.gridItem}
    >
      <View
        style={[
          styles.cardShadowWrap,
          pressed && styles.cardShadowWrapPressed,
        ]}
      >
        <View
          style={[
            styles.cardBase,
            {
              borderRadius: radius,
              paddingBottom: pressed ? moderateHeightScale(1) : thickness,
              transform: [
                {
                  translateY: pressed
                    ? thickness - moderateHeightScale(1)
                    : 0,
                },
              ],
            },
          ]}
        >
          <View
            style={[
              styles.cardFace,
              {
                borderRadius: radius,
              },
            ]}
          >
            <View
              style={[
                styles.iconWrap,
                { backgroundColor: iconBg },
                iconVariant === "cream" && !isDelete && styles.iconWrapCream,
                isDelete && styles.iconWrapDelete,
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color={theme.red} />
              ) : iconFamily === "community" ? (
                <MaterialCommunityIcons
                  name={
                    iconName as React.ComponentProps<
                      typeof MaterialCommunityIcons
                    >["name"]
                  }
                  size={iconSize}
                  color={iconColor}
                />
              ) : (
                <MaterialIcons
                  name={
                    iconName as React.ComponentProps<
                      typeof MaterialIcons
                    >["name"]
                  }
                  size={iconSize}
                  color={iconColor}
                />
              )}
            </View>

            <Text
              style={[styles.cardTitle, isDelete && styles.deleteCardTitle]}
              numberOfLines={3}
            >
              {title}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/* ── Big nav card at the top of the Profile page (business + customer) ── */
function ProfileNavCard({
  title,
  subtitle,
  badgeText,
  iconName,
  iconFamily = "material",
  iconVariant,
  avatarUri,
  roundIcon = false,
  darkSubtitle = false,
  onPress,
  theme,
  styles,
}: {
  title: string;
  subtitle: string;
  badgeText?: string;
  /** Profile photo instead of the icon tile, when the user has one */
  avatarUri?: string | null;
  /** No photo: a round person placeholder (customer card, client sample) */
  roundIcon?: boolean;
  /** Darker subtitle text (customer card) */
  darkSubtitle?: boolean;
  iconName: string;
  iconFamily?: IconFamily;
  iconVariant: IconVariant;
  onPress: () => void;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
}) {
  const [pressed, setPressed] = useState(false);
  const iconSize = moderateWidthScale(28);
  const thickness = moderateHeightScale(2.5);
  const radius = moderateWidthScale(18);

  const iconBg =
    iconVariant === "dark"
      ? theme.darkGreen
      : iconVariant === "accent"
        ? theme.selectCard
        : theme.orangeBrown015;
  const iconColor =
    iconVariant === "cream" ? theme.darkGreen : theme.white;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={styles.navCardPressable}
    >
      <View
        style={[
          styles.cardShadowWrap,
          pressed && styles.cardShadowWrapPressed,
        ]}
      >
        <View
          style={[
            styles.cardBase,
            {
              borderRadius: radius,
              paddingBottom: pressed ? moderateHeightScale(1) : thickness,
              transform: [
                {
                  translateY: pressed
                    ? thickness - moderateHeightScale(1)
                    : 0,
                },
              ],
            },
          ]}
        >
          <View style={[styles.navCardFace, { borderRadius: radius }]}>
            {avatarUri ? (
              <AppImage uri={avatarUri} style={styles.navCardAvatar} />
            ) : roundIcon ? (
              <View style={[styles.navCardAvatar, styles.navCardRoundIcon]}>
                <MaterialIcons
                  name="person"
                  size={moderateWidthScale(34)}
                  color={theme.darkGreen}
                />
              </View>
            ) : (
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: iconBg },
                  iconVariant === "cream" && styles.iconWrapCream,
                ]}
              >
                {iconFamily === "community" ? (
                  <MaterialCommunityIcons
                    name={
                      iconName as React.ComponentProps<
                        typeof MaterialCommunityIcons
                      >["name"]
                    }
                    size={iconSize}
                    color={iconColor}
                  />
                ) : (
                  <MaterialIcons
                    name={
                      iconName as React.ComponentProps<
                        typeof MaterialIcons
                      >["name"]
                    }
                    size={iconSize}
                    color={iconColor}
                  />
                )}
              </View>
            )}

            <View style={styles.navCardTextBlock}>
              <Text style={styles.navCardTitle} numberOfLines={1}>
                {title}
              </Text>
              <Text
                style={[
                  styles.navCardSubtitle,
                  darkSubtitle && styles.navCardSubtitleDark,
                ]}
                numberOfLines={2}
              >
                {subtitle}
              </Text>
              {badgeText ? (
                <View style={styles.ownerBadge}>
                  <Text style={styles.ownerBadgeText}>{badgeText}</Text>
                </View>
              ) : null}
            </View>

            <Entypo
              name="chevron-small-right"
              size={moderateWidthScale(24)}
              color={theme.darkGreen}
            />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/* ── Settings list row for business Profile page ── */
function SettingsRow({
  title,
  iconName,
  iconFamily = "material",
  iconVariant,
  onPress,
  disabled,
  isDelete,
  loading,
  theme,
  styles,
}: {
  title: string;
  iconName: string;
  iconFamily?: IconFamily;
  iconVariant: IconVariant;
  onPress: () => void;
  disabled?: boolean;
  isDelete?: boolean;
  loading?: boolean;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
}) {
  const [pressed, setPressed] = useState(false);
  const iconSize = moderateWidthScale(22);

  const iconBg =
    isDelete
      ? theme.lightRed
      : iconVariant === "dark"
        ? theme.darkGreen
        : iconVariant === "accent"
          ? theme.selectCard
          : theme.orangeBrown015;
  const iconColor =
    isDelete
      ? theme.red
      : iconVariant === "cream"
        ? theme.darkGreen
        : theme.white;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        styles.settingsRow,
        pressed && styles.settingsRowPressed,
        isDelete && styles.settingsRowDelete,
      ]}
    >
      <View
        style={[
          styles.settingsRowIcon,
          { backgroundColor: iconBg },
          isDelete && styles.iconWrapDelete,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={theme.red} />
        ) : iconFamily === "community" ? (
          <MaterialCommunityIcons
            name={
              iconName as React.ComponentProps<
                typeof MaterialCommunityIcons
              >["name"]
            }
            size={iconSize}
            color={iconColor}
          />
        ) : (
          <MaterialIcons
            name={
              iconName as React.ComponentProps<typeof MaterialIcons>["name"]
            }
            size={iconSize}
            color={iconColor}
          />
        )}
      </View>

      <Text
        style={[styles.settingsRowTitle, isDelete && styles.deleteCardTitle]}
        numberOfLines={1}
      >
        {title}
      </Text>

      <Entypo
        name="chevron-small-right"
        size={moderateWidthScale(22)}
        color={isDelete ? theme.red : theme.darkGreen}
      />
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      flex: 1,
    },
    contentContainer: {
      paddingTop: moderateHeightScale(12),
      paddingHorizontal: moderateWidthScale(16),
      paddingBottom: moderateHeightScale(56),
    },
    headerBlock: {
      marginBottom: moderateHeightScale(4),
      paddingHorizontal: moderateWidthScale(2),
    },
    title: {
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(4),
    },
    subtitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
      marginBottom: moderateHeightScale(8),
    },

    /* ── Grid (non-business roles) ── */
    gridContainer: {
      marginTop: moderateHeightScale(14),
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      rowGap: moderateHeightScale(10),
      columnGap: moderateWidthScale(8),
    },
    gridItem: {
      width: CARD_WIDTH_PERCENT as any,
    },

    /* ── Shared card primitives ── */
    cardShadowWrap: {
      borderRadius: moderateWidthScale(18),
      ...Platform.select({
        ios: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.18,
          shadowRadius: moderateWidthScale(8),
        },
        android: {
          elevation: 5,
          shadowColor: theme.darkGreen,
        },
        default: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.18,
          shadowRadius: moderateWidthScale(8),
        },
      }),
    },
    cardShadowWrapPressed: {
      ...Platform.select({
        ios: {
          shadowOpacity: 0.1,
          shadowRadius: moderateWidthScale(4),
        },
        android: { elevation: 2 },
        default: { shadowOpacity: 0.1 },
      }),
    },
    cardBase: {
      backgroundColor: theme.lightGreen16,
    },
    cardFace: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.background,
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(18),
      minHeight: moderateHeightScale(90),
      gap: moderateWidthScale(10),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
    },
    iconWrap: {
      width: moderateWidthScale(48),
      height: moderateWidthScale(48),
      borderRadius: moderateWidthScale(13),
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
      overflow: "hidden",
      ...Platform.select({
        ios: {
          shadowColor: theme.shadow,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.2,
          shadowRadius: moderateWidthScale(4),
        },
        android: { elevation: 0 },
        default: {
          shadowColor: theme.shadow,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.2,
          shadowRadius: moderateWidthScale(4),
        },
      }),
    },
    iconWrapCream: {
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      ...Platform.select({
        ios: { shadowOpacity: 0.12 },
        android: { elevation: 0 },
        default: { shadowOpacity: 0.12 },
      }),
    },
    iconWrapDelete: {
      borderWidth: 1,
      borderColor: theme.lightRed30,
    },
    cardTitle: {
      flex: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      lineHeight: fontSize.size17,
    },
    deleteCardTitle: {
      color: theme.red,
    },

    /* ── Big nav cards (business layout) ── */
    navCardsBlock: {
      marginTop: moderateHeightScale(10),
      gap: moderateHeightScale(10),
    },
    navCardPressable: {
      width: "100%",
    },
    navCardFace: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.background,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(18),
      minHeight: moderateHeightScale(90),
      gap: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
    },
    navCardTextBlock: {
      flex: 1,
      justifyContent: "center",
      gap: moderateHeightScale(4),
    },
    navCardTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    navCardSubtitle: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
    },
    navCardSubtitleDark: {
      color: theme.textMuted,
    },
    ownerBadge: {
      alignSelf: "flex-start",
      backgroundColor: theme.orangeBrown30,
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(3),
      borderRadius: moderateWidthScale(5),
    },
    ownerBadgeText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },

    /* ── Settings list rows (business layout) ── */
    sectionHeaderBlock: {
      marginTop: moderateHeightScale(18),
      marginBottom: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(2),
    },
    sectionHeaderText: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sectionHeaderSubtitle: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
    },
    navCardAvatar: {
      width: moderateWidthScale(60),
      height: moderateWidthScale(60),
      borderRadius: moderateWidthScale(30),
      overflow: "hidden",
    },
    navCardRoundIcon: {
      backgroundColor: theme.goldenBuy + "59",
      alignItems: "center",
      justifyContent: "center",
    },
    settingsListBlock: {
      gap: moderateHeightScale(8),
    },
    settingsRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.background,
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      gap: moderateWidthScale(10),
      ...Platform.select({
        ios: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.1,
          shadowRadius: moderateWidthScale(4),
        },
        android: {
          elevation: 2,
          shadowColor: theme.darkGreen,
        },
        default: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.1,
          shadowRadius: moderateWidthScale(4),
        },
      }),
    },
    settingsRowPressed: {
      opacity: 0.7,
    },
    settingsRowDelete: {
      borderColor: theme.lightRed30,
    },
    settingsRowIcon: {
      width: moderateWidthScale(38),
      height: moderateWidthScale(38),
      borderRadius: moderateWidthScale(10),
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    settingsRowTitle: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
  });

export default function AccountScreen() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(colors as Theme), [colors]);
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { showBanner } = useNotificationContext();
  // The page scrolls while a tile is dragged near its edge
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [buyPlanModalVisible, setBuyPlanModalVisible] = useState(false);
  const [affiliationPlanVisible, setAffiliationPlanVisible] = useState(false);

  const user = useAppSelector((state) => state.user);
  const userRole = user.userRole;
  const isGuest = user.isGuest;
  const isCustomer = user.userRole === "customer";
  const isStaff = userRole === "staff" && !isGuest;
  const isBusiness = userRole === "business" && !isGuest;
  const businessStatus = useAppSelector((state) => state.user.businessStatus);

  const { ensureCanHire, planModals: hiringPlanModals } = useHiringPlanGate();
  const { ensureCanPostDeals, planModal: dealsPlanModal } = useDealsPlanGate();

  const handleViewPlans = useCallback(() => {
    setBuyPlanModalVisible(false);
    dispatch(setBusinessPlansModalVisible(true));
  }, [dispatch]);

  const ensureCanUploadWork = useCallback((): boolean => {
    if (userRole !== "business") return true;
    if (!isBusinessSubscriptionActive(businessStatus)) {
      setBuyPlanModalVisible(true);
      return false;
    }
    return true;
  }, [businessStatus, dispatch, userRole]);

  // Ambassador program (Phase 9 §1): load the rank once per visit so My Rank
  // opens with fresh numbers and every lock reads the same answer.
  // The answer also drives the My Rank / Affiliate tiles (progress + locks).
  const rankEnabled = isCustomer && !isGuest;
  const [rank, setRank] = useState<RankData | null>(() =>
    rankEnabled ? getCachedRank() : null,
  );
  useFocusEffect(
    useCallback(() => {
      if (!rankEnabled) return;
      let active = true;
      fetchRank()
        .then((data) => {
          if (active) setRank(data);
        })
        .catch((err) => Logger.warn("Rank load failed:", err));
      return () => {
        active = false;
      };
    }, [rankEnabled]),
  );

  const handleLogout = async () => {
    if (isGuest) {
      await ApiService.logout();
      return;
    }

    Alert.alert(
      t("logout"),
      t("areYouSureLogout"),
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("yes"),
          onPress: async () => {
            await ApiService.logout();
          },
        },
      ],
      { cancelable: true },
    );
  };

  /** Apple's own subscriptions sheet (iPhone only); errors only logged. */
  const openAppleSubscriptions = async () => {
    try {
      await showAppleManageSubscriptions();
    } catch (error) {
      Logger.warn("Could not open Apple subscriptions", error);
    }
  };

  const runDeleteAccount = async () => {
    setDeleteLoading(true);
    try {
      const response = await ApiService.delete<{
        success: boolean;
        message: string;
        data?: { apple_subscription_active?: boolean } | null;
      }>(userEndpoints.deleteAccount);

      if (!response.success) return;

      showBanner(
        t("success"),
        t("accountDeletedSuccessfully"),
        "success",
        2500,
      );

      // Backup: server says an Apple plan still renews → remind once more
      if (response.data?.apple_subscription_active === true) {
        const signOut = () => void ApiService.logoutWithoutApi();
        Alert.alert(
          t("deleteAppleReminderTitle"),
          t("deleteAppleReminderMessage"),
          Platform.OS === "ios"
            ? [
                { text: t("ok"), onPress: signOut },
                {
                  text: t("deleteManageSubscription"),
                  onPress: () => {
                    void openAppleSubscriptions().finally(signOut);
                  },
                },
              ]
            : [{ text: t("ok"), onPress: signOut }],
          { cancelable: false },
        );
        return;
      }

      await ApiService.logoutWithoutApi();
    } catch (error: any) {
      // 502 = Stripe couldn't cancel, nothing deleted; server message says so
      showBanner(
        t("error"),
        error?.message || t("failedToDeleteAccount"),
        "error",
        2500,
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteLoading) return;
    setDeleteLoading(true);
    let billing: DeleteBillingInfo;
    try {
      billing = await fetchDeleteBillingInfo();
    } catch (error) {
      // Never leave the tap dead: show the popup with the generic Apple warning
      Logger.warn("Delete account: billing check threw", error);
      billing = { plan: null, hasMemberships: false, planUnknown: true };
    } finally {
      setDeleteLoading(false);
    }

    const lines = [t("areYouSureDelete")];
    if (billing.plan === "apple") {
      lines.push(t("deleteWarnApplePlan"));
    } else if (billing.plan === "stripe") {
      lines.push(t("deleteWarnStripePlan"));
    } else if (billing.planUnknown) {
      lines.push(t("deleteWarnApplePlanUnknown"));
    }
    if (billing.hasMemberships) {
      lines.push(t("deleteWarnMemberships"));
    }

    const showAppleButton = billing.plan === "apple" && Platform.OS === "ios";
    Alert.alert(
      t("deleteAccountTitle"),
      lines.join("\n\n"),
      [
        { text: t("cancel"), style: "cancel" },
        ...(showAppleButton
          ? [
              {
                text: t("deleteManageSubscription"),
                onPress: () => void openAppleSubscriptions(),
              },
            ]
          : []),
        {
          text:
            billing.plan === "apple" ? t("deleteAnyway") : t("delete"),
          style: "destructive" as const,
          onPress: () => void runDeleteAccount(),
        },
      ],
      { cancelable: true },
    );
  };

  const handleRowPress = async (key: string) => {
    if (key === "paymentMethods") {
      router.push("/(main)/paymentMethods" as any);
    } else if (key === "personal") {
      router.push("./(profile)");
    } else if (key === "barberProfile") {
      router.push("./barberProfile");
    } else if (key === "rules") {
      router.push("./rulesAndTerms");
    } else if (key === "feedback") {
      router.push("/(main)/feedback" as any);
    } else if (key === "notifications") {
      router.push("./notificationSettings");
    } else if (key === "language") {
      router.push("./languageChange");
    } else if (key === "country") {
      router.push("./countryChange");
    } else if (key === "business") {
      router.push("./(businessProfileSettings)");
    } else if (key === "availability") {
      router.push("./staffAvailability");
    } else if (key === "myAppointments") {
      router.push("./myAppointments");
    } else if (key === "uploadWork") {
      if (!ensureCanUploadWork()) return;
      router.push("./staffWorkImages");
    } else if (key === "leaveRequest") {
      router.push("/(main)/leaveList");
    } else if (key === "customers") {
      router.push("./customers");
    } else if (key === "followers") {
      router.push("./followers");
    } else if (key === "reviews") {
      if (user.id) {
        router.push({
          pathname: "/(main)/userReviews",
          params: { screenName: "customerReview" },
        } as any);
      }
    } else if (key === "myOrders") {
      router.push("/(main)/shop/myOrders" as any);
    } else if (key === "savedProducts") {
      router.push("/(main)/marketplace/saved" as any);
    } else if (key === "myJobApplications") {
      router.push("/(main)/jobs/myApplications" as any);
    } else if (key === "myClasses") {
      router.push("/(main)/classes/myClasses" as any);
    } else if (key === "invitePro") {
      router.push("/(main)/invitePro" as any);
    } else if (key === "myLooks") {
      router.push("/(main)/myLooks");
    } else if (key === "following") {
      router.push("/(main)/following" as any);
    } else if (key === "subscriptions") {
      router.push(isCustomer ? "./subscriptionCustomer" : "./subscription");
    } else if (key === "mediaLibrary") {
      router.push("/(main)/aiTools/toolList");
    } else if (key === "aiTools") {
      router.push({
        pathname: "/(main)/aiTools/toolList",
        params: { mode: "aiTools" },
      });
    } else if (key === "viewBusiness") {
      const businessId = user.business_id;
      if (!businessId) return;
      router.push({
        pathname: "/(main)/businessDetail",
        params: { business_id: businessId.toString() },
      } as any);
    } else if (key === "affiliationRequests") {
      router.push(
        "/(main)/dashboard/(account)/(businessProfileSettings)/affiliationRequests",
      );
    } else if (key === "hiring" && !ensureCanHire()) {
      return;
    } else if (key === "affiliation") {
      // Solo plan links to a shop (Edit Profile). No plan: ask for one first;
      // a Business plan gets the host side (Affiliation requests) instead.
      if (!isSoloSubscription(businessStatus)) {
        setAffiliationPlanVisible(true);
        return;
      }
      router.push({
        pathname: "/(main)/dashboard/(account)/(profile)/editProfile",
        params: { focus: "barbershop" },
      } as any);
    } else if (key === "myDeals") {
      // Deals need a plan (user 11-05): the row stays, a tap asks for one
      if (ensureCanPostDeals()) router.push("/(main)/myDeals" as any);
    } else if (key in SOLO_BUSINESS_ROUTES) {
      router.push(
        `/(main)/dashboard/(account)/(businessProfileSettings)/${SOLO_BUSINESS_ROUTES[key]}` as any,
      );
    } else if (key === "appointments") {
      router.push("./allAppointments");
    } else if (key === "publicProfile") {
      const bid = user.business_id ?? businessStatus?.business_id;
      if (!bid) return;
      router.push({
        pathname: "/(main)/businessDetail",
        params: { business_id: bid.toString(), viewMode: "true" },
      } as any);
    } else if (key === "myRank") {
      router.push("/(main)/rank" as any);
    } else if (key === "fanProfile") {
      router.push("/(main)/fanProfile" as any);
    } else if (key === "myReels") {
      router.push("/(main)/myReels" as any);
    } else if (key === "affiliate") {
      router.push("/(main)/affiliate" as any);
    } else if (key === "logout") {
      handleLogout();
    } else if (key === "delete") {
      handleDeleteAccount();
    } else {
      Logger.log("Account row pressed:", key);
    }
  };

  /* ── Icon lookup ── */
  const getIconMeta = (
    key: string,
  ): { name: string; family: IconFamily } => {
    switch (key) {
      case "personal":
        return { name: "person", family: "material" };
      case "business":
        return { name: "storefront", family: "material" };
      case "availability":
        return { name: "event-available", family: "material" };
      case "myAppointments":
        return { name: "event-note", family: "material" };
      case "uploadWork":
        return { name: "photo-library", family: "material" };
      case "leaveRequest":
        return { name: "event-busy", family: "material" };
      case "customers":
        return { name: "people", family: "material" };
      case "followers":
        return { name: "group", family: "material" };
      case "paymentMethods":
        return { name: "credit-card", family: "material" };
      case "country":
        return { name: "public", family: "material" };
      case "language":
        return { name: "language", family: "material" };
      case "subscriptions":
        return { name: "crown", family: "community" };
      case "notifications":
        return { name: "notifications", family: "material" };
      case "reviews":
        return { name: "star", family: "material" };
      case "myOrders":
        return { name: "receipt-long", family: "material" };
      case "savedProducts":
        return { name: "favorite-border", family: "material" };
      case "myJobApplications":
        return { name: "work-outline", family: "material" };
      case "myClasses":
        return { name: "school-outline", family: "community" };
      case "invitePro":
        return { name: "account-plus-outline", family: "community" };
      case "myLooks":
        return { name: "bookmark", family: "material" };
      case "following":
        return { name: "person-add", family: "material" };
      case "myRank":
        return { name: "star-four-points-outline", family: "community" };
      case "fanProfile":
        return { name: "account-star-outline", family: "community" };
      case "myReels":
        return { name: "movie-open-star-outline", family: "community" };
      case "viewBusiness":
        return { name: "visibility", family: "material" };
      case "affiliationRequests":
        return { name: "handshake", family: "community" };
      case "mediaLibrary":
        return { name: "video-library", family: "material" };
      case "aiTools":
        return { name: "smart-toy", family: "material" };
      case "rules":
        return { name: "description", family: "material" };
      case "feedback":
        return { name: "message-processing-outline", family: "community" };
      case "logout":
        return { name: "logout", family: "material" };
      case "delete":
        return { name: "delete-outline", family: "material" };
      default:
        return { name: "settings", family: "material" };
    }
  };

  /* ════════════════════════════════════════════════
     Solo plan (or no active plan) owner layout — one flat Profile page
     ════════════════════════════════════════════════ */
  if (isBusiness && usesSoloProfileLayout(businessStatus)) {
    return (
      <View style={styles.container}>
        <DashboardHeader />
        <SoloProfileView
          onRowPress={handleRowPress}
          deleteLoading={deleteLoading}
        />
        <BuyBusinessPlanModal
          visible={buyPlanModalVisible}
          onClose={() => setBuyPlanModalVisible(false)}
          onViewPlans={handleViewPlans}
        />
        {hiringPlanModals}
        {dealsPlanModal}
        <BuyBusinessPlanModal
          visible={affiliationPlanVisible}
          onClose={() => setAffiliationPlanVisible(false)}
          onViewPlans={() => {
            setAffiliationPlanVisible(false);
            dispatch(setBusinessPlansModalVisible(true));
          }}
          subtitle={t("buyPlanAffiliationSubtitle")}
          message={t("buyPlanBeforeAffiliation")}
        />
      </View>
    );
  }

  /* ════════════════════════════════════════════════
     Staff — same flat page as solo, with the staff rows
     ════════════════════════════════════════════════ */
  if (isStaff) {
    return (
      <View style={styles.container}>
        <DashboardHeader />
        <SoloProfileView
          variant="staff"
          onRowPress={handleRowPress}
          deleteLoading={deleteLoading}
        />
      </View>
    );
  }

  /* ════════════════════════════════════════════════
     Business owner layout
     ════════════════════════════════════════════════ */
  if (isBusiness) {
    type SettingsRowItem = {
      key: string;
      title: string;
      isDelete?: boolean;
    };

    const accountSettingsRows: SettingsRowItem[] = [
      { key: "paymentMethods", title: t("walletProfileRow") },
      { key: "language", title: t("language") },
      { key: "notifications", title: t("notificationSettings") },
      { key: "rules", title: t("rulesAndTerms") },
      { key: "feedback", title: t("feedback") },
      { key: "logout", title: t("logOut") },
      { key: "delete", title: t("deleteAccount"), isDelete: true },
    ];

    return (
      <View style={styles.container}>
        <DashboardHeader />
        <Animated.ScrollView
          ref={scrollRef}
          style={styles.content}
          contentContainerStyle={styles.contentContainer}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.headerBlock}>
            <Text style={styles.title}>{t("profilePageTitle")}</Text>
            <Text style={styles.subtitle}>{t("profilePageSubtitle")}</Text>
          </View>

          {/* Barber profile card */}
          <View style={styles.navCardsBlock}>
            <ProfileNavCard
              title={t("myBarberProfile")}
              subtitle={user.business_name || t("barberProfileSubtitle")}
              badgeText={t("owner")}
              iconName="person"
              iconVariant="dark"
              avatarUri={resolveApiImageUrl(user.profile_image_url)}
              onPress={() => handleRowPress("barberProfile")}
              theme={theme}
              styles={styles}
            />
            {/* Freshy tutorial reels for pros (client sample, Dec 6) */}
            <FreshyForProsCard />
          </View>

          {/* Business Management: every item right on this page (client PDF) */}
          <View style={styles.sectionHeaderBlock}>
            <Text style={styles.sectionHeaderText} accessibilityRole="header">
              {t("businessManagement")}
            </Text>
            <Text style={styles.sectionHeaderSubtitle}>
              {t("bmSubtitle")}
            </Text>
          </View>
          <BusinessManagementGrid scrollableRef={scrollRef} />

          {/* Account settings section */}
          <View style={styles.sectionHeaderBlock}>
            <Text style={styles.sectionHeaderText}>
              {t("accountSettings")}
            </Text>
          </View>

          <View style={styles.settingsListBlock}>
            {accountSettingsRows.map((row, index) => {
              const iconMeta = getIconMeta(row.key);
              return (
                <SettingsRow
                  key={row.key}
                  title={row.title}
                  iconName={iconMeta.name}
                  iconFamily={iconMeta.family}
                  iconVariant={getIconVariant(index)}
                  onPress={() => handleRowPress(row.key)}
                  disabled={row.isDelete && deleteLoading}
                  isDelete={row.isDelete}
                  loading={row.isDelete && deleteLoading}
                  theme={theme}
                  styles={styles}
                />
              );
            })}
          </View>
          <AppVersionLabel />
        </Animated.ScrollView>

        <BuyBusinessPlanModal
          visible={buyPlanModalVisible}
          onClose={() => setBuyPlanModalVisible(false)}
          onViewPlans={handleViewPlans}
        />
      </View>
    );
  }

  /* ════════════════════════════════════════════════
     Guest: same page as before (Account settings, 2-column cards)
     ════════════════════════════════════════════════ */
  if (isGuest) {
    const guestRows = [
      { key: "language", title: t("language") },
      { key: "notifications", title: t("notificationSettings") },
      { key: "rules", title: t("rulesAndTerms") },
      { key: "logout", title: t("signIn") },
    ];
    return (
      <View style={styles.container}>
        <DashboardHeaderClient />
        <ScrollView
          style={styles.content}
          contentContainerStyle={styles.contentContainer}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerBlock}>
            <Text style={styles.title}>{t("accountSettings")}</Text>
            <Text style={styles.subtitle}>
              {t("manageAccountPreferences")}
            </Text>
          </View>
          <View style={styles.gridContainer}>
            {guestRows.map((row, index) => {
              const iconMeta = getIconMeta(row.key);
              return (
                <ProfileSettingCard
                  key={row.key}
                  title={row.title}
                  iconName={iconMeta.name}
                  iconFamily={iconMeta.family}
                  onPress={() => handleRowPress(row.key)}
                  theme={theme}
                  styles={styles}
                  iconVariant={getIconVariant(index)}
                />
              );
            })}
          </View>
          <AppVersionLabel />
        </ScrollView>
      </View>
    );
  }

  /* ════════════════════════════════════════════════
     Customer: Profile header, My Profile Details card, "My activity" grid,
     then the Account settings list
     ════════════════════════════════════════════════ */
  const signedIn = isCustomer && !isGuest;
  const tile = (
    key: ManagementTileKey,
    title?: string,
  ): ManagementTile => ({
    key,
    title,
    onPress: () => handleRowPress(key),
  });

  // My Rank: progress toward the next rank from the server's numbers. Gray
  // lock until the member reaches the Ambassador threshold (still tappable).
  const rankProgress = rank ? getRankProgress(rank) : null;
  const rankTile: ManagementTile = {
    ...tile("myRank"),
    locked:
      !rank ||
      (rank.profile.current_rank === "member" &&
        rank.profile.confirmed_points < rank.thresholds.ambassador),
    progress: rank
      ? rankProgress?.next
        ? {
            ratio: rankProgress.ratio,
            label: t("profileTilePtsProgress", {
              current: formatPoints(rankProgress.current),
              target: formatPoints(rankProgress.target),
            }),
          }
        : {
            ratio: 1,
            label: t("profileTilePts", {
              points: formatPoints(rank.profile.lifetime_confirmed_points),
            }),
          }
      : undefined,
  };
  // Affiliate: gray lock until the server allows product promotion
  const affiliateTile: ManagementTile = {
    ...tile("affiliate"),
    locked: !rank?.profile.can_promote_products,
  };

  // "My activity" grid in the client's order (QA report Fix 01):
  // R1 Orders / Saved / Affiliate, R2 Classes / Memberships / Reviews,
  // R3 Looks / Following / Job applications, R4 Invite a Pro / AI Tools /
  // Payment Methods, R5 My Reels / My Rank. Public Profile lives in My
  // Profile Details; personal information under its Account Info.
  const activityTiles: ManagementTile[] = signedIn
    ? [
        tile("myOrders"),
        tile("savedProducts"),
        affiliateTile,
        tile("myClasses"),
        tile("subscriptions"),
        tile("reviews"),
        tile("myLooks"),
        tile("following"),
        tile("myJobApplications"),
        tile("invitePro"),
        tile("aiTools"),
        tile("paymentMethods"),
        tile("myReels"),
        rankTile,
      ]
    : [];

  // Settings stay a separate list (same rows as the business Profile page)
  const settingsRows: { key: string; title: string; isDelete?: boolean }[] = [
    ...(isCustomer ? [{ key: "country", title: t("country") }] : []),
    { key: "language", title: t("language") },
    { key: "notifications", title: t("notificationSettings") },
    { key: "rules", title: t("rulesAndTerms") },
    ...(!isGuest ? [{ key: "feedback", title: t("feedback") }] : []),
    { key: "logout", title: isGuest ? t("signIn") : t("logOut") },
    ...(!isGuest
      ? [{ key: "delete", title: t("deleteAccount"), isDelete: true }]
      : []),
  ];

  return (
    <View style={styles.container}>
      {userRole === "customer" || isGuest ? (
        <DashboardHeaderClient />
      ) : (
        <DashboardHeader />
      )}
      <Animated.ScrollView
        ref={scrollRef}
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerBlock}>
          <Text style={styles.title} accessibilityRole="header">
            {t("profilePageTitle")}
          </Text>
          <Text style={styles.subtitle}>{t("customerProfileSubtitle")}</Text>
        </View>

        {signedIn ? (
          <View style={styles.navCardsBlock}>
            <ProfileNavCard
              title={t("myProfileDetails")}
              subtitle={t("myProfileDetailsSub")}
              iconName="person"
              iconVariant="cream"
              roundIcon
              darkSubtitle
              avatarUri={resolveApiImageUrl(user.profile_image_url)}
              onPress={() => router.push("/(main)/myProfileDetails" as any)}
              theme={theme}
              styles={styles}
            />
          </View>
        ) : null}

        {activityTiles.length > 0 ? (
          <>
            <View style={styles.sectionHeaderBlock}>
              <Text style={styles.sectionHeaderText} accessibilityRole="header">
                {t("myActivity")}
              </Text>
            </View>
            <ManagementTileGrid
              tiles={activityTiles}
              scrollableRef={scrollRef}
            />
          </>
        ) : null}

        <View style={styles.sectionHeaderBlock}>
          <Text style={styles.sectionHeaderText} accessibilityRole="header">
            {t("accountSettings")}
          </Text>
        </View>
        <View style={styles.settingsListBlock}>
          {settingsRows.map((row, index) => {
            const iconMeta = getIconMeta(row.key);
            return (
              <SettingsRow
                key={row.key}
                title={row.title}
                iconName={iconMeta.name}
                iconFamily={iconMeta.family}
                iconVariant={getIconVariant(index)}
                onPress={() => handleRowPress(row.key)}
                disabled={row.isDelete && deleteLoading}
                isDelete={row.isDelete}
                loading={row.isDelete && deleteLoading}
                theme={theme}
                styles={styles}
              />
            );
          })}
        </View>
        <AppVersionLabel />
      </Animated.ScrollView>

      <BuyBusinessPlanModal
        visible={buyPlanModalVisible}
        onClose={() => setBuyPlanModalVisible(false)}
        onViewPlans={handleViewPlans}
      />
    </View>
  );
}
