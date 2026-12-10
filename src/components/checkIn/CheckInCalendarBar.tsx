import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import ModalizeBottomSheet from "@/src/components/modalizeBottomSheet";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { InfoNote } from "@/src/components/reelFlow/flowParts";
import { StaffGrid } from "@/src/components/ownerBooking/ownerBookingParts";
import {
  CheckedInBar,
  TanNote,
  WaitingGuestCard,
  format24h,
} from "@/src/components/checkIn/checkInParts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { subscribeToAppointmentChanges } from "@/src/services/appointmentChangeEvents";
import {
  assignGuest,
  fetchCheckedInList,
  GuestGoneError,
  markCustomerLeft,
  subscribeOpenCheckedInRequest,
  takeClient,
  takeOpenCheckedInRequest,
  TakeClientClashError,
  type CheckedInList,
  type WaitingGuest,
} from "@/src/services/checkInService";
import {
  fetchOwnerBookingStaff,
  type OwnerBookingStaff,
} from "@/src/services/ownerBookingService";
import { resolveStaffBusinessId } from "@/src/services/staffBusinessService";

/**
 * Calendar strip + sheet for walk-ins (client "Final Screens" 08; backend
 * guide §6–9): Anyone Available / Specific Pro tabs, Take Client, Customer
 * Left and the owner's assign — each shown only when the row's flag says so.
 * Shown on today's day view. Refreshes on focus, after any appointment write,
 * and every 30 s while on screen (Anyone Available guests send no push).
 */
type Tab = "anyone" | "specific";
type Pending =
  | { kind: "clash"; guest: WaitingGuest; time: string; message: string }
  | { kind: "left"; guest: WaitingGuest }
  | { kind: "assign"; guest: WaitingGuest }
  | null;

const POLL_MS = 30_000;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrap: {
      paddingHorizontal: moderateWidthScale(16),
      paddingBottom: moderateHeightScale(6),
    },
    tabs: {
      flexDirection: "row",
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(10),
      borderWidth: 1,
      borderColor: theme.borderLight,
      padding: 3,
    },
    tab: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: moderateWidthScale(8),
      minHeight: moderateHeightScale(36),
      paddingHorizontal: moderateWidthScale(6),
    },
    tabOn: { backgroundColor: theme.darkGreen },
    tabText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    tabTextOn: { color: theme.white },
    body: { gap: moderateHeightScale(12), paddingBottom: moderateHeightScale(8) },
    panel: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderLight,
      padding: moderateWidthScale(14),
      gap: moderateHeightScale(10),
    },
    panelTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    panelText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    loading: { paddingVertical: moderateHeightScale(24) },
  });

export default function CheckInCalendarBar({
  isOwner,
  onVisitTaken,
}: {
  isOwner: boolean;
  /** A pro took a guest: reload the calendar so the visit shows. */
  onVisitTaken: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { showBanner } = useNotificationContext();
  const storeBusinessId = useAppSelector((state) => state.user.business_id);

  const [list, setList] = useState<CheckedInList | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("anyone");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const busyRef = useRef(false);
  const [pending, setPending] = useState<Pending>(null);
  const [panelBusy, setPanelBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [staff, setStaff] = useState<OwnerBookingStaff[] | null>(null);
  const [assignId, setAssignId] = useState<number | null>(null);
  const requestRef = useRef(0);
  const lastTotalRef = useRef<number | null>(null);
  const onVisitTakenRef = useRef(onVisitTaken);
  useEffect(() => {
    onVisitTakenRef.current = onVisitTaken;
  }, [onVisitTaken]);

  const reload = useCallback(
    async (mode: "quiet" | "spinner" = "quiet") => {
      const requestId = ++requestRef.current;
      if (mode === "spinner") setLoading(true);
      try {
        const next = await fetchCheckedInList();
        if (requestId !== requestRef.current) return;
        // Fewer waiting than last time: another pro may have taken a guest,
        // so their new visit belongs on this calendar too.
        if (lastTotalRef.current != null && next.total < lastTotalRef.current) {
          onVisitTakenRef.current();
        }
        lastTotalRef.current = next.total;
        setList(next);
        setError(null);
      } catch (e) {
        if (requestId !== requestRef.current) return;
        // Quiet refreshes keep the last list; the sheet shows the error.
        setError((e as Error)?.message || t("clLoadError"));
      } finally {
        if (requestId === requestRef.current) setLoading(false);
      }
    },
    [t],
  );

  const openSheet = useCallback(
    (startTab?: Tab) => {
      setPending(null);
      setPanelError(null);
      if (startTab) setTab(startTab);
      setOpen(true);
      void reload("spinner");
    },
    [reload],
  );

  // On screen: load now, every 30 s, when the app comes back, and after any
  // appointment write (ours or a push).
  useFocusEffect(
    useCallback(() => {
      void reload();
      const timer = setInterval(() => void reload(), POLL_MS);
      const unsubscribe = subscribeToAppointmentChanges(() => void reload());
      const appState = AppState.addEventListener("change", (state) => {
        if (state === "active") void reload();
      });
      return () => {
        clearInterval(timer);
        unsubscribe();
        appState.remove();
      };
    }, [reload]),
  );

  // walk_in_waiting push → open on Specific Pro.
  useEffect(() => {
    const check = () => {
      if (takeOpenCheckedInRequest()) openSheet("specific");
    };
    check();
    return subscribeOpenCheckedInRequest(check);
  }, [openSheet]);

  const single = list?.singleProvider === true;
  const anyone = list?.anyone ?? [];
  const specific = list?.specific ?? [];
  // Single provider: every guest is in `specific`, one list without tabs.
  const shown = single ? specific : tab === "anyone" ? anyone : specific;

  const doTake = async (guest: WaitingGuest, confirmClash: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(guest.id);
    setPanelBusy(confirmClash);
    setPanelError(null);
    try {
      await takeClient(guest.id, confirmClash);
      setPending(null);
      showBanner(t("clTakenTitle"), t("clTaken", { name: guest.name }), "success", 3000);
      onVisitTaken();
      await reload();
    } catch (e) {
      if (e instanceof TakeClientClashError) {
        setPending({ kind: "clash", guest, time: e.nextBookingTime, message: e.message });
      } else {
        const message = (e as Error)?.message || t("clTakeError");
        setPending(null);
        showBanner(t("apiFailed"), message, "error", 3500);
        if (e instanceof GuestGoneError || !confirmClash) await reload();
      }
    } finally {
      busyRef.current = false;
      setBusyId(null);
      setPanelBusy(false);
    }
  };

  const doLeft = async (guest: WaitingGuest) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setPanelBusy(true);
    setPanelError(null);
    try {
      await markCustomerLeft(guest.id);
      setPending(null);
      showBanner(t("clLeftDoneTitle"), t("clLeftDone", { name: guest.name }), "success", 2500);
      await reload();
    } catch (e) {
      setPanelError((e as Error)?.message || t("clLeftError"));
    } finally {
      busyRef.current = false;
      setPanelBusy(false);
    }
  };

  const startAssign = async (guest: WaitingGuest) => {
    setPending({ kind: "assign", guest });
    setAssignId(guest.staffId);
    setPanelError(null);
    if (staff) return;
    try {
      const businessId = await resolveStaffBusinessId(storeBusinessId);
      if (!businessId) throw new Error(t("oaNoBusiness"));
      setStaff(await fetchOwnerBookingStaff(businessId));
    } catch (e) {
      setPanelError((e as Error)?.message || t("oaLoadError"));
    }
  };

  const doAssign = async (guest: WaitingGuest) => {
    const pro = staff?.find((s) => s.id === assignId);
    if (!pro) {
      setPanelError(t("wiPickPro"));
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    setPanelBusy(true);
    setPanelError(null);
    try {
      await assignGuest(guest.id, pro.id);
      setPending(null);
      showBanner(
        t("clAssignedTitle"),
        t("clAssigned", { name: guest.name, pro: pro.name }),
        "success",
        2500,
      );
      setTab("specific");
      await reload();
    } catch (e) {
      setPanelError((e as Error)?.message || t("clAssignError"));
    } finally {
      busyRef.current = false;
      setPanelBusy(false);
    }
  };

  const renderPending = () => {
    if (!pending) return null;
    const back = () => {
      if (panelBusy) return;
      setPending(null);
      setPanelError(null);
    };
    if (pending.kind === "assign") {
      return (
        <View style={styles.body}>
          <Text style={styles.panelTitle}>
            {t("clAssignTitle", { name: pending.guest.name })}
          </Text>
          {staff == null && !panelError ? (
            <ActivityIndicator style={styles.loading} color={theme.darkGreen} />
          ) : staff && staff.length > 0 ? (
            <StaffGrid staff={staff} selectedId={assignId} onSelect={setAssignId} />
          ) : null}
          {panelError ? (
            <InfoNote tone="error" icon="error-outline" text={panelError} />
          ) : null}
          <FlowButton
            label={t("clAssignButton")}
            onPress={() => void doAssign(pending.guest)}
            loading={panelBusy}
            disabled={panelBusy || !staff}
          />
          <FlowButton variant="outline" label={t("back")} onPress={back} />
        </View>
      );
    }
    const isClash = pending.kind === "clash";
    return (
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>
          {isClash
            ? pending.time
              ? t("clClashTitle", { time: format24h(pending.time) })
              : t("clTakeClient")
            : t("clLeftQuestion", { name: pending.guest.name })}
        </Text>
        <Text style={styles.panelText}>
          {isClash
            ? pending.message ||
              t("clClashMessage", { time: format24h(pending.time) })
            : t("clLeftMessage")}
        </Text>
        {panelError ? (
          <InfoNote tone="error" icon="error-outline" text={panelError} />
        ) : null}
        <FlowButton
          label={isClash ? t("clTakeClient") : t("clCustomerLeft")}
          onPress={() =>
            void (isClash ? doTake(pending.guest, true) : doLeft(pending.guest))
          }
          loading={panelBusy}
          disabled={panelBusy}
        />
        <FlowButton variant="outline" label={t("back")} onPress={back} />
      </View>
    );
  };

  return (
    <View style={styles.wrap}>
      <CheckedInBar count={list?.total ?? 0} onPress={() => openSheet()} />
      <ModalizeBottomSheet
        visible={open}
        onClose={() => {
          if (busyRef.current) return;
          setOpen(false);
          setPending(null);
        }}
        title={t("clTitle")}
        maxHeightPercent={0.85}
      >
        {pending ? (
          renderPending()
        ) : (
          <View style={styles.body}>
            {!single ? (
              <View style={styles.tabs}>
                {(["anyone", "specific"] as Tab[]).map((key) => {
                  const on = tab === key;
                  const n = key === "anyone" ? anyone.length : specific.length;
                  return (
                    <TouchableOpacity
                      key={key}
                      activeOpacity={0.8}
                      style={[styles.tab, on && styles.tabOn]}
                      onPress={() => setTab(key)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                    >
                      <Text
                        style={[styles.tabText, on && styles.tabTextOn]}
                        numberOfLines={1}
                      >
                        {key === "anyone"
                          ? t("clTabAnyone", { count: n })
                          : t("clTabSpecific", { count: n })}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
            {loading && !list ? (
              <ActivityIndicator style={styles.loading} color={theme.darkGreen} />
            ) : error && !list ? (
              <>
                <InfoNote tone="error" icon="error-outline" text={error} />
                <FlowButton
                  variant="text"
                  label={t("retry")}
                  onPress={() => void reload("spinner")}
                />
              </>
            ) : shown.length === 0 ? (
              <InfoNote
                icon="people-outline"
                text={
                  single || tab === "specific"
                    ? t("clEmptySpecific")
                    : t("clEmptyAnyone")
                }
              />
            ) : (
              shown.map((guest) => (
                <WaitingGuestCard
                  key={guest.id}
                  guest={guest}
                  taking={busyId === guest.id}
                  onTake={() => void doTake(guest, false)}
                  onCustomerLeft={() => {
                    setPanelError(null);
                    setPending({ kind: "left", guest });
                  }}
                  onAssign={() => void startAssign(guest)}
                />
              ))
            )}
            <TanNote title={t("clTakeNoteTitle")} text={t("clTakeNoteText")} />
            {isOwner ? (
              <FlowButton
                variant="outline"
                icon="fact-check"
                label={t("clDailyClose")}
                onPress={() => {
                  setOpen(false);
                  router.push("/(main)/dailyClose" as any);
                }}
              />
            ) : null}
          </View>
        )}
      </ModalizeBottomSheet>
    </View>
  );
}
