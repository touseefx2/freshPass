import React, { useEffect, useMemo } from "react";
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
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
import type { RankValue } from "@/src/types/rank";
import { RANK_ICON } from "@/src/components/ambassador/parts";

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.55)",
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(24),
    },
    card: {
      width: "100%",
      maxWidth: widthScale(350),
      backgroundColor: theme.background,
      borderRadius: moderateWidthScale(28),
      borderWidth: 1.5,
      borderColor: theme.goldBorder,
      paddingHorizontal: moderateWidthScale(22),
      paddingTop: moderateHeightScale(30),
      paddingBottom: moderateHeightScale(18),
      alignItems: "center",
      shadowColor: theme.shadow,
      shadowOffset: { width: 0, height: moderateHeightScale(8) },
      shadowOpacity: 0.18,
      shadowRadius: moderateWidthScale(20),
      elevation: 10,
    },
    close: {
      position: "absolute",
      top: moderateHeightScale(10),
      right: moderateWidthScale(10),
      width: moderateWidthScale(44),
      height: moderateWidthScale(44),
      alignItems: "center",
      justifyContent: "center",
    },
    iconWrap: {
      width: moderateWidthScale(128),
      height: moderateWidthScale(128),
      alignItems: "center",
      justifyContent: "center",
      marginBottom: moderateHeightScale(14),
    },
    halo: {
      position: "absolute",
      width: moderateWidthScale(112),
      height: moderateWidthScale(112),
      borderRadius: moderateWidthScale(56),
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    circle: {
      width: moderateWidthScale(78),
      height: moderateWidthScale(78),
      borderRadius: moderateWidthScale(39),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: theme.goldenBuy,
    },
    dot: {
      position: "absolute",
      borderRadius: 99,
    },
    eyebrow: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
      letterSpacing: 1.2,
      textTransform: "uppercase",
      marginBottom: moderateHeightScale(6),
    },
    title: {
      fontSize: fontSize.size24,
      lineHeight: fontSize.size24 * 1.25,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    message: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.5,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      textAlign: "center",
    },
    actions: {
      width: "100%",
      marginTop: moderateHeightScale(24),
      gap: moderateHeightScale(4),
    },
    primary: {
      minHeight: heightScale(52),
      borderRadius: moderateWidthScale(26),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(20),
    },
    primaryText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    secondary: {
      minHeight: heightScale(46),
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
  });

/**
 * Rank celebration popup.
 * - `invite`: "You can now apply to become an Ambassador" (Apply now / Later)
 * - `approved`: "You're now an Ambassador" (one OK button)
 */
export default function RankCelebrationModal({
  visible,
  mode,
  rank,
  rankLabel,
  onPrimary,
  onClose,
  onShow,
}: {
  visible: boolean;
  mode: "invite" | "approved";
  rank: RankValue;
  rankLabel: string;
  onPrimary: () => void;
  /** X, Later, Android back */
  onClose: () => void;
  /** The modal is really on screen (iOS can drop a presentation) */
  onShow?: () => void;
}) {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();

  useEffect(() => {
    if (visible) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [visible]);

  const title =
    mode === "invite"
      ? t("rankCelebrateInviteTitle", { rank: rankLabel })
      : t("rankCelebrateApprovedTitle", { rank: rankLabel });
  const message =
    mode === "invite"
      ? t("rankCelebrateInviteText", { rank: rankLabel })
      : t("rankCelebrateApprovedText", { rank: rankLabel });

  const dots = [
    { size: 8, color: theme.goldenBuy, top: 10, left: 14 },
    { size: 6, color: theme.orangeBrown, top: 24, right: 12 },
    { size: 7, color: theme.buttonBack, bottom: 16, left: 10 },
    { size: 5, color: theme.selectCard, bottom: 8, right: 22 },
    { size: 4, color: theme.goldBorder, top: 2, right: 40 },
  ];

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
      onShow={onShow}
    >
      <View style={styles.overlay}>
        <Animated.View entering={ZoomIn.duration(260)} style={styles.card}>
          <TouchableOpacity
            style={styles.close}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("close")}
            hitSlop={8}
          >
            <MaterialCommunityIcons
              name="close"
              size={iconScale(22)}
              color={theme.lightGreen}
            />
          </TouchableOpacity>

          <Animated.View entering={FadeIn.delay(120)} style={styles.iconWrap}>
            <View style={styles.halo} />
            {dots.map((d, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  {
                    width: moderateWidthScale(d.size),
                    height: moderateWidthScale(d.size),
                    backgroundColor: d.color,
                    top: d.top != null ? moderateHeightScale(d.top) : undefined,
                    bottom:
                      d.bottom != null ? moderateHeightScale(d.bottom) : undefined,
                    left: d.left != null ? moderateWidthScale(d.left) : undefined,
                    right:
                      d.right != null ? moderateWidthScale(d.right) : undefined,
                  },
                ]}
              />
            ))}
            <View style={styles.circle}>
              <MaterialCommunityIcons
                name={RANK_ICON[rank]}
                size={iconScale(38)}
                color={theme.goldenBuy}
              />
            </View>
          </Animated.View>

          <Text style={styles.eyebrow}>{t("rankCelebrateEyebrow")}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.message}>{message}</Text>

          <View style={styles.actions}>
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.primary}
              onPress={onPrimary}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>
                {mode === "invite" ? t("rankApplyNow") : t("rankSeeMyPerks")}
              </Text>
            </TouchableOpacity>
            {mode === "invite" ? (
              <TouchableOpacity
                style={styles.secondary}
                onPress={onClose}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryText}>{t("rankLater")}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
