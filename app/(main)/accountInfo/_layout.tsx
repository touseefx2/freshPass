import { Stack } from "expo-router";

/**
 * Personal information on the main stack (no tab bar), opened from
 * My Profile Details → Account Info. Same screens as dashboard/(account)/(profile).
 */
export default function AccountInfoLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
