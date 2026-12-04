import { Stack } from "expo-router";

// Plain Stack: every screen file in this folder registers itself
export default function ChallengesLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
