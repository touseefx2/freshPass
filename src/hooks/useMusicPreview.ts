import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { Audio, type AVPlaybackStatus } from "expo-av";
import * as FS from "expo-file-system/legacy";

type Session = {
  id: string;
  sound: Audio.Sound;
  source: string;
  timer?: ReturnType<typeof setTimeout>;
  download?: FS.DownloadResumable;
  file?: string;
  playing: boolean;
  loading: boolean;
};

let sequence = 0;
async function dispose(s: Session) {
  clearTimeout(s.timer);
  s.sound.setOnPlaybackStatusUpdate(null);
  await s.download?.cancelAsync().catch(() => {});
  await s.sound.unloadAsync().catch(() => {});
  if (s.file) await FS.deleteAsync(s.file, { idempotent: true }).catch(() => {});
}

const idle = { id: null as string | null, playing: false, loading: false, ratio: 0 };

/** Only the current tap may start playback or update the preview controls. */
export function useMusicPreview() {
  const { t } = useTranslation();
  const current = useRef<Session | null>(null);
  const [state, setState] = useState(idle);

  const stopPreview = useCallback(async () => {
    const old = current.current;
    current.current = null;
    setState(idle);
    if (old) await dispose(old);
  }, []);

  useEffect(() => () => {
    const old = current.current;
    current.current = null;
    if (old) void dispose(old);
  }, []);

  const toggle = useCallback(async (id: string, url: string, local?: string, offline = false, startMs = 0) => {
    const previous = current.current;
    const sources: ("local" | "stream" | "cache")[] = [];
    if (local) sources.push("local");
    if (!offline) {
      sources.push("stream");
      if (FS.cacheDirectory && /^https:\/\//i.test(url)) sources.push("cache");
    }

    function fail(s: Session) {
      if (current.current !== s) return;
      void stopPreview();
      Alert.alert(t("error"), t("musicPreviewFailed"));
    }

    function update(s: Session, status: AVPlaybackStatus) {
      if (current.current !== s) return;
      if (!status.isLoaded) {
        if (status.error) retry(s, "player error");
        return;
      }
      if (status.didJustFinish) {
        void stopPreview();
        return;
      }
      if (status.isPlaying) {
        clearTimeout(s.timer);
        s.loading = false;
      }
      s.playing = status.isPlaying;
      setState({ id, playing: s.playing, loading: s.loading,
        ratio: status.durationMillis ? status.positionMillis / status.durationMillis : 0 });
    }

    function retry(s: Session, reason: string) {
      if (current.current !== s) return;
      if (__DEV__) console.warn("Music preview", s.source, reason);
      if (!sources.length) return fail(s);
      void start(s);
    }

    async function start(old: Session | null) {
      const source = sources.shift();
      const s: Session = { id, source: source ?? "unavailable", sound: new Audio.Sound(), playing: false, loading: true };
      current.current = s;
      setState({ ...idle, id, loading: true });
      if (old) void dispose(old);
      s.timer = setTimeout(() => retry(s, "start timed out"), source === "cache" ? 20000 : 8000);
      try {
        if (!source) return fail(s);
        await Audio.setAudioModeAsync({
          playsInSilentModeIOS: true, allowsRecordingIOS: false,
          playThroughEarpieceAndroid: false, staysActiveInBackground: false,
        });
        if (current.current !== s) return;
        let uri = source === "local" ? local! : url;
        if (source === "cache") {
          // Some providers allow file downloads but cannot serve a seekable stream.
          uri = s.file = `${FS.cacheDirectory}preview-${Date.now()}-${++sequence}.mp3`;
          s.download = FS.createDownloadResumable(url, uri, {}, (progress) => {
            if (progress.totalBytesWritten > 25 * 1024 * 1024) fail(s);
          });
          const result = await s.download.downloadAsync();
          s.download = undefined;
          if (current.current !== s) return void dispose(s);
          if (!result || result.status < 200 || result.status >= 300) return retry(s, "download status " + result?.status);
        }
        // Load paused so a late network response cannot start a discarded song.
        await s.sound.loadAsync({ uri }, {
          shouldPlay: false, isMuted: false, volume: 1, progressUpdateIntervalMillis: 250,
          ...(startMs > 0 ? { positionMillis: startMs } : null),
        }, false);
        if (current.current !== s) return void dispose(s);
        s.sound.setOnPlaybackStatusUpdate((status) => update(s, status));
        update(s, await s.sound.playAsync());
      } catch {
        retry(s, "load or playback failed");
      }
    }

    if (previous?.id === id) {
      if (previous.loading) return;
      try {
        if (previous.playing) {
          update(previous, await previous.sound.pauseAsync());
        } else {
          previous.loading = true;
          previous.timer = setTimeout(() => fail(previous), 8000);
          update(previous, await previous.sound.playAsync());
        }
      } catch {
        fail(previous);
      }
      return;
    }
    await start(previous);
  }, [stopPreview, t]);

  /** Jump in the song that's loaded now; it keeps playing (or stays paused). */
  const seek = useCallback(async (ms: number) => {
    const s = current.current;
    if (!s || s.loading) return;
    try {
      const status = await s.sound.setPositionAsync(ms);
      if (current.current !== s || !status.isLoaded) return;
      setState((prev) => ({ ...prev,
        ratio: status.durationMillis ? status.positionMillis / status.durationMillis : 0 }));
    } catch {} // A newer jump took over
  }, []);

  return { ...state, toggle, seek, stopPreview };
}
