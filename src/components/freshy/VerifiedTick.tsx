import React from "react";
import { View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";

/**
 * Blue verified rosette with a white check (Freshy only). The icon's check
 * is a cut-out, so a white disc sits behind it to keep the check white on
 * dark headers and videos.
 */
export default function VerifiedTick({ size }: { size: number }) {
  const { colors } = useTheme();
  const theme = colors as Theme;
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
      accessible
      accessibilityLabel="Verified"
    >
      <View
        style={{
          position: "absolute",
          width: size * 0.5,
          height: size * 0.5,
          borderRadius: size * 0.25,
          backgroundColor: theme.white,
        }}
      />
      <MaterialIcons name="verified" size={size} color={theme.verifiedBlue} />
    </View>
  );
}
