import React, { useEffect, useMemo, useState } from "react";
import {
  I18nManager,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn, SlideInDown } from "react-native-reanimated";
import { Trans, useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import RankMedalLarge, { RankRosette } from "@/src/components/ambassador/RankMedalLarge";
import WebViewModal from "@/src/components/webViewModal";
import { getCachedRank } from "@/src/services/rankService";
import { FanAvatar } from "@/src/components/ambassador/fanParts";
import { GreenActionButton } from "@/src/components/ambassador/shareReelParts";
import { resolveApiImageUrl } from "@/src/utils/media";
import { formatPoints, rankName } from "@/src/utils/rankFormat";
import type { ApplyRank, RankValue } from "@/src/types/rank";

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];
type Row = { icon: Icon; title: string; text: string };

/** Benefit rows from the client's samples (p18 / p22 invitation, p20 approval). */
const INVITE_ROWS: Record<ApplyRank, [Icon, string, string][]> = {
  ambassador: [
    ["crown", "rankInvAmbBadgeTitle", "rankInvAmbBadgeText"],
    ["bullhorn", "rankInvAmbInviteTitle", "rankInvAmbInviteText"],
    ["gift", "rankInvAmbRewardsTitle", "rankInvAmbRewardsText"],
  ],
  affiliate: [
    ["shopping-outline", "rankInvAffPromoteTitle", "rankInvAffPromoteText"],
    ["database", "rankInvAffCommissionTitle", "rankInvAffCommissionText"],
    ["chart-bar", "rankInvAffTrackTitle", "rankInvAffTrackText"],
    ["bullhorn", "rankInvAffToolsTitle", "rankInvAffToolsText"],
  ],
};
const APPROVED_ROWS: Record<ApplyRank, [Icon, string, string][]> = {
  ambassador: [
    ["bullhorn", "rankAppAmbInviteTitle", "rankAppAmbInviteText"],
    ["gift", "rankAppAmbPerksTitle", "rankAppAmbPerksText"],
    ["crown", "rankAppAmbBadgeTitle", "rankAppAmbBadgeText"],
    ["chart-bar", "rankAppAmbTrackTitle", "rankAppAmbTrackText"],
  ],
  affiliate: INVITE_ROWS.affiliate,
};
/** p25 check list on the Affiliate approval screen. */
const AFFILIATE_APPROVED_LINES = [
  "rankAffApprovedLine1",
  "rankAffApprovedLine2",
  "rankAffApprovedLine3",
  "rankAffApprovedLine4",
];

// Program terms: the server's page when it sends one, else FreshPass terms
const GENERAL_TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || "";

/**
 * Rank popups from the client's samples (QA Fix 06/07):
 * - `invite` (p18 / p22): medal, "Congratulations!", benefits, Apply Now /
 *   Maybe Later. Shown once by RankInvitationModalHandler.
 * - `approved` (p20): full screen "You're Now a FreshPass Ambassador!" with
 *   the member's photo + badge, tools & benefits, Go to My Rank.
 */
export default function RankCelebrationModal({
  visible,
  mode,
  rank,
  points,
  onPrimary,
  onClose,
  onShow,
  onViewProfile,
}: {
  visible: boolean;
  mode: "invite" | "approved";
  rank: RankValue;
  /** @deprecated server label; the localized rank name is used */
  rankLabel?: string;
  /** Points reached (invite): from thresholds, never hard-coded */
  points?: number | null;
  onPrimary: () => void;
  /** X, Maybe Later, Android back */
  onClose: () => void;
  /** The modal is really on screen (iOS can drop a presentation) */
  onShow?: () => void;
  /** Approved: "View Profile" (public fan profile) */
  onViewProfile?: () => void;
}) {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const userName = useAppSelector((state) => state.user.name);
  const userPhoto = useAppSelector((state) =>
    resolveApiImageUrl(state.user.profile_image_url),
  );
  const applyRank: ApplyRank = rank === "affiliate" ? "affiliate" : "ambassador";
  const name = rankName(applyRank);
  const [termsOpen, setTermsOpen] = useState(false);

  useEffect(() => {
    if (visible) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [visible]);

  const rows = (list: [Icon, string, string][]): Row[] =>
    list.map(([icon, title, text]) => ({ icon, title: t(title, { rank: name }), text: t(text, { rank: name }) }));

  // Full-screen approval: below the status bar (absolute ignores padding)
  const close = (
    <TouchableOpacity
      style={[styles.close, mode === "approved" && { top: insets.top + moderateHeightScale(4) }]}
      onPress={onClose}
      accessibilityRole="button"
      accessibilityLabel={t("close")}
      hitSlop={8}
    >
      <MaterialCommunityIcons name="close" size={iconScale(28)} color={theme.darkGreen} />
    </TouchableOpacity>
  );

  // Affiliate approval (p25): "You're Approved!" with a check list,
  // Go to Affiliate Dashboard and View Program Terms
  if (mode === "approved" && applyRank === "affiliate") {
    const termsUrl = getCachedRank()?.terms_url || GENERAL_TERMS_URL;
    return (
      <Modal
        visible={visible}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={onClose}
        onShow={onShow}
      >
        <View style={[styles.full, { paddingTop: insets.top }]}>
          <View style={styles.pageBar}>
            <Text style={styles.pageBarTitle} numberOfLines={1} accessibilityRole="header">
              {t("afpTitle")}
            </Text>
            <TouchableOpacity
              style={styles.pageBarClose}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("close")}
              hitSlop={8}
            >
              <MaterialCommunityIcons name="close" size={iconScale(28)} color={theme.darkGreen} />
            </TouchableOpacity>
          </View>
          <ScrollView
            contentContainerStyle={[
              styles.affContent,
              { paddingBottom: insets.bottom + moderateHeightScale(24) },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View entering={FadeIn.duration(300)}>
              <RankRosette />
            </Animated.View>
            <Text style={styles.affTitle}>{t("rankAffApprovedTitle")}</Text>
            <Text style={styles.affSubtitle}>{t("rankAffApprovedText", { rank: name })}</Text>

            <View style={styles.affChecks}>
              {AFFILIATE_APPROVED_LINES.map((key) => (
                <View key={key} style={styles.affCheckRow}>
                  <MaterialCommunityIcons
                    name="check-circle"
                    size={iconScale(24)}
                    color={theme.marketGreen}
                  />
                  <Text style={styles.affCheckText}>{t(key)}</Text>
                </View>
              ))}
            </View>

            <GreenActionButton
              label={t("rankGoToAffiliateDashboard")}
              onPress={onPrimary}
              style={styles.primaryGap}
            />
            {termsUrl ? (
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.laterButton}
                onPress={() => setTermsOpen(true)}
                accessibilityRole="button"
              >
                <Text style={styles.laterText}>{t("rankViewProgramTerms")}</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
          {termsUrl ? (
            <WebViewModal
              visible={termsOpen}
              url={termsUrl}
              title={t("rankTermsTitle", { rank: name })}
              onClose={() => setTermsOpen(false)}
            />
          ) : null}
        </View>
      </Modal>
    );
  }

  if (mode === "approved") {
    return (
      <Modal
        visible={visible}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={onClose}
        onShow={onShow}
      >
        <View style={[styles.full, { paddingTop: insets.top }]}>
          {close}
          <ScrollView
            contentContainerStyle={[
              styles.fullContent,
              { paddingBottom: insets.bottom + moderateHeightScale(24) },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View entering={FadeIn.duration(300)}>
              <RankMedalLarge rank={applyRank} approved />
            </Animated.View>
            <Text style={styles.approvedTitle} accessibilityRole="header">
              {t("rankApprovedTitle", { rank: name })}
            </Text>
            <Text style={styles.subtitle}>{t("rankApprovedText", { rank: name })}</Text>

            <View style={styles.profileCard}>
              <View>
                <FanAvatar uri={userPhoto} name={userName || "?"} size={moderateWidthScale(56)} ring />
              </View>
              <View style={styles.profileInfo}>
                <Text
                  style={styles.profileName}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {userName || ""}
                </Text>
                <View style={styles.profileBadge}>
                  <MaterialCommunityIcons
                    name={applyRank === "affiliate" ? "star" : "crown"}
                    size={iconScale(16)}
                    color={theme.goldTextDark}
                  />
                  <Text
                    style={styles.profileBadgeText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {name}
                  </Text>
                </View>
              </View>
              {onViewProfile ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={onViewProfile}
                  style={styles.viewProfile}
                  accessibilityRole="button"
                >
                  <Text style={styles.viewProfileText} numberOfLines={1}>
                    {t("rankViewProfile")}
                  </Text>
                  <MaterialCommunityIcons
                    name={I18nManager.isRTL ? "chevron-left" : "chevron-right"}
                    size={iconScale(18)}
                    color={theme.darkGreen}
                  />
                </TouchableOpacity>
              ) : null}
            </View>

            <Text style={styles.sectionTitle}>{t("rankApprovedToolsTitle", { rank: name })}</Text>
            <View style={styles.toolsCard}>
              {rows(APPROVED_ROWS[applyRank]).map((row, i) => (
                <View key={row.title} style={[styles.toolRow, i > 0 && styles.toolRowDivider]}>
                  <View style={styles.rowIcon}>
                    <MaterialCommunityIcons name={row.icon} size={iconScale(22)} color={theme.goldTextDark} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>{row.title}</Text>
                    <Text style={styles.rowText}>{row.text}</Text>
                  </View>
                </View>
              ))}
            </View>

            <GreenActionButton
              label={t("rankGoToMyRank")}
              trailingIcon={I18nManager.isRTL ? "arrow-left" : "arrow-right"}
              onPress={onPrimary}
              style={styles.primaryGap}
            />
          </ScrollView>
        </View>
      </Modal>
    );
  }

  const pts = points != null && points > 0 ? formatPoints(points) : null;
  const isAffiliate = applyRank === "affiliate";

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
      onShow={onShow}
    >
      <View style={[styles.overlay, { paddingTop: insets.top + moderateHeightScale(16) }]}>
        <Animated.View entering={SlideInDown.duration(320)} style={styles.sheet}>
          {close}
          <ScrollView
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: insets.bottom + moderateHeightScale(20) },
            ]}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <RankMedalLarge rank={applyRank} />
            <Text
              style={[styles.inviteTitle, isAffiliate && styles.inviteTitleLong]}
              accessibilityRole="header"
            >
              {isAffiliate ? t("rankInvAffTitle", { rank: name }) : t("rankInvAmbTitle")}
            </Text>
            <Text style={styles.subtitle}>
              <Trans
                i18nKey={
                  pts
                    ? isAffiliate
                      ? "rankInvAffText"
                      : "rankInvAmbText"
                    : "rankInvTextNoPoints"
                }
                values={{ points: pts ?? "", rank: name }}
                components={{ b: <Text style={styles.subtitleBold} /> }}
              />
            </Text>

            <View style={styles.benefitsCard}>
              <Text style={styles.benefitsTitle}>{t("rankInvBenefitsTitle", { rank: name })}</Text>
              {rows(INVITE_ROWS[applyRank]).map((row) => (
                <View key={row.title} style={styles.benefitRow}>
                  <View style={styles.rowIcon}>
                    <MaterialCommunityIcons name={row.icon} size={iconScale(24)} color={theme.goldTextDark} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>{row.title}</Text>
                    <Text style={styles.rowText}>{row.text}</Text>
                  </View>
                </View>
              ))}
            </View>

            <GreenActionButton label={t("rankApplyNowTitle")} onPress={onPrimary} style={styles.primaryGap} />
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.laterButton}
              onPress={onClose}
              accessibilityRole="button"
            >
              <Text style={styles.laterText}>{t("rankMaybeLater")}</Text>
            </TouchableOpacity>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.55)",
      justifyContent: "flex-end",
    },
    sheet: {
      maxHeight: "100%",
      backgroundColor: theme.background,
      borderTopLeftRadius: moderateWidthScale(26),
      borderTopRightRadius: moderateWidthScale(26),
      overflow: "hidden",
    },
    sheetContent: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(28),
    },
    full: {
      flex: 1,
      backgroundColor: theme.background,
    },
    fullContent: {
      paddingHorizontal: moderateWidthScale(18),
      paddingTop: moderateHeightScale(36),
    },
    close: {
      position: "absolute",
      zIndex: 2,
      top: moderateHeightScale(8),
      right: moderateWidthScale(8),
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
    },
    inviteTitle: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size32,
      lineHeight: fontSize.size32 * 1.15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    inviteTitleLong: {
      fontSize: fontSize.size26,
      lineHeight: fontSize.size26 * 1.2,
    },
    approvedTitle: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size26,
      lineHeight: fontSize.size26 * 1.2,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    subtitle: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size15,
      lineHeight: fontSize.size15 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      textAlign: "center",
      paddingHorizontal: moderateWidthScale(6),
    },
    subtitleBold: {
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    benefitsCard: {
      marginTop: moderateHeightScale(20),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.tileGoldCream,
      gap: moderateHeightScale(10),
    },
    benefitsTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(2),
    },
    benefitRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(12),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderNormal,
    },
    rowIcon: {
      width: moderateWidthScale(46),
      height: moderateWidthScale(46),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.tileGoldCream,
      alignItems: "center",
      justifyContent: "center",
    },
    rowTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    rowText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    primaryGap: {
      marginTop: moderateHeightScale(22),
    },
    laterButton: {
      marginTop: moderateHeightScale(10),
      minHeight: heightScale(50),
      borderRadius: moderateWidthScale(26),
      borderWidth: 1.5,
      borderColor: theme.darkGreen,
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    laterText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    profileCard: {
      marginTop: moderateHeightScale(20),
      flexDirection: "row",
      // Narrow phones / long languages: View Profile drops to its own line
      // instead of squeezing the name and badge
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: moderateWidthScale(10),
      rowGap: moderateHeightScale(10),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    profileInfo: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minWidth: moderateWidthScale(130),
    },
    profileName: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    profileBadge: {
      marginTop: moderateHeightScale(6),
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      maxWidth: "100%",
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(4),
      borderRadius: 999,
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    profileBadgeText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
    },
    viewProfile: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(2),
      minHeight: 40,
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: 999,
      borderWidth: 1.5,
      borderColor: theme.darkGreen,
      marginStart: "auto",
    },
    viewProfileText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sectionTitle: {
      marginTop: moderateHeightScale(22),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    pageBar: {
      flexDirection: "row",
      alignItems: "center",
      paddingStart: moderateWidthScale(18),
      paddingEnd: moderateWidthScale(8),
      minHeight: 52,
    },
    pageBarTitle: {
      flex: 1,
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    pageBarClose: {
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
    },
    affContent: {
      paddingHorizontal: moderateWidthScale(24),
      paddingTop: moderateHeightScale(12),
    },
    affTitle: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size30,
      lineHeight: fontSize.size30 * 1.2,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    affSubtitle: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size16,
      lineHeight: fontSize.size16 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      textAlign: "center",
    },
    affChecks: {
      marginTop: moderateHeightScale(22),
      paddingVertical: moderateHeightScale(14),
      paddingHorizontal: moderateWidthScale(16),
      gap: moderateHeightScale(12),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    affCheckRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    affCheckText: {
      flex: 1,
      fontSize: fontSize.size15,
      lineHeight: fontSize.size15 * 1.35,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    toolsCard: {
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    toolRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
    },
    toolRowDivider: {
      borderTopWidth: 1,
      borderTopColor: theme.borderNormal,
    },
  });
