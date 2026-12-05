import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import StackHeader from "@/src/components/StackHeader";
import { ClassStateView } from "@/src/components/masterClasses/parts";
import CatalogSearchBox from "@/src/components/marketplace/catalog/CatalogSearchBox";
import {
  AffiliateThumb,
  affiliateErrorMessage,
  formatAffiliateMoney,
  formatPercent,
  useSignedIn,
} from "@/src/components/affiliate/affiliateParts";
import { usePagedList } from "@/src/components/affiliate/usePagedList";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import {
  estimateCommissionPerSale,
  fetchAffiliateProducts,
} from "@/src/services/affiliateService";
import type { AffiliateProduct } from "@/src/types/affiliateProgram";
import AffiliateCommerceGate from "@/src/components/affiliate/AffiliateCommerceGate";

const PER_PAGE = 20;
const SEARCH_DEBOUNCE_MS = 350;
const GUTTER = moderateWidthScale(16);
const GRID_GAP = moderateWidthScale(12);

const productKey = (p: AffiliateProduct) => p.id;

/** A1: listed Marketplace products open to affiliates, with search. */
function AffiliateProductsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - GUTTER * 2 - GRID_GAP) / 2);
  const signedIn = useSignedIn();
  const { showBanner } = useNotificationContext();

  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const next = searchText.trim();
    if (next === search) return;
    const timer = setTimeout(() => setSearch(next), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText, search]);

  const fetchPage = useCallback(
    async (page: number) => {
      const result = await fetchAffiliateProducts({
        search: search || null,
        page,
        perPage: PER_PAGE,
      });
      return {
        items: result.products,
        lastPage: result.pagination.last_page,
        total: result.pagination.total,
      };
    },
    [search],
  );

  const list = usePagedList({
    fetchPage,
    getKey: productKey,
    enabled: signedIn,
    logLabel: "Affiliate products",
    onRefreshError: (err) =>
      showBanner(
        t("afpProductsLoadError"),
        affiliateErrorMessage(err, t("somethingWentWrong")),
        "error",
      ),
  });

  // Opening the apply screen twice from a fast double tap
  const openingRef = useRef(false);
  const openProduct = useCallback(
    (product: AffiliateProduct) => {
      if (openingRef.current) return;
      openingRef.current = true;
      router.push({
        pathname: "/(main)/affiliate/apply",
        params: { productId: String(product.id) },
      } as any);
      setTimeout(() => {
        openingRef.current = false;
      }, 600);
    },
    [router],
  );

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
          title={t("afpProductsLoadError")}
          message={affiliateErrorMessage(list.error, t("somethingWentWrong"))}
          actionLabel={t("retry")}
          actionIcon="refresh"
          onAction={() => void list.reload("initial")}
        />
      );
    }
    if (search) {
      return (
        <ClassStateView
          icon="search-outline"
          title={t("afpProductsNoMatchTitle")}
          message={t("afpProductsNoMatchText")}
          actionLabel={t("afpClearSearch")}
          actionIcon="close"
          onAction={() => {
            setSearchText("");
            setSearch("");
          }}
        />
      );
    }
    return (
      <ClassStateView
        icon="pricetags-outline"
        title={t("afpProductsEmptyTitle")}
        message={t("afpProductsEmptyText")}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StackHeader title={t("afpProductsTitle")} />
      {signedIn ? (
        <View style={styles.searchWrap}>
          <CatalogSearchBox
            value={searchText}
            onChangeText={setSearchText}
            onClear={() => {
              setSearchText("");
              setSearch("");
            }}
          />
          {list.loaded && list.total != null && list.items.length > 0 ? (
            <Text style={styles.count}>
              {t("afpProductsCount", { count: list.total })}
            </Text>
          ) : null}
        </View>
      ) : null}
      <FlatList
        data={list.items}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        columnWrapperStyle={styles.column}
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            width={cardWidth}
            styles={styles}
            theme={theme}
            onPress={() => openProduct(item)}
          />
        )}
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
        keyboardDismissMode="on-drag"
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

function ProductCard({
  product,
  width,
  styles,
  theme,
  onPress,
}: {
  product: AffiliateProduct;
  width: number;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const perSale = estimateCommissionPerSale(product.price, product.commission_percentage);
  const percent = formatPercent(product.commission_percentage);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[styles.card, { width }]}
      accessibilityRole="button"
      accessibilityLabel={[
        product.name,
        product.business?.title,
        formatAffiliateMoney(product.price),
        t("afpEarnPercent", { percent }),
        perSale != null
          ? t("afpPerSale", { amount: formatAffiliateMoney(perSale) })
          : null,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <View>
        <AffiliateThumb
          uri={product.image_url}
          size={width}
          radius={0}
          style={styles.cardImage}
        />
        <View style={styles.earnBadge}>
          <MaterialCommunityIcons
            name="cash-plus"
            size={iconScale(13)}
            color={theme.darkGreen}
          />
          <Text style={styles.earnBadgeText}>{t("afpEarnPercent", { percent })}</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        {product.brand ? (
          <Text style={styles.brand} numberOfLines={1}>
            {product.brand}
          </Text>
        ) : null}
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>
        <Text style={styles.price}>{formatAffiliateMoney(product.price)}</Text>
        {perSale != null ? (
          <Text style={styles.perSale} numberOfLines={1}>
            {t("afpPerSale", { amount: formatAffiliateMoney(perSale) })}
          </Text>
        ) : null}
        {product.business?.title ? (
          <View style={styles.businessRow}>
            <MaterialCommunityIcons
              name="storefront-outline"
              size={iconScale(13)}
              color={theme.lightGreen}
            />
            <Text style={styles.business} numberOfLines={1}>
              {product.business.title}
            </Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    searchWrap: {
      paddingHorizontal: GUTTER,
      paddingTop: moderateHeightScale(12),
      gap: moderateHeightScale(8),
    },
    count: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
    },
    listContent: {
      flexGrow: 1,
      paddingHorizontal: GUTTER,
      paddingTop: moderateHeightScale(12),
      gap: GRID_GAP,
    },
    column: {
      gap: GRID_GAP,
    },
    footerLoader: {
      paddingVertical: moderateHeightScale(16),
    },
    card: {
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      overflow: "hidden",
    },
    cardImage: {
      aspectRatio: 1,
    },
    earnBadge: {
      position: "absolute",
      left: moderateWidthScale(8),
      top: moderateHeightScale(8),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      paddingHorizontal: moderateWidthScale(8),
      paddingVertical: moderateHeightScale(3),
      borderRadius: 999,
      backgroundColor: theme.goldenBuy,
    },
    earnBadgeText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    cardBody: {
      padding: moderateWidthScale(10),
      gap: moderateHeightScale(3),
    },
    brand: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.lightGreen,
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    name: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      minHeight: fontSize.size14 * 2.6,
    },
    price: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      fontVariant: ["tabular-nums"],
    },
    perSale: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.successGreen,
    },
    businessRow: {
      marginTop: moderateHeightScale(2),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
    },
    business: {
      flex: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
  });

/** QA Fix 07: opens only while live affiliate commerce is on. */
export default function AffiliateProductsScreenGated() {
  const { t } = useTranslation();
  return (
    <AffiliateCommerceGate title={t("afpProductsTitle")}>
      <AffiliateProductsScreen />
    </AffiliateCommerceGate>
  );
}
