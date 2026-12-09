import React, { memo, useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import AppImage from "@/src/components/AppImage";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import type { JobPost } from "@/src/types/jobs";
import {
  formatJobAgo,
  formatJobCompensation,
  formatJobPlace,
  getJobTypeLabel,
} from "@/src/utils/jobHelpers";
import { JobStatusBadge } from "@/src/components/jobs/jobBadges";

/**
 * Find Jobs / Saved Jobs card (client sample 12-09): picture, title,
 * business, "Tampa, FL • 2.4 mi", type badge, pay line, posted time,
 * bookmark and View Job.
 */

const IMAGE = widthScale(84);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      gap: moderateWidthScale(14),
      padding: moderateWidthScale(14),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderLight,
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(3) },
      shadowOpacity: 0.08,
      shadowRadius: moderateWidthScale(10),
      elevation: 2,
    },
    image: {
      width: IMAGE,
      height: IMAGE,
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.jobImageTile,
      overflow: "hidden",
    },
    body: { flex: 1, minWidth: 0 },
    topRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(6),
    },
    topText: { flex: 1, minWidth: 0, gap: moderateHeightScale(2) },
    title: {
      fontSize: fontSize.size18,
      fontFamily: fonts.fontExtraBold,
      color: theme.darkGreen,
      lineHeight: fontSize.size18 * 1.25,
    },
    business: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    placeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
    },
    place: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    bookmark: {
      width: heightScale(44),
      height: heightScale(44),
      marginTop: -moderateHeightScale(8),
      marginRight: -moderateWidthScale(10),
      alignItems: "center",
      justifyContent: "center",
    },
    bottomRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: moderateWidthScale(8),
      marginTop: moderateHeightScale(6),
    },
    bottomText: {
      flex: 1,
      minWidth: 0,
      alignItems: "flex-start",
      gap: moderateHeightScale(4),
    },
    badge: {
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(3),
      borderRadius: moderateWidthScale(999),
    },
    badgeText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    pay: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    posted: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      fontStyle: "italic",
      color: theme.lightGreen,
    },
    viewBtn: {
      minHeight: heightScale(40),
      paddingHorizontal: moderateWidthScale(16),
      borderRadius: moderateWidthScale(10),
      alignItems: "center",
      justifyContent: "center",
    },
    viewBtnText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    viewBtnDisabled: {
      backgroundColor: theme.lightGreen1,
    },
    viewBtnTextDisabled: {
      color: theme.lightGreen,
    },
  });

type Props = {
  post: JobPost;
  onView: (post: JobPost) => void;
  onToggleSave: (post: JobPost) => void;
  /** Bookmark request in flight for this card. */
  saving?: boolean;
};

function FindJobCard({ post, onView, onToggleSave, saving = false }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const saved = post.isSaved === true;
  const typeLabel = getJobTypeLabel(post, t);
  const partTime =
    post.employmentType !== "contractor" && post.schedule === "part_time";
  const place = formatJobPlace(post, t);
  const posted = formatJobAgo(post.createdAt, t);
  const businessName = post.business?.title ?? "";
  // Saved Jobs keeps closed / expired posts: shown as no longer open
  const open = post.isOpen;

  return (
    <View style={styles.card}>
      <AppImage
        uri={post.category?.imageUrl ?? post.business?.logoUrl}
        style={styles.image}
        resizeMode="cover"
        iconSize={moderateWidthScale(28)}
        iconColor={theme.white70}
      />

      <View style={styles.body}>
        <View style={styles.topRow}>
          <View style={styles.topText}>
            <Text style={styles.title} numberOfLines={2}>
              {post.title}
            </Text>
            {businessName ? (
              <Text style={styles.business} numberOfLines={1}>
                {businessName}
              </Text>
            ) : null}
            {place ? (
              <View style={styles.placeRow}>
                <MaterialCommunityIcons
                  name="map-marker-outline"
                  size={moderateWidthScale(14)}
                  color={theme.lightGreen}
                />
                <Text style={styles.place} numberOfLines={1}>
                  {place}
                </Text>
              </View>
            ) : null}
          </View>

          <TouchableOpacity
            style={styles.bookmark}
            onPress={() => onToggleSave(post)}
            disabled={saving}
            activeOpacity={0.6}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={
              saved ? t("findJobsUnsaveJob") : t("findJobsSaveJob")
            }
            accessibilityState={{ selected: saved, busy: saving }}
          >
            <MaterialCommunityIcons
              name={saved ? "bookmark" : "bookmark-outline"}
              size={moderateWidthScale(26)}
              color={saved ? theme.jobGoldDeep : theme.darkGreen}
            />
          </TouchableOpacity>
        </View>

        <View style={styles.bottomRow}>
          <View style={styles.bottomText}>
            {open ? (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: partTime
                      ? theme.jobBadgeGold
                      : theme.jobBadgeGreen,
                  },
                ]}
              >
                <Text style={styles.badgeText}>{typeLabel}</Text>
              </View>
            ) : (
              <JobStatusBadge status={post.status} />
            )}
            <Text style={styles.pay} numberOfLines={2}>
              {formatJobCompensation(post, t)}
            </Text>
            {posted ? (
              <Text style={styles.posted} numberOfLines={1}>
                {t("findJobsPostedAgo", { when: posted })}
              </Text>
            ) : null}
          </View>

          {open ? (
            <TouchableOpacity
              onPress={() => onView(post)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`${t("findJobsViewJob")}, ${post.title}`}
            >
              <LinearGradient
                colors={[theme.jobGold, theme.jobGoldDeep]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.viewBtn}
              >
                <Text style={styles.viewBtnText}>{t("findJobsViewJob")}</Text>
              </LinearGradient>
            </TouchableOpacity>
          ) : (
            <View
              style={[styles.viewBtn, styles.viewBtnDisabled]}
              accessibilityRole="button"
              accessibilityState={{ disabled: true }}
              accessibilityLabel={t("findJobsNoLongerOpen")}
            >
              <Text style={[styles.viewBtnText, styles.viewBtnTextDisabled]}>
                {t("findJobsNoLongerOpen")}
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

export default memo(FindJobCard);
