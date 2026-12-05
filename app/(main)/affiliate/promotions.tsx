import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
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
import { AffiliateSectionTabs } from "@/src/components/affiliate/trackingParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { SegmentTabs } from "@/src/components/ambassador/parts";
import PromotionCard from "@/src/components/affiliate/PromotionCard";
import {
  APPLICATION_TAB_KEYS,
  affiliateErrorMessage,
  applicationTabLabel,
  useSignedIn,
  type ApplicationTabKey,
} from "@/src/components/affiliate/affiliateParts";
import { usePagedList } from "@/src/components/affiliate/usePagedList";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  fetchAffiliateApplications,
  subscribeToAffiliateSignals,
} from "@/src/services/affiliateService";
import type { AffiliateApplication } from "@/src/types/affiliateProgram";
import AffiliateCommerceGate from "@/src/components/affiliate/AffiliateCommerceGate";

const PER_PAGE = 20;

const applicationKey = (a: AffiliateApplication) => a.id;

function toTab(value: string | undefined): ApplicationTabKey {
  return (APPLICATION_TAB_KEYS as readonly string[]).includes(value ?? "")
    ? (value as ApplicationTabKey)
    : "all";
}

/** A3: my affiliate requests and tracking links, by status. */
function AffiliatePromotionsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const signedIn = useSignedIn();
  const { showBanner } = useNotificationContext();
  const params = useLocalSearchParams<{ status?: string }>();

  const [tab, setTab] = useState<ApplicationTabKey>(() => toTab(params.status));

  // A push / link can open this screen again with another status
  useEffect(() => {
    if (params.status) setTab(toTab(params.status));
  }, [params.status]);

  const fetchPage = useCallback(
    async (page: number) => {
      const result = await fetchAffiliateApplications({
        status: tab === "all" ? undefined : tab,
        page,
        perPage: PER_PAGE,
      });
      return {
        items: result.applications,
        lastPage: result.pagination.last_page,
        total: result.pagination.total,
      };
    },
    [tab],
  );

  const list = usePagedList({
    fetchPage,
    getKey: applicationKey,
    enabled: signedIn,
    logLabel: "Affiliate applications",
    onRefreshError: (err) =>
      showBanner(
        t("afpPromotionsLoadError"),
        affiliateErrorMessage(err, t("somethingWentWrong")),
        "error",
      ),
  });

  const reloadRef = useRef(list.reload);
  reloadRef.current = list.reload;
  useEffect(
    () =>
      subscribeToAffiliateSignals((signal) => {
        if (signal === "applied" || signal === "applicationReviewed") {
          void reloadRef.current("quiet");
        }
      }),
    [],
  );

  // One push per tap (fast double taps)
  const navigatingRef = useRef(false);
  const openPostReel = useCallback(
    (application: AffiliateApplication, reuse: boolean) => {
      if (navigatingRef.current) return;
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
    [router],
  );

  const tabs = APPLICATION_TAB_KEYS.map((key) => ({
    key,
    label: applicationTabLabel(key),
  }));

  const renderEmpty = () => {
    if (!signedIn) {
      return (
        <ClassStateView
          icon="lock-closed-outline"
          title={t("afpSignInTitle")}
          message={t("afpSignInText")}
        />
      );
    }
    if (list.loading && !list.loaded) {
      return <ClassStateView loading message={t("loading")} />;
    }
    if (list.error) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("afpPromotionsLoadError")}
          message={affiliateErrorMessage(list.error, t("somethingWentWrong"))}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void list.reload("initial")}
        />
      );
    }
    return (
      <ClassStateView
        icon="link-outline"
        title={tab === "all" ? t("afpPromotionsEmptyTitle") : t("afpPromotionsEmptyTabTitle")}
        message={t("afpPromotionsEmptyText")}
        actionLabel={t("afpBrowseProducts")}
        actionIcon="search"
        onAction={() => router.push("/(main)/affiliate/products" as any)}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpPromotionsTitle")} />
      {signedIn ? (
        <AffiliateSectionTabs active="history" style={styles.sectionTabs} />
      ) : null}
      {signedIn ? (
        <SegmentTabs
          tabs={tabs}
          value={tab}
          onChange={setTab}
          scrollable
          style={styles.tabs}
        />
      ) : null}
      <FlatList
        data={list.items}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <PromotionCard
            application={item}
            // Approved: open its Tracking Link screen (sample p36 chevron)
            onPress={
              item.status === "approved"
                ? (app) =>
                    router.push({
                      pathname: "/(main)/affiliate/promotion",
                      params: { applicationId: String(app.id) },
                    } as any)
                : undefined
            }
            onCreateReel={(app) => openPostReel(app, false)}
            onUseProReel={(app) => openPostReel(app, true)}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={
          list.loadingMore ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color={theme.darkGreen} />
            </View>
          ) : null
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + moderateHeightScale(24) },
        ]}
        onEndReached={() => void list.loadMore()}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          signedIn ? (
            <RefreshControl
              refreshing={list.refreshing}
              onRefresh={() => void list.reload("refresh")}
              tintColor={theme.darkGreen}
              colors={[theme.darkGreen]}
            />
          ) : undefined
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    sectionTabs: {
      marginTop: moderateHeightScale(12),
      marginHorizontal: moderateWidthScale(16),
    },
    tabs: {
      marginTop: moderateHeightScale(12),
      marginHorizontal: moderateWidthScale(16),
    },
    listContent: {
      flexGrow: 1,
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(14),
    },
    separator: {
      height: moderateHeightScale(12),
    },
    footerLoader: {
      paddingVertical: moderateHeightScale(16),
    },
  });

/** QA Fix 07: opens only while live affiliate commerce is on. */
export default function AffiliatePromotionsScreenGated() {
  const { t } = useTranslation();
  return (
    <AffiliateCommerceGate title={t("afpPromotionsTitle")}>
      <AffiliatePromotionsScreen />
    </AffiliateCommerceGate>
  );
}
