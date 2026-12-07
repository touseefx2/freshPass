import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { setPickerLoaderListener } from "@/src/utils/mediaPicker";

/**
 * "Preparing photo" loader while a photo/video pick from src/utils/mediaPicker
 * is still pending (picker open, or the picked file is being processed).
 * A plain absolute View, not an RN Modal: on iOS a Modal presented while the
 * picker closes would be dropped and block the editor that opens next.
 * Mounted once in app/_layout.tsx.
 *
 * It can never trap the user: a tap hides it, and on Android it also hides by
 * itself SAFETY_MS after the app comes back to the front.
 */

const SHOW_DELAY_MS = 350;
const SAFETY_MS = 45000;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: "rgba(0, 0, 0, 0.35)",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 9999,
      elevation: 9999,
    },
    box: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(20),
      paddingHorizontal: moderateWidthScale(24),
      alignItems: "center",
      minWidth: moderateWidthScale(140),
    },
    text: {
      marginTop: moderateHeightScale(12),
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textAlign: "center",
    },
  });

export function PickerProcessingOverlay() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let pending = false;
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      clearTimeout(showTimer);
      clearTimeout(safetyTimer);
    };
    const show = (delay: number) => {
      clear();
      showTimer = setTimeout(() => setVisible(true), delay);
      // iOS: AppState does not change while the picker is open, so browsing
      // time counts too. There the picker covers the app and a lost launch
      // can still be tapped away.
      if (Platform.OS === "android") {
        safetyTimer = setTimeout(() => setVisible(false), SAFETY_MS);
      }
    };
    setPickerLoaderListener((event) => {
      pending = event !== "idle";
      if (event === "start") show(SHOW_DELAY_MS);
      else if (event === "busy") show(0);
      else {
        clear();
        setVisible(false);
      }
    });
    // Back from the picker / camera: hide first, show again only if the photo
    // is still being prepared, so after a cancel the loader never takes a tap.
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active" || !pending) return;
      setVisible(false);
      show(SHOW_DELAY_MS);
    });
    return () => {
      clear();
      sub.remove();
      setPickerLoaderListener(null);
    };
  }, []);

  if (!visible) return null;

  return (
    <TouchableWithoutFeedback onPress={() => setVisible(false)}>
      <View style={styles.overlay}>
        <View style={styles.box}>
          <ActivityIndicator size="large" color={theme.darkGreen} />
          <Text style={styles.text}>{t("pickerPreparing")}</Text>
        </View>
      </View>
    </TouchableWithoutFeedback>
  );
}

export default PickerProcessingOverlay;
