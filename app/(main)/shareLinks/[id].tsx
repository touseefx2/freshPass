import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { StatusPill, formatCount, type CommunityIcon } from "@/src/components/ambassador/parts";
import {
  ShareLinkTypeIcon,
  formatShareTime,
  shareLinkTitle,
  shareLinkTypeLabel,
} from "@/src/components/ambassador/shareLinkParts";
import { fetchShareLinkStats } from "@/src/services/shareLinkService";
import { isRequestCanceled } from "@/src/services/api";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import type { ShareLinkClick, ShareLinkStats } from "@/src/types/sharedReel";

const errorStatus = (err: unknown): number | undefined =>
  (err as { status?: number; response?: { status?: number } } | null)?.status ??
  (err as { response?: { status?: number } } | null)?.response?.status;

/** Link stats (Phase 5 Part A §3): clicks, conversions, rate, recent clicks. */
export default function ShareLinkStatsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const linkId = id ? String(id) : "";
  const isGuest = useAppSelector((s) => s.user.isGuest);
  const hasToken = useAppSelector((s) => !!s.user.accessToken);
  const signedIn = hasToken && !isGuest;
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;

  const [stats, setStats] = useState<ShareLinkStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [sharing, setSharing] = useState(false);
  const requestRef = useRef(0);
  const shareBusyRef = useRef(false);
  const statsRef = useRef(stats);
  statsRef.current = stats;

  const load = useCallback(
    async (mode: "initial" | "refresh") => {
      if (!signedIn || !linkId) {
        setLoading(false);
        setNotFound(!linkId);
        return;
      }
      const request = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(false);
      try {
        const result = await fetchShareLinkStats(linkId);
        if (request !== requestRef.current) return;
        setStats(result);
        setNotFound(false);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        if (errorStatus(err) === 404) {
          setStats(null);
          setNotFound(true);
          return;
        }
        Logger.error("Share link stats failed:", err);
        if (statsRef.current) {
          showBannerRef.current(
            t("shlStatsLoadError"),
            (err as Error)?.message || t("somethingWentWrong"),
            "error",
          );
        } else {
          setError(true);
        }
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [linkId, signedIn, t],
  );

  useEffect(() => {
    void load("initial");
  }, [load]);

  const url = stats?.link.share_url ?? "";

  const copyLink = useCallback(async () => {
    if (!url) return;
    try {
      await Clipboard.setStringAsync(url);
      showBannerRef.current(t("shlLinkCopied"), url, "success", 2000);
    } catch (err) {
      Logger.warn("Copy share link failed:", err);
      showBannerRef.current(t("error"), t("shlCopyFailed"), "error");
    }
  }, [t, url]);

  const shareLink = useCallback(async () => {
    if (!url || shareBusyRef.current) return;
    shareBusyRef.current = true;
    setSharing(true);
    try {
      await Share.share({ message: url });
    } catch (err) {
      Logger.warn("Share link sheet failed:", err);
    } finally {
      shareBusyRef.current = false;
      setSharing(false);
    }
  }, [url]);

  const renderBody = () => {
    if (loading && !stats) return <ClassStateView loading message={t("loading")} />;
    if (notFound) {
      return (
        <ClassStateView
          icon="link-outline"
          title={t("shlNotFoundTitle")}
          message={t("shlNotFoundText")}
        />
      );
    }
    if (error || !stats) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("shlStatsLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void load("initial")}
        />
      );
    }

    const { link } = stats;
    const { title, subtitle } = shareLinkTitle(link, t);
    const created = formatShareTime(link.created_at);
    const rate =
      stats.conversion_rate == null
        ? "—"
        : `${Number(stats.conversion_rate.toFixed(1)).toLocaleString()}%`;

    return (
      <>
        <FlowCard style={styles.headerCard}>
          <View style={styles.headerRow}>
            <ShareLinkTypeIcon type={link.type} size={48} />
            <View style={styles.headerBody}>
              <Text style={styles.typeLabel}>{shareLinkTypeLabel(link.type, t)}</Text>
              <Text style={styles.title} numberOfLines={3}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={styles.subtitle} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.urlBox}>
            <MaterialCommunityIcons name="link-variant" size={iconScale(16)} color={theme.buttonBack} />
            <Text style={styles.urlText} numberOfLines={1} selectable>
              {link.share_url}
            </Text>
          </View>
          <View style={styles.buttonRow}>
            <FlowButton
              label={t("shlCopyLink")}
              icon="content-copy"
              variant="outline"
              onPress={() => void copyLink()}
              style={styles.button}
              singleLine
            />
            <FlowButton
              label={t("share")}
              icon="ios-share"
              onPress={() => void shareLink()}
              loading={sharing}
              disabled={sharing}
              style={styles.button}
              singleLine
            />
          </View>
          {created ? (
            <Text style={styles.created}>{t("shlCreatedOn", { date: created })}</Text>
          ) : null}
        </FlowCard>

        <View style={styles.tiles}>
          <StatTile
            icon="cursor-default-click-outline"
            label={t("shlStatClicks")}
            value={formatCount(stats.clicks)}
            styles={styles}
            theme={theme}
          />
          <StatTile
            icon="check-decagram-outline"
            label={t("shlStatConversions")}
            value={formatCount(stats.conversions)}
            styles={styles}
            theme={theme}
          />
          <StatTile
            icon="percent-outline"
            label={t("shlStatConversionRate")}
            value={rate}
            styles={styles}
            theme={theme}
            gold
          />
        </View>

        <InfoNote icon="info-outline" text={t("shlDedupNote")} style={styles.note} />

        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("shlRecentClicks")}
        </Text>
        {stats.recent_clicks.length === 0 ? (
          <FlowCard style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t("shlNoClicksYet")}</Text>
          </FlowCard>
        ) : (
          <FlowCard style={styles.clicksCard}>
            {stats.recent_clicks.map((click, index) => (
              <ClickRow
                key={click.id}
                click={click}
                first={index === 0}
                styles={styles}
                theme={theme}
              />
            ))}
          </FlowCard>
        )}
      </>
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("shlStatsTitle")} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          signedIn && !notFound ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          ) : undefined
        }
      >
        {renderBody()}
      </ScrollView>
    </View>
  );
}

function StatTile({
  icon,
  label,
  value,
  gold = false,
  styles,
  theme,
}: {
  icon: CommunityIcon;
  label: string;
  value: string;
  gold?: boolean;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  return (
    <View
      style={[styles.tile, gold && styles.tileGold]}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <MaterialCommunityIcons
        name={icon}
        size={iconScale(18)}
        color={gold ? theme.goldTextDark : theme.buttonBack}
      />
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.tileLabel} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

function ClickRow({
  click,
  first,
  styles,
  theme,
}: {
  click: ShareLinkClick;
  first: boolean;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const converted = !!click.converted_at || !!click.conversion_type;
  const when = formatShareTime(click.created_at) ?? "";
  const who = click.visitor_user_id != null ? t("shlVisitorMember") : t("shlVisitorGuest");
  return (
    <View
      style={[styles.clickRow, !first && styles.clickRowBorder]}
      accessible
      accessibilityLabel={[who, when, converted ? t("shlConverted") : null]
        .filter(Boolean)
        .join(", ")}
    >
      <View style={styles.clickIcon}>
        <MaterialCommunityIcons
          name={click.visitor_user_id != null ? "account-outline" : "earth"}
          size={iconScale(16)}
          color={theme.buttonBack}
        />
      </View>
      <View style={styles.clickBody}>
        <Text style={styles.clickWho} numberOfLines={1}>
          {who}
        </Text>
        {when ? <Text style={styles.clickWhen}>{when}</Text> : null}
      </View>
      {converted ? (
        <StatusPill label={t("shlConverted")} tone="success" icon="check" />
      ) : null}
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
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    headerCard: {
      padding: moderateWidthScale(16),
      borderRadius: moderateWidthScale(18),
      gap: moderateHeightScale(14),
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    headerBody: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    typeLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      textTransform: "uppercase",
      letterSpacing: 0.6,
    },
    title: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    subtitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.goldTextDark,
    },
    urlBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.lightGreen015,
    },
    urlText: {
      flex: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    buttonRow: {
      flexDirection: "row",
      gap: moderateWidthScale(10),
    },
    button: {
      flex: 1,
    },
    created: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    tiles: {
      flexDirection: "row",
      gap: moderateWidthScale(10),
      marginTop: moderateHeightScale(14),
    },
    tile: {
      flex: 1,
      alignItems: "flex-start",
      gap: moderateHeightScale(4),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.lightGreen015,
    },
    tileGold: {
      backgroundColor: theme.tileGoldCream,
      borderColor: theme.goldBorder,
    },
    tileValue: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    tileLabel: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    note: {
      marginTop: moderateHeightScale(14),
    },
    sectionTitle: {
      marginTop: moderateHeightScale(20),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    emptyCard: {
      padding: moderateWidthScale(16),
      borderRadius: moderateWidthScale(16),
    },
    emptyText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
    },
    clicksCard: {
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
    },
    clickRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      minHeight: moderateHeightScale(52),
      paddingVertical: moderateHeightScale(10),
    },
    clickRowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.lightGreen015,
    },
    clickIcon: {
      width: moderateWidthScale(32),
      height: moderateWidthScale(32),
      borderRadius: moderateWidthScale(16),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
    },
    clickBody: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    clickWho: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    clickWhen: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });
