import React, { useEffect, useMemo } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import Logger from "@/src/services/logger";
import { useTranslation } from "react-i18next";

type ForceUpdateScreenProps = {
  message: string;
  currentVersion: string;
  minVersion: string;
  storeUrl: string;
  onRecheck: () => void;
  rechecking?: boolean;
};

const BADGE_SIZE = widthScale(112);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    scroll: {
      flexGrow: 1,
    },
    hero: {
      alignItems: "center",
      paddingBottom: moderateHeightScale(76),
      borderBottomLeftRadius: moderateWidthScale(36),
      borderBottomRightRadius: moderateWidthScale(36),
      overflow: "hidden",
    },
    heroGlow: {
      position: "absolute",
      width: widthScale(320),
      height: widthScale(320),
      borderRadius: widthScale(160),
      backgroundColor: "rgba(229, 200, 114, 0.08)",
      bottom: -widthScale(150),
    },
    logo: {
      width: widthScale(150),
      height: widthScale(150) * (105 / 468),
      marginBottom: moderateHeightScale(28),
    },
    badgeWrap: {
      width: BADGE_SIZE,
      height: BADGE_SIZE,
      alignItems: "center",
      justifyContent: "center",
    },
    pulseRing: {
      position: "absolute",
      width: BADGE_SIZE,
      height: BADGE_SIZE,
      borderRadius: BADGE_SIZE / 2,
      borderWidth: 2,
      borderColor: theme.goldenBuy,
    },
    badgeOuter: {
      width: BADGE_SIZE * 0.82,
      height: BADGE_SIZE * 0.82,
      borderRadius: BADGE_SIZE,
      backgroundColor: "rgba(254, 250, 224, 0.1)",
      borderWidth: 1,
      borderColor: "rgba(254, 250, 224, 0.18)",
      alignItems: "center",
      justifyContent: "center",
    },
    badgeInner: {
      width: BADGE_SIZE * 0.6,
      height: BADGE_SIZE * 0.6,
      borderRadius: BADGE_SIZE,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: theme.goldGlow,
      shadowOpacity: 0.6,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    card: {
      marginTop: -moderateHeightScale(52),
      marginHorizontal: moderateWidthScale(20),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(24),
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(22),
      paddingBottom: moderateHeightScale(20),
      shadowColor: theme.shadow,
      shadowOpacity: 0.08,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 4,
    },
    pill: {
      alignSelf: "center",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      backgroundColor: theme.orangeBrown01,
      borderRadius: 999,
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(5),
      marginBottom: moderateHeightScale(12),
    },
    pillDot: {
      width: widthScale(6),
      height: widthScale(6),
      borderRadius: widthScale(3),
      backgroundColor: theme.selectCard,
    },
    pillText: {
      fontFamily: fonts.fontMedium,
      fontSize: fontSize.size12,
      color: theme.orangeBrownText,
      letterSpacing: 0.4,
      textTransform: "uppercase",
    },
    title: {
      fontFamily: fonts.fontExtraBold,
      fontSize: fontSize.size26,
      color: theme.darkGreen,
      textAlign: "center",
      marginBottom: moderateHeightScale(8),
    },
    message: {
      fontFamily: fonts.fontRegular,
      fontSize: fontSize.size15,
      color: theme.lightGreen,
      textAlign: "center",
      lineHeight: fontSize.size15 * 1.45,
    },
    versionRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: moderateHeightScale(20),
      backgroundColor: theme.background,
      borderRadius: moderateWidthScale(16),
      padding: moderateWidthScale(6),
    },
    versionBox: {
      flex: 1,
      alignItems: "center",
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(12),
    },
    versionBoxNew: {
      backgroundColor: theme.darkGreen,
    },
    versionLabel: {
      fontFamily: fonts.fontRegular,
      fontSize: fontSize.size12,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(4),
    },
    versionLabelNew: {
      color: "rgba(254, 250, 224, 0.75)",
    },
    versionValue: {
      fontFamily: fonts.fontBold,
      fontSize: fontSize.size20,
      color: theme.lightGreen,
      textDecorationLine: "line-through",
      textDecorationColor: "rgba(40, 54, 24, 0.35)",
    },
    versionValueNew: {
      color: theme.goldenBuy,
      textDecorationLine: "none",
    },
    arrowCircle: {
      width: widthScale(30),
      height: widthScale(30),
      borderRadius: widthScale(15),
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
      marginHorizontal: moderateWidthScale(6),
      borderWidth: 1,
      borderColor: theme.darkGreen15,
    },
    perks: {
      marginTop: moderateHeightScale(18),
      gap: moderateHeightScale(12),
    },
    perkRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    perkIcon: {
      width: widthScale(34),
      height: widthScale(34),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.orangeBrown01,
      alignItems: "center",
      justifyContent: "center",
    },
    perkText: {
      flex: 1,
      fontFamily: fonts.fontMedium,
      fontSize: fontSize.size14,
      color: theme.darkGreen,
    },
    actions: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(24),
    },
    primaryButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(10),
      backgroundColor: theme.buttonBack,
      borderRadius: moderateWidthScale(16),
      minHeight: moderateHeightScale(56),
      paddingHorizontal: moderateWidthScale(20),
      shadowColor: theme.buttonBack,
      shadowOpacity: 0.35,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 5,
    },
    primaryText: {
      fontFamily: fonts.fontBold,
      fontSize: fontSize.size17,
      color: theme.white,
    },
    secondaryButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(10),
      minHeight: moderateHeightScale(48),
    },
    secondaryText: {
      fontFamily: fonts.fontMedium,
      fontSize: fontSize.size15,
      color: theme.buttonBack,
    },
    safeNote: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      marginTop: moderateHeightScale(6),
    },
    safeNoteText: {
      fontFamily: fonts.fontRegular,
      fontSize: fontSize.size12,
      color: theme.lightGreen,
    },
  });

export default function ForceUpdateScreen({
  message,
  currentVersion,
  minVersion,
  storeUrl,
  onRecheck,
  rechecking = false,
}: ForceUpdateScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors as Theme), [colors]);
  const theme = colors as Theme;

  // Soft gold ring pulsing out of the badge
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [pulse]);
  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.7 * (1 - pulse.value),
    transform: [{ scale: 0.8 + pulse.value * 0.45 }],
  }));

  const handleUpdatePress = async () => {
    if (!storeUrl?.trim()) {
      Logger.warn("[ForceUpdateScreen] Store URL is empty");
      return;
    }

    try {
      await Linking.openURL(storeUrl);
    } catch (error) {
      Logger.error("[ForceUpdateScreen] Failed to open store URL:", error);
    }
  };

  const isIos = Platform.OS === "ios";
  const storeLabel = isIos
    ? t("forceUpdateOpenAppStore")
    : t("forceUpdateOpenGooglePlay");

  const perks: {
    icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
    label: string;
  }[] = [
    { icon: "star-four-points-outline", label: t("forceUpdatePerkFeatures") },
    { icon: "lightning-bolt-outline", label: t("forceUpdatePerkFaster") },
    { icon: "shield-check-outline", label: t("forceUpdatePerkSecure") },
  ];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + moderateHeightScale(20) },
        ]}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={[theme.darkGreen, theme.darkGreen, theme.buttonBack]}
          locations={[0, 0.35, 1]}
          style={[
            styles.hero,
            { paddingTop: insets.top + moderateHeightScale(20) },
          ]}
        >
          <View style={styles.heroGlow} />
          <Image
            source={require("@/assets/images/logo3d.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <View style={styles.badgeWrap}>
            <Animated.View style={[styles.pulseRing, pulseStyle]} />
            <View style={styles.badgeOuter}>
              <LinearGradient
                colors={[theme.goldGlowRim, theme.orangeBrown]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.badgeInner}
              >
                <MaterialCommunityIcons
                  name="rocket-launch"
                  size={iconScale(30)}
                  color={theme.darkGreen}
                />
              </LinearGradient>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.card}>
          <View style={styles.pill}>
            <View style={styles.pillDot} />
            <Text style={styles.pillText}>{t("forceUpdateBadge")}</Text>
          </View>

          <Text style={styles.title}>{t("forceUpdateTitle")}</Text>
          <Text style={styles.message}>{message}</Text>

          <View style={styles.versionRow}>
            <View style={styles.versionBox}>
              <Text style={styles.versionLabel}>
                {t("forceUpdateYourVersion")}
              </Text>
              <Text style={styles.versionValue}>{currentVersion || "—"}</Text>
            </View>
            <View style={styles.arrowCircle}>
              <Ionicons
                name="arrow-forward"
                size={iconScale(16)}
                color={theme.darkGreen}
              />
            </View>
            <View style={[styles.versionBox, styles.versionBoxNew]}>
              <Text style={[styles.versionLabel, styles.versionLabelNew]}>
                {t("forceUpdateRequiredVersion")}
              </Text>
              <Text style={[styles.versionValue, styles.versionValueNew]}>
                {minVersion || "—"}
              </Text>
            </View>
          </View>

          <View style={styles.perks}>
            {perks.map((perk) => (
              <View key={perk.icon} style={styles.perkRow}>
                <View style={styles.perkIcon}>
                  <MaterialCommunityIcons
                    name={perk.icon}
                    size={iconScale(18)}
                    color={theme.selectCard}
                  />
                </View>
                <Text style={styles.perkText}>{perk.label}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={handleUpdatePress}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={storeLabel}
          >
            <Ionicons
              name={isIos ? "logo-apple-appstore" : "logo-google-playstore"}
              size={iconScale(20)}
              color={theme.white}
            />
            <Text style={styles.primaryText}>{storeLabel}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={onRecheck}
            disabled={rechecking}
            activeOpacity={0.7}
            accessibilityRole="button"
          >
            {rechecking ? (
              <ActivityIndicator color={theme.buttonBack} />
            ) : (
              <>
                <Ionicons
                  name="refresh"
                  size={iconScale(16)}
                  color={theme.buttonBack}
                />
                <Text style={styles.secondaryText}>
                  {t("forceUpdateAlreadyUpdated")}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.safeNote}>
            <Ionicons
              name="lock-closed-outline"
              size={iconScale(12)}
              color={theme.lightGreen}
            />
            <Text style={styles.safeNoteText}>{t("forceUpdateSafeNote")}</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
