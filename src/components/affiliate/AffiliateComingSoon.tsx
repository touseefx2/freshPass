import React, { useMemo } from "react";
import {
  I18nManager,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import RankMedalLarge from "@/src/components/ambassador/RankMedalLarge";
import { formatPoints, rankName } from "@/src/utils/rankFormat";
import type { RankData } from "@/src/types/rank";

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

const MEDAL_SCALE = 0.5;

/**
 * Affiliate rank reached while live affiliate commerce is still off (client
 * reference p26, QA Fix 07): "You're an Affiliate!", the rank journey, what
 * Affiliates will be able to do, "Product Promotion – Coming Soon" and ways to
 * keep earning. No earnings, links or payout actions here on purpose.
 */
export default function AffiliateComingSoon({
  rank,
  onPostReel,
  onChallenges,
  style,
}: {
  rank: RankData;
  onPostReel: () => void;
  onChallenges: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { profile, thresholds } = rank;
  const chevron: Icon = I18nManager.isRTL ? "chevron-left" : "chevron-right";

  // Milestones, from the server thresholds (never hard-coded)
  const steps: { key: string; icon: Icon; label: string; sub: string | null; top?: boolean }[] = [
    { key: "member", icon: "account-outline", label: rankName("member"), sub: null },
    {
      key: "ambassador",
      icon: "medal-outline",
      label: rankName("ambassador"),
      sub: t("rankChipPoints", { points: formatPoints(thresholds.ambassador) }),
    },
    {
      key: "affiliate",
      icon: "crown",
      label: rankName("affiliate"),
      sub: t("rankChipPoints", {
        points: formatPoints(thresholds.ambassador + thresholds.affiliate),
      }),
      top: true,
    },
  ];

  const abilities: { icon: Icon; text: string }[] = [
    { icon: "shopping-outline", text: t("afpSoonAbilityPromote") },
    { icon: "video-box", text: t("afpSoonAbilityReels") },
    { icon: "database-outline", text: t("afpSoonAbilityEarn") },
  ];

  return (
    <View style={style}>
      {/* ── Title ── */}
      <View style={styles.titleRow}>
        <MaterialCommunityIcons name="crown-outline" size={iconScale(40)} color={theme.goldenBuy} />
        <View style={styles.flex}>
          <Text style={styles.title} accessibilityRole="header">
            {t("afpTitle")}
          </Text>
          <Text style={styles.titleSub}>{t("afpSoonSub")}</Text>
        </View>
      </View>

      {/* ── You're an Affiliate! ── */}
      <LinearGradient
        colors={[theme.darkGreen, theme.darkGreenDeep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.statusCard}
      >
        <View style={styles.flex}>
          <View style={styles.statusPill}>
            <MaterialCommunityIcons name="check-circle" size={iconScale(18)} color={theme.goldenBuy} />
            <Text style={styles.statusPillText} numberOfLines={1} adjustsFontSizeToFit>
              {t("afpSoonYoureAffiliate", { rank: rankName("affiliate") })}
            </Text>
          </View>
          <Text style={styles.statusText}>
            {t("afpSoonReached", {
              points: formatPoints(profile.lifetime_confirmed_points),
              rank: rankName("affiliate"),
            })}
          </Text>
        </View>
        <View style={styles.medalBox} importantForAccessibility="no-hide-descendants">
          <View style={styles.medalScale}>
            <RankMedalLarge rank="affiliate" icon="crown" glow={false} />
          </View>
        </View>
      </LinearGradient>

      {/* ── Member → Ambassador → Affiliate ── */}
      <View style={styles.stepsRow}>
        {steps.map((step, index) => (
          <React.Fragment key={step.key}>
            {index > 0 ? (
              <MaterialCommunityIcons
                name={I18nManager.isRTL ? "arrow-left" : "arrow-right"}
                size={iconScale(16)}
                color={theme.textMuted}
              />
            ) : null}
            <View
              style={[styles.step, step.top && styles.stepTop]}
              accessible
              accessibilityLabel={[step.label, step.sub, t("rankChipUnlocked")]
                .filter(Boolean)
                .join(", ")}
            >
              <MaterialCommunityIcons
                name={step.icon}
                size={iconScale(22)}
                color={step.top ? theme.white : theme.darkGreen}
              />
              <Text
                style={[styles.stepLabel, step.top && styles.stepLabelTop]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {step.label}
              </Text>
              {step.sub ? (
                <Text
                  style={[styles.stepSub, step.top && styles.stepSubTop]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {step.sub}
                </Text>
              ) : null}
              <View style={styles.stepCheck}>
                <MaterialCommunityIcons name="check" size={iconScale(12)} color={theme.white} />
              </View>
            </View>
          </React.Fragment>
        ))}
      </View>

      {/* ── As an Affiliate, you'll be able to ── */}
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {t("afpSoonAbleTo", { rank: rankName("affiliate") })}
      </Text>
      <View style={styles.abilities}>
        {abilities.map((item, index) => (
          <View key={item.icon} style={[styles.ability, index > 0 && styles.abilityDivider]}>
            <MaterialCommunityIcons name={item.icon} size={iconScale(30)} color={theme.darkGreen} />
            <Text style={styles.abilityText}>{item.text}</Text>
          </View>
        ))}
      </View>

      {/* ── Product Promotion – Coming Soon ── */}
      <LinearGradient
        colors={[theme.darkGreen, theme.darkGreenDeep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.soonCard}
        accessible
        accessibilityLabel={`${t("afpSoonPromotion")}, ${t("comingSoon")}. ${t("afpSoonPromotionText")}`}
      >
        <MaterialCommunityIcons
          name="rocket-launch-outline"
          size={iconScale(46)}
          color={theme.white}
        />
        <View style={styles.soonDivider} />
        <View style={styles.flex}>
          <Text style={styles.soonTitle}>{t("afpSoonPromotion")}</Text>
          <Text style={styles.soonGold}>{t("comingSoon")}</Text>
          <Text style={styles.soonText}>{t("afpSoonPromotionText")}</Text>
        </View>
      </LinearGradient>

      {/* ── Keep Earning & Growing ── */}
      <View style={styles.rule} />
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {t("afpSoonKeepEarning")}
      </Text>
      <Text style={styles.keepText}>{t("afpSoonKeepEarningText")}</Text>
      <View style={styles.actions}>
        {[
          { key: "post", icon: "movie-open-play-outline" as Icon, label: t("afpSoonPostReel"), onPress: onPostReel },
          { key: "challenges", icon: "trophy-outline" as Icon, label: t("afpSoonViewChallenges"), onPress: onChallenges },
        ].map((action) => (
          <TouchableOpacity
            key={action.key}
            activeOpacity={0.8}
            style={styles.action}
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
          >
            <MaterialCommunityIcons name={action.icon} size={iconScale(22)} color={theme.darkGreen} />
            <Text style={styles.actionText} numberOfLines={2}>
              {action.label}
            </Text>
            <MaterialCommunityIcons name={chevron} size={iconScale(20)} color={theme.darkGreen} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const MEDAL_W = moderateWidthScale(240);
const MEDAL_H = moderateWidthScale(170);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    title: {
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    titleSub: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.35,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    statusCard: {
      marginTop: moderateHeightScale(14),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(14),
      paddingStart: moderateWidthScale(14),
      paddingEnd: moderateWidthScale(6),
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      overflow: "hidden",
    },
    statusPill: {
      alignSelf: "flex-start",
      maxWidth: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(5),
      borderRadius: 999,
      borderWidth: 1.5,
      borderColor: theme.goldenBuy,
      backgroundColor: "rgba(255,255,255,0.08)",
    },
    statusPillText: {
      flexShrink: 1,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    statusText: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontMedium,
      color: "rgba(255,255,255,0.88)",
    },
    medalBox: {
      width: MEDAL_W * MEDAL_SCALE,
      height: MEDAL_H * MEDAL_SCALE,
      alignItems: "center",
      justifyContent: "center",
    },
    medalScale: {
      width: MEDAL_W,
      height: MEDAL_H,
      transform: [{ scale: MEDAL_SCALE }],
    },
    stepsRow: {
      marginTop: moderateHeightScale(14),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    step: {
      flex: 1,
      minHeight: heightScale(64),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(4),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.borderNormal,
    },
    stepTop: {
      backgroundColor: theme.goldTextDark,
      borderColor: theme.goldenBuy,
    },
    stepLabel: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    stepLabelTop: {
      color: theme.white,
    },
    stepSub: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    stepSubTop: {
      color: "rgba(255,255,255,0.9)",
    },
    stepCheck: {
      position: "absolute",
      top: -moderateWidthScale(6),
      right: -moderateWidthScale(4),
      width: moderateWidthScale(20),
      height: moderateWidthScale(20),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.successGreen,
      borderWidth: 1.5,
      borderColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    sectionTitle: {
      marginTop: moderateHeightScale(20),
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    abilities: {
      marginTop: moderateHeightScale(10),
      flexDirection: "row",
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.borderNormal,
    },
    ability: {
      flex: 1,
      alignItems: "center",
      gap: moderateHeightScale(6),
      paddingHorizontal: moderateWidthScale(6),
    },
    abilityDivider: {
      borderStartWidth: 1,
      borderStartColor: theme.borderNormal,
    },
    abilityText: {
      textAlign: "center",
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.35,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    soonCard: {
      marginTop: moderateHeightScale(18),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
      padding: moderateWidthScale(16),
      borderRadius: moderateWidthScale(18),
      borderWidth: 2,
      borderColor: theme.goldenBuy,
      shadowColor: theme.goldenBuy,
      shadowOpacity: 0.55,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
    },
    soonDivider: {
      width: 1.5,
      alignSelf: "stretch",
      backgroundColor: theme.goldenBuy,
      opacity: 0.8,
    },
    soonTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    soonGold: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
    },
    soonText: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontMedium,
      color: "rgba(255,255,255,0.88)",
    },
    rule: {
      marginTop: moderateHeightScale(22),
      height: 1,
      backgroundColor: theme.borderNormal,
    },
    keepText: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    actions: {
      marginTop: moderateHeightScale(12),
      flexDirection: "row",
      gap: moderateWidthScale(10),
    },
    action: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      minHeight: heightScale(52),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.borderNormal,
    },
    actionText: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
  });
