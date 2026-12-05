import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  PixelRatio,
  Platform,
  Share as RNShare,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { MaterialIcons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { qrMatrix } from "@/src/utils/qrcode";
import {
  canShareFiles,
  shareLocalFiles,
} from "@/src/services/shareMediaFilesService";
import Logger from "@/src/services/logger";

/** White border around the code, in cells (the QR spec asks for 4). */
const QUIET_ZONE = 4;
/** Saved / shared PNG size: sharp enough for print. */
const EXPORT_SIZE = 1024;

type SvgWithDataUrl = {
  toDataURL: (
    callback: (base64: string) => void,
    options?: { width: number; height: number },
  ) => void;
};

/** One path for all dark cells (fast to draw, crisp at any size). */
function matrixPath(matrix: boolean[][]): string {
  let d = "";
  matrix.forEach((row, r) => {
    row.forEach((dark, c) => {
      if (dark) d += `M${c + QUIET_ZONE} ${r + QUIET_ZONE}h1v1h-1z`;
    });
  });
  return d;
}

/**
 * QA Fix 12: the QR of the business page link (`public_url`), under the
 * "Your Page Link" card, with Download (PNG to Photos) and Share (PNG
 * through the share sheet). Drawn on the phone from the link, so it always
 * matches the link shown above it.
 */
export default function ProfileQrCode({
  url,
  fileName,
}: {
  url: string;
  /** Used in the PNG file name, e.g. the business name */
  fileName?: string | null;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { showBanner } = useNotificationContext();
  const svgRef = useRef<SvgWithDataUrl | null>(null);
  const [busy, setBusy] = useState<"download" | "share" | null>(null);

  const qr = useMemo(() => {
    try {
      const matrix = qrMatrix(url);
      return { path: matrixPath(matrix), size: matrix.length + QUIET_ZONE * 2 };
    } catch (error) {
      Logger.warn("Profile QR encode failed:", error);
      return null;
    }
  }, [url]);

  if (!qr) return null;

  /** PNG of the code in the cache folder → file:// uri. */
  const writePng = () =>
    new Promise<string>((resolve, reject) => {
      const svg = svgRef.current;
      const dir = FileSystem.cacheDirectory;
      if (!svg || !dir) {
        reject(new Error("QR not ready"));
        return;
      }
      // Android only answers after the (off-screen) copy has drawn: never
      // leave the buttons spinning if that doesn't happen
      const timer = setTimeout(() => reject(new Error("QR export timed out")), 10000);
      svg.toDataURL(
        (base64) => {
          clearTimeout(timer);
          const safeName = (fileName || "freshpass")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 40) || "freshpass";
          const uri = `${dir}${safeName}-qr-${Date.now()}.png`;
          FileSystem.writeAsStringAsync(uri, base64, {
            encoding: FileSystem.EncodingType.Base64,
          })
            .then(() => resolve(uri))
            .catch(reject);
        },
        // iOS ignores the size and draws the view's own bounds at screen
        // scale (the export copy is already EXPORT_SIZE px); Android needs it
        Platform.OS === "android"
          ? { width: EXPORT_SIZE, height: EXPORT_SIZE }
          : undefined,
      );
    });

  const handleDownload = async () => {
    if (busy) return;
    setBusy("download");
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync(true);
      if (status !== "granted") {
        showBanner(
          t("businessProfileQrSaveFailed"),
          t("businessProfileQrPermission"),
          "warning",
        );
        return;
      }
      const uri = await writePng();
      await MediaLibrary.saveToLibraryAsync(uri);
      showBanner(t("businessProfileQrSavedTitle"), t("businessProfileQrSaved"), "success");
    } catch (error) {
      Logger.warn("Profile QR download failed:", error);
      showBanner(t("businessProfileQrSaveFailed"), t("somethingWentWrong"), "error");
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async () => {
    if (busy) return;
    setBusy("share");
    try {
      const uri = await writePng();
      if (canShareFiles()) {
        await shareLocalFiles([uri], { message: url });
      } else if (Platform.OS === "ios") {
        // Builds without react-native-share (OTA): iOS can still share a file
        await RNShare.share({ url: uri, message: url });
      } else {
        // Android without it can only share text: send the link
        await RNShare.share({ message: url });
      }
    } catch (error) {
      Logger.warn("Profile QR share failed:", error);
      showBanner(t("businessProfileQrShareFailed"), t("somethingWentWrong"), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.divider} />
      <Text style={styles.title}>{t("businessProfileQrTitle")}</Text>
      <Text style={styles.desc}>{t("businessProfileQrDesc")}</Text>

      <View
        style={styles.codeBox}
        accessible
        accessibilityRole="image"
        accessibilityLabel={t("businessProfileQrA11y", { url })}
      >
        <Svg
          width={moderateWidthScale(188)}
          height={moderateWidthScale(188)}
          viewBox={`0 0 ${qr.size} ${qr.size}`}
        >
          {/* Pure black on white on purpose: scanners need the contrast */}
          <Rect x={0} y={0} width={qr.size} height={qr.size} fill={theme.white} />
          <Path d={qr.path} fill="#000000" />
        </Svg>
      </View>

      {/* Off-screen copy at the export size, only for Download / Share */}
      <View
        style={styles.exportCopy}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg
          ref={(ref) => {
            svgRef.current = ref as unknown as SvgWithDataUrl | null;
          }}
          width={EXPORT_SIZE / PixelRatio.get()}
          height={EXPORT_SIZE / PixelRatio.get()}
          viewBox={`0 0 ${qr.size} ${qr.size}`}
        >
          <Rect x={0} y={0} width={qr.size} height={qr.size} fill={theme.white} />
          <Path d={qr.path} fill="#000000" />
        </Svg>
      </View>

      <View style={styles.buttons}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => void handleDownload()}
          disabled={busy != null}
          style={[styles.primaryButton, busy != null && styles.dim]}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy != null, busy: busy === "download" }}
        >
          {busy === "download" ? (
            <ActivityIndicator size="small" color={theme.buttonText} />
          ) : (
            <MaterialIcons
              name="file-download"
              size={moderateWidthScale(18)}
              color={theme.buttonText}
            />
          )}
          <Text
            style={styles.primaryText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {t("businessProfileQrDownload")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => void handleShare()}
          disabled={busy != null}
          style={[styles.outlineButton, busy != null && styles.dim]}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy != null, busy: busy === "share" }}
        >
          {busy === "share" ? (
            <ActivityIndicator size="small" color={theme.selectCard} />
          ) : (
            <MaterialIcons
              name="ios-share"
              size={moderateWidthScale(18)}
              color={theme.selectCard}
            />
          )}
          <Text
            style={styles.outlineText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {t("businessProfileQrShare")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrap: {
      marginTop: moderateHeightScale(16),
    },
    divider: {
      height: 1,
      backgroundColor: theme.borderLight,
      marginBottom: moderateHeightScale(14),
    },
    title: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      marginBottom: moderateHeightScale(4),
    },
    desc: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(12),
    },
    codeBox: {
      alignSelf: "center",
      padding: moderateWidthScale(8),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderLight,
      marginBottom: moderateHeightScale(12),
    },
    buttons: {
      flexDirection: "row",
      gap: moderateWidthScale(10),
    },
    primaryButton: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.selectCard,
      borderRadius: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(8),
      gap: moderateWidthScale(6),
    },
    primaryText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.buttonText,
    },
    outlineButton: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(10),
      paddingHorizontal: moderateWidthScale(8),
      borderWidth: 1,
      borderColor: theme.selectCard,
      gap: moderateWidthScale(6),
    },
    outlineText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.selectCard,
    },
    exportCopy: {
      position: "absolute",
      left: -10000,
      top: 0,
    },
    dim: {
      opacity: 0.6,
    },
  });
