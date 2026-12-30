import React, { useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { formatSongTime } from "@/src/utils/phoneMusic";

type Props = {
  timeMs: number;
  durationMs: number;
  disabled?: boolean;
  /** Finger down: pause the video here, before the first `onSeek`. */
  onSeekStart: () => void;
  onSeek: (ms: number) => void;
  /** Finger up at `ms`: play on if it was playing. */
  onSeekEnd: (ms: number) => void;
};

const KNOB = moderateWidthScale(16);
/** One step of the screen reader's swipe up / down. */
const STEP_MS = 5000;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    // Over the bottom of the video, like a video player.
    // Time runs left to right in every language
    row: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 30,
      paddingHorizontal: moderateWidthScale(12),
      backgroundColor: "rgba(0, 0, 0, 0.5)",
      direction: "ltr",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    time: {
      minWidth: moderateWidthScale(36),
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
      fontVariant: ["tabular-nums"],
    },
    timeEnd: { textAlign: "right" },
    // Taller than the line, so it's easy to grab
    hit: {
      flex: 1,
      height: moderateHeightScale(40),
      justifyContent: "center",
    },
    track: {
      height: 5,
      borderRadius: 3,
      backgroundColor: "rgba(255, 255, 255, 0.4)",
      overflow: "hidden",
    },
    fill: { height: 5, backgroundColor: theme.orangeBrown },
    knob: {
      position: "absolute",
      width: KNOB,
      height: KNOB,
      borderRadius: KNOB / 2,
      backgroundColor: theme.white,
    },
  });

/** Video position on a preview (its parent is the video box): drag or tap to move. */
export default function PreviewSeekBar({
  timeMs,
  durationMs,
  disabled = false,
  onSeekStart,
  onSeek,
  onSeekEnd,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [width, setWidth] = useState(0);
  /** Where the finger is; null = follow the video. */
  const [draft, setDraft] = useState<number | null>(null);

  // PanResponder is created once — read live values through a ref
  const live = useRef({ width, durationMs, disabled, onSeekStart, onSeek, onSeekEnd });
  live.current = { width, durationMs, disabled, onSeekStart, onSeek, onSeekEnd };
  const startX = useRef(0);

  const pan = useMemo(() => {
    const msAt = (x: number) => {
      const { width: w, durationMs: d } = live.current;
      return w > 0 ? Math.max(0, Math.min(1, x / w)) * d : 0;
    };
    const canSeek = () => !live.current.disabled && live.current.durationMs > 0;
    const finish = (dx: number) => {
      live.current.onSeekEnd(msAt(startX.current + dx));
      setDraft(null);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: canSeek,
      onMoveShouldSetPanResponder: canSeek,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        startX.current = e.nativeEvent.locationX;
        const ms = msAt(startX.current);
        live.current.onSeekStart();
        setDraft(ms);
        live.current.onSeek(ms);
      },
      onPanResponderMove: (_, g) => {
        const ms = msAt(startX.current + g.dx);
        setDraft(ms);
        live.current.onSeek(ms);
      },
      onPanResponderRelease: (_, g) => finish(g.dx),
      onPanResponderTerminate: (_, g) => finish(g.dx),
    });
  }, []);

  const shownMs = Math.min(durationMs, Math.max(0, draft ?? timeMs));
  const x = durationMs > 0 ? (shownMs / durationMs) * width : 0;
  const stepBy = (ms: number) => {
    if (disabled || durationMs <= 0) return;
    const to = Math.max(0, Math.min(durationMs, shownMs + ms));
    onSeekStart();
    onSeek(to);
    onSeekEnd(to);
  };

  return (
    <View style={styles.row}>
      <Text style={styles.time}>{formatSongTime(shownMs / 1000)}</Text>
      <View
        style={styles.hit}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t("videoPosition")}
        accessibilityValue={{
          text: `${formatSongTime(shownMs / 1000)} / ${formatSongTime(durationMs / 1000)}`,
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          stepBy(e.nativeEvent.actionName === "increment" ? STEP_MS : -STEP_MS)
        }
      >
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, { width: x }]} />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.knob,
            { left: Math.max(0, Math.min(width - KNOB, x - KNOB / 2)) },
          ]}
        />
      </View>
      <Text style={[styles.time, styles.timeEnd]}>
        {formatSongTime(durationMs / 1000)}
      </Text>
    </View>
  );
}
