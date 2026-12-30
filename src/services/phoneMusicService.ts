import { LocalStorageService } from "@/src/services/storage";
import { uploadReelAudio } from "@/src/services/mediaLibraryService";
import {
  COPYRIGHT_FIELDS,
  type PhoneSong,
} from "@/src/utils/phoneMusic";
import type { AutoReelMusic, ReelMusicFields } from "@/src/types/reels";

/** Uploaded phone songs (file → media id), so a retry doesn't upload again. */
const uploadedSongs = new Map<string, number>();

function phoneSongMediaId(song: PhoneSong): number | null {
  return (
    song.mediaAssetId ?? (song.uri ? (uploadedSongs.get(song.uri) ?? null) : null)
  );
}

/**
 * The music part of a create / build / generate request. A library track or
 * "No music" (null) goes in `music`; a phone song is uploaded first and goes as
 * its id + start + the user's confirmation, never together with `music`.
 */
export async function reelMusicFields(
  music: AutoReelMusic | null,
  options: {
    signal?: AbortSignal;
    onUploadProgress?: (percent: number) => void;
  } = {},
): Promise<ReelMusicFields> {
  const song = music?.phone;
  if (!music || !song) return { music };
  let id = phoneSongMediaId(song);
  if (id == null) {
    options.onUploadProgress?.(0);
    const uploaded = await uploadReelAudio(
      { uri: song.uri!, fileName: music.title, signal: options.signal },
      options.onUploadProgress,
    );
    id = uploaded.id;
    uploadedSongs.set(song.uri!, id);
  }
  return {
    phone_music_asset_id: id,
    ...(song.startSeconds > 0 ? { music_start_seconds: song.startSeconds } : {}),
    ...COPYRIGHT_FIELDS,
  };
}

/** The server refused the song → the next try uploads it again. */
export function forgetRefusedPhoneSong(
  music: AutoReelMusic | null | undefined,
  error: any,
): void {
  if (music?.phone?.uri && error?.data?.errors?.phone_music_asset_id) {
    uploadedSongs.delete(music.phone.uri);
  }
}

/**
 * The phone song of a finished / reviewed reel (`design.phone_music`). The
 * server gives no link for it; when it was picked in this session (`remembered`)
 * that one is used, so it still has its name and can be played.
 */
export function phoneMusicFromServer(
  saved: { media_asset_id: number; start_seconds?: number | null },
  fallbackTitle: string,
  remembered?: AutoReelMusic | null,
): AutoReelMusic {
  const startSeconds = Number(saved.start_seconds) || 0;
  if (
    remembered?.phone &&
    phoneSongMediaId(remembered.phone) === saved.media_asset_id &&
    Math.abs(remembered.phone.startSeconds - startSeconds) < 0.05
  ) {
    return remembered;
  }
  return {
    url: `phone-song:${saved.media_asset_id}`,
    title: fallbackTitle,
    artist: "",
    license: "",
    license_version: null,
    source_url: null,
    phone: {
      uri: null,
      durationMs: 0,
      startSeconds,
      mediaAssetId: saved.media_asset_id,
    },
  };
}

// ── AI Tools > Generate Reel ──────────────────────────────────────────
// The song goes to the AI service; the confirmation is sent later, when the
// finished video is saved — maybe after an app restart, so it's kept per job.

const CONFIRMED_JOBS_KEY = "ownMusicConfirmedJobs";
const MAX_CONFIRMED_JOBS = 100;

async function readConfirmedJobs(): Promise<string[]> {
  try {
    const list = JSON.parse(
      (await LocalStorageService.getItem(CONFIRMED_JOBS_KEY)) || "[]",
    );
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function rememberJobConfirmation(jobId: string): Promise<void> {
  const jobs = (await readConfirmedJobs()).filter((id) => id !== jobId);
  await LocalStorageService.setItem(
    CONFIRMED_JOBS_KEY,
    JSON.stringify([jobId, ...jobs].slice(0, MAX_CONFIRMED_JOBS)),
  ).catch(() => {}); // Not kept → it's asked again when saving
}

export async function isJobConfirmed(jobId: string): Promise<boolean> {
  return (await readConfirmedJobs()).includes(jobId);
}
