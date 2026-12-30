import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MusicTrimmer from "@/src/components/videoEditor/musicTrimmer";
import { useTheme } from "@/src/hooks/hooks";
import { useMusicPreview } from "@/src/hooks/useMusicPreview";
import { Theme } from "@/src/theme/colors";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { fontSize, fonts } from "@/src/theme/fonts";
import { COPYRIGHT_SENTENCE, formatSongTime } from "@/src/utils/phoneMusic";

export type PickedPhoneSong = {
  uri: string;
  name: string;
  /** 0 = couldn't be read */
  durationMs: number;
  startSeconds: number;
};

type Props = {
  visible: boolean;
  /** The song being added; null = only the confirmation (e.g. saving an AI reel) */
  song: PickedPhoneSong | null;
  /** Reel length → "where it starts" is shown; undefined = not chosen here */
  startForSeconds?: number;
  /** A song shorter than the reel repeats (else the rest has no music) */
  shortSongRepeats?: boolean;
  onClose: () => void;
  /** Only called with the box ticked */
  onConfirm: (startSeconds: number) => void;
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(20, 28, 12, 0.5)",
      justifyContent: "flex-end",
    },
    sheet: {
      maxHeight: "90%",
      backgroundColor: theme.white,
      borderTopLeftRadius: moderateWidthScale(28),
      borderTopRightRadius: moderateWidthScale(28),
      paddingHorizontal: moderateWidthScale(20),
    },
    handle: {
      alignSelf: "center",
      width: moderateWidthScale(44),
      height: 5,
      borderRadius: 3,
      backgroundColor: theme.borderMedium,
      marginTop: moderateHeightScale(8),
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(14),
    },
    title: {
      flex: 1,
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    closeBtn: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(20),
      backgroundColor: theme.lightGreen07,
      alignItems: "center",
      justifyContent: "center",
    },
    scroll: { flexGrow: 0 },
    content: {
      gap: moderateHeightScale(16),
      paddingBottom: moderateHeightScale(16),
    },
    songCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(12),
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.borderLight,
      backgroundColor: theme.background,
    },
    playButton: {
      width: moderateWidthScale(44),
      height: moderateWidthScale(44),
      borderRadius: moderateWidthScale(22),
      backgroundColor: theme.selectCard,
      alignItems: "center",
      justifyContent: "center",
    },
    songName: {
      flex: 1,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    shortNote: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    confirmRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(18),
      borderWidth: 1.5,
      borderColor: theme.borderMedium,
      backgroundColor: theme.white,
    },
    confirmRowOn: { borderColor: theme.darkGreen },
    confirmText: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      lineHeight: fontSize.size15 * 1.4,
    },
    button: {
      minHeight: moderateHeightScale(52),
      borderRadius: moderateWidthScale(26),
      backgroundColor: theme.buttonBack,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonOff: { opacity: 0.45 },
    buttonText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.buttonText,
    },
  });

function SheetBody({
  song,
  startForSeconds,
  shortSongRepeats,
  onClose,
  onConfirm,
}: Omit<Props, "visible">) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const [ticked, setTicked] = useState(false);
  const [startMs, setStartMs] = useState(
    Math.round((song?.startSeconds ?? 0) * 1000),
  );
  const { playing, loading, ratio, toggle, seek, stopPreview } =
    useMusicPreview();

  const durationMs = song?.durationMs ?? 0;
  const partMs = Math.min(
    durationMs,
    Math.max(1, startForSeconds ?? 0) * 1000,
  );
  // A song shorter than the reel has nothing to choose: it starts at 0:00
  const picksStart = startForSeconds != null && durationMs > partMs;
  const missingSeconds =
    durationMs > 0 ? (startForSeconds ?? 0) - durationMs / 1000 : 0;
  // What is heard: the chosen part, or the whole song when there's no choice
  const playFromMs = picksStart ? startMs : 0;
  const playMs = picksStart ? partMs : durationMs;
  const partPlayedMs = ratio * durationMs - playFromMs;

  // The picked song plays by itself, once per opening
  const autoPlayedRef = useRef(false);
  useEffect(() => {
    if (!song || autoPlayedRef.current) return;
    autoPlayedRef.current = true;
    void toggle(song.uri, song.uri, song.uri, true, playFromMs);
  }, [playFromMs, song, toggle]);

  // Again and again until the user pauses. A little early: a part at the very
  // end of the song must not finish it
  useEffect(() => {
    if (playing && playMs > 1000 && partPlayedMs >= playMs - 300) {
      void seek(playFromMs);
    }
  }, [partPlayedMs, playFromMs, playMs, playing, seek]);

  /** Box moved: a playing song goes on from the new start by itself. */
  const moveStart = async (ms: number) => {
    setStartMs(ms);
    if (playing) {
      void seek(ms);
      return;
    }
    // Paused: the next play starts at the new place. Still loading: load there
    const wasLoading = loading;
    await stopPreview();
    if (wasLoading && song) void toggle(song.uri, song.uri, song.uri, true, ms);
  };

  return (
    <View
      style={[
        styles.sheet,
        { paddingBottom: insets.bottom + moderateHeightScale(16) },
      ]}
    >
      <View style={styles.handle} />
      <View style={styles.header}>
        <Text style={styles.title}>
          {t(song ? "phoneSongTitle" : "phoneSongConfirmTitle")}
        </Text>
        <TouchableOpacity
          style={styles.closeBtn}
          onPress={onClose}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("close")}
        >
          <MaterialIcons
            name="close"
            size={moderateWidthScale(22)}
            color={theme.darkGreen}
          />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        bounces={false}
      >
        {song ? (
          <View style={styles.songCard}>
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.playButton}
              onPress={() =>
                void toggle(song.uri, song.uri, song.uri, true, playFromMs)
              }
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={`${playing ? t("pause") : t("play")}, ${song.name}`}
            >
              {loading ? (
                <ActivityIndicator size="small" color={theme.white} />
              ) : (
                <MaterialIcons
                  name={playing ? "pause" : "play-arrow"}
                  size={moderateWidthScale(26)}
                  color={theme.white}
                />
              )}
            </TouchableOpacity>
            <Text style={styles.songName} numberOfLines={2}>
              {song.name}
            </Text>
          </View>
        ) : null}

        {song && picksStart ? (
          <MusicTrimmer
            fixedLength
            large
            tone="light"
            seed={song.uri}
            musicDurationMs={durationMs}
            startMs={startMs}
            endMs={startMs + partMs}
            playheadMs={playing ? partPlayedMs : null}
            onDragStart={() => {}}
            onChange={(start) => void moveStart(start)}
          />
        ) : null}

        {/* Too short for the video: what happens after it ends */}
        {song && missingSeconds >= 1 ? (
          <Text style={styles.shortNote}>
            {shortSongRepeats
              ? t("musicShortRepeats", {
                  length: formatSongTime(durationMs / 1000),
                })
              : t("musicStopsInfo", {
                  time: formatSongTime(durationMs / 1000),
                  rest: formatSongTime(missingSeconds),
                })}
          </Text>
        ) : null}

        <TouchableOpacity
          activeOpacity={0.8}
          style={[styles.confirmRow, ticked && styles.confirmRowOn]}
          onPress={() => setTicked((on) => !on)}
          accessibilityRole="checkbox"
          accessibilityLabel={COPYRIGHT_SENTENCE}
          accessibilityState={{ checked: ticked }}
        >
          <MaterialIcons
            name={ticked ? "check-box" : "check-box-outline-blank"}
            size={moderateWidthScale(26)}
            color={theme.darkGreen}
          />
          <Text style={styles.confirmText}>{COPYRIGHT_SENTENCE}</Text>
        </TouchableOpacity>
      </ScrollView>

      <TouchableOpacity
        activeOpacity={0.85}
        style={[styles.button, !ticked && styles.buttonOff]}
        onPress={() => onConfirm(picksStart ? startMs / 1000 : 0)}
        disabled={!ticked}
        accessibilityRole="button"
        accessibilityState={{ disabled: !ticked }}
      >
        <Text style={styles.buttonText}>
          {t(song ? "phoneSongUse" : "continue")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

/**
 * Shown for every song from the user's phone, before it is added: the
 * copyright sentence with a tick box (required) and, for AI reels, where the
 * song starts.
 */
export default function PhoneSongSheet({ visible, onClose, ...body }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={t("close")}
        />
        {/* Mounted per opening: the box always starts unticked */}
        {visible ? <SheetBody {...body} onClose={onClose} /> : null}
      </View>
    </Modal>
  );
}
