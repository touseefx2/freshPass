import React, { useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn } from "react-native-reanimated";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { FlowTextField } from "@/src/components/reelFlow/detailsFields";
import { RANK_ICON } from "@/src/components/ambassador/parts";
import { applyForRank, emitRankSignal } from "@/src/services/rankService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { resetToDashboardHome } from "@/src/utils/navigation";
import { rankName } from "@/src/utils/rankFormat";
import {
  RANK_APPLY_CHANNELS,
  RANK_PROMOTION_PLAN_MAX,
  RANK_REASON_MAX,
  type ApplyRank,
  type RankApplyChannel,
} from "@/src/types/rank";

const CHANNEL_META: Record<
  RankApplyChannel,
  { labelKey: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"] }
> = {
  freshpass: { labelKey: "rankChannelFreshpass", icon: "storefront-outline" },
  instagram: { labelKey: "rankChannelInstagram", icon: "instagram" },
  tiktok: { labelKey: "rankChannelTiktok", icon: "music-note" },
  facebook: { labelKey: "rankChannelFacebook", icon: "facebook" },
  youtube: { labelKey: "rankChannelYoutube", icon: "youtube" },
};

type FieldErrors = {
  reason?: string | null;
  promotion_plan?: string | null;
  channels?: string | null;
  terms?: string | null;
};

/**
 * Apply for Ambassador / Affiliate (POST /api/rank/apply). Ambassador:
 * reason + terms. Affiliate adds a promotion plan and the channels.
 */
export default function RankApplyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ rank?: string; from?: string }>();
  const rank: ApplyRank = params.rank === "affiliate" ? "affiliate" : "ambassador";
  const isAffiliate = rank === "affiliate";
  const name = useAppSelector((state) => state.user.name);
  const email = useAppSelector((state) => state.user.email);
  const phone = useAppSelector((state) => state.user.phone);

  const [reason, setReason] = useState("");
  const [plan, setPlan] = useState("");
  const [channels, setChannels] = useState<RankApplyChannel[]>([]);
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const submittingRef = useRef(false);

  const toggleChannel = useCallback((channel: RankApplyChannel) => {
    setChannels((prev) =>
      prev.includes(channel) ? prev.filter((c) => c !== channel) : [...prev, channel],
    );
    setErrors((prev) => ({ ...prev, channels: null }));
  }, []);

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (!reason.trim()) next.reason = t("rankApplyReasonRequired");
    if (isAffiliate && !plan.trim()) next.promotion_plan = t("rankApplyPlanRequired");
    if (isAffiliate && channels.length === 0) next.channels = t("rankApplyChannelsRequired");
    if (!terms) next.terms = t("rankApplyTermsRequired");
    return next;
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    const local = validate();
    setFormError(null);
    if (Object.values(local).some(Boolean)) {
      setErrors(local);
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setErrors({});
    try {
      await applyForRank({
        rank,
        reason,
        promotion_plan: isAffiliate ? plan : undefined,
        channels: isAffiliate ? channels : undefined,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      emitRankSignal("rankChanged");
      setSubmitted(true);
    } catch (err) {
      const fieldErrors: FieldErrors = {
        reason: getApiFieldError(err, "reason"),
        promotion_plan: getApiFieldError(err, "promotion_plan"),
        channels: getApiFieldError(err, "channels"),
        terms: getApiFieldError(err, "terms_accepted"),
      };
      setErrors(fieldErrors);
      const anyField = Object.values(fieldErrors).some(Boolean);
      const e = err as { data?: { message?: string }; message?: string } | null;
      // Not-eligible / wrong rank come as a plain 422 message
      setFormError(
        anyField
          ? null
          : getApiFieldError(err, "rank") ||
              e?.data?.message ||
              e?.message ||
              t("somethingWentWrong"),
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const targetName = rankName(rank);

  if (submitted) {
    const steps = [
      { icon: "check" as const, title: t("rankStepSubmitted"), text: t("rankStepSubmittedText"), state: "done" },
      { icon: "progress-clock" as const, title: t("rankStepReview"), text: t("rankStepReviewText"), state: "current" },
      { icon: RANK_ICON[rank], title: t("rankStepDecision", { rank: targetName }), text: t("rankStepDecisionText"), state: "next" },
    ];
    return (
      <View style={styles.container}>
        <StackHeader title={t("rankApplyTitle", { rank: targetName })} />
        <Animated.ScrollView
          entering={FadeIn.duration(250)}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + moderateHeightScale(28) },
          ]}
        >
          <View style={styles.successTop}>
            <View style={styles.successCircle}>
              <MaterialCommunityIcons
                name="send-check-outline"
                size={iconScale(36)}
                color={theme.goldenBuy}
              />
            </View>
            <Text style={styles.successTitle} accessibilityRole="header">
              {t("rankApplySentTitle")}
            </Text>
            <Text style={styles.successText}>
              {t("rankApplySentText", { rank: targetName })}
            </Text>
          </View>
          <FlowCard style={styles.timeline}>
            {steps.map((step, index) => (
              <View key={step.title} style={styles.tlRow}>
                <View style={styles.tlRail}>
                  <View
                    style={[
                      styles.tlDot,
                      step.state === "done" && styles.tlDotDone,
                      step.state === "current" && styles.tlDotCurrent,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={step.icon}
                      size={iconScale(16)}
                      color={step.state === "next" ? theme.lightGreen : theme.goldenBuy}
                    />
                  </View>
                  {index < steps.length - 1 ? <View style={styles.tlLine} /> : null}
                </View>
                <View style={[styles.tlBody, index < steps.length - 1 && styles.tlBodyGap]}>
                  <Text style={styles.tlTitle}>{step.title}</Text>
                  <Text style={styles.tlText}>{step.text}</Text>
                </View>
              </View>
            ))}
          </FlowCard>
          <View style={styles.successActions}>
            <FlowButton
              label={t("rankBackToMyRank")}
              icon="star-outline"
              onPress={() => {
                // Opened from My Rank: go back to it (it reloads on focus).
                // From the popup / a push: swap this screen for My Rank.
                if (params.from === "myRank" && router.canGoBack()) router.back();
                else router.replace("/(main)/rank" as any);
              }}
            />
            <FlowButton
              variant="outline"
              label={t("goToHome")}
              icon="home"
              onPress={resetToDashboardHome}
            />
          </View>
        </Animated.ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StackHeader title={t("rankApplyTitle", { rank: targetName })} />
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        bottomOffset={moderateHeightScale(24)}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Intro ── */}
        <View style={styles.intro}>
          <View style={styles.introIcon}>
            <MaterialCommunityIcons
              name={RANK_ICON[rank]}
              size={iconScale(26)}
              color={theme.goldenBuy}
            />
          </View>
          <View style={styles.flex}>
            <Text style={styles.introTitle}>
              {t("rankApplyIntroTitle", { rank: targetName })}
            </Text>
            <Text style={styles.introText}>
              {isAffiliate ? t("rankApplyIntroAffiliate") : t("rankApplyIntroAmbassador")}
            </Text>
          </View>
        </View>

        {/* ── Account (read-only, from the account) ── */}
        <Text style={styles.sectionTitle}>{t("rankApplyYourDetails")}</Text>
        <FlowCard style={styles.accountCard}>
          {[
            { icon: "account-outline" as const, value: name },
            { icon: "email-outline" as const, value: email },
            { icon: "phone-outline" as const, value: phone },
          ]
            .filter((row) => !!row.value)
            .map((row) => (
              <View key={row.icon} style={styles.accountRow}>
                <MaterialCommunityIcons
                  name={row.icon}
                  size={iconScale(18)}
                  color={theme.buttonBack}
                />
                <Text style={styles.accountText} numberOfLines={1}>
                  {row.value}
                </Text>
              </View>
            ))}
          <Text style={styles.accountNote}>{t("rankApplyDetailsNote")}</Text>
        </FlowCard>

        {/* ── Reason ── */}
        <FlowTextField
          label={t("rankApplyReason")}
          required
          maxCount={RANK_REASON_MAX}
          multiline
          value={reason}
          onChangeText={(text) => {
            setReason(text);
            if (errors.reason) setErrors((prev) => ({ ...prev, reason: null }));
          }}
          placeholder={
            isAffiliate ? t("rankApplyReasonPhAffiliate") : t("rankApplyReasonPhAmbassador")
          }
          error={errors.reason}
          containerStyle={styles.field}
        />

        {isAffiliate ? (
          <>
            <FlowTextField
              label={t("rankApplyPlan")}
              required
              maxCount={RANK_PROMOTION_PLAN_MAX}
              multiline
              value={plan}
              onChangeText={(text) => {
                setPlan(text);
                if (errors.promotion_plan) {
                  setErrors((prev) => ({ ...prev, promotion_plan: null }));
                }
              }}
              placeholder={t("rankApplyPlanPh")}
              error={errors.promotion_plan}
              containerStyle={styles.field}
            />

            <Text style={styles.fieldLabel}>
              {t("rankApplyChannels")}
              <Text style={{ color: theme.selectCard }}> *</Text>
            </Text>
            <Text style={styles.fieldHelper}>{t("rankApplyChannelsHelper")}</Text>
            <View style={styles.chips}>
              {RANK_APPLY_CHANNELS.map((channel) => {
                const selected = channels.includes(channel);
                const meta = CHANNEL_META[channel];
                return (
                  <TouchableOpacity
                    key={channel}
                    activeOpacity={0.8}
                    onPress={() => toggleChannel(channel)}
                    style={[styles.chip, selected && styles.chipSelected]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={t(meta.labelKey)}
                  >
                    <MaterialCommunityIcons
                      name={selected ? "check" : meta.icon}
                      size={iconScale(16)}
                      color={selected ? theme.white : theme.darkGreen}
                    />
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                      {t(meta.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {errors.channels ? (
              <Text style={styles.errorText} accessibilityLiveRegion="polite">
                {errors.channels}
              </Text>
            ) : null}
          </>
        ) : null}

        {/* ── Terms ── */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            setTerms((v) => !v);
            if (errors.terms) setErrors((prev) => ({ ...prev, terms: null }));
          }}
          style={[styles.terms, !!errors.terms && styles.termsError]}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: terms }}
        >
          <View style={[styles.checkbox, terms && styles.checkboxOn]}>
            {terms ? (
              <MaterialCommunityIcons name="check" size={iconScale(16)} color={theme.white} />
            ) : null}
          </View>
          <Text style={styles.termsText}>
            {t("rankApplyTerms", { rank: targetName })}
          </Text>
        </TouchableOpacity>
        {errors.terms ? (
          <Text style={styles.errorText} accessibilityLiveRegion="polite">
            {errors.terms}
          </Text>
        ) : null}

        {formError ? (
          <InfoNote tone="error" icon="error-outline" text={formError} style={styles.field} />
        ) : null}

        <FlowButton
          label={t("rankApplySubmit")}
          icon="send"
          loading={submitting}
          disabled={submitting}
          onPress={() => void handleSubmit()}
          style={styles.submit}
        />
        <Text style={styles.submitNote}>{t("rankApplySubmitNote")}</Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    flex: { flex: 1 },
    intro: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
      backgroundColor: theme.darkGreen,
      borderRadius: moderateWidthScale(20),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      padding: moderateWidthScale(16),
    },
    introIcon: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(26),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.orangeBrown30,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    introTitle: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    introText: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    sectionTitle: {
      marginTop: moderateHeightScale(22),
      marginBottom: moderateHeightScale(8),
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    accountCard: {
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(8),
    },
    accountRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    accountText: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    accountNote: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    field: {
      marginTop: moderateHeightScale(18),
    },
    fieldLabel: {
      marginTop: moderateHeightScale(18),
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    fieldHelper: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(10),
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      minHeight: heightScale(42),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    chipSelected: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.darkGreen,
    },
    chipText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    chipTextSelected: {
      color: theme.white,
      fontFamily: fonts.fontBold,
    },
    terms: {
      marginTop: moderateHeightScale(22),
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.surfaceRaised,
    },
    termsError: {
      borderColor: theme.red,
    },
    checkbox: {
      width: moderateWidthScale(24),
      height: moderateWidthScale(24),
      borderRadius: moderateWidthScale(6),
      borderWidth: 2,
      borderColor: theme.buttonBack,
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxOn: {
      backgroundColor: theme.buttonBack,
    },
    termsText: {
      flex: 1,
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    errorText: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.red,
    },
    submit: {
      marginTop: moderateHeightScale(24),
    },
    submitNote: {
      marginTop: moderateHeightScale(10),
      textAlign: "center",
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    successTop: {
      alignItems: "center",
      paddingVertical: moderateHeightScale(16),
      gap: moderateHeightScale(8),
    },
    successCircle: {
      width: moderateWidthScale(80),
      height: moderateWidthScale(80),
      borderRadius: moderateWidthScale(40),
      backgroundColor: theme.darkGreen,
      borderWidth: 2,
      borderColor: theme.goldBorder,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: moderateHeightScale(6),
    },
    successTitle: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    successText: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.5,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      textAlign: "center",
      paddingHorizontal: moderateWidthScale(8),
    },
    timeline: {
      marginTop: moderateHeightScale(12),
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(16),
      borderRadius: moderateWidthScale(18),
    },
    tlRow: {
      flexDirection: "row",
      gap: moderateWidthScale(12),
    },
    tlRail: {
      alignItems: "center",
    },
    tlDot: {
      width: moderateWidthScale(32),
      height: moderateWidthScale(32),
      borderRadius: moderateWidthScale(16),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen07,
      borderWidth: 1,
      borderColor: theme.lightGreen015,
    },
    tlDotDone: {
      backgroundColor: theme.buttonBack,
      borderColor: theme.buttonBack,
    },
    tlDotCurrent: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.goldBorder,
      borderWidth: 2,
    },
    tlLine: {
      flex: 1,
      width: 2,
      minHeight: moderateHeightScale(16),
      backgroundColor: theme.lightGreen015,
      marginVertical: moderateHeightScale(4),
    },
    tlBody: {
      flex: 1,
      paddingTop: moderateHeightScale(4),
      gap: moderateHeightScale(2),
    },
    tlBodyGap: {
      paddingBottom: moderateHeightScale(14),
    },
    tlTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    tlText: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    successActions: {
      marginTop: moderateHeightScale(24),
      gap: moderateHeightScale(10),
    },
  });
