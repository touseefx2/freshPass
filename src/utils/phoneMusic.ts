import type { AutoReelMusic } from "@/src/types/reels";

/**
 * Songs from the user's phone: the copyright confirmation and what counts as
 * the user's own music.
 *
 * The sentence is a legal text stored by the server under its version, so it is
 * shown word for word (never translated or reworded). A new sentence from the
 * backend needs a new version here too.
 */
export const COPYRIGHT_SENTENCE =
  "I own this audio or have permission to use it commercially in this video.";

export const COPYRIGHT_FIELDS = {
  copyright_confirmed: true,
  copyright_wording_version: "v1",
} as const;

/** The part of `AutoReelMusic` only a phone song has. */
export type PhoneSong = {
  /** Local file; null = known from the server only (it can't be played here) */
  uri: string | null;
  durationMs: number;
  startSeconds: number;
  /** Uploaded song the server already has for this reel (`design.phone_music`) */
  mediaAssetId: number | null;
};

export function phoneSongToMusic(song: {
  uri: string;
  name: string;
  durationMs: number;
  startSeconds: number;
}): AutoReelMusic {
  return {
    url: song.uri,
    title: song.name,
    artist: "",
    license: "",
    license_version: null,
    source_url: null,
    phone: {
      uri: song.uri,
      durationMs: song.durationMs,
      startSeconds: song.startSeconds,
      mediaAssetId: null,
    },
  };
}

/** What a preview player can open: the link, or the phone song's file (null = none). */
export function playableMusicUrl(
  music: AutoReelMusic | null | undefined,
): string | null {
  if (!music) return null;
  return music.phone ? music.phone.uri : music.url;
}

/** m:ss */
export function formatSongTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// ── Edited videos with a phone song mixed in ──────────────────────────
// The server can't hear it in the finished file, so the app says so on upload.
// The editors mark the file they export and `uploadVideo` reads the mark, so
// every way from the editor to an upload is covered. Export names are unique
// (UUID), and the name survives the uri being encoded / passed around.

const ownMusicFiles = new Set<string>();

function fileKey(uri: string): string {
  const name = uri.split("?")[0].split("/").pop() ?? uri;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export function markOwnMusicFile(uri: string): void {
  ownMusicFiles.add(fileKey(uri));
}

export function hasOwnMusicFile(uri: string): boolean {
  return ownMusicFiles.has(fileKey(uri));
}

/**
 * Call after an export: marks the file when a phone song is still in it — one
 * picked now (`credit` is null for phone songs), or one already inside a clip
 * that was exported before and whose sound is on.
 */
export function markExportedMusic(
  exportedUri: string,
  songsInReel: { credit: string | null }[],
  clips: { uri: string; muted?: boolean }[],
): void {
  if (
    songsInReel.some((song) => song.credit == null) ||
    clips.some((clip) => !clip.muted && hasOwnMusicFile(clip.uri))
  ) {
    markOwnMusicFile(exportedUri);
  }
}
