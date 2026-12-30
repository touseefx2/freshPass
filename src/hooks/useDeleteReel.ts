import { useCallback } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { useAppDispatch } from "@/src/hooks/hooks";
import Logger from "@/src/services/logger";
import { deleteReel } from "@/src/services/reelsService";
import { setActionLoader } from "@/src/state/slices/generalSlice";

/**
 * Delete a reel after asking. The video stays in the media library.
 * Show it only where `canChangeReel` allows (staff: their own reels).
 *
 * `onGone` runs when the reel is no longer there: deleted now, or the server
 * answered 404 (`deleted` false: already gone or not theirs).
 */
export function useDeleteReel() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { showBanner } = useNotificationContext();

  return useCallback(
    (reelId: number | string, onGone: (deleted: boolean) => void) => {
      const run = async () => {
        // Covers the screen, so nobody leaves or taps twice meanwhile
        dispatch(setActionLoader(true));
        let deleted = true;
        try {
          await deleteReel(reelId);
        } catch (error: any) {
          if (error?.status !== 404) {
            Logger.error("Failed to delete reel:", error);
            showBanner(
              t("error"),
              error?.message || t("failedToDeleteReel"),
              "error",
              3000,
            );
            return;
          }
          deleted = false;
        } finally {
          dispatch(setActionLoader(false));
        }
        if (deleted) showBanner(t("success"), t("reelDeleted"), "success", 2500);
        else showBanner(t("reelsSvcReelNotFound"), "", "error", 3000);
        onGone(deleted);
      };

      Alert.alert(t("deleteReel"), t("deleteReelConfirm"), [
        { text: t("cancel"), style: "cancel" },
        { text: t("delete"), style: "destructive", onPress: () => void run() },
      ]);
    },
    [dispatch, showBanner, t],
  );
}
