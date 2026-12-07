import * as ImagePicker from "expo-image-picker";
import { Alert, AppState, Platform } from "react-native";
import i18n from "i18next";
import Logger from "@/src/services/logger";
import { recordFirebaseError } from "@/src/services/firebaseMonitoring";

/**
 * Use these instead of ImagePicker.launchImageLibraryAsync / launchCameraAsync.
 *
 * - Shows the "just a moment" loader (PickerProcessingOverlay) while a launch
 *   is pending. Large photos (50/200 MP) are re-encoded after picking and that
 *   takes seconds; without feedback users tap again.
 * - A second launch while one is running never reaches the native module
 *   (Android cancels it at once, iOS loses the first result).
 * - iOS: waits for the picker sheet to finish closing before returning a
 *   result, so a crop editor (RN Modal) opened next is not dropped by UIKit.
 * - Reports a picker that returns "canceled" without ever opening (the
 *   Android stuck-picker bug) to Crashlytics, and on the second one in a row
 *   tells the user to reopen the app instead of doing nothing.
 */

type Kind = "library" | "camera";
export type PickerLoaderEvent = "start" | "busy" | "idle";
type Listener = (event: PickerLoaderEvent) => void;

/** A real user cancel takes longer than this (the picker has to open first). */
const SILENT_CANCEL_MS = 600;
/** iOS: picker sheet dismiss animation. */
const IOS_DISMISS_WAIT_MS = 600;
/**
 * How long a running launch blocks a new one, counted from its start or from
 * the app coming back to the front. Never forever: a launch that is lost
 * natively must not block every later tap. On iOS only double taps need it.
 */
const BUSY_MS = Platform.OS === "ios" ? 1500 : 30000;

// Plain object + plain functions (no module `let` read inside hooks):
// React Compiler rewrote that pattern before (see selfieCamera.tsx).
const state: {
  /** Newest running launch, 0 when none. */
  activeId: number;
  lastId: number;
  activeSince: number;
  leftAppAt: number;
  listener: Listener | null;
  silentCancels: number;
} = {
  activeId: 0,
  lastId: 0,
  activeSince: 0,
  leftAppAt: 0,
  listener: null,
  silentCancels: 0,
};

AppState.addEventListener("change", (next) => {
  if (next === "active") state.activeSince = Date.now();
  else state.leftAppAt = Date.now();
});

/** Used by PickerProcessingOverlay only. */
export function setPickerLoaderListener(listener: Listener | null) {
  state.listener = listener;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function reportSilentCancel(kind: Kind, elapsed: number) {
  state.silentCancels += 1;
  const message = `image_picker_silent_cancel kind=${kind} os=${Platform.OS} v=${Platform.Version} ms=${elapsed} streak=${state.silentCancels}`;
  Logger.warn(message);
  recordFirebaseError(
    new Error("Image picker returned canceled without opening"),
    message,
  );
  if (state.silentCancels >= 2) {
    state.silentCancels = 0;
    Alert.alert(
      i18n.t("photoPickerStuckTitle"),
      i18n.t("photoPickerStuckMessage"),
    );
  }
}

async function run(
  kind: Kind,
  launch: () => Promise<ImagePicker.ImagePickerResult>,
): Promise<ImagePicker.ImagePickerResult> {
  const startedAt = Date.now();
  if (state.activeId && startedAt - state.activeSince < BUSY_MS) {
    state.listener?.("busy");
    return { canceled: true, assets: null };
  }

  const id = ++state.lastId;
  state.activeId = id;
  state.activeSince = startedAt;
  state.listener?.("start");
  try {
    const result = await launch();
    const elapsed = Date.now() - startedAt;
    const neverOpened =
      result.canceled &&
      elapsed < SILENT_CANCEL_MS &&
      state.leftAppAt < startedAt;
    if (neverOpened) reportSilentCancel(kind, elapsed);
    else state.silentCancels = 0;
    if (!result.canceled && Platform.OS === "ios") {
      await wait(IOS_DISMISS_WAIT_MS);
    }
    return result;
  } finally {
    // A lost older launch that settles late must not end a newer one.
    if (state.activeId === id) {
      state.activeId = 0;
      state.listener?.("idle");
    }
  }
}

export function launchImageLibraryAsync(
  options?: ImagePicker.ImagePickerOptions,
): Promise<ImagePicker.ImagePickerResult> {
  return run("library", () => ImagePicker.launchImageLibraryAsync(options));
}

export function launchCameraAsync(
  options?: ImagePicker.ImagePickerOptions,
): Promise<ImagePicker.ImagePickerResult> {
  return run("camera", () => ImagePicker.launchCameraAsync(options));
}
