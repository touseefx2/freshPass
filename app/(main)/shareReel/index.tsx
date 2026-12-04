import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import * as VideoThumbnails from "expo-video-thumbnails";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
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
import StackHeader from "@/src/components/StackHeader";
import FlowButton from "@/src/components/reelFlow/flowButton";
import {
  FlowCard,
  InfoNote,
  SourceCard,
  SourceCardRow,
} from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import LocalVideoPreviewModal from "@/src/components/localVideoPreviewModal";
import ProPickerSheet, { type PickedPro } from "@/src/components/ambassador/ProPickerSheet";
import { usePickVideo, type PickedVideo } from "@/src/hooks/usePickVideo";
import {
  requestMyReelsSentTab,
  sendSharedReel,
  type SendSharedReelPhase,
} from "@/src/services/sharedReelService";
import { isUploadAbort } from "@/src/services/videoUploadService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { resolveApiImageUrl } from "@/src/utils/media";
import { resetToDashboardHome } from "@/src/utils/navigation";
import { fetchRank, getActivityPoints, getCachedRank } from "@/src/services/rankService";
import { isRequestCanceled } from "@/src/services/api";
import { formatPoints } from "@/src/utils/rankFormat";
import Logger from "@/src/services/logger";

const TIPS: { icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; key: string }[] = [
  { icon: "face-man-shimmer-outline", key: "srTipLook" },
  { icon: "white-balance-sunny", key: "srTipLight" },
  { icon: "account-multiple-remove-outline", key: "srTipPeople" },
  { icon: "timer-outline", key: "srTipShort" },
];

function formatDuration(seconds: number | null): string | null {
  if (seconds == null || !(seconds > 0)) return null;
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatSizeMb(bytes: number | null): string | null {
  if (bytes == null || !(bytes > 0)) return null;
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? mb.toFixed(0) : mb.toFixed(1);
}

/** Server message for a failed send: field error first, then the message. */
function sendErrorMessage(err: unknown, fallback: string): string {
  const field =
    getApiFieldError(err, "business_id") ||
    getApiFieldError(err, "file") ||
    getApiFieldError(err, "duration_seconds") ||
    getApiFieldError(err, "permission_granted") ||
    getApiFieldError(err, "source_type");
  if (field) return field;
  const e = err as { data?: { message?: string }; message?: string } | null;
  return e?.data?.message || e?.message || fallback;
}

/**
 * Share a Reel With My Pro (Phase 5 B1): guidelines, pick or record a video,
 * choose the pro, give permission, upload with progress. Limits (length,
 * waiting videos, size) are checked by the server; its message is shown.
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
  }>();
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const signedIn = useAppSelector((state) => !!state.user.accessToken) && !isGuest;
  const { pickFromLibrary, recordWithCamera } = usePickVideo();

  const [video, setVideo] = useState<PickedVideo | null>(null);
  const [thumbUri, setThumbUri] = useState<string | null>(null);
  const [pro, setPro] = useState<PickedPro | null>(() => {
    const id = Number(params.businessId);
    if (!Number.isFinite(id) || id <= 0) return null;
    return {
      id,
      title: params.businessName?.trim() || "",
      image_url: resolveApiImageUrl(params.businessImage ?? null),
    };
  });
  const [permission, setPermission] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<SendSharedReelPhase>("preparing");
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // Points for being featured, only when GET /api/rank sends points_per_activity
  const [earnPoints, setEarnPoints] = useState<number | null>(() =>
    getActivityPoints(getCachedRank(), "featured_in_reel"),
  );

  const sendingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  // Leaving the screen stops an upload in progress
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  // No cached rank yet: load it once for the "Earn N points" line
  useEffect(() => {
    if (!signedIn || getCachedRank()) return;
    fetchRank()
      .then((data) => {
        if (mountedRef.current) setEarnPoints(getActivityPoints(data, "featured_in_reel"));
      })
      .catch((err) => {
        if (!isRequestCanceled(err)) Logger.warn("Rank for Share a Reel failed:", err);
      });
  }, [signedIn]);

  // First frame of the picked video for the card
  useEffect(() => {
    const uri = video?.uri;
    setThumbUri(null);
    if (!uri) return;
    let cancelled = false;
    VideoThumbnails.getThumbnailAsync(uri, { time: 0, quality: 0.6 })
      .then((result) => {
        if (!cancelled) setThumbUri(result.uri);
      })
      .catch((err) => {
        Logger.warn("Shared video thumbnail failed:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [video?.uri]);

  const takeVideo = useCallback(
    async (source: "camera" | "device") => {
      const picked =
        source === "camera"
          ? // No cap: the length limit is admin-set, the server's 422 enforces it
            await recordWithCamera()
          : await pickFromLibrary();
      if (!picked || !mountedRef.current) return;
      setVideo(picked);
      setFormError(null);
    },
    [pickFromLibrary, recordWithCamera],
  );

  const changeVideo = useCallback(() => {
    Alert.alert(t("srChangeVideo"), undefined, [
      { text: t("srRecordVideo"), onPress: () => void takeVideo("camera") },
      { text: t("srChooseFromPhone"), onPress: () => void takeVideo("device") },
      { text: t("cancel"), style: "cancel" },
    ]);
  }, [t, takeVideo]);

  const handleSend = async () => {
    if (sendingRef.current || !video || !pro || !permission) return;
    sendingRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setSending(true);
    setProgress(0);
    setPhase("preparing");
    setFormError(null);
    try {
      await sendSharedReel({
        businessId: pro.id,
        video,
        signal: controller.signal,
        onProgress: (ratio, nextPhase) => {
          if (!mountedRef.current) return;
          setProgress(ratio);
          setPhase(nextPhase);
        },
      });
      if (!mountedRef.current) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSent(true);
    } catch (err) {
      if (!mountedRef.current) return;
      if (isUploadAbort(err)) {
        setFormError(t("srUploadCancelled"));
      } else {
        Logger.warn("Share reel failed:", err);
        setFormError(sendErrorMessage(err, t("srSendFailed")));
      }
    } finally {
      sendingRef.current = false;
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) setSending(false);
    }
  };

  const cancelUpload = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const resetAll = useCallback(() => {
    setVideo(null);
    setPermission(false);
    setFormError(null);
    setProgress(0);
    setSent(false);
  }, []);

  if (!signedIn) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("srShareTitle")} />
        <ClassStateView
          icon="lock-closed-outline"
          title={t("srSignInNeeded")}
        />
      </View>
    );
  }

  if (sent) {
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
            <View style={styles.successCircle}>
              <MaterialCommunityIcons
                name="send-check-outline"
                size={iconScale(36)}
                color={theme.goldenBuy}
              />
            </View>
            <Text style={styles.successTitle} accessibilityRole="header">
              {t("srSentTitle")}
            </Text>
            <Text style={styles.successText}>
              {pro?.title
                ? t("srSentText", { name: pro.title })
                : t("srSentTextNoName")}
            </Text>
            {earnPoints != null ? (
              <Text style={styles.successEarn}>
                {t("srSentEarnPoints", { points: formatPoints(earnPoints) })}
              </Text>
            ) : null}
          </View>
          <View style={styles.successActions}>
            <FlowButton
              label={t("srViewMyReels")}
              icon="video-library"
              onPress={() => {
                // Opened from My Reels: go back to it (Sent tab), no duplicate
                if (params.from === "myReels" && router.canGoBack()) {
                  requestMyReelsSentTab();
                  router.back();
                  return;
                }
                router.replace({
                  pathname: "/(main)/myReels",
                  params: { tab: "sent" },
                } as any);
              }}
            />
            <FlowButton
              variant="outline"
              label={t("srShareAnother")}
              icon="add"
              onPress={resetAll}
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

  const duration = formatDuration(video?.durationSeconds ?? null);
  const sizeMb = formatSizeMb(video?.fileSize ?? null);
  const canSend = !!video && !!pro && permission && !sending;
  const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);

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
        {/* ── Intro ── */}
        <View style={styles.intro}>
          <View style={styles.introIcon}>
            <MaterialCommunityIcons
              name="movie-open-star-outline"
              size={iconScale(26)}
              color={theme.goldenBuy}
            />
          </View>
          <View style={styles.flex}>
            <Text style={styles.introTitle}>{t("srIntroTitle")}</Text>
            <Text style={styles.introText}>{t("srIntroText")}</Text>
            {earnPoints != null ? (
              <Text style={styles.introEarn}>
                {t("srEarnPoints", { points: formatPoints(earnPoints) })}
              </Text>
            ) : null}
          </View>
        </View>

        {/* ── 1. Guidelines ── */}
        <SectionHeader number={1} title={t("srStepGuidelines")} done styles={styles} theme={theme} />
        <FlowCard style={styles.card}>
          {TIPS.map((tip) => (
            <View key={tip.key} style={styles.tipRow}>
              <View style={styles.tipIcon}>
                <MaterialCommunityIcons
                  name={tip.icon}
                  size={iconScale(18)}
                  color={theme.buttonBack}
                />
              </View>
              <Text style={styles.tipText}>{t(tip.key)}</Text>
            </View>
          ))}
        </FlowCard>

        {/* ── 2. Video ── */}
        <SectionHeader
          number={2}
          title={t("srStepVideo")}
          done={!!video}
          styles={styles}
          theme={theme}
        />
        {video ? (
          <FlowCard style={[styles.card, styles.videoCard]}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setPreviewVisible(true)}
              style={styles.videoThumb}
              accessibilityRole="button"
              accessibilityLabel={t("srWatchVideo")}
            >
              {thumbUri ? (
                <Image
                  source={{ uri: thumbUri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={150}
                />
              ) : null}
              <View style={styles.playBadge}>
                <MaterialCommunityIcons name="play" size={iconScale(22)} color={theme.white} />
              </View>
            </TouchableOpacity>
            <View style={styles.videoBody}>
              <Text style={styles.videoTitle}>
                {video.sourceType === "camera" ? t("srRecordedVideo") : t("srChosenVideo")}
              </Text>
              {duration ? (
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons
                    name="timer-outline"
                    size={iconScale(14)}
                    color={theme.lightGreen}
                  />
                  <Text style={styles.metaText}>{duration}</Text>
                </View>
              ) : null}
              {sizeMb ? (
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons
                    name="file-video-outline"
                    size={iconScale(14)}
                    color={theme.lightGreen}
                  />
                  <Text style={styles.metaText}>{t("srSizeMb", { size: sizeMb })}</Text>
                </View>
              ) : null}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={changeVideo}
                disabled={sending}
                style={styles.inlineAction}
                accessibilityRole="button"
                accessibilityLabel={t("srChangeVideo")}
              >
                <MaterialCommunityIcons
                  name="swap-horizontal"
                  size={iconScale(16)}
                  color={theme.buttonBack}
                />
                <Text style={styles.inlineActionText}>{t("change")}</Text>
              </TouchableOpacity>
            </View>
          </FlowCard>
        ) : (
          <SourceCardRow>
            <SourceCard
              icon="videocam"
              label={t("srRecordVideo")}
              tone="warm"
              badgeIcon="fiber-manual-record"
              onPress={() => void takeVideo("camera")}
            />
            <SourceCard
              icon="video-library"
              label={t("srChooseFromPhone")}
              badgeIcon="add"
              onPress={() => void takeVideo("device")}
            />
          </SourceCardRow>
        )}

        {/* ── 3. Pro ── */}
        <SectionHeader
          number={3}
          title={t("srStepPro")}
          done={!!pro}
          styles={styles}
          theme={theme}
        />
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setPickerVisible(true)}
          disabled={sending}
          style={[styles.proRow, !pro && styles.proRowEmpty]}
          accessibilityRole="button"
          accessibilityLabel={pro?.title ? `${pro.title}, ${t("change")}` : t("srChooseYourPro")}
        >
          <View style={styles.proAvatar}>
            {pro?.image_url ? (
              <Image
                source={{ uri: pro.image_url }}
                style={styles.proAvatarImage}
                contentFit="cover"
                transition={120}
              />
            ) : (
              <MaterialCommunityIcons
                name={pro ? "storefront-outline" : "store-search-outline"}
                size={iconScale(22)}
                color={theme.darkGreen}
              />
            )}
          </View>
          <View style={styles.flex}>
            <Text style={styles.proTitle} numberOfLines={1}>
              {pro ? pro.title || t("srYourPro") : t("srChooseYourPro")}
            </Text>
            {!pro ? <Text style={styles.proSub}>{t("srChooseYourProHint")}</Text> : null}
          </View>
          {pro ? (
            <Text style={styles.inlineActionText}>{t("change")}</Text>
          ) : (
            <MaterialCommunityIcons
              name="chevron-right"
              size={iconScale(22)}
              color={theme.lightGreen}
            />
          )}
        </TouchableOpacity>

        {/* ── 4. Permission ── */}
        <SectionHeader
          number={4}
          title={t("srStepPermission")}
          done={permission}
          styles={styles}
          theme={theme}
        />
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setPermission((v) => !v)}
          disabled={sending}
          style={styles.terms}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: permission, disabled: sending }}
        >
          <View style={[styles.checkbox, permission && styles.checkboxOn]}>
            {permission ? (
              <MaterialCommunityIcons name="check" size={iconScale(16)} color={theme.white} />
            ) : null}
          </View>
          <Text style={styles.termsText}>
            {pro?.title
              ? t("srPermissionText", { name: pro.title })
              : t("srPermissionTextNoName")}
          </Text>
        </TouchableOpacity>

        {/* ── 5. Send ── */}
        {formError ? (
          <InfoNote tone="error" icon="error-outline" text={formError} style={styles.errorNote} />
        ) : null}

        {sending ? (
          <FlowCard style={[styles.card, styles.progressCard]}>
            <View style={styles.progressHead}>
              <Text style={styles.progressLabel}>
                {phase === "preparing" ? t("srPreparingVideo") : t("srUploadingVideo")}
              </Text>
              <Text style={styles.progressPercent}>{`${percent}%`}</Text>
            </View>
            <View
              style={styles.progressTrack}
              accessible
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: percent }}
            >
              <View style={[styles.progressFill, { width: `${percent}%` }]} />
            </View>
            <Text style={styles.progressHint}>{t("srStayOnScreen")}</Text>
            <FlowButton
              variant="outline"
              danger
              compact
              label={t("srCancelUpload")}
              icon="close"
              onPress={cancelUpload}
              style={styles.cancelButton}
            />
          </FlowCard>
        ) : (
          <FlowButton
            label={t("srSendVideo")}
            icon="send"
            disabled={!canSend}
            onPress={() => void handleSend()}
            style={styles.submit}
          />
        )}
        {!sending ? <Text style={styles.submitNote}>{t("srSendNote")}</Text> : null}
      </ScrollView>

      <ProPickerSheet
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        onSelect={(next) => {
          // Consent names the pro: a different pro must be agreed to again
          if (next.id !== pro?.id) setPermission(false);
          setPro(next);
          setFormError(null);
        }}
      />
      <LocalVideoPreviewModal
        visible={previewVisible}
        uri={video?.uri ?? null}
        onClose={() => setPreviewVisible(false)}
      />
    </View>
  );
}

function SectionHeader({
  number,
  title,
  done,
  styles,
  theme,
}: {
  number: number;
  title: string;
  done: boolean;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  return (
    <View style={styles.sectionRow}>
      <View style={[styles.stepDot, done && styles.stepDotDone]}>
        {done ? (
          <MaterialCommunityIcons name="check" size={iconScale(14)} color={theme.white} />
        ) : (
          <Text style={styles.stepNumber}>{number}</Text>
        )}
      </View>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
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
    introEarn: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
    },
    sectionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      marginTop: moderateHeightScale(22),
      marginBottom: moderateHeightScale(10),
    },
    stepDot: {
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(13),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen07,
      borderWidth: 1,
      borderColor: theme.lightGreen015,
    },
    stepDotDone: {
      backgroundColor: theme.buttonBack,
      borderColor: theme.buttonBack,
    },
    stepNumber: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sectionTitle: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    card: {
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(10),
    },
    tipRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    tipIcon: {
      width: moderateWidthScale(34),
      height: moderateWidthScale(34),
      borderRadius: moderateWidthScale(10),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
    },
    tipText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    videoCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
    },
    videoThumb: {
      width: moderateWidthScale(78),
      aspectRatio: 9 / 16,
      borderRadius: moderateWidthScale(12),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    playBadge: {
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(18),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    videoBody: {
      flex: 1,
      gap: moderateHeightScale(6),
    },
    videoTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    metaText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      fontVariant: ["tabular-nums"],
    },
    inlineAction: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: moderateWidthScale(6),
      minHeight: heightScale(44),
      paddingRight: moderateWidthScale(8),
    },
    inlineActionText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.buttonBack,
    },
    proRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(64),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    proRowEmpty: {
      borderStyle: "dashed",
      borderColor: theme.goldBorder,
      backgroundColor: theme.surfaceRaised,
    },
    proAvatar: {
      width: moderateWidthScale(44),
      height: moderateWidthScale(44),
      borderRadius: moderateWidthScale(22),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.goldBorder,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    proAvatarImage: {
      width: "100%",
      height: "100%",
    },
    proTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    proSub: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    terms: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.surfaceRaised,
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
    errorNote: {
      marginTop: moderateHeightScale(18),
    },
    progressCard: {
      marginTop: moderateHeightScale(24),
    },
    progressHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(8),
    },
    progressLabel: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    progressPercent: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
      fontVariant: ["tabular-nums"],
    },
    progressTrack: {
      height: heightScale(10),
      borderRadius: heightScale(5),
      overflow: "hidden",
      backgroundColor: theme.lightGreen015,
    },
    progressFill: {
      height: "100%",
      borderRadius: heightScale(5),
      backgroundColor: theme.orangeBrown,
    },
    progressHint: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    cancelButton: {
      marginTop: moderateHeightScale(2),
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
    successEarn: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
      textAlign: "center",
      paddingHorizontal: moderateWidthScale(8),
    },
    successText: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.5,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      textAlign: "center",
      paddingHorizontal: moderateWidthScale(8),
    },
    successActions: {
      marginTop: moderateHeightScale(16),
      gap: moderateHeightScale(12),
    },
  });
