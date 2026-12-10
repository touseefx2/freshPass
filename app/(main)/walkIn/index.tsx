import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useNavigation, useRouter } from "expo-router";
import { usePreventRemove } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import FlowHeader from "@/src/components/reelFlow/flowHeader";
import FlowFooter from "@/src/components/reelFlow/flowFooter";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { FlowTitle, InfoNote } from "@/src/components/reelFlow/flowParts";
import { FlowTextField } from "@/src/components/reelFlow/detailsFields";
import { formatVisitMoney } from "@/src/components/afterVisit/afterVisitParts";
import {
  SelectRow,
  StaffGrid,
} from "@/src/components/ownerBooking/ownerBookingParts";
import { TanNote } from "@/src/components/checkIn/checkInParts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { resetToRoute } from "@/src/utils/navigation";
import { resolveStaffBusinessId } from "@/src/services/staffBusinessService";
import {
  CUSTOMER_SEARCH_PAGE_SIZE,
  fetchOwnerBookingServices,
  fetchOwnerBookingStaff,
  searchOwnerCustomers,
  type NewCustomerInput,
  type OwnerBookingCustomer,
  type OwnerBookingService,
  type OwnerBookingStaff,
} from "@/src/services/ownerBookingService";
import { addWalkIn, type ProPreference } from "@/src/services/checkInService";

/**
 * Appointment → Walk-In (client "Final Screens" 05–07): customer (new by
 * default, or an existing one) → services → Anyone Available / Specific Pro →
 * Check In. The guest joins the Checked-in list; no calendar time is booked
 * until a pro taps Take Client. One pro only: the pro step is skipped.
 */
type Step = "customer" | "services" | "pro";

const SEARCH_DEBOUNCE_MS = 300;
const PHONE_MAX = 20;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: theme.background },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(24),
      gap: moderateHeightScale(16),
    },
    content: {
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(18),
      paddingBottom: moderateHeightScale(28),
      gap: moderateHeightScale(18),
    },
    list: { gap: moderateHeightScale(10) },
    loadingRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(16),
    },
    muted: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
    },
    optInRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
      minHeight: moderateHeightScale(48),
    },
    optInText: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      lineHeight: fontSize.size20,
    },
    fullWidth: { alignSelf: "stretch" },
  });

export default function WalkInScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { showBanner } = useNotificationContext();
  const storeBusinessId = useAppSelector((state) => state.user.business_id);

  const [step, setStep] = useState<Step>("customer");

  // ── Form data ──────────────────────────────────────────────────────────
  const [staff, setStaff] = useState<OwnerBookingStaff[]>([]);
  const [services, setServices] = useState<OwnerBookingService[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  // One pro: no choice to make, the guest waits on that pro's list.
  const isSolo = staff.length === 1;
  const steps: Step[] = isSolo
    ? ["customer", "services"]
    : ["customer", "services", "pro"];
  const stepIndex = steps.indexOf(step);

  // ── Customer (new by default, like the client screen) ─────────────────
  const [customerMode, setCustomerMode] = useState<"existing" | "new">("new");
  const [customer, setCustomer] = useState<OwnerBookingCustomer | null>(null);
  const [newCustomer, setNewCustomer] = useState<NewCustomerInput>({
    name: "",
    phone: "",
    email: "",
  });
  const [newCustomerErrors, setNewCustomerErrors] = useState<
    Partial<Record<keyof NewCustomerInput, string>>
  >({});
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OwnerBookingCustomer[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchRequest = useRef(0);

  // ── Services, pro ──────────────────────────────────────────────────────
  const [serviceIds, setServiceIds] = useState<number[]>([]);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [preference, setPreference] = useState<ProPreference>("anyone");
  const [staffId, setStaffId] = useState<number | null>(null);
  const [proError, setProError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(main)/dashboard/(calendar)" as any);
  }, [router]);

  const loadFormData = useCallback(async () => {
    setDataLoading(true);
    setDataError(null);
    try {
      // Staff may not have the business id in the store yet.
      const businessId = await resolveStaffBusinessId(storeBusinessId);
      if (!businessId) {
        setDataError(t("oaNoBusiness"));
        return;
      }
      const [staffList, serviceList] = await Promise.all([
        fetchOwnerBookingStaff(businessId),
        fetchOwnerBookingServices(businessId),
      ]);
      setStaff(staffList);
      setServices(serviceList);
    } catch (error) {
      setDataError((error as Error)?.message || t("oaLoadError"));
    } finally {
      setDataLoading(false);
    }
  }, [storeBusinessId, t]);

  useEffect(() => {
    void loadFormData();
  }, [loadFormData]);

  // Existing-customer search, only while that list is open.
  const runSearch = useCallback(
    async (text: string, nextPage: number) => {
      const requestId = ++searchRequest.current;
      if (nextPage === 1) setSearching(true);
      else setLoadingMore(true);
      setSearchError(null);
      try {
        const response = await searchOwnerCustomers(text, nextPage);
        if (requestId !== searchRequest.current) return;
        setResults((prev) =>
          nextPage === 1 ? response.customers : [...prev, ...response.customers],
        );
        setPage(nextPage);
        setLastPage(response.lastPage);
      } catch (error) {
        if (requestId !== searchRequest.current) return;
        setSearchError((error as Error)?.message || t("oaSearchError"));
      } finally {
        if (requestId === searchRequest.current) {
          setSearching(false);
          setLoadingMore(false);
        }
      }
    },
    [t],
  );

  useEffect(() => {
    if (customerMode !== "existing") return;
    const timer = setTimeout(() => void runSearch(query, 1), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, runSearch, customerMode]);

  const selectedServices = useMemo(
    () => services.filter((s) => serviceIds.includes(s.id)),
    [services, serviceIds],
  );
  const totalMinutes = selectedServices.reduce(
    (sum, s) => sum + s.durationMinutes,
    0,
  );
  const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0);
  const customerName =
    customerMode === "new"
      ? newCustomer.name.trim()
      : customer?.name?.trim() || t("aoCustomer");

  // ── Validation / navigation ───────────────────────────────────────────
  const validateNewCustomer = (): boolean => {
    const errors: Partial<Record<keyof NewCustomerInput, string>> = {};
    if (!newCustomer.name.trim()) errors.name = t("oaNameRequired");
    if (!newCustomer.phone.trim()) errors.phone = t("oaPhoneRequired");
    else if (newCustomer.phone.trim().length > PHONE_MAX) {
      errors.phone = t("oaPhoneTooLong", { count: PHONE_MAX });
    }
    if (newCustomer.email.trim() && !EMAIL_RE.test(newCustomer.email.trim())) {
      errors.email = t("oaEmailInvalid");
    }
    setNewCustomerErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const goTo = (next: Step) => {
    setSubmitError(null);
    setStep(next);
  };

  const previousStep = (): Step | null =>
    stepIndex > 0 ? steps[stepIndex - 1] : null;

  usePreventRemove(busy || previousStep() !== null, ({ data: event }) => {
    const type = event.action.type;
    if (type !== "GO_BACK" && type !== "POP") {
      navigation.dispatch(event.action);
      return;
    }
    if (busyRef.current) return;
    const prev = previousStep();
    if (prev) goTo(prev);
  });

  const onHeaderBack = () => {
    if (busyRef.current) return;
    const prev = previousStep();
    if (prev) {
      goTo(prev);
      return;
    }
    leave();
  };

  const submit = async () => {
    if (busyRef.current) return;
    let pickedStaff: OwnerBookingStaff | null = null;
    let pickedPreference = preference;
    if (isSolo) {
      pickedStaff = staff[0];
      pickedPreference = "specific";
    } else if (preference === "specific") {
      pickedStaff = staff.find((s) => s.id === staffId) ?? null;
      if (!pickedStaff) {
        setProError(t("wiPickPro"));
        return;
      }
    }
    busyRef.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      const isNew = customerMode === "new";
      await addWalkIn({
        userId: isNew ? null : customer?.id ?? null,
        newCustomer: isNew
          ? {
              name: newCustomer.name,
              phone: newCustomer.phone,
              email: newCustomer.email,
            }
          : null,
        marketingOptIn: isNew && marketingOptIn,
        serviceIds,
        preference: pickedPreference,
        staffId: pickedStaff?.id ?? null,
      });
      showBanner(
        t("wiAddedTitle"),
        t("wiAdded", { name: customerName }),
        "success",
        3000,
      );
      resetToRoute("/(main)/dashboard/(calendar)" as any);
    } catch (error) {
      setSubmitError((error as Error)?.message || t("wiAddError"));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const onNext = () => {
    if (step === "customer") {
      setCustomerError(null);
      if (customerMode === "new") {
        if (!validateNewCustomer()) return;
      } else if (!customer) {
        setCustomerError(t("oaPickCustomer"));
        return;
      }
      goTo("services");
    } else if (step === "services") {
      if (!serviceIds.length) {
        setServiceError(t("oaPickService"));
        return;
      }
      setServiceError(null);
      if (isSolo) void submit();
      else goTo("pro");
    } else {
      void submit();
    }
  };

  // ── Steps ──────────────────────────────────────────────────────────────
  const renderCustomer = () => (
    <>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bottomOffset={moderateHeightScale(24)}
      >
        <FlowTitle
          title={t("oaCustomerTitle")}
          subtitle={
            customerMode === "new"
              ? t("wiCustomerSubtitle")
              : t("oaCustomerSubtitle")
          }
        />
        {customerMode === "new" ? (
          <>
            <FlowTextField
              label={t("oaNameLabel")}
              required
              value={newCustomer.name}
              onChangeText={(name) => {
                setNewCustomer((c) => ({ ...c, name }));
                setNewCustomerErrors((e) => ({ ...e, name: undefined }));
              }}
              placeholder={t("oaNamePlaceholder")}
              autoCapitalize="words"
              textContentType="name"
              error={newCustomerErrors.name}
            />
            <FlowTextField
              label={t("oaPhoneLabel")}
              required
              value={newCustomer.phone}
              onChangeText={(phone) => {
                setNewCustomer((c) => ({ ...c, phone }));
                setNewCustomerErrors((e) => ({ ...e, phone: undefined }));
              }}
              placeholder={t("oaPhonePlaceholder")}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              maxLength={PHONE_MAX}
              error={newCustomerErrors.phone}
            />
            <FlowTextField
              label={t("oaEmailLabel")}
              value={newCustomer.email}
              onChangeText={(email) => {
                setNewCustomer((c) => ({ ...c, email }));
                setNewCustomerErrors((e) => ({ ...e, email: undefined }));
              }}
              placeholder={t("oaEmailPlaceholder")}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
              helper={t("wiEmailHelper")}
              error={newCustomerErrors.email}
            />
            <TouchableOpacity
              style={styles.optInRow}
              activeOpacity={0.8}
              onPress={() => setMarketingOptIn((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: marketingOptIn }}
              accessibilityLabel={t("pmkWalkInOptIn")}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            >
              <MaterialIcons
                name={marketingOptIn ? "check-box" : "check-box-outline-blank"}
                size={moderateWidthScale(24)}
                color={marketingOptIn ? theme.darkGreen : theme.lightGreen}
              />
              <Text style={styles.optInText}>{t("pmkWalkInOptIn")}</Text>
            </TouchableOpacity>
            {customerError ? (
              <InfoNote tone="error" icon="error-outline" text={customerError} />
            ) : null}
            <FlowButton
              variant="text"
              compact
              label={t("oaPickExisting")}
              onPress={() => {
                setCustomerMode("existing");
                setCustomerError(null);
              }}
            />
          </>
        ) : (
          <>
            <FlowButton
              variant="outline"
              icon="person-add-alt"
              label={t("oaNewCustomer")}
              onPress={() => {
                setCustomerMode("new");
                setCustomerError(null);
              }}
            />
            <FlowTextField
              label={t("oaSearchLabel")}
              value={query}
              onChangeText={setQuery}
              placeholder={t("oaSearchPlaceholder")}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
            {customerError ? (
              <InfoNote tone="error" icon="error-outline" text={customerError} />
            ) : null}
            {searching ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator color={theme.darkGreen} />
                <Text style={styles.muted}>{t("oaSearching")}</Text>
              </View>
            ) : searchError ? (
              <InfoNote tone="error" icon="error-outline" text={searchError} />
            ) : results.length === 0 ? (
              <InfoNote
                icon="person-search"
                text={query.trim() ? t("oaNoCustomerMatch") : t("oaNoCustomersYet")}
              />
            ) : (
              <View style={styles.list}>
                {results.map((row) => (
                  <SelectRow
                    key={row.id}
                    title={row.name?.trim() || t("aoCustomer")}
                    subtitle={[row.phone, row.email].filter(Boolean).join(" · ") || null}
                    image={row.profile_image_url ?? null}
                    selected={customer?.id === row.id}
                    onPress={() => {
                      setCustomer(row);
                      setCustomerError(null);
                    }}
                  />
                ))}
                {page < lastPage ? (
                  <FlowButton
                    variant="text"
                    compact
                    label={t("oaMoreCustomers")}
                    loading={loadingMore}
                    onPress={() => void runSearch(query, page + 1)}
                  />
                ) : null}
              </View>
            )}
            {results.length >= CUSTOMER_SEARCH_PAGE_SIZE && !query.trim() ? (
              <Text style={styles.muted}>{t("oaSearchHint")}</Text>
            ) : null}
          </>
        )}
      </KeyboardAwareScrollView>
      <FlowFooter
        primary={{
          label: t("oaNextServices"),
          onPress: onNext,
          trailingIcon: "chevron-right",
        }}
      />
    </>
  );

  const renderServices = () => (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <FlowTitle
          title={t("oaServicesTitle")}
          subtitle={t("oaServicesSubtitle", { name: customerName })}
        />
        {services.length === 0 ? (
          <InfoNote tone="warm" text={t("oaNoServices")} />
        ) : (
          <View style={styles.list}>
            {services.map((service) => {
              const on = serviceIds.includes(service.id);
              return (
                <SelectRow
                  key={service.id}
                  multiple
                  title={service.name}
                  subtitle={
                    service.durationMinutes > 0
                      ? formatDuration(service.durationMinutes)
                      : null
                  }
                  right={formatVisitMoney(service.price)}
                  selected={on}
                  onPress={() => {
                    setServiceError(null);
                    setServiceIds((ids) =>
                      on ? ids.filter((id) => id !== service.id) : [...ids, service.id],
                    );
                  }}
                />
              );
            })}
          </View>
        )}
        {serviceError ? (
          <InfoNote tone="error" icon="error-outline" text={serviceError} />
        ) : null}
        {isSolo && submitError ? (
          <InfoNote tone="error" icon="error-outline" text={submitError} />
        ) : null}
      </ScrollView>
      <FlowFooter
        hint={
          serviceIds.length
            ? t("oaServicesSummary", {
                count: serviceIds.length,
                duration: formatDuration(totalMinutes),
                price: formatVisitMoney(totalPrice),
              })
            : null
        }
        primary={
          isSolo
            ? {
                label: t("wiCheckIn"),
                onPress: onNext,
                loading: busy,
                disabled: busy,
              }
            : {
                label: t("wiNextPro"),
                onPress: onNext,
                trailingIcon: "chevron-right",
              }
        }
      />
    </>
  );

  const renderPro = () => (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <FlowTitle title={t("oaBarberTitle")} subtitle={t("wiProSubtitle")} />
        <View style={styles.list}>
          <SelectRow
            multiple
            image={null}
            title={t("wiAnyone")}
            subtitle={t("wiAnyoneSub")}
            selected={preference === "anyone"}
            onPress={() => {
              setPreference("anyone");
              setProError(null);
            }}
          />
          <SelectRow
            multiple
            image={null}
            title={t("wiSpecific")}
            subtitle={t("wiSpecificSub")}
            selected={preference === "specific"}
            onPress={() => {
              setPreference("specific");
              setProError(null);
            }}
          />
        </View>
        {preference === "specific" ? (
          staff.length === 0 ? (
            <InfoNote tone="warm" text={t("oaNoBarbers")} />
          ) : (
            <StaffGrid
              staff={staff}
              selectedId={staffId}
              onSelect={(id) => {
                setStaffId(id);
                setProError(null);
              }}
            />
          )
        ) : null}
        {proError ? (
          <InfoNote tone="error" icon="error-outline" text={proError} />
        ) : null}
        <TanNote title={t("wiListNoteTitle")} text={t("wiListNoteText")} />
        {submitError ? (
          <InfoNote tone="error" icon="error-outline" text={submitError} />
        ) : null}
      </ScrollView>
      <FlowFooter
        primary={{
          label: t("wiCheckIn"),
          onPress: onNext,
          loading: busy,
          disabled: busy,
        }}
      />
    </>
  );

  // ── Frame ──────────────────────────────────────────────────────────────
  let body: React.ReactNode;
  if (dataLoading) {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.darkGreen} />
      </View>
    );
  } else if (dataError) {
    body = (
      <View style={styles.centered}>
        <InfoNote
          tone="error"
          icon="error-outline"
          text={dataError}
          style={styles.fullWidth}
        />
        <View style={styles.fullWidth}>
          <FlowButton label={t("retry")} onPress={() => void loadFormData()} />
        </View>
      </View>
    );
  } else {
    body =
      step === "customer"
        ? renderCustomer()
        : step === "services"
          ? renderServices()
          : renderPro();
  }

  return (
    <View style={styles.root}>
      <FlowHeader
        title={t("wiTitle")}
        step={
          dataLoading || dataError
            ? null
            : { current: stepIndex + 1, total: steps.length }
        }
        onBack={onHeaderBack}
        backDisabled={busy}
        backIcon={previousStep() ? "back" : "close"}
      />
      {body}
    </View>
  );
}
