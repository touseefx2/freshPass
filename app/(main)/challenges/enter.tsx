import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { generateThumbnail } from "expo-media-edit";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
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
import { useGridTileWidth } from "@/src/components/ambassador/fanParts";
import {
  MessageCard,
  useProChallenge,
} from "@/src/components/challenges/proChallengeParts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  clearChallengeUpload,
  enterChallengeWithReel,
  getInvitationState,
  resolveEntryCategory,
  startChallengeUpload,
} from "@/src/services/challengeService";
import { listMyReels } from "@/src/services/reelsService";
import { getCachedMediaLimits } from "@/src/services/mediaLibraryService";
import { handleMediaLibraryPermission } from "@/src/services/mediaPermissionService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { launchImageLibraryAsync } from "@/src/utils/mediaPicker";
import { resolveApiImageUrl } from "@/src/utils/media";
import { uploadMaxSeconds } from "@/src/utils/reelLimits";
import { resetToDashboardHome } from "@/src/utils/navigation";
import {
  formatChallengeDayRange,
  formatClipLength,
  formatCompactCount,
} from "@/src/utils/challengeFormat";
import type { Challenge } from "@/src/types/challenge";
import type { OwnerReel } from "@/src/types/reels";

const REELS_PER_PAGE = 30;
/** Safety cap on how many reel pages the picker loads (30 × 10 = 300 reels) */
const MAX_REEL_PAGES = 10;
const GRID_GAP = moderateWidthScale(8);
const SIDE = moderateWidthScale(16);

type Mode = "existing" | "upload";
type Sort = "recent" | "views";

const errorStatus = (err: unknown): number | undefined =>
  (err as { status?: number } | null)?.status;

/** Server text for a failed entry: field error, then message, then fallback. */
function entryErrorMessage(err: unknown, fallback: string): string {
  const fieldError =
    getApiFieldError(err, "reel_id") ??
    getApiFieldError(err, "challenge_category_id");
  if (fieldError) return fieldError;
  const body = (err as { data?: { message?: unknown } } | null)?.data;
  if (typeof body?.message === "string" && body.message.trim()) {
    return body.message;
  }
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.trim() ? message : fallback;
}

const reelSeconds = (reel: OwnerReel): number | null =>
  (reel.video as { duration_seconds?: number | null } | null)?.duration_seconds ??
  null;

/**
 * Enter this week's challenge (client Phase 2C p22/p30): Select Existing
 * Reel (own published reels that fit a running category; the category is
 * resolved here, never picked) or Upload New Reel (Reel Studio, whose publish
 * step becomes "Post & Enter Challenge"). Success → Entry Submitted.
 */
export default function ChallengeEnterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const businessCategoryId = useAppSelector(
    (s) => s.user.businessStatus?.business_category?.id ?? null,
  );

  const { status, loading, error, reload, setStatus } = useProChallenge();
  const challenge = status?.challenge ?? null;
  const state = getInvitationState(status);

  const [mode, setMode] = useState<Mode>("existing");
  const [sort, setSort] = useState<Sort>("recent");
  const [reels, setReels] = useState<OwnerReel[]>([]);
  const [reelsLoading, setReelsLoading] = useState(false);
  const [reelsError, setReelsError] = useState(false);
  const reelsRequestRef = useRef(0);
  const [selectedReelId, setSelectedReelId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const confirmOpenRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pickedVideo, setPickedVideo] = useState<ImagePicker.ImagePickerAsset | null>(
    null,
  );
  const [pickedThumb, setPickedThumb] = useState<string | null>(null);

  const tileWidth = useGridTileWidth(SIDE, GRID_GAP, 3);

  const loadReels = useCallback(async () => {
    const request = ++reelsRequestRef.current;
    setReelsLoading(true);
    setReelsError(false);
    try {
      const all: OwnerReel[] = [];
      const seen = new Set<number>();
      for (let page = 1; page <= MAX_REEL_PAGES; page++) {
        const { reels: pageReels, meta } = await listMyReels(
          page,
          "published",
          REELS_PER_PAGE,
        );
        if (request !== reelsRequestRef.current) return;
        pageReels.forEach((reel) => {
          if (reel?.id == null || seen.has(reel.id)) return;
          seen.add(reel.id);
          all.push(reel);
        });
        if (!meta?.has_more || pageReels.length === 0) break;
      }
      setReels(all);
    } catch (err) {
      if (request !== reelsRequestRef.current || isRequestCanceled(err)) return;
      Logger.error("Challenge reels load failed:", err);
      setReelsError(true);
    } finally {
      if (request === reelsRequestRef.current) setReelsLoading(false);
    }
  }, []);

  // Reels reload on every visit (a reel may have been posted meanwhile).
  // Back from Reel Studio: the "Post & Enter" mark is no longer needed.
  useFocusEffect(
    useCallback(() => {
      clearChallengeUpload();
      void loadReels();
    }, [loadReels]),
  );
  useEffect(() => () => clearChallengeUpload(), []);

  // Own published reels that fit a category running this week
  const eligibleReels = useMemo(() => {
    const categories = status?.categories ?? [];
    const list = reels.filter(
      (reel) =>
        (!reel.status || reel.status === "published") &&
        resolveEntryCategory(reel.category?.id ?? null, categories, businessCategoryId) !=
          null,
    );
    if (sort === "views") {
      return [...list].sort((a, b) => (b.stats?.views ?? 0) - (a.stats?.views ?? 0));
    }
    return list;
  }, [businessCategoryId, reels, sort, status?.categories]);

  // The picked reel must still be eligible
  useEffect(() => {
    if (
      selectedReelId != null &&
      !eligibleReels.some((reel) => reel.id === selectedReelId)
    ) {
      setSelectedReelId(null);
    }
  }, [eligibleReels, selectedReelId]);

  const doSubmit = useCallback(
    async (reel: OwnerReel) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      try {
        // Re-checks the deadline / entry, resolves the category; emits "entered"
        const entry = await enterChallengeWithReel(reel, businessCategoryId);
        setStatus((current) =>
          current ? { ...current, my_entry: entry } : current,
        );
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        void reload("quiet");
      } catch (err) {
        if (isRequestCanceled(err)) return;
        Logger.warn("Challenge entry failed:", err);
        setSubmitError(entryErrorMessage(err, t("somethingWentWrong")));
        const code = errorStatus(err);
        if (code === 422 || code === 403) void reload("quiet");
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [businessCategoryId, reload, setStatus, t],
  );

  const confirmSubmit = useCallback(() => {
    if (confirmOpenRef.current || submittingRef.current) return;
    const reel = eligibleReels.find((r) => r.id === selectedReelId);
    if (!reel) return;
    const close = () => {
      confirmOpenRef.current = false;
    };
    confirmOpenRef.current = true;
    Alert.alert(
      t("wcProConfirmTitle"),
      t("wcProConfirmText"),
      [
        { text: t("cancel"), style: "cancel", onPress: close },
        {
          text: t("wcProConfirmYes"),
          onPress: () => {
            close();
            void doSubmit(reel);
          },
        },
      ],
      { onDismiss: close },
    );
  }, [doSubmit, eligibleReels, selectedReelId, t]);

  const chooseVideo = useCallback(async () => {
    const allowed = await handleMediaLibraryPermission();
    if (!allowed) return;
    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: false,
        quality: 1,
        ...(Platform.OS === "ios" && {
          preferredAssetRepresentationMode:
            ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        }),
      });
      const asset = result.canceled ? null : result.assets?.[0];
      if (!asset?.uri) return;
      setPickedVideo(asset);
      setPickedThumb(null);
      generateThumbnail(asset.uri, 500, { width: 240, height: 240 })
        .then((uri) => setPickedThumb(uri))
        .catch(() => {});
    } catch (err) {
      Logger.error("Challenge video pick failed:", err);
      showBanner(t("error"), t("failedToSelectMedia"), "error", 3000);
    }
  }, [showBanner, t]);

  // Reel Studio (trim / style / preview) → publish step "Post & Enter Challenge"
  const postAndEnter = useCallback(() => {
    if (!pickedVideo?.uri || !challenge) return;
    startChallengeUpload(challenge.id);
    router.push({
      pathname: "/(main)/reelStudio" as any,
      params: {
        uri: encodeURIComponent(pickedVideo.uri),
        mimeType: pickedVideo.mimeType || "video/mp4",
        fileName: pickedVideo.fileName || "video.mp4",
        sourceType: "device",
        ...(pickedVideo.width ? { width: String(pickedVideo.width) } : {}),
        ...(pickedVideo.height ? { height: String(pickedVideo.height) } : {}),
      },
    });
  }, [challenge, pickedVideo, router]);

  const openMyEntry = useCallback(() => {
    router.replace("/(main)/challenges/myEntry" as any);
  }, [router]);

  const backToChallenge = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(main)/challenges/pro" as any);
  }, [router]);

  // ── Full-screen states ──

  const fullState = (() => {
    if (error === "forbidden") {
      return (
        <ClassStateView
          icon="storefront-outline"
          title={t("wcProOwnersOnlyTitle")}
          message={t("wcProOwnersOnlyText")}
        />
      );
    }
    if (loading && !status) return <ClassStateView loading message={t("loading")} />;
    if (error === "failed" && !status) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("wcProLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void reload("initial")}
        />
      );
    }
    return null;
  })();

  if (fullState) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("wcWeeklyChallenge")} />
        {fullState}
      </View>
    );
  }

  // ── Entry in: success ──
  if (state === "submitted") {
    return (
      <View style={styles.container}>
        <StackHeader title={challenge?.title || t("wcWeeklyChallenge")} />
        <ScrollView
          contentContainerStyle={[
            styles.successContent,
            { paddingBottom: insets.bottom + moderateHeightScale(28) },
          ]}
        >
          <View style={styles.successWrap} accessibilityLiveRegion="polite">
            <View style={styles.successBadge}>
              <MaterialCommunityIcons name="check" size={iconScale(44)} color={theme.white} />
            </View>
            <Text style={styles.successTitle} accessibilityRole="header">
              {t("wcEntrySubmittedTitle")}
            </Text>
            <Text style={styles.successText}>{t("wcEntrySubmittedText")}</Text>
          </View>
          <FlowButton icon="play-circle-outline" label={t("wcViewMyEntry")} onPress={openMyEntry} />
          <FlowButton
            variant="outline"
            icon="emoji-events"
            label={t("wcBackToChallenge")}
            onPress={backToChallenge}
          />
          <FlowButton variant="text" icon="home" label={t("goToHome")} onPress={resetToDashboardHome} />
        </ScrollView>
      </View>
    );
  }

  // ── Not open for this pro ──
  if (state !== "pending" || !challenge) {
    return (
      <View style={styles.container}>
        <StackHeader title={challenge?.title || t("wcWeeklyChallenge")} />
        <ScrollView contentContainerStyle={styles.successContent}>
          {state === "expired" ? (
            <MessageCard
              icon="calendar-lock-outline"
              title={t("wcInviteExpiredTitle")}
              text={t("wcInviteExpiredText")}
            />
          ) : state === "not_eligible" ? (
            <MessageCard
              icon="storefront-outline"
              title={t("wcProNotEligibleTitle")}
              text={t("wcProNotEligibleText")}
            />
          ) : (
            <MessageCard
              icon="trophy-outline"
              title={t("wcProNoChallengeTitle")}
              text={t("wcProNoChallengeText")}
            />
          )}
        </ScrollView>
      </View>
    );
  }

  const selectedReel = eligibleReels.find((r) => r.id === selectedReelId) ?? null;
  const maxSeconds = uploadMaxSeconds(getCachedMediaLimits());
  const pickedSeconds =
    pickedVideo?.duration != null && pickedVideo.duration > 0
      ? Math.round(pickedVideo.duration / 1000)
      : null;
  const pickedMb =
    pickedVideo?.fileSize != null && pickedVideo.fileSize > 0
      ? (pickedVideo.fileSize / (1024 * 1024)).toFixed(1)
      : null;

  return (
    <View style={styles.container}>
      <StackHeader title={challenge.title || t("wcWeeklyChallenge")} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: moderateHeightScale(20) }]}
        showsVerticalScrollIndicator={false}
      >
        <ChallengeBanner challenge={challenge} styles={styles} theme={theme} />

        {/* Existing reel / new upload */}
        <View style={styles.modeRow} accessibilityRole="tablist">
          {(
            [
              { key: "existing", label: t("wcSelectExistingReel"), icon: "check-circle-outline" },
              { key: "upload", label: t("wcUploadNewReel"), icon: "upload" },
            ] as const
          ).map((item) => {
            const on = mode === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                activeOpacity={0.85}
                onPress={() => {
                  setMode(item.key);
                  setSubmitError(null);
                }}
                style={[styles.modeButton, on && styles.modeButtonOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
              >
                <MaterialCommunityIcons
                  name={item.icon}
                  size={iconScale(16)}
                  color={on ? theme.white : theme.darkGreen}
                />
                <Text
                  style={[styles.modeText, on && styles.modeTextOn]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {mode === "existing" ? (
          <>
            <View style={styles.listHead}>
              <Text style={styles.listTitle} accessibilityRole="header">
                {t("wcYourReelsEligible")}
              </Text>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setSort((s) => (s === "recent" ? "views" : "recent"))}
                style={styles.sortButton}
                accessibilityRole="button"
                accessibilityHint={t("wcSortHint")}
              >
                <Text style={styles.sortText}>
                  {sort === "recent" ? t("wcSortRecent") : t("wcSortViews")}
                </Text>
                <MaterialCommunityIcons
                  name="chevron-down"
                  size={iconScale(16)}
                  color={theme.darkGreen}
                />
              </TouchableOpacity>
            </View>
            {reelsLoading && reels.length === 0 ? (
              <ActivityIndicator style={styles.loader} size="small" color={theme.darkGreen} />
            ) : reelsError && reels.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>{t("wcProReelsLoadError")}</Text>
                <FlowButton
                  compact
                  variant="outline"
                  icon="refresh"
                  label={t("retry")}
                  onPress={() => void loadReels()}
                />
              </View>
            ) : eligibleReels.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>{t("wcNoEligibleReels")}</Text>
                <FlowButton
                  compact
                  variant="outline"
                  icon="upload"
                  label={t("wcUploadNewReel")}
                  onPress={() => setMode("upload")}
                />
              </View>
            ) : (
              <View style={styles.grid}>
                {eligibleReels.map((reel) => (
                  <ReelTile
                    key={reel.id}
                    reel={reel}
                    width={tileWidth}
                    selected={reel.id === selectedReelId}
                    styles={styles}
                    theme={theme}
                    onPress={() => {
                      setSelectedReelId((cur) => (cur === reel.id ? null : reel.id));
                      setSubmitError(null);
                    }}
                  />
                ))}
              </View>
            )}
          </>
        ) : (
          <>
            <View style={styles.dropBox}>
              <MaterialCommunityIcons
                name="cloud-upload-outline"
                size={iconScale(34)}
                color={theme.darkGreen}
              />
              <Text style={styles.dropTitle}>{t("wcUploadYourReel")}</Text>
              <Text style={styles.dropText}>
                {t("wcUploadUpTo", { max_seconds: maxSeconds })}
              </Text>
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => void chooseVideo()}
                style={styles.chooseButton}
                accessibilityRole="button"
              >
                <MaterialCommunityIcons
                  name="video-box"
                  size={iconScale(18)}
                  color={theme.darkGreen}
                />
                <Text style={styles.chooseText}>{t("wcChooseVideo")}</Text>
              </TouchableOpacity>
            </View>
            {pickedVideo ? (
              <View style={styles.fileRow}>
                <View style={styles.fileThumb}>
                  {pickedThumb ? (
                    <Image source={{ uri: pickedThumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <MaterialCommunityIcons name="movie-open-outline" size={iconScale(20)} color={theme.white70} />
                  )}
                  {pickedSeconds != null ? (
                    <Text style={styles.fileThumbTime}>{formatClipLength(pickedSeconds)}</Text>
                  ) : null}
                </View>
                <View style={styles.fileBody}>
                  <Text style={styles.fileName} numberOfLines={1}>
                    {pickedVideo.fileName || t("wcNewVideo")}
                  </Text>
                  <Text style={styles.fileMeta} numberOfLines={1}>
                    {[
                      pickedSeconds != null ? t("wcSecondsShort", { seconds: pickedSeconds }) : null,
                      pickedMb ? `${pickedMb} MB` : null,
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setPickedVideo(null);
                    setPickedThumb(null);
                  }}
                  hitSlop={10}
                  style={styles.fileRemove}
                  accessibilityRole="button"
                  accessibilityLabel={t("remove")}
                >
                  <MaterialCommunityIcons name="close" size={iconScale(20)} color={theme.darkGreen} />
                </TouchableOpacity>
              </View>
            ) : null}
            <InfoNote icon="movie-edit" text={t("wcUploadNextNote")} />
          </>
        )}

        {submitError ? <InfoNote tone="error" icon="error-outline" text={submitError} /> : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + moderateHeightScale(10) }]}>
        {mode === "existing" ? (
          <FlowButton
            icon="emoji-events"
            label={t("wcEnterWithThisReel")}
            loading={submitting}
            disabled={!selectedReel}
            onPress={confirmSubmit}
          />
        ) : (
          <FlowButton
            icon="emoji-events"
            label={t("wcPostAndEnter")}
            disabled={!pickedVideo}
            onPress={postAndEnter}
          />
        )}
        <Text style={styles.footerNote}>{t("wcOneEntryPerPro")}</Text>
      </View>
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

function ChallengeBanner({
  challenge,
  styles,
  theme,
}: {
  challenge: Challenge;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const columns = [
    {
      key: "entries",
      icon: "calendar-blank-outline" as const,
      label: t("wcColEntries"),
      value: formatChallengeDayRange(challenge.week_start_date, challenge.entries_close_at),
    },
    {
      key: "voting",
      icon: "vote-outline" as const,
      label: t("wcColVoting"),
      value: formatChallengeDayRange(challenge.voting_opens_at, challenge.voting_closes_at),
    },
    {
      key: "spotlight",
      icon: "trophy-outline" as const,
      label: t("wcTimelineSpotlight"),
      value: formatChallengeDayRange(challenge.spotlight_starts_at, challenge.spotlight_ends_at),
    },
  ].filter((c) => !!c.value);

  return (
    <>
      <LinearGradient
        colors={[theme.marketGreen, theme.darkGreen]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.banner}
      >
        <View style={styles.flex}>
          <Text style={styles.bannerBrand}>FreshPass</Text>
          <Text style={styles.bannerTitle} numberOfLines={3}>
            {challenge.title || t("wcWeeklyChallenge")}
          </Text>
        </View>
        <MaterialCommunityIcons name="trophy" size={iconScale(56)} color={theme.goldenBuy} />
      </LinearGradient>
      <Text style={styles.bannerSub}>{t("wcShowcaseLine")}</Text>
      {columns.length > 0 ? (
        <View style={styles.columns}>
          {columns.map((col, index) => (
            <View
              key={col.key}
              style={[styles.column, index > 0 && styles.columnDivider]}
              accessible
              accessibilityLabel={`${col.label}, ${col.value}`}
            >
              <MaterialCommunityIcons name={col.icon} size={iconScale(18)} color={theme.darkGreen} />
              <View style={styles.flex}>
                <Text style={styles.columnLabel} numberOfLines={2}>
                  {col.label}
                </Text>
                <Text style={styles.columnValue} numberOfLines={1}>
                  {col.value}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.eligibleRow}>
        <MaterialCommunityIcons name="check-circle" size={iconScale(24)} color={theme.successGreen} />
        <View style={styles.flex}>
          <Text style={styles.eligibleTitle}>{t("wcYoureEligible")}</Text>
          <Text style={styles.eligibleText}>{t("wcActiveProfessional")}</Text>
        </View>
      </View>
    </>
  );
}

function ReelTile({
  reel,
  width,
  selected,
  styles,
  theme,
  onPress,
}: {
  reel: OwnerReel;
  width: number;
  selected: boolean;
  styles: Styles;
  theme: Theme;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const thumb = resolveApiImageUrl(reel.video?.thumbnail_url ?? null);
  const length = formatClipLength(reelSeconds(reel));
  const views = formatCompactCount(reel.stats?.views);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[
        styles.tile,
        { width, height: Math.round(width * 1.3) },
        selected && styles.tileSelected,
      ]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${reel.caption?.trim() || t("wcProReelUntitled")}, ${views}`}
    >
      {thumb ? (
        <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <MaterialCommunityIcons name="movie-open-outline" size={iconScale(24)} color={theme.white70} />
      )}
      <View style={styles.tileIcon}>
        <MaterialCommunityIcons name="movie-open-play-outline" size={iconScale(13)} color={theme.white} />
      </View>
      {selected ? (
        <View style={styles.tileCheck}>
          <MaterialCommunityIcons name="check" size={iconScale(15)} color={theme.white} />
        </View>
      ) : null}
      <View style={styles.tileFoot}>
        <Text style={styles.tileFootText}>{length}</Text>
        <View style={styles.tileViews}>
          <MaterialCommunityIcons name="play" size={iconScale(12)} color={theme.white} />
          <Text style={styles.tileFootText}>{views}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    flex: { flex: 1 },
    content: {
      paddingHorizontal: SIDE,
      paddingTop: moderateHeightScale(14),
      gap: moderateHeightScale(14),
    },
    banner: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(18),
      paddingVertical: moderateHeightScale(16),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    bannerBrand: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      fontStyle: "italic",
      color: theme.goldenBuy,
    },
    bannerTitle: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      fontStyle: "italic",
      color: theme.goldenBuy,
    },
    bannerSub: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      textAlign: "center",
      marginTop: -moderateHeightScale(4),
    },
    columns: {
      flexDirection: "row",
      paddingVertical: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(6),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    column: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(6),
    },
    columnDivider: {
      borderLeftWidth: 1,
      borderLeftColor: theme.borderLight,
    },
    columnLabel: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    columnValue: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    eligibleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    eligibleTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    eligibleText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    modeRow: {
      flexDirection: "row",
      gap: moderateWidthScale(8),
    },
    modeButton: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      minHeight: 44,
      paddingHorizontal: moderateWidthScale(8),
      borderRadius: moderateWidthScale(10),
      borderWidth: 1,
      borderColor: theme.borderLight,
      backgroundColor: theme.white,
    },
    modeButtonOn: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.darkGreen,
    },
    modeText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    modeTextOn: { color: theme.white, fontFamily: fonts.fontBold },
    listHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: -moderateHeightScale(4),
    },
    listTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sortButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(2),
      minHeight: 44,
      paddingLeft: moderateWidthScale(10),
    },
    sortText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    loader: { paddingVertical: moderateHeightScale(24) },
    emptyBox: {
      alignItems: "flex-start",
      gap: moderateHeightScale(10),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    emptyText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: GRID_GAP,
    },
    tile: {
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: "transparent",
    },
    tileSelected: {
      borderWidth: 3,
      borderColor: theme.successCheck,
    },
    tileIcon: {
      position: "absolute",
      top: moderateWidthScale(6),
      left: moderateWidthScale(6),
      padding: moderateWidthScale(3),
      borderRadius: moderateWidthScale(5),
      backgroundColor: theme.lightGreen5,
    },
    tileCheck: {
      position: "absolute",
      top: moderateWidthScale(6),
      right: moderateWidthScale(6),
      width: moderateWidthScale(22),
      height: moderateWidthScale(22),
      borderRadius: moderateWidthScale(11),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.successCheck,
      borderWidth: 1.5,
      borderColor: theme.white,
    },
    tileFoot: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(4),
      backgroundColor: theme.lightGreen5,
    },
    tileViews: { flexDirection: "row", alignItems: "center", gap: 2 },
    tileFootText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      fontVariant: ["tabular-nums"],
    },
    dropBox: {
      alignItems: "center",
      gap: moderateHeightScale(4),
      paddingVertical: moderateHeightScale(22),
      paddingHorizontal: moderateWidthScale(16),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: theme.lightGreen,
      backgroundColor: theme.white,
    },
    dropTitle: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    dropText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      textAlign: "center",
    },
    chooseButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      minHeight: 44,
      marginTop: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(18),
      borderRadius: 22,
      borderWidth: 1.5,
      borderColor: theme.darkGreen,
      backgroundColor: theme.white,
    },
    chooseText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    fileRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(10),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.borderLight,
    },
    fileThumb: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(8),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    fileThumbTime: {
      position: "absolute",
      bottom: 2,
      left: 4,
      fontSize: fontSize.size10,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    fileBody: { flex: 1 },
    fileName: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    fileMeta: {
      marginTop: 2,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    fileRemove: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    footer: {
      paddingHorizontal: SIDE,
      paddingTop: moderateHeightScale(10),
      backgroundColor: theme.background,
      borderTopWidth: 1,
      borderTopColor: theme.borderLight,
    },
    footerNote: {
      marginTop: moderateHeightScale(6),
      textAlign: "center",
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      fontStyle: "italic",
      color: theme.textMuted,
    },
    successContent: {
      flexGrow: 1,
      paddingHorizontal: SIDE,
      paddingTop: moderateHeightScale(32),
      gap: moderateHeightScale(12),
    },
    successWrap: {
      alignItems: "center",
      marginBottom: moderateHeightScale(12),
    },
    successBadge: {
      width: moderateWidthScale(84),
      height: moderateWidthScale(84),
      borderRadius: moderateWidthScale(42),
      backgroundColor: theme.successGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    successTitle: {
      marginTop: moderateHeightScale(16),
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    successText: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      textAlign: "center",
    },
  });
