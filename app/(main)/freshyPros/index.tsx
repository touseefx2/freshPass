import React, { useMemo, useState } from "react";
import {
  I18nManager,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { useNotificationContext } from "@/src/contexts/NotificationContext";

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];
type ThumbDetail = "profile" | "services" | "calendar" | "plain";
type Lesson = {
  key: string;
  titleKey: string;
  duration: string;
  icon: Icon;
  detail: ThumbDetail;
};
type TopicKey = "bookings" | "reels" | "memberships" | "marketplace";

/**
 * Freshy for Pros (client sample, Dec 6): tutorial lessons for pros. The
 * videos are not on the server yet (Basir adds Freshy "pros" uploads), so
 * every lesson shows "Coming soon" for now. Lessons are placeholders taken
 * from the sample until the server sends the real list.
 */
const START_HERE: Lesson[] = [
  {
    key: "profile",
    titleKey: "freshyLessonProfile",
    duration: "0:45",
    icon: "account",
    detail: "profile",
  },
  {
    key: "services",
    titleKey: "freshyLessonServices",
    duration: "0:50",
    icon: "content-cut",
    detail: "services",
  },
];

const TOPICS: { key: TopicKey; labelKey: string; lessons: Lesson[] }[] = [
  {
    key: "bookings",
    labelKey: "freshyTopicBookings",
    lessons: [
      {
        key: "firstBooking",
        titleKey: "freshyLessonFirstBooking",
        duration: "0:35",
        icon: "calendar-blank-outline",
        detail: "calendar",
      },
    ],
  },
  {
    key: "reels",
    labelKey: "freshyTopicReels",
    lessons: [
      {
        key: "firstReel",
        titleKey: "freshyLessonFirstReel",
        duration: "0:40",
        icon: "play-box-outline",
        detail: "plain",
      },
    ],
  },
  {
    key: "memberships",
    labelKey: "freshyTopicMemberships",
    lessons: [
      {
        key: "membership",
        titleKey: "freshyLessonMembership",
        duration: "0:45",
        icon: "card-account-details-outline",
        detail: "plain",
      },
    ],
  },
  {
    key: "marketplace",
    labelKey: "freshyTopicMarketplace",
    lessons: [
      {
        key: "product",
        titleKey: "freshyLessonProduct",
        duration: "0:40",
        icon: "shopping-outline",
        detail: "plain",
      },
    ],
  },
];

export default function FreshyProsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { showBanner } = useNotificationContext();
  const [topic, setTopic] = useState<TopicKey>("bookings");

  const openLesson = () =>
    showBanner(t("freshyComingSoonTitle"), t("freshyComingSoonText"), "info");

  const topicLessons = TOPICS.find((x) => x.key === topic)?.lessons ?? [];

  return (
    <View style={styles.container}>
      <StackHeader title={t("freshyForProsTitle")} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.intro}>{t("freshyForProsSubtitle")}</Text>

        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("freshyStartHere")}
        </Text>
        <View style={styles.list}>
          {START_HERE.map((lesson) => (
            <LessonCard
              key={lesson.key}
              lesson={lesson}
              onPress={openLesson}
              theme={theme}
              styles={styles}
            />
          ))}
        </View>

        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t("freshyBrowseByTopic")}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          style={styles.chipsScroll}
        >
          {TOPICS.map((item) => {
            const active = item.key === topic;
            return (
              <TouchableOpacity
                key={item.key}
                activeOpacity={0.8}
                onPress={() => setTopic(item.key)}
                style={[styles.chip, active && styles.chipActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {t(item.labelKey)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <View style={styles.list}>
          {topicLessons.map((lesson) => (
            <LessonCard
              key={lesson.key}
              lesson={lesson}
              onPress={openLesson}
              theme={theme}
              styles={styles}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function LessonCard({
  lesson,
  onPress,
  theme,
  styles,
}: {
  lesson: Lesson;
  onPress: () => void;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const title = t(lesson.titleKey);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${lesson.duration}`}
    >
      <PhoneThumb lesson={lesson} theme={theme} styles={styles} />
      <View style={styles.cardText}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {title}
        </Text>
        <View style={styles.durationPill}>
          <Text style={styles.durationText}>{lesson.duration}</Text>
        </View>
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
  lesson,
  theme,
  styles,
}: {
  lesson: Lesson;
  theme: Theme;
  styles: ReturnType<typeof createStyles>;
}) {
  const boxed = lesson.detail === "services" || lesson.detail === "plain";
  return (
    <View style={styles.thumb}>
      <View style={styles.phone}>
        <View style={styles.notch} />
        {lesson.detail === "calendar" ? (
          <>
            <MaterialCommunityIcons
              name={lesson.icon}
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
                name={lesson.icon}
                size={moderateWidthScale(boxed ? 16 : 20)}
                color={boxed ? theme.white : theme.darkGreen}
              />
            </View>
            <View style={styles.line} />
            <View style={[styles.line, styles.lineShort]} />
            {lesson.detail === "services" ? (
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
