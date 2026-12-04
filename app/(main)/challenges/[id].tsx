import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import StackHeader from "@/src/components/StackHeader";
import ChallengeOverviewScreen from "@/src/components/challenge/ChallengeOverviewScreen";

/** One Weekly Challenge by id (past challenges, winner / cancelled pushes). */
export default function WeeklyChallengeByIdScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { id } = useLocalSearchParams<{ id?: string }>();
  // A bad id becomes NaN, which the screen shows as "not found"
  const challengeId = Number(Array.isArray(id) ? id[0] : id);
  return (
    <View style={styles.container}>
      <StackHeader title={t("wcTitle")} />
      <ChallengeOverviewScreen key={String(challengeId)} challengeId={challengeId} />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
  });
