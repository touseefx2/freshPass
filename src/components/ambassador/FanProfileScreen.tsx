import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { FeatureRow, formatCount } from "@/src/components/ambassador/parts";
import {
  FanAvatar,
  ReelGridTile,
  useGridTileWidth,
} from "@/src/components/ambassador/fanParts";
import {
  blockMember,
  fetchFanProfile,
  fetchFanReels,
  fetchMyFanProfile,
  isFanProfileSetUp,
  followMember,
  unblockMember,
  unfollowMember,
} from "@/src/services/fanProfileService";
import { isRequestCanceled } from "@/src/services/api";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import type { FanProfile } from "@/src/types/fanProfile";
import type { FeedReel } from "@/src/types/reels";

const SIDE = moderateWidthScale(16);
const GAP = moderateWidthScale(6);
const PER_PAGE = 12;
// Client sample p16: tiles a little taller than wide
const GRID_TILE_RATIO = 0.82;

const errorStatus = (err: unknown): number | undefined =>
  (err as { status?: number } | null)?.status;
const errorMessage = (err: unknown): string | null => {
  const e = err as { data?: { message?: string }; message?: string } | null;
  return e?.data?.message || e?.message || null;
};

/**
 * Fan profile (Phase 4 + Phase 9 §2/§3). Without `username` it is the
 * member's own profile (GET /api/fan-profile); with one it is the public view
 * (GET /api/fan-profile/{username}) — which also turns into the own view when
 * that username is the signed-in member.
 */
export default function FanProfileScreen({ username }: { username?: string }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;
  const tileWidth = useGridTileWidth(SIDE, GAP);

  const myId = useAppSelector((state) => state.user.id);
  const isGuest = useAppSelector((state) => state.user.isGuest);
  const signedIn = useAppSelector((state) => !!state.user.accessToken) && !isGuest;

  const [profile, setProfile] = useState<FanProfile | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [reels, setReels] = useState<FeedReel[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  // Own profile: public AND privacy consent given (null = not known yet)
  const [ownSetUp, setOwnSetUp] = useState<boolean | null>(null);
  // Someone else's profile: does the viewer have a public profile to follow with
  const [viewerSetUp, setViewerSetUp] = useState<boolean | null>(null);
  const [tab, setTab] = useState<"reels" | "about">("reels");

  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const isOwn = !username || (profile != null && myId != null && profile.user_id === Number(myId));

  const loadReels = useCallback(
    async (name: string, request: number) => {
      try {
        const result = await fetchFanReels(name, null, PER_PAGE);
        if (request !== requestRef.current) return;
        setReels(result.reels);
        setCursor(result.meta.next_cursor ?? null);
        setHasMore(result.meta.has_more && !!result.meta.next_cursor);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        // Private / blocked: no reels to show
        Logger.warn("Fan reels failed:", err);
        setReels([]);
        setHasMore(false);
      }
    },
    [],
  );

  const load = useCallback(
    async (mode: "initial" | "refresh" | "quiet") => {
      const request = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "initial") setLoading(true);
      setError(false);
      setNotFound(false);
      try {
        let next: FanProfile;
        if (username) {
          try {
            const view = await fetchFanProfile(username);
            if (request !== requestRef.current) return;
            next = view.profile;
            setIsFollowing(view.is_following);
          } catch (err) {
            // A private profile is 404 even for its owner (e.g. tapping your
            // own name on a reel before setting up): show your own view
            if (errorStatus(err) !== 404 || myId == null) throw err;
            const mine = await fetchMyFanProfile().catch(() => null);
            if (request !== requestRef.current) return;
            if (
              !mine ||
              mine.username.toLowerCase() !== username.trim().toLowerCase()
            ) {
              throw err;
            }
            next = mine;
          }
        } else {
          next = await fetchMyFanProfile();
          if (request !== requestRef.current) return;
        }
        if (!username || (myId != null && next.user_id === Number(myId))) {
          const setUp = await isFanProfileSetUp(next, myId);
          if (request !== requestRef.current) return;
          setOwnSetUp(setUp);
        }
        setProfile(next);
        if (next.username) await loadReels(next.username, request);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        if (errorStatus(err) === 404) {
          // Went private / blocked you since it was opened: drop what was shown
          setProfile(null);
          setReels([]);
          setHasMore(false);
          setNotFound(true);
        } else if (profileRef.current) {
          showBannerRef.current(
            t("fanLoadError"),
            errorMessage(err) || t("somethingWentWrong"),
            "error",
          );
        } else {
          Logger.error("Fan profile failed:", err);
          setError(true);
        }
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [loadReels, myId, t, username],
  );

  // Own profile comes back from the edit screen: show the saved values
  useFocusEffect(
    useCallback(() => {
      void load(profileRef.current ? "quiet" : "initial");
    }, [load]),
  );

  // Client rule (QA Fix 05): only members with a public profile follow others.
  // Checked again on focus (they may come back from setting it up).
  useFocusEffect(
    useCallback(() => {
      if (!username || !signedIn) return;
      let active = true;
      fetchMyFanProfile()
        .then((mine) => {
          if (mine.username.toLowerCase() === username.trim().toLowerCase()) {
            return null;
          }
          return isFanProfileSetUp(mine, myId);
        })
        .then((setUp) => {
          if (active && setUp != null) setViewerSetUp(setUp);
        })
        .catch((err) => {
          // Unknown: let the server decide on Follow
          if (!isRequestCanceled(err)) Logger.warn("Own fan profile check failed:", err);
        });
      return () => {
        active = false;
      };
    }, [myId, signedIn, username]),
  );

  const loadMore = useCallback(async () => {
    const current = profileRef.current;
    if (!current || !hasMore || !cursor || loadingMoreRef.current) return;
    const request = requestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const result = await fetchFanReels(current.username, cursor, PER_PAGE);
      if (request !== requestRef.current) return;
      setReels((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...result.reels.filter((r) => !seen.has(r.id))];
      });
      setCursor(result.meta.next_cursor ?? null);
      setHasMore(result.meta.has_more && !!result.meta.next_cursor);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Fan reels next page failed:", err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [cursor, hasMore]);

  const toggleFollow = useCallback(async () => {
    const current = profileRef.current;
    if (!current || followBusy) return;
    const wasFollowing = isFollowing;
    if (!wasFollowing && viewerSetUp === false) {
      Alert.alert(t("fanFollowNeedsProfileTitle"), t("fanFollowNeedsProfileText"), [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("fanSetUpPublic"),
          onPress: () =>
            router.push({
              pathname: "/(main)/fanProfile/setup",
              params: { mode: "setup" },
            } as any),
        },
      ]);
      return;
    }
    setFollowBusy(true);
    // Optimistic: flip the button and the follower count
    setIsFollowing(!wasFollowing);
    setProfile((p) =>
      p
        ? {
            ...p,
            followers_count: Math.max(0, p.followers_count + (wasFollowing ? -1 : 1)),
          }
        : p,
    );
    try {
      if (wasFollowing) await unfollowMember(current.user_id);
      else await followMember(current.user_id);
    } catch (err) {
      setIsFollowing(wasFollowing);
      setProfile((p) =>
        p
          ? {
              ...p,
              followers_count: Math.max(0, p.followers_count + (wasFollowing ? 1 : -1)),
            }
          : p,
      );
      showBannerRef.current(
        wasFollowing ? t("fanUnfollowFailed") : t("fanFollowFailed"),
        errorMessage(err) || t("somethingWentWrong"),
        "error",
      );
    } finally {
      setFollowBusy(false);
    }
  }, [followBusy, isFollowing, router, t, viewerSetUp]);

  const doBlock = useCallback(async () => {
    const current = profileRef.current;
    if (!current) return;
    try {
      await blockMember(current.user_id);
      // Blocking removes the follow both ways
      if (isFollowing) {
        setProfile((p) =>
          p ? { ...p, followers_count: Math.max(0, p.followers_count - 1) } : p,
        );
      }
      setIsFollowing(false);
      setBlocked(true);
      showBannerRef.current(t("fanBlockedTitle"), t("fanBlockedText"), "success");
    } catch (err) {
      showBannerRef.current(
        t("fanBlockFailed"),
        errorMessage(err) || t("somethingWentWrong"),
        "error",
      );
    }
  }, [isFollowing, t]);

  const doUnblock = useCallback(async () => {
    const current = profileRef.current;
    if (!current) return;
    try {
      await unblockMember(current.user_id);
      setBlocked(false);
      showBannerRef.current(t("fanUnblockedTitle"), "", "success");
    } catch (err) {
      showBannerRef.current(
        t("fanUnblockFailed"),
        errorMessage(err) || t("somethingWentWrong"),
        "error",
      );
    }
  }, [t]);

  const openMenu = useCallback(() => {
    const current = profileRef.current;
    if (!current) return;
    const name = current.display_name || current.username;
    if (blocked) {
      Alert.alert(t("fanUnblockConfirmTitle", { name }), t("fanUnblockConfirmText"), [
        { text: t("cancel"), style: "cancel" },
        { text: t("fanUnblock"), onPress: () => void doUnblock() },
      ]);
      return;
    }
    const confirmBlock = () =>
      Alert.alert(t("fanBlockConfirmTitle", { name }), t("fanBlockConfirmText"), [
        { text: t("cancel"), style: "cancel" },
        { text: t("fanBlock"), style: "destructive", onPress: () => void doBlock() },
      ]);
    // Report (POST /api/reports type member, id = user id) or Block
    Alert.alert(name, undefined, [
      {
        text: t("fanReportMember"),
        onPress: () =>
          router.push({
            pathname: "/(main)/reportProblem",
            params: {
              type: "member",
              id: String(current.user_id),
              name,
              subtitle: current.username ? `@${current.username}` : "",
              image: current.photo_url ?? "",
            },
          } as any),
      },
      { text: t("fanBlock"), style: "destructive", onPress: confirmBlock },
      { text: t("cancel"), style: "cancel" },
    ]);
  }, [blocked, doBlock, doUnblock, router, t]);

  const openReel = useCallback(
    (reel: FeedReel) => {
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(reel.id) },
      } as any);
    },
    [router],
  );

  const goSetup = useCallback(
    (setup: boolean) => {
      router.push({
        pathname: "/(main)/fanProfile/setup",
        params: setup ? { mode: "setup" } : {},
      } as any);
    },
    [router],
  );

  const goConnections = useCallback(
    (tab: "followers" | "following") => {
      router.push({ pathname: "/(main)/fanProfile/connections", params: { tab } } as any);
    },
    [router],
  );

  const showMenu = !isOwn && signedIn && profile != null;
  const title = isOwn ? t("fanPublicProfile") : profile?.display_name || t("fanProfileTitle");

  if (!profile) {
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        {loading ? (
          <ClassStateView loading message={t("loading")} />
        ) : notFound ? (
          <ClassStateView
            icon="person-circle-outline"
            title={t("fanNotFoundTitle")}
            message={t("fanNotFoundText")}
          />
        ) : (
          <ClassStateView
            icon="cloud-offline-outline"
            title={t("fanLoadError")}
            actionLabel={t("retry")}
            actionIcon="refresh"
            onAction={() => void load("initial")}
          />
        )}
      </View>
    );
  }

  const name = profile.display_name || profile.username;
  const reelsCount = profile.reels_count ?? reels.length;

  const stat = (
    value: number,
    label: string,
    onPress?: () => void,
  ) => {
    const body = (
      <>
        <Text style={styles.statValue}>{formatCount(value)}</Text>
        <Text style={styles.statLabel} numberOfLines={1}>
          {label}
        </Text>
      </>
    );
    return onPress ? (
      <TouchableOpacity
        style={styles.stat}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${value} ${label}`}
      >
        {body}
      </TouchableOpacity>
    ) : (
      <View style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
        {body}
      </View>
    );
  };

  const badgeLabel = profile.rank?.badge ? profile.rank.badge_label : null;
  const memberSince = profile.created_at
    ? (() => {
        const d = new Date(profile.created_at);
        return Number.isNaN(d.getTime())
          ? null
          : d.toLocaleDateString(i18n.language, { month: "long", year: "numeric" });
      })()
    : null;

  const tabButton = (
    key: "reels" | "picks" | "about",
    icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"],
    label: string,
  ) => {
    const locked = key === "picks";
    const active = !locked && tab === key;
    return (
      <TouchableOpacity
        key={key}
        activeOpacity={0.8}
        disabled={locked}
        onPress={() => setTab(key as "reels" | "about")}
        style={[styles.tab, active && styles.tabActive]}
        accessibilityRole="tab"
        accessibilityState={{ selected: active, disabled: locked }}
        accessibilityLabel={locked ? `${label}, ${t("comingSoon")}` : label}
      >
        <MaterialCommunityIcons
          name={icon}
          size={iconScale(18)}
          color={locked ? theme.textMuted : theme.darkGreen}
        />
        <View style={styles.tabTextWrap}>
          <View style={styles.tabLabelRow}>
            <Text
              style={[styles.tabText, locked && styles.tabTextLocked, active && styles.tabTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {label}
            </Text>
            {locked ? (
              <MaterialCommunityIcons name="lock" size={iconScale(12)} color={theme.textMuted} />
            ) : null}
          </View>
          {locked ? (
            <Text
              style={styles.tabSoon}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              ({t("comingSoon")})
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.hero}>
        <FanAvatar uri={profile.photo_url} name={name} size={moderateWidthScale(120)} ring />
        <Text style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        {profile.username ? <Text style={styles.username}>@{profile.username}</Text> : null}
        {badgeLabel ? (
          <View style={styles.heroBadge} accessible accessibilityLabel={badgeLabel}>
            <MaterialCommunityIcons
              name="medal-outline"
              size={iconScale(16)}
              color={theme.white}
            />
            <Text style={styles.heroBadgeText} numberOfLines={1}>
              {badgeLabel}
            </Text>
          </View>
        ) : null}
        {profile.bio ? (
          <View style={styles.bioRow}>
            <MaterialCommunityIcons
              name="star-four-points-outline"
              size={iconScale(15)}
              color={theme.darkGreen}
            />
            <Text style={styles.bio}>{profile.bio}</Text>
          </View>
        ) : null}

        {isOwn ? (
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.outlineButton}
            onPress={() => goSetup(false)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="pencil-outline" size={iconScale(18)} color={theme.darkGreen} />
            <Text style={styles.outlineButtonText}>{t("fanEditProfile")}</Text>
          </TouchableOpacity>
        ) : signedIn && !blocked ? (
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.followButton, isFollowing && styles.followingButton]}
            onPress={() => void toggleFollow()}
            disabled={followBusy}
            accessibilityRole="button"
            accessibilityState={{ selected: isFollowing, busy: followBusy }}
          >
            <MaterialCommunityIcons
              name={isFollowing ? "account-check-outline" : "account-plus-outline"}
              size={iconScale(20)}
              color={isFollowing ? theme.darkGreen : theme.white}
            />
            <Text style={[styles.followText, isFollowing && styles.followingText]}>
              {isFollowing ? t("fanFollowingButton") : t("fanFollow")}
            </Text>
          </TouchableOpacity>
        ) : blocked ? (
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.outlineButton}
            onPress={openMenu}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="account-cancel-outline" size={iconScale(18)} color={theme.red} />
            <Text style={[styles.outlineButtonText, { color: theme.red }]}>{t("fanBlockedButton")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Client sample order: Followers | Following | Reels */}
      <View style={styles.stats}>
        {stat(
          profile.followers_count,
          t("fanStatFollowers"),
          isOwn ? () => goConnections("followers") : undefined,
        )}
        <View style={styles.statDivider} />
        {stat(
          profile.following_count,
          t("fanStatFollowing"),
          isOwn ? () => goConnections("following") : undefined,
        )}
        <View style={styles.statDivider} />
        {stat(reelsCount, t("fanStatReels"))}
      </View>

      {isOwn && ownSetUp === false ? (
        <View style={styles.setupCard}>
          <View style={styles.setupTop}>
            <View style={styles.setupIcon}>
              <MaterialCommunityIcons name="earth" size={iconScale(22)} color={theme.goldTextDark} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.setupTitle}>{t("fanPrivateTitle")}</Text>
              <Text style={styles.setupText}>{t("fanPrivateText")}</Text>
            </View>
          </View>
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.setupButton}
            onPress={() => goSetup(true)}
            accessibilityRole="button"
          >
            <Text style={styles.setupButtonText}>{t("fanSetUpPublic")}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {isOwn ? (
        <FeatureRow
          icon="account-cancel-outline"
          title={t("fanBlockedMembers")}
          text={t("fanBlockedMembersText")}
          onPress={() => router.push("/(main)/fanProfile/blocked" as any)}
          style={styles.blockedRow}
        />
      ) : null}

      <View style={styles.tabs} accessibilityRole="tablist">
        {tabButton("reels", "play-circle-outline", t("fanTabReels"))}
        {tabButton("picks", "shopping-outline", t("fanTabProductPicks"))}
        {tabButton("about", "information-outline", t("fanTabAbout"))}
      </View>
    </View>
  );

  const about = (
    <View style={styles.aboutCard}>
      <Text style={styles.aboutLabel}>{t("fanBio")}</Text>
      <Text style={styles.aboutText}>{profile.bio || t("fanAboutNoBio")}</Text>
      {memberSince ? (
        <>
          <View style={styles.aboutDivider} />
          <View style={styles.aboutRow}>
            <MaterialCommunityIcons
              name="calendar-month-outline"
              size={iconScale(18)}
              color={theme.darkGreen}
            />
            <Text style={styles.aboutText}>{t("fanMemberSince", { date: memberSince })}</Text>
          </View>
        </>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <StackHeader
        title={title}
        rightIcon={
          showMenu ? (
            <MaterialCommunityIcons name="dots-vertical" size={iconScale(24)} color={theme.white} />
          ) : undefined
        }
        onRightPress={showMenu ? openMenu : undefined}
        rightAccessibilityLabel={t("fanMoreOptions")}
      />
      <FlatList
        data={tab === "reels" ? reels : []}
        keyExtractor={(item) => String(item.id)}
        numColumns={3}
        columnWrapperStyle={styles.column}
        renderItem={({ item }) => (
          <ReelGridTile
            reel={item}
            width={tileWidth}
            aspectRatio={GRID_TILE_RATIO}
            onPress={() => openReel(item)}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          tab === "about" ? about : (
          <View style={styles.emptyReels}>
            <MaterialCommunityIcons name="movie-open-outline" size={iconScale(30)} color={theme.lightGreen} />
            <Text style={styles.emptyText}>
              {isOwn ? t("fanNoReelsOwn") : t("fanNoReels")}
            </Text>
          </View>
          )
        }
        ListFooterComponent={
          loadingMore && tab === "reels" ? (
            <ActivityIndicator style={styles.footer} size="small" color={theme.darkGreen} />
          ) : null
        }
        contentContainerStyle={{
          paddingHorizontal: SIDE,
          paddingBottom: insets.bottom + moderateHeightScale(24),
        }}
        onEndReached={() => {
          if (tab === "reels") void loadMore();
        }}
        onEndReachedThreshold={0.5}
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
    flex: { flex: 1 },
    header: {
      paddingTop: moderateHeightScale(16),
    },
    // Client sample p16: flat page, no card
    hero: {
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(8),
    },
    name: {
      marginTop: moderateHeightScale(12),
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    username: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    heroBadge: {
      marginTop: moderateHeightScale(10),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      maxWidth: "100%",
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(6),
      borderRadius: 999,
      backgroundColor: theme.goldBorder,
    },
    heroBadgeText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    bioRow: {
      marginTop: moderateHeightScale(10),
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(12),
    },
    bio: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.45,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      textAlign: "center",
    },
    stats: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "stretch",
      marginTop: moderateHeightScale(18),
    },
    stat: {
      flex: 1,
      alignItems: "center",
      minHeight: heightScale(44),
      justifyContent: "center",
    },
    statDivider: {
      width: 1,
      height: heightScale(34),
      backgroundColor: theme.borderNormal,
    },
    statValue: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    statLabel: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    followButton: {
      marginTop: moderateHeightScale(16),
      alignSelf: "stretch",
      marginHorizontal: moderateWidthScale(28),
      minHeight: heightScale(48),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.darkGreen,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
    },
    followingButton: {
      backgroundColor: theme.white,
      borderWidth: 1.5,
      borderColor: theme.darkGreen,
    },
    followText: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    followingText: {
      color: theme.darkGreen,
    },
    outlineButton: {
      marginTop: moderateHeightScale(16),
      alignSelf: "stretch",
      marginHorizontal: moderateWidthScale(28),
      minHeight: heightScale(46),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1.5,
      borderColor: theme.darkGreen,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
    },
    outlineButtonText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    // ── Reels | Product Picks | About
    tabs: {
      marginTop: moderateHeightScale(18),
      marginBottom: moderateHeightScale(12),
      marginHorizontal: -SIDE,
      flexDirection: "row",
      borderBottomWidth: 1,
      borderBottomColor: theme.borderNormal,
    },
    tab: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      minHeight: heightScale(48),
      paddingHorizontal: moderateWidthScale(4),
      borderBottomWidth: 3,
      borderBottomColor: "transparent",
      marginBottom: -1,
    },
    tabActive: {
      borderBottomColor: theme.darkGreen,
    },
    tabTextWrap: {
      flexShrink: 1,
      alignItems: "center",
    },
    tabLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(3),
    },
    tabText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    tabTextActive: {
      fontFamily: fonts.fontBold,
    },
    tabTextLocked: {
      color: theme.textMuted,
    },
    tabSoon: {
      fontSize: fontSize.size10,
      fontFamily: fonts.fontMedium,
      color: theme.textMuted,
    },
    aboutCard: {
      padding: moderateWidthScale(16),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
      gap: moderateHeightScale(6),
    },
    aboutLabel: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    aboutText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    aboutDivider: {
      height: 1,
      marginVertical: moderateHeightScale(6),
      backgroundColor: theme.borderNormal,
    },
    aboutRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    setupCard: {
      marginTop: moderateHeightScale(14),
      backgroundColor: theme.tileGoldCream,
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      padding: moderateWidthScale(16),
      gap: moderateHeightScale(14),
    },
    setupTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
    },
    setupIcon: {
      width: moderateWidthScale(42),
      height: moderateWidthScale(42),
      borderRadius: moderateWidthScale(21),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    setupTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    setupText: {
      marginTop: moderateHeightScale(3),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    setupButton: {
      minHeight: heightScale(48),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    setupButtonText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    blockedRow: {
      marginTop: moderateHeightScale(14),
    },
    column: {
      gap: GAP,
      marginBottom: GAP,
    },
    emptyReels: {
      alignItems: "center",
      gap: moderateHeightScale(8),
      paddingVertical: moderateHeightScale(28),
    },
    emptyText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
      paddingHorizontal: moderateWidthScale(24),
    },
    footer: {
      paddingVertical: moderateHeightScale(16),
    },
  });
