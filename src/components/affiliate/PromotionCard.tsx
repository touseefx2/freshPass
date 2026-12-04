import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import FlowButton from "@/src/components/reelFlow/flowButton";
import { FlowCard } from "@/src/components/reelFlow/flowParts";
import { StatusPill } from "@/src/components/ambassador/parts";
import {
  AffiliateThumb,
  StatsRow,
  TrackingLinkBox,
  applicationIcon,
  applicationTone,
  formatAffiliateDate,
  formatAffiliateMoney,
  formatPercent,
  formatWholeNumber,
} from "@/src/components/affiliate/affiliateParts";
import type { AffiliateApplication } from "@/src/types/affiliateProgram";

/**
 * One affiliate application (A3). Approved ones show the tracking link with
 * Copy / Share, its numbers (§8.2 earned_amount) and the reel actions.
 */
export default function PromotionCard({
  application,
  onCreateReel,
  onUseProReel,
}: {
  application: AffiliateApplication;
  onCreateReel: (application: AffiliateApplication) => void;
  onUseProReel: (application: AffiliateApplication) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { status, tracking_link: link } = application;
  const approved = status === "approved";
  const applied = formatAffiliateDate(application.applied_at);
  const reviewed = formatAffiliateDate(application.reviewed_at);

  return (
    <FlowCard style={styles.card}>
      <View style={styles.top}>
        <AffiliateThumb uri={application.product?.image_url} size={moderateWidthScale(56)} />
        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={2}>
            {application.product?.name ?? t("afpProductFallback")}
          </Text>
          {application.business?.title ? (
            <Text style={styles.meta} numberOfLines={1}>
              {application.business.title}
            </Text>
          ) : null}
          <View style={styles.pillRow}>
            <StatusPill
              label={application.status_label}
              tone={applicationTone(status)}
              icon={applicationIcon(status)}
            />
            {application.commission_percentage != null ? (
              <StatusPill
                label={t("afpEarnPercent", {
                  percent: formatPercent(application.commission_percentage),
                })}
                tone="gold"
              />
            ) : null}
          </View>
        </View>
      </View>

      {applied || reviewed ? (
        <Text style={styles.dates}>
          {[
            applied ? t("afpAppliedOn", { date: applied }) : null,
            reviewed && status !== "pending"
              ? t("afpAnsweredOn", { date: reviewed })
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      ) : null}

      {status === "pending" ? (
        <Text style={styles.note}>{t("afpPendingCardText")}</Text>
      ) : null}

      {(status === "declined" || status === "revoked") ? (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonTitle}>
            {status === "revoked" ? t("afpStoppedTitle") : t("afpDeclinedTitle")}
          </Text>
          {application.review_reason ? (
            <Text style={styles.reasonText}>{application.review_reason}</Text>
          ) : null}
          {status === "revoked" ? (
            <Text style={styles.reasonNote}>{t("afpStoppedNote")}</Text>
          ) : null}
        </View>
      ) : null}

      {application.reel_reuse_requested && application.reel ? (
        <View style={styles.reelRow}>
          <AffiliateThumb
            uri={application.reel.thumbnail_url}
            size={moderateWidthScale(40)}
            radius={moderateWidthScale(8)}
            icon="movie-open-outline"
          />
          <View style={styles.body}>
            <Text style={styles.reelTitle}>{t("afpReuseRequested")}</Text>
            {application.reel.caption ? (
              <Text style={styles.meta} numberOfLines={1}>
                {application.reel.caption}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {approved && link ? (
        <>
          <TrackingLinkBox link={link} />
          <StatsRow
            items={[
              { label: t("afpStatClicks"), value: formatWholeNumber(link.clicks_count) },
              { label: t("afpStatOrders"), value: formatWholeNumber(link.orders_count) },
              { label: t("afpStatEarned"), value: formatAffiliateMoney(link.earned_amount) },
            ]}
          />
        </>
      ) : null}

      {approved ? (
        <View style={styles.actions}>
          <FlowButton
            compact
            label={t("afpCreateMyReel")}
            icon="videocam"
            onPress={() => onCreateReel(application)}
            style={styles.action}
            singleLine
          />
          {application.reel_reuse_requested ? (
            <FlowButton
              compact
              variant="outline"
              label={t("afpPostProReel")}
              icon="repeat"
              onPress={() => onUseProReel(application)}
              style={styles.action}
              singleLine
            />
          ) : null}
        </View>
      ) : null}
    </FlowCard>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(18),
      gap: moderateHeightScale(12),
    },
    top: {
      flexDirection: "row",
      gap: moderateWidthScale(12),
    },
    body: {
      flex: 1,
      gap: moderateHeightScale(3),
    },
    name: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    meta: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    pillRow: {
      marginTop: moderateHeightScale(4),
      flexDirection: "row",
      flexWrap: "wrap",
      gap: moderateWidthScale(6),
    },
    dates: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    note: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    reasonBox: {
      backgroundColor: theme.lightGreen07,
      borderRadius: moderateWidthScale(12),
      padding: moderateWidthScale(12),
      gap: moderateHeightScale(4),
    },
    reasonTitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    reasonText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    reasonNote: {
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    reelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
    },
    reelTitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    actions: {
      gap: moderateHeightScale(8),
    },
    action: {
      alignSelf: "stretch",
    },
  });
