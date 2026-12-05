import React, { useCallback, useMemo, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import LocalVideoPreviewModal from "@/src/components/localVideoPreviewModal";
import ProPickerSheet from "@/src/components/ambassador/ProPickerSheet";
import { useShareReelForm } from "@/src/components/ambassador/useShareReelForm";
import {
  ConsentRow,
  EarnPointsCard,
  GreenActionButton,
  ProSelectRow,
  ReelGuidelinesCard,
  ReelPhotoBanner,
  ReelsPageTitle,
  UploadProgressCard,
  UploadVideoBox,
  VideoFileRow,
} from "@/src/components/ambassador/shareReelParts";
import { requestMyReelsSentTab } from "@/src/services/sharedReelService";
import { resolveApiImageUrl } from "@/src/utils/media";
import { resetToDashboardHome } from "@/src/utils/navigation";
import { formatPoints } from "@/src/utils/rankFormat";

/**
 * Share a Reel With My Pro (Phase 5 B1), laid out like the client's sample
 * (QA report Fix 04): photo banner, upload box (gallery first, length checked
 * before upload), file row, pro card, permission, Earn card, guidelines,
 * then "Reel Sent!" with a Pending Review card. My Reels sends inline and
 * opens this screen with `sent=1` to show the same confirmation.
 */
export default function ShareReelScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    businessId?: string;
    businessName?: string;
    businessImage?: string;
    /** "myReels" when opened from My Reels (it sits right below) */
    from?: string;
    /** "1": My Reels already sent the video; show the confirmation */
    sent?: string;
    sentName?: string;
  }>();

  const initialPro = useMemo(() => {
    const id = Number(params.businessId);
    if (!Number.isFinite(id) || id <= 0) return null;
    return {
      id,
      title: params.businessName?.trim() || "",
      image_url: resolveApiImageUrl(params.businessImage ?? null),
    };
    // Read once, like the old initial state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const form = useShareReelForm(initialPro);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(false);
  // Confirmation handed over by My Reels (cleared by "Share Another Reel")
  const [handedSent, setHandedSent] = useState(params.sent === "1");

  const changeVideo = useCallback(() => {
    Alert.alert(t("srChangeVideo"), undefined, [
      { text: t("srChooseFromPhone"), onPress: () => void form.takeVideo("device") },
      { text: t("srRecordVideo"), onPress: () => void form.takeVideo("camera") },
      { text: t("cancel"), style: "cancel" },
    ]);
  }, [form, t]);

  const viewMyReels = useCallback(() => {
    // Opened from My Reels: go back to it (Sent tab), no duplicate
    if (params.from === "myReels" && router.canGoBack()) {
      requestMyReelsSentTab();
      router.back();
      return;
    }
    router.replace({ pathname: "/(main)/myReels", params: { tab: "sent" } } as any);
  }, [params.from, router]);

  if (!form.signedIn) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("srShareTitle")} />
        <ClassStateView icon="lock-closed-outline" title={t("srSignInNeeded")} />
      </View>
    );
  }

  const sentName = form.sentTo
    ? form.sentTo.title
    : handedSent
      ? params.sentName?.trim() || ""
      : null;

  if (sentName != null) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("srShareTitle")} />
        <Animated.ScrollView
          entering={FadeIn.duration(250)}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + moderateHeightScale(28) },
          ]}
        >
          <View style={styles.successTop}>
            <Animated.View entering={ZoomIn.duration(320)} style={styles.successBurst}>
              {[-60, -25, 25, 60].map((deg) => (
                <View
                  key={deg}
                  style={[styles.burstLine, { transform: [{ rotate: `${deg}deg` }, { translateY: -moderateWidthScale(46) }] }]}
                />
              ))}
              <View style={styles.successCircle}>
                <MaterialCommunityIcons name="check" size={iconScale(40)} color={theme.white} />
              </View>
            </Animated.View>
            <Text style={styles.successTitle} accessibilityRole="header">
              {t("srReelSentTitle")}
            </Text>
            <Text style={styles.successText}>
              {sentName ? t("srReelSentTo", { name: sentName }) : t("srSentTextNoName")}
            </Text>
          </View>

          <View style={styles.pendingCard}>
            <MaterialCommunityIcons
              name="timer-sand"
              size={iconScale(30)}
              color={theme.goldBorder}
            />
            <View style={styles.flex}>
              <Text style={styles.pendingTitle}>{t("srPendingReview")}</Text>
              <Text style={styles.pendingText}>
                {form.earnPoints != null
                  ? t("srPendingReviewEarn", { points: formatPoints(form.earnPoints) })
                  : t("srPendingReviewText")}
              </Text>
            </View>
          </View>

          <View style={styles.successActions}>
            <GreenActionButton
              label={t("srViewMyReels")}
              icon="video-outline"
              onPress={viewMyReels}
            />
            <FlowButton
              variant="outline"
              label={t("srShareAnotherReel")}
              icon="cloud-upload"
              onPress={() => {
                setHandedSent(false);
                form.reset();
              }}
            />
            <FlowButton
              variant="text"
              label={t("goToHome")}
              icon="home"
              onPress={resetToDashboardHome}
            />
          </View>
        </Animated.ScrollView>
      </View>
    );
  }

  const percent = Math.round(Math.max(0, Math.min(1, form.progress)) * 100);

  return (
    <View style={styles.container}>
      <StackHeader title={t("srShareTitle")} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <ReelsPageTitle title={t("srShareTitle")} sub={t("srSharePageSub")} />

        <ReelPhotoBanner variant="look" earnPoints={form.earnPoints} style={styles.gap} />

        {form.video ? (
          <View style={styles.gap}>
            <VideoFileRow
              video={form.video}
              thumbUri={form.thumbUri}
              onPreview={() => setPreviewVisible(true)}
              onRemove={form.removeVideo}
              onChange={changeVideo}
              disabled={form.sending}
            />
          </View>
        ) : (
          <View style={styles.gap}>
            <UploadVideoBox
              maxSeconds={form.maxSeconds}
              onChoose={() => void form.takeVideo("device")}
              onRecord={() => void form.takeVideo("camera")}
              disabled={form.sending}
            />
          </View>
        )}

        <ProSelectRow
          variant="full"
          pro={form.pro}
          onPress={() => setPickerVisible(true)}
          disabled={form.sending}
          style={styles.gap}
        />

        <ConsentRow
          checked={form.permission}
          onToggle={form.togglePermission}
          proName={form.pro?.title || null}
          disabled={form.sending}
          style={styles.gap}
        />

        {form.earnPoints != null ? (
          <View style={styles.gap}>
            <EarnPointsCard points={form.earnPoints} />
          </View>
        ) : null}

        <View style={styles.gap}>
          <ReelGuidelinesCard maxSeconds={form.maxSeconds} />
        </View>

        {form.formError ? (
          <InfoNote tone="error" icon="error-outline" text={form.formError} style={styles.gap} />
        ) : null}

        <View style={styles.gapLarge}>
          {form.sending ? (
            <UploadProgressCard
              percent={percent}
              phase={form.phase}
              onCancel={form.cancelUpload}
            />
          ) : (
            <GreenActionButton
              label={t("srSendReelToMyPro")}
              icon="send-outline"
              disabled={!form.canSend}
              onPress={() => void form.send()}
            />
          )}
        </View>
        {!form.sending ? <Text style={styles.submitNote}>{t("srSendNote")}</Text> : null}
      </ScrollView>

      <ProPickerSheet
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelect={form.setPro}
      />
      <LocalVideoPreviewModal
        visible={previewVisible}
        uri={form.video?.uri ?? null}
        onClose={() => setPreviewVisible(false)}
      />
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
    gap: {
      marginTop: moderateHeightScale(12),
    },
    gapLarge: {
      marginTop: moderateHeightScale(18),
    },
    submitNote: {
      marginTop: moderateHeightScale(10),
      textAlign: "center",
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    // ── Reel Sent!
    successTop: {
      alignItems: "center",
      paddingTop: moderateHeightScale(24),
      gap: moderateHeightScale(8),
    },
    successBurst: {
      width: moderateWidthScale(120),
      height: moderateWidthScale(110),
      alignItems: "center",
      justifyContent: "center",
    },
    burstLine: {
      position: "absolute",
      width: 4,
      height: moderateWidthScale(14),
      borderRadius: 2,
      backgroundColor: theme.goldenBuy,
    },
    successCircle: {
      width: moderateWidthScale(72),
      height: moderateWidthScale(72),
      borderRadius: moderateWidthScale(36),
      backgroundColor: theme.successGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    successTitle: {
      fontSize: fontSize.size26,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    successText: {
      textAlign: "center",
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
      paddingHorizontal: moderateWidthScale(16),
    },
    pendingCard: {
      marginTop: moderateHeightScale(22),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.white,
    },
    pendingTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    pendingText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    successActions: {
      marginTop: moderateHeightScale(22),
      gap: moderateHeightScale(10),
    },
  });
