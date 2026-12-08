import React, { useCallback, useMemo } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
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
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { StatusPill, type PillTone } from "@/src/components/ambassador/parts";
import {
  MessageCard,
  useProChallenge,
} from "@/src/components/challenges/proChallengeParts";
import { getInvitationState } from "@/src/services/challengeService";
import { resolveApiImageUrl } from "@/src/utils/media";
import { formatChallengeTime } from "@/src/utils/challengeFormat";
import type {
  Challenge,
  ChallengeCategory,
  ChallengeEntry,
} from "@/src/types/challenge";

const isPassed = (iso: string | null): boolean => {
  if (!iso) return false;
  const time = new Date(iso).getTime();
  return Number.isFinite(time) && time <= Date.now();
};

type EntryStatus = {
  label: string;
  tone: PillTone;
  icon?: React.ComponentProps<typeof StatusPill>["icon"];
};

/**
 * My Entry (client Phase 2C p22): this week's entered reel and where it
 * stands: submitted → entries closed → voting → result. Opened from the
 * Challenge tab's My Entry button.
 */
export default function ChallengeMyEntryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { status, loading, refreshing, error, canLoad, reload } =
    useProChallenge();

  const challenge = status?.challenge ?? null;
  const entry = status?.my_entry ?? null;
  const state = getInvitationState(status);

  const openReel = useCallback(
    (reelId: number) => {
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(reelId) },
      } as any);
    },
    [router],
  );

  const body = () => {
    if (error === "forbidden") {
      return (
        <ClassStateView
          icon="storefront-outline"
          title={t("wcProOwnersOnlyTitle")}
          message={t("wcProOwnersOnlyText")}
        />
      );
    }
    if (loading && !status) {
      return <ClassStateView loading message={t("loading")} />;
    }
    if (error === "failed" && !status) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("wcProLoadError")}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void reload("initial")}
        />
      );
    }
    if (entry && challenge) {
      return (
        <EntryDetails
          entry={entry}
          challenge={challenge}
          categories={status?.categories ?? []}
          styles={styles}
          theme={theme}
          onOpenReel={openReel}
        />
      );
    }
    if (state === "pending") {
      return (
        <MessageCard
          icon="play-box-outline"
          title={t("wcNoEntryYetTitle")}
          text={t("wcNoEntryYetText")}
          actionLabel={t("wcViewInvitation")}
          // Back to the open Weekly Challenge screen (or replaces this one)
          onAction={() =>
            router.dismissTo({
              pathname: "/(main)/challenges/pro",
              params: { tab: "invitations" },
            } as any)
          }
        />
      );
    }
    return (
      <MessageCard
        icon="play-box-outline"
        title={t("wcNoEntryTitle")}
        text={
          state === "expired"
            ? t("wcInviteExpiredText")
            : state === "not_eligible"
              ? t("wcProNotEligibleText")
              : t("wcProNoChallengeText")
        }
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("wcMyEntry")} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        refreshControl={
          canLoad ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void reload("refresh")}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      >
        {body()}
      </ScrollView>
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

function EntryDetails({
  entry,
  challenge,
  categories,
  styles,
  theme,
  onOpenReel,
}: {
  entry: ChallengeEntry;
  challenge: Challenge;
  categories: ChallengeCategory[];
  styles: Styles;
  theme: Theme;
  onOpenReel: (reelId: number) => void;
}) {
  const { t } = useTranslation();
  const ownCategory =
    categories.find((c) => c.id === entry.challenge_category_id) ?? null;
  const thumb = resolveApiImageUrl(entry.reel?.video.thumbnail_url ?? null);
  const reelId = entry.reel?.id ?? null;
  const submitted = formatChallengeTime(entry.submitted_at);
  const completed = challenge.status === "completed";
  // Server status (2C guide §2) wins over what the app works out
  const serverStatus = entry.status;
  const isWinner =
    serverStatus === "won" ||
    (completed && categories.some((c) => c.winner?.id === entry.id));
  const cancelled =
    serverStatus === "closed" || ownCategory?.is_cancelled === true;

  const entryStatus: EntryStatus = cancelled
    ? { label: t("wcEntryStatusCancelled"), tone: "neutral" }
    : isWinner
      ? { label: t("wcProWinnerBadge"), tone: "gold", icon: "trophy" }
      : completed || serverStatus === "not_won"
        ? { label: t("wcEntryStatusClosed"), tone: "neutral" }
        : serverStatus === "pending"
          ? { label: t("wcEntryStatusNeedsPros"), tone: "pending" }
          : serverStatus === "eligible" ||
              challenge.accepts_votes ||
              challenge.status === "voting"
            ? { label: t("wcEntryStatusVoting"), tone: "gold" }
            : serverStatus === "submitted" || challenge.accepts_entries
              ? { label: t("wcEntryStatusSubmitted"), tone: "success" }
              : { label: t("wcEntryStatusPending"), tone: "pending" };

  // Where the entry stands; times are shown in the phone's local time
  const steps = [
    { key: "submitted", label: t("wcEntryStepSubmitted"), at: entry.submitted_at, done: true },
    { key: "closed", label: t("wcProEntriesCloseAt"), at: challenge.entries_close_at, done: isPassed(challenge.entries_close_at) },
    { key: "voting", label: t("wcProVotingOpensAt"), at: challenge.voting_opens_at, done: isPassed(challenge.voting_opens_at) },
    { key: "result", label: t("wcProWinnersAnnounceAt"), at: challenge.winners_announce_at, done: completed || isPassed(challenge.winners_announce_at) },
  ].map((row) => ({ ...row, time: formatChallengeTime(row.at) }));

  return (
    <>
      <FlowCard style={[styles.entryCard, isWinner && styles.entryCardWinner]}>
        <TouchableOpacity
          activeOpacity={0.85}
          disabled={reelId == null}
          onPress={() => reelId != null && onOpenReel(reelId)}
          style={styles.video}
          accessibilityRole="button"
          accessibilityLabel={t("wcProWatchReel")}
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
            <MaterialCommunityIcons name="play" size={iconScale(30)} color={theme.white} />
          </View>
        </TouchableOpacity>
        <View style={styles.entryBody}>
          <StatusPill
            label={entryStatus.label}
            tone={entryStatus.tone}
            icon={entryStatus.icon}
          />
          <Text style={styles.challengeTitle} numberOfLines={2}>
            {challenge.title || t("wcWeeklyChallenge")}
          </Text>
          {entry.reel?.caption ? (
            <Text style={styles.caption} numberOfLines={3}>
              {entry.reel.caption}
            </Text>
          ) : null}
          {/* Final votes only after the result (p25: no live totals) */}
          {completed ? (
            <View style={styles.votesRow}>
              <MaterialCommunityIcons
                name="heart"
                size={iconScale(16)}
                color={theme.orangeBrown}
              />
              <Text style={styles.votesText}>
                {t("wcProEntryVotes", { count: entry.votes_count })}
              </Text>
            </View>
          ) : null}
          {submitted ? (
            <Text style={styles.metaText}>
              {t("wcProEnteredOn", { date: submitted })}
            </Text>
          ) : null}
        </View>
      </FlowCard>

      <FlowCard style={styles.stepsCard}>
        <Text style={styles.stepsTitle} accessibilityRole="header">
          {t("wcEntryStatusTitle")}
        </Text>
        {steps.map((row) => (
          <View
            key={row.key}
            style={styles.stepRow}
            accessible
            accessibilityLabel={`${row.label}${row.time ? `, ${row.time}` : ""}`}
          >
            <MaterialCommunityIcons
              name={row.done ? "check-circle" : "clock-outline"}
              size={iconScale(18)}
              color={row.done ? theme.successGreen : theme.lightGreen}
            />
            <Text style={[styles.stepLabel, row.done && styles.stepLabelDone]}>
              {row.label}
            </Text>
            {row.time ? (
              <Text style={styles.stepTime} numberOfLines={1}>
                {row.time}
              </Text>
            ) : null}
          </View>
        ))}
      </FlowCard>

      {isWinner ? (
        <InfoNote
          tone="warm"
          icon="emoji-events"
          title={t("wcProWinnerTitle")}
          text={t("wcProWinnerText")}
        />
      ) : null}
      {cancelled ? (
        <InfoNote
          tone="warm"
          icon="event-busy"
          title={t("wcProEntryCategoryCancelledTitle")}
          text={
            ownCategory?.cancellation_reason ||
            t("wcProEntryCategoryCancelledText")
          }
        />
      ) : null}
      <InfoNote icon="lock-outline" text={t("wcProEntryLocked")} />
    </>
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
      gap: moderateHeightScale(14),
    },
    entryCard: {
      flexDirection: "row",
      gap: moderateWidthScale(14),
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(18),
    },
    entryCardWinner: {
      borderWidth: 1.5,
      borderColor: theme.goldBorder,
      backgroundColor: theme.tileGoldCream,
    },
    video: {
      width: moderateWidthScale(120),
      height: moderateWidthScale(200),
      borderRadius: moderateWidthScale(14),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    playBadge: {
      width: moderateWidthScale(48),
      height: moderateWidthScale(48),
      borderRadius: moderateWidthScale(24),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen5,
    },
    entryBody: {
      flex: 1,
      gap: moderateHeightScale(8),
      alignItems: "flex-start",
    },
    challengeTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    caption: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    votesRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    votesText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    metaText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    stepsCard: {
      padding: moderateWidthScale(16),
      borderRadius: moderateWidthScale(18),
      gap: moderateHeightScale(12),
    },
    stepsTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    stepRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    stepLabel: {
      flex: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    stepLabelDone: {
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    stepTime: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
  });
