import React from "react";
import { StyleSheet, Text } from "react-native";
import * as Application from "expo-application";
import * as Updates from "expo-updates";
import Constants from "expo-constants";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import { fontSize, fonts } from "@/src/theme/fonts";
import { moderateHeightScale } from "@/src/theme/dimensions";

/**
 * "Version 1.1.3 (130) · Update Dec 1, 7:05 PM" at the bottom of Account,
 * so testers can tell which OTA update they are running.
 */
export default function AppVersionLabel() {
  const { t } = useTranslation();
  const version =
    Application.nativeApplicationVersion || Constants.expoConfig?.version || "";
  const build = Application.nativeBuildVersion;
  let label = t("appVersionLabel", {
    version: build ? `${version} (${build})` : version,
  });
  if (!Updates.isEmbeddedLaunch && Updates.createdAt) {
    label += ` · ${t("appUpdateLabel", {
      date: dayjs(Updates.createdAt).format("MMM D, h:mm A"),
    })}`;
  }
  return <Text style={styles.text}>{label}</Text>;
}

const styles = StyleSheet.create({
  text: {
    textAlign: "center",
    marginTop: moderateHeightScale(20),
    fontFamily: fonts.fontRegular,
    fontSize: fontSize.size11,
    color: "rgba(40, 54, 24, 0.45)",
  },
});
