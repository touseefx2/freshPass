import { ApiService } from "@/src/services/api";
import { userEndpoints } from "@/src/services/endpoints";
import {
  markTileOrderSaved,
  setLoadedTileOrders,
} from "@/src/state/slices/generalSlice";
import { store } from "@/src/state/store";
import { tileOrderOwner } from "@/src/utils/tileOrder";

const ROLES = ["business", "staff", "customer"] as const;
/** The server allows 60 saves a minute */
const RATE_LIMIT_WAIT_MS = 60_000;

const toKeys = (value: unknown): string[] | null =>
  Array.isArray(value)
    ? value.filter((key): key is string => typeof key === "string")
    : null;

/** Next order of the signed-in user the server doesn't have yet. */
function nextUnsaved() {
  const { user, general } = store.getState();
  if (user.isGuest || !user.accessToken) return null;
  for (const role of ROLES) {
    const owner = tileOrderOwner(role, user.id);
    const order = owner ? general.tileOrder?.[owner] : undefined;
    if (owner && order && general.unsavedTileOrders?.includes(owner)) {
      return { role, owner, order };
    }
  }
  return null;
}

let sending = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Send dragged tile orders in the background, one at a time and always the
 * newest, so an older order can never win. No internet / 5xx: it stays on the
 * phone for the next call.
 */
export async function saveTileOrders(): Promise<void> {
  if (sending) return;
  sending = true;
  clearTimeout(retryTimer);
  try {
    let next = nextUnsaved();
    while (next) {
      const { role, owner, order } = next;
      try {
        await ApiService.put(userEndpoints.tileOrder, { role, order });
      } catch (error: any) {
        if (error?.status === 429) {
          retryTimer = setTimeout(saveTileOrders, RATE_LIMIT_WAIT_MS);
        }
        // 403 (role is gone) and 422 will never succeed: drop the save
        if (error?.status !== 403 && error?.status !== 422) return;
      }
      // Stays unsaved if the user dragged again while this was sending
      store.dispatch(markTileOrderSaved({ owner, keys: order }));
      next = nextUnsaved();
    }
  } finally {
    sending = false;
  }
}

/** Get the user's saved order for every role they have. */
export async function loadTileOrders(): Promise<void> {
  const before = store.getState();
  const userId = before.user.id;
  try {
    const response = await ApiService.get<{
      success: boolean;
      data?: Record<string, unknown> | null;
    }>(userEndpoints.tileOrder);
    const { user, general } = store.getState();
    const data = response?.data;
    if (!response?.success || !data || user.id !== userId) return;

    const loaded: Record<string, string[] | null> = {};
    for (const role of ROLES) {
      const owner = tileOrderOwner(role, userId);
      if (!owner || !(role in data)) continue;
      // The phone has a newer order: dragged before or while this was loading
      if (
        before.general.unsavedTileOrders?.includes(owner) ||
        general.unsavedTileOrders?.includes(owner) ||
        general.tileOrder?.[owner] !== before.general.tileOrder?.[owner]
      ) {
        continue;
      }
      loaded[owner] = toKeys(data[role]);
    }
    store.dispatch(setLoadedTileOrders(loaded));
  } catch {
    // The copy on the phone (or the default order) stays
  }
}
