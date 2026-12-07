import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from "react-native";
import type { TextInput as TextInputType } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { CloseIcon } from "@/assets/icons";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { launchImageLibraryAsync, launchCameraAsync } from "@/src/utils/mediaPicker";
import { Image as ExpoImage } from "expo-image";
import Slider from "@react-native-community/slider";
import { Audio } from "expo-av";
import { useVideoPlayer, VideoView } from "expo-video";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import {
  addProgressListener,
  createProject,
  exportProject,
  makeClipId,
  type OverlayClip,
  type Project,
} from "expo-media-edit";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import { formatVideoDuration } from "@/src/utils/videoDuration";
import {
  getCachedMediaLimits,
  getMediaLimits,
} from "@/src/services/mediaLibraryService";
import {
  handleCameraPermission,
  handleMediaLibraryPermission,
} from "@/src/services/mediaPermissionService";
import type { MediaUploadSourceType } from "@/src/types/media";
import { ensureLocalMediaFileUri } from "@/src/utils/localMediaUri";
import { MIN_REEL_SECONDS, REEL_LIMIT_FALLBACK } from "@/src/utils/reelLimits";
import ClipTimeline from "@/src/components/videoEditor/clipTimeline";
import ClipEditor from "@/src/components/videoEditor/clipEditor";
import StickerLayer, {
  type StickerTransformPatch,
} from "@/src/components/videoEditor/stickerLayer";
import StickerPanel from "@/src/components/videoEditor/stickerPanel";
import MusicLibrarySheet from "@/src/components/videoEditor/musicLibrarySheet";
import MusicTrimmer from "@/src/components/videoEditor/musicTrimmer";
import MusicCoverage from "@/src/components/videoEditor/musicCoverage";
import MusicSongChips from "@/src/components/videoEditor/musicSongChips";
import {
  MAX_MUSIC_SEGMENTS,
  MIN_MUSIC_PART_MS,
  buildMusicSchedule,
  musicCreditText,
  musicPartsTotalMs,
  musicSegmentOffsets,
  musicSlotAt,
  newMusicSegment,
  probeAudioDurationMs,
  segmentPart,
  splitMusicName,
  type MusicSegment,
  type MusicSlot,
} from "@/src/components/videoEditor/musicModel";
import AddClipSheet, {
  type AddClipSource,
} from "@/src/components/videoEditor/addClipSheet";
import {
  trackCredit,
  type DownloadedTrack,
} from "@/src/services/musicLibraryService";
import { deliverEditedVideo } from "@/src/components/videoEditor/editorHandoff";
import { saveLocalVideoToGallery } from "@/src/services/downloadMediaService";
import {
  IMAGE_CLIP_MAX_MS,
  IMAGE_CLIP_MIN_MS,
  MAX_EDITOR_CLIPS,
  MAX_EDITOR_STICKERS,
  MAX_IMAGE_STICKERS,
  MIN_CLIP_MS,
  STICKER_SIZE_RANGE,
  activeCuts,
  buildVideoTrackClips,
  clampStickerSize,
  clipLengthMs,
  clipOffsetMs,
  clipPlayRange,
  clipThumbnail,
  isImageClip,
  normalizeDegrees,
  prepareEditorClip,
  prepareImageClip,
  playToSourceMs,
  prepareStickerImage,
  skipCutAt,
  sourceFilmstrip,
  sourceToPlayMs,
  splitClip,
  stickerToOverlay,
  totalClipsMs,
  type EditorClip,
  type EditorSticker,
} from "@/src/components/videoEditor/editorModel";

type AspectPreset = "original" | "portrait" | "square" | "landscape";
type EditorTool = "trim" | "crop" | "music" | "text" | "sticker" | null;
type OverlaySize = "S" | "M" | "L";
type OverlayColorKey =
  | "white"
  | "selectCard"
  | "orangeBrown"
  | "bookNowButton"
  | "green"
  | "link"
  | "darkGreen"
  | "black";

type EditorSnapshot = {
  clips: EditorClip[];
  stickers: EditorSticker[];
  aspect: AspectPreset;
  /** Songs, played one after another over the reel. */
  musicTracks: MusicSegment[];
  /** Song that repeats to fill the rest of the reel; null = none. */
  musicRepeatId: string | null;
  overlayText: string;
  overlayX: number;
  overlayY: number;
  overlayColorKey: OverlayColorKey;
  overlayBgColorKey: OverlayColorKey | null;
  overlaySize: OverlaySize;
  overlayBold: boolean;
  overlayItalic: boolean;
  overlayMono: boolean;
};

type TextColorTarget = "text" | "bg";

const OVERLAY_COLOR_KEYS: OverlayColorKey[] = [
  "white",
  "selectCard",
  "orangeBrown",
  "bookNowButton",
  "green",
  "link",
  "darkGreen",
  "black",
];

const OVERLAY_EXPORT_FONT: Record<OverlaySize, number> = {
  S: 28,
  M: 42,
  L: 64,
};

const OVERLAY_PREVIEW_FONT: Record<OverlaySize, number> = {
  S: 16,
  M: 22,
  L: 30,
};

const ASPECT_SIZES: Record<
  Exclude<AspectPreset, "original">,
  { width: number; height: number }
> = {
  portrait: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1920, height: 1080 },
};

const ASPECT_RATIO: Record<Exclude<AspectPreset, "original">, number> = {
  portrait: 9 / 16,
  square: 1,
  landscape: 16 / 9,
};

function getAspectRatio(
  aspect: AspectPreset,
  videoWidth: number,
  videoHeight: number,
): number {
  if (aspect === "original") {
    if (videoWidth > 0 && videoHeight > 0) return videoWidth / videoHeight;
    return 9 / 16;
  }
  return ASPECT_RATIO[aspect];
}

function getCanvasSize(
  aspect: AspectPreset,
  videoWidth: number,
  videoHeight: number,
): { width: number; height: number } {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  if (aspect !== "original") {
    const size = ASPECT_SIZES[aspect];
    return { width: even(size.width), height: even(size.height) };
  }
  const w = Math.max(2, Math.round(videoWidth) || 1080);
  const h = Math.max(2, Math.round(videoHeight) || 1920);
  const maxSide = 1080;
  if (w >= h) {
    return {
      width: maxSide,
      height: even((maxSide * h) / w),
    };
  }
  return {
    width: even((maxSide * w) / h),
    height: maxSide,
  };
}

const STABLE_CLIP_IDS = {
  music: "clip-music",
  text: "clip-text",
} as const;

/** Fan new stickers out a little so they don't stack exactly. */
function stickerSpawnPos(count: number): { x: number; y: number } {
  const step = ((count % 5) - 2) * 0.06;
  return { x: 0.5 + step, y: 0.4 + step };
}

type PlayerSlot = 0 | 1;
const otherSlot = (slot: PlayerSlot): PlayerSlot => (slot === 0 ? 1 : 0);

/** iOS needs the "Compatible" representation so HEVC / slo-mo clips open in AVFoundation. */
const IOS_PICKER_COMPAT =
  Platform.OS === "ios"
    ? {
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      }
    : {};

const OVERLAY_POS_MIN = 0.16;
const OVERLAY_POS_MAX = 0.88;

function clampOverlayPos(n: number): number {
  return Math.min(OVERLAY_POS_MAX, Math.max(OVERLAY_POS_MIN, n));
}

/** Native iOS export only accepts clean #RRGGBB — invalid colors can crash. */
function toExportHexColor(input: string | undefined | null): string {
  const raw = String(input || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    const r = raw[1];
    const g = raw[2];
    const b = raw[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{8}$/.test(raw)) {
    return `#${raw.slice(1, 7)}`.toUpperCase();
  }
  const rgba = raw.match(
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i,
  );
  if (rgba) {
    const clampByte = (n: number) =>
      Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${clampByte(+rgba[1])}${clampByte(+rgba[2])}${clampByte(+rgba[3])}`.toUpperCase();
  }
  return "#FFFFFF";
}

function sanitizeOverlayText(text: string): string {
  return text
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .trim();
}

function formatMs(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function fitFrame(
  containerW: number,
  containerH: number,
  ratio: number,
): { width: number; height: number } {
  if (containerW <= 0 || containerH <= 0) {
    return { width: 0, height: 0 };
  }
  const containerRatio = containerW / containerH;
  if (containerRatio > ratio) {
    const height = containerH;
    return { width: height * ratio, height };
  }
  const width = containerW;
  return { width, height: width / ratio };
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: theme.black },
    center: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: moderateWidthScale(24),
      backgroundColor: theme.black,
    },
    centerLabel: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      textAlign: "center",
      marginBottom: moderateHeightScale(16),
    },
    lengthNotice: {
      position: "absolute",
      left: moderateWidthScale(16),
      right: moderateWidthScale(16),
      zIndex: 19,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.orangeBrown,
      backgroundColor: theme.darkGreen,
    },
    lengthNoticeText: {
      flex: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      lineHeight: fontSize.size16,
    },
    topBar: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      zIndex: 20,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: moderateWidthScale(12),
      paddingBottom: moderateHeightScale(10),
    },
    topLeftRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    topBtn: {
      width: widthScale(40),
      height: heightScale(40),
      borderRadius: moderateWidthScale(20),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.borderDark,
    },
    topBtnDisabled: { opacity: 0.35 },
    nextBtn: {
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(20),
      backgroundColor: theme.buttonBack,
      minWidth: widthScale(72),
      alignItems: "center",
    },
    nextText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.buttonText,
    },
    previewArea: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: theme.black,
      alignItems: "center",
      justifyContent: "center",
      zIndex: 1,
    },
    cropFrame: {
      overflow: "hidden",
      backgroundColor: theme.black,
      alignItems: "center",
      justifyContent: "center",
    },
    videoLayer: {
      ...StyleSheet.absoluteFillObject,
    },
    photoLayer: {
      backgroundColor: theme.black,
    },
    playOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      justifyContent: "center",
      zIndex: 2,
    },
    keyboardDismissOverlay: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 5,
    },
    playCircle: {
      width: widthScale(68),
      height: heightScale(68),
      borderRadius: moderateWidthScale(34),
      backgroundColor: theme.borderDark,
      alignItems: "center",
      justifyContent: "center",
    },
    textOverlay: {
      position: "absolute",
      maxWidth: "90%",
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(8),
      zIndex: 10,
    },
    textLayer: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      zIndex: 25,
    },
    textOverlayBg: {
      borderRadius: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(8),
    },
    textOverlayLabel: {
      textAlign: "center",
      textShadowColor: theme.black,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    textOverlayActive: {
      borderWidth: 1,
      borderColor: theme.selectCard,
      borderStyle: "dashed",
      borderRadius: moderateWidthScale(10),
    },
    textHitExpand: {
      minWidth: widthScale(100),
      minHeight: heightScale(52),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(10),
    },
    colorDot: {
      width: widthScale(28),
      height: heightScale(28),
      borderRadius: moderateWidthScale(14),
      borderWidth: 2,
      borderColor: theme.white15,
    },
    colorDotActive: {
      borderColor: theme.selectCard,
      borderWidth: 2.5,
    },
    colorDotNone: {
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.black,
      overflow: "hidden",
    },
    colorDotNoneSlash: {
      position: "absolute",
      width: "120%",
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.red,
      transform: [{ rotate: "-45deg" }],
    },
    timeBadge: {
      position: "absolute",
      bottom: moderateHeightScale(12),
      alignSelf: "center",
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.borderDark,
    },
    timeText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    bottomDock: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 20,
      backgroundColor: theme.borderDark,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.white15,
      paddingTop: moderateHeightScale(4),
    },
    bottomDockKeyboard: {
      backgroundColor: theme.black,
      borderTopWidth: 0,
      paddingTop: moderateHeightScale(2),
    },
    toolRow: {
      flexDirection: "row",
      justifyContent: "space-around",
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(8),
      paddingBottom: moderateHeightScale(4),
    },
    toolBtn: {
      alignItems: "center",
      justifyContent: "center",
      minWidth: widthScale(64),
      paddingVertical: moderateHeightScale(4),
      gap: moderateHeightScale(2),
    },
    toolLabel: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      opacity: 0.7,
    },
    toolLabelActive: {
      opacity: 1,
      color: theme.selectCard,
      fontFamily: fonts.fontBold,
    },
    panel: {
      paddingHorizontal: moderateWidthScale(12),
      paddingTop: moderateHeightScale(6),
      paddingBottom: moderateHeightScale(6),
    },
    panelCompact: {
      paddingBottom: moderateHeightScale(4),
    },
    panelTitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.white,
      marginBottom: moderateHeightScale(4),
    },
    panelHint: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.white,
      opacity: 0.55,
      marginBottom: moderateHeightScale(2),
    },
    label: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      opacity: 0.85,
      marginBottom: moderateHeightScale(2),
    },
    chipRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    chip: {
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(5),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.white15,
    },
    chipActive: {
      backgroundColor: theme.buttonBack,
      borderColor: theme.buttonBack,
    },
    chipText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    chipTextActive: { color: theme.buttonText },
    textStudio: {
      gap: moderateHeightScale(8),
    },
    textColorBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    textModeSeg: {
      flexDirection: "row",
      backgroundColor: theme.black,
      borderRadius: moderateWidthScale(10),
      padding: moderateWidthScale(2),
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.white15,
    },
    textModeBtn: {
      width: widthScale(34),
      height: heightScale(28),
      borderRadius: moderateWidthScale(8),
      alignItems: "center",
      justifyContent: "center",
    },
    textModeBtnActive: {
      backgroundColor: theme.buttonBack,
    },
    textColorTrack: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
      flexWrap: "nowrap",
    },
    textStyleBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(10),
    },
    textSizeSeg: {
      flexDirection: "row",
      backgroundColor: theme.black,
      borderRadius: moderateWidthScale(10),
      padding: moderateWidthScale(2),
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.white15,
    },
    textSizeBtn: {
      width: widthScale(34),
      height: heightScale(28),
      borderRadius: moderateWidthScale(8),
      alignItems: "center",
      justifyContent: "center",
    },
    textSizeBtnActive: {
      backgroundColor: theme.buttonBack,
    },
    textSizeLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.white,
      opacity: 0.7,
    },
    textSizeLabelActive: {
      opacity: 1,
      color: theme.buttonText,
    },
    textFormatRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    textFormatBtn: {
      width: widthScale(36),
      height: heightScale(32),
      borderRadius: moderateWidthScale(8),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.black,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.white15,
    },
    textFormatBtnActive: {
      backgroundColor: theme.buttonBack,
      borderColor: theme.buttonBack,
    },
    textInputTight: {
      marginTop: 0,
      marginBottom: 0,
      paddingVertical: moderateHeightScale(8),
      paddingLeft: moderateWidthScale(12),
      paddingRight: moderateWidthScale(36),
      borderRadius: moderateWidthScale(10),
      fontSize: fontSize.size14,
      borderColor: theme.white15,
      backgroundColor: theme.black,
    },
    textInputWrap: {
      position: "relative",
      justifyContent: "center",
    },
    textInputClear: {
      position: "absolute",
      right: moderateWidthScale(10),
      top: 0,
      bottom: 0,
      justifyContent: "center",
      alignItems: "center",
      zIndex: 2,
    },
    colorDotTight: {
      width: widthScale(18),
      height: heightScale(18),
      borderRadius: moderateWidthScale(9),
      borderWidth: 1.5,
    },
    musicCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(7),
      paddingHorizontal: moderateWidthScale(10),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.white15,
      marginBottom: moderateHeightScale(10),
    },
    musicCardInfo: { flex: 1, minWidth: 0 },
    musicAddCard: {
      paddingVertical: 0,
      paddingHorizontal: 0,
      gap: 0,
      overflow: "hidden",
    },
    musicAddMain: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      minHeight: heightScale(52),
      paddingHorizontal: moderateWidthScale(12),
    },
    musicAddDivider: {
      width: StyleSheet.hairlineWidth,
      alignSelf: "stretch",
      marginVertical: moderateHeightScale(10),
      backgroundColor: theme.white50,
    },
    musicPhoneBtn: {
      minWidth: widthScale(64),
      minHeight: heightScale(52),
      alignItems: "center",
      justifyContent: "center",
      gap: moderateHeightScale(2),
      paddingHorizontal: moderateWidthScale(10),
    },
    musicPhoneText: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontMedium,
      color: theme.white70,
    },
    musicTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    musicCancelText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrown,
    },
    musicCardTitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    musicCardSub: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.white70,
    },
    musicReorderHint: {
      marginTop: -moderateHeightScale(4),
      marginBottom: moderateHeightScale(8),
    },
    musicCoverageWrap: {
      marginTop: moderateHeightScale(14),
    },
    musicTrimWrap: {
      marginBottom: moderateHeightScale(10),
    },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: moderateHeightScale(8),
    },
    input: {
      borderWidth: 1,
      borderColor: theme.white15,
      borderRadius: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.white,
      backgroundColor: theme.borderDark,
    },
    busyOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: "rgba(0, 0, 0, 0.85)",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 30,
    },
    busySpinner: {
      transform: [{ scale: 1.6 }],
    },
    progressText: {
      marginTop: moderateHeightScale(28),
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    progressHint: {
      marginTop: moderateHeightScale(12),
      paddingHorizontal: moderateWidthScale(36),
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      textAlign: "center",
      lineHeight: fontSize.size22,
    },
  });

export default function EditVideoScreen() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();

  const params = useLocalSearchParams<{
    uri?: string;
    mimeType?: string;
    fileName?: string;
    sourceType?: string;
    maxSeconds?: string;
    width?: string;
    height?: string;
    /** "save" → export, save to gallery and hand back to the opener (no publish). */
    mode?: string;
    requestId?: string;
    /** "reel" → save mode for a reel-length clip (template slots): reel wording, not auto reel */
    limitContext?: string;
  }>();

  const isSaveMode = params.mode === "save" && !!params.requestId;

  const paramUri = params.uri ? decodeURIComponent(params.uri) : "";
  const sourceType = (
    params.sourceType === "camera" ? "camera" : "device"
  ) as MediaUploadSourceType;
  const paramMaxSeconds = Number(params.maxSeconds);
  const initialMaxSeconds =
    Number.isFinite(paramMaxSeconds) && paramMaxSeconds > 0
      ? paramMaxSeconds
      : getCachedMediaLimits()?.max_seconds ?? REEL_LIMIT_FALLBACK.max_seconds;

  const [clips, setClips] = useState<EditorClip[]>([]);
  /** Clip open in the trim tool's single-clip view; null = clips overview. */
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  /** Trimmer frames per source file (split clips share one). */
  const [filmstrips, setFilmstrips] = useState<
    Record<string, (string | null)[]>
  >({});
  const [addingClips, setAddingClips] = useState(false);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [maxSeconds, setMaxSeconds] = useState(initialMaxSeconds);
  const [aspect, setAspect] = useState<AspectPreset>("original");
  const [musicTracks, setMusicTracks] = useState<MusicSegment[]>([]);
  /** Song that repeats after the others to fill the reel; null = none. */
  const [musicRepeatId, setMusicRepeatId] = useState<string | null>(null);
  const [selectedMusicId, setSelectedMusicId] = useState<string | null>(null);
  /** Picking a song: "add" = a new one at the end, "replace" = swap the selected one. */
  const [musicPickMode, setMusicPickMode] = useState<"add" | "replace" | null>(
    null,
  );
  const [musicLibraryOpen, setMusicLibraryOpen] = useState(false);
  const selectedMusicIdRef = useRef(selectedMusicId);
  selectedMusicIdRef.current = selectedMusicId;
  const musicPickModeRef = useRef(musicPickMode);
  musicPickModeRef.current = musicPickMode;
  const musicTracksRef = useRef(musicTracks);
  musicTracksRef.current = musicTracks;
  const [overlayText, setOverlayText] = useState("");
  const [overlayX, setOverlayX] = useState(0.5);
  const [overlayY, setOverlayY] = useState(0.45);
  const [overlayColorKey, setOverlayColorKey] =
    useState<OverlayColorKey>("white");
  const [overlaySize, setOverlaySize] = useState<OverlaySize>("M");
  const [overlayBold, setOverlayBold] = useState(true);
  const [overlayItalic, setOverlayItalic] = useState(false);
  const [overlayMono, setOverlayMono] = useState(false);
  const [overlayBgColorKey, setOverlayBgColorKey] =
    useState<OverlayColorKey | null>(null);
  const [stickers, setStickers] = useState<EditorSticker[]>([]);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(
    null,
  );
  const [addingSticker, setAddingSticker] = useState(false);
  const [textColorTarget, setTextColorTarget] =
    useState<TextColorTarget>("text");
  const [draggingText, setDraggingText] = useState(false);
  const [textBoxSize, setTextBoxSize] = useState({ width: 120, height: 36 });
  const [playing, setPlaying] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewTimeMs, setPreviewTimeMs] = useState(0);
  const [activeTool, setActiveTool] = useState<EditorTool>(null);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const [dockHeight, setDockHeight] = useState(0);
  const [history, setHistory] = useState<EditorSnapshot[]>([]);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [savingToGallery, setSavingToGallery] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [activeSlot, setActiveSlot] = useState<PlayerSlot>(0);

  const trimHistoryPushedRef = useRef(false);
  const textHistoryPushedRef = useRef(false);
  const textInputRef = useRef<TextInputType>(null);

  const maxClipMs = Math.max(MIN_CLIP_MS, Math.round(maxSeconds * 1000));
  const totalMs = totalClipsMs(clips);
  const totalMsRef = useRef(totalMs);
  totalMsRef.current = totalMs;
  // Outside the allowed length (e.g. a long recording) — shown on top until it fits
  const lengthOutOfRange =
    clips.length > 0 &&
    (totalMs > maxSeconds * 1000 + 50 ||
      totalMs < MIN_REEL_SECONDS * 1000 - 50);
  // Photos have no sound — mute state only counts videos.
  const videoClipCount = clips.filter((c) => !isImageClip(c)).length;
  const mutedClipCount = clips.filter((c) => c.muted && !isImageClip(c)).length;
  /** "Mute original audio" (Music panel) = every clip's own sound is off. */
  const allClipsMuted = videoClipCount > 0 && mutedClipCount === videoClipCount;
  const editingIndex = clips.findIndex((c) => c.id === editingClipId);
  const editingClip: EditorClip | null =
    editingIndex >= 0 ? clips[editingIndex] : null;
  const selectedSticker =
    stickers.find((s) => s.id === selectedStickerId) ?? null;
  // Trim panel previews only the clip being trimmed; otherwise the whole reel plays.
  const focusIndex =
    activeTool === "trim" && editingClip ? editingIndex : null;

  // ── Preview engine refs (two players → gapless hand-off between clips)
  const clipsRef = useRef(clips);
  clipsRef.current = clips;
  const editingClipIdRef = useRef<string | null>(null);
  editingClipIdRef.current = editingClip?.id ?? null;
  const focusIndexRef = useRef<number | null>(focusIndex);
  focusIndexRef.current = focusIndex;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const activeSlotRef = useRef<PlayerSlot>(0);
  const activeIndexRef = useRef(0);
  const slotUriRef = useRef<(string | null)[]>([null, null]);
  /** Clip loaded in each player — its own mute applies to that player. */
  const slotClipIdRef = useRef<(string | null)[]>([null, null]);
  const preloadRef = useRef<{
    slot: PlayerSlot;
    index: number;
    clipId: string;
  } | null>(null);
  const engineGenRef = useRef(0);
  const engineLoadingRef = useRef(false);
  /** Photo clip on screen (preview players are paused while it shows). */
  const [activeImageUri, setActiveImageUri] = useState<string | null>(null);
  const imageActiveRef = useRef(false);
  /** Ms of the current photo clip already shown. */
  const imageElapsedRef = useRef(0);
  const [addClipOpen, setAddClipOpen] = useState(false);
  const scrubbingRef = useRef(false);
  const filmstripLoadingRef = useRef(new Set<string>());

  const dismissKeyboard = useCallback(() => {
    Keyboard.dismiss();
    textInputRef.current?.blur();
  }, []);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates.height);
    });
    const onHide = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  const setupPlayer = useCallback((p: { loop: boolean; timeUpdateEventInterval: number }) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.1;
  }, []);
  const playerA = useVideoPlayer(null, setupPlayer);
  const playerB = useVideoPlayer(null, setupPlayer);
  const players = useMemo(() => [playerA, playerB] as const, [playerA, playerB]);

  const resolveOverlayColor = useCallback(
    (key: OverlayColorKey) => theme[key] as string,
    [theme],
  );

  const currentSnapshot = useCallback(
    (): EditorSnapshot => ({
      clips,
      stickers,
      aspect,
      musicTracks,
      musicRepeatId,
      overlayText,
      overlayX,
      overlayY,
      overlayColorKey,
      overlayBgColorKey,
      overlaySize,
      overlayBold,
      overlayItalic,
      overlayMono,
    }),
    [
      aspect,
      clips,
      musicRepeatId,
      musicTracks,
      overlayBgColorKey,
      overlayBold,
      overlayColorKey,
      overlayItalic,
      overlayMono,
      overlaySize,
      overlayText,
      overlayX,
      overlayY,
      stickers,
    ],
  );

  /** Push a snapshot taken earlier (e.g. before an async picker resolved). */
  const pushSnapshot = useCallback((snap: EditorSnapshot) => {
    setHistory((prev) => {
      const last = prev[prev.length - 1];
      if (
        last &&
        last.clips === snap.clips &&
        last.stickers === snap.stickers &&
        last.aspect === snap.aspect &&
        last.musicTracks === snap.musicTracks &&
        last.musicRepeatId === snap.musicRepeatId &&
        last.overlayText === snap.overlayText &&
        last.overlayX === snap.overlayX &&
        last.overlayY === snap.overlayY &&
        last.overlayColorKey === snap.overlayColorKey &&
        last.overlayBgColorKey === snap.overlayBgColorKey &&
        last.overlaySize === snap.overlaySize &&
        last.overlayBold === snap.overlayBold &&
        last.overlayItalic === snap.overlayItalic &&
        last.overlayMono === snap.overlayMono
      ) {
        return prev;
      }
      return [...prev.slice(-29), snap];
    });
  }, []);

  const pushHistory = useCallback(() => {
    pushSnapshot(currentSnapshot());
  }, [currentSnapshot, pushSnapshot]);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const next = [...prev];
      const snap = next.pop()!;
      setClips(snap.clips);
      setStickers(snap.stickers);
      setAspect(snap.aspect);
      setMusicTracks(snap.musicTracks);
      setMusicRepeatId(snap.musicRepeatId);
      setOverlayText(snap.overlayText);
      setOverlayX(snap.overlayX);
      setOverlayY(snap.overlayY);
      setOverlayColorKey(snap.overlayColorKey);
      setOverlayBgColorKey(snap.overlayBgColorKey);
      setOverlaySize(snap.overlaySize);
      setOverlayBold(snap.overlayBold);
      setOverlayItalic(snap.overlayItalic);
      setOverlayMono(snap.overlayMono);
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (
      Number.isFinite(paramMaxSeconds) &&
      paramMaxSeconds > 0
    ) {
      setMaxSeconds(paramMaxSeconds);
      return;
    }
    void getMediaLimits()
      .then((limits) => {
        if (!cancelled) setMaxSeconds(limits.max_seconds);
      })
      .catch((error) => {
        Logger.error("Failed to load media limits for editor:", error);
      });
    return () => {
      cancelled = true;
    };
  }, [paramMaxSeconds]);

  const loadThumbnail = useCallback((clip: EditorClip) => {
    void clipThumbnail(clip).then((uri) => {
      if (uri) setThumbs((prev) => ({ ...prev, [clip.id]: uri }));
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!paramUri) {
        setLoadingInfo(false);
        return;
      }
      const clipCap = Math.max(
        MIN_CLIP_MS,
        Math.round(
          (Number.isFinite(paramMaxSeconds) && paramMaxSeconds > 0
            ? paramMaxSeconds
            : getCachedMediaLimits()?.max_seconds ??
              REEL_LIMIT_FALLBACK.max_seconds) * 1000,
        ),
      );
      try {
        const first = await prepareEditorClip({
          uri: paramUri,
          fileName: params.fileName,
          sourceType,
          // Load the whole video so the user picks the part to keep;
          // Next / Save stays blocked until it fits the limit.
          budgetMs: Number.POSITIVE_INFINITY,
        });
        if (cancelled) return;
        clipsRef.current = [first];
        setClips([first]);
        setAspect("original");
        setPreviewReady(true);
        setPlaying(true);
        loadThumbnail(first);
        // Over the limit — open the trimmer on the full original video straight away
        // (normal reel, template slot and auto reel alike); the top notice says
        // what length is needed and Next / Save re-checks it.
        if (clipLengthMs(first) > clipCap) {
          setActiveTool("trim");
          setEditingClipId(first.id);
        }
      } catch (error) {
        Logger.error("prepare video for edit failed:", error);
        if (!cancelled) {
          // Keep "upload as-is" possible even when metadata can't be read.
          const fallback: EditorClip = {
            id: makeClipId("clip"),
            uri: paramUri,
            sourceDurationMs: clipCap,
            trimStartMs: 0,
            trimEndMs: clipCap,
            width: Number(params.width) || 0,
            height: Number(params.height) || 0,
            sourceType,
          };
          clipsRef.current = [fallback];
          setClips([fallback]);
          setPreviewReady(true);
        }
        showBanner(t("error"), t("failedToLoadVideoForEdit"), "error", 3000);
      } finally {
        if (!cancelled) setLoadingInfo(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramUri, params.fileName, paramMaxSeconds, showBanner, t]);

  // ── Preview engine ────────────────────────────────────────────────
  // expo-video plays one source per player, so clips are previewed back
  // to back on two players: the inactive one is preloaded + seeked to the
  // next clip's trim start, then the views swap at the boundary. Export is
  // a single native composition (expo-media-edit), so it has no seams.

  const ensureSlotSource = useCallback(
    async (slot: PlayerSlot, uri: string) => {
      if (slotUriRef.current[slot] === uri) return;
      slotUriRef.current[slot] = uri;
      try {
        await players[slot].replaceAsync(uri);
      } catch (error) {
        slotUriRef.current[slot] = null;
        throw error;
      }
    },
    [players],
  );

  const preloadNext = useCallback(
    async (gen: number) => {
      const list = clipsRef.current;
      if (focusIndexRef.current != null || list.length < 2) return;
      const nextIndex = (activeIndexRef.current + 1) % list.length;
      const clip = list[nextIndex];
      // Photos don't use a player — nothing to preload.
      if (!clip || isImageClip(clip)) return;
      const slot = otherSlot(activeSlotRef.current);
      try {
        players[slot].pause();
        await ensureSlotSource(slot, clip.uri);
        if (gen !== engineGenRef.current) return;
        players[slot].pause();
        players[slot].currentTime = clipPlayRange(clip).startMs / 1000;
        players[slot].muted = !!clip.muted;
        slotClipIdRef.current[slot] = clip.id;
        preloadRef.current = { slot, index: nextIndex, clipId: clip.id };
      } catch (error) {
        Logger.error("Preload next clip failed:", error);
      }
    },
    [ensureSlotSource, players],
  );

  const startAt = useCallback(
    async (index: number) => {
      const gen = ++engineGenRef.current;
      preloadRef.current = null;
      const list = clipsRef.current;
      const clip = list[index];
      if (!clip) return;
      const slot = activeSlotRef.current;
      const p = players[slot];
      if (isImageClip(clip)) {
        try {
          players.forEach((pl) => pl.pause());
        } catch {}
        activeIndexRef.current = index;
        imageActiveRef.current = true;
        imageElapsedRef.current = 0;
        setActiveImageUri(clip.uri);
        engineLoadingRef.current = false;
        setPreviewTimeMs(
          focusIndexRef.current != null ? 0 : clipOffsetMs(list, index),
        );
        void preloadNext(gen);
        return;
      }
      imageActiveRef.current = false;
      setActiveImageUri(null);
      engineLoadingRef.current = true;
      try {
        players[otherSlot(slot)].pause();
        await ensureSlotSource(slot, clip.uri);
        if (gen !== engineGenRef.current) return;
        activeIndexRef.current = index;
        p.currentTime = clipPlayRange(clip).startMs / 1000;
        p.muted = !!clip.muted;
        slotClipIdRef.current[slot] = clip.id;
        if (playingRef.current) p.play();
        else p.pause();
        setPreviewTimeMs(
          focusIndexRef.current != null ? 0 : clipOffsetMs(list, index),
        );
      } catch (error) {
        Logger.error("Preview clip load failed:", error);
        return;
      } finally {
        if (gen === engineGenRef.current) engineLoadingRef.current = false;
      }
      void preloadNext(gen);
    },
    [ensureSlotSource, players, preloadNext],
  );

  const advance = useCallback(() => {
    const list = clipsRef.current;
    const slot = activeSlotRef.current;
    const focus = focusIndexRef.current;
    const idx = activeIndexRef.current;

    if (focus != null || list.length < 2) {
      const clip = list[focus ?? idx] ?? list[0];
      if (!clip) return;
      if (isImageClip(clip)) {
        imageElapsedRef.current = 0;
        setPreviewTimeMs(0);
        return;
      }
      try {
        players[slot].currentTime = clipPlayRange(clip).startMs / 1000;
        if (playingRef.current) players[slot].play();
      } catch {}
      setPreviewTimeMs(0);
      return;
    }

    const nextIndex = (idx + 1) % list.length;
    const pre = preloadRef.current;
    if (
      pre &&
      pre.index === nextIndex &&
      pre.slot !== slot &&
      list[nextIndex]?.id === pre.clipId
    ) {
      const gen = ++engineGenRef.current;
      preloadRef.current = null;
      activeSlotRef.current = pre.slot;
      activeIndexRef.current = nextIndex;
      imageActiveRef.current = false;
      setActiveImageUri(null);
      setActiveSlot(pre.slot);
      try {
        if (playingRef.current) players[pre.slot].play();
        players[slot].pause();
      } catch {}
      setPreviewTimeMs(clipOffsetMs(list, nextIndex));
      void preloadNext(gen);
      return;
    }

    // Next clip not ready yet — fall back to loading it on the active player.
    try {
      players[slot].pause();
    } catch {}
    void startAt(nextIndex);
  }, [players, preloadNext, startAt]);

  useEffect(() => {
    const subs = players.flatMap((p, i) => {
      const slot = i as PlayerSlot;
      return [
        p.addListener("timeUpdate", ({ currentTime }) => {
          if (
            slot !== activeSlotRef.current ||
            engineLoadingRef.current ||
            scrubbingRef.current ||
            imageActiveRef.current
          ) {
            return;
          }
          const list = clipsRef.current;
          const idx = activeIndexRef.current;
          const clip = list[idx];
          if (!clip) return;
          const ms = Math.max(0, currentTime * 1000);
          const range = clipPlayRange(clip);
          if (ms >= range.endMs - 40) {
            advance();
            return;
          }
          if (ms < range.startMs - 40) {
            try {
              p.currentTime = range.startMs / 1000;
            } catch {}
            return;
          }
          // Hop over parts removed with Cut (export leaves them out exactly)
          const resumeAt = skipCutAt(clip, ms, 60);
          if (resumeAt != null) {
            try {
              p.currentTime = resumeAt / 1000;
            } catch {}
            return;
          }
          const local = sourceToPlayMs(clip, ms);
          setPreviewTimeMs(
            focusIndexRef.current != null
              ? local
              : clipOffsetMs(list, idx) + local,
          );
        }),
        p.addListener("playToEnd", () => {
          if (
            slot !== activeSlotRef.current ||
            engineLoadingRef.current ||
            imageActiveRef.current
          ) {
            return;
          }
          advance();
        }),
      ];
    });
    return () => subs.forEach((s) => s.remove());
  }, [advance, players]);

  // Per-clip mute changed → re-apply to whatever each player holds.
  const mutedKey = clips.map((c) => (c.muted ? 1 : 0)).join("");
  useEffect(() => {
    try {
      players.forEach((p, slot) => {
        const id = slotClipIdRef.current[slot];
        const clip = clipsRef.current.find((c) => c.id === id);
        p.muted = !!clip?.muted;
      });
    } catch {}
  }, [mutedKey, players]);

  // Play / pause
  useEffect(() => {
    try {
      players[otherSlot(activeSlot)].pause();
      if (activeImageUri) {
        players[activeSlot].pause();
      } else if (playing && !engineLoadingRef.current) {
        players[activeSlot].play();
      } else if (!playing) {
        players[activeSlot].pause();
      }
    } catch {}
  }, [activeImageUri, activeSlot, players, playing]);

  // Photo clip clock: no player drives time, so tick the playhead here.
  useEffect(() => {
    if (!activeImageUri || !playing) return;
    let last = Date.now();
    const id = setInterval(() => {
      if (scrubbingRef.current || !imageActiveRef.current) return;
      const now = Date.now();
      imageElapsedRef.current += now - last;
      last = now;
      const list = clipsRef.current;
      const idx = activeIndexRef.current;
      const clip = list[idx];
      if (!clip || !isImageClip(clip)) return;
      const elapsed = imageElapsedRef.current;
      if (elapsed >= clipLengthMs(clip)) {
        advance();
        return;
      }
      setPreviewTimeMs(
        focusIndexRef.current != null ? elapsed : clipOffsetMs(list, idx) + elapsed,
      );
    }, 100);
    return () => clearInterval(id);
  }, [activeImageUri, advance, playing]);

  // (Re)start playback when the clip list / trims / focus change.
  const clipsKey = clips
    .map(
      (c) =>
        `${c.id}:${c.uri}:${c.trimStartMs}:${c.trimEndMs}:` +
        activeCuts(c)
          .map((cut) => `${cut.startMs}-${cut.endMs}`)
          .join(","),
    )
    .join("|");
  useEffect(() => {
    if (!previewReady || scrubbingRef.current) return;
    if (clipsRef.current.length === 0) return;
    // Single-clip view loops that clip; the overview plays the reel from the top.
    void startAt(focusIndex ?? 0);
  }, [clipsKey, focusIndex, previewReady, startAt]);

  const scrubTo = useCallback(
    (ms: number) => {
      try {
        players[activeSlotRef.current].currentTime = Math.max(0, ms) / 1000;
      } catch {}
    },
    [players],
  );

  /**
   * Move one trim handle of the selected clip. No length limit here —
   * Next / Save checks the final reel and says what to fix.
   */
  const updateSelectedTrim = useCallback(
    (edge: "start" | "end", value: number) => {
      const list = clipsRef.current;
      const idx = list.findIndex((c) => c.id === editingClipIdRef.current);
      const clip = list[idx];
      if (!clip) return;
      let next: EditorClip;
      if (edge === "start") {
        const start = Math.round(
          Math.min(
            Math.max(value, 0),
            Math.max(0, clip.trimEndMs - MIN_CLIP_MS),
          ),
        );
        if (start === clip.trimStartMs) return;
        next = { ...clip, trimStartMs: start };
        scrubTo(start);
      } else {
        const end = Math.round(
          Math.max(
            Math.min(value, clip.sourceDurationMs),
            Math.min(clip.sourceDurationMs, clip.trimStartMs + MIN_CLIP_MS),
          ),
        );
        if (end === clip.trimEndMs) return;
        next = { ...clip, trimEndMs: end };
        scrubTo(Math.max(clip.trimStartMs, end - 60));
      }
      // Don't let the window close in on a cut so nothing is left to play
      if (clipLengthMs(next) < MIN_CLIP_MS) return;
      const updated = [...list];
      updated[idx] = next;
      clipsRef.current = updated;
      setClips(updated);
    },
    [scrubTo],
  );

  /** Mute / unmute one clip's own sound (Instagram per-clip mute). */
  const toggleClipMuted = useCallback(
    (id: string) => {
      const list = clipsRef.current;
      const idx = list.findIndex((c) => c.id === id);
      if (idx < 0) return;
      pushHistory();
      const updated = [...list];
      updated[idx] = { ...list[idx], muted: !list[idx].muted };
      clipsRef.current = updated;
      setClips(updated);
    },
    [pushHistory],
  );

  /** Music panel switch: mute / unmute every clip at once. */
  const setAllClipsMuted = useCallback(
    (muted: boolean) => {
      pushHistory();
      const updated = clipsRef.current.map((c) => ({ ...c, muted }));
      clipsRef.current = updated;
      setClips(updated);
    },
    [pushHistory],
  );

  /** Slide the selected clip's trim window (bounds come in SOURCE ms). */
  const moveSelectedTrim = useCallback(
    (startMs: number, endMs: number) => {
      const list = clipsRef.current;
      const idx = list.findIndex((c) => c.id === editingClipIdRef.current);
      const clip = list[idx];
      if (!clip) return;
      const start = Math.round(Math.max(0, startMs));
      const end = Math.round(Math.min(clip.sourceDurationMs, endMs));
      if (start === clip.trimStartMs && end === clip.trimEndMs) return;
      const moved = { ...clip, trimStartMs: start, trimEndMs: end };
      if (clipLengthMs(moved) < MIN_CLIP_MS) return;
      const updated = [...list];
      updated[idx] = moved;
      clipsRef.current = updated;
      setClips(updated);
      scrubTo(start);
    },
    [scrubTo],
  );

  const onTrimSlideStart = useCallback(() => {
    dismissKeyboard();
    if (!trimHistoryPushedRef.current) {
      pushHistory();
      trimHistoryPushedRef.current = true;
    }
    scrubbingRef.current = true;
    setPlaying(false);
  }, [dismissKeyboard, pushHistory]);

  const onTrimSlideComplete = useCallback(() => {
    trimHistoryPushedRef.current = false;
    scrubbingRef.current = false;
    playingRef.current = true;
    setPlaying(true);
    void startAt(focusIndexRef.current ?? 0);
  }, [startAt]);

  // Playhead in SOURCE ms of the clip open in the single-clip view.
  const playheadSourceMs =
    editingClip && focusIndex != null
      ? playToSourceMs(editingClip, previewTimeMs)
      : null;

  const onScrubBegin = useCallback(() => {
    dismissKeyboard();
    scrubbingRef.current = true;
    setPlaying(false);
  }, [dismissKeyboard]);

  const onScrub = useCallback(
    (ms: number) => {
      const clip = clipsRef.current.find(
        (c) => c.id === editingClipIdRef.current,
      );
      if (!clip) return;
      scrubTo(ms);
      setPreviewTimeMs(sourceToPlayMs(clip, ms));
    },
    [scrubTo],
  );

  // Stay paused on the scrubbed frame (Instagram-style) so Split lands there.
  const onScrubEnd = useCallback(() => {
    scrubbingRef.current = false;
  }, []);

  const splitSelectedClip = useCallback(
    (id: string) => {
      const list = clipsRef.current;
      const index = list.findIndex((c) => c.id === id);
      const clip = list[index];
      if (!clip || playheadSourceMs == null) return;
      if (list.length >= MAX_EDITOR_CLIPS) {
        showBanner(
          t("trimVideo"),
          t("clipsLimitReached", { max: MAX_EDITOR_CLIPS }),
          "warning",
          3000,
        );
        return;
      }
      const parts = splitClip(clip, playheadSourceMs);
      if (!parts) {
        // Playhead too close to an edge — say how to fix it instead of a dead button.
        showBanner(t("splitClip"), t("splitClipHint"), "info", 3500);
        return;
      }
      pushHistory();
      const next = [...list];
      next.splice(index, 1, ...parts);
      clipsRef.current = next;
      setClips(next);
      loadThumbnail(parts[1]);
      // Back to the overview so both halves are visible as separate clips.
      setEditingClipId(null);
      showBanner(t("splitClip"), t("clipSplitDone"), "success", 2500);
    },
    [loadThumbnail, playheadSourceMs, pushHistory, showBanner, t],
  );

  /** Clip editor "Reset": the whole clip again (trim + removed parts undone). */
  const resetClip = useCallback(
    (id: string) => {
      const list = clipsRef.current;
      const index = list.findIndex((c) => c.id === id);
      const clip = list[index];
      if (!clip || isImageClip(clip)) return;
      pushHistory();
      const updated = [...list];
      updated[index] = {
        ...clip,
        trimStartMs: 0,
        trimEndMs: clip.sourceDurationMs,
        cuts: undefined,
      };
      clipsRef.current = updated;
      setClips(updated);
    },
    [pushHistory],
  );

  // Load trimmer frames for the open clip's file (once per file).
  const selectedUri = editingClip?.uri;
  const selectedSourceMs = editingClip?.sourceDurationMs ?? 0;
  const selectedIsImage = !!editingClip && isImageClip(editingClip);
  useEffect(() => {
    if (activeTool !== "trim" || !selectedUri || exporting) return;
    if (selectedIsImage) return;
    if (filmstrips[selectedUri] || filmstripLoadingRef.current.has(selectedUri)) {
      return;
    }
    filmstripLoadingRef.current.add(selectedUri);
    void sourceFilmstrip(selectedUri, selectedSourceMs)
      .then((frames) => {
        setFilmstrips((prev) => ({ ...prev, [selectedUri]: frames }));
      })
      .finally(() => {
        filmstripLoadingRef.current.delete(selectedUri);
      });
  }, [activeTool, exporting, filmstrips, selectedIsImage, selectedSourceMs, selectedUri]);

  // ── Background music: songs back to back over the reel ─────────────
  const musicSchedule = useMemo(
    () => buildMusicSchedule(musicTracks, totalMs, musicRepeatId),
    [musicRepeatId, musicTracks, totalMs],
  );
  const musicPartsMs = useMemo(
    () => musicPartsTotalMs(musicTracks, totalMs),
    [musicTracks, totalMs],
  );
  const selectedMusicIndex = Math.max(
    0,
    musicTracks.findIndex((m) => m.id === selectedMusicId),
  );
  const selectedMusic: MusicSegment | null = musicTracks[selectedMusicIndex] ?? null;
  // Selected song gone (undo / delete) → select the first one again.
  useEffect(() => {
    if (musicTracks.length === 0) {
      if (selectedMusicId) setSelectedMusicId(null);
    } else if (!musicTracks.some((m) => m.id === selectedMusicId)) {
      setSelectedMusicId(musicTracks[0].id);
    }
  }, [musicTracks, selectedMusicId]);
  // Reel playhead (single-clip view → that clip's place in the reel)
  const reelPlayheadMs =
    focusIndex != null ? clipOffsetMs(clips, focusIndex) + previewTimeMs : previewTimeMs;

  const musicSoundsRef = useRef<Map<string, Audio.Sound>>(new Map());
  const musicScheduleRef = useRef<MusicSlot[]>(musicSchedule);
  musicScheduleRef.current = musicSchedule;
  const activeMusicSlotRef = useRef<MusicSlot | null>(null);
  const reelPlayheadRef = useRef(reelPlayheadMs);
  reelPlayheadRef.current = reelPlayheadMs;

  /** Bumped on every music sync; an older sync that finishes late must not play. */
  const musicSyncGenRef = useRef(0);

  /** Play the song part that belongs at `reelMs`; every other song is paused. */
  const syncMusic = useCallback(async (reelMs: number, force: boolean) => {
    const slot = musicSlotAt(musicScheduleRef.current, reelMs);
    const prev = activeMusicSlotRef.current;
    if (!force && slot?.key === prev?.key) return;
    const gen = ++musicSyncGenRef.current;
    activeMusicSlotRef.current = slot;
    const sounds = musicSoundsRef.current;
    const pauseOthers = () =>
      Promise.all(
        [...sounds].map(([id, snd]) =>
          id === slot?.segId ? null : snd.pauseAsync().catch(() => {}),
        ),
      );
    await pauseOthers();
    if (gen !== musicSyncGenRef.current || !slot) return;
    const snd = sounds.get(slot.segId);
    if (!snd) return;
    try {
      await snd.setVolumeAsync(slot.volume);
      await snd.setPositionAsync(slot.srcStart + Math.max(0, reelMs - slot.at));
      if (gen !== musicSyncGenRef.current) return;
      if (!playingRef.current) {
        await snd.pauseAsync();
        return;
      }
      await snd.playAsync();
      if (gen !== musicSyncGenRef.current) {
        // A newer sync took over while this one started — stop unless it's the same song.
        if (activeMusicSlotRef.current?.segId !== slot.segId) await snd.pauseAsync();
        return;
      }
      // Belt and braces: anything a late call started gets stopped here.
      await pauseOthers();
    } catch {}
  }, []);

  // One preview sound per song; load new ones, unload removed ones.
  const musicFilesKey = musicTracks.map((m) => `${m.id}:${m.uri}`).join("|");
  useEffect(() => {
    let cancelled = false;
    const sounds = musicSoundsRef.current;
    const wanted = new Map(musicTracks.map((m) => [m.id, m.uri]));
    for (const [id, snd] of sounds) {
      if (!wanted.has(id)) {
        sounds.delete(id);
        snd.unloadAsync().catch(() => {});
      }
    }
    (async () => {
      try {
        await Audio.setAudioModeAsync({
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
        });
      } catch {}
      for (const [id, uri] of wanted) {
        if (sounds.has(id)) continue;
        try {
          const { sound } = await Audio.Sound.createAsync(
            { uri },
            { shouldPlay: false, isLooping: false },
          );
          if (cancelled || !wanted.has(id)) {
            await sound.unloadAsync();
            continue;
          }
          sounds.set(id, sound);
        } catch (error) {
          Logger.error("Music preview failed:", error);
        }
      }
      if (!cancelled) void syncMusic(reelPlayheadRef.current, true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musicFilesKey, syncMusic]);

  useEffect(
    () => () => {
      for (const snd of musicSoundsRef.current.values()) {
        snd.unloadAsync().catch(() => {});
      }
      musicSoundsRef.current.clear();
    },
    [],
  );

  // Follow the playhead: switch songs at their boundaries, re-seek when it jumps back.
  const lastReelPlayheadRef = useRef(reelPlayheadMs);
  useEffect(() => {
    const last = lastReelPlayheadRef.current;
    lastReelPlayheadRef.current = reelPlayheadMs;
    void syncMusic(reelPlayheadMs, reelPlayheadMs < last - 800);
  }, [reelPlayheadMs, syncMusic]);

  /** Move the reel preview to `reelMs` and play from there (overview only). */
  const seekReelTo = useCallback(
    async (reelMs: number) => {
      if (focusIndexRef.current != null) return;
      const list = clipsRef.current;
      let offset = 0;
      let idx = list.length - 1;
      for (let i = 0; i < list.length; i++) {
        const len = clipLengthMs(list[i]);
        if (reelMs < offset + len) {
          idx = i;
          break;
        }
        offset += len;
      }
      const clip = list[idx];
      if (!clip) return;
      const local = Math.max(0, reelMs - offset);
      playingRef.current = true;
      setPlaying(true);
      await startAt(idx);
      if (isImageClip(clip)) {
        imageElapsedRef.current = local;
      } else {
        try {
          players[activeSlotRef.current].currentTime =
            playToSourceMs(clip, local) / 1000;
        } catch {}
      }
      setPreviewTimeMs(offset + local);
      void syncMusic(offset + local, true);
    },
    [players, startAt, syncMusic],
  );

  /** Tap a song (chip or bar block): select it and play from where it starts. */
  const selectMusicSong = useCallback(
    (id: string) => {
      setSelectedMusicId(id);
      const slot = musicScheduleRef.current.find((m) => m.segId === id && !m.repeat);
      if (slot) void seekReelTo(slot.at);
    },
    [seekReelTo],
  );

  // Parts / order / volume / Repeat changed, or play ↔ pause → re-apply.
  const musicScheduleKey = musicSchedule
    .map((m) => `${m.key}@${m.at}+${m.len}:${m.srcStart}:${m.volume}`)
    .join("|");
  useEffect(() => {
    void syncMusic(reelPlayheadRef.current, true);
  }, [musicScheduleKey, playing, syncMusic]);

  const firstClip = clips[0];
  const videoSize = useMemo(
    () => ({
      width: firstClip?.width ?? 0,
      height: firstClip?.height ?? 0,
    }),
    [firstClip?.height, firstClip?.width],
  );

  const canvasSize = useMemo(
    () => getCanvasSize(aspect, videoSize.width, videoSize.height),
    [aspect, videoSize.height, videoSize.width],
  );

  const project: Project | null = useMemo(() => {
    if (clips.length === 0) return null;
    const videoClips = buildVideoTrackClips(clips);
    const reelDuration =
      videoClips[videoClips.length - 1]?.timelineRange.endMs ?? 0;
    if (reelDuration <= 0) return null;
    const tracks: Project["tracks"] = [
      {
        kind: "video",
        id: "v",
        clips: videoClips,
      },
    ];

    if (musicSchedule.length > 0) {
      // Every song part at its own place on the reel (repeats included).
      tracks.push({
        kind: "audio",
        id: "a",
        clips: musicSchedule.map((slot, i) => ({
          id: i === 0 ? STABLE_CLIP_IDS.music : `${STABLE_CLIP_IDS.music}-${i}`,
          sourceUri: slot.uri,
          sourceRange: { startMs: slot.srcStart, endMs: slot.srcStart + slot.len },
          timelineRange: { startMs: slot.at, endMs: slot.at + slot.len },
          volume: slot.volume,
          trimToVideo: true,
        })),
      });
    }

    // Order = z-order on export: stickers first, caption on top (same as preview).
    const overlayItems: OverlayClip[] = stickers.map((s) =>
      stickerToOverlay(s, canvasSize),
    );

    if (overlayText.trim()) {
      const exportText = sanitizeOverlayText(overlayText);
      if (exportText) {
        const hasBg = !!overlayBgColorKey;
        overlayItems.push({
          id: STABLE_CLIP_IDS.text,
          kind: "text",
          content: exportText,
          x: overlayX,
          y: overlayY,
          anchor: "center",
          textAlign: "center",
          paddingX: hasBg ? 18 : 10,
          paddingY: hasBg ? 10 : 6,
          fontSize: OVERLAY_EXPORT_FONT[overlaySize],
          color: toExportHexColor(resolveOverlayColor(overlayColorKey)),
          fontWeight: overlayBold ? "bold" : "normal",
          fontStyle: overlayItalic ? "italic" : "normal",
          fontFamily: overlayMono ? "monospace" : "system",
          ...(hasBg
            ? {
                backgroundColor: toExportHexColor(
                  resolveOverlayColor(overlayBgColorKey),
                ),
                cornerRadius: 12,
              }
            : {}),
          // Avoid CATextLayer shadow + masksToBounds combo — crashes some iOS builds
        });
      }
    }

    if (overlayItems.length > 0) {
      tracks.push({ kind: "overlay", id: "o", items: overlayItems });
    }

    return createProject({
      id: "freshpass-edit-session",
      canvasSize,
      // Explicit fps avoids undefined → native 0 timescale black exports.
      fps: 30,
      tracks,
    });
  }, [
    canvasSize,
    clips,
    musicSchedule,
    overlayBgColorKey,
    overlayBold,
    overlayColorKey,
    overlayItalic,
    overlayMono,
    overlaySize,
    overlayText,
    overlayX,
    overlayY,
    resolveOverlayColor,
    stickers,
  ]);

  /** Put a picked song in: append ("add") or swap the selected one ("replace"). */
  const placeMusic = useCallback(
    async (input: { uri: string; name: string; credit: string | null }) => {
      const durationMs = await probeAudioDurationMs(input.uri);
      const seg = newMusicSegment({ ...input, durationMs });
      pushHistory();
      // First song repeats by default (fills a long reel); a replaced
      // repeating song hands the repeat to its replacement.
      const replacing =
        musicPickModeRef.current === "replace" &&
        musicTracksRef.current.some((m) => m.id === selectedMusicIdRef.current);
      setMusicRepeatId((cur) => {
        if (musicTracksRef.current.length === 0) return seg.id;
        if (replacing && cur === selectedMusicIdRef.current) return seg.id;
        return cur;
      });
      setMusicTracks((list) => {
        const sel = list.findIndex((m) => m.id === selectedMusicIdRef.current);
        if (musicPickModeRef.current === "replace" && sel >= 0) {
          const next = [...list];
          next[sel] = { ...seg, volume: list[sel].volume };
          return next;
        }
        // Earlier songs already fill the reel → shorten the last one to make room.
        const next = [...list];
        const total = musicPartsTotalMs(next, totalMsRef.current);
        const lastIdx = next.length - 1;
        if (lastIdx >= 0 && total >= totalMsRef.current - MIN_MUSIC_PART_MS) {
          const offsets = musicSegmentOffsets(next, totalMsRef.current);
          const lastPart = segmentPart(
            next[lastIdx],
            totalMsRef.current - offsets[lastIdx],
          );
          const keep = Math.max(MIN_MUSIC_PART_MS, Math.round(lastPart.len / 2));
          next[lastIdx] = { ...next[lastIdx], startMs: lastPart.start, endMs: lastPart.start + keep };
        }
        return [...next, seg];
      });
      setSelectedMusicId(seg.id);
      setMusicPickMode(null);
      setPlaying(true);
    },
    [pushHistory],
  );

  const pickMusic = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["audio/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const localMusic = await ensureLocalMediaFileUri(
        asset.uri,
        (asset.name || "music.mp3").split(".").pop() || "mp3",
      );
      await placeMusic({
        uri: localMusic,
        name: asset.name || t("backgroundMusic"),
        credit: null,
      });
    } catch (error) {
      Logger.error("Music pick failed:", error);
      showBanner(t("error"), t("failedToSelectMusic"), "error", 2500);
    }
  }, [placeMusic, showBanner, t]);

  /** Free library pick. Copies into cache so removing the download later can't break export. */
  const applyLibraryTrack = useCallback(
    async (track: DownloadedTrack) => {
      setMusicLibraryOpen(false);
      try {
        const cacheDir = FileSystem.cacheDirectory;
        if (!cacheDir) throw new Error("Cache directory unavailable");
        const dest = `${cacheDir}media-edit-music-${Date.now()}.mp3`;
        await FileSystem.copyAsync({ from: track.localUri, to: dest });
        await placeMusic({
          uri: dest,
          name: `${track.title} · ${track.artist}`,
          credit: trackCredit(track),
        });
      } catch (error) {
        Logger.error("Library music apply failed:", error);
        showBanner(t("error"), t("failedToSelectMusic"), "error", 2500);
      }
    },
    [placeMusic, showBanner, t],
  );

  /** Pauses the editor preview so the library's track preview isn't mixed with it. */
  const openMusicLibrary = useCallback(() => {
    setPlaying(false);
    setMusicLibraryOpen(true);
  }, []);

  const removeSelectedMusic = useCallback(() => {
    const id = selectedMusicIdRef.current;
    pushHistory();
    setMusicTracks((list) => {
      const idx = list.findIndex((m) => m.id === id);
      if (idx < 0) return list;
      const next = list.filter((m) => m.id !== id);
      setMusicRepeatId((cur) => (cur === id ? null : cur));
      setSelectedMusicId(next[Math.max(0, idx - 1)]?.id ?? null);
      return next;
    });
    setMusicPickMode(null);
  }, [pushHistory]);

  /** Drag-and-drop on the song chips: new play order. */
  const reorderMusic = useCallback(
    (orderedIds: string[]) => {
      pushHistory();
      setMusicTracks((list) => {
        const byId = new Map(list.map((m) => [m.id, m]));
        const next = orderedIds
          .map((id) => byId.get(id))
          .filter((m): m is MusicSegment => !!m);
        return next.length === list.length ? next : list;
      });
    },
    [pushHistory],
  );

  /** Change the selected song's part / volume (no history — callers push it). */
  const updateSelectedMusic = useCallback((patch: Partial<MusicSegment>) => {
    const id = selectedMusicIdRef.current;
    setMusicTracks((list) =>
      list.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    );
  }, []);

  // ── Clips: add (gallery / camera), reorder, remove ────────────────

  /**
   * Returns a reason the user can't add another clip, or null. Length is NOT
   * checked here — add freely; Save / Next checks the final reel.
   */
  const clipAddBlocker = useCallback((): string | null => {
    if (clipsRef.current.length >= MAX_EDITOR_CLIPS) {
      return t("clipsLimitReached", { max: MAX_EDITOR_CLIPS });
    }
    return null;
  }, [t]);

  const appendClips = useCallback(
    async (
      assets: ImagePicker.ImagePickerAsset[],
      type: MediaUploadSourceType,
      snap: EditorSnapshot,
    ) => {
      setAddingClips(true);
      const added: EditorClip[] = [];
      let failed = 0;
      // Original audio muted for every clip → new clips come in muted too
      const inheritMute =
        clipsRef.current.length > 0 && clipsRef.current.every((c) => c.muted);
      for (const asset of assets) {
        if (!asset.uri) continue;
        if (clipsRef.current.length + added.length >= MAX_EDITOR_CLIPS) break;
        try {
          const isPhoto = asset.type === "image";
          // Whole videos / default photo length — the user trims afterwards.
          const clip = isPhoto
            ? await prepareImageClip({
                uri: asset.uri,
                width: asset.width,
                height: asset.height,
                sourceType: type,
                budgetMs: Number.POSITIVE_INFINITY,
              })
            : await prepareEditorClip({
                uri: asset.uri,
                fileName: asset.fileName,
                sourceType: type,
                budgetMs: Number.POSITIVE_INFINITY,
              });
          added.push(inheritMute ? { ...clip, muted: true } : clip);
        } catch (error) {
          Logger.error("Add clip failed:", error);
          failed += 1;
        }
      }
      setAddingClips(false);

      if (added.length > 0) {
        pushSnapshot(snap);
        const next = [...clipsRef.current, ...added];
        clipsRef.current = next;
        setClips(next);
        added.forEach(loadThumbnail);
      }

      if (failed > 0) {
        showBanner(t("error"), t("failedToAddClip"), "error", 3000);
      }
    },
    [loadThumbnail, pushSnapshot, showBanner, t],
  );

  const addClipsFromGallery = useCallback(async () => {
    dismissKeyboard();
    const blocked = clipAddBlocker();
    if (blocked) {
      showBanner(t("trimVideo"), blocked, "warning", 3500);
      return;
    }
    const hasPermission = await handleMediaLibraryPermission();
    if (!hasPermission) return;
    const snap = currentSnapshot();
    setPlaying(false);
    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ["videos", "images"],
        allowsMultipleSelection: true,
        orderedSelection: true,
        selectionLimit: Math.max(1, MAX_EDITOR_CLIPS - clipsRef.current.length),
        quality: 1,
        ...IOS_PICKER_COMPAT,
      });
      if (!result.canceled && result.assets?.length) {
        await appendClips(result.assets, "device", snap);
      }
    } catch (error) {
      Logger.error("Pick clips failed:", error);
      showBanner(t("error"), t("failedToSelectMedia"), "error", 3000);
    } finally {
      setPlaying(true);
    }
  }, [
    appendClips,
    clipAddBlocker,
    currentSnapshot,
    dismissKeyboard,
    showBanner,
    t,
  ]);

  const addClipFromCamera = useCallback(async (mode: "video" | "photo" = "video") => {
    dismissKeyboard();
    const blocked = clipAddBlocker();
    if (blocked) {
      showBanner(t("trimVideo"), blocked, "warning", 3500);
      return;
    }
    const hasPermission = await handleCameraPermission();
    if (!hasPermission) return;
    const snap = currentSnapshot();
    setPlaying(false);
    try {
      const result = await launchCameraAsync(
        mode === "photo"
          ? { mediaTypes: ["images"], quality: 1, ...IOS_PICKER_COMPAT }
          : {
              mediaTypes: ["videos"],
              quality: 1,
              videoMaxDuration: Math.max(1, Math.floor(maxSeconds)),
              ...IOS_PICKER_COMPAT,
            },
      );
      if (!result.canceled && result.assets?.[0]) {
        await appendClips([result.assets[0]], "camera", snap);
      }
    } catch (error) {
      Logger.error("Record clip failed:", error);
      showBanner(t("error"), t("failedToRecordVideo"), "error", 3000);
    } finally {
      setPlaying(true);
    }
  }, [
    appendClips,
    clipAddBlocker,
    currentSnapshot,
    dismissKeyboard,
    maxSeconds,
    showBanner,
    t,
  ]);

  const moveClip = useCallback(
    (id: string, direction: -1 | 1) => {
      const list = clipsRef.current;
      const from = list.findIndex((c) => c.id === id);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= list.length) return;
      pushHistory();
      const next = [...list];
      [next[from], next[to]] = [next[to], next[from]];
      setClips(next);
    },
    [pushHistory],
  );

  const removeClip = useCallback(
    (id: string) => {
      const list = clipsRef.current;
      if (list.length <= 1) return;
      const index = list.findIndex((c) => c.id === id);
      if (index < 0) return;
      pushHistory();
      setClips(list.filter((c) => c.id !== id));
      if (editingClipIdRef.current === id) setEditingClipId(null);
    },
    [pushHistory],
  );

  /** Drag-to-reorder result from the clips overview. */
  const reorderClips = useCallback(
    (orderedIds: string[]) => {
      const list = clipsRef.current;
      const byId = new Map(list.map((c) => [c.id, c]));
      const next = orderedIds
        .map((id) => byId.get(id))
        .filter((c): c is EditorClip => !!c);
      if (
        next.length !== list.length ||
        next.every((c, i) => c.id === list[i].id)
      ) {
        return;
      }
      pushHistory();
      clipsRef.current = next;
      setClips(next);
    },
    [pushHistory],
  );

  /** "+" tile → add-clip sheet (gallery / record / photo). */
  const openAddClipChooser = useCallback(() => {
    dismissKeyboard();
    const blocked = clipAddBlocker();
    if (blocked) {
      showBanner(t("trimVideo"), blocked, "warning", 3500);
      return;
    }
    setAddClipOpen(true);
  }, [clipAddBlocker, dismissKeyboard, showBanner, t]);

  const onAddClipSource = useCallback(
    (source: AddClipSource) => {
      setAddClipOpen(false);
      // Pickers can't present while the sheet's Modal is still dismissing (iOS).
      setTimeout(() => {
        if (source === "gallery") void addClipsFromGallery();
        else void addClipFromCamera(source === "takePhoto" ? "photo" : "video");
      }, 400);
    },
    [addClipFromCamera, addClipsFromGallery],
  );

  /** Photo clip length (Trim → open a photo). */
  const setSelectedPhotoDuration = useCallback((ms: number) => {
    const list = clipsRef.current;
    const idx = list.findIndex((c) => c.id === editingClipIdRef.current);
    const clip = list[idx];
    if (!clip || !isImageClip(clip)) return;
    const end = Math.round(
      Math.min(IMAGE_CLIP_MAX_MS, Math.max(IMAGE_CLIP_MIN_MS, ms)),
    );
    if (end === clip.trimEndMs) return;
    const updated = [...list];
    updated[idx] = { ...clip, trimStartMs: 0, trimEndMs: end };
    clipsRef.current = updated;
    setClips(updated);
  }, []);

  // ── Stickers ──────────────────────────────────────────────────────

  const addEmojiSticker = useCallback(
    (emoji: string) => {
      if (stickers.length >= MAX_EDITOR_STICKERS) {
        showBanner(
          t("stickers"),
          t("stickerLimitReached", { max: MAX_EDITOR_STICKERS }),
          "warning",
          3000,
        );
        return;
      }
      pushHistory();
      const sticker: EditorSticker = {
        id: makeClipId("sticker"),
        kind: "emoji",
        emoji,
        ...stickerSpawnPos(stickers.length),
        size: STICKER_SIZE_RANGE.emoji.initial,
        rotation: 0,
      };
      setStickers((prev) => [...prev, sticker]);
      setSelectedStickerId(sticker.id);
    },
    [pushHistory, showBanner, stickers.length, t],
  );

  const imageStickerCount = stickers.filter((s) => s.kind === "image").length;

  const addPhotoSticker = useCallback(async () => {
    dismissKeyboard();
    if (stickers.length >= MAX_EDITOR_STICKERS) {
      showBanner(
        t("stickers"),
        t("stickerLimitReached", { max: MAX_EDITOR_STICKERS }),
        "warning",
        3000,
      );
      return;
    }
    if (imageStickerCount >= MAX_IMAGE_STICKERS) {
      showBanner(
        t("stickers"),
        t("photoStickerLimitReached", { max: MAX_IMAGE_STICKERS }),
        "warning",
        3000,
      );
      return;
    }
    const hasPermission = await handleMediaLibraryPermission();
    if (!hasPermission) return;
    const snap = currentSnapshot();
    const count = stickers.length;
    setAddingSticker(true);
    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: false,
        quality: 1,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const prepared = await prepareStickerImage(result.assets[0]);
      pushSnapshot(snap);
      const sticker: EditorSticker = {
        id: makeClipId("sticker"),
        kind: "image",
        uri: prepared.uri,
        aspect: prepared.width / Math.max(1, prepared.height),
        ...stickerSpawnPos(count),
        size: STICKER_SIZE_RANGE.image.initial,
        rotation: 0,
      };
      setStickers((prev) => [...prev, sticker]);
      setSelectedStickerId(sticker.id);
    } catch (error) {
      Logger.error("Add photo sticker failed:", error);
      showBanner(t("error"), t("failedToAddSticker"), "error", 3000);
    } finally {
      setAddingSticker(false);
    }
  }, [
    currentSnapshot,
    dismissKeyboard,
    imageStickerCount,
    pushSnapshot,
    showBanner,
    stickers.length,
    t,
  ]);

  const selectSticker = useCallback(
    (id: string | null) => {
      setSelectedStickerId(id);
      if (id) {
        dismissKeyboard();
        setActiveTool("sticker");
      }
    },
    [dismissKeyboard],
  );

  const beginStickerTransform = useCallback(() => {
    pushHistory();
  }, [pushHistory]);

  const commitStickerTransform = useCallback(
    (id: string, patch: StickerTransformPatch) => {
      setStickers((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                x: patch.x,
                y: patch.y,
                size: clampStickerSize(s.kind, patch.size),
                rotation: normalizeDegrees(patch.rotation),
              }
            : s,
        ),
      );
    },
    [],
  );

  const resizeSelectedSticker = useCallback(
    (size: number) => {
      if (!selectedStickerId) return;
      setStickers((prev) =>
        prev.map((s) =>
          s.id === selectedStickerId
            ? { ...s, size: clampStickerSize(s.kind, size) }
            : s,
        ),
      );
    },
    [selectedStickerId],
  );

  const rotateSelectedSticker = useCallback(
    (degrees: number) => {
      if (!selectedStickerId) return;
      pushHistory();
      setStickers((prev) =>
        prev.map((s) =>
          s.id === selectedStickerId
            ? { ...s, rotation: normalizeDegrees(s.rotation + degrees) }
            : s,
        ),
      );
    },
    [pushHistory, selectedStickerId],
  );

  const removeSelectedSticker = useCallback(() => {
    if (!selectedStickerId) return;
    pushHistory();
    setStickers((prev) => prev.filter((s) => s.id !== selectedStickerId));
    setSelectedStickerId(null);
  }, [pushHistory, selectedStickerId]);

  // ── Export → publish ──────────────────────────────────────────────

  /** Stop the engine and unload both players (iOS export can't share the file with AVPlayer). */
  const releasePlayers = useCallback(async () => {
    engineGenRef.current += 1;
    engineLoadingRef.current = true;
    preloadRef.current = null;
    try {
      players.forEach((p) => p.pause());
    } catch {}
    await Promise.all(
      players.map((p) => p.replaceAsync(null).catch(() => undefined)),
    );
    slotUriRef.current = [null, null];
  }, [players]);

  const restorePreview = useCallback(() => {
    void startAt(focusIndexRef.current ?? 0);
  }, [startAt]);

  const handleNextToPublish = useCallback(async () => {
    if (!project || exporting || clips.length === 0) return;

    // Over the limit (reel limit, or the auto reel source limit in save mode)
    const clipSeconds = totalMs / 1000;

    // Too short — normal reel (Next) and auto reel (Save) both need 3 s.
    // Small tolerance: phones report lengths a few ms off.
    if (clipSeconds < MIN_REEL_SECONDS - 0.05) {
      Alert.alert(
        t("reelTooShortTitle"),
        t("reelTooShortMessage", {
          min_seconds: MIN_REEL_SECONDS,
          length: formatVideoDuration(clipSeconds),
        }),
      );
      setActiveTool("trim");
      if (clips.length === 1) setEditingClipId(clips[0].id);
      return;
    }

    if (clipSeconds > maxSeconds + 0.05) {
      Alert.alert(
        t("reelTrimRequiredTitle"),
        isSaveMode && params.limitContext !== "reel"
          ? t("autoReelTrimRequiredMessage", {
              length: formatVideoDuration(clipSeconds),
              max: formatVideoDuration(maxSeconds),
            })
          : t("reelTrimRequiredMessage", {
              max_seconds: maxSeconds,
              clip_seconds: Math.round(clipSeconds),
            }),
      );
      setActiveTool("trim");
      // One clip: open its trimmer directly
      if (clips.length === 1) setEditingClipId(clips[0].id);
      return;
    }

    dismissKeyboard();
    setPlaying(false);
    playingRef.current = false;
    await releasePlayers();
    for (const snd of musicSoundsRef.current.values()) {
      snd.pauseAsync().catch(() => {});
    }

    const single = clips.length === 1 ? clips[0] : null;
    const hasEdits =
      !single ||
      isImageClip(single) ||
      aspect !== "original" ||
      musicTracks.length > 0 ||
      mutedClipCount > 0 ||
      !!overlayText.trim() ||
      stickers.length > 0 ||
      single.trimStartMs > 0 ||
      single.trimEndMs < single.sourceDurationMs ||
      activeCuts(single).length > 0;

    let videoUri = clips[0].uri;
    let fileName = params.fileName || "video.mp4";
    let mimeType = params.mimeType || "video/mp4";

    if (hasEdits) {
      setExporting(true);
      setExportProgress(0);
      // Let AVPlayer fully release the source before AVAssetExportSession opens it
      await new Promise<void>((resolve) => setTimeout(resolve, 700));
      const sub = addProgressListener(({ progress }) => {
        setExportProgress(Math.round((progress || 0) * 100));
      });
      try {
        // high + baked canvasSize (native patch) avoids black / uncropped exports
        videoUri = await exportProject(project, undefined, {
          quality: "high",
        });
        fileName = params.fileName || "edited-video.mp4";
        mimeType = "video/mp4";
      } catch (error: any) {
        Logger.error("Export for publish failed:", error);
        showBanner(
          t("error"),
          error?.message || t("failedToExportVideo"),
          "error",
          3500,
        );
        restorePreview();
        return;
      } finally {
        try {
          sub.remove();
        } catch {}
        setExporting(false);
        setExportProgress(0);
      }
    }
    if (isSaveMode && params.requestId) {
      // Keep a copy on the phone, then hand the file back — no publish here.
      let savedToGallery = false;
      if (hasEdits) {
        setSavingToGallery(true);
        savedToGallery = await saveLocalVideoToGallery(videoUri);
        setSavingToGallery(false);
      }
      deliverEditedVideo({
        requestId: params.requestId,
        uri: videoUri,
        fileName: hasEdits ? "edited-video.mp4" : fileName,
        mimeType,
        durationMs: Math.round(totalMs),
        width: hasEdits ? canvasSize.width : Math.round(videoSize.width),
        height: hasEdits ? canvasSize.height : Math.round(videoSize.height),
        edited: hasEdits,
        savedToGallery,
        musicCredit: musicCreditText(musicTracks),
      });
      router.back();
      return;
    }

    // Reload (paused) so the preview is back if the user returns from publish.
    restorePreview();

    const clipDurationSeconds = Math.max(1, Math.round(totalMs / 1000));
    // Exported file has the canvas size; an untouched upload keeps the source size.
    const widthParam = hasEdits
      ? String(canvasSize.width)
      : params.width ||
        (videoSize.width > 0 ? String(Math.round(videoSize.width)) : undefined);
    const heightParam = hasEdits
      ? String(canvasSize.height)
      : params.height ||
        (videoSize.height > 0 ? String(Math.round(videoSize.height)) : undefined);

    router.push({
      pathname: "/(main)/publishReel" as any,
      params: {
        videoUri: encodeURIComponent(videoUri),
        mimeType,
        fileName,
        sourceType,
        durationSeconds: String(clipDurationSeconds),
        ...(widthParam ? { width: widthParam } : {}),
        ...(heightParam ? { height: heightParam } : {}),
        ...(musicCreditText(musicTracks)
          ? { musicCredit: encodeURIComponent(musicCreditText(musicTracks)!) }
          : {}),
      },
    });
  }, [
    aspect,
    params.limitContext,
    canvasSize.height,
    canvasSize.width,
    clips,
    dismissKeyboard,
    exporting,
    isSaveMode,
    maxSeconds,
    musicTracks,
    mutedClipCount,
    overlayText,
    params.fileName,
    params.height,
    params.mimeType,
    params.requestId,
    params.width,
    project,
    releasePlayers,
    restorePreview,
    router,
    showBanner,
    sourceType,
    stickers.length,
    t,
    totalMs,
    videoSize.height,
    videoSize.width,
  ]);

  const toggleTool = useCallback(
    (tool: EditorTool) => {
      dismissKeyboard();
      const next = activeTool === tool ? null : tool;
      // Sticker selection only means something while the sticker tool is open.
      if (next !== "sticker") setSelectedStickerId(null);
      // Trim always opens on the clips overview.
      setEditingClipId(null);
      setActiveTool(next);
    },
    [activeTool, dismissKeyboard],
  );

  const onPreviewLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setPreviewSize((prev) =>
        prev.width === Math.round(width) && prev.height === Math.round(height)
          ? prev
          : { width: Math.round(width), height: Math.round(height) },
      );
    }
  }, []);

  const frameSize = useMemo(
    () =>
      fitFrame(
        previewSize.width,
        previewSize.height,
        getAspectRatio(aspect, videoSize.width, videoSize.height),
      ),
    [aspect, previewSize.height, previewSize.width, videoSize.height, videoSize.width],
  );

  const stickerFrame = useMemo(
    () => ({
      left: Math.max(0, (previewSize.width - frameSize.width) / 2),
      top: Math.max(0, (previewSize.height - frameSize.height) / 2),
      width: frameSize.width,
      height: frameSize.height,
    }),
    [frameSize.height, frameSize.width, previewSize.height, previewSize.width],
  );

  const posX = useSharedValue(overlayX);
  const posY = useSharedValue(overlayY);
  const dragOriginX = useSharedValue(overlayX);
  const dragOriginY = useSharedValue(overlayY);
  const frameW = useSharedValue(Math.max(1, frameSize.width));
  const frameH = useSharedValue(Math.max(1, frameSize.height));
  const frameLeft = useSharedValue(0);
  const frameTop = useSharedValue(0);
  const boxW = useSharedValue(Math.max(1, textBoxSize.width));
  const boxH = useSharedValue(Math.max(1, textBoxSize.height));

  useEffect(() => {
    posX.value = overlayX;
    posY.value = overlayY;
  }, [overlayX, overlayY, posX, posY]);

  useEffect(() => {
    frameW.value = Math.max(1, frameSize.width);
    frameH.value = Math.max(1, frameSize.height);
    const left = Math.max(0, (previewSize.width - frameSize.width) / 2);
    const top = Math.max(0, (previewSize.height - frameSize.height) / 2);
    frameLeft.value = left;
    frameTop.value = top;
  }, [
    frameH,
    frameLeft,
    frameSize.height,
    frameSize.width,
    frameTop,
    frameW,
    previewSize.height,
    previewSize.width,
  ]);

  useEffect(() => {
    boxW.value = Math.max(1, textBoxSize.width);
    boxH.value = Math.max(1, textBoxSize.height);
  }, [boxH, boxW, textBoxSize.height, textBoxSize.width]);

  // Keep overlay inside a draggable safe zone when crop ratio changes
  useEffect(() => {
    setOverlayX((x) => clampOverlayPos(x));
    setOverlayY((y) => clampOverlayPos(y));
  }, [aspect]);

  const commitOverlayPos = useCallback((x: number, y: number) => {
    setOverlayX(clampOverlayPos(x));
    setOverlayY(clampOverlayPos(y));
  }, []);

  const beginTextDrag = useCallback(() => {
    dismissKeyboard();
    pushHistory();
    setDraggingText(true);
  }, [dismissKeyboard, pushHistory]);

  const endTextDrag = useCallback(() => {
    setDraggingText(false);
  }, []);

  const textDragGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(2)
        .hitSlop(28)
        .onBegin(() => {
          dragOriginX.value = posX.value;
          dragOriginY.value = posY.value;
          runOnJS(beginTextDrag)();
        })
        .onUpdate((e) => {
          const nextX = Math.min(
            OVERLAY_POS_MAX,
            Math.max(
              OVERLAY_POS_MIN,
              dragOriginX.value + e.translationX / frameW.value,
            ),
          );
          const nextY = Math.min(
            OVERLAY_POS_MAX,
            Math.max(
              OVERLAY_POS_MIN,
              dragOriginY.value + e.translationY / frameH.value,
            ),
          );
          posX.value = nextX;
          posY.value = nextY;
        })
        .onFinalize(() => {
          runOnJS(commitOverlayPos)(posX.value, posY.value);
          runOnJS(endTextDrag)();
        }),
    [
      beginTextDrag,
      commitOverlayPos,
      dragOriginX,
      dragOriginY,
      endTextDrag,
      frameH,
      frameW,
      posX,
      posY,
    ],
  );

  const textAnimatedStyle = useAnimatedStyle(() => ({
    left: frameLeft.value + posX.value * frameW.value - boxW.value / 2,
    top: frameTop.value + posY.value * frameH.value - boxH.value / 2,
  }));

  const busy = exporting || savingToGallery;
  const selectedMusicName = selectedMusic ? splitMusicName(selectedMusic) : null;
  const selectedMusicPart = selectedMusic
    ? segmentPart(
        selectedMusic,
        totalMs - (musicSegmentOffsets(musicTracks, totalMs)[selectedMusicIndex] ?? 0),
      )
    : null;
  // White line on the song strip: where in the selected song's part we are now
  const selectedMusicSlot = musicSlotAt(musicSchedule, reelPlayheadMs);
  const selectedMusicPlayheadMs =
    selectedMusicSlot && selectedMusicSlot.segId === selectedMusic?.id
      ? reelPlayheadMs - selectedMusicSlot.at
      : null;
  const canUndo = history.length > 0;
  const tools: {
    key: Exclude<EditorTool, null>;
    icon: keyof typeof MaterialIcons.glyphMap;
    label: string;
  }[] = [
    { key: "trim", icon: "content-cut", label: t("trimVideo") },
    { key: "crop", icon: "crop", label: t("aspectRatio") },
    { key: "music", icon: "music-note", label: t("backgroundMusic") },
    { key: "text", icon: "text-fields", label: t("overlayText") },
    { key: "sticker", icon: "emoji-emotions", label: t("stickers") },
  ];

  const editingClipBudget = editingClip
    ? maxClipMs - (totalMs - clipLengthMs(editingClip))
    : 0;
  const badgeTotalMs =
    focusIndex != null && editingClip ? clipLengthMs(editingClip) : totalMs;
  const badgePrefix =
    focusIndex != null && clips.length > 1
      ? `${t("clipLabel", { index: editingIndex + 1, count: clips.length })} · `
      : "";

  if (!paramUri) {
    return (
      <View style={styles.center}>
        <Text style={styles.centerLabel}>{t("noVideoToEdit")}</Text>
        <TouchableOpacity style={styles.nextBtn} onPress={() => router.back()}>
          <Text style={styles.nextText}>{t("goBack")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (loadingInfo) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.white} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Video stays above bottom tools so text never sits under the panel */}
      <View
        style={[
          styles.previewArea,
          {
            bottom: Math.max(dockHeight, 0) + keyboardHeight,
          },
        ]}
        onLayout={onPreviewLayout}
      >
        {frameSize.width > 0 ? (
          <View
            style={[
              styles.cropFrame,
              { width: frameSize.width, height: frameSize.height },
            ]}
          >
            {players.map((p, slot) => (
              <VideoView
                key={slot}
                player={p}
                style={[
                  styles.videoLayer,
                  { opacity: slot === activeSlot ? 1 : 0 },
                ]}
                // Multi-clip export aspect-fills every clip into the frame.
                contentFit={
                  aspect === "original" && clips.length === 1
                    ? "contain"
                    : "cover"
                }
                nativeControls={false}
                // TextureView respects opacity; SurfaceView ignores it on Android.
                surfaceType="textureView"
                pointerEvents="none"
              />
            ))}
            {activeImageUri ? (
              // Export letterboxes photos into the frame — preview matches.
              <ExpoImage
                source={{ uri: activeImageUri }}
                style={[styles.videoLayer, styles.photoLayer]}
                contentFit="contain"
                pointerEvents="none"
              />
            ) : null}

            <View style={styles.playOverlay} pointerEvents="box-none">
              <TouchableOpacity
                style={styles.playCircle}
                activeOpacity={0.85}
                onPress={() => {
                  dismissKeyboard();
                  if (busy || !previewReady) return;
                  setPlaying((p) => !p);
                }}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={playing ? t("pause") : t("play")}
              >
                <MaterialIcons
                  name={playing ? "pause" : "play-arrow"}
                  size={moderateWidthScale(36)}
                  color={theme.white}
                />
              </TouchableOpacity>
            </View>

            <View style={styles.timeBadge} pointerEvents="none">
              <Text style={styles.timeText}>
                {badgePrefix}
                {formatMs(previewTimeMs)} / {formatMs(badgeTotalMs)}
              </Text>
            </View>
          </View>
        ) : (
          <ActivityIndicator color={theme.white} />
        )}

        {keyboardHeight > 0 ? (
          <Pressable
            style={styles.keyboardDismissOverlay}
            onPress={dismissKeyboard}
          />
        ) : null}
      </View>

      <StickerLayer
        stickers={stickers}
        selectedId={selectedSticker?.id ?? null}
        frame={stickerFrame}
        bottomInset={Math.max(dockHeight, 0) + keyboardHeight}
        editing={activeTool === "sticker"}
        disabled={busy}
        selectionColor={theme.selectCard}
        onSelect={selectSticker}
        onBeginTransform={beginStickerTransform}
        onCommit={commitStickerTransform}
      />

      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + moderateHeightScale(4) },
        ]}
        pointerEvents="box-none"
      >
        <View style={styles.topLeftRow}>
          <TouchableOpacity
            style={styles.topBtn}
            onPress={() => {
              dismissKeyboard();
              router.back();
            }}
            disabled={busy}
            hitSlop={8}
          >
            <MaterialIcons
              name="close"
              size={moderateWidthScale(22)}
              color={theme.white}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.topBtn, !canUndo && styles.topBtnDisabled]}
            onPress={() => {
              dismissKeyboard();
              handleUndo();
            }}
            disabled={busy || !canUndo}
            hitSlop={8}
          >
            <MaterialIcons
              name="undo"
              size={moderateWidthScale(22)}
              color={theme.white}
            />
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          style={[
            styles.nextBtn,
            (addingClips || addingSticker) && styles.topBtnDisabled,
          ]}
          onPress={() => {
            dismissKeyboard();
            void handleNextToPublish();
          }}
          disabled={busy || !project || addingClips || addingSticker}
          activeOpacity={0.85}
        >
          <Text style={styles.nextText}>
            {isSaveMode ? t("saveVideo") : t("exportAndUpload")}
          </Text>
        </TouchableOpacity>
      </View>
      {lengthOutOfRange ? (
        <View
          style={[
            styles.lengthNotice,
            { top: insets.top + moderateHeightScale(62) },
          ]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <MaterialIcons
            name="content-cut"
            size={moderateWidthScale(16)}
            color={theme.orangeBrown}
          />
          <Text style={styles.lengthNoticeText}>
            {t("editorLengthRequired", {
              min: formatVideoDuration(MIN_REEL_SECONDS),
              max: formatVideoDuration(maxSeconds),
              length: formatVideoDuration(totalMs / 1000),
            })}
          </Text>
        </View>
      ) : null}
      {overlayText.trim() ? (
        <View
          style={[
            styles.textLayer,
            {
              bottom: Math.max(dockHeight, 0) + keyboardHeight,
            },
          ]}
          pointerEvents="box-none"
        >
          <GestureDetector gesture={textDragGesture}>
            <Animated.View
              onLayout={(e) => {
                const { width, height } = e.nativeEvent.layout;
                if (width > 0 && height > 0) {
                  setTextBoxSize({ width, height });
                }
              }}
              style={[
                styles.textOverlay,
                styles.textHitExpand,
                overlayBgColorKey
                  ? [
                      styles.textOverlayBg,
                      {
                        backgroundColor:
                          resolveOverlayColor(overlayBgColorKey),
                      },
                    ]
                  : null,
                (activeTool === "text" || draggingText) &&
                  styles.textOverlayActive,
                textAnimatedStyle,
              ]}
            >
              <Text
                style={[
                  styles.textOverlayLabel,
                  {
                    color: resolveOverlayColor(overlayColorKey),
                    fontSize:
                      overlaySize === "S"
                        ? fontSize.size16
                        : overlaySize === "L"
                          ? fontSize.size28
                          : fontSize.size22,
                    fontFamily: overlayMono
                      ? fonts.fontRegular
                      : overlayBold
                        ? fonts.fontBold
                        : fonts.fontMedium,
                    fontStyle: overlayItalic ? "italic" : "normal",
                  },
                ]}
              >
                {overlayText.trim()}
              </Text>
            </Animated.View>
          </GestureDetector>
        </View>
      ) : null}

      <View
        style={[
          styles.bottomDock,
          keyboardHeight > 0 && styles.bottomDockKeyboard,
          {
            bottom: keyboardHeight,
            paddingBottom:
              keyboardHeight > 0
                ? moderateHeightScale(8)
                : Math.max(insets.bottom, moderateHeightScale(8)),
          },
        ]}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0) {
            setDockHeight((prev) => (prev === h ? prev : h));
          }
        }}
      >
          {activeTool ? (
            <Pressable
              style={[
                styles.panel,
                keyboardHeight > 0 && styles.panelCompact,
              ]}
              onPress={dismissKeyboard}
            >
              {activeTool === "trim" && editingClip ? (
                <ClipEditor
                  clip={editingClip}
                  index={editingIndex}
                  count={clips.length}
                  frames={filmstrips[editingClip.uri]}
                  maxLengthMs={editingClipBudget}
                  playheadMs={playheadSourceMs}
                  disabled={busy}
                  onDone={() => setEditingClipId(null)}
                  onSplit={() => splitSelectedClip(editingClip.id)}
                  onReset={() => resetClip(editingClip.id)}
                  onToggleMute={() => toggleClipMuted(editingClip.id)}
                  onRemove={() => removeClip(editingClip.id)}
                  onTrimBegin={onTrimSlideStart}
                  onTrimChange={updateSelectedTrim}
                  onTrimEnd={onTrimSlideComplete}
                  onTrimMove={moveSelectedTrim}
                  onScrubBegin={onScrubBegin}
                  onScrub={onScrub}
                  onScrubEnd={onScrubEnd}
                  onImageDurationBegin={pushHistory}
                  onImageDurationChange={setSelectedPhotoDuration}
                />
              ) : null}

              {activeTool === "trim" && !editingClip ? (
                <>
                  <ClipTimeline
                    clips={clips}
                    thumbs={thumbs}
                    totalMs={totalMs}
                    maxMs={maxClipMs}
                    canAdd={clips.length < MAX_EDITOR_CLIPS}
                    adding={addingClips}
                    disabled={busy}
                    formatMs={formatMs}
                    onOpen={setEditingClipId}
                    onAdd={openAddClipChooser}
                    onRemove={removeClip}
                    onMove={moveClip}
                    onReorder={reorderClips}
                  />
                  {totalMs > maxClipMs + 50 ? (
                    <Text style={styles.panelHint}>
                      {t("reelTrimMaxHint", { max_seconds: maxSeconds })}
                    </Text>
                  ) : null}
                </>
              ) : null}

              {activeTool === "crop" ? (
                <>
                  <Text style={styles.panelTitle}>{t("aspectRatio")}</Text>
                  <Text style={styles.panelHint}>{t("aspectRatioHint")}</Text>
                  <View style={styles.chipRow}>
                    {(
                      [
                        ["original", "aspectOriginal"],
                        ["portrait", "aspectPortrait"],
                        ["square", "aspectSquare"],
                        ["landscape", "aspectLandscape"],
                      ] as const
                    ).map(([key, labelKey]) => (
                      <TouchableOpacity
                        key={key}
                        style={[
                          styles.chip,
                          aspect === key && styles.chipActive,
                        ]}
                        onPress={() => {
                          if (aspect === key) return;
                          pushHistory();
                          setAspect(key);
                        }}
                        disabled={busy}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            aspect === key && styles.chipTextActive,
                          ]}
                        >
                          {t(labelKey)}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : null}

              {activeTool === "music" ? (
                <>
                  <View style={styles.musicTitleRow}>
                    <Text style={styles.panelTitle}>{t("backgroundMusic")}</Text>
                    {musicPickMode && musicTracks.length > 0 ? (
                      <TouchableOpacity
                        onPress={() => setMusicPickMode(null)}
                        disabled={busy}
                        hitSlop={12}
                      >
                        <Text style={styles.musicCancelText}>{t("cancel")}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  {musicTracks.length === 0 || musicPickMode ? (
                    <View style={[styles.musicCard, styles.musicAddCard]}>
                      <TouchableOpacity
                        style={styles.musicAddMain}
                        onPress={openMusicLibrary}
                        disabled={busy}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={t("musicAddTitle")}
                      >
                        <MaterialIcons
                          name="library-music"
                          size={moderateWidthScale(20)}
                          color={theme.orangeBrown}
                        />
                        <View style={styles.musicCardInfo}>
                          <Text style={styles.musicCardTitle} numberOfLines={1}>
                            {t("musicAddTitle")}
                          </Text>
                          <Text style={styles.musicCardSub} numberOfLines={1}>
                            {t("musicAddSub")}
                          </Text>
                        </View>
                        <MaterialIcons
                          name="chevron-right"
                          size={moderateWidthScale(22)}
                          color={theme.white70}
                        />
                      </TouchableOpacity>
                      <View style={styles.musicAddDivider} />
                      <TouchableOpacity
                        style={styles.musicPhoneBtn}
                        onPress={() => void pickMusic()}
                        disabled={busy}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={t("musicFromPhone")}
                      >
                        <MaterialIcons
                          name="folder-open"
                          size={moderateWidthScale(20)}
                          color={theme.white}
                        />
                        <Text style={styles.musicPhoneText}>
                          {t("musicPhoneShort")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <>
                      <MusicSongChips
                        songs={musicTracks.map((m) => ({
                          id: m.id,
                          title: splitMusicName(m).title,
                        }))}
                        selectedId={selectedMusic?.id ?? null}
                        canAdd={musicTracks.length < MAX_MUSIC_SEGMENTS}
                        disabled={busy}
                        onSelect={selectMusicSong}
                        onAdd={() => setMusicPickMode("add")}
                        onReorder={reorderMusic}
                      />
                      {musicTracks.length > 1 ? (
                        <Text style={[styles.panelHint, styles.musicReorderHint]}>
                          {t("musicReorderHint")}
                        </Text>
                      ) : null}

                      {selectedMusic && selectedMusicName ? (
                        <>
                          <View style={styles.musicCard}>
                            <MaterialIcons
                              name="music-note"
                              size={moderateWidthScale(18)}
                              color={theme.orangeBrown}
                            />
                            <View style={styles.musicCardInfo}>
                              <Text style={styles.musicCardTitle} numberOfLines={1}>
                                {selectedMusicName.title}
                              </Text>
                              {selectedMusicName.artist ? (
                                <Text style={styles.musicCardSub} numberOfLines={1}>
                                  {selectedMusicName.artist}
                                </Text>
                              ) : null}
                            </View>
                            <TouchableOpacity
                              onPress={() => setMusicPickMode("replace")}
                              disabled={busy}
                              hitSlop={10}
                              accessibilityLabel={t("changeMusic")}
                            >
                              <MaterialIcons
                                name="swap-horiz"
                                size={moderateWidthScale(22)}
                                color={theme.white}
                              />
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={removeSelectedMusic}
                              disabled={busy}
                              hitSlop={10}
                              accessibilityLabel={t("remove")}
                            >
                              <MaterialIcons
                                name="delete-outline"
                                size={moderateWidthScale(22)}
                                color={theme.white70}
                              />
                            </TouchableOpacity>
                          </View>

                          {selectedMusicPart && selectedMusic.durationMs > 0 ? (
                            <View style={styles.musicTrimWrap}>
                              <MusicTrimmer
                                seed={selectedMusic.uri}
                                musicDurationMs={selectedMusic.durationMs}
                                startMs={selectedMusicPart.start}
                                endMs={selectedMusicPart.end}
                                playheadMs={selectedMusicPlayheadMs}
                                disabled={busy}
                                onDragStart={pushHistory}
                                onChange={(start, end) =>
                                  updateSelectedMusic({ startMs: start, endMs: end })
                                }
                              />
                            </View>
                          ) : null}

                          <Text style={styles.label}>
                            {t("musicVolume")}: {Math.round(selectedMusic.volume * 100)}%
                          </Text>
                          <Slider
                            minimumValue={0}
                            maximumValue={1}
                            value={selectedMusic.volume}
                            onSlidingStart={() => pushHistory()}
                            onValueChange={(v) => updateSelectedMusic({ volume: v })}
                            minimumTrackTintColor={theme.selectCard}
                            maximumTrackTintColor={theme.white15}
                            thumbTintColor={theme.selectCard}
                            disabled={busy}
                          />
                        </>
                      ) : null}

                      <View style={styles.musicCoverageWrap}>
                        <MusicCoverage
                          videoMs={totalMs}
                          slots={musicSchedule}
                          selectedIndex={selectedMusicIndex}
                          partsTotalMs={musicPartsMs}
                          repeatIndex={musicTracks.findIndex((m) => m.id === musicRepeatId)}
                          playheadMs={reelPlayheadMs}
                          disabled={busy}
                          onSelect={(i) => {
                            const m = musicTracks[i];
                            if (m) selectMusicSong(m.id);
                          }}
                          onToggleLoop={() => {
                            pushHistory();
                            const id = selectedMusic?.id ?? null;
                            setMusicRepeatId((cur) => (cur === id ? null : id));
                          }}
                        />
                      </View>
                    </>
                  )}
                  <View style={styles.rowBetween}>
                    <Text style={styles.label}>{t("muteOriginalAudio")}</Text>
                    <Switch
                      value={allClipsMuted}
                      onValueChange={setAllClipsMuted}
                      accessibilityLabel={t("muteOriginalAudio")}
                      disabled={busy}
                      trackColor={{
                        false: theme.white15,
                        true: theme.orangeBrown,
                      }}
                      thumbColor={theme.white}
                    />
                  </View>
                  {clips.length > 1 ? (
                    <Text style={styles.panelHint}>
                      {mutedClipCount > 0 && !allClipsMuted
                        ? t("clipsMutedCount", {
                            count: mutedClipCount,
                            total: clips.length,
                          })
                        : t("muteAllClipsHint")}
                    </Text>
                  ) : null}
                </>
              ) : null}

              {activeTool === "text" ? (
                <View style={styles.textStudio}>
                  <View style={styles.textInputWrap}>
                    <TextInput
                      ref={textInputRef}
                      style={[styles.input, styles.textInputTight]}
                      value={overlayText}
                      onFocus={() => {
                        if (!textHistoryPushedRef.current) {
                          pushHistory();
                          textHistoryPushedRef.current = true;
                        }
                      }}
                      onBlur={() => {
                        textHistoryPushedRef.current = false;
                      }}
                      onChangeText={setOverlayText}
                      onSubmitEditing={dismissKeyboard}
                      returnKeyType="done"
                      blurOnSubmit
                      placeholder={t("overlayTextPlaceholder")}
                      placeholderTextColor={theme.white50}
                      editable={!busy}
                      maxLength={80}
                    />
                    {overlayText.length > 0 ? (
                      <Pressable
                        style={styles.textInputClear}
                        onPress={() => {
                          pushHistory();
                          setOverlayText("");
                        }}
                        disabled={busy}
                        hitSlop={8}
                        accessibilityLabel={t("clear")}
                      >
                        <CloseIcon color={theme.white70} />
                      </Pressable>
                    ) : null}
                  </View>

                  <View style={styles.textColorBar}>
                    <View style={styles.textModeSeg}>
                      <TouchableOpacity
                        style={[
                          styles.textModeBtn,
                          textColorTarget === "text" &&
                            styles.textModeBtnActive,
                        ]}
                        onPress={() => setTextColorTarget("text")}
                        disabled={busy}
                        accessibilityLabel={t("textColor")}
                      >
                        <MaterialIcons
                          name="format-color-text"
                          size={moderateWidthScale(16)}
                          color={
                            textColorTarget === "text"
                              ? theme.buttonText
                              : theme.white
                          }
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.textModeBtn,
                          textColorTarget === "bg" && styles.textModeBtnActive,
                        ]}
                        onPress={() => setTextColorTarget("bg")}
                        disabled={busy}
                        accessibilityLabel={t("textBackground")}
                      >
                        <MaterialIcons
                          name="format-color-fill"
                          size={moderateWidthScale(16)}
                          color={
                            textColorTarget === "bg"
                              ? theme.buttonText
                              : theme.white
                          }
                        />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.textColorTrack}>
                      {textColorTarget === "bg" ? (
                        <TouchableOpacity
                          style={[
                            styles.colorDot,
                            styles.colorDotTight,
                            styles.colorDotNone,
                            overlayBgColorKey === null &&
                              styles.colorDotActive,
                          ]}
                          onPress={() => {
                            if (overlayBgColorKey === null) return;
                            pushHistory();
                            setOverlayBgColorKey(null);
                          }}
                          disabled={busy}
                          accessibilityLabel={t("textBgNone")}
                        >
                          <View style={styles.colorDotNoneSlash} />
                        </TouchableOpacity>
                      ) : null}
                      {OVERLAY_COLOR_KEYS.map((key) => {
                        const selected =
                          textColorTarget === "text"
                            ? overlayColorKey === key
                            : overlayBgColorKey === key;
                        return (
                          <TouchableOpacity
                            key={key}
                            style={[
                              styles.colorDot,
                              styles.colorDotTight,
                              { backgroundColor: theme[key] as string },
                              selected && styles.colorDotActive,
                            ]}
                            onPress={() => {
                              if (textColorTarget === "text") {
                                if (overlayColorKey === key) return;
                                pushHistory();
                                setOverlayColorKey(key);
                              } else {
                                if (overlayBgColorKey === key) return;
                                pushHistory();
                                setOverlayBgColorKey(key);
                              }
                            }}
                            disabled={busy}
                          />
                        );
                      })}
                    </View>
                  </View>

                  {keyboardHeight === 0 ? (
                    <View style={styles.textStyleBar}>
                      <View style={styles.textSizeSeg}>
                        {(["S", "M", "L"] as OverlaySize[]).map((size) => {
                          const active = overlaySize === size;
                          return (
                            <TouchableOpacity
                              key={size}
                              style={[
                                styles.textSizeBtn,
                                active && styles.textSizeBtnActive,
                              ]}
                              onPress={() => {
                                if (overlaySize === size) return;
                                pushHistory();
                                setOverlaySize(size);
                              }}
                              disabled={busy}
                            >
                              <Text
                                style={[
                                  styles.textSizeLabel,
                                  active && styles.textSizeLabelActive,
                                ]}
                              >
                                {size}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      <View style={styles.textFormatRow}>
                        {(
                          [
                            {
                              key: "bold",
                              icon: "format-bold" as const,
                              active: overlayBold,
                              onPress: () => {
                                pushHistory();
                                setOverlayBold((v) => !v);
                              },
                            },
                            {
                              key: "italic",
                              icon: "format-italic" as const,
                              active: overlayItalic,
                              onPress: () => {
                                pushHistory();
                                setOverlayItalic((v) => !v);
                              },
                            },
                            {
                              key: "mono",
                              icon: "code" as const,
                              active: overlayMono,
                              onPress: () => {
                                pushHistory();
                                setOverlayMono((v) => !v);
                              },
                            },
                          ] as const
                        ).map((item) => (
                          <TouchableOpacity
                            key={item.key}
                            style={[
                              styles.textFormatBtn,
                              item.active && styles.textFormatBtnActive,
                            ]}
                            onPress={item.onPress}
                            disabled={busy}
                          >
                            <MaterialIcons
                              name={item.icon}
                              size={moderateWidthScale(18)}
                              color={
                                item.active ? theme.buttonText : theme.white
                              }
                            />
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {activeTool === "sticker" ? (
                <StickerPanel
                  selected={selectedSticker}
                  canAdd={stickers.length < MAX_EDITOR_STICKERS}
                  canAddPhoto={imageStickerCount < MAX_IMAGE_STICKERS}
                  addingPhoto={addingSticker}
                  disabled={busy}
                  onAddEmoji={addEmojiSticker}
                  onAddPhoto={() => void addPhotoSticker()}
                  onSizeStart={pushHistory}
                  onSizeChange={resizeSelectedSticker}
                  onRotateBy={rotateSelectedSticker}
                  onRemove={removeSelectedSticker}
                />
              ) : null}
            </Pressable>
          ) : null}

          {keyboardHeight === 0 ? (
            <View style={styles.toolRow}>
              {tools.map((tool) => {
                const active = activeTool === tool.key;
                return (
                  <TouchableOpacity
                    key={tool.key}
                    style={styles.toolBtn}
                    onPress={() => toggleTool(tool.key)}
                    disabled={busy}
                    activeOpacity={0.8}
                  >
                    <MaterialIcons
                      name={tool.icon}
                      size={moderateWidthScale(24)}
                      color={active ? theme.selectCard : theme.white}
                    />
                    <Text
                      style={[
                        styles.toolLabel,
                        active && styles.toolLabelActive,
                      ]}
                    >
                      {tool.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
      </View>

      {busy ? (
        <View style={styles.busyOverlay}>
          <ActivityIndicator
            size="large"
            color={theme.white}
            style={styles.busySpinner}
          />
          <Text style={styles.progressText}>
            {savingToGallery
              ? t("savingVideo")
              : `${t("exportingVideo")} ${exportProgress}%`}
          </Text>
          <Text style={styles.progressHint}>{t("exportKeepAppOpen")}</Text>
        </View>
      ) : null}

      <AddClipSheet
        visible={addClipOpen}
        timeLabel={
          totalMs > maxClipMs + 50
            ? t("addClipOverLimit", {
                time: formatMs(totalMs - maxClipMs),
                max: formatMs(maxClipMs),
              })
            : t("addClipTimeLeft", { time: formatMs(maxClipMs - totalMs) })
        }
        onClose={() => setAddClipOpen(false)}
        onPick={onAddClipSource}
      />

      <MusicLibrarySheet
        visible={musicLibraryOpen}
        onClose={() => setMusicLibraryOpen(false)}
        onSelect={(track) => void applyLibraryTrack(track)}
      />
    </View>
  );
}
