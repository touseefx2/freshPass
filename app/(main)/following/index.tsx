// Same screen as dashboard/(home)/favourite, opened from Profile outside the tabs so Back returns to Profile.
// Signed-in customers also get a row to the members they follow (Phase 9 §1: GET /api/fan-profile/following).
import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { MaterialIcons } from "@expo/vector-icons";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import { moderateHeightScale, moderateWidthScale } from "@/src/theme/dimensions";
import FollowingScreen from "../dashboard/(home)/favourite";

export default function ProfileFollowingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const hasToken = useAppSelector((state) => !!state.user.accessToken);
  const isCustomer = useAppSelector((state) => state.user.userRole === "customer");
  const showMembers = hasToken && !isGuest && isCustomer;

  const membersRow = showMembers ? (
    <View style={styles.wrap}>
      <TouchableOpacity
        activeOpacity={0.8}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={t("followingMembersRow")}
        onPress={() =>
          router.push({
            pathname: "/(main)/fanProfile/connections",
            params: { tab: "following" },
          } as any)
        }
      >
        <View style={styles.icon}>
          <MaterialIcons name="people-outline" size={moderateWidthScale(20)} color={theme.darkGreen} />
        </View>
        <Text style={styles.label} numberOfLines={1}>
          {t("followingMembersRow")}
        </Text>
        <MaterialIcons name="chevron-right" size={moderateWidthScale(22)} color={theme.lightGreen} />
      </TouchableOpacity>
    </View>
  ) : null;

  return <FollowingScreen headerExtra={membersRow} />;
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrap: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(16),
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderLight,
      backgroundColor: theme.lightGreen07,
    },
    icon: {
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(18),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.background,
    },
    label: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
  });
