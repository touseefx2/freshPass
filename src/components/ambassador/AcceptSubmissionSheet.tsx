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
import {
  ChoiceChips,
  FlowTextField,
  SelectField,
} from "@/src/components/reelFlow/detailsFields";
import { useReelCategoryOptions } from "@/src/hooks/useReelCategoryOptions";
import { acceptSharedReel } from "@/src/services/sharedReelService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import Logger from "@/src/services/logger";
import type { SharedReel } from "@/src/types/sharedReel";

/** Caption limit from the backend guide (B5: max 2200) */
const CAPTION_MAX = 2200;

type FieldErrors = {
  category: string | null;
  caption: string | null;
  service: string | null;
};

const NO_ERRORS: FieldErrors = { category: null, caption: null, service: null };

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
  });

/**
 * "Publish & tag" sheet (B5): category, caption, optional service. The reel
 * goes live straight away with the member tagged.
 */
export default function AcceptSubmissionSheet({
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

  const {
    categoryId,
    categoryName,
    categories,
    loadingCategories,
    pickerOpen,
    togglePicker,
    selectCategory,
    services,
    serviceId,
    setServiceId,
  } = useReelCategoryOptions(visible);

  const [caption, setCaption] = useState("");
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  // Fresh form for each video
  const submissionId = submission?.id ?? null;
  // Starts on the member's last visit service (the pro can change it)
  const presetServiceId = submission?.service?.id ?? null;
  useEffect(() => {
    if (!visible) return;
    setCaption("");
    setErrors(NO_ERRORS);
    setFormError(null);
    setServiceId(presetServiceId);
  }, [visible, submissionId, presetServiceId, setServiceId]);

  const memberName =
    submission?.member?.name?.trim() || t("srSubMemberFallbackName");

  const handleSubmit = async () => {
    if (!submission || busyRef.current) return;
    const local: FieldErrors = {
      category: categoryId == null ? t("autoReelNeedCategory") : null,
      caption: caption.trim() ? null : t("srSubCaptionRequired"),
      service: null,
    };
    setFormError(null);
    if (local.category || local.caption) {
      setErrors(local);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setErrors(NO_ERRORS);
    try {
      const updated = await acceptSharedReel(submission.id, {
        category_id: categoryId!,
        caption,
        ...(serviceId != null ? { service_id: serviceId } : {}),
      });
      onDone(updated);
    } catch (err) {
      Logger.warn("Accept shared reel failed:", err);
      const fieldErrors: FieldErrors = {
        category: getApiFieldError(err, "category_id"),
        caption: getApiFieldError(err, "caption"),
        service: getApiFieldError(err, "service_id"),
      };
      const e = err as {
        status?: number;
        data?: { message?: string };
        message?: string;
      } | null;
      const hasFieldError = !!(
        fieldErrors.category ||
        fieldErrors.caption ||
        fieldErrors.service
      );
      const processingError = getApiFieldError(err, "media_asset_id");
      // Answered elsewhere / expired (plain 422) or gone (404): card is stale
      if (
        e?.status === 404 ||
        (e?.status === 422 && !hasFieldError && !processingError)
      ) {
        onStale(e?.data?.message || e?.message || t("somethingWentWrong"));
        return;
      }
      setErrors(fieldErrors);
      // Still processing comes on media_asset_id
      setFormError(
        hasFieldError
          ? null
          : processingError ||
              e?.data?.message ||
              e?.message ||
              t("somethingWentWrong"),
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
      title={t("srSubPublishSheetTitle")}
      dismissible={!busy}
      maxHeightPercent={0.92}
    >
      <Text style={styles.intro}>
        {t("srSubPublishSheetIntro", { name: memberName })}
      </Text>

      <SelectField
        label={t("category")}
        required
        value={categoryName || null}
        placeholder={t("selectCategory")}
        open={pickerOpen}
        loading={loadingCategories}
        options={categories}
        selectedId={categoryId}
        onToggle={() => void togglePicker()}
        onSelect={(cat) => {
          selectCategory(cat);
          setErrors((prev) => ({ ...prev, category: null }));
        }}
        helper={errors.category}
      />

      <FlowTextField
        label={t("srSubCaptionLabel")}
        required
        value={caption}
        onChangeText={(text) => {
          setCaption(text);
          if (errors.caption) setErrors((prev) => ({ ...prev, caption: null }));
        }}
        placeholder={t("srSubCaptionPlaceholder")}
        multiline
        maxCount={CAPTION_MAX}
        error={errors.caption}
        editable={!busy}
      />

      {services.length > 0 ? (
        <ChoiceChips
          label={t("serviceOptional")}
          options={services}
          selectedId={serviceId}
          onSelect={(id) => {
            setServiceId(id);
            if (errors.service) setErrors((prev) => ({ ...prev, service: null }));
          }}
        />
      ) : null}
      {errors.service ? (
        <InfoNote
          tone="error"
          icon="error-outline"
          text={errors.service}
          style={styles.errorNote}
        />
      ) : null}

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
          label={t("srSubPublishReel")}
          icon="publish"
          loading={busy}
          onPress={() => void handleSubmit()}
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
