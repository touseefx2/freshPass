import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LeafLogo } from "@/assets/icons";
import AppImage from "@/src/components/AppImage";
import EmptyState from "@/src/components/emptyState";
import VerifiedTick from "@/src/components/freshy/VerifiedTick";
import { rtlMirror } from "@/src/constant/rtl";
import { useTheme } from "@/src/hooks/hooks";
import {
  fetchFreshyProfile,
  fetchFreshyUpdate,
  fetchFreshyUpdates,
  type FreshyProfile,
  type FreshyUpdate,
} from "@/src/services/freshyService";
import Logger from "@/src/services/logger";
import {
  FRESHY_SECTION_ID,
  fetchFreshyFeed,
} from "@/src/services/reelsService";
import { Theme } from "@/src/theme/colors";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { fontSize, fonts } from "@/src/theme/fonts";
import type { FeedReel } from "@/src/types/reels";
import { resolveApiImageUrl } from "@/src/utils/media";

type TabKey = "reels" | "details" | "updates" | "about";
const TABS: { key: TabKey; label: string }[] = [
  { key: "reels", label: "freshyTabReels" },
  { key: "details", label: "freshyTabDetails" },
  { key: "updates", label: "freshyTabUpdates" },
  { key: "about", label: "freshyTabAbout" },
];

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];
const UPDATE_ICONS: Record<string, Icon> = {
  announcement: "bullhorn",
  challenge: "trophy",
  program: "account-group",
  academy: "school",
};
const updateIcon = (type: string): Icon => UPDATE_ICONS[type] ?? "bullhorn";

const REELS_PAGE = 18;
const UPDATES_PAGE = 10;
const GRID_GAP = moderateWidthScale(8);
const PAGE_PAD = moderateWidthScale(16);

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.max(0, Math.round(n)));
}

function formatDate(iso: string | null, language: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleDateString(language || undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return date.toDateString();
  }
}

type OpenUpdate =
  | { state: "loading" }
  | { state: "gone" }
  | { state: "error"; id: number }
  | { state: "ready"; update: FreshyUpdate };

/**
 * Freshy's official profile (client sample 12-07). Freshy is the FreshPass
 * host, not a business: no services, booking, reviews, hours or followers.
 * Header/Details/About = business details + freshy_profile; Reels = Freshy
 * feed; Updates = /api/freshy/updates.
 */
export default function FreshyProfileScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const params = useLocalSearchParams<{ business_id?: string; tab?: string }>();
  const businessId = params.business_id ? String(params.business_id) : "";

  const [profile, setProfile] = useState<FreshyProfile | null>(null);
  const [status, setStatus] = useState<"loading" | "error" | "ready">(
    "loading",
  );
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<TabKey>(
    TABS.some((x) => x.key === params.tab) ? (params.tab as TabKey) : "reels",
  );

  // Reels tab
  const [reels, setReels] = useState<FeedReel[]>([]);
  const [reelsTotal, setReelsTotal] = useState<number | null>(null);
  const [reelsCursor, setReelsCursor] = useState<string | null>(null);
  const [reelsHasMore, setReelsHasMore] = useState(false);
  const [reelsStatus, setReelsStatus] = useState<
    "idle" | "loading" | "error" | "ready"
  >("idle");
  const reelsLoadingMoreRef = useRef(false);
  const [reelsLoadingMore, setReelsLoadingMore] = useState(false);

  // Updates tab
  const [updates, setUpdates] = useState<FreshyUpdate[]>([]);
  const [updatesPage, setUpdatesPage] = useState(1);
  const [updatesLastPage, setUpdatesLastPage] = useState(1);
  const [updatesStatus, setUpdatesStatus] = useState<
    "idle" | "loading" | "error" | "ready"
  >("idle");
  const updatesLoadingMoreRef = useRef(false);
  const [updatesLoadingMore, setUpdatesLoadingMore] = useState(false);

  const [openUpdate, setOpenUpdate] = useState<OpenUpdate | null>(null);
  const openRequestRef = useRef(0);

  const loadProfile = useCallback(async () => {
    if (!businessId) {
      setStatus("error");
      return;
    }
    try {
      setProfile(await fetchFreshyProfile(businessId));
      setStatus("ready");
    } catch (error) {
      Logger.error("Failed to load Freshy profile:", error);
      setStatus((prev) => (prev === "ready" ? prev : "error"));
    }
  }, [businessId]);

  const loadReels = useCallback(async () => {
    setReelsStatus((prev) => (prev === "ready" ? prev : "loading"));
    try {
      const { reels: list, meta } = await fetchFreshyFeed({
        per_page: REELS_PAGE,
      });
      setReels(list);
      setReelsTotal(meta.total ?? null);
      setReelsCursor(meta.next_cursor ?? null);
      setReelsHasMore(!!meta.has_more && !!meta.next_cursor);
      setReelsStatus("ready");
    } catch (error) {
      Logger.error("Failed to load Freshy reels:", error);
      setReelsStatus((prev) => (prev === "ready" ? prev : "error"));
    }
  }, []);

  const loadMoreReels = useCallback(async () => {
    if (!reelsHasMore || !reelsCursor || reelsLoadingMoreRef.current) return;
    reelsLoadingMoreRef.current = true;
    setReelsLoadingMore(true);
    try {
      const { reels: list, meta } = await fetchFreshyFeed({
        per_page: REELS_PAGE,
        cursor: reelsCursor,
      });
      setReels((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...list.filter((r) => !seen.has(r.id))];
      });
      if (meta.total != null) setReelsTotal(meta.total);
      setReelsCursor(meta.next_cursor ?? null);
      setReelsHasMore(!!meta.has_more && !!meta.next_cursor);
    } catch (error) {
      Logger.error("Failed to load more Freshy reels:", error);
    } finally {
      reelsLoadingMoreRef.current = false;
      setReelsLoadingMore(false);
    }
  }, [reelsCursor, reelsHasMore]);

  const loadUpdates = useCallback(async () => {
    setUpdatesStatus((prev) => (prev === "ready" ? prev : "loading"));
    try {
      const result = await fetchFreshyUpdates({
        page: 1,
        per_page: UPDATES_PAGE,
      });
      setUpdates(result.updates);
      setUpdatesPage(result.currentPage);
      setUpdatesLastPage(result.lastPage);
      setUpdatesStatus("ready");
    } catch (error) {
      Logger.error("Failed to load Freshy updates:", error);
      setUpdatesStatus((prev) => (prev === "ready" ? prev : "error"));
    }
  }, []);

  const loadMoreUpdates = useCallback(async () => {
    if (updatesPage >= updatesLastPage || updatesLoadingMoreRef.current) return;
    updatesLoadingMoreRef.current = true;
    setUpdatesLoadingMore(true);
    try {
      const result = await fetchFreshyUpdates({
        page: updatesPage + 1,
        per_page: UPDATES_PAGE,
      });
      setUpdates((prev) => {
        const seen = new Set(prev.map((u) => u.id));
        return [...prev, ...result.updates.filter((u) => !seen.has(u.id))];
      });
      setUpdatesPage(result.currentPage);
      setUpdatesLastPage(result.lastPage);
    } catch (error) {
      Logger.error("Failed to load more Freshy updates:", error);
    } finally {
      updatesLoadingMoreRef.current = false;
      setUpdatesLoadingMore(false);
    }
  }, [updatesLastPage, updatesPage]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  // Each list loads the first time its tab is opened
  useEffect(() => {
    if (tab === "reels" && reelsStatus === "idle") void loadReels();
    if (tab === "updates" && updatesStatus === "idle") void loadUpdates();
  }, [loadReels, loadUpdates, reelsStatus, tab, updatesStatus]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      loadProfile(),
      tab === "reels" ? loadReels() : null,
      tab === "updates" ? loadUpdates() : null,
    ]);
    setRefreshing(false);
  }, [loadProfile, loadReels, loadUpdates, tab]);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
      const nearEnd =
        layoutMeasurement.height + contentOffset.y >=
        contentSize.height - moderateHeightScale(400);
      if (!nearEnd) return;
      if (tab === "reels") void loadMoreReels();
      if (tab === "updates") void loadMoreUpdates();
    },
    [loadMoreReels, loadMoreUpdates, tab],
  );

  const openReel = useCallback(
    (reel: FeedReel) => {
      router.push({
        pathname: "/(main)/reelsFeed" as any,
        params: {
          category_id: String(FRESHY_SECTION_ID),
          first_reel_id: String(reel.id),
        },
      });
    },
    [router],
  );

  const showUpdate = useCallback((update: FreshyUpdate) => {
    openRequestRef.current += 1;
    setOpenUpdate({ state: "ready", update });
  }, []);

  /** Latest Announcement / links: always ask the server (it may be hidden). */
  const openUpdateById = useCallback(async (id: number) => {
    const request = ++openRequestRef.current;
    setOpenUpdate({ state: "loading" });
    try {
      const update = await fetchFreshyUpdate(id);
      if (openRequestRef.current === request) {
        setOpenUpdate({ state: "ready", update });
      }
    } catch (error: any) {
      Logger.error("Failed to load Freshy update:", error);
      if (openRequestRef.current !== request) return;
      // Only 404 means hidden / deleted; offline or 500 can be retried
      setOpenUpdate(
        error?.status === 404 ? { state: "gone" } : { state: "error", id },
      );
    }
  }, []);

  const closeUpdate = useCallback(() => {
    openRequestRef.current += 1;
    setOpenUpdate(null);
  }, []);

  const tileWidth = Math.floor(
    (screenWidth - PAGE_PAD * 2 - GRID_GAP * 2) / 3,
  );
  const tileHeight = Math.round(tileWidth * 1.5);
  const language = i18n.language;
  const fp = profile?.profile ?? null;
  const reelsCount = reelsTotal ?? fp?.reels_count ?? reels.length;

  const backButton = (
    <TouchableOpacity
      style={styles.iconBtn}
      onPress={() => router.back()}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={t("back")}
    >
      <MaterialIcons
        name="arrow-back"
        style={rtlMirror()}
        size={moderateWidthScale(24)}
        color={theme.white}
      />
    </TouchableOpacity>
  );

  const brand = (
    <View style={styles.brand} pointerEvents="none">
      <LeafLogo
        width={moderateWidthScale(34)}
        height={moderateWidthScale(34)}
        color1={theme.orangeBrown}
        color2={theme.white}
      />
      <View>
        <Text style={styles.brandTitle}>
          FreshPass<Text style={styles.brandTm}>™</Text>
        </Text>
        <Text style={styles.brandTagline} numberOfLines={1}>
          {t("alwaysReadyAlwaysYou")}
        </Text>
      </View>
    </View>
  );

  const topRow = (
    <View style={styles.topRow}>
      {backButton}
      {brand}
      <View style={styles.iconBtn} />
    </View>
  );

  if (status !== "ready" || !profile) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="light-content" />
        <LinearGradient
          colors={[theme.freshyHeaderTop, theme.freshyHeaderBottom]}
          style={[styles.header, { paddingTop: insets.top + moderateHeightScale(6) }]}
        >
          {topRow}
        </LinearGradient>
        {status === "loading" ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.darkGreen} />
          </View>
        ) : (
          <EmptyState
            icon="wifi-off"
            title={t("somethingWentWrong")}
            actionTitle={t("retry")}
            onActionPress={() => {
              setStatus("loading");
              void loadProfile();
            }}
          />
        )}
      </View>
    );
  }

  const avatarUri = resolveApiImageUrl(profile.logoUrl);
  const latest = fp?.latest_announcement ?? null;

  const header = (
    <LinearGradient
      colors={[theme.freshyHeaderTop, theme.freshyHeaderBottom]}
      style={[styles.header, { paddingTop: insets.top + moderateHeightScale(6) }]}
    >
      {topRow}
      <View style={styles.profileRow}>
        <View style={styles.avatarRing}>
          {avatarUri ? (
            <AppImage uri={avatarUri} style={styles.avatar} resizeMode="cover" />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <LeafLogo
                width={moderateWidthScale(44)}
                height={moderateWidthScale(44)}
                color1={theme.orangeBrown}
                color2={theme.white}
              />
            </View>
          )}
        </View>
        <View style={styles.profileText}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {profile.title}
            </Text>
            {profile.isOfficial ? (
              <VerifiedTick size={moderateWidthScale(26)} />
            ) : null}
          </View>
          {!!fp?.title && <Text style={styles.hostTitle}>{fp.title}</Text>}
          {!!fp?.badge && (
            <View style={styles.badge}>
              <MaterialCommunityIcons
                name="bullhorn"
                size={moderateWidthScale(16)}
                color={theme.freshyGold}
              />
              <Text style={styles.badgeText} numberOfLines={1}>
                {fp.badge}
              </Text>
            </View>
          )}
        </View>
      </View>
      {!!profile.description && (
        <Text style={styles.description}>{profile.description}</Text>
      )}
      {latest ? (
        <TouchableOpacity
          style={styles.latestCard}
          activeOpacity={0.8}
          onPress={() => void openUpdateById(latest.id)}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons
            name="bullhorn"
            size={moderateWidthScale(36)}
            color={theme.freshyGold}
          />
          <View style={styles.latestText}>
            <Text style={styles.latestTitle} numberOfLines={1}>
              {latest.title || t("freshyLatestAnnouncement")}
            </Text>
            {!!latest.summary && (
              <Text style={styles.latestSummary} numberOfLines={2}>
                {latest.summary}
              </Text>
            )}
          </View>
          <MaterialIcons
            name="chevron-right"
            style={rtlMirror()}
            size={moderateWidthScale(26)}
            color={theme.white}
          />
        </TouchableOpacity>
      ) : null}
    </LinearGradient>
  );

  const tabBar = (
    <View style={styles.tabBar}>
      <View style={styles.tabRow} accessibilityRole="tablist">
      {TABS.map((item) => {
        const active = item.key === tab;
        return (
          <TouchableOpacity
            key={item.key}
            style={styles.tabBtn}
            onPress={() => setTab(item.key)}
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Text
              style={[styles.tabText, active && styles.tabTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {t(item.label)}
            </Text>
            <View style={[styles.tabLine, active && styles.tabLineActive]} />
          </TouchableOpacity>
        );
      })}
      </View>
    </View>
  );

  const loader = (
    <View style={styles.tabLoader}>
      <ActivityIndicator color={theme.darkGreen} />
    </View>
  );

  const tabError = (retry: () => void) => (
    <View style={styles.tabEmpty}>
      <Text style={styles.tabEmptyText}>{t("somethingWentWrong")}</Text>
      <TouchableOpacity onPress={retry} style={styles.retryBtn}>
        <Text style={styles.retryText}>{t("retry")}</Text>
      </TouchableOpacity>
    </View>
  );

  const emptyText = (text: string) => (
    <View style={styles.tabEmpty}>
      <Text style={styles.tabEmptyText}>{text}</Text>
    </View>
  );

  const renderReels = () => {
    if (reelsStatus === "loading" || reelsStatus === "idle") return loader;
    if (reelsStatus === "error") return tabError(() => void loadReels());
    if (reels.length === 0) return emptyText(t("freshyNoReels"));
    return (
      <View>
        <Text style={styles.sectionTitle}>
          {t("freshyAllReels", { count: reelsCount })}
        </Text>
        <View style={styles.grid}>
          {reels.map((reel) => {
            const thumb = resolveApiImageUrl(reel.video?.thumbnail_url);
            return (
              <TouchableOpacity
                key={reel.id}
                style={[styles.tile, { width: tileWidth, height: tileHeight }]}
                activeOpacity={0.85}
                onPress={() => openReel(reel)}
                accessibilityRole="button"
                accessibilityLabel={reel.caption || t("freshyTabReels")}
              >
                {thumb ? (
                  <AppImage uri={thumb} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : null}
                <LinearGradient
                  pointerEvents="none"
                  colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.7)"]}
                  style={styles.tileShade}
                />
                <View style={styles.tileViews}>
                  <MaterialIcons
                    name="play-arrow"
                    size={moderateWidthScale(20)}
                    color={theme.white}
                  />
                  <Text style={styles.tileViewsText}>
                    {formatCount(reel.stats?.views ?? 0)}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        {reelsLoadingMore ? loader : null}
      </View>
    );
  };

  const infoRow = (
    key: string,
    icon: Icon,
    title: string,
    body: React.ReactNode,
    last: boolean,
  ) => (
    <View key={key} style={[styles.infoRow, !last && styles.infoRowDivider]}>
      <View style={styles.iconDisc}>
        <MaterialCommunityIcons
          name={icon}
          size={moderateWidthScale(24)}
          color={theme.freshyTitleGreen}
        />
      </View>
      <View style={styles.infoText}>
        <Text style={styles.infoTitle}>{title}</Text>
        {body}
      </View>
    </View>
  );

  const renderDetails = () => {
    const d = fp?.details;
    const rows = [
      d?.role ? { key: "role", icon: "calendar-month-outline" as Icon, title: t("freshyRole"), text: d.role } : null,
      d?.what_i_do ? { key: "do", icon: "access-point" as Icon, title: t("freshyWhatIDo"), text: d.what_i_do } : null,
      d?.for ? { key: "for", icon: "account-group" as Icon, title: t("freshyFor"), text: d.for } : null,
    ].filter(Boolean) as { key: string; icon: Icon; title: string; text: string }[];
    if (rows.length === 0) return emptyText(t("freshyNothingYet"));
    return (
      <View style={styles.card}>
        {rows.map((row, i) =>
          infoRow(
            row.key,
            row.icon,
            row.title,
            <Text style={styles.infoBody}>{row.text}</Text>,
            i === rows.length - 1,
          ),
        )}
      </View>
    );
  };

  const renderAbout = () => {
    const a = fp?.about;
    const rows: React.ReactNode[] = [];
    const items: { key: string; icon: Icon; title: string; body: React.ReactNode }[] = [];
    if (a?.meet) {
      items.push({
        key: "meet",
        icon: "information-outline",
        title: t("freshyMeet", { name: profile.title }),
        body: <Text style={styles.infoBody}>{a.meet}</Text>,
      });
    }
    if (a?.mission) {
      items.push({
        key: "mission",
        icon: "bullseye-arrow",
        title: t("freshyMission"),
        body: <Text style={styles.infoBody}>{a.mission}</Text>,
      });
    }
    if (a?.expect?.length) {
      items.push({
        key: "expect",
        icon: "account-group",
        title: t("freshyExpect"),
        body: (
          <View style={styles.expectList}>
            {a.expect.map((line, i) => (
              <View key={`${i}-${line}`} style={styles.expectRow}>
                <View style={styles.checkDisc}>
                  <MaterialIcons
                    name="check"
                    size={moderateWidthScale(14)}
                    color={theme.white}
                  />
                </View>
                <Text style={styles.expectText}>{line}</Text>
              </View>
            ))}
          </View>
        ),
      });
    }
    if (items.length === 0) return emptyText(t("freshyNothingYet"));
    items.forEach((item, i) =>
      rows.push(infoRow(item.key, item.icon, item.title, item.body, i === items.length - 1)),
    );
    return <View style={styles.card}>{rows}</View>;
  };

  const renderUpdateHead = (update: FreshyUpdate) => (
    <View style={styles.updateHead}>
      <View style={styles.updateTypeChip}>
        <MaterialCommunityIcons
          name={updateIcon(update.type)}
          size={moderateWidthScale(15)}
          color={theme.freshyTitleGreen}
        />
      </View>
      <Text style={styles.updateType} numberOfLines={1}>
        {update.type_label ?? ""}
      </Text>
      {!!update.published_at && (
        <View style={styles.updateDate}>
          <MaterialCommunityIcons
            name="calendar-blank-outline"
            size={moderateWidthScale(16)}
            color={theme.freshyBody}
          />
          <Text style={styles.updateDateText}>
            {formatDate(update.published_at, language)}
          </Text>
        </View>
      )}
    </View>
  );

  const renderUpdates = () => {
    if (updatesStatus === "loading" || updatesStatus === "idle") return loader;
    if (updatesStatus === "error") return tabError(() => void loadUpdates());
    if (updates.length === 0) return emptyText(t("freshyNoUpdates"));
    return (
      <View style={styles.updatesList}>
        {updates.map((update) => (
          <View key={update.id} style={styles.updateCard}>
            {renderUpdateHead(update)}
            {!!update.title && (
              <Text style={styles.updateTitle}>{update.title}</Text>
            )}
            {!!update.summary && (
              <Text style={styles.updateSummary}>{update.summary}</Text>
            )}
            {update.has_more ? (
              <>
                <View style={styles.updateDivider} />
                <TouchableOpacity
                  style={styles.readMore}
                  onPress={() => showUpdate(update)}
                  hitSlop={{ top: 8, bottom: 8, left: 4, right: 12 }}
                  accessibilityRole="button"
                >
                  <Text style={styles.readMoreText}>{t("freshyReadMore")}</Text>
                  <MaterialIcons
                    name="chevron-right"
                    style={rtlMirror()}
                    size={moderateWidthScale(20)}
                    color={theme.freshyReadMore}
                  />
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        ))}
        {updatesLoadingMore ? loader : null}
      </View>
    );
  };

  const content =
    tab === "reels"
      ? renderReels()
      : tab === "details"
        ? renderDetails()
        : tab === "updates"
          ? renderUpdates()
          : renderAbout();

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        stickyHeaderIndices={[1]}
        onScroll={onScroll}
        scrollEventThrottle={200}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + moderateHeightScale(24) }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={theme.white}
            colors={[theme.darkGreen]}
          />
        }
      >
        {header}
        {tabBar}
        <View style={styles.tabContent}>{content}</View>
      </ScrollView>

      <Modal
        visible={openUpdate != null}
        animationType="slide"
        transparent
        onRequestClose={closeUpdate}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={closeUpdate}
            accessibilityLabel={t("close")}
          />
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: insets.bottom + moderateHeightScale(16) },
            ]}
          >
            <View style={styles.modalHandle} />
            <TouchableOpacity
              style={styles.modalClose}
              onPress={closeUpdate}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={t("close")}
            >
              <MaterialIcons
                name="close"
                size={moderateWidthScale(22)}
                color={theme.freshyTitleGreen}
              />
            </TouchableOpacity>
            {openUpdate?.state === "loading" ? (
              <View style={styles.modalCenter}>
                <ActivityIndicator color={theme.darkGreen} />
              </View>
            ) : openUpdate?.state === "gone" ? (
              <View style={styles.modalCenter}>
                <MaterialCommunityIcons
                  name="bullhorn-outline"
                  size={moderateWidthScale(36)}
                  color={theme.freshyBody}
                />
                <Text style={styles.modalGone}>{t("freshyUpdateUnavailable")}</Text>
              </View>
            ) : openUpdate?.state === "error" ? (
              <View style={styles.modalCenter}>
                <Text style={styles.modalGone}>{t("somethingWentWrong")}</Text>
                <TouchableOpacity
                  style={styles.retryBtn}
                  onPress={() => void openUpdateById(openUpdate.id)}
                  accessibilityRole="button"
                >
                  <Text style={styles.retryText}>{t("retry")}</Text>
                </TouchableOpacity>
              </View>
            ) : openUpdate?.state === "ready" ? (
              <ScrollView
                style={styles.modalScroll}
                showsVerticalScrollIndicator={false}
              >
                {renderUpdateHead(openUpdate.update)}
                {!!openUpdate.update.title && (
                  <Text style={styles.updateTitle}>{openUpdate.update.title}</Text>
                )}
                <Text style={styles.modalBody}>
                  {openUpdate.update.body || openUpdate.update.summary || ""}
                </Text>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.freshyCream },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    header: {
      paddingHorizontal: PAGE_PAD,
      paddingBottom: moderateHeightScale(40),
    },
    topRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: moderateHeightScale(52),
    },
    iconBtn: {
      width: moderateWidthScale(44),
      height: moderateWidthScale(44),
      alignItems: "center",
      justifyContent: "center",
    },
    brand: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    brandTitle: {
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    brandTm: { fontSize: fontSize.size10, fontFamily: fonts.fontMedium },
    brandTagline: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white85,
    },
    profileRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: moderateHeightScale(14),
      gap: moderateWidthScale(16),
    },
    avatarRing: {
      width: moderateWidthScale(108),
      height: moderateWidthScale(108),
      borderRadius: moderateWidthScale(54),
      borderWidth: moderateWidthScale(3),
      borderColor: theme.freshyGold,
      padding: moderateWidthScale(2),
    },
    avatar: {
      width: "100%",
      height: "100%",
      borderRadius: moderateWidthScale(50),
      backgroundColor: theme.freshyChip,
    },
    avatarEmpty: { alignItems: "center", justifyContent: "center" },
    profileText: { flex: 1, gap: moderateHeightScale(6) },
    nameRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    name: {
      flexShrink: 1,
      fontSize: fontSize.size32,
      fontFamily: fonts.fontExtraBold,
      color: theme.white,
    },
    hostTitle: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.freshyGold,
    },
    badge: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(22),
      backgroundColor: theme.freshyChip,
      maxWidth: "100%",
    },
    badgeText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    description: {
      marginTop: moderateHeightScale(16),
      fontSize: fontSize.size16,
      lineHeight: fontSize.size16 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.white,
    },
    latestCard: {
      marginTop: moderateHeightScale(16),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.freshyGoldSoft,
      backgroundColor: theme.freshyCardOnDark,
    },
    latestText: { flex: 1, gap: moderateHeightScale(3) },
    latestTitle: {
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    latestSummary: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.white85,
    },
    tabRow: { flexDirection: "row", width: "100%" },
    tabBar: {
      marginTop: -moderateHeightScale(24),
      paddingHorizontal: moderateWidthScale(8),
      paddingTop: moderateHeightScale(10),
      backgroundColor: theme.freshyCream,
      borderTopLeftRadius: moderateWidthScale(24),
      borderTopRightRadius: moderateWidthScale(24),
      borderBottomWidth: 1,
      borderBottomColor: theme.freshyCardBorder,
    },
    tabBtn: {
      flex: 1,
      alignItems: "center",
      paddingTop: moderateHeightScale(10),
      minHeight: moderateHeightScale(48),
      justifyContent: "space-between",
    },
    tabText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.freshyBody,
    },
    tabTextActive: {
      fontFamily: fonts.fontExtraBold,
      color: theme.text,
    },
    tabLine: {
      marginTop: moderateHeightScale(10),
      width: "72%",
      height: moderateHeightScale(4),
      borderRadius: moderateHeightScale(2),
      backgroundColor: "transparent",
    },
    tabLineActive: { backgroundColor: theme.freshyTabLine },
    tabContent: { paddingHorizontal: PAGE_PAD, paddingTop: moderateHeightScale(16) },
    tabLoader: { paddingVertical: moderateHeightScale(28), alignItems: "center" },
    tabEmpty: {
      paddingVertical: moderateHeightScale(40),
      alignItems: "center",
      gap: moderateHeightScale(12),
    },
    tabEmptyText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.freshyBody,
      textAlign: "center",
    },
    retryBtn: {
      paddingHorizontal: moderateWidthScale(20),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.buttonBack,
    },
    retryText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.buttonText,
    },
    sectionTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.text,
      marginBottom: moderateHeightScale(14),
    },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP },
    tile: {
      borderRadius: moderateWidthScale(14),
      overflow: "hidden",
      backgroundColor: theme.freshyTitleGreen,
    },
    tileShade: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: "40%",
    },
    tileViews: {
      position: "absolute",
      left: moderateWidthScale(8),
      bottom: moderateHeightScale(8),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(2),
    },
    tileViewsText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    card: {
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.freshyCardBorder,
      backgroundColor: theme.freshyCard,
      paddingHorizontal: moderateWidthScale(16),
    },
    infoRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(16),
    },
    infoRowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: theme.freshyCardBorder,
    },
    iconDisc: {
      width: moderateWidthScale(52),
      height: moderateWidthScale(52),
      borderRadius: moderateWidthScale(26),
      backgroundColor: theme.freshyIconDisc,
      alignItems: "center",
      justifyContent: "center",
    },
    infoText: { flex: 1, gap: moderateHeightScale(4) },
    infoTitle: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.text,
    },
    infoBody: {
      fontSize: fontSize.size15,
      lineHeight: fontSize.size15 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.freshyBody,
    },
    expectList: { gap: moderateHeightScale(10), marginTop: moderateHeightScale(4) },
    expectRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    checkDisc: {
      width: moderateWidthScale(22),
      height: moderateWidthScale(22),
      borderRadius: moderateWidthScale(11),
      backgroundColor: theme.goldBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    expectText: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.freshyBody,
    },
    updatesList: { gap: moderateHeightScale(14) },
    updateCard: {
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.freshyCardBorder,
      backgroundColor: theme.freshyCard,
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(14),
      shadowColor: theme.shadow,
      shadowOpacity: 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
    },
    updateHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    updateTypeChip: {
      width: moderateWidthScale(28),
      height: moderateWidthScale(24),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.freshyIconDisc,
      alignItems: "center",
      justifyContent: "center",
    },
    updateType: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.text,
    },
    updateDate: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    updateDateText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.freshyBody,
    },
    updateTitle: {
      marginTop: moderateHeightScale(8),
      fontSize: fontSize.size22,
      fontFamily: fonts.fontExtraBold,
      color: theme.freshyTitleGreen,
    },
    updateSummary: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size15,
      lineHeight: fontSize.size15 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.freshyBody,
    },
    updateDivider: {
      height: 1,
      backgroundColor: theme.freshyCardBorder,
      marginTop: moderateHeightScale(12),
    },
    readMore: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      minHeight: moderateHeightScale(40),
    },
    readMoreText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.freshyReadMore,
    },
    modalBackdrop: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    modalSheet: {
      maxHeight: "85%",
      minHeight: "35%",
      backgroundColor: theme.freshyCream,
      borderTopLeftRadius: moderateWidthScale(24),
      borderTopRightRadius: moderateWidthScale(24),
      paddingHorizontal: PAGE_PAD + moderateWidthScale(4),
      paddingTop: moderateHeightScale(10),
    },
    modalHandle: {
      alignSelf: "center",
      width: moderateWidthScale(40),
      height: moderateHeightScale(4),
      borderRadius: moderateHeightScale(2),
      backgroundColor: theme.freshyCardBorder,
      marginBottom: moderateHeightScale(6),
    },
    modalClose: {
      alignSelf: "flex-end",
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      alignItems: "center",
      justifyContent: "center",
    },
    modalCenter: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: moderateHeightScale(12),
      paddingVertical: moderateHeightScale(32),
    },
    modalGone: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontMedium,
      color: theme.freshyBody,
      textAlign: "center",
    },
    modalScroll: { flexGrow: 0 },
    modalBody: {
      marginTop: moderateHeightScale(10),
      fontSize: fontSize.size16,
      lineHeight: fontSize.size16 * 1.5,
      fontFamily: fonts.fontRegular,
      color: theme.freshyBody,
    },
  });
