import i18n from "i18next";
import * as Updates from "expo-updates";
import { Alert } from "react-native";
import { isRTL, setupRTL } from "@/src/constant/functions";
import Logger from "@/src/services/logger";
import { setLanguage } from "@/src/state/slices/generalSlice";
import { persistor, type AppDispatch } from "@/src/state/store";

/** Languages the app ships, each with its name in its own language */
export const APP_LANGUAGES = [
  { code: "en", nameKey: "langNameEnglish", nativeName: "English" },
  { code: "fr", nameKey: "langNameFrench", nativeName: "Français" },
  { code: "es", nameKey: "langNameSpanish", nativeName: "Español" },
  { code: "de", nameKey: "langNameGerman", nativeName: "Deutsch" },
  { code: "ja", nameKey: "langNameJapanese", nativeName: "日本語" },
  { code: "ar", nameKey: "langNameArabic", nativeName: "العربية" },
] as const;

/**
 * Switches the app language and saves it (kept across logout). Arabic ↔ other
 * languages flips the layout direction, which only applies after a reload.
 */
export const applyAppLanguage = async (
  langCode: string,
  dispatch: AppDispatch,
) => {
  await i18n.changeLanguage(langCode);
  dispatch(setLanguage(langCode));

  if (setupRTL(langCode)) {
    // Save the new language before the reload reads it back
    try {
      await persistor.flush();
    } catch (error) {
      Logger.warn("Language: persistor.flush failed", error);
    }
    try {
      await Updates.reloadAsync();
    } catch (error) {
      Logger.warn(
        "Could not reload app. RTL change will apply on next restart:",
        error,
      );
    }
  }
};

/**
 * Picks a language from a menu. Arabic ↔ other languages restarts the app, so
 * that asks first (Cancel / Restart), same as the Account language screen.
 */
export const requestAppLanguage = (
  langCode: string,
  currentLanguage: string,
  dispatch: AppDispatch,
) => {
  if (langCode === currentLanguage) return;

  if (isRTL(langCode) !== isRTL(currentLanguage)) {
    Alert.alert(i18n.t("restartRequired"), i18n.t("restartRequiredMessage"), [
      { text: i18n.t("cancel"), style: "cancel" },
      {
        text: i18n.t("restart"),
        onPress: () => void applyAppLanguage(langCode, dispatch),
      },
    ]);
    return;
  }

  void applyAppLanguage(langCode, dispatch);
};
