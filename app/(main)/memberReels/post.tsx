import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import dayjs from "dayjs";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import * as VideoThumbnails from "expo-video-thumbnails";
import { MaterialCommunityIcons } from "@expo/vector-icons";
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
import {
  FlowCard,
  InfoNote,
  SourceCard,
  SourceCardRow,
} from "@/src/components/reelFlow/flowParts";
import {
  ChoiceChips,
  FlowTextField,
  SelectField,
} from "@/src/components/reelFlow/detailsFields";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import {
  LockedFeatureCard,
  SegmentTabs,
  StatusPill,
} from "@/src/components/ambassador/parts";
import LocalVideoPreviewModal from "@/src/components/localVideoPreviewModal";
import { usePickVideo, type PickedVideo } from "@/src/hooks/usePickVideo";
import {
  fetchMemberReel,
  fetchMemberReelPros,
  fetchMemberReels,
  isNotAvailableYet,
  postMemberReel,
  type PostMemberReelPhase,
} from "@/src/services/memberReelService";
import { fetchAffiliateApplications } from "@/src/services/affiliateService";
import { fetchRank, getCachedRank } from "@/src/services/rankService";
import { fetchReelCategories } from "@/src/services/reelsService";
import { fetchOwnerBookingServices } from "@/src/services/ownerBookingService";
import { isUploadAbort } from "@/src/services/videoUploadService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { isRequestCanceled } from "@/src/services/api";
import { resolveApiImageUrl } from "@/src/utils/media";
import { resetToDashboardHome } from "@/src/utils/navigation";
import Logger from "@/src/services/logger";
import type {
  AffiliateApplication,
  MemberReel,
  MemberReelPro,
} from "@/src/types/affiliateProgram";
import type { RankData } from "@/src/types/rank";

/** md §7.1: caption "Required, max 2200" */
const CAPTION_MAX = 2200;
/** md §7.1: poll GET /api/member-reels/{id} while the video is processing */
const POLL_MS = 5000;

type Option = { id: number; name: string };
type FieldKey = "video" | "pro" | "category" | "service" | "caption";
type FieldErrors = Record<FieldKey, string | null>;
const NO_ERRORS: FieldErrors = {
  video: null,
  pro: null,
  category: null,
  service: null,
  caption: null,
};

type Gate =
  | { state: "loading" }
  | { state: "error" }
  | {
      state: "ready";
      canPost: boolean;
      maxSeconds: number | null;
      rank: RankData | null;
    };

type ProsState =
  | { state: "loading" }
  | { state: "error" }
  | { state: "unavailable" }
  | { state: "ready"; pros: MemberReelPro[] };

type Posted = { reel: MemberReel | null; message: string | null };

function formatDuration(seconds: number | null): string | null {
  if (seconds == null || !(seconds > 0)) return null;
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const firstField = (err: unknown, keys: string[]): string | null => {
  for (const key of keys) {
    const msg = getApiFieldError(err, key);
    if (msg) return msg;
  }
  return null;
};

/**
 * Server 422 / 403 → field messages for the fields on screen, the rest as
 * one message near the Post button.
 */
function readPostError(
  err: unknown,
  visible: Record<FieldKey, boolean>,
  fallback: string,
): { fields: FieldErrors; message: string | null } {
  const raw: FieldErrors = {
    video: firstField(err, [
      "file",
      "duration_seconds",
      "source_type",
      "width",
      "height",
    ]),
    pro: firstField(err, ["business_id"]),
    category: firstField(err, ["category_id"]),
    service: firstField(err, ["service_id"]),
    caption: firstField(err, ["caption"]),
  };
  const fields = { ...NO_ERRORS };
  const hidden: string[] = [];
  (Object.keys(raw) as FieldKey[]).forEach((key) => {
    const msg = raw[key];
    if (!msg) return;
    if (visible[key]) fields[key] = msg;
    else hidden.push(msg);
  });
  const other = firstField(err, ["application_id", "reuse_pro_reel", "type"]);
  const shown = Object.values(fields).some(Boolean);
  const e = err as { data?: { message?: string }; message?: string } | null;
  const message =
    other ||
    hidden[0] ||
    (shown ? null : e?.data?.message || e?.message || fallback);
  return { fields, message };
}

/**
 * Post a reel (Phase 9 §7): Ambassadors / Affiliates post their own look
 * (tied to a pro they had a completed visit with) or a product reel for an
 * approved promotion (own video, or the pro's reel when the pro allowed it).
 * Locked by can_post / can_publish_reels. Length limit = server max_seconds.
 */
export default function PostMemberReelScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    kind?: string;
    applicationId?: string;
    /** "1" → repost the pro's reel (caption only) */
    reuse?: string;
    /** "myReels" when opened from My Reels (it sits right below) */
    from?: string;
  }>();
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const signedIn = useAppSelector((state) => !!state.user.accessToken) && !isGuest;
  const { pickFromLibrary, recordWithCamera } = usePickVideo();

  const kind: "look" | "product" = params.kind === "product" ? "product" : "look";
  const applicationId = useMemo(() => {
    const id = Number(params.applicationId);
    return Number.isFinite(id) && id > 0 ? id : null;
  }, [params.applicationId]);

  const [gate, setGate] = useState<Gate>({ state: "loading" });
  const gateRequestRef = useRef(0);

  // Look: pros with a completed visit, optional service
  const [prosState, setProsState] = useState<ProsState>({ state: "loading" });
  const [pro, setPro] = useState<MemberReelPro | null>(null);
  const [services, setServices] = useState<Option[]>([]);
  const [serviceId, setServiceId] = useState<number | null>(null);
  const servicesRequestRef = useRef(0);

  // Product: the approved promotion (summary + whether reuse is allowed)
  const [application, setApplication] = useState<AffiliateApplication | null>(null);
  const [applicationLoading, setApplicationLoading] = useState(kind === "product");
  const [reuse, setReuse] = useState(kind === "product" && params.reuse === "1");

  // Category (GET /api/reels/categories)
  const [categories, setCategories] = useState<Option[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [category, setCategory] = useState<Option | null>(null);
  const categoriesLoadingRef = useRef(false);

  const [video, setVideo] = useState<PickedVideo | null>(null);
  const [thumbUri, setThumbUri] = useState<string | null>(null);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [caption, setCaption] = useState("");
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<PostMemberReelPhase>("preparing");
  const [posted, setPosted] = useState<Posted | null>(null);
  const [pollTick, setPollTick] = useState(0);
  const [pollStopped, setPollStopped] = useState(false);

  const sendingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const alertOpenRef = useRef(false);

  // Leaving the screen stops an upload in progress
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  // ── Can post? (list gives can_post + max_seconds; rank is the fallback) ──
  const loadGate = useCallback(async () => {
    const request = ++gateRequestRef.current;
    setGate({ state: "loading" });
    const [listResult, rankResult] = await Promise.allSettled([
      fetchMemberReels(1, 1),
      fetchRank(),
    ]);
    if (request !== gateRequestRef.current || !mountedRef.current) return;
    const rank =
      rankResult.status === "fulfilled" ? rankResult.value : getCachedRank();
    if (listResult.status === "fulfilled") {
      setGate({
        state: "ready",
        canPost: listResult.value.can_post,
        maxSeconds: listResult.value.max_seconds,
        rank,
      });
      return;
    }
    Logger.warn("Member reels (post gate) failed:", listResult.reason);
    if (rank) {
      setGate({
        state: "ready",
        canPost: rank.profile.can_publish_reels === true,
        maxSeconds: null,
        rank,
      });
      return;
    }
    setGate({ state: "error" });
  }, []);

  useEffect(() => {
    if (signedIn) void loadGate();
  }, [loadGate, signedIn]);

  const ready = gate.state === "ready" && gate.canPost;
  const maxSeconds = gate.state === "ready" ? gate.maxSeconds : null;

  // ── Pros (look) ──
  const loadPros = useCallback(async () => {
    setProsState({ state: "loading" });
    try {
      const pros = await fetchMemberReelPros();
      if (!mountedRef.current) return;
      setProsState({ state: "ready", pros });
      // Only one pro: pick it straight away
      if (pros.length === 1) setPro((prev) => prev ?? pros[0]);
    } catch (err) {
      if (!mountedRef.current || isRequestCanceled(err)) return;
      if (isNotAvailableYet(err)) {
        setProsState({ state: "unavailable" });
        return;
      }
      Logger.warn("Member reel pros failed:", err);
      setProsState({ state: "error" });
    }
  }, []);

  useEffect(() => {
    if (ready && kind === "look") void loadPros();
  }, [kind, loadPros, ready]);

  // Services of the chosen pro: the ones sent with the pros list, else the
  // pro's active services (per_page=100)
  const proId = pro?.id ?? null;
  const proServices = pro?.services;
  useEffect(() => {
    const request = ++servicesRequestRef.current;
    setServices([]);
    setServiceId(null);
    if (proId == null || kind !== "look") return;
    if (proServices && proServices.length > 0) {
      setServices(proServices.map((s) => ({ id: s.id, name: s.name })));
      return;
    }
    fetchOwnerBookingServices(proId)
      .then((list) => {
        if (request !== servicesRequestRef.current || !mountedRef.current) return;
        setServices(
          list
            .filter((s) => s.name && s.name !== "—")
            .map((s) => ({ id: s.id, name: s.name })),
        );
      })
      .catch((err) => {
        if (!isRequestCanceled(err)) Logger.warn("Pro services failed:", err);
      });
  }, [kind, proId, proServices]);

  // ── Approved promotion (product) ──
  useEffect(() => {
    if (!ready || kind !== "product" || applicationId == null) {
      setApplicationLoading(false);
      return;
    }
    let cancelled = false;
    setApplicationLoading(true);
    fetchAffiliateApplications({ status: "approved", perPage: 100 })
      .then((page) => {
        if (cancelled) return;
        setApplication(page.applications.find((a) => a.id === applicationId) ?? null);
      })
      .catch((err) => {
        if (!isRequestCanceled(err)) Logger.warn("Approved promotion failed:", err);
      })
      .finally(() => {
        if (!cancelled) setApplicationLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applicationId, kind, ready]);

  // ── Categories ──
  const loadCategories = useCallback(async () => {
    if (categoriesLoadingRef.current) return;
    categoriesLoadingRef.current = true;
    setCategoriesLoading(true);
    try {
      const list = await fetchReelCategories();
      if (!mountedRef.current) return;
      setCategories(
        list
          .filter((c) => c && c.id > 0 && !c.is_freshy && !!c.name)
          .map((c) => ({ id: c.id, name: c.name })),
      );
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Reel categories failed:", err);
    } finally {
      categoriesLoadingRef.current = false;
      if (mountedRef.current) setCategoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) void loadCategories();
  }, [loadCategories, ready]);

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
        Logger.warn("Member reel thumbnail failed:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [video?.uri]);

  // ── After posting: poll while the video is processing ──
  const postedId = posted?.reel?.id ?? null;
  const postedStatus = posted?.reel?.status ?? null;
  useEffect(() => {
    if (postedId == null || postedStatus !== "processing" || pollStopped) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchMemberReel(postedId)
        .then((fresh) => {
          if (cancelled || !mountedRef.current) return;
          setPosted((prev) => (prev ? { ...prev, reel: fresh } : prev));
        })
        .catch((err) => {
          if (cancelled || !mountedRef.current) return;
          // Gone (deleted / taken down): stop asking
          if ((err as { status?: number } | null)?.status === 404) {
            setPollStopped(true);
          } else if (!isRequestCanceled(err)) {
            Logger.warn("Member reel poll failed:", err);
          }
        })
        .finally(() => {
          if (!cancelled && mountedRef.current) setPollTick((n) => n + 1);
        });
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pollStopped, pollTick, postedId, postedStatus]);

  const takeVideo = useCallback(
    async (source: "camera" | "device") => {
      const picked =
        source === "camera"
          ? await recordWithCamera(
              maxSeconds != null ? { maxDurationSec: maxSeconds } : undefined,
            )
          : await pickFromLibrary();
      if (!picked || !mountedRef.current) return;
      setFormError(null);
      if (
        maxSeconds != null &&
        picked.durationSeconds != null &&
        // Same tolerance as the upload's duration_seconds (ceil(s - 0.1))
        picked.durationSeconds > maxSeconds + 0.1
      ) {
        setErrors((prev) => ({
          ...prev,
          video: t("mrVideoTooLong", { count: maxSeconds }),
        }));
        return;
      }
      setVideo(picked);
      setErrors((prev) => ({ ...prev, video: null }));
    },
    [maxSeconds, pickFromLibrary, recordWithCamera, t],
  );

  const changeVideo = useCallback(() => {
    if (alertOpenRef.current) return;
    alertOpenRef.current = true;
    const done = () => {
      alertOpenRef.current = false;
    };
    Alert.alert(
      t("srChangeVideo"),
      undefined,
      [
        {
          text: t("srRecordVideo"),
          onPress: () => {
            done();
            void takeVideo("camera");
          },
        },
        {
          text: t("srChooseFromPhone"),
          onPress: () => {
            done();
            void takeVideo("device");
          },
        },
        { text: t("cancel"), style: "cancel", onPress: done },
      ],
      { onDismiss: done },
    );
  }, [t, takeVideo]);

  const isReuse = kind === "product" && reuse;
  const visibleFields: Record<FieldKey, boolean> = {
    video: !isReuse,
    pro: kind === "look",
    category: !isReuse,
    service: kind === "look" && services.length > 0,
    caption: true,
  };

  const handlePost = async () => {
    if (sendingRef.current || !ready) return;
    if (kind === "product" && applicationId == null) return;
    const local: FieldErrors = {
      video: !isReuse && !video ? t("mrNeedVideo") : null,
      pro: kind === "look" && !pro ? t("mrNeedPro") : null,
      category: !isReuse && !category ? t("autoReelNeedCategory") : null,
      service: null,
      caption: caption.trim() ? null : t("mrNeedCaption"),
    };
    setFormError(null);
    if (Object.values(local).some(Boolean)) {
      setErrors(local);
      return;
    }
    sendingRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setSending(true);
    setProgress(0);
    setPhase("preparing");
    setErrors(NO_ERRORS);
    const onProgress = (ratio: number, nextPhase: PostMemberReelPhase) => {
      if (!mountedRef.current) return;
      setProgress(ratio);
      setPhase(nextPhase);
    };
    try {
      let result: Posted;
      if (kind === "look") {
        result = await postMemberReel({
          kind: "look",
          video: video!,
          businessId: pro!.id,
          categoryId: category!.id,
          serviceId,
          caption,
          onProgress,
          signal: controller.signal,
        });
      } else if (isReuse) {
        result = await postMemberReel({
          kind: "product",
          applicationId: applicationId!,
          reuseProReel: true,
          caption,
        });
      } else {
        result = await postMemberReel({
          kind: "product",
          applicationId: applicationId!,
          video: video!,
          categoryId: category!.id,
          caption,
          onProgress,
          signal: controller.signal,
        });
      }
      if (!mountedRef.current) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPollStopped(false);
      setPosted(result);
    } catch (err) {
      if (!mountedRef.current) return;
      if (isUploadAbort(err)) {
        setFormError(t("mrUploadCancelled"));
      } else {
        Logger.warn("Post member reel failed:", err);
        const { fields, message } = readPostError(
          err,
          visibleFields,
          t("mrPostFailed"),
        );
        setErrors(fields);
        setFormError(message);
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

  const resetForAnother = useCallback(() => {
    setVideo(null);
    setCaption("");
    setServiceId(null);
    setErrors(NO_ERRORS);
    setFormError(null);
    setProgress(0);
    setPosted(null);
    setPollStopped(false);
  }, []);

  const viewMyReels = useCallback(() => {
    // Opened from My Reels: go back to it (it switches to Posted on the signal)
    if (params.from === "myReels" && router.canGoBack()) {
      router.back();
      return;
    }
    router.replace({
      pathname: "/(main)/myReels",
      params: { tab: "posted" },
    } as any);
  }, [params.from, router]);

  const title = kind === "product" ? t("mrPostProductTitle") : t("mrPostLookTitle");

  if (!signedIn) {
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        <ClassStateView icon="lock-closed-outline" title={t("mrSignInToPost")} />
      </View>
    );
  }

  if (gate.state === "loading") {
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        <ClassStateView loading message={t("loading")} />
      </View>
    );
  }

  if (gate.state === "error") {
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("mrPostLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void loadGate()}
        />
      </View>
    );
  }

  if (!gate.canPost) {
    const suspended = gate.rank?.profile.is_suspended === true;
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        <View style={styles.content}>
          <LockedFeatureCard
            title={t("mrPostReelTitle")}
            text={
              suspended
                ? gate.rank?.profile.suspension_reason || t("mrPostReelSuspended")
                : t("mrPostReelLockedText")
            }
            onPress={() => router.push("/(main)/rank" as any)}
          />
        </View>
      </View>
    );
  }

  if (kind === "product" && applicationId == null) {
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        <ClassStateView icon="pricetag-outline" title={t("mrPromotionMissing")} />
      </View>
    );
  }

  if (posted) {
    const reel = posted.reel;
    const status = reel?.status ?? "published";
    const processing = status === "processing";
    const failed = status === "failed";
    const removed = status === "removed";
    const held = status === "held";
    const successTitle = processing
      ? t("mrPostedProcessingTitle")
      : failed
        ? t("mrPostedFailedTitle")
        : removed
          ? t("mrPostedRemovedTitle")
          : held
            ? t("mrStatusHeld")
            : t("mrPostedLiveTitle");
    const successText = processing
      ? posted.message || t("mrPostedProcessingText")
      : failed
        ? reel?.video_failure_reason || t("mrFailedHint")
        : removed
          ? t("mrRemovedHint")
          : held
            ? posted.message || t("mrHeldHint")
            : t("mrPostedLiveText");
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        <Animated.ScrollView
          entering={FadeIn.duration(250)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + moderateHeightScale(28) },
          ]}
        >
          <View style={styles.successTop}>
            <View style={[styles.successCircle, (failed || removed) && styles.successCircleBad]}>
              <MaterialCommunityIcons
                name={
                  failed || removed
                    ? "alert-circle-outline"
                    : processing
                      ? "progress-upload"
                      : held
                        ? "clock-outline"
                        : "check-decagram"
                }
                size={iconScale(36)}
                color={failed || removed ? theme.red : theme.goldenBuy}
              />
            </View>
            <Text style={styles.successTitle} accessibilityRole="header">
              {successTitle}
            </Text>
            <Text style={styles.successText}>{successText}</Text>
            {processing && !pollStopped ? (
              <View style={styles.processingRow} accessibilityLiveRegion="polite">
                <ActivityIndicator size="small" color={theme.orangeBrownText} />
                <Text style={styles.processingText}>{t("mrPostedProcessingHint")}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.successActions}>
            <FlowButton
              label={t("mrViewMyReels")}
              icon="video-library"
              onPress={viewMyReels}
            />
            {kind === "look" ? (
              <FlowButton
                variant="outline"
                label={t("mrPostAnother")}
                icon="add"
                onPress={resetForAnother}
              />
            ) : null}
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
  const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  // Look reels need a pro from a completed visit: no list → nothing to post
  const prosUnavailable =
    kind === "look" &&
    (prosState.state === "unavailable" ||
      (prosState.state === "ready" && prosState.pros.length === 0));
  const showReuseChoice =
    kind === "product" && (application?.reel_reuse_requested === true || reuse);
  // Steps: 1 video (or the pro's reel), 2 pro (look only), then details
  const proStep = 2;
  const detailsStep = kind === "look" ? 3 : 2;

  const videoSection = (
    <>
      <SectionHeader
        number={1}
        title={t("mrStepVideo")}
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
      {maxSeconds != null ? (
        <Text style={styles.hint}>{t("mrVideoMaxHint", { count: maxSeconds })}</Text>
      ) : null}
      {errors.video ? (
        <InfoNote tone="error" icon="error-outline" text={errors.video} style={styles.fieldNote} />
      ) : null}
    </>
  );

  const categoryField = (
    <SelectField
      label={t("category")}
      required
      value={category?.name ?? null}
      placeholder={t("selectCategory")}
      open={categoryOpen}
      loading={categoriesLoading}
      options={categories}
      selectedId={category?.id ?? null}
      onToggle={() => {
        if (sending) return;
        if (!categoryOpen && categories.length === 0) void loadCategories();
        setCategoryOpen((v) => !v);
      }}
      onSelect={(option) => {
        setCategory(option);
        setCategoryOpen(false);
        setErrors((prev) => ({ ...prev, category: null }));
      }}
      helper={errors.category}
    />
  );

  const captionField = (
    <FlowTextField
      label={t("mrCaptionLabel")}
      required
      value={caption}
      onChangeText={(text) => {
        setCaption(text);
        if (errors.caption) setErrors((prev) => ({ ...prev, caption: null }));
      }}
      placeholder={
        kind === "product" ? t("mrCaptionPlaceholderProduct") : t("mrCaptionPlaceholderLook")
      }
      multiline
      maxCount={CAPTION_MAX}
      error={errors.caption}
      editable={!sending}
    />
  );

  return (
    <View style={styles.container}>
      <StackHeader title={title} />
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
              name={kind === "product" ? "shopping-outline" : "movie-open-star-outline"}
              size={iconScale(26)}
              color={theme.goldenBuy}
            />
          </View>
          <View style={styles.flex}>
            <Text style={styles.introTitle}>{title}</Text>
            <Text style={styles.introText}>
              {kind === "product" ? t("mrIntroProduct") : t("mrIntroLook")}
            </Text>
          </View>
        </View>

        {/* ── Product: the approved promotion ── */}
        {kind === "product" ? (
          applicationLoading ? (
            <ActivityIndicator style={styles.inlineLoader} color={theme.darkGreen} />
          ) : application ? (
            <ProductSummary application={application} styles={styles} theme={theme} />
          ) : null
        ) : null}

        {showReuseChoice ? (
          <SegmentTabs<"reuse" | "own">
            tabs={[
              { key: "reuse", label: t("mrUseProReel") },
              { key: "own", label: t("mrCreateOwnReel") },
            ]}
            value={reuse ? "reuse" : "own"}
            onChange={(key) => {
              if (sending) return;
              setReuse(key === "reuse");
              setErrors(NO_ERRORS);
              setFormError(null);
            }}
            style={styles.tabs}
          />
        ) : null}

        {isReuse ? (
          <>
            <SectionHeader
              number={1}
              title={t("mrStepProReel")}
              done
              styles={styles}
              theme={theme}
            />
            <ProReelPreview application={application} styles={styles} theme={theme} />
            <InfoNote
              icon="info-outline"
              text={t("mrReuseNote")}
              style={styles.fieldNote}
            />
          </>
        ) : (
          videoSection
        )}

        {/* ── Look: pro from completed visits ── */}
        {kind === "look" ? (
          <>
            <SectionHeader
              number={proStep}
              title={t("mrStepPro")}
              done={!!pro}
              styles={styles}
              theme={theme}
            />
            {prosState.state === "loading" ? (
              <ActivityIndicator style={styles.inlineLoader} color={theme.darkGreen} />
            ) : prosState.state === "unavailable" ? (
              <InfoNote
                tone="warm"
                icon="schedule"
                title={t("mrProsUnavailableTitle")}
                text={t("mrProsUnavailableText")}
              />
            ) : prosState.state === "error" ? (
              <FlowCard style={styles.card}>
                <Text style={styles.cardText}>{t("mrProsLoadError")}</Text>
                <FlowButton
                  compact
                  variant="outline"
                  label={t("retry")}
                  icon="refresh"
                  onPress={() => void loadPros()}
                />
              </FlowCard>
            ) : prosState.pros.length === 0 ? (
              <InfoNote icon="info-outline" text={t("mrProsEmpty")} />
            ) : (
              <View style={styles.proList} accessibilityRole="radiogroup">
                {prosState.pros.map((item) => (
                  <ProOption
                    key={item.id}
                    pro={item}
                    selected={item.id === pro?.id}
                    disabled={sending}
                    onPress={() => {
                      setPro(item);
                      setErrors((prev) => ({ ...prev, pro: null, service: null }));
                    }}
                    styles={styles}
                    theme={theme}
                  />
                ))}
              </View>
            )}
            {errors.pro ? (
              <InfoNote tone="error" icon="error-outline" text={errors.pro} style={styles.fieldNote} />
            ) : null}
          </>
        ) : null}

        {/* ── Details ── */}
        <SectionHeader
          number={detailsStep}
          title={isReuse ? t("mrStepCaption") : t("mrStepDetails")}
          done={!!caption.trim() && (isReuse || !!category)}
          styles={styles}
          theme={theme}
        />
        <View style={styles.fields}>
          {!isReuse ? categoryField : null}
          {kind === "look" && services.length > 0 ? (
            <ChoiceChips
              label={t("serviceOptional")}
              options={services}
              selectedId={serviceId}
              onSelect={(id) => {
                if (sending) return;
                setServiceId(id);
                if (errors.service) setErrors((prev) => ({ ...prev, service: null }));
              }}
            />
          ) : null}
          {errors.service ? (
            <InfoNote tone="error" icon="error-outline" text={errors.service} />
          ) : null}
          {captionField}
        </View>

        {/* ── Post ── */}
        {formError ? (
          <InfoNote tone="error" icon="error-outline" text={formError} style={styles.errorNote} />
        ) : null}

        {sending ? (
          <FlowCard style={[styles.card, styles.progressCard]}>
            {isReuse ? (
              <View style={styles.progressHead}>
                <ActivityIndicator size="small" color={theme.orangeBrownText} />
                <Text style={styles.progressLabel}>{t("mrPosting")}</Text>
              </View>
            ) : (
              <>
                <View style={styles.progressHead}>
                  <Text style={styles.progressLabel}>
                    {phase === "preparing" ? t("srPreparingVideo") : t("mrUploading")}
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
              </>
            )}
          </FlowCard>
        ) : (
          <FlowButton
            label={t("mrPostButton")}
            icon="publish"
            disabled={prosUnavailable}
            onPress={() => void handlePost()}
            style={styles.submit}
          />
        )}
        {!sending ? <Text style={styles.submitNote}>{t("mrPostNote")}</Text> : null}
      </KeyboardAwareScrollView>

      <LocalVideoPreviewModal
        visible={previewVisible}
        uri={video?.uri ?? null}
        onClose={() => setPreviewVisible(false)}
      />
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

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
  styles: Styles;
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

function ProOption({
  pro,
  selected,
  disabled,
  onPress,
  styles,
  theme,
}: {
  pro: MemberReelPro;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const image = resolveApiImageUrl(pro.image_url);
  const visit = pro.last_visit_date ? dayjs(pro.last_visit_date) : null;
  const lastVisit = visit?.isValid() ? visit.format("MMM D, YYYY") : null;
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      disabled={disabled}
      style={[styles.proRow, selected && styles.proRowSelected]}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={pro.title || t("srYourPro")}
    >
      <View style={styles.proAvatar}>
        {image ? (
          <Image
            source={{ uri: image }}
            style={styles.proAvatarImage}
            contentFit="cover"
            transition={120}
          />
        ) : (
          <MaterialCommunityIcons
            name="storefront-outline"
            size={iconScale(22)}
            color={theme.darkGreen}
          />
        )}
      </View>
      <View style={styles.flex}>
        <Text style={styles.proTitle} numberOfLines={1}>
          {pro.title || t("srYourPro")}
        </Text>
        {lastVisit ? (
          <Text style={styles.proMeta} numberOfLines={1}>
            {t("bcuLastVisit", { date: lastVisit })}
          </Text>
        ) : null}
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? <View style={styles.radioDot} /> : null}
      </View>
    </TouchableOpacity>
  );
}

function ProductSummary({
  application,
  styles,
  theme,
}: {
  application: AffiliateApplication;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const product = application.product;
  const image = resolveApiImageUrl(product?.image_url ?? null);
  return (
    <FlowCard style={[styles.card, styles.summaryCard]}>
      <View style={styles.summaryImage}>
        {image ? (
          <Image
            source={{ uri: image }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={120}
          />
        ) : (
          <MaterialCommunityIcons
            name="package-variant-closed"
            size={iconScale(24)}
            color={theme.darkGreen}
          />
        )}
      </View>
      <View style={styles.flex}>
        <Text style={styles.summaryTitle} numberOfLines={2}>
          {product?.name || t("mrProductFallback")}
        </Text>
        {application.business?.title ? (
          <Text style={styles.summarySub} numberOfLines={1}>
            {t("mrSoldBy", { name: application.business.title })}
          </Text>
        ) : null}
        {application.status_label ? (
          <StatusPill
            label={application.status_label}
            tone="success"
            style={styles.summaryPill}
          />
        ) : null}
      </View>
    </FlowCard>
  );
}

function ProReelPreview({
  application,
  styles,
  theme,
}: {
  application: AffiliateApplication | null;
  styles: Styles;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const reel = application?.reel ?? null;
  const thumb = resolveApiImageUrl(reel?.thumbnail_url ?? null);
  return (
    <FlowCard style={[styles.card, styles.videoCard]}>
      <View style={styles.videoThumb}>
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : (
          <MaterialCommunityIcons
            name="movie-open-outline"
            size={iconScale(24)}
            color={theme.white70}
          />
        )}
      </View>
      <View style={styles.videoBody}>
        <Text style={styles.videoTitle}>{t("mrProReelTitle")}</Text>
        {reel?.caption ? (
          <Text style={styles.cardText} numberOfLines={3}>
            {reel.caption}
          </Text>
        ) : null}
      </View>
    </FlowCard>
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
    inlineLoader: {
      marginVertical: moderateHeightScale(14),
    },
    tabs: {
      marginTop: moderateHeightScale(16),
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
    cardText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    summaryCard: {
      marginTop: moderateHeightScale(16),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    summaryImage: {
      width: moderateWidthScale(60),
      height: moderateWidthScale(60),
      borderRadius: moderateWidthScale(12),
      overflow: "hidden",
      backgroundColor: theme.mintTint,
      alignItems: "center",
      justifyContent: "center",
    },
    summaryTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    summarySub: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    summaryPill: {
      marginTop: moderateHeightScale(6),
      alignSelf: "flex-start",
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
    hint: {
      marginTop: moderateHeightScale(8),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    fieldNote: {
      marginTop: moderateHeightScale(10),
    },
    proList: {
      gap: moderateHeightScale(8),
    },
    proRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(60),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    proRowSelected: {
      borderColor: theme.buttonBack,
      borderWidth: 2,
      backgroundColor: theme.mintTint,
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
    proMeta: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    radio: {
      width: moderateWidthScale(22),
      height: moderateWidthScale(22),
      borderRadius: moderateWidthScale(11),
      borderWidth: 2,
      borderColor: theme.lightGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    radioOn: {
      borderColor: theme.buttonBack,
    },
    radioDot: {
      width: moderateWidthScale(10),
      height: moderateWidthScale(10),
      borderRadius: moderateWidthScale(5),
      backgroundColor: theme.buttonBack,
    },
    fields: {
      gap: moderateHeightScale(16),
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
    successCircleBad: {
      backgroundColor: theme.lightRed,
      borderColor: theme.lightRedBorder,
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
    processingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(6),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.tileGoldCream,
    },
    processingText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.orangeBrownText,
    },
    successActions: {
      marginTop: moderateHeightScale(16),
      gap: moderateHeightScale(12),
    },
  });
