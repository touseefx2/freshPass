import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import { isRequestCanceled } from "@/src/services/api";
import Logger from "@/src/services/logger";
import { resetToDashboardHome } from "@/src/utils/navigation";
import type { ShopProduct } from "@/src/types/shopProduct";
import type { AffiliateReelPreview } from "@/src/types/affiliateProgram";

type ReelChoice = "pro" | "own";

/**
 * A2 Apply to promote. Product + `affiliatePromotion` come from
 * GET /api/products/{id} (§8.1): commission, the pro's reels for the reuse
 * choice, my_application and can_apply.
 */
export default function AffiliateApplyScreen() {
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
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const requestRef = useRef(0);
  const submittingRef = useRef(false);
  const choiceTouchedRef = useRef(false);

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
  const proReels = promotion?.pro_reels ?? [];

  const submit = useCallback(async () => {
    if (submittingRef.current || !product || !promotion?.can_apply) return;
    const useProReel = choice === "pro" && reelId != null;
    if (choice === "pro" && reelId == null) {
      setSubmitError(t("afpPickReel"));
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await applyToPromoteProduct({
        product_id: Number(product.id),
        ...(useProReel ? { reuse_reel: true, reel_id: reelId ?? undefined } : {}),
      });
      setSuccess(result.message || t("afpApplySentText"));
    } catch (err) {
      Logger.warn("Affiliate apply failed:", err);
      setSubmitError(affiliateErrorMessage(err, t("afpApplyFailed")));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [choice, product, promotion?.can_apply, reelId, t]);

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
              name="send-check-outline"
              size={iconScale(44)}
              color={theme.goldenBuy}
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
            label={t("afpWaitingForPro")}
            tone="pending"
            icon="clock-outline"
            style={styles.successPill}
          />
          <Text style={styles.successNote}>{t("afpApplySentNote")}</Text>
        </ScrollView>
        <FlowFooter
          primary={{
            label: t("afpViewMyPromotions"),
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

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpApplyTitle")} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + moderateHeightScale(28) },
        ]}
        keyboardShouldPersistTaps="handled"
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
        {/* ── Product summary ── */}
        <FlowCard style={styles.summary}>
          <View style={styles.summaryTop}>
            <AffiliateThumb uri={product.imageUri} size={moderateWidthScale(76)} />
            <View style={styles.flex}>
              {product.brand ? (
                <Text style={styles.brand} numberOfLines={1}>
                  {product.brand}
                </Text>
              ) : null}
              <Text style={styles.productName} numberOfLines={2}>
                {product.name}
              </Text>
              {product.seller?.name ? (
                <View style={styles.sellerRow}>
                  <MaterialCommunityIcons
                    name="storefront-outline"
                    size={iconScale(14)}
                    color={theme.lightGreen}
                  />
                  <Text style={styles.seller} numberOfLines={1}>
                    {product.seller.name}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.price}>{formatAffiliateMoney(price)}</Text>
            </View>
          </View>
          {promotion ? (
            <View style={styles.commission}>
              <MaterialCommunityIcons
                name="cash-plus"
                size={iconScale(20)}
                color={theme.goldTextDark}
              />
              <View style={styles.flex}>
                <Text style={styles.commissionTitle}>
                  {t("afpEarnPercent", {
                    percent: formatPercent(promotion.commission_percentage),
                  })}
                </Text>
                {perSale != null ? (
                  <Text style={styles.commissionText}>
                    {t("afpPerSaleToday", { amount: formatAffiliateMoney(perSale) })}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={openProductDetail}
            style={styles.viewProduct}
            accessibilityRole="button"
          >
            <Text style={styles.viewProductText}>{t("afpViewProduct")}</Text>
            <MaterialCommunityIcons
              name="chevron-right"
              size={iconScale(18)}
              color={theme.orangeBrownText}
            />
          </TouchableOpacity>
        </FlowCard>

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
            {/* ── Reel choice (A2 reuse_reel / reel_id) ── */}
            <Text style={styles.sectionTitle} accessibilityRole="header">
              {t("afpReelChoiceTitle")}
            </Text>
            <Text style={styles.sectionText}>{t("afpReelChoiceText")}</Text>

            <ChoiceCard
              selected={choice === "pro"}
              disabled={proReels.length === 0}
              icon="movie-open-play-outline"
              title={t("afpUseProReel")}
              text={
                proReels.length === 0 ? t("afpNoProReels") : t("afpUseProReelText")
              }
              onPress={() => {
                choiceTouchedRef.current = true;
                setChoice("pro");
                setSubmitError(null);
                if (reelId == null) setReelId(proReels[0]?.id ?? null);
              }}
              styles={styles}
              theme={theme}
            />
            {choice === "pro" && proReels.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.reels}
                style={styles.reelsScroll}
              >
                {proReels.map((reel) => (
                  <ReelPick
                    key={reel.id}
                    reel={reel}
                    selected={reel.id === reelId}
                    onSelect={() => {
                      choiceTouchedRef.current = true;
                      setReelId(reel.id);
                      setSubmitError(null);
                    }}
                    onWatch={() => openReel(reel.id)}
                    styles={styles}
                    theme={theme}
                  />
                ))}
              </ScrollView>
            ) : null}

            <ChoiceCard
              selected={choice === "own"}
              icon="video-plus-outline"
              title={t("afpCreateOwnReel")}
              text={t("afpCreateOwnReelText")}
              onPress={() => {
                choiceTouchedRef.current = true;
                setChoice("own");
                setSubmitError(null);
              }}
              styles={styles}
              theme={theme}
            />

            <InfoNote
              icon="verified-user"
              text={t("afpApplyNote")}
              style={styles.block}
            />

            {submitError ? (
              <InfoNote
                tone="error"
                icon="error-outline"
                text={submitError}
                style={styles.block}
              />
            ) : null}

            <FlowButton
              label={t("afpSendRequest")}
              icon="send"
              loading={submitting}
              disabled={submitting || (choice === "pro" && reelId == null)}
              onPress={() => void submit()}
              style={styles.submit}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

function ChoiceCard({
  selected,
  disabled = false,
  icon,
  title,
  text,
  onPress,
  styles,
  theme,
}: {
  selected: boolean;
  disabled?: boolean;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"];
  title: string;
  text: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.choice,
        selected && !disabled && styles.choiceSelected,
        disabled && styles.choiceDisabled,
      ]}
      accessibilityRole="radio"
      accessibilityState={{ selected: selected && !disabled, disabled }}
      accessibilityLabel={`${title}, ${text}`}
    >
      <View style={[styles.choiceIcon, selected && !disabled && styles.choiceIconSelected]}>
        <MaterialCommunityIcons
          name={icon}
          size={iconScale(22)}
          color={selected && !disabled ? theme.goldenBuy : theme.buttonBack}
        />
      </View>
      <View style={styles.flex}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceText}>{text}</Text>
      </View>
      <MaterialCommunityIcons
        name={selected && !disabled ? "radiobox-marked" : "radiobox-blank"}
        size={iconScale(22)}
        color={selected && !disabled ? theme.darkGreen : theme.lightGreen}
      />
    </TouchableOpacity>
  );
}

function ReelPick({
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
  return (
    <View style={styles.reelItem}>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onSelect}
        style={[styles.reelThumbWrap, selected && styles.reelThumbSelected]}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={reel.caption || t("afpProReel")}
      >
        <AffiliateThumb
          uri={reel.thumbnail_url}
          size={moderateWidthScale(96)}
          radius={moderateWidthScale(10)}
          icon="movie-open-outline"
          style={styles.reelThumb}
        />
        {selected ? (
          <View style={styles.reelCheck}>
            <MaterialCommunityIcons name="check" size={iconScale(14)} color={theme.white} />
          </View>
        ) : null}
      </TouchableOpacity>
      {reel.caption ? (
        <Text style={styles.reelCaption} numberOfLines={2}>
          {reel.caption}
        </Text>
      ) : null}
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={onWatch}
        style={styles.watch}
        accessibilityRole="button"
        accessibilityLabel={t("afpWatchReel")}
      >
        <MaterialCommunityIcons
          name="play-circle-outline"
          size={iconScale(16)}
          color={theme.orangeBrownText}
        />
        <Text style={styles.watchText}>{t("afpWatchReel")}</Text>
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
    summary: {
      padding: moderateWidthScale(14),
      borderRadius: moderateWidthScale(18),
      gap: moderateHeightScale(12),
    },
    summaryTop: {
      flexDirection: "row",
      gap: moderateWidthScale(12),
    },
    brand: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    productName: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sellerRow: {
      marginTop: moderateHeightScale(2),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
    },
    seller: {
      flex: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    price: {
      marginTop: moderateHeightScale(4),
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    commission: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      backgroundColor: theme.tileGoldCream,
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.goldBorder,
      padding: moderateWidthScale(12),
    },
    commissionTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.goldTextDark,
    },
    commissionText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    viewProduct: {
      minHeight: heightScale(44),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(2),
    },
    viewProductText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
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
      marginTop: moderateHeightScale(24),
      fontSize: fontSize.size17,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    sectionText: {
      marginTop: moderateHeightScale(4),
      marginBottom: moderateHeightScale(12),
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    choice: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(72),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1.5,
      borderColor: theme.borderNormal,
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(12),
      marginBottom: moderateHeightScale(10),
    },
    choiceSelected: {
      borderColor: theme.darkGreen,
      backgroundColor: theme.mintTint,
    },
    choiceDisabled: {
      opacity: 0.55,
    },
    choiceIcon: {
      width: moderateWidthScale(42),
      height: moderateWidthScale(42),
      borderRadius: moderateWidthScale(21),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen07,
    },
    choiceIconSelected: {
      backgroundColor: theme.darkGreen,
    },
    choiceTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    choiceText: {
      marginTop: moderateHeightScale(2),
      fontSize: fontSize.size12,
      lineHeight: fontSize.size12 * 1.4,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    reelsScroll: {
      flexGrow: 0,
      marginBottom: moderateHeightScale(12),
    },
    reels: {
      gap: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(2),
    },
    reelItem: {
      width: moderateWidthScale(104),
      gap: moderateHeightScale(4),
    },
    reelThumbWrap: {
      borderRadius: moderateWidthScale(13),
      borderWidth: 3,
      borderColor: "transparent",
      alignSelf: "flex-start",
    },
    reelThumbSelected: {
      borderColor: theme.orangeBrown,
    },
    reelThumb: {
      height: moderateWidthScale(130),
    },
    reelCheck: {
      position: "absolute",
      right: moderateWidthScale(6),
      top: moderateWidthScale(6),
      width: moderateWidthScale(22),
      height: moderateWidthScale(22),
      borderRadius: moderateWidthScale(11),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.orangeBrown,
    },
    reelCaption: {
      fontSize: fontSize.size11,
      lineHeight: fontSize.size11 * 1.35,
      fontFamily: fonts.fontRegular,
      color: theme.textMuted,
    },
    watch: {
      minHeight: heightScale(44),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
    },
    watchText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrownText,
    },
    submit: {
      marginTop: moderateHeightScale(20),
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
      backgroundColor: theme.darkGreen,
      borderWidth: 2,
      borderColor: theme.goldBorder,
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
