import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "@/src/hooks/hooks";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { setGuestModeModalVisible } from "@/src/state/slices/generalSlice";
import { saveJobPost, unsaveJobPost } from "@/src/services/jobService";
import type { JobPost } from "@/src/types/jobs";
import {
  getJobErrorMessage,
  getJobErrorStatus,
} from "@/src/utils/jobHelpers";

/**
 * Bookmark on a job (Find Jobs, Saved Jobs, job detail). Guests are asked
 * to sign in. The screens update their card from subscribeToJobSavedChanges;
 * `onNoLongerOpen` runs when saving gets a 404 (post closed meanwhile).
 */
export function useJobSaveToggle(onNoLongerOpen?: (post: JobPost) => void) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isGuest = useAppSelector((s) => s.user.isGuest);
  const { showBanner } = useNotificationContext();
  const [savingIds, setSavingIds] = useState<Record<number, boolean>>({});
  const inFlight = useRef(new Set<number>());

  const toggleSave = useCallback(
    async (post: JobPost) => {
      if (isGuest) {
        dispatch(setGuestModeModalVisible(true));
        return;
      }
      if (inFlight.current.has(post.id)) return;
      inFlight.current.add(post.id);
      setSavingIds((prev) => ({ ...prev, [post.id]: true }));
      const wasSaved = post.isSaved === true;
      try {
        if (wasSaved) {
          await unsaveJobPost(post.id);
        } else {
          await saveJobPost(post.id);
        }
      } catch (error) {
        if (!wasSaved && getJobErrorStatus(error) === 404) {
          showBanner(
            t("findJobsNoLongerOpenTitle"),
            t("findJobsNoLongerOpenMessage"),
            "info",
          );
          onNoLongerOpen?.(post);
        } else {
          showBanner(
            t("findJobsSaveFailed"),
            getJobErrorMessage(error, t("somethingWentWrong")),
            "error",
          );
        }
      } finally {
        inFlight.current.delete(post.id);
        setSavingIds((prev) => {
          const next = { ...prev };
          delete next[post.id];
          return next;
        });
      }
    },
    [dispatch, isGuest, onNoLongerOpen, showBanner, t],
  );

  return { toggleSave, savingIds };
}
