import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  I18nManager,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import EmptyState from "@/src/components/emptyState";
import LocalVideoPreviewModal from "@/src/components/localVideoPreviewModal";
import StackHeader from "@/src/components/StackHeader";
import Logger from "@/src/services/logger";
import {
  fetchTutorials,
  type Tutorial,
  type TutorialAudience,
} from "@/src/services/tutorialService";

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];
type ThumbDetail = "profile" | "services" | "calendar" | "plain";
type Art = { icon: Icon; detail: ThumbDetail };

/** Drawn phones from the client sample, by the server's `icon` or the topic. */
const ART: Record<string, Art> = {
  profile: { icon: "account", detail: "profile" },
  services: { icon: "content-cut", detail: "services" },
  bookings: { icon: "calendar-blank-outline", detail: "calendar" },
  reels: { icon: "play-box-outline", detail: "plain" },
  memberships: { icon: "card-account-details-outline", detail: "plain" },
  marketplace: { icon: "shopping-outline", detail: "plain" },
};
const DEFAULT_ART: Art = { icon: "school-outline", detail: "plain" };

const getArt = (tutorial: Tutorial): Art =>
  ART[tutorial.icon.toLowerCase()] ??
  ART[tutorial.topic.toLowerCase()] ??
  DEFAULT_ART;

/** Sample chips, in the sample's order. Other topics follow as typed. */
const TOPIC_LABELS: Record<string, string> = {
  bookings: "freshyTopicBookings",
  reels: "freshyTopicReels",
  memberships: "freshyTopicMemberships",
  marketplace: "freshyTopicMarketplace",
};
const TOPIC_ORDER = Object.keys(TOPIC_LABELS);

/** Sample topics first, then new ones, then "no topic" last. */
const topicRank = (topic: string): number => {
  if (!topic) return TOPIC_ORDER.length + 1;
  const index = TOPIC_ORDER.indexOf(topic.toLowerCase());
  return index < 0 ? TOPIC_ORDER.length : index;
};

function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Freshy for Pros (client sample, Dec 6): how-to videos for pros, uploaded by
 * the admin. "Start here" and the topic chips both come from the server.
 * `?audience=customers` = Freshy for Customers, same design (Dec 8).
 */
export default function FreshyProsScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ audience?: string }>();
  const audience: TutorialAudience =
    params.audience === "customers" ? "customers" : "pros";
  const isCustomers = audience === "customers";
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const [tutorials, setTutorials] = useState<Tutorial[]>([]);
  const [status, setStatus] = useState<"loading" | "error" | "ready">(
    "loading",
  );
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setTutorials(await fetchTutorials(audience));
      setStatus("ready");
    } catch (error) {
      Logger.error("Failed to load Freshy tutorials:", error);
      setStatus("error");
    }
  }, [audience]);

  useEffect(() => {
    void load();
  }, [load]);

  const startHere = tutorials.filter((x) => x.startHere);
  // Videos with no topic that are not in "Start here" would show nowhere, so
  // they get an "Other" chip (last), or a plain list when there are no topics.
  const browse = tutorials.filter((x) => x.topic || !x.startHere);
  const topics = [...new Set(browse.map((x) => x.topic))].sort(
    (a, b) => topicRank(a) - topicRank(b),
  );
  const hasTopics = topics.some(Boolean);
  const activeTopic =
    selectedTopic != null && topics.includes(selectedTopic)
      ? selectedTopic
      : topics[0];
  const topicTutorials = browse.filter((x) => x.topic === activeTopic);

  const renderCard = (tutorial: Tutorial) => (
    <TutorialCard
      key={tutorial.id}
      tutorial={tutorial}
      onPress={() => setVideoUrl(tutorial.videoUrl)}
      theme={theme}
      styles={styles}
    />
  );

  return (
    <View style={styles.container}>
      <StackHeader
        title={t(isCustomers ? "freshyForCustomersTitle" : "freshyForProsTitle")}
      />
      {status === "loading" ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.darkGreen} />
        </View>
      ) : status === "error" ? (
        <EmptyState
          icon="wifi-off"
          title={t("somethingWentWrong")}
          actionTitle={t("retry")}
          onActionPress={() => void load()}
        />
      ) : tutorials.length === 0 ? (
        <EmptyState
          icon="ondemand-video"
          title={t("freshyComingSoonTitle")}
          subtitle={t(
            isCustomers
              ? "freshyComingSoonTextCustomers"
              : "freshyComingSoonText",
          )}
        />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + moderateHeightScale(28) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.intro}>{t("freshyForProsSubtitle")}</Text>

          {startHere.length > 0 ? (
            <>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {t("freshyStartHere")}
              </Text>
              <View style={styles.list}>{startHere.map(renderCard)}</View>
            </>
          ) : null}

          {hasTopics ? (
            <>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {t("freshyBrowseByTopic")}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
                style={styles.chipsScroll}
              >
                {topics.map((topic) => {
                  const active = topic === activeTopic;
                  const labelKey = topic
                    ? TOPIC_LABELS[topic.toLowerCase()]
                    : "other";
                  return (
                    <TouchableOpacity
                      key={topic}
                      activeOpacity={0.8}
                      onPress={() => setSelectedTopic(topic)}
                      style={[styles.chip, active && styles.chipActive]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          active && styles.chipTextActive,
                        ]}
                      >
                        {labelKey ? t(labelKey) : topic}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          ) : null}
          {topicTutorials.length > 0 ? (
            <View style={[styles.list, !hasTopics && styles.listNoTitle]}>
              {topicTutorials.map(renderCard)}
            </View>
          ) : null}
        </ScrollView>
      )}
      <LocalVideoPreviewModal
        visible={!!videoUrl}
        uri={videoUrl}
        onClose={() => setVideoUrl(null)}
      />
    </View>
  );
}

function TutorialCard({
  tutorial,
  onPress,
  theme,
  styles,
}: {
  tutorial: Tutorial;
  onPress: () => void;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
}) {
  const duration =
    tutorial.durationSeconds != null
      ? formatDuration(tutorial.durationSeconds)
      : null;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={
        duration ? `${tutorial.title}, ${duration}` : tutorial.title
      }
    >
      <PhoneThumb art={getArt(tutorial)} theme={theme} styles={styles} />
      <View style={styles.cardText}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {tutorial.title}
        </Text>
        {duration ? (
          <View style={styles.durationPill}>
            <Text style={styles.durationText}>{duration}</Text>
          </View>
        ) : null}
      </View>
      <MaterialCommunityIcons
        name={I18nManager.isRTL ? "chevron-left" : "chevron-right"}
        size={moderateWidthScale(24)}
        color={theme.darkGreen}
      />
    </TouchableOpacity>
  );
}

/** Sage panel with a phone outline (cut at the bottom) and a play badge. */
function PhoneThumb({
  art,
  theme,
  styles,
}: {
  art: Art;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
}) {
  const boxed = art.detail === "services" || art.detail === "plain";
  return (
    <View style={styles.thumb}>
      <View style={styles.phone}>
        <View style={styles.notch} />
        {art.detail === "calendar" ? (
          <>
            <MaterialCommunityIcons
              name={art.icon}
              size={moderateWidthScale(18)}
              color={theme.darkGreen}
              style={styles.phoneIconPlain}
            />
            <View style={styles.calGrid}>
              {Array.from({ length: 12 }).map((_, i) =>
                i === 6 ? (
                  <View key={i} style={[styles.calCell, styles.calCellOn]}>
                    <MaterialCommunityIcons
                      name="check"
                      size={moderateWidthScale(7)}
                      color={theme.white}
                    />
                  </View>
                ) : (
                  <View key={i} style={styles.calCell} />
                ),
              )}
            </View>
            <View style={styles.bar} />
          </>
        ) : (
          <>
            <View style={[styles.phoneIcon, boxed && styles.phoneIconBoxed]}>
              <MaterialCommunityIcons
                name={art.icon}
                size={moderateWidthScale(boxed ? 16 : 20)}
                color={boxed ? theme.white : theme.darkGreen}
              />
            </View>
            <View style={styles.line} />
            <View style={[styles.line, styles.lineShort]} />
            {art.detail === "services" ? (
              <View style={styles.toggleRow}>
                <MaterialCommunityIcons
                  name="clock-outline"
                  size={moderateWidthScale(9)}
                  color={theme.darkGreen}
                />
                <View style={styles.toggleLine} />
                <View style={styles.toggle}>
                  <View style={styles.toggleKnob} />
                </View>
              </View>
            ) : (
              <View style={styles.bar} />
            )}
          </>
        )}
      </View>
      <View style={styles.playBadge}>
        <MaterialCommunityIcons
          name="play"
          size={moderateWidthScale(14)}
          color={theme.white}
        />
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) => {
  const thumbW = moderateWidthScale(112);
  const thumbH = moderateWidthScale(76);
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(14),
    },
    center: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    intro: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    sectionTitle: {
      marginTop: moderateHeightScale(20),
      marginBottom: moderateHeightScale(12),
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    list: {
      gap: moderateHeightScale(12),
    },
    listNoTitle: {
      marginTop: moderateHeightScale(14),
    },
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(14),
      padding: moderateWidthScale(10),
      paddingRight: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.lightGreen1,
      backgroundColor: theme.surfaceRaised,
      ...Platform.select({
        ios: {
          shadowColor: theme.darkGreen,
          shadowOffset: { width: 0, height: moderateHeightScale(3) },
          shadowOpacity: 0.12,
          shadowRadius: moderateWidthScale(6),
        },
        android: { elevation: 3, shadowColor: theme.darkGreen },
        default: {},
      }),
    },
    cardText: {
      flex: 1,
      gap: moderateHeightScale(8),
    },
    cardTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    durationPill: {
      alignSelf: "flex-start",
      paddingHorizontal: moderateWidthScale(9),
      paddingVertical: moderateHeightScale(3),
      borderRadius: moderateWidthScale(6),
      backgroundColor: theme.tileGoldCream,
    },
    durationText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },

    // ── Thumbnail ──
    thumb: {
      width: thumbW,
      height: thumbH,
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.freshyThumb,
      overflow: "hidden",
      direction: "ltr",
    },
    phone: {
      position: "absolute",
      left: thumbW * 0.2,
      top: thumbH * 0.08,
      width: thumbW * 0.5,
      height: thumbH * 1.1,
      borderWidth: 2,
      borderColor: theme.darkGreen,
      borderRadius: moderateWidthScale(9),
      backgroundColor: theme.freshyThumbScreen,
      alignItems: "center",
      paddingTop: moderateHeightScale(8),
      gap: moderateHeightScale(4),
    },
    notch: {
      position: "absolute",
      top: 0,
      width: "34%",
      height: moderateHeightScale(3),
      borderBottomLeftRadius: 3,
      borderBottomRightRadius: 3,
      backgroundColor: theme.darkGreen,
    },
    phoneIcon: {
      alignItems: "center",
      justifyContent: "center",
    },
    phoneIconBoxed: {
      width: moderateWidthScale(24),
      height: moderateWidthScale(24),
      borderRadius: moderateWidthScale(5),
      backgroundColor: theme.freshyThumb,
    },
    phoneIconPlain: {
      marginBottom: -moderateHeightScale(1),
    },
    line: {
      width: "68%",
      height: moderateHeightScale(3),
      borderRadius: 2,
      backgroundColor: theme.freshyThumb,
    },
    lineShort: {
      width: "48%",
    },
    bar: {
      width: "68%",
      height: moderateHeightScale(7),
      borderRadius: 4,
      backgroundColor: theme.freshyThumb,
    },
    toggleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      width: "78%",
    },
    toggleLine: {
      flex: 1,
      height: moderateHeightScale(2),
      borderRadius: 1,
      backgroundColor: theme.lightGreen4,
    },
    toggle: {
      width: moderateWidthScale(14),
      height: moderateWidthScale(8),
      borderRadius: 4,
      backgroundColor: theme.darkGreen,
      justifyContent: "center",
      alignItems: "flex-end",
      paddingHorizontal: 1,
    },
    toggleKnob: {
      width: moderateWidthScale(6),
      height: moderateWidthScale(6),
      borderRadius: 3,
      backgroundColor: theme.white,
    },
    calGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      width: "74%",
      gap: 2,
      justifyContent: "center",
    },
    calCell: {
      width: moderateWidthScale(7),
      height: moderateWidthScale(7),
      borderRadius: 1.5,
      backgroundColor: theme.freshyThumb,
      alignItems: "center",
      justifyContent: "center",
    },
    calCellOn: {
      backgroundColor: theme.darkGreen,
    },
    playBadge: {
      position: "absolute",
      right: thumbW * 0.06,
      bottom: thumbH * 0.08,
      width: moderateWidthScale(24),
      height: moderateWidthScale(20),
      borderRadius: moderateWidthScale(5),
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },

    // ── Topic chips ──
    chipsScroll: {
      marginHorizontal: -moderateWidthScale(16),
      marginBottom: moderateHeightScale(14),
    },
    chips: {
      paddingHorizontal: moderateWidthScale(16),
      gap: moderateWidthScale(8),
    },
    chip: {
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(8),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.lightGreen2,
      backgroundColor: theme.surfaceRaised,
    },
    chipActive: {
      backgroundColor: theme.darkGreen,
      borderColor: theme.darkGreen,
    },
    chipText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    chipTextActive: {
      color: theme.white,
    },
  });
};
