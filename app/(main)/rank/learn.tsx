import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { FlowCard } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { fetchRank, getCachedRank } from "@/src/services/rankService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import type { RankLearn } from "@/src/types/rank";

/**
 * "Learn About the Program" (QA Fix 06, p24 button): the program text from
 * GET /api/rank `learn`, sections in the server's order. Admin-edited, so
 * nothing here is hard-coded.
 */
export default function RankLearnScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const [learn, setLearn] = useState<RankLearn | null>(
    () => getCachedRank()?.learn ?? null,
  );
  const [loading, setLoading] = useState(learn == null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    let active = true;
    setFailed(false);
    fetchRank()
      .then((rank) => {
        if (active) setLearn(rank.learn);
      })
      .catch((err) => {
        if (!active || isRequestCanceled(err)) return;
        Logger.warn("Rank learn failed:", err);
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => load(), [load]);

  const body = () => {
    if (learn) {
      return (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + moderateHeightScale(28) },
          ]}
        >
          <View style={styles.hero}>
            <View style={styles.heroIcon}>
              <MaterialCommunityIcons
                name="school-outline"
                size={iconScale(26)}
                color={theme.goldTextDark}
              />
            </View>
            <Text style={styles.heroTitle} accessibilityRole="header">
              {learn.title ?? t("rankLearnAboutProgram")}
            </Text>
          </View>
          {learn.sections.map((section, index) => (
            <FlowCard key={`${index}-${section.title}`} style={styles.card}>
              {section.title ? (
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  {section.title}
                </Text>
              ) : null}
              {section.body ? (
                <Text style={styles.sectionBody}>{section.body}</Text>
              ) : null}
            </FlowCard>
          ))}
        </ScrollView>
      );
    }
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (failed) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("somethingWentWrong")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => {
            setLoading(true);
            load();
          }}
        />
      );
    }
    return (
      <ClassStateView
        icon="information-circle-outline"
        title={t("rankLearnAboutProgram")}
        message={t("rankLearnEmpty")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("rankLearnAboutProgram")} />
      {body()}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
      gap: moderateHeightScale(12),
    },
    hero: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      marginBottom: moderateHeightScale(4),
    },
    heroIcon: {
      width: moderateWidthScale(46),
      height: moderateWidthScale(46),
      borderRadius: moderateWidthScale(23),
      backgroundColor: theme.tileGoldCream,
      alignItems: "center",
      justifyContent: "center",
    },
    heroTitle: {
      flex: 1,
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    card: {
      gap: moderateHeightScale(6),
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
    },
    sectionTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sectionBody: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      lineHeight: fontSize.size14 * 1.5,
    },
  });
