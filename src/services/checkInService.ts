import { ApiService } from "@/src/services/api";
import { appointmentsEndpoints, staffEndpoints } from "@/src/services/endpoints";
import { fetchOwnerBookingSchedule } from "@/src/services/ownerBookingService";

/**
 * Appointment check-in (client "FreshPass Appointment - Final Screens", 12-10;
 * backend "appointment-check-in-app-guide.md"):
 * + → Appointment → Booked (check in today's booking) or Walk-In (Checked-in
 * list → Take Client → the pro's calendar → existing Complete & Checkout),
 * and the owner's Daily Close.
 *
 * Every write here goes to /api/appointments/..., so ApiService already fires
 * notifyAppointmentsChanged() and open lists / the calendar refresh.
 */

export type ProPreference = "anyone" | "specific";

type ApiError = Error & {
  status?: number;
  data?: { message?: string; data?: Record<string, unknown> | null } | null;
};

function errorCodeOf(error: unknown): string | null {
  const code = (error as ApiError)?.data?.data?.error_code;
  return typeof code === "string" ? code : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

// ── Booked ────────────────────────────────────────────────────────────────

export type TodayBooking = {
  id: number;
  customerName: string;
  /** HH:mm (24h, salon clock) */
  time: string;
  serviceNames: string;
  staffName: string;
};

type ApiAppointmentRow = {
  id: number;
  appointmentTime?: string | null;
  user?: string | null;
  staffName?: string | null;
  services?: { name?: string | null }[] | Record<string, never> | null;
  subscriptionServices?: { name?: string | null }[] | Record<string, never> | null;
};

function serviceNamesOf(row: ApiAppointmentRow): string {
  const list =
    Array.isArray(row.services) && row.services.length
      ? row.services
      : Array.isArray(row.subscriptionServices)
        ? row.subscriptionServices
        : [];
  return list
    .map((s) => s?.name?.trim())
    .filter(Boolean)
    .join(", ");
}

/** Today's bookings (salon's date) that can still be checked in, earliest first. */
export async function fetchTodayBookings(search: string): Promise<TodayBooking[]> {
  const response = await ApiService.get<{
    data?: { data?: ApiAppointmentRow[] };
  }>(appointmentsEndpoints.checkInBookings(search.trim() || undefined));
  return (response?.data?.data ?? [])
    .filter((row) => row?.id != null)
    .map((row) => ({
      id: row.id,
      customerName: str(row.user),
      time: str(row.appointmentTime).slice(0, 5),
      serviceNames: serviceNamesOf(row),
      staffName: str(row.staffName),
    }));
}

/** Booked → Checked In (same booking, same pro and time). */
export async function checkInBooking(appointmentId: string | number): Promise<void> {
  await ApiService.post(appointmentsEndpoints.checkIn(appointmentId));
}

// ── Walk-in ───────────────────────────────────────────────────────────────

export type NewWalkIn = {
  /** Existing customer (from GET /api/customers); else newCustomer */
  userId: number | null;
  newCustomer: { name: string; phone: string; email: string } | null;
  marketingOptIn: boolean;
  serviceIds: number[];
  preference: ProPreference;
  staffId: number | null;
};

/** POST the walk-in to the Checked-in list. */
export async function addWalkIn(input: NewWalkIn): Promise<void> {
  const body: Record<string, unknown> = {
    service_ids: input.serviceIds,
    walk_in_preference: input.preference,
    marketing_opt_in: input.marketingOptIn,
  };
  if (input.userId != null) {
    body.user_id = input.userId;
  } else if (input.newCustomer) {
    const email = input.newCustomer.email.trim();
    body.new_customer = {
      name: input.newCustomer.name.trim(),
      phone: input.newCustomer.phone.trim(),
      ...(email ? { email } : {}),
    };
  }
  if (input.preference === "specific" && input.staffId != null) {
    body.staff_id = input.staffId;
  }
  await ApiService.post(appointmentsEndpoints.walkIns, body);
}

// ── Checked-in list ───────────────────────────────────────────────────────

export type WaitingGuest = {
  id: number;
  name: string;
  serviceNames: string;
  durationMinutes: number;
  preference: ProPreference;
  /** Requested (Specific Pro) or assigned by the owner */
  staffId: number | null;
  staffName: string | null;
  /** "8:32 AM", already on the salon's clock */
  arrivedTime: string;
  canTakeClient: boolean;
  canAssignPro: boolean;
  canMarkCustomerLeft: boolean;
};

export type CheckedInList = {
  /** Solo / owner-only team: every guest waits for the owner, one list */
  singleProvider: boolean;
  total: number;
  anyone: WaitingGuest[];
  specific: WaitingGuest[];
};

type ApiGuest = {
  id?: number;
  customer?: { name?: string | null } | null;
  services?: { name?: string | null }[] | null;
  durationMinutes?: number | null;
  walkInPreference?: string | null;
  requestedStaffId?: number | null;
  requestedStaffName?: string | null;
  arrivedTime?: string | null;
  canTakeClient?: boolean;
  canAssignPro?: boolean;
  canMarkCustomerLeft?: boolean;
};

function toGuest(row: ApiGuest): WaitingGuest | null {
  const id = num(row?.id);
  if (id == null) return null;
  return {
    id,
    name: str(row.customer?.name),
    serviceNames: (Array.isArray(row.services) ? row.services : [])
      .map((s) => s?.name?.trim())
      .filter(Boolean)
      .join(", "),
    durationMinutes: num(row.durationMinutes) ?? 0,
    preference: row.walkInPreference === "specific" ? "specific" : "anyone",
    staffId: num(row.requestedStaffId),
    staffName: str(row.requestedStaffName) || null,
    arrivedTime: str(row.arrivedTime),
    canTakeClient: row.canTakeClient === true,
    canAssignPro: row.canAssignPro === true,
    canMarkCustomerLeft: row.canMarkCustomerLeft === true,
  };
}

/** Today's waiting walk-ins, filtered by the server for the signed-in role. */
export async function fetchCheckedInList(): Promise<CheckedInList> {
  const response = await ApiService.get<{
    data?: {
      singleProvider?: boolean;
      counts?: { total?: number };
      anyone?: ApiGuest[];
      specific?: ApiGuest[];
    };
  }>(appointmentsEndpoints.checkedInList);
  const data = response?.data;
  const anyone = (data?.anyone ?? [])
    .map(toGuest)
    .filter((g): g is WaitingGuest => g != null);
  const specific = (data?.specific ?? [])
    .map(toGuest)
    .filter((g): g is WaitingGuest => g != null);
  return {
    singleProvider: data?.singleProvider === true,
    total: num(data?.counts?.total) ?? anyone.length + specific.length,
    anyone,
    specific,
  };
}

/** Take Client refused because the visit would run into the pro's next booking. */
export class TakeClientClashError extends Error {
  /** HH:mm of the next booking (salon clock) */
  nextBookingTime: string;
  constructor(message: string, nextBookingTime: string) {
    super(message);
    this.nextBookingTime = nextBookingTime;
  }
}

/** Another pro took the guest, or they left: the list is stale. */
export class GuestGoneError extends Error {}

/**
 * The signed-in pro takes the guest; the visit goes on their calendar from now.
 * 409 schedule_clash → TakeClientClashError (resend with confirmClash).
 */
export async function takeClient(guestId: number, confirmClash: boolean): Promise<void> {
  try {
    await ApiService.post(
      appointmentsEndpoints.takeClient(guestId),
      confirmClash ? { confirm_clash: true } : {},
    );
  } catch (error) {
    const code = errorCodeOf(error);
    const message = (error as Error)?.message ?? "";
    if (code === "schedule_clash") {
      const clash = (error as ApiError)?.data?.data?.clash as
        | { startTime?: string }
        | undefined;
      throw new TakeClientClashError(message, str(clash?.startTime));
    }
    if (code === "client_already_taken" || code === "client_not_waiting") {
      throw new GuestGoneError(message);
    }
    throw error;
  }
}

/** Owner assigns / reassigns a waiting guest; null → back to Anyone Available. */
export async function assignGuest(guestId: number, staffId: number | null): Promise<void> {
  await ApiService.post(appointmentsEndpoints.assignPro(guestId), {
    staff_id: staffId,
  });
}

/** Guest left before service: off the list, record kept, never a visit. */
export async function markCustomerLeft(guestId: number): Promise<void> {
  await ApiService.post(appointmentsEndpoints.customerLeft(guestId));
}

// ── Daily Close (owner) ──────────────────────────────────────────────────

export type DailyCloseRow = {
  id: number;
  name: string;
  serviceNames: string;
  kind: "walk_in" | "booked";
  /** paid / unpaid = checked out; open = waiting, checked in or in service */
  state: "paid" | "unpaid" | "open";
  isWaiting: boolean;
  proName: string | null;
  /** served = "Served by X"; requested = who a waiting walk-in asked for */
  proRole: "served" | "requested" | null;
  needsReview: boolean;
};

export type DailyClose = {
  date: string;
  rows: DailyCloseRow[];
  confirmedAt: string | null;
  confirmedBy: string | null;
};

type ApiDailyClose = {
  date?: string;
  confirmed?: { at?: string | null; byName?: string | null } | null;
  visits?: {
    id?: number;
    kind?: string;
    state?: string;
    isWaiting?: boolean;
    customer?: { name?: string | null } | null;
    services?: string[] | null;
    pro?: { name?: string | null } | null;
    proRole?: string | null;
    needsReview?: boolean;
    reasons?: string[] | null;
  }[];
};

function toDailyClose(data: ApiDailyClose | undefined): DailyClose {
  const rows: DailyCloseRow[] = [];
  (data?.visits ?? []).forEach((visit) => {
    const id = num(visit?.id);
    if (id == null) return;
    rows.push({
      id,
      name: str(visit.customer?.name),
      serviceNames: (Array.isArray(visit.services) ? visit.services : [])
        .map((s) => str(s))
        .filter(Boolean)
        .join(", "),
      kind: visit.kind === "walk_in" ? "walk_in" : "booked",
      state:
        visit.state === "paid" || visit.state === "unpaid" ? visit.state : "open",
      isWaiting: visit.isWaiting === true,
      proName: str(visit.pro?.name) || null,
      proRole:
        visit.proRole === "served" || visit.proRole === "requested"
          ? visit.proRole
          : null,
      needsReview:
        visit.needsReview === true ||
        (Array.isArray(visit.reasons) && visit.reasons.length > 0),
    });
  });
  return {
    date: str(data?.date),
    rows,
    confirmedAt: str(data?.confirmed?.at) || null,
    confirmedBy: str(data?.confirmed?.byName) || null,
  };
}

/** Today's booked + walk-in visits (salon's date) for the owner. */
export async function fetchDailyClose(): Promise<DailyClose> {
  const response = await ApiService.get<{ data?: ApiDailyClose }>(
    appointmentsEndpoints.dailyClose(),
  );
  return toDailyClose(response?.data);
}

/**
 * Confirm Day: marks the day reviewed (who + when). Never changes a payment
 * or a visit status. Returns the day as the server now has it.
 */
export async function confirmDay(date: string): Promise<DailyClose> {
  const response = await ApiService.post<{ data?: ApiDailyClose }>(
    appointmentsEndpoints.dailyClose(),
    date ? { date } : {},
  );
  return toDailyClose(response?.data);
}

// ── Signed-in staff member ───────────────────────────────────────────────

/** The signed-in staff member's own staff id (GET /api/staff/details). */
export async function fetchOwnStaffId(): Promise<number | null> {
  const details = await ApiService.get<{ data?: { id?: number } }>(
    staffEndpoints.profile,
  );
  const id = details?.data?.id;
  return typeof id === "number" && Number.isFinite(id) ? id : null;
}

// ── Salon clock ──────────────────────────────────────────────────────────

const zoneCache: { byBusiness: Record<number, Promise<string | null>> } = {
  byBusiness: {},
};

/** Salon's IANA zone (cached per business); null when unknown. */
export function fetchSalonTimeZone(businessId: number): Promise<string | null> {
  const cached = zoneCache.byBusiness[businessId];
  if (cached) return cached;
  const promise = fetchOwnerBookingSchedule(businessId)
    .then((schedule) => schedule.timezone)
    .catch(() => {
      delete zoneCache.byBusiness[businessId];
      return null;
    });
  zoneCache.byBusiness[businessId] = promise;
  return promise;
}

// ── Open the Checked-in list from a push ─────────────────────────────────
// walk_in_waiting push → calendar (today, day view) → sheet on Specific Pro.
// Object + plain functions (React Compiler vs module `let`).

const openRequest: { pending: boolean; listeners: Set<() => void> } = {
  pending: false,
  listeners: new Set(),
};

export function requestOpenCheckedInList(): void {
  openRequest.pending = true;
  openRequest.listeners.forEach((listener) => listener());
}

/** Calendar: a push asked for the list (switch to today's day view). */
export function hasOpenCheckedInRequest(): boolean {
  return openRequest.pending;
}

/** Checked-in bar: take the request (true once). */
export function takeOpenCheckedInRequest(): boolean {
  const pending = openRequest.pending;
  openRequest.pending = false;
  return pending;
}

export function subscribeOpenCheckedInRequest(listener: () => void): () => void {
  openRequest.listeners.add(listener);
  return () => {
    openRequest.listeners.delete(listener);
  };
}
