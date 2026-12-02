import { Platform } from "react-native";
import {
  addProgressListener,
  createProject,
  exportProject,
  getVideoInfo,
  type Project,
  type VideoClip,
} from "expo-media-edit";
import Logger from "@/src/services/logger";
import {
  logFirebaseBreadcrumb,
  recordFirebaseError,
} from "@/src/services/firebaseMonitoring";

/**
 * Reel export that doesn't give up on the first error.
 *
 * Phones record video in different formats. Samsung and iPhone cameras often
 * use HDR, while WhatsApp clips, downloads and older phones use normal (SDR)
 * video. One reel mixing both, or a file the phone's video engine dislikes,
 * can fail the native export ("Video frame processing error").
 *
 *  1. Normal export. The native side already tone-maps HDR to SDR.
 *  2. Android: the same export with HDR read as plain SDR (needs no special
 *     GPU support; colours can look a little flatter).
 *  3. Clip by clip: each clip goes to its own standard MP4, then the reel is
 *     joined from those files. A clip that can't be converted at all is
 *     reported as ReelClipUnreadableError so the user can swap just that clip.
 *
 * Every failure goes to Crashlytics with each clip's format (codec, size,
 * fps, HDR), so a new kind of problem shows up with its cause.
 */

/** A clip that can't be used in a reel on this phone, even on its own. */
export class ReelClipUnreadableError extends Error {
  /** Project clip id (the studio's clip id, or `${id}-partN` after a cut). */
  clipId: string;

  constructor(clipId: string) {
    super(`Clip ${clipId} can't be read`);
    this.name = "ReelClipUnreadableError";
    this.clipId = clipId;
  }
}

const errorText = (e: unknown): string => {
  const err = e as { code?: unknown; message?: unknown } | null;
  return `${String(err?.code ?? "")} ${String(err?.message ?? e ?? "")}`;
};

/** User cancelled: never retry. */
const isCancelled = (e: unknown) => /cancel/i.test(errorText(e));

/** Out of memory: a retry would only make it worse. */
const isOutOfMemory = (e: unknown) => /OutOfMemory/i.test(errorText(e));

type ExportReelOptions = {
  quality?: "low" | "medium" | "high";
  /** Overall progress 0–100 across every attempt. */
  onProgress?: (percent: number) => void;
};

function videoClipsOf(project: Project): VideoClip[] {
  return project.tracks.flatMap((t) =>
    t.kind === "video"
      ? t.clips.filter((c) => (c as { kind?: string }).kind !== "image")
      : [],
  );
}

/** Short format line per clip for Crashlytics. Never throws. */
async function describeClips(project: Project): Promise<string> {
  const seen = new Map<string, string>();
  for (const clip of videoClipsOf(project)) {
    if (seen.has(clip.sourceUri)) continue;
    try {
      const info = await getVideoInfo(clip.sourceUri);
      seen.set(
        clip.sourceUri,
        `${info.codec ?? "?"} ${Math.round(info.width)}x${Math.round(info.height)} ` +
          `${Math.round(info.fps)}fps hdr=${info.hdr ?? "?"} ` +
          `${Math.round(info.durationMs / 1000)}s ${Math.round(info.fileSize / 1e6)}MB`,
      );
    } catch (e) {
      seen.set(
        clip.sourceUri,
        `info failed: ${errorText(e).trim().slice(0, 80)}`,
      );
    }
  }
  return [...seen.values()].map((s, i) => `clip${i + 1}: ${s}`).join(" | ");
}

export async function exportReelProject(
  project: Project,
  { quality = "high", onProgress }: ExportReelOptions = {},
): Promise<string> {
  // The bar only moves forward: media3's own progress can dip a point or two,
  // and a retry continues from where the bar is (`floor`) instead of 0%.
  // Each attempt fills its own slice of what is left above the floor.
  let shown = 0;
  let floor = 0;
  let base = 0;
  let span = 1;
  const report = (fraction: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    if (pct <= shown) return;
    shown = pct;
    onProgress?.(pct);
  };
  const sub = addProgressListener(({ progress }) => {
    report(floor + (base + (progress || 0) * span) * (1 - floor));
  });
  /** Fallbacks start from the current bar position. */
  const holdBar = () => {
    floor = Math.min(0.95, shown / 100);
    // A late event from the failed attempt must not move the bar
    base = 0;
    span = 0;
  };
  const run = (
    p: Project,
    hdrMode: "auto" | "sdr",
    from: number,
    width: number,
  ) => {
    base = from;
    span = width;
    // hdrMode is ignored by iOS and by builds before this change.
    return exportProject(p, undefined, { quality, hdrMode } as any);
  };

  try {
    try {
      return await run(project, "auto", 0, 1);
    } catch (firstError) {
      if (isCancelled(firstError) || isOutOfMemory(firstError))
        throw firstError;

      const clipsInfo = await describeClips(project);
      Logger.error(
        "Reel export failed, trying fallbacks:",
        firstError,
        clipsInfo,
      );
      recordFirebaseError(
        new Error(`Reel export failed: ${errorText(firstError).trim()}`),
        `reel_export ${Platform.OS} ${clipsInfo}`,
      );

      // 2. HDR read as SDR (Android)
      if (Platform.OS === "android") {
        holdBar();
        try {
          const uri = await run(project, "sdr", 0, 1);
          logFirebaseBreadcrumb("reel_export recovered: hdr as sdr");
          return uri;
        } catch (e) {
          if (isCancelled(e)) throw e;
        }
      }

      // 3. Clip by clip, then join the converted files. With one clip this
      // would only repeat the attempts above.
      const clips = videoClipsOf(project);
      if (clips.length <= 1) throw firstError;
      holdBar();
      const steps = clips.length + 1;
      const converted = new Map<string, { uri: string; lengthMs: number }>();
      for (let i = 0; i < clips.length; i++) {
        const clip = clips[i];
        const lengthMs = clip.sourceRange.endMs - clip.sourceRange.startMs;
        const single = createProject({
          id: `reel-fallback-${i}`,
          canvasSize: project.canvasSize,
          fps: project.fps ?? 30,
          tracks: [
            {
              kind: "video",
              id: "v",
              clips: [
                {
                  id: clip.id,
                  sourceUri: clip.sourceUri,
                  sourceRange: clip.sourceRange,
                  timelineRange: { startMs: 0, endMs: lengthMs },
                  // Keep the sound; the final join applies the clip's mute.
                  originalVolume: 1,
                },
              ],
            },
          ],
        });
        let uri: string | null = null;
        for (const mode of Platform.OS === "android"
          ? (["auto", "sdr"] as const)
          : (["auto"] as const)) {
          try {
            uri = await run(single, mode, i / steps, 1 / steps);
            break;
          } catch (e) {
            if (isCancelled(e)) throw e;
            Logger.warn(`Reel fallback: clip ${clip.id} (${mode}) failed`, e);
          }
        }
        if (!uri) {
          recordFirebaseError(
            new Error(`Reel clip unreadable: ${errorText(firstError).trim()}`),
            `reel_export clip ${i + 1}/${clips.length} ${clipsInfo}`,
          );
          throw new ReelClipUnreadableError(clip.id);
        }
        // The new file can be a few ms shorter (frame rounding); a range past
        // its end fails the iOS export.
        let realMs = lengthMs;
        try {
          const info = await getVideoInfo(uri);
          if (info.durationMs > 0)
            realMs = Math.min(lengthMs, Math.floor(info.durationMs));
        } catch {}
        converted.set(clip.id, { uri, lengthMs: realMs });
      }

      // Same clips back to back, each converted one starting at 0:00 of its file.
      let cursor = 0;
      const retimed = project.tracks.map((t) => {
        if (t.kind !== "video") return t;
        return {
          ...t,
          clips: t.clips.map((c) => {
            const done = converted.get(c.id);
            const isImage = (c as { kind?: string }).kind === "image";
            const len = done
              ? done.lengthMs
              : isImage
                ? (c as unknown as { durationMs: number }).durationMs
                : c.sourceRange.endMs - c.sourceRange.startMs;
            const timelineRange = { startMs: cursor, endMs: cursor + len };
            cursor += len;
            return done
              ? {
                  ...c,
                  sourceUri: done.uri,
                  sourceRange: { startMs: 0, endMs: len },
                  timelineRange,
                }
              : { ...c, timelineRange };
          }),
        };
      });
      // A converted file can be a few ms shorter, so the picture may now end a
      // little earlier: keep music and text/stickers inside it, otherwise the
      // reel would end on a few ms of music without a picture.
      const videoEnd = cursor;
      const tracks = retimed.map((t) => {
        if (t.kind === "audio") {
          return {
            ...t,
            clips: t.clips.flatMap((c) => {
              const r = c.timelineRange;
              if (r.startMs >= videoEnd) return [];
              if (r.endMs <= videoEnd) return [c];
              const cut = r.endMs - videoEnd;
              return [
                {
                  ...c,
                  timelineRange: { startMs: r.startMs, endMs: videoEnd },
                  sourceRange: {
                    startMs: c.sourceRange.startMs,
                    endMs: Math.max(
                      c.sourceRange.startMs + 1,
                      c.sourceRange.endMs - cut,
                    ),
                  },
                },
              ];
            }),
          };
        }
        if (t.kind === "overlay") {
          return {
            ...t,
            items: t.items.flatMap((o) => {
              const r = o.timelineRange;
              if (!r || r.endMs <= videoEnd) return [o];
              if (r.startMs >= videoEnd) return [];
              return [
                {
                  ...o,
                  timelineRange: { startMs: r.startMs, endMs: videoEnd },
                },
              ];
            }),
          };
        }
        return t;
      });
      const rebuilt = createProject({
        id: project.id,
        canvasSize: project.canvasSize,
        fps: project.fps,
        globalEffects: project.globalEffects,
        tracks,
      } as Parameters<typeof createProject>[0]);
      try {
        const uri = await run(rebuilt, "auto", clips.length / steps, 1 / steps);
        logFirebaseBreadcrumb("reel_export recovered: clip by clip");
        return uri;
      } catch (e) {
        if (isCancelled(e)) throw e;
        recordFirebaseError(
          new Error(`Reel export fallback failed: ${errorText(e).trim()}`),
          `reel_export join ${clipsInfo}`,
        );
        throw firstError;
      }
    }
  } finally {
    try {
      sub.remove();
    } catch {}
  }
}
