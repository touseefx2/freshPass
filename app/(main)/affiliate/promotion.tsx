import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import {
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { GreenActionButton } from "@/src/components/ambassador/shareReelParts";
import {
  affiliateErrorMessage,
  formatAffiliateMoney,
  formatPercent,
  useSignedIn,
} from "@/src/components/affiliate/affiliateParts";
import {
  ApprovedHeader,
  ApprovedProductCard,
  CommissionHowCard,
  PromoteOptionRow,
  SectionTitle,
  UniqueLinkCard,
} from "@/src/components/affiliate/okPromotionParts";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  estimateCommissionPerSale,
  findApprovedApplication,
} from "@/src/services/affiliateService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import type { AffiliateApplication } from "@/src/types/affiliateProgram";
import AffiliateCommerceGate from "@/src/components/affiliate/AffiliateCommerceGate";

const PROMOTIONS_PATH = "/(main)/affiliate/promotions";

type Phase = "loading" | "ready" | "notFound" | "error";

/**
 * QA Fix 09 screen 05 "Approval - Unique Tracking Link": one approved
 * promotion (A3, found by id in the approved list) with its own tracking
 * link, the reel options and how the commission works. Opened from the
 * affiliate_application_approved push. The rate is the snapshot on the
 * application; the per-sale amount is only an estimate on today's price.
 */
function AffiliatePromotionScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const signedIn = useSignedIn();
  const { showBanner } = useNotificationContext();
  const params = useLocalSearchParams<{ applicationId?: string }>();

  const applicationId = useMemo(() => {
    const id = Number(params.applicationId);
    return Number.isFinite(id) && id > 0 ? id : null;
  }, [params.applicationId]);

  const [application, setApplication] = useState<AffiliateApplication | null>(
    null,
  );
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const requestRef = useRef(0);
  const hasDataRef = useRef(false);

  const load = useCallback(
    async (mode: "initial" | "refresh") => {
      if (!signedIn) return;
      const request = ++requestRef.current;
      if (applicationId == null) {
        hasDataRef.current = false;
        setApplication(null);
        setPhase("notFound");
        return;
      }
      if (mode === "refresh") setRefreshing(true);
      else setPhase("loading");
      try {
        const found = await findApprovedApplication(
          applicationId,
          () => request === requestRef.current,
        );
        if (request !== requestRef.current) return;
        hasDataRef.current = found != null;
        setApplication(found);
        setError(null);
        setPhase(found ? "ready" : "notFound");
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.warn("Affiliate promotion load failed:", err);
        if (mode === "refresh" && hasDataRef.current) {
          showBanner(
            t("afpPromotionsLoadError"),
            affiliateErrorMessage(err, t("somethingWentWrong")),
            "error",
          );
        } else {
          setError(err);
          setPhase("error");
        }
      } finally {
        if (request === requestRef.current) setRefreshing(false);
      }
    },
    [applicationId, signedIn, showBanner, t],
  );

  // First load, and again when a push opens this screen with another id
  useEffect(() => {
    void load("initial");
  }, [load]);

  // One push per tap (fast double taps)
  const navigatingRef = useRef(false);
  const openPostReel = useCallback(
    (reuse: boolean) => {
      if (!application || navigatingRef.current) return;
      navigatingRef.current = true;
      router.push({
        pathname: "/(main)/memberReels/post",
        params: {
          kind: "product",
          applicationId: String(application.id),
          ...(reuse ? { reuse: "1" } : {}),
        },
      } as any);
      setTimeout(() => {
        navigatingRef.current = false;
      }, 600);
    },
    [application, router],
  );

  const openPromotions = useCallback(() => {
    router.navigate({
      pathname: PROMOTIONS_PATH,
      params: { status: "approved" },
    } as any);
  }, [router]);

  const renderState = () => {
    if (!signedIn) {
      return (
        <ClassStateView
          icon="lock-closed-outline"
          title={t("afpSignInTitle")}
          message={t("afpSignInText")}
        />
      );
    }
    if (phase === "loading") {
      return <ClassStateView loading message={t("loading")} />;
    }
    if (phase === "error") {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("afpPromotionsLoadError")}
          message={affiliateErrorMessage(error, t("somethingWentWrong"))}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void load("initial")}
        />
      );
    }
    return (
      <ClassStateView
        icon="link-outline"
        title={t("afpOkNotFoundTitle")}
        message={t("afpOkNotFoundText")}
        actionLabel={t("afpOkViewMyPromotions")}
        actionIcon="list"
        onAction={openPromotions}
      />
    );
  };

  const renderBody = (app: AffiliateApplication) => {
    const rate = app.commission_percentage;
    const percent = rate != null ? formatPercent(rate) : null;
    const perSale = estimateCommissionPerSale(app.product?.price, rate);
    const perSaleMoney = perSale != null ? formatAffiliateMoney(perSale) : null;
    const earnLine =
      percent == null
        ? t("afpOkHowEarnNoRate")
        : perSaleMoney
          ? t("afpOkHowEarn", { percent, amount: perSaleMoney })
          : t("afpOkHowEarnNoAmount", { percent });

    return (
      <>
        <ApprovedHeader
          title={t("afpOkApprovedTitle")}
          text={t("afpOkApprovedText")}
        />

        <ApprovedProductCard
          imageUrl={app.product?.image_url}
          name={app.product?.name || t("afpProductFallback")}
          businessName={app.business?.title || null}
          businessImage={app.business?.image_url}
          percentLabel={
            percent != null ? t("afpProRateValue", { rate: percent }) : null
          }
          perSaleLabel={
            perSaleMoney ? t("afpOkPerSale", { amount: perSaleMoney }) : null
          }
        />

        <UniqueLinkCard link={app.tracking_link} />

        <SectionTitle title={t("afpOkPromoteTitle")} />
        {app.reel_reuse_requested && app.reel ? (
          <PromoteOptionRow
            icon="movie-open-play-outline"
            title={t("afpOkUseProReel")}
            text={t("afpOkUseProReelText")}
            onPress={() => openPostReel(true)}
          />
        ) : null}
        <PromoteOptionRow
          icon="video-outline"
          title={t("afpOkCreateReel")}
          text={t("afpOkCreateReelText")}
          onPress={() => openPostReel(false)}
        />

        <CommissionHowCard
          title={t("afpOkHowTitle")}
          lines={[
            { icon: "cart-outline", text: earnLine },
            { icon: "calendar-check-outline", text: t("afpOkHowPayable") },
            { icon: "shield-check-outline", text: t("afpOkHowNoRefund") },
          ]}
        />

        <GreenActionButton
          label={t("afpOkViewMyPromotions")}
          icon="chart-bar"
          onPress={openPromotions}
          style={styles.mainButton}
        />
      </>
    );
  };

  const showBody = signedIn && phase === "ready" && application != null;

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpOkScreenTitle")} />
      <ScrollView
        contentContainerStyle={[
          showBody ? styles.content : styles.stateContent,
          { paddingBottom: insets.bottom + moderateHeightScale(24) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          signedIn && phase !== "loading" ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          ) : undefined
        }
      >
        {showBody ? renderBody(application) : renderState()}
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
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(14),
      gap: moderateHeightScale(12),
    },
    stateContent: {
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(16),
    },
    mainButton: {
      marginTop: moderateHeightScale(6),
    },
  });

/** QA Fix 07: opens only while live affiliate commerce is on. */
export default function AffiliatePromotionScreenGated() {
  const { t } = useTranslation();
  return (
    <AffiliateCommerceGate title={t("afpOkScreenTitle")}>
      <AffiliatePromotionScreen />
    </AffiliateCommerceGate>
  );
}
