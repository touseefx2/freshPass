import React, {
  useRef,
  useEffect,
  useState,
  useCallback,
  useImperativeHandle,
  forwardRef,
} from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Platform,
  PermissionsAndroid,
  Animated,
  Easing,
  ScrollView,
} from "react-native";
import { Theme } from "@/src/theme/colors";
import { iconScale } from "@/src/theme/dimensions";
import { Audio } from "expo-av";
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from "expo-keep-awake";
import { Ionicons } from "@expo/vector-icons";
import AudioRecord from "react-native-audio-record";
import { Buffer } from "buffer";
import Logger from "@/src/services/logger";
import { useRouter } from "expo-router";
import { useAppDispatch } from "@/src/hooks/hooks";
import {
  resetBusiness,
  setBusinessData,
  setSelectedServices,
  setSelectedStaff,
  setSelectedDate,
  setSelectedTimeSlot,
  setAssignedStaffId,
  setSelectedPaymentMethod,
  type Service,
} from "@/src/state/slices/bsnsSlice";
import { ApiService } from "@/src/services/api";
import { businessEndpoints, voiceEndpoints } from "@/src/services/endpoints";
import { formatCampaignDate } from "@/src/components/campaigns/campaignParts";
import {
  assignAnyoneStaff,
  normalizeStartTime,
} from "@/src/services/anyoneStaffService";
import { isPaymentsEnabled } from "@/src/utils/paymentsEnabled";
import * as Location from "expo-location";
import { useTranslation } from "react-i18next";

type OpenBookingCheckoutPayload = {
  business_id: number;
  service_ids: number[];
  staff_id: number | null;
  appointment_date: string;
  appointment_time: string;
};

/** Tag so keep-awake is scoped to Freshy voice and released on end call / unmount. */
const FRESHY_VOICE_KEEP_AWAKE_TAG = "FreshyVoiceSession";

export type ChatBoxStyles = Record<string, any>;

type VoiceConversationMessage = {
  role: string;
  content: string;
  timestamp: number;
};

type AgentStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking";

const formatElapsedTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const secs = (seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
};

/** Tuning for real-time feel: lower = faster TTS start and earlier user mic send. */
const VOICE_RECEPTIONIST_CONFIG = {
  /** Flush buffered PCM and start playback after no new chunk for this long (ms). */
  playAfterChunksStopMs: 150,
  /** After agent stops, send silence for this long to avoid echo before sending user mic (ms). */
  echoGuardMs: 450,
  /** When queue is empty and no AgentAudioDone, treat turn done after this (ms). */
  agentDoneFallbackMs: 1500,
  /** A clip that never reports its end is treated as finished this long after its real length (ms). */
  clipEndGraceMs: 2000,
  /** Delay before showing "Processing..." after AgentThinking (ms). Lets user finish sentence after a short breath without mode switching. */
  thinkingDebounceMs: 1200,
  /** Not used when playing full response at once; kept for reference. */
  flushSampleThreshold: 8192,
} as const;

export type VoiceReceptionistContentProps = {
  theme: Theme;
  styles: ChatBoxStyles;
  websocketUrl: string;
  /** Must be true before mic audio is sent to the AI voice service */
  dataSharingConsentGranted?: boolean;
  onRequestDataSharingConsent?: () => void;
};

export type VoiceReceptionistHandle = {
  disconnect: () => void;
};

/**
 * Standard flow: Connect → Agent speaks first (greeting + TTS) → User speaks →
 * Agent responds (text + TTS) → repeat. Mic is sent only when not muted and not
 * during agent TTS so we don't talk over the agent.
 */
export const VoiceReceptionistContent = forwardRef<
  VoiceReceptionistHandle,
  VoiceReceptionistContentProps
>(
  (
    {
      theme,
      styles,
      websocketUrl,
      dataSharingConsentGranted = false,
      onRequestDataSharingConsent,
    },
    ref,
  ) => {
  const { t } = useTranslation();
  const [isConnected, setIsConnected] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [hasReceivedFirstAgentResponse, setHasReceivedFirstAgentResponse] =
    useState(false);
  const [agentStatus, setAgentStatus] = useState<AgentStatus>("idle");
  const [conversation, setConversation] = useState<VoiceConversationMessage[]>(
    [],
  );

  const wsRef = useRef<WebSocket | null>(null);
  const recorderInitializedRef = useRef(false);
  const soundRef = useRef<Audio.Sound | null>(null);
  const preloadedNextRef = useRef<{ sound: Audio.Sound; uri: string } | null>(
    null,
  );
  const isPlayingRef = useRef(false);
  const audioQueueRef = useRef<string[]>([]);
  const pendingPcmChunksRef = useRef<Int16Array[]>([]);
  const pendingSamplesRef = useRef(0);
  const isMicMutedRef = useRef(false);
  const isSpeakerMutedRef = useRef(false);
  const isListeningRef = useRef(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isAgentSpeaking, setIsAgentSpeaking] = useState(false);
  const centerIconScale = useRef(new Animated.Value(1)).current;
  const sendQueueRef = useRef<ArrayBuffer[]>([]);
  const drainScheduledRef = useRef(false);
  const isAgentSpeakingRef = useRef(false);
  const pendingAudioBuffersRef = useRef<ArrayBuffer[]>([]);
  const currentTurnTextShownRef = useRef(false);
  const flushPendingAgentTextRef = useRef<() => void>(() => {});
  const agentAudioDoneForTurnRef = useRef(false);
  const agentDoneFallbackTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const conversationScrollRef = useRef<ScrollView>(null);
  const lastAgentContentRef = useRef<string | null>(null);
  const lastUserTranscriptRef = useRef<string | null>(null);
  const userMicUnblockAfterRef = useRef(0);
  const silenceChunkRef = useRef<ArrayBuffer | null>(null);
  /** When true, all WS/mic callbacks no-op so we don't run after close. */
  const isClosedRef = useRef(false);
  /** Play buffered agent audio after no new chunk for this long (ms). */
  const playAfterChunksStopRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  /** When set, we will switch to "thinking" after delay unless user resumes (UserStartedSpeaking). */
  const pendingThinkingTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  /** If agent text arrived but no audio after this long, clear "Agent is speaking" (reconnect fallback). */
  const noAudioFallbackTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);

  // ── Booking checkout handoff ──
  const router = useRouter();
  const dispatch = useAppDispatch();
  const pendingCheckoutRef = useRef<OpenBookingCheckoutPayload | null>(null);
  /** Fallback: hand over even if AgentAudioDone never arrives (15 s). */
  const checkoutFallbackTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const executeCheckoutHandoffRef = useRef<
    ((payload: OpenBookingCheckoutPayload) => void) | null
  >(null);
  /** Timer id for the audio-drain polling loop so cleanup can cancel it. */
  const audioDrainTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (conversation.length > 0) {
      const t = setTimeout(() => {
        conversationScrollRef.current?.scrollToEnd({ animated: true });
      }, 100);
      return () => clearTimeout(t);
    }
  }, [conversation.length]);

  const drainSendQueue = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      drainScheduledRef.current = false;
      return;
    }
    const queue = sendQueueRef.current;
    while (queue.length > 0) {
      const chunk = queue.shift();
      if (chunk && chunk.byteLength > 0) {
        try {
          ws.send(chunk);
        } catch {
          break;
        }
      }
    }
    drainScheduledRef.current = false;
  }, []);

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(centerIconScale, {
          toValue: 1.12,
          duration: 600,
          useNativeDriver: true,
          easing: Easing.inOut(Easing.sin),
        }),
        Animated.timing(centerIconScale, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
          easing: Easing.inOut(Easing.sin),
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [centerIconScale]);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    if (isListening) {
      intervalId = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [isListening]);

  // Prevent device idle sleep while Freshy voice session is active (iOS + Android).
  // Released when user ends the call, connection drops, or this component unmounts.
  useEffect(() => {
    const shouldKeepAwake = isConnected || isListening || isStarting;
    if (!shouldKeepAwake) {
      deactivateKeepAwake(FRESHY_VOICE_KEEP_AWAKE_TAG).catch(() => {});
      return;
    }
    activateKeepAwakeAsync(FRESHY_VOICE_KEEP_AWAKE_TAG).catch((err) => {
      Logger.error("[VoiceReceptionist] Failed to activate keep-awake", err);
    });
    return () => {
      deactivateKeepAwake(FRESHY_VOICE_KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [isConnected, isListening, isStarting]);

  const disconnectDueToError = useCallback(() => {
    isClosedRef.current = true;
    setIsListening(false);
    setIsConnected(false);
    setIsStarting(false);
    isAgentSpeakingRef.current = false;
    setIsAgentSpeaking(false);
    setAgentStatus("idle");
    isPlayingRef.current = false;
    try {
      AudioRecord.stop();
    } catch {}
    wsRef.current = null;
    pendingPcmChunksRef.current = [];
    pendingSamplesRef.current = 0;
    pendingAudioBuffersRef.current = [];
    currentTurnTextShownRef.current = true;
    agentAudioDoneForTurnRef.current = false;
    lastAgentContentRef.current = null;
    lastUserTranscriptRef.current = null;
    userMicUnblockAfterRef.current = 0;
    pendingCheckoutRef.current = null;
    if (checkoutFallbackTimeoutRef.current) {
      clearTimeout(checkoutFallbackTimeoutRef.current);
      checkoutFallbackTimeoutRef.current = null;
    }
    if (audioDrainTimerRef.current) {
      clearTimeout(audioDrainTimerRef.current);
      audioDrainTimerRef.current = null;
    }
    if (agentDoneFallbackTimeoutRef.current) {
      clearTimeout(agentDoneFallbackTimeoutRef.current);
      agentDoneFallbackTimeoutRef.current = null;
    }
    if (playAfterChunksStopRef.current) {
      clearTimeout(playAfterChunksStopRef.current);
      playAfterChunksStopRef.current = null;
    }
    if (pendingThinkingTimeoutRef.current) {
      clearTimeout(pendingThinkingTimeoutRef.current);
      pendingThinkingTimeoutRef.current = null;
    }
    if (noAudioFallbackTimeoutRef.current) {
      clearTimeout(noAudioFallbackTimeoutRef.current);
      noAudioFallbackTimeoutRef.current = null;
    }
    try {
      if (soundRef.current) soundRef.current.unloadAsync();
    } catch {}
    soundRef.current = null;
    try {
      if (preloadedNextRef.current) {
        preloadedNextRef.current.sound.unloadAsync().catch(() => {});
      }
    } catch {}
    preloadedNextRef.current = null;
    audioQueueRef.current = [];
    sendQueueRef.current = [];
    drainScheduledRef.current = false;
  }, []);

  const cleanup = useCallback((reason?: "hangup" | "retry" | "unmount") => {
    const hadPendingCheckout = pendingCheckoutRef.current;
    isClosedRef.current = true;
    setIsListening(false);
    setIsConnected(false);
    setIsStarting(false);
    setElapsedSeconds(0);
    isAgentSpeakingRef.current = false;
    setIsAgentSpeaking(false);
    setIsMicMuted(false);
    setIsSpeakerMuted(false);
    setError(null);
    setHasReceivedFirstAgentResponse(false);
    setAgentStatus("idle");
    setConversation([]);
    isMicMutedRef.current = false;
    isSpeakerMutedRef.current = false;
    isPlayingRef.current = false;
    try {
      AudioRecord.stop();
    } catch {}
    const ws = wsRef.current;
    wsRef.current = null;
    try {
      if (
        ws &&
        (ws.readyState === WebSocket.OPEN ||
          ws.readyState === WebSocket.CONNECTING)
      ) {
        Logger.log("[VoiceReceptionist] User ended call – disconnecting.");
        ws.close(1000, "User ended call");
      }
    } catch {}
    pendingPcmChunksRef.current = [];
    pendingSamplesRef.current = 0;
    pendingAudioBuffersRef.current = [];
    currentTurnTextShownRef.current = true;
    agentAudioDoneForTurnRef.current = false;
    lastAgentContentRef.current = null;
    lastUserTranscriptRef.current = null;
    userMicUnblockAfterRef.current = 0;
    pendingCheckoutRef.current = null;
    if (checkoutFallbackTimeoutRef.current) {
      clearTimeout(checkoutFallbackTimeoutRef.current);
      checkoutFallbackTimeoutRef.current = null;
    }
    if (audioDrainTimerRef.current) {
      clearTimeout(audioDrainTimerRef.current);
      audioDrainTimerRef.current = null;
    }
    if (agentDoneFallbackTimeoutRef.current) {
      clearTimeout(agentDoneFallbackTimeoutRef.current);
      agentDoneFallbackTimeoutRef.current = null;
    }
    if (playAfterChunksStopRef.current) {
      clearTimeout(playAfterChunksStopRef.current);
      playAfterChunksStopRef.current = null;
    }
    if (pendingThinkingTimeoutRef.current) {
      clearTimeout(pendingThinkingTimeoutRef.current);
      pendingThinkingTimeoutRef.current = null;
    }
    if (noAudioFallbackTimeoutRef.current) {
      clearTimeout(noAudioFallbackTimeoutRef.current);
      noAudioFallbackTimeoutRef.current = null;
    }
    try {
      if (soundRef.current) soundRef.current.unloadAsync();
    } catch {}
    soundRef.current = null;
    try {
      if (preloadedNextRef.current) {
        preloadedNextRef.current.sound.unloadAsync().catch(() => {});
      }
    } catch {}
    preloadedNextRef.current = null;
    audioQueueRef.current = [];
    sendQueueRef.current = [];
    drainScheduledRef.current = false;

    // Customer hung up while a checkout handoff was pending — still open booking.
    // Only for user-initiated hangup; retry and unmount should not navigate.
    if (hadPendingCheckout && reason === "hangup") {
      const p = hadPendingCheckout;
      setTimeout(() => executeCheckoutHandoffRef.current?.(p), 0);
    }
  }, []);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
    // Mic mute = only send silence instead of real audio. No clear, no other state change.
  }, [isMicMuted]);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    isAgentSpeakingRef.current = isAgentSpeaking;
  }, [isAgentSpeaking]);

  useEffect(() => {
    isSpeakerMutedRef.current = isSpeakerMuted;
    if (soundRef.current) {
      soundRef.current.setVolumeAsync(isSpeakerMuted ? 0 : 1).catch(() => {});
    }
    // Speaker mute = only mute playback. Do NOT clear queue or set agent speaking to false;
    // agent's turn continues in background so status stays "Agent is speaking..." until done.
  }, [isSpeakerMuted]);

  useEffect(() => () => cleanup("unmount"), [cleanup]);

  useImperativeHandle(
    ref,
    () => ({
      disconnect: () => cleanup("hangup"),
    }),
    [cleanup],
  );

  useEffect(() => {
    Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      allowsRecordingIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    }).catch(() => {});
  }, []);
  // User mic is only sent to the server; we never play it back. Only agent TTS is played.

  /** Wrap raw PCM Int16 in WAV header for expo-av (per doc). Returns in-memory WAV ArrayBuffer. */
  const pcmToWav = useCallback(
    (
      pcmBuffer: ArrayBuffer,
      sampleRate: number,
      numChannels: number,
      bitsPerSample: number,
    ): ArrayBuffer => {
      const pcmLength = pcmBuffer.byteLength;
      const wavBuffer = new ArrayBuffer(44 + pcmLength);
      const view = new DataView(wavBuffer);
      const writeString = (offset: number, str: string) => {
        for (let i = 0; i < str.length; i++) {
          view.setUint8(offset + i, str.charCodeAt(i));
        }
      };
      writeString(0, "RIFF");
      view.setUint32(4, 36 + pcmLength, true);
      writeString(8, "WAVE");
      writeString(12, "fmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, numChannels, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
      view.setUint16(32, numChannels * (bitsPerSample / 8), true);
      view.setUint16(34, bitsPerSample, true);
      writeString(36, "data");
      view.setUint32(40, pcmLength, true);
      new Uint8Array(wavBuffer, 44).set(new Uint8Array(pcmBuffer));
      return wavBuffer;
    },
    [],
  );

  /** Agent finished on this phone (not just sent by the server): open the mic. */
  const finishAgentTurn = useCallback(() => {
    isPlayingRef.current = false;
    isAgentSpeakingRef.current = false;
    setIsAgentSpeaking(false);
    userMicUnblockAfterRef.current =
      Date.now() + VOICE_RECEPTIONIST_CONFIG.echoGuardMs;
    setAgentStatus(isListeningRef.current ? "listening" : "idle");
  }, []);

  const playNextInQueue = useCallback(async () => {
    if (isClosedRef.current) return;
    if (isPlayingRef.current) return;
    let sound: Audio.Sound;
    let nextUri: string | null = null;
    let wasPreloaded = false;

    if (preloadedNextRef.current) {
      const pre = preloadedNextRef.current;
      preloadedNextRef.current = null;
      if (
        audioQueueRef.current.length > 0 &&
        audioQueueRef.current[0] === pre.uri
      ) {
        audioQueueRef.current.shift();
      }
      sound = pre.sound;
      nextUri = pre.uri;
      wasPreloaded = true;
    } else {
      nextUri = audioQueueRef.current.shift() ?? null;
      if (!nextUri) {
        // Audio that arrived during the last clip: play it before ending the turn
        flushPendingAgentTextRef.current();
        await flushPendingAudio();
        if (isClosedRef.current) return;
        if (isPlayingRef.current || audioQueueRef.current.length > 0) {
          return;
        }
        if (!agentAudioDoneForTurnRef.current) {
          if (agentDoneFallbackTimeoutRef.current)
            clearTimeout(agentDoneFallbackTimeoutRef.current);
          agentDoneFallbackTimeoutRef.current = setTimeout(() => {
            agentDoneFallbackTimeoutRef.current = null;
            if (
              !isPlayingRef.current &&
              audioQueueRef.current.length === 0 &&
              pendingSamplesRef.current === 0
            ) {
              agentAudioDoneForTurnRef.current = true;
              playNextInQueue().catch(() => {});
            }
          }, VOICE_RECEPTIONIST_CONFIG.agentDoneFallbackMs);
          return;
        }
        finishAgentTurn();
        return;
      }
      isPlayingRef.current = true;
      try {
        const result = await Audio.Sound.createAsync(
          { uri: nextUri },
          { shouldPlay: true, progressUpdateIntervalMillis: 100 },
        );
        sound = result.sound;
      } catch (err) {
        Logger.error(
          "[VoiceReceptionist] Failed to create Audio.Sound from URI",
          err,
        );
        isPlayingRef.current = false;
        playNextInQueue().catch(() => {});
        return;
      }
    }

    const uriToPlay = nextUri!;
    try {
      isPlayingRef.current = true;
      soundRef.current = sound;
      await sound.setVolumeAsync(isSpeakerMutedRef.current ? 0 : 1);
      if (wasPreloaded) {
        try {
          await sound.playAsync();
        } catch {}
      }
      const endClip = () => {
        // Already ended, or replaced by an interruption / hang up
        if (soundRef.current !== sound) return;
        clearTimeout(clipWatchdog);
        soundRef.current = null;
        isPlayingRef.current = false;
        // Start next chunk immediately – do NOT wait for unload (causes 1 sec gap)
        playNextInQueue().catch(() => {});
        sound.unloadAsync().catch(() => {});
      };
      // The mic stays closed until the clip ends, so a missed end event (e.g.
      // a phone call) must not leave it closed. Base64 WAV, 32 bytes per ms.
      const clipMs = (uriToPlay.length * 3) / 4 / 32;
      const clipWatchdog = setTimeout(
        endClip,
        clipMs + VOICE_RECEPTIONIST_CONFIG.clipEndGraceMs,
      );
      sound.setOnPlaybackStatusUpdate(async (status) => {
        if (!status.isLoaded) return;
        const pos = status.positionMillis ?? 0;
        const dur = status.durationMillis ?? 1;
        const remaining = dur - pos;
        // Preload next chunk well before current ends (2s) so it's ready for gapless play
        if (
          remaining > 0 &&
          remaining < 2000 &&
          audioQueueRef.current.length > 0 &&
          !preloadedNextRef.current
        ) {
          const nextUriToPreload = audioQueueRef.current[0];
          Audio.Sound.createAsync(
            { uri: nextUriToPreload },
            { shouldPlay: false },
          )
            .then(({ sound: s }) => {
              if (!preloadedNextRef.current) {
                preloadedNextRef.current = { sound: s, uri: nextUriToPreload };
              } else {
                s.unloadAsync().catch(() => {});
              }
            })
            .catch(() => {});
        }
        if (status.didJustFinish) endClip();
      });
    } catch (err) {
      Logger.error(
        "[VoiceReceptionist] Unexpected error during playback",
        err,
      );
      isPlayingRef.current = false;
      soundRef.current = null;
      playNextInQueue().catch(() => {});
    }
  }, []);

  const flushChunksToWavAndQueue = useCallback(
    async (chunks: Int16Array[], totalSamples: number) => {
      if (!totalSamples || chunks.length === 0) return;
      if (isClosedRef.current) return;
      try {
        const merged = new Int16Array(totalSamples);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
        const wavBuffer = pcmToWav(merged.buffer, 16000, 1, 16);
        const base64 = Buffer.from(wavBuffer).toString("base64");
        const dataUri = `data:audio/wav;base64,${base64}`;

        if (agentDoneFallbackTimeoutRef.current) {
          clearTimeout(agentDoneFallbackTimeoutRef.current);
          agentDoneFallbackTimeoutRef.current = null;
        }
        if (noAudioFallbackTimeoutRef.current) {
          clearTimeout(noAudioFallbackTimeoutRef.current);
          noAudioFallbackTimeoutRef.current = null;
        }
        audioQueueRef.current.push(dataUri);
        currentTurnTextShownRef.current = false;
        isAgentSpeakingRef.current = true;
        setIsAgentSpeaking(true);
        playNextInQueue().catch(() => {});
      } catch (err) {
        Logger.error("Failed to flush voice agent audio buffer", err);
      }
    },
    [pcmToWav, playNextInQueue],
  );

  const flushPendingAudio = useCallback(async () => {
    const chunks = pendingPcmChunksRef.current;
    const totalSamples = pendingSamplesRef.current;
    if (!totalSamples || chunks.length === 0) return;
    pendingPcmChunksRef.current = [];
    pendingSamplesRef.current = 0;
    flushChunksToWavAndQueue(chunks, totalSamples);
  }, [flushChunksToWavAndQueue]);

  /** Schedule flush and play after no new chunk for playAfterChunksStopMs. */
  const scheduleFlushAndPlayWhenQuiet = useCallback(() => {
    if (playAfterChunksStopRef.current) {
      clearTimeout(playAfterChunksStopRef.current);
      playAfterChunksStopRef.current = null;
    }
    playAfterChunksStopRef.current = setTimeout(() => {
      playAfterChunksStopRef.current = null;
      if (isClosedRef.current) return;
      if (
        pendingSamplesRef.current > 0 &&
        !isPlayingRef.current &&
        audioQueueRef.current.length === 0
      ) {
        flushPendingAgentTextRef.current();
        flushPendingAudio().catch(() => {});
      }
    }, VOICE_RECEPTIONIST_CONFIG.playAfterChunksStopMs);
  }, [flushPendingAudio]);

  const enqueuePcmChunk = useCallback(
    (buffer: ArrayBuffer) => {
      try {
        const pcm = new Int16Array(buffer);
        if (!pcm.length) return;
        pendingPcmChunksRef.current.push(pcm);
        pendingSamplesRef.current += pcm.length;
        scheduleFlushAndPlayWhenQuiet();
      } catch (err) {
        Logger.error("Failed to buffer voice agent audio chunk", err);
      }
    },
    [scheduleFlushAndPlayWhenQuiet],
  );

  const flushPendingAgentText = useCallback(() => {
    currentTurnTextShownRef.current = true;
    const audioBufs = pendingAudioBuffersRef.current;
    pendingAudioBuffersRef.current = [];
    for (const arr of audioBufs) {
      enqueuePcmChunk(arr);
    }
  }, [enqueuePcmChunk]);

  useEffect(() => {
    flushPendingAgentTextRef.current = flushPendingAgentText;
  }, [flushPendingAgentText]);

  /**
   * Load business data into the bsns Redux slice and navigate to checkout.
   * Mirrors the bookingNow flow: fetch details → populate slice → push checkout.
   */
  const executeCheckoutHandoff = useCallback(
    async (payload: OpenBookingCheckoutPayload) => {
      try {
        cleanup();

        const response = await ApiService.get<{
          success: boolean;
          message: string;
          data: {
            business: any;
            subscription_plan_type?: "Solo" | "Business" | null;
            subscription_status?: "active" | "inactive";
            payments_enabled?: boolean;
          };
        }>(businessEndpoints.businessDetails(payload.business_id));

        if (!response.success || !response.data?.business) {
          Logger.error("[VoiceReceptionist] Failed to fetch business details for checkout handoff");
          return;
        }

        const businessData = response.data.business;
        const planType = response.data.subscription_plan_type ?? null;
        const subscriptionPlanType: "Solo" | "Business" | null =
          planType === "Solo" || planType === "Business" ? planType : null;

        const parseTime = (t: string | null | undefined) => {
          if (!t || typeof t !== "string") return { hours: 0, minutes: 0 };
          const [h, m] = t.split(":").map(Number);
          return { hours: h || 0, minutes: m || 0 };
        };

        const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
        const dayMap: Record<string, string> = {
          monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday",
          thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday",
        };

        const parseBusinessHours = (hoursArray: any[] | null | undefined) => {
          if (!hoursArray || !Array.isArray(hoursArray) || hoursArray.length === 0) return null;
          const bh: Record<string, any> = {};
          DAYS.forEach((d) => { bh[d] = { isOpen: false, fromHours: 0, fromMinutes: 0, tillHours: 0, tillMinutes: 0, breaks: [] }; });
          hoursArray.forEach((dd: any) => {
            const dn = dayMap[(dd.day || "").toLowerCase()] || dd.day;
            if (!DAYS.includes(dn)) return;
            const from = parseTime(dd.opening_time);
            const till = parseTime(dd.closing_time);
            const breaks = (dd.break_hours || []).map((b: any) => {
              const bf = parseTime(b.start || "00:00");
              const bt = parseTime(b.end || "00:00");
              return { fromHours: bf.hours, fromMinutes: bf.minutes, tillHours: bt.hours, tillMinutes: bt.minutes };
            });
            bh[dn] = { isOpen: !dd.closed, fromHours: from.hours, fromMinutes: from.minutes, tillHours: till.hours, tillMinutes: till.minutes, breaks };
          });
          return bh;
        };

        const individualServices = businessData.services || [];
        const allServicesData: Service[] = individualServices.map((s: any) => {
          const price = parseFloat(s.price) || 0;
          const originalPrice = s.originalPrice ? parseFloat(s.originalPrice) : parseFloat((price * 1.1).toFixed(2));
          const dh = s.duration_hours || 0;
          const dm = s.duration_minutes || 0;
          let dur = t("notAvailable");
          if (dh > 0 && dm > 0)
            dur = `${t("svcListHours", { count: dh })} ${t("mcDurationMinutes", { count: dm })}`;
          else if (dh > 0) dur = t("svcListHours", { count: dh });
          else if (dm > 0) dur = t("mcDurationMinutes", { count: dm });
          return { id: s.id, name: s.name, description: s.description || "", price, originalPrice, duration: dur, label: s.label || null };
        });

        const staffMembersData = (businessData?.staff || [])
          .filter((s: any) => s.invitation_status === "accepted")
          .map((s: any) => ({
            id: s.id || s.user_id || 0,
            name: s.name || t("staffMemberFallback"),
            experience: s?.description ?? null,
            image: s.avatar
              ? (typeof s.avatar === "string" && (s.avatar.startsWith("http://") || s.avatar.startsWith("https://"))
                ? s.avatar
                : `${process.env.EXPO_PUBLIC_API_BASE_URL}${s.avatar}`)
              : null,
            working_hours: parseBusinessHours(s.working_hours),
            active: s.active,
            is_owner: s.is_owner === true,
            average_rating: s.average_rating ?? 0,
            ratings_count: s.ratings_count ?? 0,
          }));

        dispatch(resetBusiness());
        dispatch(
          setBusinessData({
            allServices: allServicesData,
            staffMembers: staffMembersData,
            businessId: String(payload.business_id),
            businessHours: parseBusinessHours(businessData?.hours),
            subscriptionPlanType,
            subscriptionStatus: response.data.subscription_status === "active" ? "active" : "inactive",
            paymentsEnabled: isPaymentsEnabled(
              businessData?.payments_enabled ?? response.data.payments_enabled,
            ),
          }),
        );

        const selectedSvcs = payload.service_ids
          .map((id) => allServicesData.find((s) => s.id === id))
          .filter(Boolean) as Service[];
        dispatch(setSelectedServices(selectedSvcs));

        if (payload.staff_id != null) {
          dispatch(setSelectedStaff(String(payload.staff_id)));
          dispatch(setAssignedStaffId(null));
        } else if (subscriptionPlanType === "Solo") {
          dispatch(setSelectedStaff("anyone"));
          dispatch(setAssignedStaffId(null));
        } else {
          dispatch(setSelectedStaff("anyone"));
          try {
            const assigned = await assignAnyoneStaff({
              business_id: payload.business_id,
              service_ids: payload.service_ids,
              date: payload.appointment_date,
              start_time: normalizeStartTime(payload.appointment_time),
            });
            dispatch(setAssignedStaffId(assigned.staff_id));
          } catch (err: any) {
            Logger.error("[VoiceReceptionist] assign-anyone-staff failed:", err?.message);
            return;
          }
        }

        dispatch(setSelectedDate(payload.appointment_date));
        dispatch(setSelectedTimeSlot(normalizeStartTime(payload.appointment_time)));
        dispatch(setSelectedPaymentMethod("payLater"));

        router.push({
          pathname: "/(main)/bookingNow/checkout",
          params: {
            business_id: String(payload.business_id),
            auto_open_policy: "1",
          },
        });
      } catch (err) {
        Logger.error("[VoiceReceptionist] Checkout handoff error:", err);
      }
    },
    [cleanup, dispatch, router, t],
  );

  /** Trigger handoff: wait for queued audio to finish, then navigate. */
  const initiateCheckoutHandoff = useCallback(() => {
    const payload = pendingCheckoutRef.current;
    if (!payload) return;
    pendingCheckoutRef.current = null;
    if (checkoutFallbackTimeoutRef.current) {
      clearTimeout(checkoutFallbackTimeoutRef.current);
      checkoutFallbackTimeoutRef.current = null;
    }

    const waitForAudioThenNavigate = () => {
      if (isClosedRef.current) return;
      if (isPlayingRef.current || audioQueueRef.current.length > 0) {
        audioDrainTimerRef.current = setTimeout(waitForAudioThenNavigate, 300);
        return;
      }
      audioDrainTimerRef.current = null;
      executeCheckoutHandoff(payload);
    };
    waitForAudioThenNavigate();
  }, [executeCheckoutHandoff]);

  useEffect(() => {
    executeCheckoutHandoffRef.current = executeCheckoutHandoff;
  }, [executeCheckoutHandoff]);

  const handleServerMessage = useCallback(
    (event: any) => {
      if (isClosedRef.current) return;
      const { data } = event;
      if (typeof data === "string") {
        const trimmed = data.trim();
        let parsed: any | null = null;
        if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
          try {
            parsed = JSON.parse(trimmed);
          } catch {
            parsed = null;
          }
        }
        if (parsed && typeof parsed === "object" && parsed.type) {
          switch (parsed.type) {
            case "Welcome":
            case "SettingsApplied":
              break;
            case "History":
              break;
            case "ConversationText":
              if (parsed.content) {
                if (pendingThinkingTimeoutRef.current) {
                  clearTimeout(pendingThinkingTimeoutRef.current);
                  pendingThinkingTimeoutRef.current = null;
                }
                const role =
                  typeof parsed.role === "string" ? parsed.role : "assistant";
                const content = String(parsed.content).trim();
                if (!content) break;
                if (lastAgentContentRef.current === content) break;
                lastAgentContentRef.current = content;
                lastUserTranscriptRef.current = null;
                agentAudioDoneForTurnRef.current = false;
                isAgentSpeakingRef.current = true;
                setIsAgentSpeaking(true);
                setHasReceivedFirstAgentResponse(true);
                setConversation((prev) => [
                  ...prev,
                  { role, content, timestamp: Date.now() },
                ]);
                Logger.log("[VoiceReceptionist] Agent text message:", content);
                currentTurnTextShownRef.current = true;
                if (noAudioFallbackTimeoutRef.current) {
                  clearTimeout(noAudioFallbackTimeoutRef.current);
                  noAudioFallbackTimeoutRef.current = null;
                }
                noAudioFallbackTimeoutRef.current = setTimeout(() => {
                  noAudioFallbackTimeoutRef.current = null;
                  if (isClosedRef.current) return;
                  if (
                    audioQueueRef.current.length === 0 &&
                    !isPlayingRef.current &&
                    pendingSamplesRef.current === 0
                  ) {
                    isAgentSpeakingRef.current = false;
                    setIsAgentSpeaking(false);
                    setAgentStatus(
                      isListeningRef.current ? "listening" : "idle",
                    );
                  }
                }, 4000);
                const audioBufs = pendingAudioBuffersRef.current;
                pendingAudioBuffersRef.current = [];
                for (const arr of audioBufs) enqueuePcmChunk(arr);
              }
              break;
            case "UserStartedSpeaking":
            case "user_started_speaking":
              if (pendingThinkingTimeoutRef.current) {
                clearTimeout(pendingThinkingTimeoutRef.current);
                pendingThinkingTimeoutRef.current = null;
              }
              setAgentStatus("listening");
              isAgentSpeakingRef.current = false;
              setIsAgentSpeaking(false);
              userMicUnblockAfterRef.current = 0;
              audioQueueRef.current = [];
              pendingPcmChunksRef.current = [];
              pendingSamplesRef.current = 0;
              isPlayingRef.current = false;
              try {
                if (soundRef.current) soundRef.current.unloadAsync();
              } catch {}
              soundRef.current = null;
              break;
            case "AgentThinking":
            case "agent_thinking": {
              if (pendingThinkingTimeoutRef.current) {
                clearTimeout(pendingThinkingTimeoutRef.current);
                pendingThinkingTimeoutRef.current = null;
              }
              pendingThinkingTimeoutRef.current = setTimeout(() => {
                pendingThinkingTimeoutRef.current = null;
                if (!isClosedRef.current) setAgentStatus("thinking");
              }, VOICE_RECEPTIONIST_CONFIG.thinkingDebounceMs);
              break;
            }
            case "AgentStartedSpeaking":
            case "agent_started_speaking":
              if (pendingThinkingTimeoutRef.current) {
                clearTimeout(pendingThinkingTimeoutRef.current);
                pendingThinkingTimeoutRef.current = null;
              }
              setAgentStatus("speaking");
              isAgentSpeakingRef.current = true;
              setIsAgentSpeaking(true);
              break;
            case "UserTranscript":
            case "user_input":
            case "InputTranscript":
            case "user_transcript":
            case "input_transcript":
            case "Transcript":
            case "transcript":
              if (parsed.content || parsed.text) {
                const content = String(
                  parsed.content ?? parsed.text ?? "",
                ).trim();
                if (content && lastUserTranscriptRef.current !== content) {
                  lastUserTranscriptRef.current = content;
                  lastAgentContentRef.current = null;
                  setConversation((prev) => [
                    ...prev,
                    {
                      role: "user",
                      content,
                      timestamp: Date.now(),
                    },
                  ]);
                  Logger.log(
                    "[VoiceReceptionist] User transcript from agent:",
                    content,
                  );
                }
              }
              break;
            case "OpenBookingCheckout":
              if (
                parsed.business_id != null &&
                Array.isArray(parsed.service_ids) &&
                parsed.appointment_date &&
                parsed.appointment_time
              ) {
                pendingCheckoutRef.current = {
                  business_id: parsed.business_id,
                  service_ids: parsed.service_ids,
                  staff_id: parsed.staff_id ?? null,
                  appointment_date: parsed.appointment_date,
                  appointment_time: parsed.appointment_time,
                };
                if (checkoutFallbackTimeoutRef.current)
                  clearTimeout(checkoutFallbackTimeoutRef.current);
                checkoutFallbackTimeoutRef.current = setTimeout(() => {
                  checkoutFallbackTimeoutRef.current = null;
                  if (pendingCheckoutRef.current) initiateCheckoutHandoff();
                }, 15000);
              }
              break;
            case "AgentAudioDone":
              if (pendingThinkingTimeoutRef.current) {
                clearTimeout(pendingThinkingTimeoutRef.current);
                pendingThinkingTimeoutRef.current = null;
              }
              if (playAfterChunksStopRef.current) {
                clearTimeout(playAfterChunksStopRef.current);
                playAfterChunksStopRef.current = null;
              }
              if (noAudioFallbackTimeoutRef.current) {
                clearTimeout(noAudioFallbackTimeoutRef.current);
                noAudioFallbackTimeoutRef.current = null;
              }
              // The server has SENT everything; the phone may still be playing
              // it. playNextInQueue ends the turn after the last clip.
              agentAudioDoneForTurnRef.current = true;
              flushPendingAgentTextRef.current();
              flushPendingAudio().catch(() => {});
              if (!isPlayingRef.current && audioQueueRef.current.length === 0) {
                finishAgentTurn();
              }
              if (pendingCheckoutRef.current) initiateCheckoutHandoff();
              break;
            case "Error": {
              const errorMsg =
                parsed.description ||
                parsed.message ||
                t("voiceUnknownAgentError");
              const isTimeout = /timeout|did not receive audio/i.test(errorMsg);
              if (isTimeout) {
                if (playAfterChunksStopRef.current) {
                  clearTimeout(playAfterChunksStopRef.current);
                  playAfterChunksStopRef.current = null;
                }
                flushPendingAgentTextRef.current();
                flushPendingAudio().catch(() => {});
              } else {
                Logger.error("[VoiceReceptionist] Agent Error:", errorMsg);
                setError(errorMsg);
              }
              break;
            }
            default:
              break;
          }
          return;
        }
        try {
          const buf = Buffer.from(trimmed, "base64");
          if (buf.byteLength > 0) {
            agentAudioDoneForTurnRef.current = false;
            setHasReceivedFirstAgentResponse(true);
            if (!isAgentSpeakingRef.current) {
              isAgentSpeakingRef.current = true;
              setIsAgentSpeaking(true);
            }
            const arr = buf.buffer.slice(
              buf.byteOffset,
              buf.byteOffset + buf.byteLength,
            );
            if (!currentTurnTextShownRef.current) {
              pendingAudioBuffersRef.current.push(arr);
            } else {
              enqueuePcmChunk(arr);
            }
          }
        } catch (err) {
          Logger.error("Failed to decode voice agent audio string", err);
        }
      } else if (data instanceof ArrayBuffer) {
        agentAudioDoneForTurnRef.current = false;
        setHasReceivedFirstAgentResponse(true);
        if (!isAgentSpeakingRef.current) {
          isAgentSpeakingRef.current = true;
          setIsAgentSpeaking(true);
        }
        if (!currentTurnTextShownRef.current) {
          pendingAudioBuffersRef.current.push(data);
        } else {
          enqueuePcmChunk(data);
        }
      }
    },
    [enqueuePcmChunk, flushChunksToWavAndQueue, finishAgentTurn, flushPendingAudio, initiateCheckoutHandoff, t],
  );

  const connectWebSocket = useCallback(async () => {
    if (!websocketUrl) {
      setError(t("voiceUrlNotConfigured"));
      throw new Error("Voice agent URL is not configured.");
    }
    if (wsRef.current && isConnected) return;
    isClosedRef.current = false;
    setError(null);
    setAgentStatus("connecting");

    // A refused socket gives no reason, so ask for the balance first.
    let balance: { remaining_seconds?: number; resets_on?: string } | undefined;
    try {
      const res = await ApiService.get(voiceEndpoints.balance, {
        timeout: 10000,
      });
      balance = res?.data;
    } catch (err: any) {
      // Dead login / suspended: ApiService already signs the user out.
      if (err?.isSessionExpired || err?.isAccountSuspended) {
        setError(err.message);
        setAgentStatus("idle");
        throw err;
      }
      // Any other failure must not block the call; the socket decides.
      Logger.warn("[VoiceReceptionist] Balance check failed", err);
    }
    // Chat was closed while the balance was loading
    if (isClosedRef.current) throw new Error("Voice call closed.");
    if (
      typeof balance?.remaining_seconds === "number" &&
      balance.remaining_seconds <= 0
    ) {
      const date = formatCampaignDate(balance.resets_on);
      setError(
        date
          ? `${t("voiceNoMinutesLeft")} ${t("bcbAllowanceResets", { date })}`
          : t("voiceNoMinutesLeft"),
      );
      setAgentStatus("idle");
      throw new Error("No voice minutes left.");
    }

    await new Promise<void>((resolve, reject) => {
      try {
        const ws = new WebSocket(websocketUrl);
        wsRef.current = ws;
        ws.onopen = () => {
          // Never log the URL: it carries the user's login token
          Logger.log("[VoiceReceptionist] WebSocket connected to voice agent");
          setIsConnected(true);
          setAgentStatus("idle");
          isAgentSpeakingRef.current = false;
          setIsAgentSpeaking(false);
          currentTurnTextShownRef.current = false;
          lastAgentContentRef.current = null;
          pendingAudioBuffersRef.current = [];
          pendingPcmChunksRef.current = [];
          pendingSamplesRef.current = 0;
          agentAudioDoneForTurnRef.current = false;
          if (playAfterChunksStopRef.current) {
            clearTimeout(playAfterChunksStopRef.current);
            playAfterChunksStopRef.current = null;
          }
          if (agentDoneFallbackTimeoutRef.current) {
            clearTimeout(agentDoneFallbackTimeoutRef.current);
            agentDoneFallbackTimeoutRef.current = null;
          }
          audioQueueRef.current = [];

          // Send caller's location (if permission already granted) so the
          // receptionist knows the customer's state for town disambiguation.
          (async () => {
            try {
              const perm = await (Location as any).getForegroundPermissionsAsync();
              if (perm.status !== "granted") return;
              const pos = await Location.getLastKnownPositionAsync({ maxAge: 600_000 });
              if (pos && ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: "CallerLocation",
                    latitude: pos.coords.latitude,
                    longitude: pos.coords.longitude,
                  }),
                );
                Logger.log("[VoiceReceptionist] Sent CallerLocation");
              }
            } catch (err) {
              Logger.error("[VoiceReceptionist] CallerLocation send failed", err);
            }
          })();

          resolve();
        };
        ws.onerror = (event: any) => {
          Logger.error(
            "[VoiceReceptionist] WebSocket ERROR",
            event?.message ?? event,
          );
          setError(t("voiceUnableToConnect"));
          reject(event);
        };
        ws.onclose = (event: any) => {
          if (event.target !== wsRef.current) return;
          Logger.log(
            "[VoiceReceptionist] WebSocket closed",
            "code=",
            event?.code,
            "reason=",
            event?.reason,
          );
          if (isClosedRef.current) return;
          if (event.code === 1008) {
            setError(t("voiceAuthFailed"));
          } else if (event.code === 1001) {
            setError(t("voiceConnectionEndedUnexpectedly"));
          } else if (event.code === 1006) {
            setError(t("voiceConnectionDisconnected"));
          } else if (event.code !== 1000) {
            setError(
              t("voiceConnectionErrorCode", {
                code: event.code ?? t("voiceCodeUnknown"),
              }),
            );
          }
          disconnectDueToError();
        };
        ws.onmessage = handleServerMessage;
      } catch (err) {
        Logger.error("[VoiceReceptionist] WebSocket connect failed", err);
        setError(t("voiceOpenConnectionFailed"));
        reject(err);
      }
    });
  }, [handleServerMessage, isConnected, websocketUrl, t]);

  const startRecorder = useCallback(async () => {
    try {
      if (Platform.OS === "android") {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: t("voiceMicPermissionTitle"),
            message: t("voiceMicPermissionMessage"),
            buttonPositive: t("ok"),
            buttonNegative: t("cancel"),
          },
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setError(t("voiceMicPermissionDenied"));
          return;
        }
      }
      if (Platform.OS === "ios") {
        const { status } = await Audio.requestPermissionsAsync();
        if (status !== "granted") {
          setError(t("voiceMicPermissionDenied"));
          return;
        }
      }
      if (!recorderInitializedRef.current) {
        AudioRecord.init({
          sampleRate: 16000,
          channels: 1,
          bitsPerSample: 16,
          audioSource: 7,
          wavFile: "freshpass_voice_agent.wav",
        });
        AudioRecord.on("data", (data: string) => {
          if (isClosedRef.current) return;
          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;

          const blocked =
            isAgentSpeakingRef.current ||
            Date.now() < userMicUnblockAfterRef.current;
          const muted = isMicMutedRef.current;

          if (blocked || muted) {
            if (silenceChunkRef.current == null)
              silenceChunkRef.current = new ArrayBuffer(2048);
            try {
              ws.send(silenceChunkRef.current);
            } catch {}
            return;
          }

          try {
            const chunk = Buffer.from(data, "base64");
            if (chunk.byteLength === 0) return;
            const arrayBuffer = chunk.buffer.slice(
              chunk.byteOffset,
              chunk.byteOffset + chunk.byteLength,
            );
            try {
              ws.send(arrayBuffer);
            } catch (err) {
              Logger.error(
                "[VoiceReceptionist] Failed to send audio chunk directly",
                err,
              );
              sendQueueRef.current.push(arrayBuffer);
              drainSendQueue();
            }
          } catch (err) {
            Logger.error(
              "[VoiceReceptionist] Failed to process audio chunk",
              err,
            );
          }
        });
        recorderInitializedRef.current = true;
      }
      setIsMicMuted(false);
      isMicMutedRef.current = false;
      setIsListening(true);
      setAgentStatus("listening");
      setElapsedSeconds(0);
      setError(null);
      AudioRecord.start();
    } catch (err) {
      setError(t("voiceMicAccessFailed"));
      cleanup("retry");
    }
  }, [cleanup, t]);

  const handleStart = useCallback(async () => {
    if (isStarting || isListening) return;
    if (!dataSharingConsentGranted) {
      onRequestDataSharingConsent?.();
      return;
    }
    setIsStarting(true);
    try {
      await connectWebSocket();
      await startRecorder();
    } catch {
      // Error set by connectWebSocket or startRecorder
    } finally {
      setIsStarting(false);
    }
  }, [
    connectWebSocket,
    dataSharingConsentGranted,
    isListening,
    isStarting,
    onRequestDataSharingConsent,
    startRecorder,
  ]);

  const handleStop = useCallback(() => {
    cleanup("hangup");
  }, [cleanup]);

  const handleRetry = useCallback(async () => {
    if (isStarting) return;
    if (!dataSharingConsentGranted) {
      onRequestDataSharingConsent?.();
      return;
    }
    // End current call first (disconnect, stop recorder, reset state)
    cleanup("retry");
    setError(null);
    setConversation([]);
    setHasReceivedFirstAgentResponse(false);
    setIsStarting(true);
    try {
      await connectWebSocket();
      await startRecorder();
    } catch {
      // Error already set by connectWebSocket
    } finally {
      setIsStarting(false);
    }
  }, [
    cleanup,
    connectWebSocket,
    dataSharingConsentGranted,
    isStarting,
    onRequestDataSharingConsent,
    startRecorder,
  ]);

  const statusText = (() => {
    if (isStarting) return t("voiceConnecting");
    if (isConnected && !hasReceivedFirstAgentResponse) return t("voiceConnecting");
    if (isAgentSpeaking) return t("voiceAgentSpeaking");
    switch (agentStatus) {
      case "connecting":
        return t("voiceConnecting");
      case "listening":
        return t("voiceNowYouCanSpeak");
      case "thinking":
        return t("processingText");
      case "speaking":
        return t("voiceAgentSpeaking");
      case "idle":
      default:
        if (isListening) return t("voiceNowYouCanSpeak");
        if (isConnected) return t("voiceTapToSpeak");
        return t("voiceTapToStart");
    }
  })();

  const timerText =
    isListening || elapsedSeconds > 0
      ? formatElapsedTime(elapsedSeconds)
      : "00:00";

  const handlePrimaryPress = () => {
    if (isListening) handleStop();
    else handleStart();
  };

  const centerIconName = isStarting
    ? "hourglass-outline"
    : isAgentSpeaking
      ? "volume-high"
      : isListening
        ? "mic"
        : "mic-outline";

  const isCallActive = isConnected || isListening;
  const showCallButton = isCallActive;

  const centerIconPressable = !isCallActive && !isStarting;
  const centerIconOnPress = error ? handleRetry : handleStart;

  return (
    <View style={styles.receptionistContainer}>
      <View style={styles.receptionistBody}>
        <View style={styles.receptionistCenter}>
          {centerIconPressable ? (
            <TouchableOpacity
              style={styles.receptionistMicOuter}
              onPress={centerIconOnPress}
              activeOpacity={0.85}
            >
              <Animated.View
                style={[
                  styles.receptionistMicInner,
                  { transform: [{ scale: centerIconScale }] },
                ]}
              >
                <Ionicons name={centerIconName} size={iconScale(36)} color={theme.white} />
              </Animated.View>
            </TouchableOpacity>
          ) : (
            <View style={styles.receptionistMicOuter}>
              <Animated.View
                style={[
                  styles.receptionistMicInner,
                  { transform: [{ scale: centerIconScale }] },
                ]}
              >
                <Ionicons name={centerIconName} size={iconScale(36)} color={theme.white} />
              </Animated.View>
            </View>
          )}
          <Text style={styles.receptionistStatusTextMedium}>{statusText}</Text>
          <Text style={styles.receptionistTimerText}>{timerText}</Text>
          {error ? (
            <View style={styles.receptionistErrorContainer}>
              <Text style={styles.receptionistErrorText}>{error}</Text>
              <TouchableOpacity
                onPress={handleRetry}
                activeOpacity={0.8}
                style={styles.receptionistRetryTouchable}
              >
                <Text style={styles.receptionistRetryText}>{t("retry")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
        {conversation.length > 0 && (
          <View style={styles.receptionistCurrentStatementContainer}>
            <ScrollView
              ref={conversationScrollRef}
              style={styles.receptionistCurrentStatementScroll}
              contentContainerStyle={
                styles.receptionistCurrentStatementScrollContent
              }
              showsVerticalScrollIndicator={false}
            >
              {conversation.map((msg, index) => (
                <Text
                  key={`${msg.timestamp}-${index}`}
                  style={[
                    styles.receptionistCurrentStatementText,
                    index < conversation.length - 1 &&
                      styles.receptionistCurrentStatementTextMargin,
                  ]}
                >
                  {msg.role === "user" ? t("voiceMsgYouLabel") : t("voiceMsgAgentLabel")}{" "}
                  {msg.content}
                </Text>
              ))}
            </ScrollView>
          </View>
        )}
      </View>
      <View style={styles.receptionistControls}>
        <TouchableOpacity
          style={[
            styles.receptionistIconButton,
            isMicMuted && styles.receptionistIconButtonActive,
          ]}
          onPress={() => setIsMicMuted((prev) => !prev)}
          disabled={isStarting}
          activeOpacity={0.9}
        >
          <Ionicons
            name={isMicMuted ? "mic-off" : "mic"}
            size={iconScale(22)}
            color={isMicMuted ? theme.white : theme.darkGreen}
          />
        </TouchableOpacity>
        {showCallButton ? (
          <TouchableOpacity
            style={[
              styles.receptionistControlButton,
              isListening
                ? styles.receptionistControlButtonEnd
                : styles.receptionistControlButtonStart,
            ]}
            onPress={handlePrimaryPress}
            disabled={isStarting}
            activeOpacity={0.9}
          >
            <Ionicons name="call" size={iconScale(24)} color={theme.white} />
          </TouchableOpacity>
        ) : (
          <View style={[styles.receptionistControlButton, { opacity: 0 }]} />
        )}
        <TouchableOpacity
          style={[
            styles.receptionistIconButton,
            isSpeakerMuted && styles.receptionistIconButtonActive,
          ]}
          onPress={() => setIsSpeakerMuted((prev) => !prev)}
          disabled={isStarting}
          activeOpacity={0.9}
        >
          <Ionicons
            name={isSpeakerMuted ? "volume-mute" : "volume-high"}
            size={iconScale(22)}
            color={isSpeakerMuted ? theme.white : theme.darkGreen}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
});
VoiceReceptionistContent.displayName = "VoiceReceptionistContent";
