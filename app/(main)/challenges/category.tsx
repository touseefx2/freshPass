import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { Image } from "expo-image";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { StatusPill, formatCount } from "@/src/components/ambassador/parts";
import { FanAvatar } from "@/src/components/ambassador/fanParts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import { setGuestModeModalVisible } from "@/src/state/slices/generalSlice";
import { getOwnBusinessIds } from "@/src/state/slices/userSlice";
import {
  fetchCategoryEntries,
  fetchChallenge,
  voteForEntry,
} from "@/src/services/challengeService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { resolveApiImageUrl } from "@/src/utils/media";
import { formatChallengeTime } from "@/src/utils/challengeFormat";
import type { ChallengeEntry } from "@/src/types/challenge";

const PER_PAGE = 20;

type Params = {
  categoryId?: string;
  challengeId?: string;
  name?: string;
  acceptsVotes?: string;
  votedEntryId?: string;
  votingOpensAt?: string;
};

const toId = (v: string | undefined): number | null => {
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Entries of one challenge category (Phase 6 §3, §4): most votes first,
 * one vote per category that can't be changed, never for your own entry.
 */
export default function ChallengeCategoryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const showBannerRef = useRef(showBanner);
  showBannerRef.current = showBanner;

  const params = useLocalSearchParams<Params>();
  const categoryId = toId(params.categoryId);
  const challengeId = toId(params.challengeId);
  const title = params.name || t("wcEntriesTitle");

  const user = useAppSelector((s) => s.user);
  const signedIn = !!user.accessToken && !user.isGuest;
  const ownBusinessIds = useMemo(() => getOwnBusinessIds(user), [user]);

  const [entries, setEntries] = useState<ChallengeEntry[]>([]);
  const [myVotedId, setMyVotedId] = useState<number | null>(() =>
    toId(params.votedEntryId),
  );
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [votingId, setVotingId] = useState<number | null>(null);
  // Voting state starts from the overview's params and is refreshed from the
  // server with every page-1 load (the params go stale while on screen)
  const [acceptsVotes, setAcceptsVotes] = useState(
    () => params.acceptsVotes === "1",
  );
  const [votingOpensAt, setVotingOpensAt] = useState<string | null>(
    () => params.votingOpensAt || null,
  );
  const [votingClosesAt, setVotingClosesAt] = useState<string | null>(null);

  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);
  // A page-1 load is running: loadMore waits
  const firstLoadRef = useRef(false);
  const votingRef = useRef(false);
  // One confirm dialog at a time (a double tap would open two)
  const confirmOpenRef = useRef(false);
  const myVotedRef = useRef(myVotedId);
  myVotedRef.current = myVotedId;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const loadFirst = useCallback(
    async (mode: "initial" | "refresh" | "quiet") => {
      if (!signedIn || categoryId == null) {
        setLoading(false);
        return;
      }
      const request = ++requestRef.current;
      firstLoadRef.current = true;
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "initial") setLoading(true);
      setError(false);
      // The challenge's voting state; a failure here keeps what we have
      if (challengeId != null) {
        fetchChallenge(challengeId)
          .then(({ challenge }) => {
            if (request !== requestRef.current || !challenge) return;
            setAcceptsVotes(challenge.accepts_votes);
            setVotingOpensAt(challenge.voting_opens_at);
            setVotingClosesAt(challenge.voting_closes_at);
          })
          .catch((err) => {
            if (!isRequestCanceled(err)) {
              Logger.warn("Challenge voting state failed:", err);
            }
          });
      }
      try {
        const result = await fetchCategoryEntries(categoryId, 1, PER_PAGE);
        if (request !== requestRef.current) return;
        setEntries(result.entries);
        // A vote made here stays even if the reply lags behind it
        setMyVotedId((prev) => result.my_voted_entry_id ?? prev);
        setPage(1);
        setLastPage(result.pagination.last_page);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.error("Challenge entries failed:", err);
        if (entriesRef.current.length > 0) {
          showBannerRef.current(
            t("wcEntriesLoadError"),
            (err as Error)?.message || t("somethingWentWrong"),
            "error",
          );
        } else {
          setError(true);
        }
      } finally {
        if (request === requestRef.current) {
          firstLoadRef.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [categoryId, challengeId, signedIn, t],
  );

  useEffect(() => {
    void loadFirst("initial");
  }, [loadFirst]);

  const loadMore = useCallback(async () => {
    if (
      !signedIn ||
      categoryId == null ||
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
      const result = await fetchCategoryEntries(categoryId, next, PER_PAGE);
      if (request !== requestRef.current) return;
      setEntries((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...result.entries.filter((e) => !seen.has(e.id))];
      });
      setPage(next);
      setLastPage(result.pagination.last_page);
    } catch (err) {
      if (!isRequestCanceled(err)) Logger.warn("Challenge entries next page failed:", err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [categoryId, lastPage, loading, page, signedIn]);

  const openReel = useCallback(
    (entry: ChallengeEntry) => {
      if (!entry.reel) return;
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(entry.reel.id) },
      } as any);
    },
    [router],
  );

  const submitVote = useCallback(
    async (entry: ChallengeEntry) => {
      if (votingRef.current || myVotedRef.current != null) return;
      votingRef.current = true;
      setVotingId(entry.id);
      try {
        // voteForEntry tells the overview to refresh by itself
        const result = await voteForEntry(entry.id);
        const votes =
          result.votes_count > 0 ? result.votes_count : entry.votes_count + 1;
        // Keep ranks right: highest first (stable sort keeps tie order)
        setEntries((prev) =>
          prev
            .map((e) => (e.id === entry.id ? { ...e, votes_count: votes } : e))
            .sort((a, b) => b.votes_count - a.votes_count),
        );
        myVotedRef.current = entry.id;
        setMyVotedId(entry.id);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showBannerRef.current(
          t("wcVoteSuccessTitle"),
          t("wcVoteSuccessText"),
          "success",
          3500,
        );
      } catch (err) {
        if (isRequestCanceled(err)) return;
        Logger.warn("Challenge vote failed:", err);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        // 422 texts (closed, own entry, already voted) are shown as sent
        showBannerRef.current(
          t("wcVoteFailedTitle"),
          (err as Error)?.message || t("somethingWentWrong"),
          "error",
          4500,
        );
        // Bring the list in line with the server (e.g. voted on another phone)
        void loadFirst("quiet");
      } finally {
        votingRef.current = false;
        setVotingId(null);
      }
    },
    [loadFirst, t],
  );

  const confirmVote = useCallback(
    (entry: ChallengeEntry) => {
      if (
        votingRef.current ||
        confirmOpenRef.current ||
        myVotedRef.current != null
      )
        return;
      const name = entry.business?.title || t("wcThisEntry");
      const closeConfirm = () => {
        confirmOpenRef.current = false;
      };
      confirmOpenRef.current = true;
      Alert.alert(
        t("wcVoteConfirmTitle"),
        t("wcVoteConfirmText", { name }),
        [
          { text: t("cancel"), style: "cancel", onPress: closeConfirm },
          {
            text: t("wcVote"),
            onPress: () => {
              closeConfirm();
              void submitVote(entry);
            },
          },
        ],
        { onDismiss: closeConfirm },
      );
    },
    [submitVote, t],
  );

  // Customers vote, pros enter (QA Fix 08): no Vote button in business /
  // staff mode
  const isCustomer = user.userRole === "customer";
  const canVote = acceptsVotes && myVotedId == null && isCustomer;

  const header = useMemo(() => {
    // Already voted (same account, any mode): always say so first
    if (acceptsVotes && !isCustomer && myVotedId == null) {
      return (
        <InfoNote
          icon="info-outline"
          text={t("wcVoteCustomersOnly")}
          style={styles.intro}
        />
      );
    }
    if (acceptsVotes) {
      return myVotedId != null ? (
        <InfoNote
          icon="check-circle-outline"
          text={t("wcVotedInCategory")}
          style={styles.intro}
        />
      ) : (
        <InfoNote
          icon="how-to-vote"
          text={t("wcVoteIntro")}
          style={styles.intro}
        />
      );
    }
    const now = Date.now();
    const opensTime = votingOpensAt ? new Date(votingOpensAt).getTime() : NaN;
    const closesTime = votingClosesAt
      ? new Date(votingClosesAt).getTime()
      : NaN;
    const opensInFuture = Number.isFinite(opensTime) && opensTime > now;
    const time = opensInFuture ? formatChallengeTime(votingOpensAt) : "";
    // Past the open time but before the close: the server is about to open
    // voting (or our state is a moment behind), so it isn't "closed"
    const aboutToOpen =
      !opensInFuture &&
      Number.isFinite(opensTime) &&
      (Number.isFinite(closesTime) ? now < closesTime : false);
    let text = t("wcVotingClosed");
    if (time) text = t("wcVotingOpensAt", { time });
    else if (aboutToOpen) text = t("wcVotingOpensSoon");
    return (
      <InfoNote tone="warm" icon="schedule" text={text} style={styles.intro} />
    );
  }, [
    acceptsVotes,
    isCustomer,
    myVotedId,
    votingClosesAt,
    votingOpensAt,
    styles.intro,
    t,
  ]);

  if (!signedIn) {
    return (
      <View style={styles.container}>
        <StackHeader title={title} />
        <ClassStateView
          icon="trophy-outline"
          title={t("wcGuestTitle")}
          message={t("wcGuestText")}
          actionLabel={t("signIn")}
          actionIcon="log-in-outline"
          onAction={() => dispatch(setGuestModeModalVisible(true))}
        />
      </View>
    );
  }

  const renderEmpty = () => {
    if (loading) return <ClassStateView loading message={t("loading")} />;
    if (error || categoryId == null) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("wcEntriesLoadError")}
          actionLabel={categoryId != null ? t("retry") : undefined}
          actionIcon="refresh"
          onAction={categoryId != null ? () => void loadFirst("initial") : undefined}
        />
      );
    }
    return (
      <ClassStateView
        icon="videocam-outline"
        title={t("wcEntriesEmptyTitle")}
        message={t("wcEntriesEmptyText")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={title} />
      <FlatList
        data={entries}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item, index }) => {
          const own =
            item.business != null && ownBusinessIds.includes(item.business.id);
          return (
            <EntryRow
              entry={item}
              rank={index + 1}
              isMyVote={item.id === myVotedId}
              isOwn={own}
              showVote={canVote && !own}
              voting={votingId === item.id}
              voteDisabled={votingId != null}
              styles={styles}
              theme={theme}
              onOpenReel={openReel}
              onVote={confirmVote}
            />
          );
        }}
        extraData={`${myVotedId}-${votingId}-${canVote}`}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={entries.length > 0 ? header : null}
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
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadFirst("refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

function EntryRow({
  entry,
  rank,
  isMyVote,
  isOwn,
  showVote,
  voting,
  voteDisabled,
  styles,
  theme,
  onOpenReel,
  onVote,
}: {
  entry: ChallengeEntry;
  rank: number;
  isMyVote: boolean;
  isOwn: boolean;
  showVote: boolean;
  voting: boolean;
  voteDisabled: boolean;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
  onOpenReel: (entry: ChallengeEntry) => void;
  onVote: (entry: ChallengeEntry) => void;
}) {
  const { t } = useTranslation();
  const thumb = resolveApiImageUrl(entry.reel?.video.thumbnail_url ?? null);
  const businessImage = resolveApiImageUrl(entry.business?.image_url ?? null);
  const businessName = entry.business?.title || t("wcThisEntry");
  const votes = t("wcVotesCount", {
    count: entry.votes_count,
    value: formatCount(entry.votes_count),
  });
  const top = rank <= 3;

  return (
    <FlowCard style={[styles.card, isMyVote && styles.cardVoted]}>
      <View style={styles.row}>
        <View style={[styles.rankBadge, top && styles.rankBadgeTop]}>
          <Text style={[styles.rankText, top && styles.rankTextTop]}>
            #{rank}
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => onOpenReel(entry)}
          disabled={!entry.reel}
          style={styles.thumb}
          accessibilityRole="button"
          accessibilityLabel={t("wcWatchEntryReel", { name: businessName })}
        >
          {thumb ? (
            <Image
              source={{ uri: thumb }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
            />
          ) : null}
          <View style={styles.playBadge}>
            <MaterialCommunityIcons name="play" size={iconScale(16)} color={theme.white} />
          </View>
        </TouchableOpacity>

        <View style={styles.body}>
          <View style={styles.businessRow}>
            <FanAvatar
              uri={businessImage}
              name={businessName}
              size={moderateWidthScale(24)}
            />
            <Text style={styles.businessName} numberOfLines={1}>
              {businessName}
            </Text>
          </View>
          {entry.reel?.caption ? (
            <Text style={styles.caption} numberOfLines={1}>
              {entry.reel.caption}
            </Text>
          ) : null}
          <View style={styles.votesRow}>
            <MaterialCommunityIcons
              name="heart"
              size={iconScale(14)}
              color={theme.orangeBrown}
            />
            <Text style={styles.votes}>{votes}</Text>
          </View>
          {isMyVote || isOwn ? (
            <View style={styles.pills}>
              {isMyVote ? (
                <StatusPill label={t("wcYourVote")} tone="success" icon="check-circle" />
              ) : null}
              {isOwn ? (
                <StatusPill label={t("wcYourEntry")} tone="gold" icon="storefront-outline" />
              ) : null}
            </View>
          ) : null}
        </View>

        {showVote ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => onVote(entry)}
            disabled={voteDisabled}
            style={[styles.voteButton, voteDisabled && !voting && styles.voteDisabled]}
            accessibilityRole="button"
            accessibilityLabel={t("wcVoteFor", { name: businessName })}
            accessibilityState={{ disabled: voteDisabled, busy: voting }}
          >
            {voting ? (
              <ActivityIndicator size="small" color={theme.white} />
            ) : (
              <>
                <MaterialCommunityIcons
                  name="vote-outline"
                  size={iconScale(16)}
                  color={theme.white}
                />
                <Text style={styles.voteText}>{t("wcVote")}</Text>
              </>
            )}
          </TouchableOpacity>
        ) : null}
      </View>
    </FlowCard>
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
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(16),
    },
    cardVoted: {
      borderWidth: 1.5,
      borderColor: theme.successGreen,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    rankBadge: {
      minWidth: moderateWidthScale(32),
      height: moderateWidthScale(32),
      paddingHorizontal: moderateWidthScale(4),
      borderRadius: moderateWidthScale(16),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen07,
    },
    rankBadgeTop: {
      backgroundColor: theme.tileGoldCream,
      borderWidth: 1,
      borderColor: theme.goldBorder,
    },
    rankText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    rankTextTop: {
      color: theme.goldTextDark,
    },
    thumb: {
      width: moderateWidthScale(56),
      height: moderateWidthScale(74),
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.darkGreen,
    },
    playBadge: {
      width: moderateWidthScale(28),
      height: moderateWidthScale(28),
      borderRadius: moderateWidthScale(14),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.darkGreen,
      borderWidth: 1,
      borderColor: theme.white50,
    },
    body: {
      flex: 1,
      gap: moderateHeightScale(4),
    },
    businessRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    businessName: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    caption: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    votesRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
    },
    votes: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    pills: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(6),
    },
    voteButton: {
      minHeight: heightScale(44),
      minWidth: moderateWidthScale(76),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(12),
      backgroundColor: theme.darkGreen,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(4),
    },
    voteDisabled: {
      opacity: 0.45,
    },
    voteText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
  });
