import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import ImagePickerModal from "@/src/components/imagePickerModal";
import { RankBadge } from "@/src/components/ambassador/parts";
import { FanAvatar } from "@/src/components/ambassador/fanParts";
import { fetchRank, getCachedRank } from "@/src/services/rankService";
import {
  fetchMyFanProfile,
  isFanProfileSetUp,
  uploadAccountAvatar,
} from "@/src/services/fanProfileService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { setUserDetails } from "@/src/state/slices/userSlice";
import { resolveApiImageUrl } from "@/src/utils/media";
import Logger from "@/src/services/logger";
import type { RankData } from "@/src/types/rank";
import type { FanProfile } from "@/src/types/fanProfile";

/**
 * Customer Profile → My Profile Details (client sample 12-05): photo with
 * camera, name + rank, Account Info (opens Personal information) and the
 * Public Profile (Fan Profile) card. Every action reuses an existing screen.
 */
export default function MyProfileDetailsScreen() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();

  const name = useAppSelector((s) => s.user.name) ?? "";
  const photo = useAppSelector((s) =>
    resolveApiImageUrl(s.user.profile_image_url),
  );
  const signedIn = useAppSelector(
    (s) => s.user.userRole === "customer" && !s.user.isGuest,
  );

  const [rank, setRank] = useState<RankData | null>(() => getCachedRank());
  const userId = useAppSelector((s) => s.user.id);
  const [fan, setFan] = useState<FanProfile | null>(null);
  // null = not known yet
  const [fanSetUp, setFanSetUp] = useState<boolean | null>(null);
  const [fanLoading, setFanLoading] = useState(true);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) {
        setFanLoading(false);
        return;
      }
      let active = true;
      fetchRank()
        .then((data) => {
          if (active) setRank(data);
        })
        .catch((err) => Logger.warn("Profile details rank failed:", err));
      fetchMyFanProfile()
        .then(async (data) => {
          const setUp = await isFanProfileSetUp(data, userId);
          if (!active) return;
          setFan(data);
          setFanSetUp(setUp);
        })
        .catch((err) => Logger.warn("Profile details fan profile failed:", err))
        .finally(() => {
          if (active) setFanLoading(false);
        });
      return () => {
        active = false;
      };
    }, [signedIn, userId]),
  );

  const handlePhoto = async (uri: string) => {
    setPickerVisible(false);
    setPhotoBusy(true);
    try {
      const url = await uploadAccountAvatar(uri, name || fan?.username || "");
      dispatch(setUserDetails({ profile_image_url: url }));
      showBanner(t("fanPhotoUpdated"), "", "success");
    } catch (err) {
      const e = err as { data?: { message?: string }; message?: string } | null;
      showBanner(
        t("fanPhotoFailed"),
        getApiFieldError(err, "avatar") ||
          e?.data?.message ||
          e?.message ||
          t("somethingWentWrong"),
        "error",
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  // Not set up yet → straight to setup; otherwise (or unknown) the own
  // fan profile screen, which also offers setup when it is private
  const isPublic = fan != null && fanSetUp === true;
  const needsSetup = fan != null && fanSetUp === false;
  const openPublicProfile = () => {
    if (needsSetup) {
      router.push({
        pathname: "/(main)/fanProfile/setup",
        params: { mode: "setup" },
      } as any);
    } else {
      router.push("/(main)/fanProfile" as any);
    }
  };
  const publicButtonLabel = needsSetup
    ? t("pdSetUpPublicProfile")
    : isPublic
      ? t("pdViewPublicProfile")
      : t("fanPublicProfile");

  return (
    <View style={styles.container}>
      <StackHeader title={t("myProfileDetails")} />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(32) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Photo, name, rank ── */}
        <View style={styles.card}>
          <View style={styles.profileRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setPickerVisible(true)}
              disabled={photoBusy}
              accessibilityRole="button"
              accessibilityLabel={t("fanChangePhoto")}
              style={styles.avatarWrap}
            >
              {photo ? (
                <FanAvatar
                  uri={photo}
                  name={name || "?"}
                  size={moderateWidthScale(88)}
                />
              ) : (
                // No photo: same person placeholder as the Profile card
                <View style={styles.avatarPlaceholder}>
                  <Ionicons
                    name="person"
                    size={moderateWidthScale(44)}
                    color={theme.darkGreen}
                  />
                </View>
              )}
              {photoBusy ? (
                <View style={styles.photoBusy}>
                  <ActivityIndicator color={theme.white} />
                </View>
              ) : null}
              <View style={styles.cameraBadge}>
                <MaterialCommunityIcons
                  name="camera"
                  size={moderateWidthScale(15)}
                  color={theme.white}
                />
              </View>
            </TouchableOpacity>
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={2}>
                {name}
              </Text>
              {rank ? (
                <RankBadge
                  rank={rank.profile.current_rank}
                  label={rank.profile.current_rank_label}
                  style={styles.rankBadge}
                />
              ) : null}
            </View>
          </View>
        </View>

        {/* ── Account Info → Personal information ── */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => router.push("/(main)/accountInfo" as any)}
          accessibilityRole="button"
          accessibilityLabel={`${t("pdAccountInfo")}, ${t("pdAccountInfoSub")}`}
          style={[styles.card, styles.rowCard]}
        >
          <View
            style={styles.iconCircle}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <Ionicons
              name="person-outline"
              size={moderateWidthScale(28)}
              color={theme.darkGreen}
            />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>{t("pdAccountInfo")}</Text>
            <Text style={styles.cardSub}>{t("pdAccountInfoSub")}</Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={moderateWidthScale(24)}
            color={theme.darkGreen}
            importantForAccessibility="no"
          />
        </TouchableOpacity>

        {/* ── Public Profile (Fan Profile) ── */}
        {signedIn ? (
          <View style={[styles.card, styles.publicCard]}>
            <View style={styles.rowInner}>
              <View
                style={styles.iconCircle}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
              >
                <Ionicons
                  name="globe-outline"
                  size={moderateWidthScale(30)}
                  color={theme.darkGreen}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>
                  {t("pdPublicProfileTitle")}
                </Text>
                <Text style={styles.cardSub}>{t("pdPublicProfileSub")}</Text>
              </View>
            </View>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={openPublicProfile}
              disabled={fanLoading}
              accessibilityRole="button"
              accessibilityLabel={publicButtonLabel}
              accessibilityState={fanLoading ? { busy: true } : undefined}
              style={styles.publicButton}
            >
              <LinearGradient
                colors={[theme.apptMintAccent, theme.darkGreen]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.publicButtonFill}
              >
                {fanLoading ? (
                  <ActivityIndicator color={theme.white} />
                ) : (
                  <Text style={styles.publicButtonText} numberOfLines={1}>
                    {publicButtonLabel}
                  </Text>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>

      <ImagePickerModal
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onImageSelected={(uri) => void handlePhoto(uri)}
        enableEditor
        cropShape="circle"
      />
    </View>
  );
}

const createStyles = (theme: Theme) => {
  const cardShadow = Platform.select({
    ios: {
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(2) },
      shadowOpacity: 0.1,
      shadowRadius: moderateWidthScale(6),
    },
    android: { elevation: 2, shadowColor: theme.darkGreen },
    default: {},
  });

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingTop: moderateHeightScale(16),
      paddingHorizontal: moderateWidthScale(16),
      gap: moderateHeightScale(14),
    },
    card: {
      borderRadius: moderateWidthScale(20),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.surfaceRaised,
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(16),
      ...cardShadow,
    },
    profileRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(16),
    },
    avatarWrap: {
      width: moderateWidthScale(88),
      height: moderateWidthScale(88),
    },
    avatarPlaceholder: {
      width: moderateWidthScale(88),
      height: moderateWidthScale(88),
      borderRadius: moderateWidthScale(44),
      backgroundColor: theme.goldenBuy + "59",
      alignItems: "center",
      justifyContent: "center",
    },
    photoBusy: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: moderateWidthScale(44),
      backgroundColor: "rgba(0,0,0,0.35)",
      alignItems: "center",
      justifyContent: "center",
    },
    cameraBadge: {
      position: "absolute",
      right: -moderateWidthScale(2),
      bottom: -moderateWidthScale(2),
      width: moderateWidthScale(30),
      height: moderateWidthScale(30),
      borderRadius: moderateWidthScale(15),
      borderWidth: 2,
      borderColor: theme.surfaceRaised,
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    name: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    rankBadge: {
      alignSelf: "flex-start",
      marginTop: moderateHeightScale(8),
    },
    rowCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
    },
    rowInner: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
    },
    // Pale gold circle behind the outline icons (client sample)
    iconCircle: {
      width: moderateWidthScale(58),
      height: moderateWidthScale(58),
      borderRadius: moderateWidthScale(29),
      backgroundColor: theme.goldenBuy + "59",
      alignItems: "center",
      justifyContent: "center",
    },
    cardTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    cardSub: {
      marginTop: moderateHeightScale(3),
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    publicCard: {
      backgroundColor: theme.mintTint,
    },
    publicButton: {
      marginTop: moderateHeightScale(18),
      marginHorizontal: moderateWidthScale(18),
      borderRadius: moderateWidthScale(28),
      backgroundColor: theme.darkGreen,
      ...Platform.select({
        ios: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: moderateHeightScale(4) },
          shadowOpacity: 0.3,
          shadowRadius: moderateWidthScale(6),
        },
        android: { elevation: 4 },
        default: {},
      }),
    },
    // Green gradient pill (client sample), 52pt tall
    publicButtonFill: {
      minHeight: moderateHeightScale(52),
      borderRadius: moderateWidthScale(28),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(16),
    },
    publicButtonText: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
  });
};
