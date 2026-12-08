import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { FontAwesome5, MaterialCommunityIcons } from "@expo/vector-icons";
import { LeafLogo } from "@/assets/icons";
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
import { InfoNote } from "@/src/components/reelFlow/flowParts";
import WebViewModal from "@/src/components/webViewModal";
import { GreenActionButton } from "@/src/components/ambassador/shareReelParts";
import {
  applyForRank,
  emitRankSignal,
  getCachedRank,
} from "@/src/services/rankService";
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

const CHANNEL_META: Record<RankApplyChannel, { labelKey: string }> = {
  freshpass: { labelKey: "rankChannelFreshpass" },
  instagram: { labelKey: "rankChannelInstagram" },
  tiktok: { labelKey: "rankChannelTiktok" },
  facebook: { labelKey: "rankChannelFacebook" },
  youtube: { labelKey: "rankChannelYoutube" },
};

/** Brand colours for the channel logos (p23); not theme colours on purpose. */
const BRAND = {
  instagram: "#E1306C",
  tiktok: "#111111",
  facebook: "#1877F2",
  youtube: "#FF0000",
} as const;

/** Channel logo on the p23 tiles: the FreshPass leaf, then brand icons. */
function ChannelIcon({ channel }: { channel: RankApplyChannel }) {
  const size = iconScale(20);
  if (channel === "freshpass") return <LeafLogo width={size} height={size} />;
  if (channel === "tiktok") {
    return <FontAwesome5 name="tiktok" size={iconScale(17)} color={BRAND.tiktok} brand />;
  }
  return <MaterialCommunityIcons name={channel} size={size} color={BRAND[channel]} />;
}

type FieldErrors = {
  reason?: string | null;
  promotion_plan?: string | null;
  channels?: string | null;
  terms?: string | null;
  accurate?: string | null;
};

// Program terms: the server's page when it sends one, else FreshPass terms
const GENERAL_TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || "";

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
  const [accurate, setAccurate] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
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
    // Affiliate (p23) has no "about you" box (reason optional on the server)
    if (!isAffiliate && !reason.trim()) next.reason = t("rankApplyReasonRequired");
    if (isAffiliate && !plan.trim()) next.promotion_plan = t("rankApplyPlanRequired");
    if (isAffiliate && channels.length === 0) next.channels = t("rankApplyChannelsRequired");
    if (!terms) next.terms = t("rankApplyTermsRequired");
    if (!accurate) next.accurate = t("rankApplyAccurateRequired");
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
      const application = await applyForRank({
        rank,
        // Affiliate (p23) has no reason box; the server takes it as optional
        reason: isAffiliate ? "" : reason,
        promotion_plan: isAffiliate ? plan : undefined,
        channels: isAffiliate ? channels : undefined,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      emitRankSignal("rankChanged");
      // Approved at once (client 12-08: automatic activation): no review
      // step, My Rank shows "You're now …" from fresh data
      if (application?.status === "approved") {
        router.dismissTo({
          pathname: "/(main)/rank",
          params: { celebrate: "1" },
        } as any);
        return;
      }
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
  const termsUrl = getCachedRank()?.terms_url || GENERAL_TERMS_URL;
  // "Learn About the Program" (p24): only when the server sends the text
  const hasLearn = getCachedRank()?.learn != null;
  const firstName = (name ?? "").trim().split(/\s+/)[0] ?? "";

  if (submitted) {
    const steps = [
      { title: t("rankTrackSubmitted"), text: t("rankTrackSubmittedText"), state: "done" as const },
      { title: t("rankTrackReview"), text: t("rankTrackReviewText"), state: "current" as const },
      {
        title: t("rankTrackApproval"),
        text: t("rankTrackApprovalText", { rank: targetName }),
        state: "next" as const,
      },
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
            <View style={styles.sealWrap}>
              <View style={[styles.sealTail, styles.sealTailStart]} />
              <View style={[styles.sealTail, styles.sealTailEnd]} />
              <MaterialCommunityIcons
                name="check-decagram"
                size={iconScale(110)}
                color={theme.successGreen}
              />
            </View>
            <Text style={styles.successTitle} accessibilityRole="header">
              {t("rankApplicationSubmittedTitle")}
            </Text>
            <Text style={styles.successText}>
              {firstName
                ? t("rankApplicationSubmittedText", { name: firstName, rank: targetName })
                : t("rankApplicationSubmittedTextNoName", { rank: targetName })}
            </Text>
          </View>

          <View style={styles.tracker}>
            {steps.map((step, index) => (
              <View
                key={step.title}
                style={[styles.trackRow, index > 0 && styles.trackRowDivider]}
              >
                <View style={styles.trackRail}>
                  {index > 0 ? (
                    <View
                      style={[styles.trackLineTop, step.state !== "next" && styles.trackLineOn]}
                    />
                  ) : null}
                  <View
                    style={[
                      styles.trackDot,
                      step.state === "done" && styles.trackDotDone,
                      step.state === "current" && styles.trackDotCurrent,
                    ]}
                  >
                    {step.state === "done" ? (
                      <MaterialCommunityIcons name="check" size={iconScale(16)} color={theme.white} />
                    ) : step.state === "current" ? (
                      <View style={styles.trackDotInner} />
                    ) : null}
                  </View>
                  {index < steps.length - 1 ? (
                    <View
                      style={[styles.trackLineBottom, step.state === "done" && styles.trackLineOn]}
                    />
                  ) : null}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.trackTitle}>{step.title}</Text>
                  <Text style={styles.trackText}>{step.text}</Text>
                </View>
                {step.state !== "next" ? (
                  <View
                    style={[
                      styles.trackPill,
                      step.state === "done" ? styles.trackPillDone : styles.trackPillCurrent,
                    ]}
                  >
                    <Text
                      style={[
                        styles.trackPillText,
                        step.state === "current" && styles.trackPillTextCurrent,
                      ]}
                      numberOfLines={1}
                    >
                      {step.state === "done" ? t("rankTrackCompleted") : t("rankTrackInProgress")}
                    </Text>
                  </View>
                ) : null}
              </View>
            ))}
          </View>

          <View style={styles.bellCard}>
            <View style={styles.bellIcon}>
              <MaterialCommunityIcons name="bell" size={iconScale(22)} color={theme.goldTextDark} />
            </View>
            <Text style={styles.bellText}>{t("rankApplicationBellNote")}</Text>
          </View>

          <View style={styles.successActions}>
            <GreenActionButton
              label={t("rankBackToMyRank")}
              onPress={() => {
                // Opened from My Rank: go back to it (it reloads on focus).
                // From the popup / a push: swap this screen for My Rank.
                if (params.from === "myRank" && router.canGoBack()) router.back();
                else router.replace("/(main)/rank" as any);
              }}
            />
            {hasLearn ? (
              <FlowButton
                variant="outline"
                label={t("rankLearnAboutProgram")}
                icon="info-outline"
                onPress={() => router.push("/(main)/rank/learn" as any)}
              />
            ) : null}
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

  const infoRows = [
    { icon: "account-outline" as const, label: t("rankInfoFullName"), value: name },
    { icon: "email-outline" as const, label: t("rankInfoEmail"), value: email },
    { icon: "phone-outline" as const, label: t("rankInfoPhone"), value: phone },
  ];

  // "{{link}}" is cut out of the sentence and replaced by the tappable link
  const LINK_MARK = "\u0001";
  const termsParts = t("rankAgreeProgramTerms", { rank: targetName, link: LINK_MARK }).split(
    LINK_MARK,
  );
  const termsSentence = (
    <>
      {termsParts[0]}
      {termsUrl ? (
        <Text
          style={styles.link}
          onPress={() => setTermsOpen(true)}
          accessibilityRole="link"
          suppressHighlighting
        >
          {t("rankTermsLinkText")}
        </Text>
      ) : (
        t("rankTermsLinkText")
      )}
      {termsParts.slice(1).join("")}
    </>
  );

  const checkRow = (
    checked: boolean,
    onToggle: () => void,
    body: React.ReactNode,
    a11y: string,
    error?: string | null,
    onOpenLink?: () => void,
  ) => (
    <>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onToggle}
        style={styles.checkRow}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={a11y}
        // Screen readers can't reach the nested link: offer it as an action
        accessibilityActions={
          onOpenLink
            ? [{ name: "activate" }, { name: "openLink", label: t("rankTermsLinkText") }]
            : undefined
        }
        onAccessibilityAction={
          onOpenLink
            ? (e) => {
                if (e.nativeEvent.actionName === "openLink") onOpenLink();
                else onToggle();
              }
            : undefined
        }
      >
        <View style={[styles.checkbox, checked && styles.checkboxOn, !!error && styles.checkboxError]}>
          {checked ? (
            <MaterialCommunityIcons name="check" size={iconScale(16)} color={theme.white} />
          ) : null}
        </View>
        <Text style={styles.checkText}>{body}</Text>
      </TouchableOpacity>
      {error ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </>
  );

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
        <Text style={styles.pageSub}>
          {isAffiliate
            ? t("rankApplyPageSubAffiliate", { rank: targetName })
            : t("rankApplyPageSub", { rank: targetName })}
        </Text>

        {/* ── Program card ── */}
        <View style={styles.programCard}>
          <View style={styles.programIcon}>
            <MaterialCommunityIcons
              name={isAffiliate ? "star" : "crown"}
              size={iconScale(34)}
              color={theme.white}
            />
          </View>
          <View style={styles.flex}>
            <Text style={styles.programTitle}>
              {t("rankProgramTitle", { rank: targetName })}
            </Text>
            <Text style={styles.programText}>
              {isAffiliate ? t("rankProgramTextAffiliate") : t("rankProgramTextAmbassador")}
            </Text>
          </View>
        </View>

        {/* ── Your Information (read-only, from the account) ── */}
        <Text style={styles.sectionTitle}>{t("rankYourInformation")}</Text>
        {infoRows.map((row) => (
          <View key={row.icon} style={styles.infoRow} accessible accessibilityLabel={`${row.label}, ${row.value || t("rankInfoNotAdded")}`}>
            <MaterialCommunityIcons name={row.icon} size={iconScale(22)} color={theme.darkGreen} />
            <View style={styles.flex}>
              <Text style={styles.infoLabel}>{row.label}</Text>
              <Text style={[styles.infoValue, !row.value && styles.infoValueEmpty]} numberOfLines={1}>
                {row.value || t("rankInfoNotAdded")}
              </Text>
            </View>
          </View>
        ))}
        <Text style={styles.infoNote}>{t("rankApplyDetailsNote")}</Text>

        {isAffiliate ? (
          <>
            {/* ── Affiliate Details (p23): plan + primary channels ── */}
            <Text style={styles.sectionTitle}>{t("rankAffiliateDetails")}</Text>
            <TextBox
              icon="bullseye-arrow"
              value={plan}
              onChangeText={(text) => {
                setPlan(text);
                if (errors.promotion_plan || errors.reason) {
                  setErrors((prev) => ({ ...prev, promotion_plan: null, reason: null }));
                }
              }}
              placeholder={t("rankAffPlanPh")}
              maxLength={RANK_PROMOTION_PLAN_MAX}
              error={errors.promotion_plan || errors.reason}
              styles={styles}
              theme={theme}
            />

            <View style={[styles.channelCard, !!errors.channels && styles.textBoxError]}>
              <View style={styles.channelHead}>
                <MaterialCommunityIcons
                  name="bullhorn"
                  size={iconScale(24)}
                  color={theme.marketGreen}
                  style={styles.channelHeadIcon}
                />
                <Text style={styles.channelHeadText}>
                  {t("rankPrimaryChannels")}
                  <Text style={styles.channelHeadHint}> {t("rankSelectAllThatApply")}</Text>
                </Text>
              </View>
              <View style={styles.channelRow}>
                {RANK_APPLY_CHANNELS.map((channel) => {
                  const selected = channels.includes(channel);
                  return (
                    <TouchableOpacity
                      key={channel}
                      activeOpacity={0.8}
                      onPress={() => toggleChannel(channel)}
                      style={[styles.channelTile, selected && styles.channelTileOn]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={t(CHANNEL_META[channel].labelKey)}
                    >
                      <View style={styles.channelTop}>
                        <View style={[styles.channelBox, selected && styles.checkboxOn]}>
                          {selected ? (
                            <MaterialCommunityIcons
                              name="check"
                              size={iconScale(11)}
                              color={theme.white}
                            />
                          ) : null}
                        </View>
                        <ChannelIcon channel={channel} />
                      </View>
                      <Text
                        style={styles.channelLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {channel === "freshpass" ? "FreshPass" : t(CHANNEL_META[channel].labelKey)}
                      </Text>
                      {channel === "freshpass" ? (
                        <Text style={styles.channelSub} numberOfLines={1} adjustsFontSizeToFit>
                          {t("rankChannelInApp")}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            {errors.channels ? (
              <Text style={styles.errorText} accessibilityLiveRegion="polite">
                {errors.channels}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            {/* ── Tell Us About You (Ambassador) ── */}
            <Text style={styles.sectionTitle}>{t("rankTellUsAboutYou")}</Text>
            <TextBox
              icon="pencil-outline"
              value={reason}
              onChangeText={(text) => {
                setReason(text);
                if (errors.reason) setErrors((prev) => ({ ...prev, reason: null }));
              }}
              placeholder={t("rankWhyJoinPh", { rank: targetName })}
              maxLength={RANK_REASON_MAX}
              error={errors.reason}
              styles={styles}
              theme={theme}
            />
          </>
        )}

        {/* ── Terms + accuracy (both required) ── */}
        <View style={styles.checks}>
          {checkRow(
            terms,
            () => {
              setTerms((v) => !v);
              if (errors.terms) setErrors((prev) => ({ ...prev, terms: null }));
            },
            termsSentence,
            t("rankAgreeProgramTermsA11y", { rank: targetName }),
            errors.terms,
            termsUrl ? () => setTermsOpen(true) : undefined,
          )}
          {checkRow(
            accurate,
            () => {
              setAccurate((v) => !v);
              if (errors.accurate) setErrors((prev) => ({ ...prev, accurate: null }));
            },
            t("rankConfirmAccurate"),
            t("rankConfirmAccurate"),
            errors.accurate,
          )}
        </View>

        {formError ? (
          <InfoNote tone="error" icon="error-outline" text={formError} style={styles.field} />
        ) : null}

        <GreenActionButton
          label={t("rankSubmitApplication")}
          loading={submitting}
          onPress={() => void handleSubmit()}
          style={styles.submit}
        />
        <Text style={styles.submitNote}>{t("rankApplySubmitNote")}</Text>
      </KeyboardAwareScrollView>

      <WebViewModal
        visible={termsOpen}
        url={termsUrl}
        title={t("rankTermsTitle", { rank: targetName })}
        onClose={() => setTermsOpen(false)}
      />
    </View>
  );
}

/** Sample text box: pencil icon, placeholder, "0 / 300" counter (whole box focuses). */
function TextBox({
  icon,
  value,
  onChangeText,
  placeholder,
  maxLength,
  error,
  styles,
  theme,
}: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  maxLength: number;
  error?: string | null;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const ref = useRef<TextInput>(null);
  return (
    <>
      <TouchableWithoutFeedback
        accessible={false}
        focusable={false}
        onPress={() => ref.current?.focus()}
      >
        <View style={[styles.textBox, !!error && styles.textBoxError]}>
          <View style={styles.textBoxRow}>
            <MaterialCommunityIcons name={icon} size={iconScale(22)} color={theme.darkGreen} />
            <TextInput
              ref={ref}
              value={value}
              onChangeText={onChangeText}
              placeholder={placeholder}
              placeholderTextColor={theme.textMuted}
              maxLength={maxLength}
              multiline
              accessibilityLabel={placeholder}
              style={styles.textBoxInput}
            />
          </View>
          <Text style={styles.textBoxCounter}>
            {value.length} / {maxLength}
          </Text>
        </View>
      </TouchableWithoutFeedback>
      {error ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </>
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
      paddingTop: moderateHeightScale(12),
    },
    flex: { flex: 1 },
    pageSub: {
      fontSize: fontSize.size15,
      lineHeight: fontSize.size15 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    // ── Program card
    programCard: {
      marginTop: moderateHeightScale(14),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      backgroundColor: theme.tileGoldCream,
    },
    programIcon: {
      width: moderateWidthScale(62),
      height: moderateWidthScale(62),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.goldBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    programTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    programText: {
      marginTop: moderateHeightScale(3),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    sectionTitle: {
      marginTop: moderateHeightScale(20),
      marginBottom: moderateHeightScale(8),
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    // ── Your Information
    infoRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      marginBottom: moderateHeightScale(8),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    infoLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    infoValue: {
      marginTop: moderateHeightScale(1),
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    infoValueEmpty: {
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    infoNote: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    // ── Text box
    textBox: {
      paddingHorizontal: moderateWidthScale(14),
      paddingTop: moderateHeightScale(10),
      paddingBottom: moderateHeightScale(8),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    textBoxError: {
      borderColor: theme.red,
    },
    textBoxRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(10),
    },
    textBoxInput: {
      flex: 1,
      minHeight: moderateHeightScale(64),
      paddingTop: moderateHeightScale(2),
      paddingBottom: 0,
      paddingHorizontal: 0,
      textAlignVertical: "top",
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    textBoxCounter: {
      alignSelf: "flex-end",
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      fontVariant: ["tabular-nums"],
    },
    field: {
      marginTop: moderateHeightScale(18),
    },
    channelCard: {
      marginTop: moderateHeightScale(12),
      padding: moderateWidthScale(12),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    channelHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    channelHeadIcon: {
      transform: [{ rotate: "-12deg" }],
    },
    channelHeadText: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    channelHeadHint: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    channelRow: {
      marginTop: moderateHeightScale(10),
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(5),
    },
    channelTile: {
      flexGrow: 1,
      flexBasis: 0,
      // 5 in one row down to 360pt phones (p23); wraps only below that
      minWidth: moderateWidthScale(52),
      minHeight: heightScale(62),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(4),
      paddingVertical: moderateHeightScale(6),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    channelTileOn: {
      borderColor: theme.marketGreen,
      backgroundColor: theme.mintTint,
    },
    channelTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
    },
    channelBox: {
      width: moderateWidthScale(15),
      height: moderateWidthScale(15),
      borderRadius: 3,
      borderWidth: 1.5,
      borderColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.white,
    },
    channelLabel: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    channelSub: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      textAlign: "center",
    },
    // ── Checkboxes
    checks: {
      marginTop: moderateHeightScale(18),
      gap: moderateHeightScale(4),
    },
    checkRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: 44,
    },
    checkbox: {
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(6),
      borderWidth: 2,
      borderColor: theme.buttonBack,
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxOn: {
      backgroundColor: theme.buttonBack,
    },
    checkboxError: {
      borderColor: theme.red,
    },
    checkText: {
      flex: 1,
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    link: {
      fontFamily: fonts.fontBold,
      color: theme.successGreen,
      textDecorationLine: "underline",
    },
    errorText: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.red,
    },
    submit: {
      marginTop: moderateHeightScale(22),
    },
    submitNote: {
      marginTop: moderateHeightScale(10),
      textAlign: "center",
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    // ── Application Submitted!
    successTop: {
      alignItems: "center",
      paddingTop: moderateHeightScale(10),
      gap: moderateHeightScale(8),
    },
    sealWrap: {
      // Symmetric drawing: never mirrored in RTL (transforms are not flipped)
      direction: "ltr",
      width: moderateWidthScale(150),
      height: moderateWidthScale(140),
      alignItems: "center",
      justifyContent: "center",
    },
    sealTail: {
      position: "absolute",
      bottom: moderateWidthScale(4),
      width: moderateWidthScale(30),
      height: moderateWidthScale(50),
      backgroundColor: theme.goldBorder,
      borderRadius: 3,
    },
    sealTailStart: {
      left: moderateWidthScale(38),
      transform: [{ rotate: "28deg" }],
    },
    sealTailEnd: {
      right: moderateWidthScale(38),
      transform: [{ rotate: "-28deg" }],
    },
    successTitle: {
      fontSize: fontSize.size26,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    successText: {
      fontSize: fontSize.size15,
      lineHeight: fontSize.size15 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      textAlign: "center",
      paddingHorizontal: moderateWidthScale(8),
    },
    tracker: {
      marginTop: moderateHeightScale(18),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    trackRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: moderateHeightScale(66),
    },
    trackRowDivider: {
      borderTopWidth: 1,
      borderTopColor: theme.borderNormal,
    },
    trackRail: {
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "center",
      width: moderateWidthScale(28),
    },
    trackLineTop: {
      position: "absolute",
      top: 0,
      height: "50%",
      width: 2,
      backgroundColor: theme.borderNormal,
    },
    trackLineBottom: {
      position: "absolute",
      bottom: 0,
      height: "50%",
      width: 2,
      backgroundColor: theme.borderNormal,
    },
    trackLineOn: {
      backgroundColor: theme.successGreen,
    },
    trackDot: {
      width: moderateWidthScale(28),
      height: moderateWidthScale(28),
      borderRadius: moderateWidthScale(14),
      borderWidth: 2,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    trackDotDone: {
      backgroundColor: theme.successGreen,
      borderColor: theme.successGreen,
    },
    trackDotCurrent: {
      borderColor: theme.successGreen,
    },
    trackDotInner: {
      width: moderateWidthScale(12),
      height: moderateWidthScale(12),
      borderRadius: moderateWidthScale(6),
      backgroundColor: theme.successGreen,
    },
    trackTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    trackText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    trackPill: {
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(4),
      borderRadius: 999,
      maxWidth: moderateWidthScale(110),
    },
    trackPillDone: {
      backgroundColor: theme.mintTint,
    },
    trackPillCurrent: {
      backgroundColor: theme.tileGoldCream,
    },
    trackPillText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.successGreen,
    },
    trackPillTextCurrent: {
      color: theme.goldTextDark,
    },
    bellCard: {
      marginTop: moderateHeightScale(14),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.mintTint,
    },
    bellIcon: {
      width: moderateWidthScale(42),
      height: moderateWidthScale(42),
      borderRadius: moderateWidthScale(21),
      backgroundColor: theme.tileGoldCream,
      alignItems: "center",
      justifyContent: "center",
    },
    bellText: {
      flex: 1,
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    successActions: {
      marginTop: moderateHeightScale(24),
      gap: moderateHeightScale(10),
    },
  });
