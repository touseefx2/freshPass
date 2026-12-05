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
import { formatShareTime } from "@/src/components/ambassador/shareLinkParts";
import type { SharedReel, SharedReelStatus } from "@/src/types/sharedReel";

const THUMB_WIDTH = widthScale(96);

const STATUS_LABEL_KEY: Record<SharedReelStatus, string> = {
  pending: "srSubTabPending",
  accepted: "srSubStatusPublished",
  declined: "srSubTabDeclined",
  expired: "srSubTabExpired",
};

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

/** "Dec 19, 2026" */
function formatShareDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function serviceNameOf(item: SharedReel): string | null {
  const service = (item as unknown as { service?: { name?: unknown } | null }).service;
  const name = service?.name;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

type ActionTone = "danger" | "outline" | "primary";

function SmallAction({
  label,
  icon,
  tone,
  disabled,
  onPress,
  accessibilityHint,
  styles,
  theme,
}: {
  label: string;
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  tone: ActionTone;
  disabled?: boolean;
  onPress: () => void;
  accessibilityHint?: string;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const color =
    tone === "primary" ? theme.white : tone === "danger" ? theme.red : theme.darkGreen;
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.smallAction,
        tone === "primary" && [styles.smallActionPrimary, styles.smallActionWide],
        tone === "danger" && styles.smallActionDanger,
        disabled && styles.smallActionDisabled,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityHint={accessibilityHint}
    >
      {icon ? (
        <MaterialCommunityIcons name={icon} size={iconScale(15)} color={color} />
      ) : null}
      <Text
        style={[styles.smallActionText, { color }]}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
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
      aspectRatio: 1,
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
    fromText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    fromLabel: {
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
    smallAction: {
      flex: 1,
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(6),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.lightGreen2,
      backgroundColor: theme.white,
    },
    // Main action gets more room ("Publish & Tag" / "Veröffentlichen & markieren")
    smallActionWide: {
      flex: 1.6,
    },
    smallActionPrimary: {
      backgroundColor: theme.successGreen,
      borderColor: theme.successGreen,
    },
    smallActionDanger: {
      borderColor: theme.red,
    },
    smallActionDisabled: {
      opacity: 0.45,
    },
    smallActionText: {
      flexShrink: 1,
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      textAlign: "center",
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
  const sentAgo = formatShareTime(item.sent_at);
  const expiresDate = isPending ? formatShareDate(item.expires_at) : null;
  // Sent once the server adds it (asked 12-05): { service: { name } }
  const serviceName = serviceNameOf(item);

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
          <View style={styles.meta}>
            <MaterialCommunityIcons
              name="account-outline"
              size={iconScale(16)}
              color={theme.darkGreen}
            />
            <Text style={styles.fromText} numberOfLines={1}>
              <Text style={styles.fromLabel}>{t("srSubFrom")} </Text>
              {memberName}
            </Text>
          </View>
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
          {serviceName ? (
            <View style={styles.meta}>
              <MaterialCommunityIcons
                name="content-cut"
                size={iconScale(15)}
                color={theme.darkGreen}
              />
              <Text style={styles.fromText} numberOfLines={1}>
                <Text style={styles.fromLabel}>{t("srSubService")} </Text>
                {serviceName}
              </Text>
            </View>
          ) : null}
          {sentAgo ? (
            <Text style={styles.metaText}>{t("srSubSentAgo", { time: sentAgo })}</Text>
          ) : null}
          {expiresDate ? (
            <Text style={styles.metaText}>
              {t("srSubExpiresOn", { date: expiresDate })}
            </Text>
          ) : null}
          {!isPending ? (
            <StatusPill
              label={t(STATUS_LABEL_KEY[item.status])}
              tone={STATUS_TONE[item.status]}
              style={styles.pill}
            />
          ) : null}
          {item.status === "declined" && item.decline_reason ? (
            <View style={styles.reasonBox}>
              <Text style={styles.reasonLabel}>{t("srSubDeclineReasonShort")}</Text>
              <Text style={styles.reasonText}>{item.decline_reason}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {isPending ? (
        <View style={styles.actionRow}>
          <SmallAction
            label={t("srSubDecline")}
            tone="danger"
            onPress={() => onDecline(item)}
            styles={styles}
            theme={theme}
          />
          <SmallAction
            label={t("srSubPreview")}
            icon="play"
            tone="outline"
            disabled={!previewable}
            onPress={() => onPreview(item)}
            styles={styles}
            theme={theme}
          />
          <SmallAction
            label={t("srSubPublishAndTag")}
            icon="check"
            tone="primary"
            onPress={() => onAccept(item)}
            accessibilityHint={t("srSubPublishAndTagHint")}
            styles={styles}
            theme={theme}
          />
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
