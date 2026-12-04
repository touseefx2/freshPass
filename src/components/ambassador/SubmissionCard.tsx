import React, { useMemo } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { StatusPill, type PillTone } from "@/src/components/ambassador/parts";
import { resolveApiImageUrl } from "@/src/utils/media";
import { formatRankDate } from "@/src/utils/rankFormat";
import type { SharedReel, SharedReelStatus } from "@/src/types/sharedReel";

const THUMB_WIDTH = widthScale(92);

const STATUS_TONE: Record<SharedReelStatus, PillTone> = {
  pending: "pending",
  accepted: "success",
  declined: "danger",
  expired: "neutral",
};

/** 0:42 / 1:05 */
function formatDuration(seconds: number | null): string | null {
  if (seconds == null || !(seconds > 0)) return null;
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** A playable video: ready on the server and has a URL. */
export function canPreviewSubmission(item: SharedReel): boolean {
  return item.video.is_ready && !!item.video.playback_url;
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(18),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      padding: moderateWidthScale(12),
      gap: moderateHeightScale(12),
    },
    top: {
      flexDirection: "row",
      gap: moderateWidthScale(12),
    },
    thumb: {
      width: THUMB_WIDTH,
      aspectRatio: 9 / 16,
      borderRadius: moderateWidthScale(12),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
      alignItems: "center",
      justifyContent: "center",
    },
    thumbImage: {
      ...StyleSheet.absoluteFillObject,
    },
    playCircle: {
      width: moderateWidthScale(38),
      height: moderateWidthScale(38),
      borderRadius: moderateWidthScale(19),
      backgroundColor: "rgba(0,0,0,0.45)",
      borderWidth: 1,
      borderColor: theme.white85,
      alignItems: "center",
      justifyContent: "center",
    },
    duration: {
      position: "absolute",
      right: moderateWidthScale(5),
      bottom: moderateHeightScale(5),
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(2),
      borderRadius: 999,
      backgroundColor: "rgba(0,0,0,0.55)",
    },
    durationText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.white,
      fontVariant: ["tabular-nums"],
    },
    processing: {
      alignItems: "center",
      gap: moderateHeightScale(6),
      paddingHorizontal: moderateWidthScale(6),
    },
    processingText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      textAlign: "center",
    },
    body: {
      flex: 1,
      gap: moderateHeightScale(4),
    },
    name: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    usernameButton: {
      alignSelf: "flex-start",
      minHeight: 44,
      justifyContent: "center",
      marginVertical: -moderateHeightScale(8),
      paddingRight: moderateWidthScale(8),
    },
    username: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.orangeBrownText,
    },
    meta: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
    },
    metaText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    pill: {
      marginTop: moderateHeightScale(4),
    },
    reasonBox: {
      marginTop: moderateHeightScale(6),
      padding: moderateWidthScale(10),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.lightRed,
      gap: moderateHeightScale(2),
    },
    reasonLabel: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.red,
    },
    reasonText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    actions: {
      gap: moderateHeightScale(8),
    },
    actionRow: {
      flexDirection: "row",
      gap: moderateWidthScale(8),
    },
    actionHalf: {
      flex: 1,
    },
    declineButton: {
      borderColor: theme.red,
    },
  });

/** One member video on the pro's Customer Submissions list. */
export default function SubmissionCard({
  item,
  onPreview,
  onAccept,
  onDecline,
}: {
  item: SharedReel;
  onPreview: (item: SharedReel) => void;
  onAccept: (item: SharedReel) => void;
  onDecline: (item: SharedReel) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const thumb = resolveApiImageUrl(item.video.thumbnail_url);
  const duration = formatDuration(item.video.duration_seconds);
  const previewable = canPreviewSubmission(item);
  const isPending = item.status === "pending";
  const memberName = item.member?.name?.trim() || t("srSubMemberFallbackName");
  const username = item.member?.username ?? null;
  const sentDate = formatRankDate(item.sent_at);
  const expiresDate = isPending ? formatRankDate(item.expires_at) : null;

  const openMember = () => {
    if (!username) return;
    router.push({
      pathname: "/(main)/fanProfile/u/[username]",
      params: { username },
    } as any);
  };

  const openReel = () => {
    if (item.reel_id == null) return;
    router.push({
      pathname: "/(main)/reelsFeed",
      params: { first_reel_id: String(item.reel_id) },
    } as any);
  };

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <TouchableOpacity
          activeOpacity={0.85}
          disabled={!previewable}
          onPress={() => onPreview(item)}
          style={styles.thumb}
          accessibilityRole="button"
          accessibilityLabel={
            previewable
              ? t("srSubPreviewVideoA11y", { name: memberName })
              : t("srSubProcessingVideo")
          }
        >
          {thumb ? (
            <Image
              source={{ uri: thumb }}
              style={styles.thumbImage}
              contentFit="cover"
              transition={150}
              accessibilityIgnoresInvertColors
            />
          ) : null}
          {item.video.is_ready ? (
            previewable ? (
              <View style={styles.playCircle}>
                <MaterialIcons
                  name="play-arrow"
                  size={iconScale(24)}
                  color={theme.white}
                />
              </View>
            ) : null
          ) : (
            <View style={styles.processing}>
              <ActivityIndicator size="small" color={theme.white} />
              <Text style={styles.processingText}>{t("srSubProcessingVideo")}</Text>
            </View>
          )}
          {duration ? (
            <View style={styles.duration} pointerEvents="none">
              <Text style={styles.durationText}>{duration}</Text>
            </View>
          ) : null}
        </TouchableOpacity>

        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={2}>
            {memberName}
          </Text>
          {username ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={openMember}
              style={styles.usernameButton}
              accessibilityRole="link"
              accessibilityLabel={t("srSubOpenMemberProfileA11y", { username })}
            >
              <Text style={styles.username} numberOfLines={1}>
                @{username}
              </Text>
            </TouchableOpacity>
          ) : null}
          {sentDate ? (
            <View style={styles.meta}>
              <MaterialCommunityIcons
                name="send-outline"
                size={iconScale(13)}
                color={theme.lightGreen}
              />
              <Text style={styles.metaText}>
                {t("srSubSentOn", { date: sentDate })}
              </Text>
            </View>
          ) : null}
          {expiresDate ? (
            <View style={styles.meta}>
              <MaterialCommunityIcons
                name="timer-sand"
                size={iconScale(13)}
                color={theme.lightGreen}
              />
              <Text style={styles.metaText}>
                {t("srSubExpiresOn", { date: expiresDate })}
              </Text>
            </View>
          ) : null}
          <StatusPill
            label={item.status_label}
            tone={STATUS_TONE[item.status]}
            style={styles.pill}
          />
          {item.status === "declined" && item.decline_reason ? (
            <View style={styles.reasonBox}>
              <Text style={styles.reasonLabel}>{t("srSubDeclineReasonShort")}</Text>
              <Text style={styles.reasonText}>{item.decline_reason}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {isPending ? (
        <View style={styles.actions}>
          <FlowButton
            label={t("srSubPublishAndTag")}
            icon="publish"
            compact
            onPress={() => onAccept(item)}
            accessibilityHint={t("srSubPublishAndTagHint")}
          />
          <View style={styles.actionRow}>
            {previewable ? (
              <FlowButton
                label={t("srSubPreview")}
                icon="play-circle-outline"
                variant="outline"
                compact
                singleLine
                onPress={() => onPreview(item)}
                style={styles.actionHalf}
              />
            ) : null}
            <FlowButton
              label={t("srSubDecline")}
              icon="block"
              variant="outline"
              danger
              compact
              singleLine
              onPress={() => onDecline(item)}
              style={[styles.actionHalf, styles.declineButton]}
            />
          </View>
        </View>
      ) : item.status === "accepted" && item.reel_id != null ? (
        <FlowButton
          label={t("srSubViewReel")}
          icon="smart-display"
          variant="outline"
          compact
          onPress={openReel}
        />
      ) : null}
    </View>
  );
}
