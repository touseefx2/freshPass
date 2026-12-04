import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import AppImage from "@/src/components/AppImage";
import CustomToggle from "@/src/components/customToggle";
import FlowButton from "@/src/components/reelFlow/flowButton";
import {
  FlowCard,
  InfoNote,
  SectionLabel,
} from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  estimateCommissionPerSale,
  fetchProductAffiliateSettings,
  updateProductAffiliateSettings,
} from "@/src/services/affiliateService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { formatShopPrice } from "@/src/constants/demoShopProduct";
import { getUnitPrice } from "@/src/utils/shopProductHelpers";
import type { ProductAffiliateSettings } from "@/src/types/affiliateProgram";

/** UI suggestions only; chips outside the server's min–max are hidden. */
const SUGGESTED_RATES = [5, 10, 15, 20];
/** −/+ step for the custom rate */
const RATE_STEP = 1;

type LoadError = "notFound" | "forbidden" | "failed" | null;

/** 12.5 → "12.5", 10 → "10" */
const formatRate = (value: number) => String(Math.round(value * 100) / 100);

const sameRate = (a: number | null, b: number | null) =>
  a == null || b == null ? a === b : Math.abs(a - b) < 0.001;

/**
 * Pro side of the affiliate program (backend Phase 7 B1/B2): let affiliates
 * promote one product and set the commission. The commission comes out of
 * each sale automatically; pros never pay affiliates themselves.
 */
export default function ProductAffiliateScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const productId = typeof id === "string" && id.trim() ? id.trim() : null;

  const isGuest = useAppSelector((s) => s.user.isGuest);
  const accessToken = useAppSelector((s) => s.user.accessToken);
  const userRole = useAppSelector((s) => s.user.userRole);
  const canLoad = !isGuest && !!accessToken && userRole === "business";
  const product = useAppSelector((s) =>
    productId
      ? s.inventory.products.find((p) => String(p.id) === productId)
      : undefined,
  );

  const [settings, setSettings] = useState<ProductAffiliateSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<LoadError>(null);
  const [enabled, setEnabled] = useState(false);
  const [rate, setRate] = useState<number | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!canLoad || !productId) {
      setLoading(false);
      setLoadError(!productId ? "notFound" : "forbidden");
      return;
    }
    const request = ++requestRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchProductAffiliateSettings(productId);
      if (request !== requestRef.current) return;
      setSettings(result);
      setEnabled(result.is_promotable);
      setRate(result.commission_percentage);
      setRateError(null);
      setFormError(null);
    } catch (err) {
      if (request !== requestRef.current || isRequestCanceled(err)) return;
      const status = (err as { status?: number } | null)?.status;
      if (status === 404) setLoadError("notFound");
      else if (status === 403) setLoadError("forbidden");
      else {
        Logger.error("Product affiliate settings failed:", err);
        setLoadError("failed");
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [canLoad, productId]);

  useEffect(() => {
    void load();
  }, [load]);

  const min = settings?.min_percentage ?? null;
  const max = settings?.max_percentage ?? null;
  const lowest = min ?? RATE_STEP;
  const highest = max ?? 100;
  const chips = SUGGESTED_RATES.filter(
    (value) => (min == null || value >= min) && (max == null || value <= max),
  );
  const outOfRange =
    rate != null && ((min != null && rate < min) || (max != null && rate > max));

  const unitPrice = product ? getUnitPrice(product).price : null;
  const perSale =
    enabled && rate != null && !outOfRange
      ? estimateCommissionPerSale(unitPrice, rate)
      : null;
  const notListed = !!product && !(product.showInMarketplace && product.published);

  const dirty =
    !!settings &&
    (enabled !== settings.is_promotable ||
      (enabled && !sameRate(rate, settings.commission_percentage)));

  const pickRate = (value: number) => {
    setRate(value);
    setRateError(null);
    setFormError(null);
  };

  const step = (direction: 1 | -1) => {
    // Nothing picked yet: start from the first suggestion (or the minimum)
    const next =
      rate == null
        ? (chips[0] ?? lowest)
        : Math.round((rate + direction * RATE_STEP) * 100) / 100;
    pickRate(Math.min(highest, Math.max(lowest, next)));
  };

  const toggle = (value: boolean) => {
    if (saving) return;
    setEnabled(value);
    setRateError(null);
    setFormError(null);
  };

  const handleSave = async () => {
    if (!productId || !settings || savingRef.current) return;
    if (enabled) {
      if (rate == null) {
        setRateError(t("afpProRateRequired"));
        return;
      }
      if (outOfRange && min != null && max != null) {
        setRateError(
          t("afpProRateRange", { min: formatRate(min), max: formatRate(max) }),
        );
        return;
      }
    }
    savingRef.current = true;
    setSaving(true);
    setRateError(null);
    setFormError(null);
    try {
      const saved = await updateProductAffiliateSettings(
        productId,
        enabled
          ? { is_promotable: true, commission_percentage: rate }
          : { is_promotable: false },
        settings,
      );
      setSettings(saved);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showBanner(
        t("success"),
        saved.is_promotable ? t("afpProSettingsSavedOn") : t("afpProSettingsSavedOff"),
        "success",
        3000,
      );
      router.back();
    } catch (err) {
      Logger.warn("Save product affiliate settings failed:", err);
      const fieldError =
        getApiFieldError(err, "commission_percentage") ||
        getApiFieldError(err, "is_promotable");
      const e = err as { data?: { message?: string }; message?: string } | null;
      setRateError(fieldError);
      setFormError(
        fieldError ? null : e?.data?.message || e?.message || t("somethingWentWrong"),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const renderState = () => {
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (loadError === "notFound") {
      return (
        <ClassStateView
          icon="pricetag-outline"
          title={t("afpProProductNotFoundTitle")}
          message={t("afpProProductNotFoundText")}
        />
      );
    }
    if (loadError === "forbidden") {
      return (
        <ClassStateView
          icon="storefront-outline"
          title={t("afpProOwnersOnlyTitle")}
          message={t("afpProOwnersOnlyText")}
        />
      );
    }
    return (
      <ClassStateView
        icon="cloud-offline-outline"
        title={t("afpProSettingsLoadError")}
        actionLabel={t("retry")}
        actionIcon="refresh"
        onAction={() => void load()}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpProProductSettingsTitle")} />
      {loading || loadError || !settings ? (
        <View style={styles.stateWrap}>{renderState()}</View>
      ) : (
        <KeyboardAwareScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + moderateHeightScale(24) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bottomOffset={moderateHeightScale(32)}
        >
          {product ? (
            <FlowCard style={styles.productCard}>
              <View style={styles.thumb}>
                {product.imageUri ? (
                  <AppImage
                    uri={product.imageUri}
                    style={styles.thumbImage}
                    resizeMode="cover"
                  />
                ) : (
                  <MaterialIcons
                    name="shopping-bag"
                    size={iconScale(26)}
                    color={theme.lightGreen4}
                  />
                )}
              </View>
              <View style={styles.productBody}>
                <Text style={styles.productName} numberOfLines={2}>
                  {product.name}
                </Text>
                {unitPrice != null ? (
                  <Text style={styles.productMeta}>{formatShopPrice(unitPrice)}</Text>
                ) : null}
                <View style={styles.statusRow}>
                  <MaterialIcons
                    name={settings.is_promotable ? "check-circle" : "remove-circle-outline"}
                    size={iconScale(15)}
                    color={settings.is_promotable ? theme.successGreen : theme.lightGreen}
                  />
                  <Text style={styles.statusText} numberOfLines={1}>
                    {settings.is_promotable && settings.commission_percentage != null
                      ? t("afpProStatusOn", {
                          rate: formatRate(settings.commission_percentage),
                        })
                      : t("afpProStatusOff")}
                  </Text>
                </View>
              </View>
            </FlowCard>
          ) : null}

          <Text style={styles.intro}>{t("afpProSettingsIntro")}</Text>

          {notListed ? (
            <InfoNote
              tone="warm"
              icon="warning-amber"
              title={t("afpProNotListedTitle")}
              text={t("afpProNotListedText")}
              style={styles.note}
            />
          ) : null}

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => toggle(!enabled)}
            disabled={saving}
            style={[styles.toggleCard, enabled && styles.toggleCardOn]}
            accessibilityRole="switch"
            accessibilityState={{ checked: enabled, disabled: saving }}
            accessibilityLabel={`${t("afpProAllowToggle")}. ${t("afpProAllowToggleHint")}`}
          >
            <View style={[styles.toggleIcon, enabled && styles.toggleIconOn]}>
              <MaterialIcons
                name="loyalty"
                size={iconScale(22)}
                color={enabled ? theme.white : theme.darkGreen}
              />
            </View>
            <View style={styles.toggleText}>
              <Text style={styles.toggleTitle}>{t("afpProAllowToggle")}</Text>
              <Text style={styles.toggleHint}>{t("afpProAllowToggleHint")}</Text>
            </View>
            <CustomToggle
              value={enabled}
              onValueChange={toggle}
              disabled={saving}
              activeTrackColor={theme.buttonBack}
            />
          </TouchableOpacity>

          {enabled ? (
            <View style={styles.section}>
              <SectionLabel
                label={t("afpProCommissionLabel")}
                meta={
                  min != null && max != null
                    ? t("afpProRateRangeShort", {
                        min: formatRate(min),
                        max: formatRate(max),
                      })
                    : null
                }
                required
              />
              {chips.length ? (
                <View style={styles.chips}>
                  {chips.map((value) => {
                    const active = sameRate(rate, value);
                    return (
                      <TouchableOpacity
                        key={value}
                        activeOpacity={0.8}
                        onPress={() => pickRate(value)}
                        disabled={saving}
                        style={[styles.chip, active && styles.chipActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={t("afpProRateValue", { rate: formatRate(value) })}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {t("afpProRateValue", { rate: formatRate(value) })}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}

              <FlowCard style={[styles.stepperCard, rateError && styles.stepperCardError]}>
                <Text style={styles.stepperLabel}>{t("afpProCustomRate")}</Text>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => step(-1)}
                    disabled={saving || (rate != null && rate <= lowest)}
                    style={[
                      styles.stepBtn,
                      rate != null && rate <= lowest && styles.stepBtnDisabled,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={t("afpProRateDecrease")}
                  >
                    <MaterialIcons name="remove" size={iconScale(22)} color={theme.darkGreen} />
                  </TouchableOpacity>
                  <Text
                    style={styles.stepValue}
                    accessibilityLiveRegion="polite"
                    accessibilityLabel={
                      rate != null
                        ? t("afpProRateValue", { rate: formatRate(rate) })
                        : t("afpProRateNotSet")
                    }
                  >
                    {rate != null ? t("afpProRateValue", { rate: formatRate(rate) }) : "—"}
                  </Text>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => step(1)}
                    disabled={saving || (rate != null && rate >= highest)}
                    style={[
                      styles.stepBtn,
                      rate != null && rate >= highest && styles.stepBtnDisabled,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={t("afpProRateIncrease")}
                  >
                    <MaterialIcons name="add" size={iconScale(22)} color={theme.darkGreen} />
                  </TouchableOpacity>
                </View>
              </FlowCard>
              {rateError ? <Text style={styles.errorText}>{rateError}</Text> : null}
              {perSale != null ? (
                <Text style={styles.perSale}>
                  {t("afpProPerSaleEstimate", { amount: formatShopPrice(perSale) })}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.notes}>
            <InfoNote icon="schedule" text={t("afpProNoteFutureSales")} />
            {settings.is_promotable && !enabled ? (
              <InfoNote tone="warm" icon="link-off" text={t("afpProNoteTurnOff")} />
            ) : null}
            <InfoNote icon="storefront" text={t("afpProNoteMarketplaceOnly")} />
            <InfoNote icon="payments" text={t("afpProNoteAutoCommission")} />
          </View>

          {formError ? (
            <InfoNote
              tone="error"
              icon="error-outline"
              text={formError}
              style={styles.note}
            />
          ) : null}

          <FlowButton
            label={t("save")}
            icon="check"
            loading={saving}
            disabled={!dirty}
            onPress={() => void handleSave()}
            style={styles.saveButton}
          />
        </KeyboardAwareScrollView>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    flex: {
      flex: 1,
    },
    stateWrap: {
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(20),
    },
    content: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(16),
      gap: moderateHeightScale(14),
    },
    productCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      padding: moderateWidthScale(12),
    },
    thumb: {
      width: moderateWidthScale(64),
      height: moderateWidthScale(64),
      borderRadius: moderateWidthScale(12),
      overflow: "hidden",
      backgroundColor: theme.lightGreen07,
      alignItems: "center",
      justifyContent: "center",
    },
    thumbImage: {
      width: "100%",
      height: "100%",
    },
    productBody: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    productName: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    productMeta: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
    },
    statusText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    intro: {
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    note: {
      marginTop: 0,
    },
    toggleCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: 64,
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    toggleCardOn: {
      borderColor: theme.buttonBack,
    },
    toggleIcon: {
      width: moderateWidthScale(42),
      height: moderateWidthScale(42),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.lightGreen07,
      alignItems: "center",
      justifyContent: "center",
    },
    toggleIconOn: {
      backgroundColor: theme.buttonBack,
    },
    toggleText: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    toggleTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    toggleHint: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    section: {
      gap: moderateHeightScale(10),
    },
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(8),
    },
    chip: {
      minWidth: moderateWidthScale(64),
      minHeight: 44,
      paddingHorizontal: moderateWidthScale(16),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
    },
    chipActive: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.darkGreen,
    },
    chipText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    chipTextActive: {
      color: theme.white,
    },
    stepperCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(8),
      paddingHorizontal: moderateWidthScale(14),
    },
    stepperCardError: {
      borderColor: theme.red,
    },
    stepperLabel: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    stepper: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    stepBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.lightGreen05,
      alignItems: "center",
      justifyContent: "center",
    },
    stepBtnDisabled: {
      opacity: 0.4,
    },
    stepValue: {
      minWidth: moderateWidthScale(64),
      textAlign: "center",
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    errorText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.red,
    },
    perSale: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.orangeBrownText,
    },
    notes: {
      gap: moderateHeightScale(8),
    },
    saveButton: {
      marginTop: moderateHeightScale(6),
    },
  });
