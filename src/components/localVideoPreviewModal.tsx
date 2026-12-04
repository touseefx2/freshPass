import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { MaterialIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";

type LocalVideoPreviewModalProps = {
  visible: boolean;
  uri: string | null;
  onClose: () => void;
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: theme.black,
    },
    videoWrap: {
      flex: 1,
      justifyContent: "center",
      backgroundColor: theme.black,
    },
    video: {
      width: "100%",
      height: "100%",
    },
    loader: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      justifyContent: "center",
      zIndex: 2,
    },
    loaderText: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.white,
    },
    closeButton: {
      position: "absolute",
      top: moderateHeightScale(12),
      right: moderateWidthScale(16),
      zIndex: 10,
      width: widthScale(40),
      height: widthScale(40),
      borderRadius: widthScale(20),
      backgroundColor: theme.lightGreen4,
      alignItems: "center",
      justifyContent: "center",
    },
    errorWrap: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(32),
      gap: moderateHeightScale(14),
      backgroundColor: theme.black,
      zIndex: 3,
    },
    errorText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      textAlign: "center",
    },
    errorButton: {
      minHeight: 44,
      minWidth: widthScale(120),
      paddingHorizontal: moderateWidthScale(24),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    errorButtonText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
  });

function PreviewPlayer({
  uri,
  onClose,
}: {
  uri: string;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [isReady, setIsReady] = useState(false);
  // Bad or expired URL: the player reports an error instead of loading forever
  const [failed, setFailed] = useState(false);

  // Same player as chat / AI results: expo-video with native controls.
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.showNowPlayingNotification = true;
    p.play();
  });

  useEffect(() => {
    const sub = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay") {
        setIsReady(true);
        setFailed(false);
      } else if (status === "error") {
        setFailed(true);
      }
    });
    return () => sub.remove();
  }, [player]);

  return (
    <View style={styles.overlay}>
      <View
        style={[
          styles.videoWrap,
          // Keep the video (and its native controls) below the close button.
          {
            paddingTop: insets.top + widthScale(40) + moderateHeightScale(24),
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <VideoView
          player={player}
          style={styles.video}
          contentFit="contain"
          nativeControls={true}
          onFirstFrameRender={() => {
            if (!isReady) setIsReady(true);
          }}
        />
        {!isReady && !failed && (
          <View style={styles.loader} pointerEvents="none">
            <ActivityIndicator size="large" color={theme.white} />
            <Text style={styles.loaderText}>{t("loading")}</Text>
          </View>
        )}
      </View>
      {failed ? (
        <View style={styles.errorWrap} accessibilityRole="alert">
          <MaterialIcons
            name="videocam-off"
            size={moderateWidthScale(44)}
            color={theme.white}
          />
          <Text style={styles.errorText}>{t("srVideoCantPlay")}</Text>
          <TouchableOpacity
            style={styles.errorButton}
            onPress={onClose}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t("close")}
          >
            <Text style={styles.errorButtonText}>{t("close")}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <TouchableOpacity
        style={[
          styles.closeButton,
          { top: insets.top + moderateHeightScale(12) },
        ]}
        onPress={onClose}
        activeOpacity={0.8}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={t("close")}
      >
        <MaterialIcons
          name="close"
          size={moderateWidthScale(22)}
          color={theme.white}
        />
      </TouchableOpacity>
    </View>
  );
}

export default function LocalVideoPreviewModal({
  visible,
  uri,
  onClose,
}: LocalVideoPreviewModalProps) {
  if (!visible || !uri) return null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <PreviewPlayer uri={uri} onClose={onClose} />
    </Modal>
  );
}
