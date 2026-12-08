import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { moderateHeightScale, moderateWidthScale } from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import {
  InvitationCard,
  InvitedCard,
  MessageCard,
  NavRow,
  ProChallengeTabs,
  WeekCard,
  useProChallenge,
  type ProChallengeTab,
} from "@/src/components/challenges/proChallengeParts";
import {
  getInvitationState,
  pendingInvitationCount,
} from "@/src/services/challengeService";

const readTab = (value: unknown): ProChallengeTab =>
  value === "invitations" ? "invitations" : "challenge";

/**
 * Weekly Challenge for business owners (client Phase 2C p21): two tabs,
 * Challenge (week card, invitation card, My Entry, Past Challenges) and
 * Invitations ("You're invited!" → Select Reel). `?tab=invitations` opens
 * the invitation (challenge_invitation push).
 */
export default function ProChallengeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string }>();

  const [tab, setTab] = useState<ProChallengeTab>(() => readTab(params.tab));
  // A push tap while this screen is open sends a new tab param
  useEffect(() => {
    if (params.tab) setTab(readTab(params.tab));
  }, [params.tab]);

  const { status, loading, refreshing, error, canLoad, reload } =
    useProChallenge();
  const challenge = status?.challenge ?? null;
  const state = getInvitationState(status);
  const pending = pendingInvitationCount(status);

  const openEnter = useCallback(() => {
    router.push("/(main)/challenges/enter" as any);
  }, [router]);

  const openMyEntry = useCallback(() => {
    router.push("/(main)/challenges/myEntry" as any);
  }, [router]);

  const openPast = useCallback(() => {
    router.push("/(main)/challenges/past" as any);
  }, [router]);

  const openChallenge = useCallback(
    (id: number) => {
      router.push({
        pathname: "/(main)/challenges/[id]",
        params: { id: String(id) },
      } as any);
    },
    [router],
  );

  const openPostReel = useCallback(() => {
    // Media Library → My Reels: create button with the plan / limit checks
    router.push("/(main)/aiTools/toolList" as any);
  }, [router]);

  const onInvitationCard = useCallback(() => {
    if (state === "pending") setTab("invitations");
    else if (state === "submitted") openMyEntry();
    else if (state === "not_eligible") openPostReel();
  }, [openMyEntry, openPostReel, state]);

  const renderState = () => {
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
    return null;
  };

  const renderChallengeTab = () => (
    <>
      {challenge ? (
        <WeekCard challenge={challenge} onPress={() => openChallenge(challenge.id)} />
      ) : (
        <MessageCard
          icon="trophy-outline"
          title={t("wcProNoChallengeTitle")}
          text={t("wcProNoChallengeText")}
        />
      )}
      <InvitationCard state={state} onPress={onInvitationCard} />
      <NavRow icon="play-box-outline" label={t("wcMyEntry")} onPress={openMyEntry} />
      <NavRow icon="trophy-outline" label={t("wcPastChallengesRow")} onPress={openPast} />
    </>
  );

  const renderInvitationsTab = () => {
    if (state === "pending" && challenge) {
      return (
        <InvitedCard
          challenge={challenge}
          onSelectReel={openEnter}
          // Keeps the invitation: it stays here (and on the badge) until
          // the entry is in or entries close
          onMaybeLater={() => setTab("challenge")}
        />
      );
    }
    if (state === "submitted") {
      return (
        <MessageCard
          icon="check-decagram"
          title={t("wcEntrySubmittedTitle")}
          text={t("wcInviteSubmittedText")}
          actionLabel={t("wcViewMyEntry")}
          onAction={openMyEntry}
        />
      );
    }
    if (state === "expired") {
      return (
        <MessageCard
          icon="calendar-lock-outline"
          title={t("wcInviteExpiredTitle")}
          text={t("wcInviteExpiredText")}
        />
      );
    }
    if (state === "not_eligible") {
      return (
        <MessageCard
          icon="storefront-outline"
          title={t("wcProNotEligibleTitle")}
          text={t("wcProNotEligibleText")}
          actionLabel={t("wcProPostReel")}
          onAction={openPostReel}
        />
      );
    }
    return (
      <MessageCard
        icon="email-outline"
        title={t("wcNoInvitationsTitle")}
        text={t("wcNoInvitationsText")}
      />
    );
  };

  const fullState = renderState();

  return (
    <View style={styles.container}>
      <StackHeader title={t("wcWeeklyChallenge")} />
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
        {fullState ?? (
          <>
            <ProChallengeTabs tab={tab} pending={pending} onChange={setTab} />
            {tab === "challenge" ? renderChallengeTab() : renderInvitationsTab()}
          </>
        )}
      </ScrollView>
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
      gap: moderateHeightScale(14),
    },
  });
