import { useCallback, useEffect, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import * as VideoThumbnails from "expo-video-thumbnails";
import { useTranslation } from "react-i18next";
import { useAppSelector } from "@/src/hooks/hooks";
import { usePickVideo, type PickedVideo } from "@/src/hooks/usePickVideo";
import type { PickedPro } from "@/src/components/ambassador/ProPickerSheet";
import {
  getSharedReelMaxSeconds,
  learnSharedReelMaxSeconds,
  loadSharedReelMaxSeconds,
  secondsFromLengthError,
  sendSharedReel,
  type SendSharedReelPhase,
} from "@/src/services/sharedReelService";
import { isUploadAbort } from "@/src/services/videoUploadService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import {
  fetchRank,
  getActivityPoints,
  getCachedRank,
} from "@/src/services/rankService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";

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

// A hair of tolerance, same as the send (a 60.04 s clip counts as 60)
const LENGTH_TOLERANCE_S = 0.1;

/**
 * State + actions of "Share a Reel With My Pro" (Phase 5 B1), shared by the
 * Share a Reel screen and the inline block on My Reels: pick a video (length
 * checked before upload), choose the pro, permission, upload with progress.
 */
export function useShareReelForm(initialPro: PickedPro | null = null) {
  const { t } = useTranslation();
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const signedIn = useAppSelector((state) => !!state.user.accessToken) && !isGuest;
  const { pickFromLibrary, recordWithCamera } = usePickVideo();

  const [video, setVideo] = useState<PickedVideo | null>(null);
  const [thumbUri, setThumbUri] = useState<string | null>(null);
  const [pro, setProState] = useState<PickedPro | null>(initialPro);
  const [permission, setPermission] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<SendSharedReelPhase>("preparing");
  const [formError, setFormError] = useState<string | null>(null);
  /** Pro the last video went to (set on success) */
  const [sentTo, setSentTo] = useState<PickedPro | null>(null);
  const [maxSeconds, setMaxSeconds] = useState(() => getSharedReelMaxSeconds());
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

  useEffect(() => {
    void loadSharedReelMaxSeconds().then((seconds) => {
      if (mountedRef.current) setMaxSeconds(seconds);
    });
  }, []);

  // No cached rank yet: load it once for the "Earn N points" lines
  useEffect(() => {
    if (!signedIn || getCachedRank()) return;
    fetchRank()
      .then((data) => {
        if (mountedRef.current) {
          setEarnPoints(getActivityPoints(data, "featured_in_reel"));
        }
      })
      .catch((err) => {
        if (!isRequestCanceled(err)) Logger.warn("Rank for Share a Reel failed:", err);
      });
  }, [signedIn]);

  // First frame of the picked video for the file row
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

  /** Opens the gallery (or camera); a too-long video is refused right away. */
  const takeVideo = useCallback(
    async (source: "camera" | "device") => {
      const limit = getSharedReelMaxSeconds();
      const picked =
        source === "camera"
          ? await recordWithCamera({ maxDurationSec: limit })
          : await pickFromLibrary();
      if (!picked || !mountedRef.current) return;
      const seconds = picked.durationSeconds;
      if (seconds != null && seconds - LENGTH_TOLERANCE_S > limit) {
        setFormError(t("srVideoTooLong", { seconds: limit }));
        return;
      }
      setVideo(picked);
      setFormError(null);
    },
    [pickFromLibrary, recordWithCamera, t],
  );

  const removeVideo = useCallback(() => {
    if (sendingRef.current) return;
    setVideo(null);
    setFormError(null);
  }, []);

  /** Consent names the pro: a different pro must be agreed to again. */
  const proId = pro?.id;
  const setPro = useCallback(
    (next: PickedPro) => {
      if (next.id !== proId) setPermission(false);
      setProState(next);
      setFormError(null);
    },
    [proId],
  );

  const togglePermission = useCallback(() => {
    if (sendingRef.current) return;
    setPermission((v) => !v);
  }, []);

  const canSend = !!video && !!pro && permission && !sending;

  /** Uploads; resolves true when the video was sent. */
  const send = useCallback(async (): Promise<boolean> => {
    if (sendingRef.current || !video || !pro || !permission) return false;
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
      if (!mountedRef.current) return false;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSentTo(pro);
      return true;
    } catch (err) {
      if (!mountedRef.current) return false;
      if (isUploadAbort(err)) {
        setFormError(t("srUploadCancelled"));
      } else {
        Logger.warn("Share reel failed:", err);
        // Learn the admin's length limit from the server's own message
        const learned = secondsFromLengthError(
          getApiFieldError(err, "duration_seconds"),
        );
        if (learned != null) {
          learnSharedReelMaxSeconds(learned);
          setMaxSeconds(learned);
        }
        setFormError(sendErrorMessage(err, t("srSendFailed")));
      }
      return false;
    } finally {
      sendingRef.current = false;
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) setSending(false);
    }
  }, [permission, pro, t, video]);

  const cancelUpload = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  /** Ready for another video (keeps the chosen pro, asks consent again). */
  const reset = useCallback(() => {
    setVideo(null);
    setPermission(false);
    setFormError(null);
    setProgress(0);
    setSentTo(null);
  }, []);

  return {
    signedIn,
    video,
    thumbUri,
    pro,
    permission,
    sending,
    progress,
    phase,
    formError,
    sentTo,
    maxSeconds,
    earnPoints,
    canSend,
    takeVideo,
    removeVideo,
    setPro,
    togglePermission,
    send,
    cancelUpload,
    reset,
  };
}

export type ShareReelForm = ReturnType<typeof useShareReelForm>;

/** 0:48 */
export function formatClipDuration(seconds: number | null): string | null {
  if (seconds == null || !(seconds > 0)) return null;
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** 146 / 8.4 */
export function formatClipSizeMb(bytes: number | null): string | null {
  if (bytes == null || !(bytes > 0)) return null;
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? mb.toFixed(0) : mb.toFixed(1);
}
