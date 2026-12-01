import React, { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Updates from "expo-updates";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { MaterialIcons } from "@expo/vector-icons";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import Logger from "@/src/services/logger";

// Foreground re-check at most this often (launch check is done by expo-updates)
const RECHECK_MS = 10 * 60 * 1000;

/**
 * Small pill shown once an OTA update has downloaded. Restart applies it now;
 * closing it is fine, the update then applies on the next cold start anyway.
 */
export default function OtaUpdateBanner() {
  if (!Updates.isEnabled || __DEV__) return null;
  return <OtaUpdateBannerInner />;
}

function OtaUpdateBannerInner() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isUpdatePending, downloadedUpdate } = useUpdates();
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [restarting, setRestarting] = useState(false);
  const lastCheck = useRef(Date.now());
  const pendingRef = useRef(isUpdatePending);
  pendingRef.current = isUpdatePending;

  // expo-updates only checks at launch; also check when the app comes back
  useEffect(() => {
    const sub = AppState.addEventListener("change", async (state) => {
      if (state !== "active" || pendingRef.current) return;
      if (Date.now() - lastCheck.current < RECHECK_MS) return;
      lastCheck.current = Date.now();
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) await Updates.fetchUpdateAsync();
      } catch (error) {
        Logger.warn("[OtaUpdateBanner] check failed:", error);
      }
    });
    return () => sub.remove();
  }, []);

  const updateId = downloadedUpdate?.updateId ?? "pending";
  if (!isUpdatePending || dismissedId === updateId) return null;

  const restart = async () => {
    setRestarting(true);
    try {
      await Updates.reloadAsync();
    } catch (error) {
      Logger.warn("[OtaUpdateBanner] reload failed:", error);
      setRestarting(false);
    }
  };

  return (
    <Animated.View
      entering={FadeInUp.duration(250)}
      exiting={FadeOutUp.duration(200)}
      pointerEvents="box-none"
      // Just under the green header: clear of the tab bar, chat bubble and Pay buttons
      style={[styles.wrap, { top: insets.top + moderateHeightScale(66) }]}
    >
      <View style={styles.pill}>
        <MaterialIcons
          name="system-update"
          size={moderateWidthScale(16)}
          color="#DDA15E"
        />
        <Text style={styles.text} numberOfLines={1}>
          {t("otaUpdateReady")}
        </Text>
        <TouchableOpacity
          onPress={restart}
          disabled={restarting}
          activeOpacity={0.7}
          hitSlop={8}
          style={styles.restartBtn}
        >
          <Text style={styles.restartText}>{t("otaUpdateRestart")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setDismissedId(updateId)}
          activeOpacity={0.7}
          hitSlop={10}
          accessibilityLabel={t("otaUpdateDismiss")}
        >
          <MaterialIcons
            name="close"
            size={moderateWidthScale(16)}
            color="rgba(255,255,255,0.6)"
          />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const useUpdates = Updates.useUpdates;

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 999,
    elevation: 999,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: moderateWidthScale(8),
    backgroundColor: "#283618",
    borderRadius: 999,
    paddingLeft: moderateWidthScale(12),
    paddingRight: moderateWidthScale(10),
    paddingVertical: moderateHeightScale(7),
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  text: {
    color: "#FFFFFF",
    fontFamily: fonts.fontMedium,
    fontSize: fontSize.size12,
  },
  restartBtn: {
    backgroundColor: "#DDA15E",
    borderRadius: 999,
    paddingHorizontal: moderateWidthScale(10),
    paddingVertical: moderateHeightScale(3),
  },
  restartText: {
    color: "#283618",
    fontFamily: fonts.fontBold,
    fontSize: fontSize.size12,
  },
});
