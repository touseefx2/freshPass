import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { MemberRow } from "@/src/components/ambassador/fanParts";
import {
  fetchBlockedMembers,
  unblockMember,
} from "@/src/services/fanProfileService";
import { isRequestCanceled } from "@/src/services/api";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import type { FanProfile } from "@/src/types/fanProfile";

/** Members I blocked (GET /api/fan-profile/blocked) with Unblock. */
export default function BlockedMembersScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();

  const [rows, setRows] = useState<FanProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async (mode: "initial" | "refresh") => {
    if (mode === "refresh") setRefreshing(true);
    else setLoading(true);
    setError(false);
    try {
      setRows(await fetchBlockedMembers());
    } catch (err) {
      if (isRequestCanceled(err)) return;
      Logger.error("Blocked members failed:", err);
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load("initial");
  }, [load]);

  const unblock = useCallback(
    async (profile: FanProfile) => {
      if (busyId != null) return;
      setBusyId(profile.user_id);
      try {
        await unblockMember(profile.user_id);
        setRows((prev) => prev.filter((r) => r.user_id !== profile.user_id));
        showBanner(t("fanUnblockedTitle"), "", "success");
      } catch (err) {
        const e = err as { data?: { message?: string }; message?: string } | null;
        showBanner(
          t("fanUnblockFailed"),
          e?.data?.message || e?.message || t("somethingWentWrong"),
          "error",
        );
      } finally {
        setBusyId(null);
      }
    },
    [busyId, showBanner, t],
  );

  const renderEmpty = () => {
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("fanLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void load("initial")}
        />
      );
    }
    return (
      <ClassStateView
        icon="shield-checkmark-outline"
        title={t("fanNoBlockedTitle")}
        message={t("fanNoBlockedText")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("fanBlockedMembers")} />
      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.user_id)}
        renderItem={({ item }) => (
          <MemberRow
            profile={item}
            right={
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => void unblock(item)}
                disabled={busyId != null}
                style={styles.unblock}
                accessibilityRole="button"
                accessibilityLabel={`${t("fanUnblock")} ${item.display_name || item.username}`}
              >
                {busyId === item.user_id ? (
                  <ActivityIndicator size="small" color={theme.darkGreen} />
                ) : (
                  <Text style={styles.unblockText}>{t("fanUnblock")}</Text>
                )}
              </TouchableOpacity>
            }
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: insets.bottom + moderateHeightScale(24) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    list: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    separator: {
      height: moderateHeightScale(10),
    },
    unblock: {
      minWidth: moderateWidthScale(84),
      minHeight: heightScale(38),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: 999,
      borderWidth: 1.5,
      borderColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    unblockText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
  });
