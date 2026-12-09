import { useCallback, useEffect, useRef, useState } from "react";
import * as Location from "expo-location";
import { useTranslation } from "react-i18next";
import { handleLocationPermission } from "@/src/services/locationPermissionService";
import Logger from "@/src/services/logger";

/**
 * Find Jobs location (backend guide 12-09):
 * 1. On open, the phone's location when permission was already given.
 * 2. A typed city, turned into coordinates on the phone (geocodeAsync).
 * 3. Otherwise no location: the list shows every job, newest first.
 */

export interface JobSearchPlace {
  latitude: number;
  longitude: number;
  /** "Tampa, FL" */
  label: string;
  fromPhone: boolean;
}

const POSITION_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

async function readPhonePosition(): Promise<Location.LocationObject | null> {
  try {
    const cached = await Location.getLastKnownPositionAsync({
      maxAge: 10 * 60 * 1000,
    });
    if (cached) return cached;
    return await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        mayAllowReducedAccuracy: true,
      }),
      POSITION_TIMEOUT_MS,
    );
  } catch (error) {
    Logger.warn("Find Jobs: phone position failed", error);
    return null;
  }
}

/** "Tampa, FL" from the phone's reverse geocoder; null when it finds nothing. */
async function cityLabel(coords: {
  latitude: number;
  longitude: number;
}): Promise<string | null> {
  try {
    const results = await withTimeout(
      Location.reverseGeocodeAsync(coords, { timeout: 8000 }),
      POSITION_TIMEOUT_MS,
    );
    const address = results?.[0];
    if (!address) return null;
    const label = [address.city ?? address.subregion, address.region]
      .filter(Boolean)
      .join(", ");
    return label || null;
  } catch {
    return null;
  }
}

export type CityLookupResult = "found" | "not_found";

export function useJobSearchLocation() {
  const { t } = useTranslation();
  const [place, setPlace] = useState<JobSearchPlace | null>(null);
  /** True until the first phone read is done, so the list loads only once. */
  const [resolving, setResolving] = useState(true);
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const placeFromPhone = useCallback(async (): Promise<JobSearchPlace | null> => {
    const position = await readPhonePosition();
    if (!position) return null;
    const coords = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
    const label = (await cityLabel(coords)) ?? t("findJobsCurrentLocation");
    return { ...coords, label, fromPhone: true };
  }, [t]);

  // 1. Phone location, only when permission was already given (no prompt)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status === Location.PermissionStatus.GRANTED) {
          const next = await placeFromPhone();
          if (!cancelled && next) setPlace(next);
        }
      } catch (error) {
        Logger.warn("Find Jobs: permission check failed", error);
      } finally {
        if (!cancelled) setResolving(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [placeFromPhone]);

  /** "Use my current location" in the sheet (asks for permission if needed). */
  const pickCurrentLocation = useCallback(async (): Promise<boolean> => {
    setBusy(true);
    try {
      const permission = await handleLocationPermission();
      if (!permission.granted) return false;
      const next = await placeFromPhone();
      if (!next) return false;
      if (mountedRef.current) setPlace(next);
      return true;
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [placeFromPhone]);

  /** 2. A typed city → coordinates on the phone. */
  const searchCity = useCallback(
    async (text: string): Promise<CityLookupResult> => {
      const query = text.trim();
      if (!query) return "not_found";
      setBusy(true);
      try {
        const results = await withTimeout(
          Location.geocodeAsync(query),
          POSITION_TIMEOUT_MS,
        );
        const first = results?.[0];
        if (!first) return "not_found";
        if (mountedRef.current) {
          setPlace({
            latitude: first.latitude,
            longitude: first.longitude,
            label: query,
            fromPhone: false,
          });
        }
        return "found";
      } catch (error) {
        Logger.warn("Find Jobs: city lookup failed", error);
        return "not_found";
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [],
  );

  /** 3. No location: every open job, newest first. */
  const clearLocation = useCallback(() => setPlace(null), []);

  return {
    place,
    resolving,
    busy,
    pickCurrentLocation,
    searchCity,
    clearLocation,
  };
}
