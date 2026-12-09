import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import ModalizeBottomSheet, {
  SHEET_ROW_PRESS_RETENTION,
} from "@/src/components/modalizeBottomSheet";
import FloatingInput from "@/src/components/floatingInput";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import type { PlacePrediction } from "@/src/types/location";
import type { JobSearchPlace } from "@/src/hooks/useJobSearchLocation";
import {
  fetchPlaceDetails,
  fetchSuggestions,
  getSuggestionErrorMessage,
  logPlacesApiFailure,
  resolvePlaceDetailsError,
  resolveSuggestionError,
} from "@/src/services/googlePlacesApi";

/**
 * Find Jobs location sheet: Google place suggestions like Explore's
 * location screen (user 12-09), plus "Use my current location" and
 * "Any location" (no location = every open job).
 */

const SUGGEST_DEBOUNCE_MS = 250;
const newSessionToken = () =>
  Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);

/** "Tampa, FL" from "Tampa" + "FL, USA"; the full text otherwise. */
function placeLabel(prediction: PlacePrediction): string {
  const main = prediction.structured_formatting?.main_text;
  const secondary = prediction.structured_formatting?.secondary_text;
  if (!main) return prediction.description;
  const region = secondary?.split(",")[0]?.trim();
  return region && region !== "USA" ? `${main}, ${region}` : main;
}

const ICON_DISC = widthScale(40);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    suggestions: {
      marginTop: moderateHeightScale(10),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      overflow: "hidden",
    },
    suggestion: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(48),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.borderNormal,
    },
    suggestionText: { flex: 1, minWidth: 0 },
    suggestionMain: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    suggestionSub: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    info: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
      paddingVertical: moderateHeightScale(14),
      paddingHorizontal: moderateWidthScale(12),
    },
    error: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.red,
      textAlign: "center",
      paddingVertical: moderateHeightScale(12),
      paddingHorizontal: moderateWidthScale(12),
    },
    loader: { paddingVertical: moderateHeightScale(14) },
    options: {
      marginTop: moderateHeightScale(16),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.surfaceRaised,
      borderWidth: 1,
      borderColor: theme.borderLight,
      overflow: "hidden",
    },
    option: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(60),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
    },
    optionDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.borderNormal,
    },
    disc: {
      width: ICON_DISC,
      height: ICON_DISC,
      borderRadius: ICON_DISC / 2,
      backgroundColor: theme.jobBadgeGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    optionText: { flex: 1, minWidth: 0, gap: moderateHeightScale(2) },
    optionTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    optionSub: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });

export function JobLocationSheet({
  visible,
  place,
  busy,
  onPickPlace,
  onUseCurrent,
  onAnyLocation,
  onClose,
}: {
  visible: boolean;
  /** Location in use now (null = any location). */
  place: JobSearchPlace | null;
  /** Reading the phone location. */
  busy: boolean;
  onPickPlace: (next: {
    latitude: number;
    longitude: number;
    label: string;
  }) => void;
  /** Resolves false when the phone location couldn't be read. */
  /** Not ok → the message says why (location off, permission denied…). */
  onUseCurrent: () => Promise<{ ok: true } | { ok: false; message: string }>;
  onAnyLocation: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [query, setQuery] = useState("");
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const sessionRef = useRef(newSessionToken());
  const requestRef = useRef(0);

  // Each open starts clean with a new Places session
  useEffect(() => {
    if (!visible) return;
    setQuery("");
    setPredictions([]);
    setError(null);
    setPicking(null);
    sessionRef.current = newSessionToken();
  }, [visible]);

  useEffect(() => {
    const text = query.trim();
    if (!text) {
      requestRef.current += 1;
      setPredictions([]);
      setLoading(false);
      return;
    }
    const request = ++requestRef.current;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetchSuggestions(text, sessionRef.current);
        if (request !== requestRef.current) return;
        if (response.status === "OK" || response.status === "ZERO_RESULTS") {
          setPredictions(response.predictions);
          setError(null);
        } else {
          logPlacesApiFailure(
            "Autocomplete",
            response.status,
            response.errorMessage,
          );
          setPredictions([]);
          setError(
            getSuggestionErrorMessage(response.status, response.errorMessage),
          );
        }
      } catch (err) {
        if (request !== requestRef.current) return;
        logPlacesApiFailure(
          "Autocomplete",
          "EXCEPTION",
          err instanceof Error ? err.message : String(err),
        );
        setPredictions([]);
        setError(resolveSuggestionError(err));
      } finally {
        if (request === requestRef.current) setLoading(false);
      }
    }, SUGGEST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const pickSuggestion = async (prediction: PlacePrediction) => {
    if (picking || busy) return;
    setPicking(prediction.place_id);
    setError(null);
    try {
      const details = await fetchPlaceDetails(
        prediction.place_id,
        sessionRef.current,
      );
      if (details.latitude == null || details.longitude == null) {
        setError(t("unableToFetchPlaceDetails"));
        return;
      }
      onPickPlace({
        latitude: details.latitude,
        longitude: details.longitude,
        label: placeLabel(prediction),
      });
    } catch (err) {
      logPlacesApiFailure(
        "Place details",
        "EXCEPTION",
        err instanceof Error ? err.message : String(err),
      );
      setError(resolvePlaceDetailsError(err));
    } finally {
      setPicking(null);
      sessionRef.current = newSessionToken();
    }
  };

  const pickCurrent = async () => {
    if (busy || picking) return;
    setError(null);
    const result = await onUseCurrent();
    if (!result.ok) setError(result.message);
  };

  const typing = query.trim().length > 0;
  const phoneOn = place?.fromPhone === true;
  const anyOn = place == null;

  const check = (
    <MaterialCommunityIcons
      name="check-circle"
      size={moderateWidthScale(22)}
      color={theme.darkGreen}
    />
  );

  return (
    <ModalizeBottomSheet
      visible={visible}
      onClose={onClose}
      title={t("findJobsLocation")}
      maxHeightPercent={0.9}
    >
      <FloatingInput
        label={t("enterNewLocation")}
        value={query}
        onChangeText={setQuery}
        placeholder={t("enterNewLocation")}
        placeholderTextColor={theme.lightGreen}
        autoCorrect={false}
        returnKeyType="search"
        onClear={() => {
          setQuery("");
          setPredictions([]);
          setError(null);
        }}
        renderLeftAccessory={() => (
          <Feather
            name="search"
            size={moderateWidthScale(18)}
            color={theme.darkGreen}
          />
        )}
      />

      {typing || error ? (
        <View style={styles.suggestions}>
          {loading ? (
            <View style={styles.loader}>
              <ActivityIndicator size="small" color={theme.darkGreen} />
            </View>
          ) : error ? (
            <Text style={styles.error}>{error}</Text>
          ) : predictions.length === 0 ? (
            <Text style={styles.info}>{t("noResultsRefineSearch")}</Text>
          ) : (
            predictions.map((prediction, index) => {
              const last = index === predictions.length - 1;
              const main =
                prediction.structured_formatting?.main_text ??
                prediction.description;
              const sub = prediction.structured_formatting?.secondary_text;
              return (
                <TouchableOpacity
                  key={prediction.place_id ?? String(index)}
                  style={[styles.suggestion, last && { borderBottomWidth: 0 }]}
                  onPress={() => void pickSuggestion(prediction)}
                  disabled={picking != null}
                  activeOpacity={0.7}
                  pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
                  accessibilityRole="button"
                  accessibilityLabel={prediction.description}
                >
                  <Feather
                    name="map-pin"
                    size={moderateWidthScale(16)}
                    color={theme.lightGreen}
                  />
                  <View style={styles.suggestionText}>
                    <Text style={styles.suggestionMain} numberOfLines={1}>
                      {main}
                    </Text>
                    {sub ? (
                      <Text style={styles.suggestionSub} numberOfLines={1}>
                        {sub}
                      </Text>
                    ) : null}
                  </View>
                  {picking === prediction.place_id ? (
                    <ActivityIndicator size="small" color={theme.darkGreen} />
                  ) : null}
                </TouchableOpacity>
              );
            })
          )}
        </View>
      ) : null}

      <View style={styles.options}>
        <TouchableOpacity
          style={styles.option}
          onPress={() => void pickCurrent()}
          disabled={busy || picking != null}
          activeOpacity={0.7}
          pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
          accessibilityRole="radio"
          accessibilityState={{ selected: phoneOn, busy }}
        >
          <View style={styles.disc}>
            <MaterialCommunityIcons
              name="crosshairs-gps"
              size={moderateWidthScale(20)}
              color={theme.darkGreen}
            />
          </View>
          <View style={styles.optionText}>
            <Text style={styles.optionTitle}>
              {t("findJobsUseCurrentLocation")}
            </Text>
            <Text style={styles.optionSub} numberOfLines={1}>
              {phoneOn && place ? place.label : t("findJobsCurrentLocationHint")}
            </Text>
          </View>
          {busy ? (
            <ActivityIndicator size="small" color={theme.darkGreen} />
          ) : phoneOn ? (
            check
          ) : null}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.option, styles.optionDivider]}
          onPress={onAnyLocation}
          disabled={busy || picking != null}
          activeOpacity={0.7}
          pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
          accessibilityRole="radio"
          accessibilityState={{ selected: anyOn }}
        >
          <View style={styles.disc}>
            <MaterialCommunityIcons
              name="earth"
              size={moderateWidthScale(20)}
              color={theme.darkGreen}
            />
          </View>
          <View style={styles.optionText}>
            <Text style={styles.optionTitle}>{t("findJobsAnyLocation")}</Text>
            <Text style={styles.optionSub} numberOfLines={1}>
              {t("findJobsAnyLocationHint")}
            </Text>
          </View>
          {anyOn ? check : null}
        </TouchableOpacity>
      </View>
    </ModalizeBottomSheet>
  );
}
