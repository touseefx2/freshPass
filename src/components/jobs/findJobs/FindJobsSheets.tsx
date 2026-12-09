import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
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
import type {
  JobExperienceLevel,
  JobPayPeriod,
} from "@/src/types/jobs";
import {
  JOB_EXPERIENCE_LABEL_KEYS,
  JOB_EXPERIENCE_LEVELS,
  JOB_PAY_PERIOD_LABEL_KEYS,
  JOB_PAY_PERIODS,
} from "@/src/utils/jobHelpers";

/** Filters sheet values (backend guide 12-09, section 3). */
export interface JobFilters {
  categoryId: number | null;
  experience: JobExperienceLevel | null;
  /** true = license needed, false = no license needed, null = any */
  license: boolean | null;
  payPeriod: JobPayPeriod | null;
  /** Digits as typed; sent only with a pay period */
  minPay: string;
}

export const EMPTY_JOB_FILTERS: JobFilters = {
  categoryId: null,
  experience: null,
  license: null,
  payPeriod: null,
  minPay: "",
};

/** How many filters are on (badge on the Filters button). */
export function countJobFilters(f: JobFilters): number {
  return [
    f.categoryId != null,
    f.experience != null,
    f.license != null,
    f.payPeriod != null,
  ].filter(Boolean).length;
}

export const JOB_RADIUS_OPTIONS = [5, 10, 25, 50, 100] as const;
export const JOB_DEFAULT_RADIUS = 25;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    section: { gap: moderateHeightScale(10), marginTop: moderateHeightScale(18) },
    sectionTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
    },
    chip: {
      minHeight: heightScale(38),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(999),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    chipOn: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.darkGreen,
    },
    chipText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    chipTextOn: { color: theme.white },
    clearRow: {
      alignSelf: "flex-end",
      minHeight: heightScale(36),
      justifyContent: "center",
    },
    clearText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.jobGoldText,
      textDecorationLine: "underline",
    },
    input: {
      minHeight: heightScale(48),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    inputDisabled: { opacity: 0.5 },
    inputRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    inputPrefix: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    hint: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    // ── Radius / location rows
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(52),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.borderNormal,
    },
    rowText: {
      flex: 1,
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    rowSub: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    searchBtn: {
      minHeight: heightScale(48),
      paddingHorizontal: moderateWidthScale(16),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    searchBtnText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    error: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.red,
    },
  });

function useSheetStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

function Chip({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { styles } = useSheetStyles();
  return (
    <TouchableOpacity
      style={[styles.chip, selected && styles.chipOn, disabled && styles.inputDisabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.75}
      pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// ── Filters ──────────────────────────────────────────────────────────

export function JobFiltersSheet({
  visible,
  value,
  categories,
  categoriesLoading,
  onApply,
  onClose,
}: {
  visible: boolean;
  value: JobFilters;
  categories: { id: number; name: string }[];
  categoriesLoading: boolean;
  onApply: (next: JobFilters) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useSheetStyles();
  const [draft, setDraft] = useState<JobFilters>(value);

  // Each open starts from what is applied now
  useEffect(() => {
    if (visible) setDraft(value);
  }, [visible, value]);

  const set = (patch: Partial<JobFilters>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  const licenseOptions: { key: string; label: string; value: boolean | null }[] = [
    { key: "any", label: t("findJobsAny"), value: null },
    { key: "yes", label: t("findJobsLicenseNeeded"), value: true },
    { key: "no", label: t("jobNoLicenseNeeded"), value: false },
  ];

  return (
    <ModalizeBottomSheet
      visible={visible}
      onClose={onClose}
      title={t("findJobsFilters")}
      footerButtonTitle={t("findJobsShowJobs")}
      onFooterButtonPress={() =>
        onApply({
          ...draft,
          // Min pay only goes with a pay period
          minPay: draft.payPeriod ? draft.minPay.trim() : "",
        })
      }
      maxHeightPercent={0.88}
    >
      <TouchableOpacity
        style={styles.clearRow}
        onPress={() => setDraft(EMPTY_JOB_FILTERS)}
        activeOpacity={0.7}
        pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
        accessibilityRole="button"
      >
        <Text style={styles.clearText}>{t("findJobsClearAll")}</Text>
      </TouchableOpacity>

      <View style={[styles.section, { marginTop: 0 }]}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("jobCategory")}
        </Text>
        {categoriesLoading ? (
          <ActivityIndicator color={theme.darkGreen} />
        ) : (
          <View style={styles.chips}>
            <Chip
              label={t("findJobsAny")}
              selected={draft.categoryId == null}
              onPress={() => set({ categoryId: null })}
            />
            {categories.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                selected={draft.categoryId === c.id}
                onPress={() => set({ categoryId: c.id })}
              />
            ))}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("jobExperience")}
        </Text>
        <View style={styles.chips}>
          <Chip
            label={t("findJobsAny")}
            selected={draft.experience == null}
            onPress={() => set({ experience: null })}
          />
          {JOB_EXPERIENCE_LEVELS.map((level) => (
            <Chip
              key={level}
              label={t(JOB_EXPERIENCE_LABEL_KEYS[level])}
              selected={draft.experience === level}
              onPress={() => set({ experience: level })}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("jobLicense")}
        </Text>
        <View style={styles.chips}>
          {licenseOptions.map((o) => (
            <Chip
              key={o.key}
              label={o.label}
              selected={draft.license === o.value}
              onPress={() => set({ license: o.value })}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("jobPay")}
        </Text>
        <View style={styles.chips}>
          <Chip
            label={t("findJobsAny")}
            selected={draft.payPeriod == null}
            onPress={() => set({ payPeriod: null, minPay: "" })}
          />
          {JOB_PAY_PERIODS.map((period) => (
            <Chip
              key={period}
              label={t(JOB_PAY_PERIOD_LABEL_KEYS[period])}
              selected={draft.payPeriod === period}
              onPress={() => set({ payPeriod: period })}
            />
          ))}
        </View>
        <View style={styles.inputRow}>
          <Text style={styles.inputPrefix}>$</Text>
          <TextInput
            value={draft.minPay}
            onChangeText={(text) =>
              set({ minPay: text.replace(/[^0-9.]/g, "").slice(0, 7) })
            }
            editable={draft.payPeriod != null}
            placeholder={t("findJobsMinPay")}
            placeholderTextColor={theme.lightGreen5}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { flex: 1 },
              draft.payPeriod == null && styles.inputDisabled,
            ]}
            accessibilityLabel={t("findJobsMinPay")}
          />
        </View>
        <Text style={styles.hint}>{t("findJobsMinPayHint")}</Text>
      </View>
    </ModalizeBottomSheet>
  );
}

// ── Radius ("Within … miles") ────────────────────────────────────────

export function JobRadiusSheet({
  visible,
  value,
  onSelect,
  onClose,
}: {
  visible: boolean;
  value: number;
  onSelect: (miles: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useSheetStyles();
  return (
    <ModalizeBottomSheet
      visible={visible}
      onClose={onClose}
      title={t("findJobsDistance")}
    >
      {JOB_RADIUS_OPTIONS.map((miles) => {
        const selected = miles === value;
        return (
          <TouchableOpacity
            key={miles}
            style={styles.row}
            onPress={() => onSelect(miles)}
            activeOpacity={0.7}
            pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
          >
            <Text style={styles.rowText}>
              {t("findJobsWithinMiles", { count: miles })}
            </Text>
            {selected ? (
              <MaterialCommunityIcons
                name="check"
                size={moderateWidthScale(22)}
                color={theme.darkGreen}
              />
            ) : null}
          </TouchableOpacity>
        );
      })}
    </ModalizeBottomSheet>
  );
}

// ── Location ─────────────────────────────────────────────────────────

export function JobLocationSheet({
  visible,
  currentLabel,
  busy,
  onSearchCity,
  onUseCurrent,
  onAnyLocation,
  onClose,
}: {
  visible: boolean;
  /** Typed city now in use (prefills the box). */
  currentLabel: string | null;
  busy: boolean;
  /** Resolves true when the city was found. */
  onSearchCity: (text: string) => Promise<boolean>;
  onUseCurrent: () => Promise<boolean>;
  onAnyLocation: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useSheetStyles();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setText(currentLabel ?? "");
      setError(null);
    }
  }, [visible, currentLabel]);

  const submit = async () => {
    if (busy) return;
    if (!text.trim()) {
      setError(t("findJobsEnterCity"));
      return;
    }
    setError(null);
    const found = await onSearchCity(text);
    if (!found) setError(t("findJobsCityNotFound"));
  };

  const pickCurrent = async () => {
    if (busy) return;
    setError(null);
    const ok = await onUseCurrent();
    if (!ok) setError(t("findJobsLocationUnavailable"));
  };

  return (
    <ModalizeBottomSheet
      visible={visible}
      onClose={onClose}
      title={t("findJobsLocation")}
    >
      <View style={styles.inputRow}>
        <TextInput
          value={text}
          onChangeText={(v) => {
            setText(v);
            if (error) setError(null);
          }}
          placeholder={t("findJobsCityPlaceholder")}
          placeholderTextColor={theme.lightGreen5}
          style={[styles.input, { flex: 1 }]}
          returnKeyType="search"
          onSubmitEditing={() => void submit()}
          autoCorrect={false}
          maxLength={120}
          accessibilityLabel={t("findJobsCityPlaceholder")}
        />
        <TouchableOpacity
          style={styles.searchBtn}
          onPress={() => void submit()}
          disabled={busy}
          activeOpacity={0.8}
          pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
          accessibilityRole="button"
          accessibilityState={{ busy }}
        >
          {busy ? (
            <ActivityIndicator color={theme.white} />
          ) : (
            <Text style={styles.searchBtnText}>{t("findJobsSearch")}</Text>
          )}
        </TouchableOpacity>
      </View>
      {error ? (
        <Text style={[styles.error, { marginTop: moderateHeightScale(8) }]}>
          {error}
        </Text>
      ) : null}

      <View style={{ marginTop: moderateHeightScale(12) }}>
        <TouchableOpacity
          style={styles.row}
          onPress={() => void pickCurrent()}
          disabled={busy}
          activeOpacity={0.7}
          pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons
            name="crosshairs-gps"
            size={moderateWidthScale(22)}
            color={theme.darkGreen}
          />
          <Text style={styles.rowText}>{t("findJobsUseCurrentLocation")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.row}
          onPress={onAnyLocation}
          disabled={busy}
          activeOpacity={0.7}
          pressRetentionOffset={SHEET_ROW_PRESS_RETENTION}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons
            name="earth"
            size={moderateWidthScale(22)}
            color={theme.darkGreen}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.rowText}>{t("findJobsAnyLocation")}</Text>
            <Text style={styles.rowSub}>{t("findJobsAnyLocationHint")}</Text>
          </View>
        </TouchableOpacity>
      </View>
    </ModalizeBottomSheet>
  );
}
