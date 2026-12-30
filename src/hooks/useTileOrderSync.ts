import { useEffect } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { useAppSelector } from "@/src/hooks/hooks";
import { loadTileOrders, saveTileOrders } from "@/src/services/tileOrderService";
import { getAccountRole } from "@/src/state/slices/userSlice";

/**
 * Profile tile order: loaded when the app opens, after login and when the
 * account gets a new role. Orders not sent yet go out when the app is opened
 * or back online.
 */
export function useTileOrderSync() {
  const signedInId = useAppSelector((s) =>
    !s.user.isGuest && s.user.accessToken ? s.user.id : null,
  );
  const accountRole = useAppSelector((s) => getAccountRole(s.user));

  useEffect(() => {
    if (signedInId == null) return;
    void loadTileOrders();
  }, [signedInId, accountRole]);

  useEffect(() => {
    if (signedInId == null) return;
    void saveTileOrders();
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") void saveTileOrders();
    });
    const stopNetInfo = NetInfo.addEventListener((net) => {
      if (net.isConnected) void saveTileOrders();
    });
    return () => {
      appState.remove();
      stopNetInfo();
    };
  }, [signedInId]);
}
