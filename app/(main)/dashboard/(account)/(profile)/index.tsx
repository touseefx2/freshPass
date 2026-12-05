import React, { use, useMemo } from "react";
import Logger from "@/src/services/logger";
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import AppImage from "@/src/components/AppImage";
import { useTheme, useAppSelector } from "@/src/hooks/hooks";
import { useTranslation } from "react-i18next";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter, useSegments } from "expo-router";
import { useDispatch } from "react-redux";
import { openFullImageModal } from "@/src/state/slices/generalSlice";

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
      paddingVertical: moderateHeightScale(24),
      alignItems: "center",
    },
    profileImageContainer: {
      width: widthScale(120),
      height: widthScale(120),
      borderRadius: widthScale(60),
      overflow: "hidden",
      marginBottom: moderateHeightScale(16),
      borderWidth: 1,
      borderColor: theme.borderLight,
      marginHorizontal: moderateWidthScale(20),
    },
    profileImage: {
      width: "100%",
      height: "100%",
    },
    nameText: {
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(5),
      marginHorizontal: moderateWidthScale(20),
      textAlign: "center",
    },
    emailText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(24),
      marginHorizontal: moderateWidthScale(20),
      textAlign: "center",
    },
    staffInfoCard: {
      width: "100%",
      backgroundColor: theme.lightGreen1,
      paddingHorizontal: moderateWidthScale(18),
      paddingVertical: moderateHeightScale(14),
      marginVertical: moderateHeightScale(16),
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: theme.borderLight,
    },
    staffInfoText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      lineHeight: moderateHeightScale(22),
    },
    editButtonContainer: {
      width: "30%",
      marginBottom: moderateHeightScale(16),
      marginHorizontal: moderateWidthScale(20),
    },
    editButton: {
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(12),
      paddingHorizontal: moderateWidthScale(20),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
    },
    editButtonText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.buttonText,
    },
    privacyNote: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
      paddingHorizontal: moderateWidthScale(20),
      marginHorizontal: moderateWidthScale(20),
    },
    changePasswordRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      width: "100%",
      paddingHorizontal: moderateWidthScale(20),
    },
    changePasswordText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    line: {
      height: 1,
      width: "100%",
      backgroundColor: theme.borderLight,
      marginVertical: moderateHeightScale(20),
      marginHorizontal: moderateWidthScale(20),
    },
  });

export default function ProfileScreen() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const router = useRouter();
  const dispatch = useDispatch();
  const user = useAppSelector((state) => state.user);

  // Also shown on the main stack as /accountInfo (My Profile Details →
  // Account Info, no tab bar): there the relative links would not resolve
  const segments = useSegments() as string[];
  const onAccountInfo = segments.includes("accountInfo");

  const handleEditPress = () => {
    router.push(
      (onAccountInfo ? "/(main)/accountInfo/editProfile" : "./editProfile") as any,
    );
  };

  const handleChangePasswordPress = () => {
    router.push(
      (onAccountInfo
        ? "/(main)/accountInfo/changePassword"
        : "./changePassword") as any,
    );
  };

  const profileImageUri = user?.profile_image_url
    ? user.profile_image_url.startsWith("http://") ||
      user.profile_image_url.startsWith("https://")
      ? user.profile_image_url
      : process.env.EXPO_PUBLIC_API_BASE_URL + user.profile_image_url
    : "";
  const userName = user.name || "";
  const userEmail = user.email || "";
  const { t } = useTranslation();

  return (
    <View style={styles.container}>
      <StackHeader title={t("profile")} />
      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.profileImageContainer}
          disabled={!profileImageUri}
          onPress={() => {
            if (profileImageUri) {
              dispatch(openFullImageModal({ images: [profileImageUri] }));
            }
          }}
        >
          <AppImage
            uri={profileImageUri}
            style={styles.profileImage}
          />
        </TouchableOpacity>

        <Text style={styles.nameText}>{userName}</Text>
        <Text style={styles.emailText}>{userEmail}</Text>

        <View style={styles.editButtonContainer}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handleEditPress}
            style={styles.editButton}
          >
            <MaterialIcons
              name="edit"
              size={moderateWidthScale(18)}
              color={theme.buttonText}
            />
            <Text style={styles.editButtonText}>{t("edit")}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.privacyNote}>
          {user?.userRole === "staff"
            ? t("privacyNoteStaff")
            : t("privacyNoteBusiness")}
        </Text>

        {user?.userRole === "staff" && (
          <View style={styles.staffInfoCard}>
            <Text style={styles.staffInfoText}>{t("staffInfoText")}</Text>
          </View>
        )}

        {user?.userRole !== "staff" && <View style={styles.line} />}

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleChangePasswordPress}
          style={styles.changePasswordRow}
        >
          <Text style={styles.changePasswordText}>{t("changePassword")}</Text>
          <MaterialIcons
            name="keyboard-arrow-right"
            size={moderateWidthScale(18)}
            color={theme.darkGreen}
          />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
