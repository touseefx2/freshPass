import { useEffect, useRef } from "react";
import { Stack } from "expo-router";
import { CommonActions } from "@react-navigation/native";
import { useAppSelector } from "@/src/hooks/hooks";

export default function AccountStackLayout() {
  const activeMode = useAppSelector((state) => state.user.active_mode);
  const lastMode = useRef(activeMode);
  // Navigation of a screen in this stack: its dispatch acts on this stack
  const stackNavigation = useRef<{ dispatch: (action: object) => void } | null>(
    null,
  );

  // Business screens opened from outside Profile (header "Active" pill,
  // booking profile card, notifications…) become the root of this stack, so
  // they survived a mode switch and the customer Profile tab opened them
  // (12-09). On every switch, start this stack again at Profile.
  useEffect(() => {
    if (lastMode.current === activeMode) return;
    lastMode.current = activeMode;
    stackNavigation.current?.dispatch(
      CommonActions.reset({ index: 0, routes: [{ name: "index" }] }),
    );
  }, [activeMode]);

  return (
    <Stack
      screenOptions={{ headerShown: false }}
      screenListeners={({ navigation }) => {
        stackNavigation.current = navigation;
        return {};
      }}
    />
  );
}
