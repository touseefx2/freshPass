import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  I18nManager,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import FlowButton from "@/src/components/reelFlow/flowButton";
import FlowFooter from "@/src/components/reelFlow/flowFooter";
import { FlowCard, InfoNote } from "@/src/components/reelFlow/flowParts";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import { StatusPill } from "@/src/components/ambassador/parts";
import { GreenActionButton } from "@/src/components/ambassador/shareReelParts";
import {
  AffiliateThumb,
  affiliateErrorMessage,
  applicationIcon,
  applicationTone,
  errorStatus,
  formatAffiliateMoney,
  formatPercent,
  useSignedIn,
} from "@/src/components/affiliate/affiliateParts";
import { fetchProduct } from "@/src/services/productService";
import {
  applyToPromoteProduct,
  estimateCommissionPerSale,
} from "@/src/services/affiliateService";
import { getApiFieldError } from "@/src/services/afterVisitService";
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { resetToDashboardHome } from "@/src/utils/navigation";
import type { ShopProduct } from "@/src/types/shopProduct";
import type { AffiliateReelPreview } from "@/src/types/affiliateProgram";
import AffiliateCommerceGate from "@/src/components/affiliate/AffiliateCommerceGate";

type ReelChoice = "pro" | "own";

/** Promotion plan box limit (client sample: 0 / 300) */
const PLAN_MAX = 300;

/**
 * A2 Apply to promote. Product + `affiliatePromotion` come from
 * GET /api/products/{id} (§8.1): commission, the pro's reels for the reuse
 * choice, my_application and can_apply. The member writes a promotion plan
 * (required here) and picks the pro's reel or their own.
 */
function AffiliateApplyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const signedIn = useSignedIn();
  const { productId } = useLocalSearchParams<{ productId?: string }>();

  const [product, setProduct] = useState<ShopProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [choice, setChoice] = useState<ReelChoice>("own");
  const [reelId, setReelId] = useState<number | null>(null);
  const [plan, setPlan] = useState("");
  const [planError, setPlanError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const requestRef = useRef(0);
  const submittingRef = useRef(false);
  const choiceTouchedRef = useRef(false);
  const planInputRef = useRef<TextInput>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh") => {
      if (!signedIn || !productId) {
        setLoading(false);
        return;
      }
      const request = ++requestRef.current;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const fresh = await fetchProduct(productId);
        if (request !== requestRef.current) return;
        setProduct(fresh);
        setNotFound(false);
        // Default: the pro's first reel when there is one, until the
        // member picks something themselves
        const reels = fresh.affiliatePromotion?.pro_reels ?? [];
        if (!choiceTouchedRef.current) {
          setChoice(reels.length > 0 ? "pro" : "own");
          setReelId(reels[0]?.id ?? null);
        } else {
          setReelId((prev) =>
            prev != null && reels.some((r) => r.id === prev) ? prev : reels[0]?.id ?? null,
          );
          if (reels.length === 0) setChoice("own");
        }
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        Logger.error("Affiliate apply: product failed:", err);
        if (errorStatus(err) === 404) setNotFound(true);
        else setLoadError(affiliateErrorMessage(err, t("afpProductLoadError")));
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [productId, signedIn, t],
  );

  useEffect(() => {
    void load("initial");
  }, [load]);

  const promotion = product?.affiliatePromotion ?? null;
  const proReels = useMemo(() => promotion?.pro_reels ?? [], [promotion]);

  const submit = useCallback(async () => {
    if (submittingRef.current || !product || !promotion?.can_apply) return;
    const trimmedPlan = plan.trim();
    if (!trimmedPlan) {
      setPlanError(t("afpApPlanRequired"));
      planInputRef.current?.focus();
      return;
    }
    const useProReel = choice === "pro" && reelId != null;
    if (choice === "pro" && reelId == null) {
      setSubmitError(t("afpPickReel"));
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    setPlanError(null);
    try {
      const result = await applyToPromoteProduct({
        product_id: Number(product.id),
        promotion_plan: trimmedPlan,
        ...(useProReel ? { reuse_reel: true, reel_id: reelId ?? undefined } : {}),
      });
      setSuccess(result.message || t("afpApplySentText"));
    } catch (err) {
      Logger.warn("Affiliate apply failed:", err);
      const fieldError = getApiFieldError(err, "promotion_plan");
      if (fieldError) {
        setPlanError(fieldError);
      } else {
        setSubmitError(affiliateErrorMessage(err, t("afpApplyFailed")));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [choice, plan, product, promotion?.can_apply, reelId, t]);

  const openReel = useCallback(
    (id: number) => {
      router.push({
        pathname: "/(main)/reelsFeed",
        params: { first_reel_id: String(id) },
      } as any);
    },
    [router],
  );

  const openProductDetail = useCallback(() => {
    if (!productId) return;
    router.push({
      pathname: "/(main)/marketplace/product",
      params: { productId: String(productId) },
    } as any);
  }, [productId, router]);

  const goPromotions = useCallback(
    (status?: string) => {
      // Back to a Promotions screen already in the stack (it reloads on the
      // "applied" signal); otherwise replace this screen with it
      router.dismissTo({
        pathname: "/(main)/affiliate/promotions",
        params: status ? { status } : {},
      } as any);
    },
    [router],
  );

  const pickPro = useCallback(
    (id?: number) => {
      choiceTouchedRef.current = true;
      setChoice("pro");
      setSubmitError(null);
      if (id != null) setReelId(id);
      else if (reelId == null) setReelId(proReels[0]?.id ?? null);
    },
    [proReels, reelId],
  );

  const pickOwn = useCallback(() => {
    choiceTouchedRef.current = true;
    setChoice("own");
    setSubmitError(null);
  }, []);

  // ── Success ──
  if (success) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("afpApplyTitle")} />
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.successScroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.halo}>
            <MaterialCommunityIcons
              name="check"
              size={iconScale(48)}
              color={theme.white}
            />
          </View>
          <Text
            style={styles.successTitle}
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
          >
            {t("afpApplySentTitle")}
          </Text>
          <Text style={styles.successBody}>{success}</Text>
          <StatusPill
            label={t("afpApPendingApproval")}
            tone="pending"
            icon="clock-outline"
            style={styles.successPill}
          />
          <Text style={styles.successNote}>{t("afpApplySentNote")}</Text>
        </ScrollView>
        <FlowFooter
          primary={{
            label: t("afpApViewApplications"),
            onPress: () => goPromotions("pending"),
          }}
          secondary={{
            label: t("goToHome"),
            icon: "home",
            onPress: resetToDashboardHome,
          }}
        />
      </View>
    );
  }

  // ── States ──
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
    if (loading && !product) return <ClassStateView loading message={t("loading")} />;
    if (notFound || !productId) {
      return (
        <ClassStateView
          icon="cube-outline"
          title={t("afpProductGoneTitle")}
          message={t("afpProductGoneText")}
        />
      );
    }
    if (loadError || !product) {
      return (
        <ClassStateView
          icon="cloud-offline-outline"
          title={t("afpProductLoadError")}
          message={loadError ?? undefined}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void load("initial")}
        />
      );
    }
    return null;
  };

  const state = renderState();
  if (state || !product) {
    return (
      <View style={styles.container}>
        <StackHeader title={t("afpApplyTitle")} />
        {state}
      </View>
    );
  }

  const price = product.price ?? product.sellingPrice;
  const perSale =
    promotion?.commission_per_sale ??
    estimateCommissionPerSale(price, promotion?.commission_percentage);
  const myApplication = promotion?.my_application ?? null;
  const percentText = promotion ? formatPercent(promotion.commission_percentage) : "";
  const nextSteps = promotion
    ? [
        t("afpApNextStep1"),
        t("afpApNextStep2"),
        t("afpApNextStep3"),
        perSale != null
          ? t("afpApNextStep4", {
              percent: percentText,
              amount: formatAffiliateMoney(perSale),
            })
          : t("afpApNextStep4NoAmount", { percent: percentText }),
      ]
    : [];

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpApplyTitle")} />
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        bottomOffset={moderateHeightScale(24)}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("refresh")}
            tintColor={theme.darkGreen}
            colors={[theme.darkGreen]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* ── Page title ── */}
        <View style={styles.pageHead}>
          <MaterialCommunityIcons
            name="bullhorn-outline"
            size={iconScale(44)}
            color={theme.goldBorder}
            style={styles.pageHeadIcon}
          />
          <View style={styles.flex}>
            <Text style={styles.pageTitle} accessibilityRole="header">
              {t("afpApplyTitle")}
            </Text>
            <Text style={styles.pageSub}>{t("afpApSub")}</Text>
          </View>
        </View>

        {/* ── Product summary (tap → product page) ── */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={openProductDetail}
          style={styles.summary}
          accessibilityRole="button"
          accessibilityHint={t("afpViewProduct")}
        >
          <AffiliateThumb
            uri={product.imageUri}
            size={moderateWidthScale(76)}
            radius={moderateWidthScale(12)}
          />
          <View style={styles.flex}>
            <Text style={styles.productName} numberOfLines={2}>
              {product.name}
            </Text>
            {product.seller?.name ? (
              <Text style={styles.seller} numberOfLines={1}>
                {t("mpPdBySeller", { name: product.seller.name })}
              </Text>
            ) : null}
            <Text style={styles.price}>{formatAffiliateMoney(price)}</Text>
          </View>
          {promotion ? (
            <View style={styles.commissionBox}>
              <Text
                style={styles.commissionValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t("afpProRateValue", { rate: percentText })}
              </Text>
              <Text
                style={styles.commissionLabel}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t("afpApCommission")}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        {!promotion ? (
          <InfoNote
            tone="warm"
            icon="block"
            title={t("afpNotOpenTitle")}
            text={t("afpNotOpenText")}
            style={styles.block}
          />
        ) : !promotion.can_apply ? (
          <>
            {myApplication ? (
              <FlowCard style={[styles.block, styles.myApp]}>
                <Text style={styles.myAppTitle}>{t("afpYourRequest")}</Text>
                <StatusPill
                  label={myApplication.status_label}
                  tone={applicationTone(myApplication.status)}
                  icon={applicationIcon(myApplication.status)}
                />
                <FlowButton
                  compact
                  variant="outline"
                  label={t("afpViewMyPromotions")}
                  onPress={() => goPromotions(myApplication.status)}
                  style={styles.myAppButton}
                />
              </FlowCard>
            ) : (
              <InfoNote
                tone="warm"
                icon="info-outline"
                title={t("afpCantApplyTitle")}
                text={t("afpCantApplyText")}
                style={styles.block}
              />
            )}
          </>
        ) : (
          <>
            {/* ── Your Promotion Plan ── */}
            <Text style={styles.sectionTitle} accessibilityRole="header">
              {t("afpApPlanSection")}
            </Text>

            <View style={styles.card}>
              <View style={styles.planHead}>
                <View style={styles.planHeadIcon}>
                  <MaterialCommunityIcons
                    name="movie-open-play-outline"
                    size={iconScale(18)}
                    color={theme.marketGreen}
                  />
                </View>
                <Text style={styles.planHeadText}>{t("afpApPlanQuestion")}</Text>
              </View>
              <TouchableWithoutFeedback
                accessible={false}
                focusable={false}
                onPress={() => planInputRef.current?.focus()}
              >
                <View style={[styles.planBox, !!planError && styles.planBoxError]}>
                  <TextInput
                    ref={planInputRef}
                    value={plan}
                    onChangeText={(text) => {
                      setPlan(text);
                      if (planError) setPlanError(null);
                    }}
                    placeholder={t("afpApPlanPlaceholder")}
                    placeholderTextColor={theme.textMuted}
                    maxLength={PLAN_MAX}
                    multiline
                    textAlignVertical="top"
                    accessibilityLabel={t("afpApPlanQuestion")}
                    accessibilityHint={t("afpApPlanPlaceholder")}
                    style={styles.planInput}
                  />
                  <Text style={styles.planCounter}>
                    {plan.length} / {PLAN_MAX}
                  </Text>
                </View>
              </TouchableWithoutFeedback>
              {planError ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {planError}
                </Text>
              ) : null}
            </View>

            {/* ── Reel choice (A2 reuse_reel / reel_id) ── */}
            {proReels.length > 0 ? (
              <View
                style={[styles.card, styles.choiceCard, choice === "pro" && styles.choiceOn]}
              >
                <ChoiceRow
                  selected={choice === "pro"}
                  title={t("afpApUseProReel")}
                  text={t("afpApUseProReelText")}
                  onPress={() => pickPro()}
                  styles={styles}
                  theme={theme}
                />
                {proReels.map((reel) => (
                  <ReelRow
                    key={reel.id}
                    reel={reel}
                    selected={choice === "pro" && reel.id === reelId}
                    onSelect={() => pickPro(reel.id)}
                    onWatch={() => openReel(reel.id)}
                    styles={styles}
                    theme={theme}
                  />
                ))}
              </View>
            ) : null}

            <View
              style={[styles.card, styles.choiceCard, choice === "own" && styles.choiceOn]}
            >
              <ChoiceRow
                selected={choice === "own"}
                title={t("afpApOwnReel")}
                text={t("afpApOwnReelText")}
                onPress={pickOwn}
                styles={styles}
                theme={theme}
              />
            </View>

            {/* ── What happens next? ── */}
            <View style={styles.nextCard}>
              <View style={styles.nextHead}>
                <MaterialCommunityIcons
                  name="information-outline"
                  size={iconScale(22)}
                  color={theme.darkGreen}
                />
                <Text style={styles.nextTitle} accessibilityRole="header">
                  {t("afpApNextTitle")}
                </Text>
              </View>
              {nextSteps.map((step, index) => (
                <View key={index} style={styles.nextRow}>
                  <View style={styles.nextNum}>
                    <Text style={styles.nextNumText}>{index + 1}</Text>
                  </View>
                  <Text style={styles.nextText}>{step}</Text>
                </View>
              ))}
            </View>

            {submitError ? (
              <InfoNote
                tone="error"
                icon="error-outline"
                text={submitError}
                style={styles.block}
              />
            ) : null}

            <GreenActionButton
              label={t("rankSubmitApplication")}
              icon="send-outline"
              loading={submitting}
              disabled={choice === "pro" && reelId == null}
              onPress={() => void submit()}
              style={styles.submit}
            />
            <FlowButton
              variant="outline"
              label={t("cancel")}
              disabled={submitting}
              onPress={() => router.back()}
              style={styles.cancel}
            />
          </>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

function ChoiceRow({
  selected,
  title,
  text,
  onPress,
  styles,
  theme,
}: {
  selected: boolean;
  title: string;
  text: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={styles.choiceRow}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}, ${text}`}
    >
      <MaterialCommunityIcons
        name={selected ? "checkbox-marked" : "checkbox-blank-outline"}
        size={iconScale(24)}
        color={selected ? theme.marketGreen : theme.lightGreen}
      />
      <View style={styles.flex}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceText}>{text}</Text>
      </View>
    </TouchableOpacity>
  );
}

function ReelRow({
  reel,
  selected,
  onSelect,
  onWatch,
  styles,
  theme,
}: {
  reel: AffiliateReelPreview;
  selected: boolean;
  onSelect: () => void;
  onWatch: () => void;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const title = reel.caption?.trim() || t("afpApReelFallback");
  return (
    <View style={styles.reelRow}>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onWatch}
        accessibilityRole="button"
        accessibilityLabel={t("afpProWatchReel")}
        accessibilityHint={title}
      >
        <AffiliateThumb
          uri={reel.thumbnail_url}
          size={moderateWidthScale(64)}
          radius={moderateWidthScale(10)}
          icon="movie-open-outline"
        />
        <View style={styles.playOverlay} pointerEvents="none">
          <View style={styles.playCircle}>
            <MaterialCommunityIcons name="play" size={iconScale(18)} color={theme.white} />
          </View>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onSelect}
        style={styles.reelPick}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={title}
      >
        <Text style={styles.reelTitle} numberOfLines={2}>
          {title}
        </Text>
        <MaterialCommunityIcons
          name={selected ? "check-circle" : "checkbox-blank-circle-outline"}
          size={iconScale(24)}
          color={selected ? theme.successGreen : theme.lightGreen}
        />
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    flex: { flex: 1 },
    content: {
      paddingHorizontal: moderateWidthScale(16),
      paddingTop: moderateHeightScale(16),
    },
    block: {
      marginTop: moderateHeightScale(14),
    },
    pageHead: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(12),
      marginBottom: moderateHeightScale(16),
    },
    pageHeadIcon: {
      marginTop: moderateHeightScale(2),
      transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }],
    },
    pageTitle: {
      fontSize: fontSize.size24,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    pageSub: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    summary: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderLight,
      padding: moderateWidthScale(12),
      shadowColor: theme.darkGreen,
      shadowOffset: { width: 0, height: moderateHeightScale(3) },
      shadowOpacity: 0.07,
      shadowRadius: moderateWidthScale(8),
      elevation: 2,
    },
    productName: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    seller: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    price: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    commissionBox: {
      minWidth: moderateWidthScale(82),
      maxWidth: moderateWidthScale(104),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.tileGoldCream,
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(10),
    },
    commissionValue: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
      fontVariant: ["tabular-nums"],
    },
    commissionLabel: {
      marginTop: moderateHeightScale(1),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.goldTextDark,
    },
    myApp: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(16),
      gap: moderateHeightScale(10),
    },
    myAppTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    myAppButton: {
      marginTop: moderateHeightScale(4),
    },
    sectionTitle: {
      marginTop: moderateHeightScale(22),
      marginBottom: moderateHeightScale(10),
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    card: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderLight,
      padding: moderateWidthScale(12),
      marginBottom: moderateHeightScale(12),
    },
    planHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      marginBottom: moderateHeightScale(10),
    },
    planHeadIcon: {
      width: moderateWidthScale(32),
      height: moderateWidthScale(32),
      borderRadius: moderateWidthScale(8),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
    },
    planHeadText: {
      flex: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    planBox: {
      borderWidth: 1,
      borderColor: theme.borderNormal,
      borderRadius: moderateWidthScale(10),
      paddingHorizontal: moderateWidthScale(12),
      paddingTop: moderateHeightScale(10),
      paddingBottom: moderateHeightScale(8),
      backgroundColor: theme.white,
    },
    planBoxError: {
      borderColor: theme.red,
    },
    planInput: {
      minHeight: heightScale(72),
      padding: 0,
      fontSize: fontSize.size14,
      lineHeight: fontSize.size14 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    planCounter: {
      alignSelf: "flex-end",
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      fontVariant: ["tabular-nums"],
    },
    errorText: {
      marginTop: moderateHeightScale(6),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontMedium,
      color: theme.red,
    },
    choiceCard: {
      paddingVertical: moderateHeightScale(4),
    },
    choiceOn: {
      borderColor: theme.marketGreen,
    },
    choiceRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(10),
      minHeight: heightScale(44),
      paddingVertical: moderateHeightScale(8),
    },
    choiceTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    choiceText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    reelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      marginStart: moderateWidthScale(34),
      paddingVertical: moderateHeightScale(8),
    },
    playOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      justifyContent: "center",
    },
    playCircle: {
      width: moderateWidthScale(30),
      height: moderateWidthScale(30),
      borderRadius: moderateWidthScale(15),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.darkGreenDeep,
      opacity: 0.85,
    },
    reelPick: {
      flex: 1,
      minHeight: heightScale(44),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    reelTitle: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.35,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    nextCard: {
      marginTop: moderateHeightScale(8),
      backgroundColor: theme.mintTint,
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.mintTintStrong,
      padding: moderateWidthScale(14),
      gap: moderateHeightScale(10),
    },
    nextHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    nextTitle: {
      flex: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    nextRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: moderateWidthScale(10),
    },
    nextNum: {
      width: moderateWidthScale(22),
      height: moderateWidthScale(22),
      borderRadius: moderateWidthScale(11),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.marketGreen,
    },
    nextNumText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    nextText: {
      flex: 1,
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
    },
    submit: {
      marginTop: moderateHeightScale(20),
    },
    cancel: {
      marginTop: moderateHeightScale(12),
    },
    successScroll: {
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(28),
      paddingVertical: moderateHeightScale(32),
    },
    halo: {
      width: moderateWidthScale(96),
      height: moderateWidthScale(96),
      borderRadius: moderateWidthScale(48),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.marketGreen,
      borderWidth: 4,
      borderColor: theme.mintTintStrong,
      marginBottom: moderateHeightScale(20),
    },
    successTitle: {
      fontSize: fontSize.size22,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    successBody: {
      marginTop: moderateHeightScale(8),
      fontSize: fontSize.size15,
      lineHeight: fontSize.size15 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
      textAlign: "center",
    },
    successPill: {
      alignSelf: "center",
      marginTop: moderateHeightScale(16),
    },
    successNote: {
      marginTop: moderateHeightScale(12),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
    },
  });

/** QA Fix 07: opens only while live affiliate commerce is on. */
export default function AffiliateApplyScreenGated() {
  const { t } = useTranslation();
  return (
    <AffiliateCommerceGate title={t("afpApplyTitle")}>
      <AffiliateApplyScreen />
    </AffiliateCommerceGate>
  );
}
