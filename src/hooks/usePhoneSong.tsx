import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useTranslation } from "react-i18next";
import PhoneSongSheet, {
  type PickedPhoneSong,
} from "@/src/components/reelFlow/phoneSongSheet";
import { probeAudioDurationMs } from "@/src/components/videoEditor/musicModel";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import {
  MAX_REEL_AUDIO_BYTES,
  MAX_REEL_AUDIO_SECONDS,
  reelAudioExtension,
} from "@/src/services/mediaLibraryService";
import { ensureLocalMediaFileUri } from "@/src/utils/localMediaUri";

/** iOS can't present a sheet while the file picker is still closing. */
const AFTER_PICKER_MS = Platform.OS === "ios" ? 450 : 0;

type Options = {
  /**
   * "upload": the song itself is sent to FreshPass, so its format, size and
   * length are checked. "any": the editor mixes it into the video on the phone.
   * "aiTool": sent to the AI service (format only).
   */
  check: "upload" | "any" | "aiTool";
  /** Reel length → the user picks where the song starts */
  startForSeconds?: number;
  /** A song shorter than the reel repeats (else the rest has no music) */
  shortSongRepeats?: boolean;
  /** Called only after the copyright box was ticked */
  onPicked: (song: PickedPhoneSong) => void;
  onCancel?: () => void;
};

/**
 * "From phone" everywhere: file picker → sheet with the copyright confirmation
 * (and the start point) → `onPicked`. Render `phoneSongSheet` in the screen.
 */
export function usePhoneSong({
  check,
  startForSeconds,
  shortSongRepeats,
  onPicked,
  onCancel,
}: Options) {
  const { t } = useTranslation();
  const { showBanner } = useNotificationContext();
  const [song, setSong] = useState<PickedPhoneSong | null>(null);
  const [open, setOpen] = useState(false);
  const pickingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pickPhoneSong = useCallback(async () => {
    if (pickingRef.current) return;
    pickingRef.current = true;
    const refuse = (message: string) => {
      showBanner(t("error"), message, "error", 4000);
      onCancel?.();
    };
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["audio/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      const asset = result.canceled ? null : result.assets?.[0];
      if (!asset) {
        onCancel?.();
        return;
      }
      const pickedAt = Date.now();
      let name = asset.name || t("backgroundMusic");
      const ext = reelAudioExtension(name, asset.mimeType);
      if (check !== "any") {
        if (!ext) return refuse(t("invalidAudioFileType"));
        // The upload tells the server the format by the name
        if (!name.toLowerCase().endsWith(`.${ext}`)) name = `${name}.${ext}`;
      }
      const uri = await ensureLocalMediaFileUri(
        asset.uri,
        ext ?? (name.split(".").pop() || "mp3"),
      );
      const durationMs = await probeAudioDurationMs(uri);
      if (check === "upload") {
        const info = await FileSystem.getInfoAsync(uri);
        const size = info.exists ? info.size : asset.size;
        if (size != null && size > MAX_REEL_AUDIO_BYTES) {
          return refuse(t("phoneSongTooLarge"));
        }
        // 1 s of slack: phones misread lengths a little, the server decides
        if (durationMs > (MAX_REEL_AUDIO_SECONDS + 1) * 1000) {
          return refuse(t("phoneSongTooLong"));
        }
      }
      const wait = AFTER_PICKER_MS - (Date.now() - pickedAt);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      if (!mountedRef.current) return;
      setSong({ uri, name, durationMs, startSeconds: 0 });
      setOpen(true);
    } catch (error) {
      Logger.error("Phone song pick failed:", error);
      refuse(t("failedToSelectMusic"));
    } finally {
      pickingRef.current = false;
    }
  }, [check, onCancel, showBanner, t]);

  /** The sheet again for a song picked before (another start point). */
  const editPhoneSong = useCallback((current: PickedPhoneSong) => {
    setSong(current);
    setOpen(true);
  }, []);

  return {
    pickPhoneSong,
    editPhoneSong,
    phoneSongOpen: open,
    phoneSongSheet: (
      <PhoneSongSheet
        visible={open}
        song={song}
        startForSeconds={startForSeconds}
        shortSongRepeats={shortSongRepeats}
        onClose={() => {
          setOpen(false);
          onCancel?.();
        }}
        onConfirm={(startSeconds) => {
          setOpen(false);
          if (song) onPicked({ ...song, startSeconds });
        }}
      />
    ),
  };
}
