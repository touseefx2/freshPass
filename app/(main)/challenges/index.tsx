import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import StackHeader from "@/src/components/StackHeader";
import ChallengeOverviewScreen from "@/src/components/challenge/ChallengeOverviewScreen";

/** This week's Weekly Challenge (member side). */
export default function WeeklyChallengeScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.container}>
      <StackHeader title={t("wcTitle")} />
      <ChallengeOverviewScreen />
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
