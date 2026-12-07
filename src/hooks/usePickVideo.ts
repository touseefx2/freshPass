import { useCallback, useRef } from "react";
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { launchImageLibraryAsync, launchCameraAsync } from "@/src/utils/mediaPicker";
import { useTranslation } from "react-i18next";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import {
  handleCameraPermission,
  handleMediaLibraryPermission,
} from "@/src/services/mediaPermissionService";

export type PickedVideo = {
  uri: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  fileName: string;
  mimeType: string;
  fileSize: number | null;
  sourceType: "device" | "camera";
};

function guessMimeType(uri: string, fallback?: string | null): string {
  if (fallback) return fallback;
  const lower = uri.toLowerCase();
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".m4v")) return "video/x-m4v";
  if (lower.endsWith(".webm")) return "video/webm";
  return "video/mp4";
}

function guessFileName(uri: string, mimeType: string): string {
  const fromUri = uri.split("/").pop()?.split("?")[0];
  if (fromUri && fromUri.includes(".")) return fromUri;
  if (mimeType.includes("quicktime")) return "video.mov";
  if (mimeType.includes("webm")) return "video.webm";
  if (mimeType.includes("m4v")) return "video.m4v";
  return "video.mp4";
}

const positiveOrNull = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

function toPickedVideo(
  asset: ImagePicker.ImagePickerAsset,
  sourceType: PickedVideo["sourceType"],
): PickedVideo | null {
  if (!asset?.uri) return null;
  const mimeType = guessMimeType(asset.uri, asset.mimeType);
  // expo-image-picker reports duration in milliseconds (null when unknown)
  const durationMs = positiveOrNull(asset.duration);
  return {
    uri: asset.uri,
    durationSeconds: durationMs != null ? durationMs / 1000 : null,
    width: positiveOrNull(asset.width),
    height: positiveOrNull(asset.height),
    fileName: asset.fileName || guessFileName(asset.uri, mimeType),
    mimeType,
    fileSize: positiveOrNull(asset.fileSize),
    sourceType,
  };
}

const iosCompatible =
  Platform.OS === "ios"
    ? {
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      }
    : {};

/**
 * Pick or record ONE video and return it (no navigation). Same permission
 * prompts and picker settings as "Upload a Reel" (useUploadReel).
 * Resolves null when cancelled, denied, or already open.
 */
export function usePickVideo() {
  const { t } = useTranslation();
  const { showBanner } = useNotificationContext();
  const busyRef = useRef(false);

  const pickFromLibrary = useCallback(async (): Promise<PickedVideo | null> => {
    if (busyRef.current) return null;
    busyRef.current = true;
    try {
      const hasPermission = await handleMediaLibraryPermission();
      if (!hasPermission) return null;
      const result = await launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: false,
        quality: 1,
        ...iosCompatible,
      });
      if (result.canceled || !result.assets?.[0]) return null;
      return toPickedVideo(result.assets[0], "device");
    } catch (error) {
      Logger.error("Error selecting video:", error);
      showBanner(t("error"), t("failedToSelectMedia"), "error", 3000);
      return null;
    } finally {
      busyRef.current = false;
    }
  }, [showBanner, t]);

  const recordWithCamera = useCallback(
    async (opts?: { maxDurationSec?: number }): Promise<PickedVideo | null> => {
      if (busyRef.current) return null;
      busyRef.current = true;
      try {
        const hasPermission = await handleCameraPermission();
        if (!hasPermission) return null;
        const max = opts?.maxDurationSec;
        const result = await launchCameraAsync({
          mediaTypes: ["videos"],
          quality: 1,
          ...(max != null && max > 0 ? { videoMaxDuration: max } : {}),
          ...iosCompatible,
        });
        if (result.canceled || !result.assets?.[0]) return null;
        return toPickedVideo(result.assets[0], "camera");
      } catch (error) {
        Logger.error("Error recording video:", error);
        showBanner(t("error"), t("failedToRecordVideo"), "error", 3000);
        return null;
      } finally {
        busyRef.current = false;
      }
    },
    [showBanner, t],
  );

  return { pickFromLibrary, recordWithCamera };
}
