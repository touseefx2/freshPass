import React, { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import { moderateHeightScale } from "@/src/theme/dimensions";
import ModalizeBottomSheet from "@/src/components/modalizeBottomSheet";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { InfoNote } from "@/src/components/reelFlow/flowParts";
import { FlowTextField } from "@/src/components/reelFlow/detailsFields";
import { declineSharedReel } from "@/src/services/sharedReelService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import Logger from "@/src/services/logger";
import type { SharedReel } from "@/src/types/sharedReel";

/** Reason limit from the backend guide (B6: max 255) */
const REASON_MAX = 255;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    intro: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(14),
    },
    errorNote: {
      marginTop: moderateHeightScale(4),
      marginBottom: moderateHeightScale(12),
    },
    actions: {
      marginTop: moderateHeightScale(8),
      gap: moderateHeightScale(4),
    },
    declineButton: {
      borderColor: theme.red,
    },
  });

/** Decline a member video (B6). The optional reason is shown to the member. */
export default function DeclineSubmissionSheet({
  visible,
  submission,
  onClose,
  onDone,
  onStale,
}: {
  visible: boolean;
  submission: SharedReel | null;
  onClose: () => void;
  onDone: (updated: SharedReel) => void;
  /** Already answered / expired (422) or gone (404): parent closes + reloads */
  onStale: (message: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const submissionId = submission?.id ?? null;
  useEffect(() => {
    if (!visible) return;
    setReason("");
    setReasonError(null);
    setFormError(null);
  }, [visible, submissionId]);

  const memberName =
    submission?.member?.name?.trim() || t("srSubMemberFallbackName");

  const handleDecline = async () => {
    if (!submission || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setReasonError(null);
    setFormError(null);
    try {
      const updated = await declineSharedReel(submission.id, reason);
      onDone(updated);
    } catch (err) {
      Logger.warn("Decline shared reel failed:", err);
      const fieldError = getApiFieldError(err, "reason");
      const e = err as {
        status?: number;
        data?: { message?: string };
        message?: string;
      } | null;
      // Answered elsewhere / expired (plain 422) or gone (404): card is stale
      if (e?.status === 404 || (e?.status === 422 && !fieldError)) {
        onStale(e?.data?.message || e?.message || t("somethingWentWrong"));
        return;
      }
      setReasonError(fieldError);
      setFormError(
        fieldError
          ? null
          : e?.data?.message || e?.message || t("somethingWentWrong"),
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <ModalizeBottomSheet
      visible={visible}
      onClose={onClose}
      title={t("srSubDeclineSheetTitle")}
      dismissible={!busy}
      maxHeightPercent={0.85}
    >
      <Text style={styles.intro}>
        {t("srSubDeclineSheetIntro", { name: memberName })}
      </Text>

      <FlowTextField
        label={t("srSubDeclineReasonLabel")}
        value={reason}
        onChangeText={(text) => {
          setReason(text);
          if (reasonError) setReasonError(null);
        }}
        placeholder={t("srSubDeclineReasonPlaceholder")}
        multiline
        maxCount={REASON_MAX}
        helper={t("srSubDeclineReasonHelper")}
        error={reasonError}
        editable={!busy}
      />

      {formError ? (
        <InfoNote
          tone="error"
          icon="error-outline"
          text={formError}
          style={styles.errorNote}
        />
      ) : null}

      <View style={styles.actions}>
        <FlowButton
          label={t("srSubDeclineVideo")}
          icon="block"
          variant="outline"
          danger
          loading={busy}
          onPress={() => void handleDecline()}
          style={styles.declineButton}
        />
        <FlowButton
          label={t("cancel")}
          variant="text"
          disabled={busy}
          onPress={onClose}
        />
      </View>
    </ModalizeBottomSheet>
  );
}
