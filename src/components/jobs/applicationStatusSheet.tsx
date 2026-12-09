import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import ModalizeBottomSheet, {
  SHEET_ROW_PRESS_RETENTION,
} from "@/src/components/modalizeBottomSheet";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import type { JobApplicationStatus } from "@/src/types/jobs";
import {
  JOB_APPLICATION_STATUSES,
  JOB_APPLICATION_STATUS_LABEL_KEYS,
} from "@/src/utils/jobHelpers";

/**
 * Owner picks an applicant's status (guide 12-09). Shortlisted, Hired and
 * Not selected notify the applicant; back to New sends nothing.
 */

const HINT_KEYS: Record<JobApplicationStatus, string> = {
  new: "jobAppStatusNewHint",
  shortlisted: "jobAppStatusShortlistedHint",
  hired: "jobAppStatusHiredHint",
  not_selected: "jobAppStatusNotSelectedHint",
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    intro: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      marginBottom: moderateHeightScale(6),
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(58),
      paddingVertical: moderateHeightScale(8),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.borderNormal,
    },
    rowText: { flex: 1, gap: moderateHeightScale(2) },
    label: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    hint: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });

export function ApplicationStatusSheet({
  visible,
  applicantName,
  current,
  onSelect,
  onClose,
}: {
  visible: boolean;
  applicantName: string;
  current: JobApplicationStatus | null;
  onSelect: (status: JobApplicationStatus) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <ModalizeBottomSheet
      visible={visible}
      onClose={onClose}
      title={t("jobAppStatusSheetTitle")}
    >
      <Text style={styles.intro}>
        {t("jobAppStatusSheetIntro", { name: applicantName })}
      </Text>
      {JOB_APPLICATION_STATUSES.map((status) => {
        const selected = status === current;
        return (
          <TouchableOpacity
            key={status}
            style={styles.row}
            onPress={() => onSelect(status)}
            activeOpacity={0.7}
            pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
          >
            <MaterialIcons
              name={selected ? "radio-button-checked" : "radio-button-unchecked"}
              size={moderateWidthScale(22)}
              color={theme.darkGreen}
            />
            <View style={styles.rowText}>
              <Text style={styles.label}>
                {t(JOB_APPLICATION_STATUS_LABEL_KEYS[status])}
              </Text>
              <Text style={styles.hint}>{t(HINT_KEYS[status])}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </ModalizeBottomSheet>
  );
}
