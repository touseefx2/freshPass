import React from "react";
import { useLocalSearchParams } from "expo-router";
import FanProfileScreen from "@/src/components/ambassador/FanProfileScreen";

/** Another member's public fan profile, by username. */
export default function MemberFanProfileScreen() {
  const { username } = useLocalSearchParams<{ username?: string }>();
  const name = typeof username === "string" ? username.replace(/^@/, "") : "";
  return <FanProfileScreen key={name} username={name || undefined} />;
}
