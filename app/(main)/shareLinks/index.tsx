import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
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
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { formatCount } from "@/src/components/ambassador/parts";
import {
  ShareLinkTypeIcon,
  formatShareTime,
  shareLinkTitle,
} from "@/src/components/ambassador/shareLinkParts";
import { fetchShareLinks } from "@/src/services/shareLinkService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import type { ShareLink } from "@/src/types/sharedReel";

const PER_PAGE = 20;

/** My share links (Phase 5 Part A §2): every link I made, newest first. */
export default function ShareLinksScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const isGuest = useAppSelector((s) => s.user.isGuest);
  const hasToken = useAppSelector((s) => !!s.user.accessToken);
  const signedIn = hasToken && !isGuest;

  const [links, setLinks] = useState<ShareLink[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  // A page-1 load (initial or pull-to-refresh) is running: loadMore waits
  const firstLoadRef = useRef(false);

  const loadFirst = useCallback(
    async (mode: "initial" | "refresh") => {
      if (!signedIn) {
        setLoading(false);
        return;
      }
      const request = ++requestRef.current;
      firstLoadRef.current = true;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(false);
      try {
        const result = await fetchShareLinks(1, PER_PAGE);
        if (request !== requestRef.current) return;
        setLinks(result.links);
        setPage(1);
        setLastPage(result.meta.last_page);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.error("Share links failed:", err);
        setError(true);
      } finally {
        if (request === requestRef.current) {
          firstLoadRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [signedIn],
  );

  useEffect(() => {
    void loadFirst("initial");
  }, [loadFirst]);

  const loadMore = useCallback(async () => {
    if (
      !signedIn ||
      loadingMoreRef.current ||
      firstLoadRef.current ||
      loading ||
      page >= lastPage
    )
      return;
    const request = requestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const result = await fetchShareLinks(next, PER_PAGE);
      if (request !== requestRef.current) return;
      setLinks((prev) => {
        const seen = new Set(prev.map((l) => l.id));
        return [...prev, ...result.links.filter((l) => !seen.has(l.id))];
      });
      setPage(next);
      setLastPage(result.meta.last_page);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Share links next page failed:", err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [lastPage, loading, page, signedIn]);

  const openLink = useCallback(
    (link: ShareLink) => {
      router.push({
        pathname: "/(main)/shareLinks/[id]",
        params: { id: String(link.id) },
      } as any);
    },
    [router],
  );

  const renderEmpty = () => {
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("shlListLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void loadFirst("initial")}
        />
      );
    }
    return (
      <ClassStateView
        icon="link-outline"
        title={t("shlEmptyTitle")}
        message={t("shlEmptyText")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("shlListTitle")} />
      <FlatList
        data={links}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <ShareLinkRow link={item} styles={styles} theme={theme} onPress={openLink} />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          links.length > 0 ? (
            <InfoNote icon="insights" text={t("shlListIntro")} style={styles.intro} />
          ) : null
        }
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator style={styles.footer} size="small" color={theme.darkGreen} />
          ) : null
        }
        contentContainerStyle={[
          styles.list,
          { paddingBottom: insets.bottom + moderateHeightScale(24) },
        ]}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          signedIn ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadFirst("refresh")}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

function ShareLinkRow({
  link,
  styles,
  theme,
  onPress,
}: {
  link: ShareLink;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
  onPress: (link: ShareLink) => void;
}) {
  const { t } = useTranslation();
  const { title, subtitle } = shareLinkTitle(link, t);
  const created = formatShareTime(link.created_at);
  const clicks = t("shlClicksCount", { count: link.clicks_count, value: formatCount(link.clicks_count) });
  const conversions = t("shlConversionsCount", {
    count: link.conversions_count,
    value: formatCount(link.conversions_count),
  });

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => onPress(link)}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, clicks, conversions, created]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint={t("shlOpenStatsHint")}
    >
      <FlowCard style={styles.card}>
        <View style={styles.row}>
          <ShareLinkTypeIcon type={link.type} />
          <View style={styles.body}>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
            <Text style={styles.url} numberOfLines={1}>
              {link.share_url}
            </Text>
          </View>
          <MaterialCommunityIcons
            name="chevron-right"
            size={iconScale(22)}
            color={theme.lightGreen}
          />
        </View>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <MaterialCommunityIcons
              name="cursor-default-click-outline"
              size={iconScale(15)}
              color={theme.buttonBack}
            />
            <Text style={styles.statText}>{clicks}</Text>
          </View>
          <View style={styles.stat}>
            <MaterialCommunityIcons
              name="check-decagram-outline"
              size={iconScale(15)}
              color={theme.successGreen}
            />
            <Text style={styles.statText}>{conversions}</Text>
          </View>
          {created ? <Text style={styles.date}>{created}</Text> : null}
        </View>
      </FlowCard>
    </TouchableOpacity>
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
    intro: {
      marginBottom: moderateHeightScale(14),
    },
    separator: {
      height: moderateHeightScale(10),
    },
    footer: {
      paddingVertical: moderateHeightScale(16),
    },
    card: {
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(12),
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
    },
    body: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    title: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    subtitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.goldTextDark,
    },
    url: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    statsRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(14),
      paddingTop: moderateHeightScale(10),
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.lightGreen015,
    },
    stat: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
    },
    statText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    date: {
      marginLeft: "auto",
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });
