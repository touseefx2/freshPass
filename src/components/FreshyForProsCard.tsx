import React, { useMemo, useState } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Entypo, MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";

/**
 * Pro Profile → "Freshy for Pros" (client sample, Dec 6): opens the Freshy
 * for Pros lessons screen. Same raised card as the My Profile card, slimmer.
 * `audience="customers"` = "Freshy for Customers" on the customer Profile.
 */
export default function FreshyForProsCard({
  style,
  audience = "pros",
}: {
  style?: StyleProp<ViewStyle>;
  audience?: "pros" | "customers";
}) {
  const titleKey =
    audience === "customers" ? "freshyForCustomersTitle" : "freshyForProsTitle";
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [pressed, setPressed] = useState(false);
  const thickness = moderateHeightScale(2.5);

  return (
    <TouchableOpacity
      activeOpacity={1}
      onPress={() =>
        router.push(
          (audience === "customers"
            ? "/(main)/freshyPros?audience=customers"
            : "/(main)/freshyPros") as any,
        )
      }
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      accessibilityLabel={`${t(titleKey)}, ${t("freshyForProsSubtitle")}`}
      style={[styles.pressable, style]}
    >
      <View style={[styles.shadowWrap, pressed && styles.shadowWrapPressed]}>
        <View
          style={[
            styles.base,
            {
              paddingBottom: pressed ? moderateHeightScale(1) : thickness,
              transform: [
                { translateY: pressed ? thickness - moderateHeightScale(1) : 0 },
              ],
            },
          ]}
        >
          <View style={styles.face}>
            <View style={styles.iconTile}>
              <MaterialIcons
                name="play-arrow"
                size={moderateWidthScale(26)}
                color={theme.white}
              />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.title} numberOfLines={1}>
                {t(titleKey)}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {t("freshyForProsSubtitle")}
              </Text>
            </View>
            <Entypo
              name="chevron-small-right"
              size={moderateWidthScale(24)}
              color={theme.darkGreen}
            />
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (theme: Theme) => {
  const radius = moderateWidthScale(14);
  return StyleSheet.create({
    pressable: {
      width: "100%",
    },
    shadowWrap: {
      borderRadius: radius,
      ...Platform.select({
        ios: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.16,
          shadowRadius: moderateWidthScale(6),
        },
        android: { elevation: 4, shadowColor: theme.darkGreen },
        default: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.16,
          shadowRadius: moderateWidthScale(6),
        },
      }),
    },
    shadowWrapPressed: {
      ...Platform.select({
        ios: { shadowOpacity: 0.1, shadowRadius: moderateWidthScale(3) },
        android: { elevation: 2 },
        default: { shadowOpacity: 0.1 },
      }),
    },
    base: {
      borderRadius: radius,
      backgroundColor: theme.lightGreen16,
    },
    face: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      borderRadius: radius,
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.background,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(11),
    },
    iconTile: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    textBlock: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    title: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    subtitle: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen5,
    },
  });
};
