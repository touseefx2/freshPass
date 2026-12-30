import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Dimensions,
  Easing,
  FlatList,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  Pressable,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewToken,
  type AppStateStatus,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import AppImage from "@/src/components/AppImage";
import { MaterialIcons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { resetToDashboardHome } from "@/src/utils/navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVideoPlayer, VideoView } from "expo-video";
import { useTranslation } from "react-i18next";
import * as SystemUI from "expo-system-ui";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { LeafLogo } from "@/assets/icons";
import { formatShopPrice } from "@/src/constants/demoShopProduct";
import {
  getUnitPrice,
  normalizeShopProduct,
} from "@/src/utils/shopProductHelpers";
import { setShopProduct } from "@/src/state/slices/shopCartSlice";
import { reportAffiliateClick } from "@/src/services/affiliateService";
import { savePendingAffiliateCode } from "@/src/services/pendingAffiliateLink";
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
} from "@/src/theme/dimensions";
import {
  setGuestModeModalVisible,
  setHasSeenReelsSwipeGuide,
  setTryOnPurchaseSuccessSource,
} from "@/src/state/slices/generalSlice";
import { useNotificationContext } from "@/src/contexts/NotificationContext";
import Logger from "@/src/services/logger";
import {
  fetchFreshyFeed,
  fetchReelFeed,
  fetchReelLook,
  fetchReelSections,
  FRESHY_SECTION_ID,
  getMyReel,
  getPublicReel,
  isFreshySection,
  likeReel,
  listMyReels,
  publishReel,
  recordReelView,
  recordReelWatch,
  reportCategoryDwell,
  REELS_MINE_PER_PAGE,
  saveReel,
  shareReel,
  startReelTryOn,
  unlikeReel,
  unsaveReel,
} from "@/src/services/reelsService";
import { followBusiness, unfollowBusiness } from "@/src/services/followService";
import ReelCommentsSheet from "@/src/components/reelCommentsSheet";
import TextWithEmoji from "@/src/components/textWithEmoji";
import VerifiedTick from "@/src/components/freshy/VerifiedTick";
import ReelsSwipeGuide from "@/src/components/reelsSwipeGuide";
import ReelsFeedSkeleton from "@/src/components/reelsFeedSkeleton";
import { useDeleteReel } from "@/src/hooks/useDeleteReel";
import ReelReportSheet, {
  type ReportTarget,
} from "@/src/components/reelReportSheet";
import ReelOptionsMenu from "@/src/components/reelOptionsMenu";
import ReelWantLookSheet from "@/src/components/reelWantLookSheet";
import ImagePickerModal from "@/src/components/imagePickerModal";
import HairPipelineProcessingModal, {
  INITIAL_HAIR_PIPELINE_STATE,
  type HairPipelineModalState,
} from "@/src/components/HairPipelineProcessingModal";
import { canChangeReel } from "@/src/types/reels";
import type {
  FeedReel,
  OwnerReel,
  ReelCategoryCard,
  ReelLookResponse,
} from "@/src/types/reels";
import { resolveApiImageUrl } from "@/src/utils/media";
import { isReelClassOpen } from "@/src/utils/masterClassHelpers";
import {
  normalizeReelRetailerProduct,
  ownerReelRetailerProduct,
} from "@/src/services/shopEarnService";
import { shopEarnMoney } from "@/src/components/shopEarn/shopEarnParts";
import { subscribeToClassUnavailable } from "@/src/services/masterClassService";
import {
  clearPendingReelTryOn,
  pollReelTryOnJob,
  savePendingReelTryOn,
} from "@/src/utils/reelTryOnPoll";
import { ApiService } from "@/src/services/api";
import { businessEndpoints, userEndpoints } from "@/src/services/endpoints";
import { setUserDetails } from "@/src/state/slices/userSlice";
import { createShareLink } from "@/src/services/shareLinkService";
import { rtlMirror } from "@/src/constant/rtl";
import {
  loadChallengeFeed,
  loadMoreChallengeReels,
  votingOpensDay,
  type ChallengeFeed,
} from "@/src/services/challengeFeed";
import {
  voteForEntry,
} from "@/src/services/challengeService";

const { width: SCREEN_WIDTH, height: WINDOW_HEIGHT } = Dimensions.get("window");

/** Fallback only — the server sends `share_url` on every feed item. */
const REEL_SHARE_BASE_URL = "https://getfreshpass.com/r";
/** How long Share waits for a trackable link before using the plain one. */
const SHARE_LINK_WAIT_MS = 6000;

/** Top-bar round icon button (back / more) — the tab row leaves room for one each side. */
const TOP_ICON_SIZE = moderateWidthScale(36);
/** Free space each side of a floating tab row: bar padding + icon + gap. */
// Matches the reel row: topBar padding + back icon + feedTabs.marginLeft
const FEED_TABS_SIDE = moderateWidthScale(12) + TOP_ICON_SIZE + moderateWidthScale(10);
/** Tab row offset under the safe area — same as the reel's top bar. */
const FEED_TABS_TOP = moderateHeightScale(6);

/** Space reserved above the seek track for pills / CTAs. */
const SEEK_BAR_CLEARANCE = heightScale(22);

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

type OwnerBusinessMeta = {
  id: number;
  title: string;
  image_url?: string | null;
  city?: string | null;
  state?: string | null;
};

function mapOwnerReelToFeedReel(
  owner: OwnerReel,
  business: OwnerBusinessMeta,
): FeedReel {
  const video: any = owner.video || {};
  return {
    id: owner.id,
    caption: owner.caption,
    look_tag: owner.look_tag,
    promotion_text: owner.promotion_text,
    promotion: owner.promotion ?? null,
    product_tag: owner.product_tag,
    product_id: owner.product_id ?? owner.product?.id ?? null,
    product: owner.product ?? null,
    published_at: owner.published_at,
    video: {
      playback_url: video.playback_url || video.url || "",
      thumbnail_url: video.thumbnail_url ?? null,
      duration_seconds: video.duration_seconds ?? null,
      width: video.width ?? null,
      height: video.height ?? null,
      audio_muted: video.audio_muted === true,
    },
    category: owner.category,
    service: owner.service,
    business: {
      id: business.id,
      title: business.title,
      image_url: business.image_url ?? null,
      city: business.city ?? null,
      state: business.state ?? null,
    },
    stats: owner.stats ?? {
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
    },
    viewer: { liked: false, saved: false, following: false },
    featured_member: owner.featured_member ?? null,
    posted_by_member: owner.posted_by_member ?? false,
    is_mine: owner.is_mine,
    affiliate_code: owner.affiliate_code ?? null,
    retailer_product: ownerReelRetailerProduct(
      owner.retailer_product,
      owner.review,
    ),
    // Retailer product reels can't be shared outside FreshPass
    ...(owner.retailer_product_id != null && { share_url: null }),
  };
}


/**
 * How far to move the video from the middle of the page, so its top edge
 * starts under the header instead of running through the tabs. A phone too
 * short for that gets the video from the very top. 0 = size not known.
 */
function reelVideoShift(
  width: number | null | undefined,
  height: number | null | undefined,
  pageHeight: number,
  headerBottom: number,
): number {
  if (!width || !height) return 0;
  const shownHeight = Math.min(pageHeight, (SCREEN_WIDTH * height) / width);
  const free = pageHeight - shownHeight;
  const top = free < headerBottom ? 0 : Math.max(headerBottom, free / 2);
  return Math.round(top - free / 2);
}

function formatReelTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}


const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.black,
    },
    item: {
      width: SCREEN_WIDTH,
      backgroundColor: theme.black,
      overflow: "hidden",
    },
    video: {
      ...StyleSheet.absoluteFillObject,
      width: "100%",
      height: "100%",
    },
    poster: {
      ...StyleSheet.absoluteFillObject,
      width: "100%",
      height: "100%",
    },
    backdropShade: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: `${theme.black}59`,
    },
    tapLayer: { ...StyleSheet.absoluteFillObject, zIndex: 1 },
    centerPlayPause: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      justifyContent: "center",
      zIndex: 2,
    },
    centerPlayPauseCircle: {
      width: moderateWidthScale(72),
      height: moderateWidthScale(72),
      borderRadius: moderateWidthScale(36),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.lightGreen,
    },
    topBar: {
      position: "absolute",
      left: 0,
      right: 0,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: moderateWidthScale(12),
      zIndex: 20,
      elevation: 20,
    },
    topShade: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: heightScale(140),
      zIndex: 4,
    },
    brandLeft: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      marginLeft: moderateWidthScale(8),
      marginRight: moderateWidthScale(8),
    },
    brandTextCol: {
      flexShrink: 1,
      justifyContent: "center",
    },
    brandTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontExtraBold,
      color: theme.white,
      letterSpacing: 0.4,
      textShadowColor: `${theme.black}AA`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 3,
    },
    brandTagline: {
      marginTop: moderateHeightScale(1),
      fontSize: fontSize.size9,
      fontFamily: fonts.fontMedium,
      color: theme.white70,
      textShadowColor: `${theme.black}AA`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 3,
    },
    feedTabs: {
      flex: 1,
      height: TOP_ICON_SIZE,
      flexDirection: "row",
      alignItems: "center",
      // Right next to the back arrow (client QA Fix 08, p28)
      justifyContent: "flex-start",
      gap: moderateWidthScale(14),
      marginLeft: moderateWidthScale(10),
      marginRight: moderateWidthScale(8),
    },
    /** Tab row drawn on its own (empty state / loading), centred between the corner icons. */
    feedTabsFloating: {
      position: "absolute",
      flex: 0,
      left: FEED_TABS_SIDE,
      right: FEED_TABS_SIDE,
      marginLeft: 0,
      marginRight: 0,
      zIndex: 25,
      elevation: 25,
    },
    /** Hides the loading skeleton's brand so the tabs read cleanly over it. */
    feedTabsCover: {
      position: "absolute",
      left: FEED_TABS_SIDE,
      right: FEED_TABS_SIDE,
      backgroundColor: theme.black,
      zIndex: 24,
      elevation: 24,
    },
    /** Keeps the tabs centred when the reel has no right-side icon. */
    feedTabsSpacer: {
      width: TOP_ICON_SIZE,
      height: TOP_ICON_SIZE,
    },
    feedTabBtn: {
      flexShrink: 1,
      minHeight: TOP_ICON_SIZE,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(3),
      paddingHorizontal: moderateWidthScale(2),
    },
    feedTabText: {
      flexShrink: 1,
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.white50,
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    feedTabTextActive: {
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    /** Green bar under the active tab (p28). */
    feedTabUnderline: {
      position: "absolute",
      left: moderateWidthScale(2),
      right: moderateWidthScale(2),
      bottom: moderateHeightScale(3),
      height: 2.5,
      borderRadius: 2,
      backgroundColor: theme.green,
    },
    feedTabUnderlineGold: { backgroundColor: theme.goldenBuy },
    freshyAvatarRing: {
      width: moderateWidthScale(48),
      height: moderateWidthScale(48),
      borderRadius: moderateWidthScale(24),
      borderWidth: moderateWidthScale(2),
      borderColor: theme.freshyGold,
      padding: moderateWidthScale(1.5),
    },
    freshyAvatar: {
      width: "100%",
      height: "100%",
      borderRadius: moderateWidthScale(22),
      backgroundColor: theme.freshyHeaderBottom,
    },
    freshyAvatarEmpty: { alignItems: "center", justifyContent: "center" },
    freshyNameCol: { flexShrink: 1, marginLeft: moderateWidthScale(10) },
    freshyNameRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
    },
    freshyName: {
      flexShrink: 1,
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.white,
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 5,
    },
    freshySubtitle: {
      marginTop: moderateHeightScale(1),
      fontSize: fontSize.size14,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 5,
    },
    officialBadge: {
      width: moderateWidthScale(16),
      height: moderateWidthScale(16),
      borderRadius: moderateWidthScale(8),
      backgroundColor: theme.primary,
      alignItems: "center",
      justifyContent: "center",
      marginLeft: moderateWidthScale(4),
    },
    emptyWrap: {
      flex: 1,
      backgroundColor: theme.black,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(32),
    },
    emptyTitle: {
      fontSize: fontSize.size16,
      fontFamily: fonts.fontBold,
      color: theme.white,
      textAlign: "center",
      marginBottom: moderateHeightScale(8),
    },
    emptySubtitle: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.white70,
      textAlign: "center",
      marginBottom: moderateHeightScale(20),
    },
    emptyCta: {
      backgroundColor: theme.buttonBack,
      paddingHorizontal: moderateWidthScale(20),
      paddingVertical: moderateHeightScale(12),
      borderRadius: moderateWidthScale(12),
    },
    emptyCtaText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.buttonText,
    },
    iconBtn: {
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(18),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: `${theme.black}66`,
    },
    sideActions: {
      position: "absolute",
      right: moderateWidthScale(10),
      top: 0,
      bottom: 0,
      justifyContent: "center",
      alignItems: "center",
      gap: moderateHeightScale(14),
      transform: [{ translateY: moderateHeightScale(20) }],
      zIndex: 5,
    },
    sideShade: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      width: widthScale(88),
      zIndex: 3,
    },
    sideBtn: {
      alignItems: "center",
      justifyContent: "center",
    },
    sideIconWrap: {
      width: moderateWidthScale(40),
      height: moderateWidthScale(40),
      borderRadius: moderateWidthScale(20),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: `${theme.black}40`,
    },
    sideCount: {
      marginTop: moderateHeightScale(3),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      textShadowColor: `${theme.black}B3`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 3,
    },
    bottomShade: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: heightScale(420),
      zIndex: 3,
    },
    bottomMeta: {
      position: "absolute",
      left: moderateWidthScale(12),
      right: moderateWidthScale(12),
      zIndex: 5,
    },
    metaHeaderRow: {
      marginBottom: moderateHeightScale(8),
      paddingRight: moderateWidthScale(52),
    },
    metaHeaderLeft: {
      flex: 1,
      minWidth: 0,
    },
    seekBarWrap: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 6,
    },
    seekTimeRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: moderateWidthScale(12),
      marginBottom: moderateHeightScale(4),
    },
    seekTimeText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    seekHitArea: {
      width: "100%",
      height: heightScale(18),
      justifyContent: "flex-end",
      paddingBottom: moderateHeightScale(2),
    },
    seekTrack: {
      width: "100%",
      height: moderateHeightScale(2),
      backgroundColor: theme.white15,
      overflow: "visible",
    },
    seekFill: { height: "100%", backgroundColor: theme.white },
    seekThumb: {
      position: "absolute",
      top: -moderateHeightScale(5),
      width: moderateWidthScale(12),
      height: moderateWidthScale(12),
      marginLeft: -moderateWidthScale(6),
      borderRadius: moderateWidthScale(6),
      backgroundColor: theme.white,
    },
    businessRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      marginBottom: moderateHeightScale(6),
    },
    avatar: {
      width: moderateWidthScale(36),
      height: moderateWidthScale(36),
      borderRadius: moderateWidthScale(18),
      backgroundColor: theme.grey15,
      borderWidth: 1,
      borderColor: theme.white50,
    },
    businessName: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.white,
      flexShrink: 1,
      textTransform: "capitalize",
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 5,
    },
    postedByRow: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      maxWidth: "100%",
      gap: moderateWidthScale(6),
      marginBottom: moderateHeightScale(6),
    },
    postedByAvatar: {
      width: moderateWidthScale(20),
      height: moderateWidthScale(20),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.grey15,
      borderWidth: 1,
      borderColor: theme.white50,
    },
    postedByAvatarEmpty: {
      alignItems: "center",
      justifyContent: "center",
    },
    postedByName: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      flexShrink: 1,
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    followBtn: {
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(5),
      borderRadius: moderateWidthScale(8),
      backgroundColor: theme.buttonBack,
    },
    followText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.buttonText,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "nowrap",
      gap: moderateWidthScale(10),
      marginBottom: moderateHeightScale(6),
    },
    metaItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(3),
      flexShrink: 1,
      maxWidth: "100%",
    },
    metaText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white85,
      flexShrink: 1,
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    metaCategoryText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white85,
      flexShrink: 1,
      textTransform: "uppercase",
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    promoPill: {
      alignSelf: "flex-start",
      maxWidth: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
      backgroundColor: theme.orangeBrown,
      borderRadius: moderateWidthScale(12),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(4),
      marginBottom: moderateHeightScale(6),
    },
    promoText: {
      flexShrink: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.black,
    },
    caption: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontRegular,
      color: theme.white,
      lineHeight: moderateHeightScale(18),
      textShadowColor: `${theme.black}E6`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 6,
    },
    productCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(10),
      backgroundColor: `${theme.black}CC`,
      borderRadius: moderateWidthScale(16),
      padding: moderateWidthScale(12),
      marginBottom: moderateHeightScale(10),
      borderWidth: 1,
      borderColor: theme.white15,
    },
    // Padding keeps the overhanging close button inside a touchable parent (Android).
    productCardWrap: { paddingTop: moderateWidthScale(4) },
    retailerDisclosure: {
      marginBottom: moderateHeightScale(6),
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      lineHeight: fontSize.size12 * 1.35,
      textShadowColor: "rgba(0, 0, 0, 0.6)",
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    productClose: {
      position: "absolute",
      top: moderateWidthScale(2),
      left: moderateWidthScale(-4),
      zIndex: 2,
      width: moderateWidthScale(26),
      height: moderateWidthScale(26),
      borderRadius: moderateWidthScale(13),
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: theme.black,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.35,
      shadowRadius: 3,
      elevation: 4,
    },
    productThumb: {
      width: widthScale(56),
      height: widthScale(56),
      borderRadius: moderateWidthScale(10),
      backgroundColor: theme.white,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    productBody: { flex: 1, gap: moderateHeightScale(3), minWidth: 0 },
    productTitle: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    productDesc: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.white70,
      lineHeight: moderateHeightScale(15),
    },
    productPrice: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.white,
      marginTop: moderateHeightScale(2),
    },
    productPriceRegular: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontRegular,
      color: theme.white70,
      textDecorationLine: "line-through",
    },
    shopBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(5),
      backgroundColor: theme.selectCard,
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(10),
      borderRadius: moderateWidthScale(12),
      alignSelf: "center",
    },
    shopBtnText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    productOnReelPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(4),
      borderWidth: 1,
      borderColor: theme.white15,
      borderRadius: moderateWidthScale(999),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(6),
    },
    productOnReelText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    ctaRow: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      marginBottom: moderateHeightScale(10),
    },
    ctaPrimary: {
      flex: 1.7,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(6),
      minHeight: moderateHeightScale(46),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.buttonBack,
    },
    ctaSecondary: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      minHeight: moderateHeightScale(46),
      paddingHorizontal: moderateWidthScale(10),
      borderRadius: moderateWidthScale(14),
      backgroundColor: `${theme.black}B3`,
      borderWidth: 1,
      borderColor: theme.white50,
    },
    ctaPrimaryText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.buttonText,
    },
    ctaSecondaryText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
    // ── Challenges tab (client Phase 2C pp 24–28) ──
    wcVoteWrap: {
      width: "100%",
      alignItems: "center",
      gap: moderateHeightScale(6),
      marginBottom: moderateHeightScale(4),
    },
    wcVoteBtn: {
      width: "100%",
      minHeight: moderateHeightScale(46),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: moderateWidthScale(8),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(23),
      borderWidth: 1.5,
      borderColor: theme.goldenBuy,
      backgroundColor: theme.goldenBuy,
    },
    wcVoteBtnVoted: { backgroundColor: `${theme.black}99` },
    wcVoteBtnMuted: {
      backgroundColor: `${theme.black}99`,
      borderColor: theme.white50,
    },
    wcVoteText: {
      flexShrink: 1,
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    wcVoteTextVoted: { color: theme.goldenBuy },
    wcVoteTextMuted: { color: theme.white70 },
    wcVoteHint: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white85,
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    wcWinnerShade: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      zIndex: 4,
    },
    wcWinnerHeader: {
      position: "absolute",
      left: moderateWidthScale(14),
      right: moderateWidthScale(70),
      alignItems: "flex-start",
      gap: moderateHeightScale(6),
      zIndex: 5,
    },
    wcWinnerBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(5),
      paddingHorizontal: moderateWidthScale(10),
      paddingVertical: moderateHeightScale(3),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1,
      borderColor: theme.goldenBuy,
      backgroundColor: `${theme.black}80`,
    },
    wcWinnerBadgeText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.goldenBuy,
    },
    wcWinnerTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.white,
      textShadowColor: `${theme.black}E6`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 6,
    },
    wcVotesPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(4),
      borderRadius: moderateWidthScale(14),
      backgroundColor: theme.goldenBuy,
    },
    wcVotesPillText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    wcSpotlightText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      fontStyle: "italic",
      color: theme.goldenBuy,
      textShadowColor: `${theme.black}CC`,
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    wcWinnerPrimary: { backgroundColor: theme.darkGreen, flex: 1 },
    wcWinnerSecondary: {
      backgroundColor: theme.addOnCream,
      borderColor: theme.addOnCream,
    },
    wcWinnerSecondaryText: {
      fontSize: fontSize.size13,
      color: theme.darkGreen,
    },
    wcSwipeHint: {
      alignSelf: "center",
      marginTop: -moderateHeightScale(4),
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      fontStyle: "italic",
      color: theme.goldenBuy,
    },
    wcEmptyIcon: { marginBottom: moderateHeightScale(14) },
    wcEmptyTitle: {
      fontSize: fontSize.size20,
      fontFamily: fonts.fontBold,
      color: theme.white,
      textAlign: "center",
      marginBottom: moderateHeightScale(8),
    },
    wcExploreBtn: {
      minWidth: moderateWidthScale(170),
      minHeight: moderateHeightScale(44),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: moderateWidthScale(24),
      borderRadius: moderateWidthScale(12),
      borderWidth: 1.5,
      borderColor: theme.goldenBuy,
    },
    wcExploreText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.goldenBuy,
    },
    pillsRow: {
      width: "100%",
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: moderateWidthScale(8),
    },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 1,
      minWidth: 0,
      gap: moderateWidthScale(5),
      paddingHorizontal: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(7),
      borderRadius: moderateWidthScale(16),
      backgroundColor: `${theme.black}B3`,
      borderWidth: 1,
      borderColor: theme.white15,
    },
    pillText: {
      flexShrink: 1,
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    pillCategoryText: {
      flexShrink: 1,
      fontSize: fontSize.size11,
      fontFamily: fonts.fontMedium,
      color: theme.white,
      textTransform: "uppercase",
    },
    categoryToast: {
      position: "absolute",
      alignSelf: "center",
      zIndex: 30,
      paddingHorizontal: moderateWidthScale(16),
      paddingVertical: moderateHeightScale(8),
      borderRadius: moderateWidthScale(20),
      backgroundColor: `${theme.black}B3`,
      borderWidth: 1,
      borderColor: theme.white15,
    },
    categoryToastText: {
      fontSize: fontSize.size13,
      fontFamily: fonts.fontBold,
      color: theme.white,
      textTransform: "uppercase",
    },
    emptyText: {
      color: theme.white,
      fontFamily: fonts.fontMedium,
      fontSize: fontSize.size14,
      textAlign: "center",
      paddingHorizontal: moderateWidthScale(24),
    },
    viewModeBanner: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      zIndex: 8,
      overflow: "hidden",
      paddingHorizontal: moderateWidthScale(16),
      paddingBottom: moderateHeightScale(6),
    },
    viewModeBannerBlur: { ...StyleSheet.absoluteFillObject },
    viewModeBannerOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: theme.lightGreen5,
    },
    viewModeBannerContent: {
      minHeight: moderateHeightScale(28),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: moderateWidthScale(12),
    },
    viewModeBannerText: {
      flex: 1,
      fontSize: fontSize.size12,
      fontFamily: fonts.fontMedium,
      color: theme.white,
    },
    viewModeExitText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.orangeBrown,
    },
    previewPublishBtn: {
      minWidth: moderateWidthScale(72),
      height: moderateHeightScale(32),
      paddingHorizontal: moderateWidthScale(12),
      borderRadius: moderateWidthScale(16),
      backgroundColor: theme.buttonBack,
      alignItems: "center",
      justifyContent: "center",
    },
    previewPublishBtnDisabled: { opacity: 0.6 },
    previewPublishText: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontBold,
      color: theme.buttonText,
    },
  });


function uniqueById<T extends { id: number }>(items: T[]): T[] {
  const seen = new Set<number>();
  return items.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

type FeedTabKey = "for_you" | "following" | "challenges";

const FEED_TAB_HIT_SLOP = { top: 6, bottom: 6, left: 4, right: 4 };

type FeedTabsBarProps = {
  feedTab: FeedTabKey;
  /** Browsing a home/swipe category — For You looks inactive until cleared. */
  categoryScoped: boolean;
  onFeedTabChange: (tab: FeedTabKey) => void;
  /** Customers: switches to the Challenges reels; business: opens the pro screen. */
  onChallengesPress: () => void;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
  style?: StyleProp<ViewStyle>;
};

/** For You / Following / Challenges — one row used by the reel, empty and loading views. */
const FeedTabsBar = React.memo(function FeedTabsBar({
  feedTab,
  categoryScoped,
  onFeedTabChange,
  onChallengesPress,
  styles,
  theme,
  style,
}: FeedTabsBarProps) {
  const { t } = useTranslation();
  const forYouActive = feedTab === "for_you" && !categoryScoped;
  const followingActive = feedTab === "following";
  const challengesActive = feedTab === "challenges";
  return (
    <View
      style={[styles.feedTabs, style]}
      pointerEvents="box-none"
      accessibilityRole="tablist"
    >
      <TouchableOpacity
        style={styles.feedTabBtn}
        onPress={() => onFeedTabChange("for_you")}
        hitSlop={FEED_TAB_HIT_SLOP}
        activeOpacity={0.7}
        accessibilityRole="tab"
        accessibilityState={{ selected: forYouActive }}
      >
        <Text
          style={[styles.feedTabText, forYouActive && styles.feedTabTextActive]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {t("forYouTab")}
        </Text>
        {forYouActive ? <View style={styles.feedTabUnderline} /> : null}
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.feedTabBtn}
        onPress={() => onFeedTabChange("following")}
        hitSlop={FEED_TAB_HIT_SLOP}
        activeOpacity={0.7}
        accessibilityRole="tab"
        accessibilityState={{ selected: followingActive }}
      >
        <Text
          style={[
            styles.feedTabText,
            followingActive && styles.feedTabTextActive,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {t("following")}
        </Text>
        {followingActive ? <View style={styles.feedTabUnderline} /> : null}
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.feedTabBtn}
        onPress={onChallengesPress}
        hitSlop={FEED_TAB_HIT_SLOP}
        activeOpacity={0.7}
        accessibilityRole="tab"
        accessibilityState={{ selected: challengesActive }}
        accessibilityLabel={t("wcChallengesTab")}
      >
        <MaterialIcons
          name="emoji-events"
          size={moderateWidthScale(15)}
          color={theme.goldenBuy}
        />
        <Text
          style={[
            styles.feedTabText,
            challengesActive && styles.feedTabTextActive,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {t("wcChallengesTab")}
        </Text>
        {challengesActive ? (
          <View style={[styles.feedTabUnderline, styles.feedTabUnderlineGold]} />
        ) : null}
      </TouchableOpacity>
    </View>
  );
});

/**
 * Challenges tab overlay (client Phase 2C pp 24–28). Vote states:
 * can = gold Vote button, voted = this reel got the member's vote,
 * taken = voted for another reel in the same category, closed = voting not
 * open yet. Winner = spotlight header, final votes, no vote button.
 */
type ReelChallengeOverlay =
  | {
      kind: "vote";
      state: "can" | "voted" | "taken" | "closed";
      busy: boolean;
      /** "Saturday" for "Voting opens Saturday"; "" = day unknown */
      opensDay: string;
    }
  | {
      kind: "winner";
      categoryName: string;
      votes: number;
      /** More winner reels to swipe to */
      hasMore: boolean;
    };

type ReelItemProps = {
  reel: FeedReel;
  /** Set only on the Challenges tab. */
  challenge?: ReelChallengeOverlay | null;
  onVote?: (reel: FeedReel) => void;
  /** Playing now (current page, feed focused, app active). */
  isActive: boolean;
  /** Current page even while playback is held (blurred / backgrounded / guide). */
  isCurrent?: boolean;
  /** Next / previous page: load paused + muted so the swipe starts instantly. */
  preload?: boolean;
  isOwnReel: boolean;
  isPreview?: boolean;
  canPublish?: boolean;
  publishing?: boolean;
  showFeedTabs?: boolean;
  feedTab?: FeedTabKey;
  /** True while browsing a home/swipe category — For You looks inactive until cleared. */
  categoryScoped?: boolean;
  styles: ReturnType<typeof createStyles>;
  theme: Theme;
  itemHeight: number;
  topInset: number;
  bottomInset: number;
  onBack: () => void;
  onFeedTabChange?: (tab: FeedTabKey) => void;
  /** Challenges tab: opens the Weekly Challenge (sign-in popup for guests). */
  onChallengesPress?: () => void;
  onLike: (reel: FeedReel) => void;
  onSave: (reel: FeedReel) => void;
  onComment: (reel: FeedReel) => void;
  onShare: (reel: FeedReel) => void;
  onMore: (reel: FeedReel) => void;
  /** Own-reels feed: set when this user may delete the reel */
  onDelete?: (reel: FeedReel) => void;
  onFollow: (reel: FeedReel) => void;
  onProfile: (reel: FeedReel) => void;
  /** Staff row under the business: opens that staff's profile. */
  onPostedBy: (reel: FeedReel) => void;
  /** Tagged member row (featured_member): opens their fan profile. */
  onMemberPress: (reel: FeedReel) => void;
  onWantLook: (reel: FeedReel) => void;
  /** Customer closed the product card on this reel (until the feed is reopened). */
  productDismissed?: boolean;
  onDismissProduct?: (reelId: number) => void;
  /** Shop Now on the product card (reports the affiliate click first). */
  onOpenProduct: (reel: FeedReel) => void;
  /** Class detail answered 404 for this reel's class: hide its card. */
  classUnavailable?: boolean;
  onPublish?: () => void;
  /** Report plays: `/view` when playback starts, `/watch` when the play ends. */
  trackPlays?: boolean;
  onPlayStart?: (reelId: number) => void;
  onPlayEnd?: (reelId: number, watchedMs: number, durationMs: number) => void;
};

function ReelFeedItemBase({
  reel,
  challenge = null,
  onVote,
  isActive,
  isCurrent = isActive,
  preload = false,
  isOwnReel,
  isPreview = false,
  canPublish = false,
  publishing = false,
  showFeedTabs = false,
  feedTab = "for_you",
  categoryScoped = false,
  styles,
  theme,
  itemHeight,
  topInset,
  bottomInset,
  onBack,
  onFeedTabChange,
  onChallengesPress,
  onLike,
  onSave,
  onComment,
  onShare,
  onMore,
  onDelete,
  onFollow,
  onProfile,
  onPostedBy,
  onMemberPress,
  onWantLook,
  productDismissed = false,
  onDismissProduct,
  onOpenProduct,
  classUnavailable = false,
  onPublish,
  trackPlays = false,
  onPlayStart,
  onPlayEnd,
}: ReelItemProps) {
  // Preview looks like customer feed, but social actions are display-only.
  const showAsOwner = isOwnReel && !isPreview;
  const showAsCustomer = !showAsOwner;
  const socialLocked = isPreview;
  // Freshy (official FreshPass host, client 12-07): own overlay only for
  // Freshy reels — brand header, Like + Comment, no follow / share / save /
  // category, name opens her official profile. Every other reel is unchanged.
  const freshyLook =
    // is_freshy only: is_official is also the verified tick on normal pros
    showAsCustomer && !!reel.is_freshy;
  const { t } = useTranslation();
  const fullUrl = resolveApiImageUrl(reel.video?.playback_url) || "";
  const posterUrl = resolveApiImageUrl(reel.video?.thumbnail_url);
  const [showPoster, setShowPoster] = useState(true);
  const shouldLoad = isCurrent || preload;
  const [playerLoaded, setPlayerLoaded] = useState(shouldLoad);
  const [isPaused, setIsPaused] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  // Only drives the scrub UI; normal playback moves `progress` natively.
  const [currentTime, setCurrentTime] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const lastTimeRef = useRef(0);
  // Jump the bar via a 0ms native timing, not setValue: on Android Fabric the
  // interrupted tick's end callback would commit its stale value after setValue.
  const jumpProgress = useCallback(
    (value: number) => {
      Animated.timing(progress, {
        toValue: value,
        duration: 0,
        useNativeDriver: true,
      }).start();
    },
    [progress],
  );
  const [duration, setDuration] = useState(
    Math.max(0, reel.video?.duration_seconds ?? 0),
  );
  const [centerIcon, setCenterIcon] = useState<"play-arrow" | "pause" | null>(
    null,
  );
  const centerIconOpacity = useRef(new Animated.Value(0)).current;
  const hideCenterIconTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const wasPlayingBeforeScrubRef = useRef(false);
  const isScrubbingRef = useRef(false);
  const isActiveRef = useRef(isActive);
  const isPausedRef = useRef(isPaused);
  const seekTrackWidthRef = useRef(0);
  const seekTrackPageXRef = useRef(0);
  const lastSeekXRef = useRef(0);
  const seekHitRef = useRef<View>(null);
  const durationRef = useRef(duration);

  // Layout effect: refs must be current before any player callback reads them.
  useLayoutEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  // Current page loads at once; neighbours wait for the snap to settle.
  // Release shortly after a page leaves the ±1 window to free native decoders.
  useEffect(() => {
    if (shouldLoad) {
      if (isCurrent) {
        setPlayerLoaded(true);
        return;
      }
      const timer = setTimeout(() => setPlayerLoaded(true), 150);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      setPlayerLoaded(false);
      setShowPoster(true);
    }, 400);
    return () => clearTimeout(timer);
  }, [isCurrent, shouldLoad]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  // null (not "") when unloaded — "" makes Android build an erroring player.
  const source = useMemo(
    () =>
      playerLoaded && fullUrl
        ? // Disk cache: swipe back / replay without re-downloading (Android only for now).
          { uri: fullUrl, useCaching: Platform.OS === "android" }
        : null,
    [fullUrl, playerLoaded],
  );
  const playbackUrl = source ? fullUrl : "";

  const player = useVideoPlayer(source, (p) => {
    p.loop = true;
    p.muted = true; // unmute only while this reel is the active page
    p.timeUpdateEventInterval = 0; // only the active page ticks (see below)
    // Start on a small buffer; cap memory since up to 3 players are alive.
    p.bufferOptions =
      Platform.OS === "android"
        ? {
            minBufferForPlayback: 0.5,
            preferredForwardBufferDuration: 12,
            maxBufferBytes: 12 * 1024 * 1024,
          }
        : { preferredForwardBufferDuration: 6, waitsToMinimizeStalling: false };
  });
  const playerRef = useRef(player);
  playerRef.current = player;

  /**
   * Sound only after this reel's own first frame is on screen, so a reel
   * never plays audio over a thumbnail (client: other reel's music).
   * Fallback after 1.5s of playback in case the frame event never comes.
   */
  const frameShownRef = useRef(false);
  const soundFallbackRef = useRef(false);
  useLayoutEffect(() => {
    frameShownRef.current = false;
    soundFallbackRef.current = false;
  }, [player]);

  useEffect(() => {
    if (!isActive) {
      setIsPaused(false);
      setIsScrubbing(false);
      isScrubbingRef.current = false;
      setCenterIcon(null);
      centerIconOpacity.setValue(0);
      if (hideCenterIconTimer.current) {
        clearTimeout(hideCenterIconTimer.current);
        hideCenterIconTimer.current = null;
      }
    }
  }, [centerIconOpacity, isActive]);

  /** Stop audio from off-screen reels (client: previous music keeps playing). */
  const silencePlayer = useCallback(() => {
    if (!player) return;
    try {
      player.muted = true;
    } catch {}
    try {
      player.pause();
    } catch {}
  }, [player]);

  const syncPlayback = useCallback(() => {
    if (!player) return;
    if (isScrubbingRef.current) return;
    if (isActiveRef.current && !isPausedRef.current) {
      try {
        player.muted = !(frameShownRef.current || soundFallbackRef.current);
      } catch {}
      try {
        player.play();
      } catch {}
    } else {
      silencePlayer();
    }
  }, [player, silencePlayer]);

  useEffect(() => {
    syncPlayback();
  }, [isActive, isPaused, isScrubbing, syncPlayback]);

  // Hard-stop before paint as soon as the page is no longer active, so the
  // old song never overlaps the next reel.
  useLayoutEffect(() => {
    if (!isActive) {
      silencePlayer();
      try {
        player.timeUpdateEventInterval = 0;
      } catch {}
    }
  }, [isActive, player, silencePlayer]);

  // Swiped away: rewind so coming back starts the reel from 0:00 (Reels-style).
  const wasCurrentRef = useRef(isCurrent);
  useLayoutEffect(() => {
    const leaving = wasCurrentRef.current && !isCurrent;
    wasCurrentRef.current = isCurrent;
    if (!leaving) return;
    try {
      player.currentTime = 0;
    } catch {}
    setCurrentTime(0);
    lastTimeRef.current = 0;
    jumpProgress(0);
  }, [isCurrent, jumpProgress, player]);

  // Only the playing reel emits time updates (each tick re-renders nothing heavy).
  useEffect(() => {
    try {
      player.timeUpdateEventInterval = isActive ? 0.25 : 0;
    } catch {}
  }, [isActive, player]);

  // Unmount: pause before useVideoPlayer releases (release alone never pauses).
  useLayoutEffect(
    () => () => {
      const p = playerRef.current;
      try {
        p.timeUpdateEventInterval = 0;
        p.muted = true;
        p.pause();
      } catch {}
    },
    [],
  );

  const onFirstFrameRender = useCallback(() => {
    frameShownRef.current = true;
    setShowPoster(false);
    if (isActiveRef.current) syncPlayback();
  }, [syncPlayback]);

  useEffect(() => {
    if (!player) return;
    const statusSub = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay") {
        if (player.duration > 0) setDuration(player.duration);
        // Android often ignores play() called before the player is ready.
        // Re-check active so a late readyToPlay never restarts off-screen audio.
        syncPlayback();
      }
    });
    const timeSub = player.addListener("timeUpdate", ({ currentTime: tSec }) => {
      // Late tick after leaving the page must not move the rewound bar.
      if (isScrubbingRef.current || !isActiveRef.current) return;
      const dur = player.duration > 0 ? player.duration : durationRef.current;
      if (dur > 0) {
        const value = Math.max(0, Math.min(1, tSec / dur));
        if (tSec < lastTimeRef.current) {
          jumpProgress(value); // loop wrap: jump back, don't animate
        } else {
          Animated.timing(progress, {
            toValue: value,
            duration: 250,
            easing: Easing.linear,
            useNativeDriver: true,
          }).start();
        }
      }
      lastTimeRef.current = tSec;
      if (
        isActiveRef.current &&
        !frameShownRef.current &&
        !soundFallbackRef.current &&
        tSec >= 1.5
      ) {
        soundFallbackRef.current = true;
        syncPlayback();
      }
    });
    return () => {
      statusSub.remove();
      timeSub.remove();
      silencePlayer();
    };
  }, [jumpProgress, player, progress, silencePlayer, syncPlayback]);

  /**
   * Watch time: one play = one active stretch of this reel (ends on swipe,
   * leaving the screen, opening I Want This Look, or backgrounding the app).
   * Only time spent actually playing counts — loops in, pauses/buffering out.
   */
  const playOpenRef = useRef(false);
  const playStartedRef = useRef(false);
  const watchedMsRef = useRef(0);
  const playingSinceRef = useRef<number | null>(null);
  const loadedDurationMsRef = useRef(0);
  const onPlayStartRef = useRef(onPlayStart);
  const onPlayEndRef = useRef(onPlayEnd);
  onPlayStartRef.current = onPlayStart;
  onPlayEndRef.current = onPlayEnd;

  const markPlaying = useCallback(() => {
    if (!playOpenRef.current) return;
    if (playingSinceRef.current == null) playingSinceRef.current = Date.now();
    if (!playStartedRef.current) {
      playStartedRef.current = true;
      onPlayStartRef.current?.(reel.id);
    }
  }, [reel.id]);

  const markStopped = useCallback(() => {
    if (playingSinceRef.current == null) return;
    watchedMsRef.current += Date.now() - playingSinceRef.current;
    playingSinceRef.current = null;
  }, []);

  useEffect(() => {
    if (!player) return;
    const readDuration = () => {
      if (player.duration > 0) {
        loadedDurationMsRef.current = Math.round(player.duration * 1000);
      }
    };
    readDuration();
    const statusSub = player.addListener("statusChange", readDuration);
    const playingSub = player.addListener("playingChange", ({ isPlaying }) => {
      readDuration();
      if (isPlaying) markPlaying();
      else markStopped();
    });
    return () => {
      statusSub.remove();
      playingSub.remove();
    };
  }, [markPlaying, markStopped, player]);

  useEffect(() => {
    if (!trackPlays || !isActive || !player) return;
    playOpenRef.current = true;
    playStartedRef.current = false;
    watchedMsRef.current = 0;
    playingSinceRef.current = null;
    // Already playing (e.g. sheet closed over a running reel) → new play starts now.
    if (player.playing) markPlaying();
    return () => {
      markStopped();
      playOpenRef.current = false;
      const durationMs = loadedDurationMsRef.current;
      // Skip if playback never started or the player never learned the length.
      if (!playStartedRef.current || durationMs < 1 || durationMs > 600000) {
        return;
      }
      onPlayEndRef.current?.(reel.id, watchedMsRef.current, durationMs);
    };
  }, [isActive, markPlaying, markStopped, player, reel.id, trackPlays]);

  useEffect(() => {
    return () => {
      if (hideCenterIconTimer.current) {
        clearTimeout(hideCenterIconTimer.current);
      }
    };
  }, []);

  const flashCenterIcon = useCallback(
    (icon: "play-arrow" | "pause", keepVisible: boolean) => {
      if (hideCenterIconTimer.current) {
        clearTimeout(hideCenterIconTimer.current);
        hideCenterIconTimer.current = null;
      }
      setCenterIcon(icon);
      centerIconOpacity.setValue(1);
      if (keepVisible) return;
      hideCenterIconTimer.current = setTimeout(() => {
        Animated.timing(centerIconOpacity, {
          toValue: 0,
          duration: 220,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setCenterIcon(null);
        });
      }, 450);
    },
    [centerIconOpacity],
  );

  const handleTogglePlayPause = useCallback(() => {
    if (!playbackUrl || !isActive || isScrubbing) return;
    const nextPaused = !isPaused;
    setIsPaused(nextPaused);
    if (nextPaused) {
      try {
        player.pause();
      } catch {}
      // Brief pause flash, then keep play icon while paused (Reels-style)
      if (hideCenterIconTimer.current) {
        clearTimeout(hideCenterIconTimer.current);
        hideCenterIconTimer.current = null;
      }
      setCenterIcon("pause");
      centerIconOpacity.setValue(1);
      hideCenterIconTimer.current = setTimeout(() => {
        setCenterIcon("play-arrow");
        centerIconOpacity.setValue(1);
      }, 450);
    } else {
      try {
        player.muted = !(frameShownRef.current || soundFallbackRef.current);
      } catch {}
      try {
        player.play();
      } catch {}
      flashCenterIcon("play-arrow", false);
    }
  }, [
    centerIconOpacity,
    flashCenterIcon,
    isActive,
    isPaused,
    isScrubbing,
    playbackUrl,
    player,
  ]);

  const timeFromSeekX = useCallback((x: number) => {
    const width = seekTrackWidthRef.current;
    const dur = durationRef.current;
    if (width <= 0 || dur <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, x / width));
    return ratio * dur;
  }, []);

  const seekXFromPageX = useCallback((pageX: number) => {
    return pageX - seekTrackPageXRef.current;
  }, []);

  const measureSeekTrack = useCallback(() => {
    seekHitRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) {
        seekTrackPageXRef.current = x;
        seekTrackWidthRef.current = width;
      }
    });
  }, []);

  const beginSeek = useCallback(
    (x: number) => {
      if (!playbackUrl || durationRef.current <= 0) return;
      measureSeekTrack();
      const clampedX = Math.max(0, Math.min(x, seekTrackWidthRef.current || x));
      lastSeekXRef.current = clampedX;
      wasPlayingBeforeScrubRef.current =
        isActiveRef.current && !isPausedRef.current;
      isScrubbingRef.current = true;
      setIsScrubbing(true);
      try {
        player.pause();
      } catch {}
      setCurrentTime(timeFromSeekX(clampedX));
    },
    [measureSeekTrack, playbackUrl, player, timeFromSeekX],
  );

  const moveSeek = useCallback(
    (x: number) => {
      if (!isScrubbingRef.current) return;
      const clampedX = Math.max(0, Math.min(x, seekTrackWidthRef.current || x));
      lastSeekXRef.current = clampedX;
      setCurrentTime(timeFromSeekX(clampedX));
    },
    [timeFromSeekX],
  );

  const endSeek = useCallback(
    (x: number) => {
      if (!isScrubbingRef.current) return;
      const width = seekTrackWidthRef.current;
      // Android can report a bad locationX (often 0) on release — keep last good x.
      const safeX =
        width > 0 && x >= 0 && x <= width + 1 ? x : lastSeekXRef.current;
      const clamped = timeFromSeekX(safeX);
      try {
        player.currentTime = clamped;
      } catch {}
      setCurrentTime(clamped);
      lastTimeRef.current = clamped;
      if (durationRef.current > 0) {
        jumpProgress(Math.min(1, clamped / durationRef.current));
      }
      isScrubbingRef.current = false;
      setIsScrubbing(false);
      if (wasPlayingBeforeScrubRef.current) {
        setIsPaused(false);
        try {
          player.muted = !(frameShownRef.current || soundFallbackRef.current);
        } catch {}
        try {
          player.play();
        } catch {}
      }
    },
    [jumpProgress, player, timeFromSeekX],
  );

  const onSeekTrackLayout = useCallback(
    (e: LayoutChangeEvent) => {
      seekTrackWidthRef.current = e.nativeEvent.layout.width;
      measureSeekTrack();
    },
    [measureSeekTrack],
  );

  const seekPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () =>
          !!playbackUrl && durationRef.current > 0,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          measureSeekTrack();
          beginSeek(seekXFromPageX(evt.nativeEvent.pageX));
        },
        onPanResponderMove: (evt) => {
          moveSeek(seekXFromPageX(evt.nativeEvent.pageX));
        },
        onPanResponderRelease: (evt) => {
          endSeek(seekXFromPageX(evt.nativeEvent.pageX));
        },
        onPanResponderTerminate: (evt) => {
          endSeek(seekXFromPageX(evt.nativeEvent.pageX));
        },
      }),
    [beginSeek, endSeek, measureSeekTrack, moveSeek, playbackUrl, seekXFromPageX],
  );

  const cityState = [reel.business?.city, reel.business?.state]
    .filter(Boolean)
    .join(", ");
  const categoryName = reel.category?.name?.trim() || "";
  const businessAvatarUri = resolveApiImageUrl(reel.business?.image_url);
  // Staff who posted it (null: owner / Freshy / left) — shown under the business
  const postedByName = reel.posted_by?.name?.trim() || "";
  const postedByAvatarUri = resolveApiImageUrl(reel.posted_by?.image_url);
  // Member tagged on the reel (shared video / member's own Ambassador reel)
  const featuredMemberName = reel.featured_member?.name?.trim() || "";
  const featuredMemberUsername = reel.featured_member?.username?.trim() || "";
  const shopProduct = reel.product ?? null;
  // Shop & Earn: a retailer's product, bought on the retailer's own site
  const retailerItem = useMemo(
    () => normalizeReelRetailerProduct(reel.retailer_product),
    [reel.retailer_product],
  );
  // The server sends null when a reel can't be shared (retailer products)
  const canShare = reel.share_url !== null;
  // Closed classes (started / unpublished, or 404 when opened) hide their card
  const showReelClass =
    !classUnavailable && isReelClassOpen(reel.master_class);
  // Sale price is what the buyer pays; regular shown crossed out
  const productUnit = useMemo(
    () => (shopProduct ? getUnitPrice(normalizeShopProduct(shopProduct)) : null),
    [shopProduct],
  );
  const productPrice = productUnit ? formatShopPrice(productUnit.price) : "";
  const router = useRouter();

  const distance =
    reel.distance_mi != null
      ? `${Number(reel.distance_mi).toFixed(1)} mi`
      : null;
  const seekProgress =
    duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const headerTop =
    topInset + FEED_TABS_TOP + (isPreview ? moderateHeightScale(28) : 0);
  const videoShift = reelVideoShift(
    reel.video?.width,
    reel.video?.height,
    itemHeight,
    headerTop + TOP_ICON_SIZE + moderateHeightScale(6),
  );
  const videoPosition = { top: videoShift, bottom: -videoShift };

  return (
    <View style={[styles.item, { height: itemHeight }]}>
      {posterUrl ? (
        // The reel's own picture, blurred, in place of black bars around it
        <>
          <AppImage
            uri={posterUrl}
            style={styles.poster}
            resizeMode="cover"
            blurRadius={30}
            transition={0}
            fallback={<View />}
          />
          <View style={styles.backdropShade} />
        </>
      ) : null}
      {playbackUrl && playerLoaded ? (
        <VideoView
          player={player}
          style={[styles.video, videoPosition]}
          // Whole video, never zoomed (client 12-30): phones are taller than
          // 9:16, so filling the screen cut logos and text off the sides
          contentFit="contain"
          nativeControls={false}
          // SurfaceView + overlays often freeze playback on Android.
          {...(Platform.OS === "android"
            ? { surfaceType: "textureView" as const }
            : null)}
          onFirstFrameRender={onFirstFrameRender}
        />
      ) : null}
      {showPoster && posterUrl ? (
        <AppImage
          uri={posterUrl}
          style={[styles.poster, videoPosition]}
          resizeMode="contain"
          transition={0}
        />
      ) : null}

      <Pressable
        style={[
          styles.tapLayer,
          // Keep header controls (back / menu) clear of the play-pause layer.
          { top: topInset + moderateHeightScale(52) },
        ]}
        onPress={handleTogglePlayPause}
        accessibilityRole="button"
        accessibilityLabel={isPaused ? t("play") : t("pause")}
      />

      {centerIcon ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.centerPlayPause, { opacity: centerIconOpacity }]}
        >
          <View style={styles.centerPlayPauseCircle}>
            <MaterialIcons
              name={centerIcon}
              size={moderateWidthScale(40)}
              color={theme.white}
            />
          </View>
        </Animated.View>
      ) : null}

      {isPreview ? (
        <View
          style={[
            styles.viewModeBanner,
            { paddingTop: topInset + moderateHeightScale(2) },
          ]}
          pointerEvents="box-none"
        >
          {Platform.OS === "ios" ? (
            <BlurView
              intensity={18}
              tint="dark"
              style={styles.viewModeBannerBlur}
            />
          ) : null}
          <View style={styles.viewModeBannerOverlay} />
          <View style={styles.viewModeBannerContent}>
            <Text style={styles.viewModeBannerText} numberOfLines={1}>
              {t("viewingAsViewer")}
            </Text>
            <TouchableOpacity
              onPress={onBack}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.viewModeExitText}>{t("exitViewAs")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      <LinearGradient
        pointerEvents="none"
        colors={[`${theme.black}55`, `${theme.black}00`]}
        locations={[0, 1]}
        style={styles.topShade}
      />

      <View
        pointerEvents="box-none"
        style={[
          styles.topBar,
          {
            top: headerTop,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={onBack}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <MaterialIcons
            name="arrow-back"
            style={rtlMirror()}
            size={moderateWidthScale(20)}
            color={theme.white}
          />
        </TouchableOpacity>

        {showFeedTabs && onFeedTabChange && onChallengesPress ? (
          // Tabs replace the brand so all three fit between the corner icons
          <FeedTabsBar
            feedTab={feedTab}
            categoryScoped={categoryScoped}
            onFeedTabChange={onFeedTabChange}
            onChallengesPress={onChallengesPress}
            styles={styles}
            theme={theme}
          />
        ) : (
          <View style={styles.brandLeft} pointerEvents="none">
            <LeafLogo
              width={moderateWidthScale(22)}
              height={moderateWidthScale(22)}
              color1={theme.orangeBrown}
              color2={theme.white}
            />
            <View style={styles.brandTextCol}>
              <Text style={styles.brandTitle}>FRESHPASS</Text>
              <Text style={styles.brandTagline} numberOfLines={1}>
                {t("alwaysReadyAlwaysYou")}
              </Text>
            </View>
          </View>
        )}

        {canPublish && onPublish ? (
          <TouchableOpacity
            style={[
              styles.previewPublishBtn,
              publishing && styles.previewPublishBtnDisabled,
            ]}
            onPress={onPublish}
            disabled={publishing}
            activeOpacity={0.85}
          >
            {publishing ? (
              <ActivityIndicator size="small" color={theme.buttonText} />
            ) : (
              <Text style={styles.previewPublishText}>{t("publish")}</Text>
            )}
          </TouchableOpacity>
        ) : showAsCustomer ? (
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => onMore(reel)}
            disabled={socialLocked}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel={t("reelOptions")}
          >
            <MaterialIcons
              name="more-vert"
              size={moderateWidthScale(20)}
              color={theme.white}
            />
          </TouchableOpacity>
        ) : onDelete ? (
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => onDelete(reel)}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel={t("deleteReel")}
          >
            <MaterialIcons
              name="delete-outline"
              size={moderateWidthScale(20)}
              color={theme.white}
            />
          </TouchableOpacity>
        ) : showFeedTabs ? (
          <View style={styles.feedTabsSpacer} pointerEvents="none" />
        ) : null}
      </View>

      {challenge?.kind === "winner" ? (
        // Keeps the gold header readable on bright videos
        <LinearGradient
          pointerEvents="none"
          colors={[`${theme.black}CC`, `${theme.black}80`, `${theme.black}00`]}
          locations={[0, 0.6, 1]}
          style={[
            styles.wcWinnerShade,
            { height: topInset + moderateHeightScale(230) },
          ]}
        />
      ) : null}

      {challenge?.kind === "winner" ? (
        <View
          pointerEvents="none"
          style={[
            styles.wcWinnerHeader,
            { top: topInset + FEED_TABS_TOP + TOP_ICON_SIZE + moderateHeightScale(10) },
          ]}
        >
          <View style={styles.wcWinnerBadge}>
            <MaterialIcons
              name="emoji-events"
              size={moderateWidthScale(13)}
              color={theme.goldenBuy}
            />
            <Text style={styles.wcWinnerBadgeText} numberOfLines={1}>
              {t("wcFeedWinnerBadge")}
            </Text>
          </View>
          {!!challenge.categoryName && (
            <Text style={styles.wcWinnerTitle} numberOfLines={2}>
              {challenge.categoryName}
            </Text>
          )}
          <View style={styles.wcVotesPill}>
            <MaterialIcons
              name="emoji-events"
              size={moderateWidthScale(14)}
              color={theme.darkGreen}
            />
            <Text style={styles.wcVotesPillText} numberOfLines={1}>
              {t("wcFeedVotesReceived", {
                count: challenge.votes,
                votes: challenge.votes.toLocaleString(),
              })}
            </Text>
          </View>
          <Text style={styles.wcSpotlightText}>{t("wcFeedSundaySpotlight")}</Text>
        </View>
      ) : null}

      <LinearGradient
        pointerEvents="none"
        colors={[
          `${theme.black}00`,
          `${theme.black}73`,
          `${theme.black}D9`,
        ]}
        locations={[0, 0.4, 1]}
        style={styles.bottomShade}
      />

      <LinearGradient
        pointerEvents="none"
        colors={[`${theme.black}00`, `${theme.black}55`]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.sideShade}
      />

      <View
        style={styles.sideActions}
        pointerEvents={socialLocked ? "none" : "auto"}
      >
        <TouchableOpacity style={styles.sideBtn} ph-label="reel_like" onPress={() => onLike(reel)}>
          <View style={styles.sideIconWrap}>
            <MaterialIcons
              name={reel.viewer?.liked ? "favorite" : "favorite-border"}
              size={moderateWidthScale(26)}
              color={reel.viewer?.liked ? theme.red : theme.white}
            />
          </View>
          <Text style={styles.sideCount}>
            {formatCount(reel.stats?.likes ?? 0)}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.sideBtn}
          ph-label="reel_comment"
          onPress={() => onComment(reel)}
        >
          <View style={styles.sideIconWrap}>
            <MaterialIcons
              name="chat-bubble-outline"
              size={moderateWidthScale(24)}
              color={theme.white}
            />
          </View>
          <Text style={styles.sideCount}>
            {formatCount(reel.stats?.comments ?? 0)}
          </Text>
        </TouchableOpacity>
        {!freshyLook && canShare ? (
        <TouchableOpacity style={styles.sideBtn} ph-label="reel_share" onPress={() => onShare(reel)}>
          <View style={styles.sideIconWrap}>
            <MaterialIcons
              name="share"
              size={moderateWidthScale(24)}
              color={theme.white}
            />
          </View>
          <Text style={styles.sideCount}>
            {formatCount(reel.stats?.shares ?? 0)}
          </Text>
        </TouchableOpacity>
        ) : null}
        {showAsCustomer && !freshyLook ? (
          <TouchableOpacity style={styles.sideBtn} ph-label="reel_save" onPress={() => onSave(reel)}>
            <View style={styles.sideIconWrap}>
              <MaterialIcons
                name={reel.viewer?.saved ? "bookmark" : "bookmark-border"}
                size={moderateWidthScale(24)}
                color={reel.viewer?.saved ? theme.orangeBrown : theme.white}
              />
            </View>
            <Text style={styles.sideCount}>
              {formatCount(reel.stats?.saves ?? 0)}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View
        style={[
          styles.bottomMeta,
          {
            bottom: bottomInset + SEEK_BAR_CLEARANCE,
          },
        ]}
        pointerEvents={socialLocked ? "none" : "auto"}
      >
        <View style={styles.metaHeaderRow}>
          <View style={styles.metaHeaderLeft}>
            <View style={styles.businessRow}>
              {freshyLook ? (
                <>
                  <TouchableOpacity
                    onPress={() => onProfile(reel)}
                    style={styles.freshyAvatarRing}
                    accessibilityRole="button"
                    accessibilityLabel={reel.business?.title || "Freshy"}
                  >
                    {businessAvatarUri ? (
                      <AppImage
                        uri={businessAvatarUri}
                        style={styles.freshyAvatar}
                      />
                    ) : (
                      <View style={[styles.freshyAvatar, styles.freshyAvatarEmpty]}>
                        <LeafLogo
                          width={moderateWidthScale(26)}
                          height={moderateWidthScale(26)}
                          color1={theme.orangeBrown}
                          color2={theme.white}
                        />
                      </View>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.freshyNameCol}
                    onPress={() => onProfile(reel)}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                  >
                    <View style={styles.freshyNameRow}>
                      <Text style={styles.freshyName} numberOfLines={1}>
                        {reel.business?.title || "Freshy"}
                      </Text>
                      <VerifiedTick size={moderateWidthScale(20)} />
                    </View>
                    <Text style={styles.freshySubtitle} numberOfLines={1}>
                      {t("freshyOfficialFreshPass")}
                    </Text>
                  </TouchableOpacity>
                </>
              ) : showAsOwner ? (
                <>
                  {businessAvatarUri ? (
                    <AppImage
                      uri={businessAvatarUri}
                      style={styles.avatar}
                    />
                  ) : (
                    <View
                      style={[
                        styles.avatar,
                        { alignItems: "center", justifyContent: "center" },
                      ]}
                    >
                      <MaterialIcons
                        name="storefront"
                        size={moderateWidthScale(18)}
                        color={theme.lightGreen}
                      />
                    </View>
                  )}
                  <Text style={styles.businessName} numberOfLines={1}>
                    {reel.business?.title || ""}
                  </Text>
                  <View style={styles.officialBadge}>
                    <MaterialIcons
                      name="check"
                      size={moderateWidthScale(11)}
                      color={theme.white}
                    />
                  </View>
                </>
              ) : (
                <>
                  <TouchableOpacity onPress={() => onProfile(reel)}>
                    {businessAvatarUri ? (
                      <AppImage
                        uri={businessAvatarUri}
                        style={styles.avatar}
                      />
                    ) : (
                      <View
                        style={[
                          styles.avatar,
                          { alignItems: "center", justifyContent: "center" },
                        ]}
                      >
                        <MaterialIcons
                          name="storefront"
                          size={moderateWidthScale(18)}
                          color={theme.lightGreen}
                        />
                      </View>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{
                      flexShrink: 1,
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                    onPress={() => onProfile(reel)}
                  >
                    <Text style={styles.businessName} numberOfLines={1}>
                      {reel.business?.title || ""}
                    </Text>
                    <View style={styles.officialBadge}>
                      <MaterialIcons
                        name="check"
                        size={moderateWidthScale(11)}
                        color={theme.white}
                      />
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.followBtn}
                    ph-label="reel_follow"
                    onPress={() => onFollow(reel)}
                    hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
                  >
                    <Text style={styles.followText}>
                      {reel.viewer?.following ? t("following") : t("follow")}
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </View>

            {!!postedByName && (
              <TouchableOpacity
                style={styles.postedByRow}
                onPress={() => onPostedBy(reel)}
                disabled={showAsOwner}
                activeOpacity={0.7}
              >
                {postedByAvatarUri ? (
                  <AppImage
                    uri={postedByAvatarUri}
                    style={styles.postedByAvatar}
                  />
                ) : (
                  <View
                    style={[styles.postedByAvatar, styles.postedByAvatarEmpty]}
                  >
                    <MaterialIcons
                      name="person"
                      size={moderateWidthScale(13)}
                      color={theme.white}
                    />
                  </View>
                )}
                <Text style={styles.postedByName} numberOfLines={1}>
                  {postedByName}
                </Text>
              </TouchableOpacity>
            )}

            {!!featuredMemberName && (
              <TouchableOpacity
                style={styles.postedByRow}
                onPress={() => onMemberPress(reel)}
                disabled={!featuredMemberUsername || socialLocked}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                accessibilityRole={featuredMemberUsername ? "button" : "text"}
              >
                <View
                  style={[styles.postedByAvatar, styles.postedByAvatarEmpty]}
                >
                  <MaterialIcons
                    name={reel.posted_by_member ? "star" : "local-offer"}
                    size={moderateWidthScale(12)}
                    color={theme.white}
                  />
                </View>
                <Text style={styles.postedByName} numberOfLines={1}>
                  {reel.posted_by_member
                    ? t("srPostedByMember", { name: featuredMemberName })
                    : t("srFeaturingMember", { name: featuredMemberName })}
                </Text>
              </TouchableOpacity>
            )}

            {/* FreshPass removed the sound (copyright) */}
            {reel.video?.audio_muted === true && (
              <View style={styles.metaRow}>
                <View style={styles.metaItem}>
                  <MaterialIcons
                    name="volume-off"
                    size={moderateWidthScale(14)}
                    color={theme.white85}
                  />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {t("reelNoSound")}
                  </Text>
                </View>
              </View>
            )}

            {(cityState || !!categoryName) && !freshyLook && !challenge && (
              <View style={styles.metaRow}>
                {!!cityState && (
                  <View style={styles.metaItem}>
                    <MaterialIcons
                      name="place"
                      size={moderateWidthScale(13)}
                      color={theme.white85}
                    />
                    <Text
                      style={styles.metaText}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {cityState}
                    </Text>
                  </View>
                )}
                {!!categoryName && (
                  <Text
                    style={styles.metaCategoryText}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {categoryName}
                  </Text>
                )}
              </View>
            )}

            {reel.promotion ? (
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.promoPill}
                onPress={() =>
                  router.push({
                    pathname: "/(main)/offerDetail",
                    params: {
                      id: String(reel.promotion!.id),
                      source: "reel",
                    },
                  } as any)
                }
                accessibilityRole="button"
                accessibilityLabel={reel.promotion.chip_label ?? reel.promotion.title}
              >
                <MaterialIcons
                  name="local-offer"
                  size={moderateWidthScale(13)}
                  color={theme.black}
                />
                <Text style={styles.promoText} numberOfLines={1}>
                  {reel.promotion.chip_label ?? reel.promotion.savings_label ?? reel.promotion.title}
                </Text>
                <MaterialIcons
                  name="chevron-right"
                  size={moderateWidthScale(14)}
                  color={theme.black}
                />
              </TouchableOpacity>
            ) : !!reel.promotion_text?.trim() ? (
              <View style={styles.promoPill}>
                <MaterialIcons
                  name="local-offer"
                  size={moderateWidthScale(13)}
                  color={theme.black}
                />
                <Text style={styles.promoText} numberOfLines={1}>
                  {reel.promotion_text.trim()}
                </Text>
              </View>
            ) : null}

            {challenge?.kind === "winner" ? (
              <Text style={styles.caption} numberOfLines={2}>
                {t("wcFeedCongrats")}
              </Text>
            ) : !!reel.caption && (
              <TextWithEmoji style={styles.caption} numberOfLines={3}>
                {reel.caption}
              </TextWithEmoji>
            )}
          </View>
        </View>

        {/* Owners see the attached product too (no Shop Now / close) */}
        {shopProduct && (showAsOwner || !productDismissed) ? (
          <View style={styles.productCardWrap}>
            <View style={styles.productCard}>
              <View style={styles.productThumb}>
                {shopProduct.imageUri ? (
                  <AppImage
                    uri={shopProduct.imageUri}
                    style={{ width: "100%", height: "100%" }}
                    resizeMode="contain"
                  />
                ) : (
                  <MaterialIcons
                    name="shopping-bag"
                    size={moderateWidthScale(24)}
                    color={theme.black}
                  />
                )}
              </View>
              <View style={styles.productBody}>
                <Text style={styles.productTitle} numberOfLines={1}>
                  {shopProduct.name}
                </Text>
                {!!shopProduct.description && (
                  <Text style={styles.productDesc} numberOfLines={2}>
                    {shopProduct.description}
                  </Text>
                )}
                <Text style={styles.productPrice}>
                  {productPrice}
                  {productUnit?.onSale ? "  " : null}
                  {productUnit?.onSale ? (
                    <Text style={styles.productPriceRegular}>
                      {formatShopPrice(productUnit.regular)}
                    </Text>
                  ) : null}
                </Text>
              </View>
              {showAsOwner ? (
                <View style={styles.productOnReelPill}>
                  <MaterialIcons
                    name="link"
                    size={moderateWidthScale(14)}
                    color={theme.white}
                  />
                  <Text style={styles.productOnReelText}>
                    {t("productOnReel")}
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.shopBtn}
                  activeOpacity={0.85}
                  ph-label="reel_open_product"
                  onPress={() => onOpenProduct(reel)}
                >
                  <MaterialIcons
                    name="shopping-cart"
                    size={moderateWidthScale(14)}
                    color={theme.white}
                  />
                  <Text style={styles.shopBtnText}>{t("shopNow")}</Text>
                </TouchableOpacity>
              )}
            </View>
            {showAsCustomer ? (
              <TouchableOpacity
                style={styles.productClose}
                activeOpacity={0.8}
                hitSlop={10}
                onPress={() => onDismissProduct?.(reel.id)}
                accessibilityLabel={t("close")}
              >
                <MaterialIcons
                  name="close"
                  size={moderateWidthScale(16)}
                  color={theme.black}
                />
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {retailerItem ? (
          <View style={styles.productCardWrap}>
            {/* Commission notice: one short readable line on the reel,
                word for word (client 12-18). Stays when the card is closed. */}
            {retailerItem.disclosure ? (
              <Text style={styles.retailerDisclosure} numberOfLines={2}>
                {retailerItem.disclosure}
              </Text>
            ) : null}
            {showAsOwner || !productDismissed ? (
              <View>
                <View style={styles.productCard}>
                  <View style={styles.productThumb}>
                    {retailerItem.product.imageUri ? (
                      <AppImage
                        uri={retailerItem.product.imageUri}
                        style={{ width: "100%", height: "100%" }}
                        resizeMode="contain"
                      />
                    ) : (
                      <MaterialIcons
                        name="shopping-bag"
                        size={moderateWidthScale(24)}
                        color={theme.black}
                      />
                    )}
                  </View>
                  <View style={styles.productBody}>
                    {retailerItem.product.retailer.name ? (
                      <Text style={styles.productDesc} numberOfLines={1}>
                        {retailerItem.product.retailer.name}
                      </Text>
                    ) : null}
                    <Text style={styles.productTitle} numberOfLines={2}>
                      {retailerItem.product.name}
                    </Text>
                    {retailerItem.product.price != null ? (
                      <Text style={styles.productPrice}>
                        {shopEarnMoney(retailerItem.product.price)}
                      </Text>
                    ) : null}
                  </View>
                  {showAsOwner ? (
                    <View style={styles.productOnReelPill}>
                      <MaterialIcons
                        name="link"
                        size={moderateWidthScale(14)}
                        color={theme.white}
                      />
                      <Text style={styles.productOnReelText}>
                        {t("productOnReel")}
                      </Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.shopBtn}
                      activeOpacity={0.85}
                      ph-label="reel_open_retailer_product"
                      onPress={() =>
                        router.push({
                          pathname: "/(main)/marketplace/retailerProduct",
                          params: {
                            productId: String(retailerItem.product.id),
                            ...(retailerItem.promotion_id != null && {
                              promotionId: String(retailerItem.promotion_id),
                            }),
                          },
                        } as any)
                      }
                    >
                      <MaterialIcons
                        name="shopping-bag"
                        size={moderateWidthScale(14)}
                        color={theme.white}
                      />
                      <Text style={styles.shopBtnText}>{t("shopNow")}</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {showAsCustomer ? (
                  <TouchableOpacity
                    style={styles.productClose}
                    activeOpacity={0.8}
                    hitSlop={10}
                    onPress={() => onDismissProduct?.(reel.id)}
                    accessibilityLabel={t("close")}
                  >
                    <MaterialIcons
                      name="close"
                      size={moderateWidthScale(16)}
                      color={theme.black}
                    />
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {reel.master_class && showReelClass && !shopProduct && (showAsOwner || !productDismissed) ? (
          <View style={styles.productCardWrap}>
            <View style={styles.productCard}>
              <View style={styles.productThumb}>
                {(reel.master_class.media?.thumbnail_url ?? (reel.master_class.media?.type === "image" ? reel.master_class.media.url : null)) ? (
                  <AppImage
                    uri={(reel.master_class.media!.thumbnail_url ?? reel.master_class.media!.url)!}
                    style={{ width: "100%", height: "100%" }}
                    resizeMode="cover"
                  />
                ) : (
                  <MaterialIcons
                    name="school"
                    size={moderateWidthScale(24)}
                    color={theme.black}
                  />
                )}
              </View>
              <View style={styles.productBody}>
                <Text style={styles.productTitle} numberOfLines={1}>
                  {reel.master_class.title}
                </Text>
                {!!reel.master_class.date && (
                  <Text style={styles.productDesc} numberOfLines={1}>
                    {reel.master_class.date}{reel.master_class.time ? ` · ${reel.master_class.time}` : ""}
                  </Text>
                )}
                <Text style={styles.productPrice}>
                  {reel.master_class.enrollment_price != null
                    ? `$${Number(reel.master_class.enrollment_price).toFixed(2)}`
                    : reel.master_class.price != null
                      ? `$${Number(reel.master_class.price).toFixed(2)}`
                      : ""}
                  {reel.master_class.seats_left != null ? (
                    <Text style={styles.productDesc}>
                      {"  "}{reel.master_class.seats_left} {t("seatsLeft")}
                    </Text>
                  ) : null}
                </Text>
              </View>
              {showAsOwner ? (
                <View style={styles.productOnReelPill}>
                  <MaterialIcons
                    name="link"
                    size={moderateWidthScale(14)}
                    color={theme.white}
                  />
                  <Text style={styles.productOnReelText}>
                    {t("classOnReel")}
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.shopBtn}
                  activeOpacity={0.85}
                  onPress={() => {
                    router.push({
                      pathname: "/(main)/classes/detail" as any,
                      params: { id: reel.master_class!.id },
                    });
                  }}
                >
                  <MaterialIcons
                    name={reel.master_class.can_enroll ? "school" : "check-circle"}
                    size={moderateWidthScale(14)}
                    color={theme.white}
                  />
                  <Text style={styles.shopBtnText}>
                    {reel.master_class.can_enroll ? t("enrollNow") : t("viewClass")}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            {showAsCustomer ? (
              <TouchableOpacity
                style={styles.productClose}
                activeOpacity={0.8}
                hitSlop={10}
                onPress={() => onDismissProduct?.(reel.id)}
                accessibilityLabel={t("close")}
              >
                <MaterialIcons
                  name="close"
                  size={moderateWidthScale(16)}
                  color={theme.black}
                />
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {challenge?.kind === "vote" ? (
          <View style={styles.wcVoteWrap}>
            <TouchableOpacity
              style={[
                styles.wcVoteBtn,
                challenge.state === "voted" && styles.wcVoteBtnVoted,
                (challenge.state === "taken" || challenge.state === "closed") &&
                  styles.wcVoteBtnMuted,
              ]}
              ph-label="reel_challenge_vote"
              onPress={() => onVote?.(reel)}
              disabled={challenge.state !== "can" || challenge.busy || !onVote}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{
                disabled: challenge.state !== "can" || challenge.busy,
                busy: challenge.busy,
              }}
            >
              {challenge.busy ? (
                <ActivityIndicator size="small" color={theme.darkGreen} />
              ) : (
                <>
                  <MaterialIcons
                    name={
                      challenge.state === "can"
                        ? "emoji-events"
                        : challenge.state === "voted"
                          ? "check"
                          : challenge.state === "closed"
                            ? "schedule"
                            : "how-to-vote"
                    }
                    size={moderateWidthScale(17)}
                    color={
                      challenge.state === "can"
                        ? theme.darkGreen
                        : challenge.state === "voted"
                          ? theme.goldenBuy
                          : theme.white70
                    }
                  />
                  <Text
                    style={[
                      styles.wcVoteText,
                      challenge.state === "voted" && styles.wcVoteTextVoted,
                      (challenge.state === "taken" ||
                        challenge.state === "closed") &&
                        styles.wcVoteTextMuted,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {challenge.state === "can"
                      ? t("wcFeedVote")
                      : challenge.state === "voted"
                        ? t("wcFeedYouVoted")
                        : challenge.state === "taken"
                          ? t("wcFeedAlreadyVoted")
                          : challenge.opensDay
                            ? t("wcFeedVotingOpensDay", { day: challenge.opensDay })
                            : t("wcFeedVotingOpensSoon")}
                  </Text>
                </>
              )}
            </TouchableOpacity>
            <Text style={styles.wcVoteHint}>{t("wcFeedOneVotePerCategory")}</Text>
          </View>
        ) : showAsCustomer && !freshyLook ? (
          <View style={styles.ctaRow}>
            {/* Freshy = admin news / ads: no look to try on */}
            {!reel.is_freshy ? (
              <TouchableOpacity
                style={[
                  styles.ctaPrimary,
                  challenge?.kind === "winner" && styles.wcWinnerPrimary,
                ]}
                ph-label="reel_want_this_look"
                onPress={() => onWantLook(reel)}
                activeOpacity={0.85}
              >
                <MaterialIcons
                  name="auto-awesome"
                  size={moderateWidthScale(16)}
                  color={theme.buttonText}
                />
                <Text style={styles.ctaPrimaryText}>{t("iWantThisLook")}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[
                styles.ctaSecondary,
                challenge?.kind === "winner" && styles.wcWinnerSecondary,
              ]}
              onPress={() => onProfile(reel)}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.ctaSecondaryText,
                  challenge?.kind === "winner" && styles.wcWinnerSecondaryText,
                ]}
              >
                {t("viewProfile")}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {challenge?.kind === "winner" && challenge.hasMore ? (
          <Text style={styles.wcSwipeHint}>{t("wcFeedSwipeWinners")}</Text>
        ) : null}

        {!freshyLook && !challenge ? (
        <View style={styles.pillsRow}>
          {!!reel.look_tag?.trim() && (
            <View style={styles.pill}>
              <MaterialIcons
                name="auto-awesome"
                size={moderateWidthScale(12)}
                color={theme.white}
              />
              <Text
                style={styles.pillText}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {reel.look_tag.trim()}
              </Text>
            </View>
          )}
          {!!categoryName && (
            <View style={styles.pill}>
              <MaterialIcons
                name="content-cut"
                size={moderateWidthScale(12)}
                color={theme.white}
              />
              <Text
                style={styles.pillCategoryText}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {categoryName}
              </Text>
            </View>
          )}
          {!!cityState && (
            <View style={styles.pill}>
              <MaterialIcons
                name="place"
                size={moderateWidthScale(12)}
                color={theme.white}
              />
              <Text
                style={styles.pillText}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {cityState}
              </Text>
            </View>
          )}
        </View>
        ) : null}
      </View>

      <View
        style={[
          styles.seekBarWrap,
          {
            paddingBottom: bottomInset,
          },
        ]}
      >
        {isScrubbing ? (
          <View style={styles.seekTimeRow}>
            <Text style={styles.seekTimeText}>
              {formatReelTime(currentTime)}
            </Text>
            <Text style={styles.seekTimeText}>
              {formatReelTime(duration)}
            </Text>
          </View>
        ) : null}
        <View
          ref={seekHitRef}
          style={styles.seekHitArea}
          onLayout={onSeekTrackLayout}
          {...seekPanResponder.panHandlers}
        >
          <View style={styles.seekTrack} pointerEvents="none">
            {isScrubbing ? (
              <View
                pointerEvents="none"
                style={[styles.seekFill, { width: `${seekProgress * 100}%` }]}
              />
            ) : (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.seekFill,
                  {
                    width: "100%",
                    transformOrigin: "left",
                    transform: [{ scaleX: progress }],
                  },
                ]}
              />
            )}
            {isScrubbing ? (
              <View
                pointerEvents="none"
                style={[styles.seekThumb, { left: `${seekProgress * 100}%` }]}
              />
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

/**
 * Memoised so opening a sheet or updating one reel's counters doesn't
 * re-render (and re-buffer) every other video in the pager.
 */
const ReelFeedItem = React.memo(ReelFeedItemBase);

export default function ReelsFeedScreen() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const { showBanner } = useNotificationContext();
  const user = useAppSelector((s) => s.user);
  const profileArea = useAppSelector((s) => s.completeProfile.area);
  const profileState = useAppSelector((s) => s.completeProfile.state);
  const hasSeenReelsSwipeGuide = useAppSelector(
    (s) => s.general.hasSeenReelsSwipeGuide,
  );
  const isGuest = user.isGuest;
  const isBusiness = user.userRole === "business";
  const ownerBusinessId = user.business_id ?? null;
  const [pageHeight, setPageHeight] = useState(WINDOW_HEIGHT);

  /**
   * Page height must equal the visible root layout — never Dimensions.screen
   * plus negative margins. That edge-offset hack oversized Android pages and
   * clipped tags + seek bar below the fold.
   */
  const onRootLayout = useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h > 0) {
      setPageHeight((prev) => (prev === h ? prev : h));
    }
  }, []);

  /**
   * Android reports insets.bottom=0 with navigationBarHidden / edge-to-edge,
   * but the gesture/nav region still covers the bottom. Keep overlays clear.
   */
  const feedBottomInset = Math.max(
    insets.bottom,
    Platform.OS === "android" ? moderateHeightScale(24) : moderateHeightScale(4),
  );

  /** Pause audio when leaving this screen or backgrounding the app. */
  const [isFeedFocused, setIsFeedFocused] = useState(true);
  const [isAppActive, setIsAppActive] = useState(
    AppState.currentState === "active",
  );

  useFocusEffect(
    useCallback(() => {
      setIsFeedFocused(true);

      navigation.setOptions({
        contentStyle: { flex: 1, backgroundColor: theme.black },
        ...(Platform.OS === "android"
          ? {
              statusBarTranslucent: true,
              statusBarStyle: "light",
              statusBarBackgroundColor: "transparent",
              navigationBarColor: theme.black,
            }
          : null),
      } as any);
      // iOS: only touch StatusBar when Info.plist has
      // UIViewControllerBasedStatusBarAppearance=NO (app uses RN StatusBar).
      if (Platform.OS === "android") {
        StatusBar.setBarStyle("light-content", true);
        StatusBar.setTranslucent(true);
        StatusBar.setBackgroundColor("transparent", true);
      } else {
        StatusBar.setBarStyle("light-content");
      }
      void SystemUI.setBackgroundColorAsync(theme.black);
      return () => {
        setIsFeedFocused(false);
        void SystemUI.setBackgroundColorAsync(theme.background);
      };
    }, [navigation, theme.background, theme.black]),
  );

  useEffect(() => {
    const onAppStateChange = (next: AppStateStatus) => {
      setIsAppActive(next === "active");
    };
    const sub = AppState.addEventListener("change", onAppStateChange);
    return () => sub.remove();
  }, []);

  const params = useLocalSearchParams<{
    category_id?: string;
    first_reel_id?: string;
    /** Opened from a notification tap: a missing reel says "Reel not found" */
    from_notification?: string;
    mode?: string;
    open_comments?: string;
    tab?: string;
  }>();
  const isPreviewMode = params.mode === "preview";
  /** Business Media Library → own published reels (vertical only, no report / category swipe). */
  // Staff can view all business reels here; changing one needs is_mine (canChangeReel)
  const isOwnerMode =
    params.mode === "owner" && (isBusiness || user.userRole === "staff");
  const shouldOpenComments = params.open_comments === "1";
  // Challenges is a customer tab; business opens the pro screen instead
  const initialTab: FeedTabKey =
    params.tab === "following"
      ? "following"
      : params.tab === "challenges" && !isBusiness && !isGuest
        ? "challenges"
        : "for_you";

  const [feedCategoryId, setFeedCategoryId] = useState<string | undefined>(
    params.category_id ? String(params.category_id) : undefined,
  );
  const [feedFirstReelId, setFeedFirstReelId] = useState<string | undefined>(
    params.first_reel_id ? String(params.first_reel_id) : undefined,
  );
  const categoryId = feedCategoryId;
  const firstReelId = feedFirstReelId;

  const [feedTab, setFeedTab] = useState<FeedTabKey>(initialTab);
  /** Challenges tab data: vote / winner state per reel (null until loaded). */
  const [challengeFeed, setChallengeFeed] = useState<ChallengeFeed | null>(
    null,
  );
  const [votingEntryId, setVotingEntryId] = useState<number | null>(null);
  const challengeFeedRef = useRef<ChallengeFeed | null>(null);
  challengeFeedRef.current = challengeFeed;
  /** One "load more" at a time on the Challenges tab */
  const challengeMoreRef = useRef(false);
  // A cached tab comes back at its saved reel: the list remounts per tab
  // (key) and starts there (initialScrollIndex) when the key matches.
  const [restoreScroll, setRestoreScroll] = useState<{
    key: string;
    index: number;
  } | null>(null);
  const [reels, setReels] = useState<FeedReel[]>([]);
  const reelsRef = useRef(reels);
  reelsRef.current = reels;
  const listRef = useRef<FlatList<FeedReel>>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [followingCount, setFollowingCount] = useState(0);
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [activeId, setActiveId] = useState<number | null>(
    firstReelId ? Number(firstReelId) : null,
  );
  const [categoryCards, setCategoryCards] = useState<ReelCategoryCard[]>([]);
  const [categoryToast, setCategoryToast] = useState<string | null>(null);
  const [showSwipeGuide, setShowSwipeGuide] = useState(false);
  const categorySwitchLockRef = useRef(false);
  const categoryToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [commentsReel, setCommentsReel] = useState<{
    id: number;
    count: number;
  } | null>(null);
  const [wantLookReel, setWantLookReel] = useState<FeedReel | null>(null);
  const [wantLookData, setWantLookData] = useState<ReelLookResponse | null>(
    null,
  );
  const [wantLookLoading, setWantLookLoading] = useState(false);
  const wantLookReelRef = useRef<FeedReel | null>(null);
  const wantLookDataRef = useRef<ReelLookResponse | null>(null);
  // Per-reel product card dismissals; screen-scoped so cards return when the feed is reopened.
  const [dismissedProductReelIds, setDismissedProductReelIds] = useState<
    Set<number>
  >(() => new Set());
  const [tryOnPickerVisible, setTryOnPickerVisible] = useState(false);
  const [tryOnPipeline, setTryOnPipeline] = useState<HairPipelineModalState>(
    INITIAL_HAIR_PIPELINE_STATE,
  );
  const tryOnPollSignal = useRef({ cancelled: false });
  const tryOnPipelineStartRef = useRef<number | null>(null);
  const tryOnPipelineIntervalRef = useRef<ReturnType<
    typeof setInterval
  > | null>(null);
  const openedCommentsFromParamRef = useRef(false);
  const firstReelUsedRef = useRef(false);
  /** R-17: keep a separate cursor/page per tab so switching doesn't lose place. */
  const tabCacheRef = useRef<{
    for_you: {
      reels: FeedReel[];
      cursor: string | null;
      hasMore: boolean;
      followingCount: number;
      requiresLogin: boolean;
      activeId: number | null;
      loaded: boolean;
    };
    following: {
      reels: FeedReel[];
      cursor: string | null;
      hasMore: boolean;
      followingCount: number;
      requiresLogin: boolean;
      activeId: number | null;
      loaded: boolean;
    };
    challenges: {
      reels: FeedReel[];
      cursor: string | null;
      hasMore: boolean;
      followingCount: number;
      requiresLogin: boolean;
      activeId: number | null;
      loaded: boolean;
    };
  }>({
    for_you: {
      reels: [],
      cursor: null,
      hasMore: false,
      followingCount: 0,
      requiresLogin: false,
      activeId: null,
      loaded: false,
    },
    following: {
      reels: [],
      cursor: null,
      hasMore: false,
      followingCount: 0,
      requiresLogin: false,
      activeId: null,
      loaded: false,
    },
    challenges: {
      reels: [],
      cursor: null,
      hasMore: false,
      followingCount: 0,
      requiresLogin: false,
      activeId: null,
      loaded: false,
    },
  });
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [optionsReel, setOptionsReel] = useState<FeedReel | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [previewStatus, setPreviewStatus] = useState<string | null>(null);
  // Staff can preview any business reel but only publish their own
  const [previewCanChange, setPreviewCanChange] = useState(true);
  /** R-24: unique reels that became active during the current category visit. */
  const categorySeenSetRef = useRef<Set<number>>(new Set());
  const dwellCategoryIdRef = useRef<string | undefined>(
    params.category_id ? String(params.category_id) : undefined,
  );
  const dwellFlushedRef = useRef(false);
  const feedTabRef = useRef(feedTab);
  feedTabRef.current = feedTab;
  const likeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLikeRef = useRef<{
    id: number;
    liked: boolean;
  } | null>(null);
  /** Cached so preview/owner loads don't refetch location every page. */
  const ownerLocationCacheRef = useRef<{
    city: string | null;
    state: string | null;
  } | null>(null);

  const emptyTabCache = useCallback(
    () => ({
      reels: [] as FeedReel[],
      cursor: null as string | null,
      hasMore: false,
      followingCount: 0,
      requiresLogin: false,
      activeId: null as number | null,
      loaded: false,
    }),
    [],
  );

  const beginCategoryVisit = useCallback((nextCategoryId?: string) => {
    dwellCategoryIdRef.current = nextCategoryId;
    categorySeenSetRef.current = new Set();
    dwellFlushedRef.current = false;
  }, []);

  const flushCategoryDwell = useCallback(() => {
    const cat = dwellCategoryIdRef.current;
    // Freshy is not a real category: nothing to report
    if (!cat || isFreshySection(cat) || dwellFlushedRef.current) return;
    dwellFlushedRef.current = true;
    const reelsSeen = Math.min(500, categorySeenSetRef.current.size);
    void reportCategoryDwell(cat, reelsSeen);
  }, []);

  const ensureOwnerBusinessLocation = useCallback(async () => {
    if (ownerLocationCacheRef.current) {
      return ownerLocationCacheRef.current;
    }
    const fromProfile = {
      city: profileArea?.trim() || null,
      state: profileState?.trim() || null,
    };
    if (fromProfile.city || fromProfile.state) {
      ownerLocationCacheRef.current = fromProfile;
      return fromProfile;
    }
    try {
      const response = await ApiService.get<{
        success: boolean;
        data?: { city?: string | null; state?: string | null };
      }>(businessEndpoints.moduleData("business-location"));
      const loc = {
        city: response?.data?.city?.trim() || null,
        state: response?.data?.state?.trim() || null,
      };
      ownerLocationCacheRef.current = loc;
      return loc;
    } catch (error) {
      Logger.error("Failed to load business location for reel preview:", error);
      const empty = { city: null, state: null };
      ownerLocationCacheRef.current = empty;
      return empty;
    }
  }, [profileArea, profileState]);

  const coords = useMemo(() => {
    const lat = user.location?.lat;
    const lng = user.location?.long;
    if (lat == null || lng == null) return undefined;
    return { latitude: lat, longitude: lng };
  }, [user.location?.lat, user.location?.long]);

  /** Bumped by every fresh (non-append) load; older responses are dropped. */
  const loadSeqRef = useRef(0);

  const loadPage = useCallback(
    async (nextCursor?: string | null, append = false) => {
      const seq = append ? loadSeqRef.current : ++loadSeqRef.current;
      const isStale = () => seq !== loadSeqRef.current;
      if (!append) setLoading(true);
      try {
        if (isPreviewMode && firstReelId && !append) {
          const [owner, location] = await Promise.all([
            getMyReel(firstReelId),
            ensureOwnerBusinessLocation(),
          ]);
          if (isStale()) return;
          const mapped = mapOwnerReelToFeedReel(owner, {
            id: Number(owner.business_id || ownerBusinessId || 0),
            title: user.business_name || "",
            image_url: user.profile_image_url,
            city: location.city,
            state: location.state,
          });
          setReels([mapped]);
          setCursor(null);
          setHasMore(false);
          setPreviewStatus(owner.status);
          setPreviewCanChange(canChangeReel(owner, user.userRole));
          setActiveId(mapped.id);
          return;
        }
        if (isOwnerMode) {
          const location = await ensureOwnerBusinessLocation();
          const businessMeta: OwnerBusinessMeta = {
            id: Number(ownerBusinessId || 0),
            title: user.business_name || "",
            image_url: user.profile_image_url,
            city: location.city,
            state: location.state,
          };
          const pageToLoad = append ? Number(nextCursor) || 2 : 1;
          const { reels: pageReels, meta } = await listMyReels(
            pageToLoad,
            "published",
            REELS_MINE_PER_PAGE,
          );
          if (isStale()) return;
          let mapped = pageReels.map((owner) =>
            mapOwnerReelToFeedReel(owner, {
              id: Number(owner.business_id || businessMeta.id),
              title: businessMeta.title,
              image_url: businessMeta.image_url,
              city: businessMeta.city,
              state: businessMeta.state,
            }),
          );
          if (!append && firstReelId) {
            const targetId = Number(firstReelId);
            const idx = mapped.findIndex((r) => r.id === targetId);
            if (idx > 0) {
              const [picked] = mapped.splice(idx, 1);
              mapped = [picked, ...mapped];
            } else if (idx < 0) {
              try {
                const owner = await getMyReel(firstReelId);
                if (owner.status === "published") {
                  const picked = mapOwnerReelToFeedReel(owner, {
                    id: Number(owner.business_id || businessMeta.id),
                    title: businessMeta.title,
                    image_url: businessMeta.image_url,
                    city: businessMeta.city,
                    state: businessMeta.state,
                  });
                  mapped = [
                    picked,
                    ...mapped.filter((r) => r.id !== picked.id),
                  ];
                }
              } catch (error) {
                Logger.error(
                  "Failed to load first owner reel for library viewer:",
                  error,
                );
              }
            }
          }
          if (isStale()) return;
          mapped = uniqueById(mapped);
          setReels((prev) => {
            const merged = append
              ? [
                  ...prev,
                  ...mapped.filter((r) => !prev.some((x) => x.id === r.id)),
                ]
              : mapped;
            return merged;
          });
          const currentPage = meta.current_page ?? pageToLoad;
          setCursor(meta.has_more ? String(currentPage + 1) : null);
          setHasMore(Boolean(meta.has_more));
          setPreviewStatus(null);
          if (!append) {
            const startId =
              (firstReelId &&
                mapped.find((r) => r.id === Number(firstReelId))?.id) ||
              mapped[0]?.id ||
              null;
            setActiveId(startId);
          }
          return;
        }
        if (feedTab === "challenges") {
          // GET /api/challenges/feed, paged; the cursor only marks "more left"
          const CHALLENGE_CURSOR = "challenges";
          if (append) {
            const feed = challengeFeedRef.current;
            if (!feed || feed.nextPage == null) return;
            if (challengeMoreRef.current) return;
            challengeMoreRef.current = true;
            try {
              const page = await loadMoreChallengeReels(feed.nextPage);
              // A tab switch / reload bumps the sequence: drop this page
              if (isStale()) return;
              const more = page.nextPage != null;
              const cur = challengeFeedRef.current ?? feed;
              const next: ChallengeFeed = {
                ...cur,
                reels: [...cur.reels, ...page.reels],
                entries: { ...cur.entries, ...page.entries },
                nextPage: page.nextPage,
              };
              challengeFeedRef.current = next;
              setChallengeFeed((prev) =>
                prev
                  ? {
                      ...next,
                      // Votes cast while this page loaded stay
                      myVotes: prev.myVotes,
                    }
                  : prev,
              );
              setReels((prev) => [
                ...prev,
                ...page.reels.filter((r) => !prev.some((x) => x.id === r.id)),
              ]);
              setCursor(more ? CHALLENGE_CURSOR : null);
              setHasMore(more);
            } finally {
              challengeMoreRef.current = false;
            }
            return;
          }
          const feed = await loadChallengeFeed();
          if (isStale()) return;
          const more = feed.nextPage != null;
          challengeFeedRef.current = feed;
          setChallengeFeed(feed);
          setReels(feed.reels);
          setCursor(more ? CHALLENGE_CURSOR : null);
          setHasMore(more);
          setRequiresLogin(false);
          setActiveId(feed.reels[0]?.id ?? null);
          tabCacheRef.current.challenges = {
            reels: feed.reels,
            cursor: more ? CHALLENGE_CURSOR : null,
            hasMore: more,
            followingCount: 0,
            requiresLogin: false,
            activeId: feed.reels[0]?.id ?? null,
            loaded: true,
          };
          return;
        }
        // Only For You asks for the opened reel, so a Following load (tab
        // tapped while For You is still loading) never uses it up
        const useFirstReel =
          !append &&
          !firstReelUsedRef.current &&
          !!firstReelId &&
          feedTab === "for_you";
        const inFreshy = feedTab === "for_you" && isFreshySection(categoryId);
        let { reels: fetchedReels, meta } = inFreshy
          ? await fetchFreshyFeed({
              cursor: nextCursor || undefined,
              latitude: coords?.latitude,
              longitude: coords?.longitude,
            })
          : await fetchReelFeed({
              category_id: feedTab === "for_you" ? categoryId : undefined,
              first_reel_id: useFirstReel ? firstReelId : undefined,
              cursor: nextCursor || undefined,
              latitude: coords?.latitude,
              longitude: coords?.longitude,
              tab: feedTab,
            });
        if (isStale()) return;
        let movedToFreshy = false;
        if (useFirstReel && feedTab === "for_you") {
          // The Freshy list has no first_reel_id, and the main feed drops
          // Freshy reels, so a shared / notified Freshy reel goes in front here
          const wantedId = Number(firstReelId);
          const found = fetchedReels.find((r) => r.id === wantedId);
          let picked: FeedReel | null = found ?? null;
          let firstReelGone = false;
          if (!picked && (inFreshy || !categoryId)) {
            try {
              picked = await getPublicReel(firstReelId!, coords);
            } catch (error: any) {
              Logger.error("Failed to load first reel:", error);
              firstReelGone = error?.status === 404;
            }
            if (isStale()) return;
          }
          if (firstReelGone) {
            // Deleted / unpublished / removed, or its business was closed:
            // say so and go back instead of opening the general feed
            showBanner(t("reelsSvcReelNotFound"), "", "error", 3000);
            // Cold start from a push has nothing behind it → Home
            if (router.canGoBack()) router.back();
            else resetToDashboardHome();
            return;
          }
          if (picked?.is_freshy && !inFreshy && !categoryId) {
            const freshy = await fetchFreshyFeed({
              latitude: coords?.latitude,
              longitude: coords?.longitude,
            });
            if (isStale()) return;
            fetchedReels = [picked, ...freshy.reels];
            meta = freshy.meta;
            movedToFreshy = true;
          } else if (picked && inFreshy) {
            fetchedReels = [{ ...picked, is_freshy: true }, ...fetchedReels];
          } else if (picked && !found) {
            // A reel loaded by id (e.g. a member-posted reel, not in the
            // feed) goes first instead of silently opening another reel
            fetchedReels = [picked, ...fetchedReels];
          }
        }
        // Same id twice = two "active" cells playing at once.
        const pageReels = uniqueById(fetchedReels);
        if (!append && feedTab === "for_you") {
          firstReelUsedRef.current = true;
        }
        setReels((prev) => {
          const merged = append
            ? [
                ...prev,
                ...pageReels.filter((r) => !prev.some((x) => x.id === r.id)),
              ]
            : pageReels;
          const nextActiveId = !append
            ? pageReels[0]?.id ?? null
            : activeId;
          tabCacheRef.current[feedTab] = {
            reels: merged,
            cursor: meta.next_cursor ?? null,
            hasMore: Boolean(meta.has_more),
            followingCount: meta.following_count ?? 0,
            requiresLogin: Boolean(meta.requires_login),
            activeId: nextActiveId,
            loaded: true,
          };
          return merged;
        });
        setCursor(meta.next_cursor ?? null);
        setHasMore(Boolean(meta.has_more));
        setFollowingCount(meta.following_count ?? 0);
        setRequiresLogin(Boolean(meta.requires_login));
        setPreviewStatus(null);
        if (!append && pageReels[0]) {
          setActiveId(pageReels[0].id);
        }
        if (movedToFreshy) {
          // Keep paging (and the swipe position) in the Freshy section;
          // reels above already fill it, so no reload
          tabCacheRef.current.for_you.loaded = true;
          beginCategoryVisit(String(FRESHY_SECTION_ID));
          setFeedCategoryId(String(FRESHY_SECTION_ID));
        }
      } catch (error: any) {
        if (isStale()) return;
        Logger.error("Failed to load reels feed:", error);
        showBanner(
          t("error"),
          error?.message || t("failedToLoadReels"),
          "error",
          3000,
        );
      } finally {
        if (!isStale()) setLoading(false);
      }
    },
    [
      user.userRole,
      activeId,
      beginCategoryVisit,
      categoryId,
      coords,
      ensureOwnerBusinessLocation,
      feedTab,
      firstReelId,
      isOwnerMode,
      isPreviewMode,
      ownerBusinessId,
      router,
      showBanner,
      t,
      user.business_name,
      user.profile_image_url,
    ],
  );

  useEffect(() => {
    if (isPreviewMode || isOwnerMode) {
      loadPage(null, false);
      return;
    }
    const cached = tabCacheRef.current[feedTab];
    if (cached.loaded) return;
    loadPage(null, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedTab, categoryId, isOwnerMode, isPreviewMode]);

  useEffect(() => {
    if (isPreviewMode || isOwnerMode) return;
    let cancelled = false;
    (async () => {
      try {
        const cards = await fetchReelSections(t("freshySection"));
        if (!cancelled) setCategoryCards(cards);
      } catch (error) {
        Logger.error("Failed to load reel categories for swipe:", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOwnerMode, isPreviewMode]);

  useEffect(() => {
    // Customer-only onboarding; business owners (e.g. Media Library play) skip it.
    if (isPreviewMode || isOwnerMode || isBusiness || hasSeenReelsSwipeGuide) {
      setShowSwipeGuide(false);
      return;
    }
    if (!loading && reels.length > 0) {
      setShowSwipeGuide(true);
    }
  }, [
    hasSeenReelsSwipeGuide,
    isBusiness,
    isOwnerMode,
    isPreviewMode,
    loading,
    reels.length,
  ]);

  const showCategoryToast = useCallback((name: string) => {
    if (categoryToastTimerRef.current) {
      clearTimeout(categoryToastTimerRef.current);
      categoryToastTimerRef.current = null;
    }
    setCategoryToast(name);
  }, []);

  // Count down only once the new category is on screen (slow loads hid it).
  useEffect(() => {
    if (!categoryToast || loading) return;
    categoryToastTimerRef.current = setTimeout(() => {
      setCategoryToast(null);
    }, 1400);
    return () => {
      if (categoryToastTimerRef.current) {
        clearTimeout(categoryToastTimerRef.current);
        categoryToastTimerRef.current = null;
      }
    };
  }, [categoryToast, loading]);

  const switchCategoryByOffset = useCallback(
    (offset: number) => {
      if (
        isPreviewMode ||
        isOwnerMode ||
        // Category swipe belongs to For You; Following has no categories
        feedTabRef.current === "following" ||
        showSwipeGuide ||
        categorySwitchLockRef.current ||
        categoryCards.length < 2
      ) {
        return;
      }
      const currentIdx = categoryCards.findIndex(
        (c) => String(c.id) === String(categoryId),
      );
      const baseIdx = currentIdx >= 0 ? currentIdx : 0;
      const nextIdx =
        (baseIdx + offset + categoryCards.length) % categoryCards.length;
      const next = categoryCards[nextIdx];
      if (!next || String(next.id) === String(categoryId)) return;

      // Leaving current category — report dwell (0 is a valid signal).
      flushCategoryDwell();
      beginCategoryVisit(String(next.id));

      categorySwitchLockRef.current = true;
      firstReelUsedRef.current = false;
      tabCacheRef.current.for_you = emptyTabCache();
      setRestoreScroll(null);
      setLoading(true);
      setReels([]);
      setCursor(null);
      setHasMore(false);
      setActiveId(next.cover_reel?.id ? Number(next.cover_reel.id) : null);
      setFeedFirstReelId(
        next.cover_reel?.id ? String(next.cover_reel.id) : undefined,
      );
      setFeedCategoryId(String(next.id));
      setFeedTab("for_you");
      showCategoryToast(next.name);
      setTimeout(() => {
        categorySwitchLockRef.current = false;
      }, 450);
    },
    [
      beginCategoryVisit,
      categoryCards,
      categoryId,
      emptyTabCache,
      flushCategoryDwell,
      isOwnerMode,
      isPreviewMode,
      showCategoryToast,
      showSwipeGuide,
    ],
  );

  // For You / Following tab switcher
  const handleFeedTabChangeImpl = useCallback(
    (tab: FeedTabKey) => {
      if (isPreviewMode || isOwnerMode) return;

      const clearingCategory = tab === "for_you" && !!categoryId;
      if (tab === feedTab && !clearingCategory) return;

      if (clearingCategory || (tab !== "for_you" && categoryId)) {
        flushCategoryDwell();
        beginCategoryVisit(undefined);
      }

      tabCacheRef.current[feedTab] = {
        reels,
        cursor,
        hasMore,
        followingCount,
        requiresLogin,
        activeId,
        loaded: tabCacheRef.current[feedTab].loaded || reels.length > 0,
      };

      if (clearingCategory) {
        setFeedCategoryId(undefined);
        setFeedFirstReelId(undefined);
        firstReelUsedRef.current = true;
        tabCacheRef.current.for_you = emptyTabCache();
      }

      setFeedTab(tab);

      if (clearingCategory) {
        setRestoreScroll(null);
        setReels([]);
        setCursor(null);
        setHasMore(false);
        setRequiresLogin(false);
        setActiveId(null);
        setLoading(true);
        return;
      }

      const cached = tabCacheRef.current[tab];
      if (cached.loaded) {
        loadSeqRef.current += 1; // drop any in-flight load for the old tab
        const savedIndex = cached.reels.findIndex(
          (r) => r.id === cached.activeId,
        );
        setRestoreScroll(
          savedIndex > 0
            ? { key: `${tab}-${categoryId || "all"}`, index: savedIndex }
            : null,
        );
        setReels(cached.reels);
        setCursor(cached.cursor);
        setHasMore(cached.hasMore);
        setFollowingCount(cached.followingCount);
        setRequiresLogin(cached.requiresLogin);
        setActiveId(cached.activeId);
        setLoading(false);
        return;
      }
      setRestoreScroll(null);
      setReels([]);
      setCursor(null);
      setHasMore(false);
      setRequiresLogin(false);
      setActiveId(null);
      setLoading(true);
    },
    [
      activeId,
      beginCategoryVisit,
      categoryId,
      cursor,
      emptyTabCache,
      feedTab,
      flushCategoryDwell,
      followingCount,
      hasMore,
      isOwnerMode,
      isPreviewMode,
      reels,
      requiresLogin,
    ],
  );
  // Stable handle for the memoised reel items: the switcher above changes on
  // every swipe (activeId / reels), so items call through this ref instead.
  const feedTabChangeRef = useRef(handleFeedTabChangeImpl);
  useEffect(() => {
    feedTabChangeRef.current = handleFeedTabChangeImpl;
  }, [handleFeedTabChangeImpl]);
  const handleFeedTabChange = useCallback((tab: FeedTabKey) => {
    feedTabChangeRef.current(tab);
  }, []);

  // ── Challenges tab: vote / winner overlay per reel ──
  const challengeOverlays = useMemo(() => {
    const map = new Map<number, ReelChallengeOverlay>();
    if (!challengeFeed || challengeFeed.phase === "empty") return map;
    const opensDay = votingOpensDay(challengeFeed);
    Object.entries(challengeFeed.entries).forEach(([reelId, entry]) => {
      if (challengeFeed.phase === "winners") {
        map.set(Number(reelId), {
          kind: "winner",
          categoryName: entry.categoryName,
          votes: entry.votesCount ?? 0,
          hasMore: challengeFeed.reels.length > 1,
        });
        return;
      }
      const myVote = challengeFeed.myVotes[String(entry.challengeCategoryId)];
      const voted = typeof myVote === "number";
      // After voting closes (before winners) reels show no vote button
      if (
        !voted &&
        !entry.canVote &&
        challengeFeed.serverPhase !== "entries_open"
      ) {
        return;
      }
      map.set(Number(reelId), {
        kind: "vote",
        state: voted
          ? myVote === entry.entryId
            ? "voted"
            : "taken"
          : entry.canVote && challengeFeed.votingOpen
            ? "can"
            : "closed",
        busy: votingEntryId === entry.entryId,
        opensDay,
      });
    });
    return map;
  }, [challengeFeed, votingEntryId]);

  const votingRef = useRef(false);
  const setMyVote = useCallback(
    (categoryId: number, entryId: number) => {
      setChallengeFeed((prev) =>
        prev
          ? {
              ...prev,
              myVotes: { ...prev.myVotes, [String(categoryId)]: entryId },
            }
          : prev,
      );
    },
    [],
  );
  // One vote per category; the button only turns to You Voted after the
  // server saves it (doc p25)
  const handleChallengeVote = useCallback(
    async (reel: FeedReel) => {
      const feed = challengeFeedRef.current;
      const entry = feed?.entries[reel.id];
      if (!feed || !entry || votingRef.current) return;
      if (feed.myVotes[String(entry.challengeCategoryId)] != null) return;
      votingRef.current = true;
      setVotingEntryId(entry.entryId);
      try {
        await voteForEntry(entry.entryId);
        setMyVote(entry.challengeCategoryId, entry.entryId);
      } catch (error: any) {
        // 409 = already voted in this category: data has the saved vote
        const body = error?.data?.data ?? error?.data;
        const savedId = Number(body?.challenge_entry_id);
        const saved =
          error?.status === 409 && Number.isFinite(savedId) && savedId > 0
            ? savedId
            : null;
        if (saved != null) {
          setMyVote(entry.challengeCategoryId, saved);
        } else {
          showBanner(
            t("error"),
            error?.message || t("somethingWentWrong"),
            "error",
            3000,
          );
        }
      } finally {
        votingRef.current = false;
        setVotingEntryId(null);
      }
    },
    [setMyVote, showBanner, t],
  );

  // Challenges tab: customers get the competing reels, business the pro screen.
  const challengesTapAtRef = useRef(0);
  const openChallenges = useCallback(() => {
    // Challenge APIs need a token (a guest call would 401)
    if (isGuest || !user.accessToken) {
      dispatch(setGuestModeModalVisible(true));
      return;
    }
    // Customers watch and vote right here (client Phase 2C p24)
    if (user.userRole !== "business") {
      handleFeedTabChange("challenges");
      return;
    }
    const now = Date.now();
    if (now - challengesTapAtRef.current < 1000) return; // double tap
    challengesTapAtRef.current = now;
    // Pros enter from the Weekly Challenge screen
    router.push("/(main)/challenges/pro" as any);
  }, [
    dispatch,
    handleFeedTabChange,
    isGuest,
    router,
    user.accessToken,
    user.userRole,
  ]);

  const categoryPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(
          !isPreviewMode &&
            !isOwnerMode &&
            feedTab === "for_you" &&
            !showSwipeGuide &&
            categoryCards.length > 1,
        )
        .activeOffsetX([-20, 20])
        .failOffsetY([-30, 30])
        .onEnd((e) => {
          const dx = Math.abs(e.translationX);
          if (dx <= Math.abs(e.translationY)) return;
          const isFlick = dx >= 24 && Math.abs(e.velocityX) > 450;
          if (dx < 56 && !isFlick) return;
          if (e.translationX < 0) {
            runOnJS(switchCategoryByOffset)(1);
          } else {
            runOnJS(switchCategoryByOffset)(-1);
          }
        }),
    [
      categoryCards.length,
      feedTab,
      isOwnerMode,
      isPreviewMode,
      showSwipeGuide,
      switchCategoryByOffset,
    ],
  );

  const dismissSwipeGuide = useCallback(() => {
    setShowSwipeGuide(false);
    dispatch(setHasSeenReelsSwipeGuide(true));
  }, [dispatch]);

  const swipeGuideBlurUri = useMemo(() => {
    const active = reels.find((r) => r.id === activeId) ?? reels[0];
    return resolveApiImageUrl(active?.video?.thumbnail_url) ?? null;
  }, [activeId, reels]);

  useEffect(() => {
    return () => {
      if (categoryToastTimerRef.current) {
        clearTimeout(categoryToastTimerRef.current);
      }
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Screen re-focused after leave: start a fresh dwell window for the same category.
      if (
        dwellFlushedRef.current &&
        dwellCategoryIdRef.current &&
        feedTabRef.current === "for_you"
      ) {
        beginCategoryVisit(dwellCategoryIdRef.current);
      }
      return () => {
        flushCategoryDwell();
      };
    }, [beginCategoryVisit, flushCategoryDwell]),
  );

  useEffect(() => {
    if (isPreviewMode || isOwnerMode) return;
    if (!tabCacheRef.current[feedTab].loaded && reels.length === 0) return;
    tabCacheRef.current[feedTab] = {
      reels,
      cursor,
      hasMore,
      followingCount,
      requiresLogin,
      activeId,
      loaded: true,
    };
  }, [
    activeId,
    cursor,
    feedTab,
    followingCount,
    hasMore,
    isOwnerMode,
    isPreviewMode,
    reels,
    requiresLogin,
  ]);

  useEffect(() => {
    if (!shouldOpenComments || openedCommentsFromParamRef.current) return;
    if (!firstReelId || reels.length === 0) return;
    const target = reels.find((r) => r.id === Number(firstReelId)) ?? reels[0];
    if (!target) return;
    openedCommentsFromParamRef.current = true;
    setCommentsReel({ id: target.id, count: target.stats?.comments ?? 0 });
  }, [firstReelId, reels, shouldOpenComments]);

  useEffect(() => {
    if (isPreviewMode || isOwnerMode) return;
    if (activeId == null) return;

    // R-24 dwell: count reels that start playing in the active category visit.
    if (feedTab === "for_you" && categoryId && !dwellFlushedRef.current) {
      categorySeenSetRef.current.add(activeId);
    }

  }, [activeId, categoryId, feedTab, isOwnerMode, isPreviewMode]);

  /** Each play sends `/view` when playback starts (swipe back / resume = new play). */
  const handlePlayStart = useCallback((reelId: number) => {
    recordReelView(reelId).then((result) => {
      if (result == null || !result.counted) return;
      // Public views column is rebuilt on a schedule; bump locally when this play counts.
      setReels((prev) =>
        prev.map((r) =>
          r.id === reelId
            ? {
                ...r,
                stats: {
                  ...r.stats,
                  views: (r.stats?.views ?? 0) + 1,
                },
              }
            : r,
        ),
      );
    });
  }, []);

  /** …and `/watch` once when that play ends. Fire and forget. */
  const handlePlayEnd = useCallback(
    (reelId: number, watchedMs: number, durationMs: number) => {
      void recordReelWatch(reelId, watchedMs, durationMs);
    },
    [],
  );

  const activeIndex = useMemo(
    () => reels.findIndex((r) => r.id === activeId),
    [activeId, reels],
  );
  const playbackAllowed =
    isFeedFocused &&
    isAppActive &&
    (isPreviewMode || isOwnerMode || isBusiness || hasSeenReelsSwipeGuide);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems.find((v) => v.isViewable);
      if (first?.item?.id) {
        setActiveId(first.item.id);
      }
    },
  ).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 80,
  }).current;

  const handleEndReached = useCallback(() => {
    if (isPreviewMode) return;
    if (!hasMore || !cursor || loading) return;
    loadPage(cursor, true);
  }, [cursor, hasMore, isPreviewMode, loadPage, loading]);

  const flushLike = useCallback(async () => {
    const pending = pendingLikeRef.current;
    pendingLikeRef.current = null;
    if (!pending) return;
    try {
      const result = pending.liked
        ? await likeReel(pending.id)
        : await unlikeReel(pending.id);
      setReels((prev) =>
        prev.map((r) =>
          r.id === pending.id
            ? {
                ...r,
                viewer: { ...r.viewer, liked: result.liked },
                stats: { ...r.stats, likes: result.likes },
              }
            : r,
        ),
      );
    } catch (error: any) {
      const status = error?.response?.status || error?.status;
      setReels((prev) =>
        prev.map((r) => {
          if (r.id !== pending.id) return r;
          const revertLiked = !pending.liked;
          const delta = revertLiked ? 1 : -1;
          return {
            ...r,
            viewer: { ...r.viewer, liked: revertLiked },
            stats: {
              ...r.stats,
              likes: Math.max(0, (r.stats?.likes ?? 0) + delta),
            },
          };
        }),
      );
      if (status === 401) {
        dispatch(setGuestModeModalVisible(true));
      } else {
        showBanner(t("error"), error?.message || t("failedToLikeReel"), "error", 2500);
      }
    }
  }, [dispatch, showBanner, t]);

  const handleLike = useCallback(
    (reel: FeedReel) => {
      if (isGuest || !user.accessToken) {
        dispatch(setGuestModeModalVisible(true));
        return;
      }
      const nextLiked = !reel.viewer?.liked;
      setReels((prev) =>
        prev.map((r) => {
          if (r.id !== reel.id) return r;
          const delta = nextLiked ? 1 : -1;
          return {
            ...r,
            viewer: { ...r.viewer, liked: nextLiked },
            stats: {
              ...r.stats,
              likes: Math.max(0, (r.stats?.likes ?? 0) + delta),
            },
          };
        }),
      );
      pendingLikeRef.current = { id: reel.id, liked: nextLiked };
      if (likeTimerRef.current) clearTimeout(likeTimerRef.current);
      likeTimerRef.current = setTimeout(flushLike, 350);
    },
    [dispatch, flushLike, isGuest, user.accessToken],
  );

  /** Follow state belongs to the business, so every reel of it must move together. */
  const applyFollowState = useCallback(
    (businessId: number, following: boolean, followers?: number | null) => {
      setReels((list) =>
        list.map((r) =>
          r.business?.id === businessId
            ? {
                ...r,
                viewer: { ...r.viewer, following },
                business: {
                  ...r.business,
                  ...(followers != null
                    ? { followers_count: followers }
                    : {}),
                },
              }
            : r,
        ),
      );
    },
    [],
  );

  const handleFollow = useCallback(
    async (reel: FeedReel) => {
      if (isGuest || !user.accessToken) {
        dispatch(setGuestModeModalVisible(true));
        return;
      }
      const businessId = reel.business?.id;
      if (!businessId) return;
      const prev = !!reel.viewer?.following;
      const prevCount = reel.business?.followers_count;
      applyFollowState(
        businessId,
        !prev,
        prevCount != null ? Math.max(0, prevCount + (prev ? -1 : 1)) : null,
      );
      try {
        const result = prev
          ? await unfollowBusiness(businessId)
          : await followBusiness(businessId, { reelId: reel.id });
        applyFollowState(businessId, result.following, result.followers);
        // The other tab's saved list: Following reloads (its reels and empty
        // state depend on who you follow); For You gets the new follow state
        if (feedTabRef.current !== "following") {
          tabCacheRef.current.following = emptyTabCache();
        }
        // For You / Challenges keep their reels with the new follow state
        (["for_you", "challenges"] as const)
          .filter((key) => key !== feedTabRef.current)
          .forEach((key) => {
            const saved = tabCacheRef.current[key];
            saved.reels = saved.reels.map((r) =>
              r.business?.id === businessId
                ? {
                    ...r,
                    viewer: { ...r.viewer, following: result.following },
                    business: {
                      ...r.business,
                      ...(result.followers != null
                        ? { followers_count: result.followers }
                        : {}),
                    },
                  }
                : r,
            );
          });
      } catch (error: any) {
        applyFollowState(businessId, prev, prevCount ?? null);
        const status = error?.response?.status ?? error?.status;
        if (status === 401) {
          dispatch(setGuestModeModalVisible(true));
          return;
        }
        showBanner(
          t("error"),
          error?.message || (prev ? t("failedToUnfollow") : t("failedToFollow")),
          "error",
          2500,
        );
      }
    },
    [
      applyFollowState,
      dispatch,
      emptyTabCache,
      isGuest,
      showBanner,
      t,
      user.accessToken,
    ],
  );

  const handleSave = useCallback(
    async (reel: FeedReel) => {
      if (isGuest || !user.accessToken) {
        dispatch(setGuestModeModalVisible(true));
        return;
      }
      const prevSaved = !!reel.viewer?.saved;
      const prevCount = reel.stats?.saves ?? 0;
      setReels((list) =>
        list.map((r) =>
          r.id === reel.id
            ? {
                ...r,
                viewer: { ...r.viewer, saved: !prevSaved },
                stats: {
                  ...r.stats,
                  saves: Math.max(0, prevCount + (prevSaved ? -1 : 1)),
                },
              }
            : r,
        ),
      );
      try {
        const result = prevSaved
          ? await unsaveReel(reel.id)
          : await saveReel(reel.id);
        setReels((list) =>
          list.map((r) =>
            r.id === reel.id
              ? {
                  ...r,
                  viewer: { ...r.viewer, saved: result.saved },
                  stats: { ...r.stats, saves: result.saves },
                }
              : r,
          ),
        );
      } catch (error: any) {
        setReels((list) =>
          list.map((r) =>
            r.id === reel.id
              ? {
                  ...r,
                  viewer: { ...r.viewer, saved: prevSaved },
                  stats: { ...r.stats, saves: prevCount },
                }
              : r,
          ),
        );
        const status = error?.response?.status ?? error?.status;
        if (status === 401) {
          dispatch(setGuestModeModalVisible(true));
          return;
        }
        showBanner(
          t("error"),
          error?.message || t("failedToSaveLook"),
          "error",
          2500,
        );
      }
    },
    [dispatch, isGuest, showBanner, t, user.accessToken],
  );

  const handleComment = useCallback((reel: FeedReel) => {
    setCommentsReel({ id: reel.id, count: reel.stats?.comments ?? 0 });
  }, []);

  const handleCommentCountChange = useCallback(
    (reelId: number, total: number) => {
      setReels((list) =>
        list.map((r) =>
          r.id === reelId ? { ...r, stats: { ...r.stats, comments: total } } : r,
        ),
      );
    },
    [],
  );

  // One share at a time: a double tap must not open two sheets / links
  const shareBusyRef = useRef(false);
  const handleShare = useCallback(
    async (reel: FeedReel) => {
      if (shareBusyRef.current) return;
      shareBusyRef.current = true;
      let url = reel.share_url || `${REEL_SHARE_BASE_URL}/${reel.id}`;
      // Signed-in users share a trackable link (Phase 5 Part A); any failure
      // or a slow server falls back to the plain reel link.
      if (!isGuest && user.accessToken) {
        try {
          const tracked = await Promise.race([
            createShareLink("reel", reel.id).then((link) => link.share_url),
            new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), SHARE_LINK_WAIT_MS),
            ),
          ]);
          if (tracked) url = tracked;
        } catch (error) {
          Logger.warn(`Share link for reel ${reel.id} failed:`, error);
        }
      }
      try {
        const result = await Share.share({
          message: reel.caption ? `${reel.caption}\n${url}` : url,
          url,
        });
        if (result.action === Share.dismissedAction) return;
      } catch (error) {
        Logger.error(`Failed to open share sheet for reel ${reel.id}:`, error);
        showBanner(t("error"), t("failedToShareReel"), "error", 2500);
        return;
      } finally {
        shareBusyRef.current = false;
      }
      // Counting is best-effort and must not block the share itself.
      const { shares } = await shareReel(reel.id);
      if (shares == null) return;
      setReels((list) =>
        list.map((r) =>
          r.id === reel.id ? { ...r, stats: { ...r.stats, shares } } : r,
        ),
      );
    },
    [isGuest, showBanner, t, user.accessToken],
  );

  const handleMore = useCallback((reel: FeedReel) => {
    setOptionsReel(reel);
  }, []);

  const closeOptionsMenu = useCallback(() => {
    setOptionsReel(null);
  }, []);

  const handleReportFromOptions = useCallback(() => {
    const reel = optionsReel;
    setOptionsReel(null);
    if (!reel) return;
    if (isGuest || !user.accessToken) {
      dispatch(setGuestModeModalVisible(true));
      return;
    }
    setReportTarget({ kind: "reel", reelId: reel.id });
  }, [dispatch, isGuest, optionsReel, user.accessToken]);

  const handleReportComment = useCallback(
    (commentId: number) => {
      if (!commentsReel) return;
      const reelId = commentsReel.id;
      // Close the comments sheet first — two Modalize sheets must not stack.
      setCommentsReel(null);
      setReportTarget({ kind: "comment", reelId, commentId });
    },
    [commentsReel],
  );

  const goBack = useCallback(() => {
    if (showSwipeGuide) return;
    // Opened with nothing behind it (e.g. a link) → Home, not a dead button
    if (router.canGoBack()) router.back();
    else resetToDashboardHome();
  }, [router, showSwipeGuide]);

  const confirmDeleteReel = useDeleteReel();
  const handleDeleteReel = useCallback(
    (reel: FeedReel) =>
      confirmDeleteReel(reel.id, () => {
        const index = reelsRef.current.findIndex((r) => r.id === reel.id);
        const rest = reelsRef.current.filter((r) => r.id !== reel.id);
        if (!rest.length) {
          goBack();
          return;
        }
        // The next reel takes its place; after the last one, the one before
        const next = Math.min(Math.max(index, 0), rest.length - 1);
        setReels(rest);
        setActiveId(rest[next].id);
        listRef.current?.scrollToOffset({
          offset: next * pageHeight,
          animated: false,
        });
        // The server's pages moved up by one: read the last page again, so
        // the reel that slipped into it isn't skipped
        setCursor((page) =>
          page ? String(Math.max(1, Number(page) - 1)) : page,
        );
      }),
    [confirmDeleteReel, goBack, pageHeight],
  );

  // Block Android hardware back + iOS swipe-back while guide is open
  useEffect(() => {
    if (!showSwipeGuide) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => sub.remove();
  }, [showSwipeGuide]);

  useEffect(() => {
    if (!showSwipeGuide) return;
    const unsub = navigation.addListener("beforeRemove", (e) => {
      e.preventDefault();
    });
    return unsub;
  }, [navigation, showSwipeGuide]);

  const handlePublishPreview = useCallback(async () => {
    if (!firstReelId || publishing) return;
    setPublishing(true);
    try {
      const published = await publishReel(firstReelId);
      setPreviewStatus(published.status ?? "published");
      showBanner(
        t("success"),
        published.status === "in_review"
          ? t("saeReelSentForReview")
          : t("reelPublished"),
        "success",
        2500,
      );
      router.back();
    } catch (error: any) {
      Logger.error("Failed to publish reel from preview:", error);
      showBanner(
        t("error"),
        error?.message || t("failedToUpdateReel"),
        "error",
        3000,
      );
    } finally {
      setPublishing(false);
    }
  }, [firstReelId, publishing, router, showBanner, t]);

  const refreshAiQuota = useCallback(async () => {
    try {
      const response = await ApiService.get<{
        success: boolean;
        data?: { ai_quota?: number };
      }>(userEndpoints.details);
      if (response?.success && response.data?.ai_quota !== undefined) {
        dispatch(setUserDetails({ ai_quota: response.data.ai_quota }));
      }
    } catch {}
  }, [dispatch]);

  useEffect(() => {
    if (!tryOnPipeline.visible || tryOnPipeline.complete) return;
    const totalMs = tryOnPipeline.estimatedMinutes * 60 * 1000;
    const start = tryOnPipelineStartRef.current ?? Date.now();
    tryOnPipelineStartRef.current = start;
    const tick = () => {
      const pct = Math.min(100, ((Date.now() - start) / totalMs) * 100);
      setTryOnPipeline((prev) => ({
        ...prev,
        progress: pct,
        complete: pct >= 100,
      }));
      if (pct >= 100 && tryOnPipelineIntervalRef.current) {
        clearInterval(tryOnPipelineIntervalRef.current);
        tryOnPipelineIntervalRef.current = null;
      }
    };
    tick();
    tryOnPipelineIntervalRef.current = setInterval(tick, 500);
    return () => {
      if (tryOnPipelineIntervalRef.current) {
        clearInterval(tryOnPipelineIntervalRef.current);
        tryOnPipelineIntervalRef.current = null;
      }
    };
  }, [
    tryOnPipeline.visible,
    tryOnPipeline.estimatedMinutes,
    tryOnPipeline.complete,
  ]);

  const dismissProduct = useCallback((reelId: number) => {
    setDismissedProductReelIds((prev) => new Set(prev).add(reelId));
  }, []);

  // Shop Now on a reel's product. An Affiliate's product reel carries
  // `affiliate_code`: report the click first (signed in; errors ignored) or
  // keep it for after sign-in (guest)
  // so a purchase credits the Affiliate. One open at a time.
  const productOpenBusyRef = useRef(false);
  const openReelProduct = useCallback(
    async (reel: FeedReel) => {
      const product = reel.product;
      if (!product || productOpenBusyRef.current) return;
      productOpenBusyRef.current = true;
      try {
        const code = reel.affiliate_code?.trim();
        if (code && !isGuest && user.accessToken) {
          try {
            await reportAffiliateClick(code);
          } catch (error) {
            Logger.warn("Reel affiliate click failed:", error);
          }
        } else if (code) {
          // Guest: report it right after sign-in (product is already open)
          savePendingAffiliateCode(code, { skipGuestPrompt: true });
        }
        dispatch(setShopProduct(product));
        router.push({
          pathname: "/(main)/shop/productDetail" as any,
          params: { productId: product.id },
        });
      } finally {
        productOpenBusyRef.current = false;
      }
    },
    [dispatch, isGuest, router, user.accessToken],
  );

  // Classes that answered 404 when opened from a reel (ended, listing expired,
  // full, removed) — their cards stay hidden until the feed is reloaded.
  const [unavailableClassIds, setUnavailableClassIds] = useState<Set<number>>(
    () => new Set(),
  );
  useEffect(
    () =>
      subscribeToClassUnavailable((id) => {
        setUnavailableClassIds((prev) =>
          prev.has(id) ? prev : new Set(prev).add(id),
        );
      }),
    [],
  );

  const openProfile = useCallback(
    (reel: FeedReel) => {
      if (reel.is_freshy) {
        // The profile loads by business id: without one there is nothing to open
        const freshyId = reel.business?.id;
        if (freshyId == null) return;
        router.push({
          pathname: "/(main)/freshyProfile" as any,
          params: { business_id: String(freshyId) },
        });
        return;
      }
      router.push({
        pathname: "/(main)/businessDetail",
        params: {
          business_id: String(reel.business.id),
          reel_id: String(reel.id),
        },
      });
    },
    [router],
  );

  const openPostedBy = useCallback(
    (reel: FeedReel) => {
      const staffId = reel.posted_by?.staff_id;
      if (!staffId) {
        openProfile(reel);
        return;
      }
      router.push({
        pathname: "/(main)/staffDetail",
        params: { id: String(staffId) },
      });
    },
    [openProfile, router],
  );

  const openFeaturedMember = useCallback(
    (reel: FeedReel) => {
      const username = reel.featured_member?.username?.trim();
      if (!username) return;
      // Fan profiles need a signed-in user (a guest call would 401)
      if (isGuest || !user.accessToken) {
        dispatch(setGuestModeModalVisible(true));
        return;
      }
      router.push({
        pathname: "/(main)/fanProfile/u/[username]",
        params: { username },
      } as any);
    },
    [dispatch, isGuest, router, user.accessToken],
  );

  const bookFromLook = useCallback(
    (reel: FeedReel, look?: ReelLookResponse | null) => {
      const serviceId = look?.book?.service_id ?? reel.service?.id ?? null;
      const businessId =
        look?.book?.business_id ?? reel.business?.id ?? null;
      if (serviceId && businessId) {
        router.push({
          pathname: "/(main)/bookingNow",
          params: {
            business_id: String(businessId),
            service_id: String(serviceId),
            reel_id: String(reel.id),
          },
        });
      } else {
        openProfile(reel);
      }
    },
    [openProfile, router],
  );

  const wantLook = useCallback(
    async (reel: FeedReel) => {
      wantLookReelRef.current = reel;
      wantLookDataRef.current = null;
      setWantLookReel(reel);
      setWantLookData(null);
      setWantLookLoading(true);
      try {
        const data = await fetchReelLook(reel.id);
        wantLookDataRef.current = data;
        setWantLookData(data);
      } catch (error: any) {
        Logger.error("Failed to load reel look options:", error);
        wantLookReelRef.current = null;
        setWantLookReel(null);
        showBanner(
          t("error"),
          error?.message || t("failedToLoadLookOptions"),
          "error",
          2500,
        );
      } finally {
        setWantLookLoading(false);
      }
    },
    [showBanner, t],
  );

  const closeWantLookSheet = useCallback(() => {
    setWantLookReel(null);
    setWantLookData(null);
    setWantLookLoading(false);
  }, []);

  const handleWantLookSave = useCallback(() => {
    const reel = wantLookReelRef.current;
    if (!reel) return;
    void handleSave(reel);
  }, [handleSave]);

  const handleWantLookBook = useCallback(() => {
    const reel = wantLookReelRef.current;
    if (!reel) return;
    bookFromLook(reel, wantLookDataRef.current);
  }, [bookFromLook]);

  const runReelTryOn = useCallback(
    async (reel: FeedReel, imageUri: string, look: ReelLookResponse | null) => {
      setTryOnPipeline({
        visible: true,
        jobId: null,
        jobType: "Hair Tryon",
        estimatedMinutes: 5,
        progress: 0,
        imageUri,
        complete: false,
      });
      tryOnPipelineStartRef.current = Date.now();
      tryOnPollSignal.current.cancelled = true;
      tryOnPollSignal.current = { cancelled: false };

      try {
        const started = await startReelTryOn(reel.id, imageUri);
        await refreshAiQuota();
        await savePendingReelTryOn({
          jobId: started.job_id,
          reelId: reel.id,
          prompt: started.prompt ?? look?.try_on?.prompt ?? null,
          estimatedMinutes: started.estimated_time_minutes ?? 5,
          imageUri,
          startedAt: Date.now(),
        });
        setTryOnPipeline((prev) => ({
          ...prev,
          jobId: started.job_id,
          estimatedMinutes: started.estimated_time_minutes ?? 5,
        }));

        const result = await pollReelTryOnJob(started.job_id, {
          signal: tryOnPollSignal.current,
        });
        setTryOnPipeline(INITIAL_HAIR_PIPELINE_STATE);

        if (!result || result.status === "failed") {
          void clearPendingReelTryOn();
          void refreshAiQuota();
          if (result?.status === "failed") {
            showBanner(t("error"), t("tryOnFailed"), "error", 3000);
          }
          return;
        }

        await clearPendingReelTryOn();
        router.push({
          pathname: "/(main)/reelTryOnResult",
          params: {
            job_id: started.job_id,
            reel_id: String(reel.id),
            business_id: String(
              look?.book?.business_id ?? reel.business?.id ?? "",
            ),
            ...(look?.book?.service_id || reel.service?.id
              ? {
                  service_id: String(
                    look?.book?.service_id ?? reel.service?.id,
                  ),
                }
              : {}),
            ...(started.prompt || look?.try_on?.prompt
              ? { prompt: started.prompt || look?.try_on?.prompt || "" }
              : {}),
            estimated_minutes: String(started.estimated_time_minutes ?? 5),
          },
        });
      } catch (error: any) {
        setTryOnPipeline(INITIAL_HAIR_PIPELINE_STATE);
        const status = error?.status ?? error?.response?.status;
        const errors = error?.data?.errors;
        if (status === 429) return;
        if (errors?.credits) {
          dispatch(setTryOnPurchaseSuccessSource("tools"));
          router.push({
            pathname: "/(main)/tryOnPurchase",
            params: { screen: "reels" },
          });
          return;
        }
        showBanner(
          t("error"),
          error?.message || t("tryOnFailed"),
          "error",
          3000,
        );
        void refreshAiQuota();
      }
    },
    [dispatch, refreshAiQuota, router, showBanner, t],
  );

  const handleWantLookTryOn = useCallback(() => {
    const reel = wantLookReelRef.current;
    const look = wantLookDataRef.current;
    if (!reel) return;

    if (
      look?.try_on?.reason === "sign_in_required" ||
      isGuest ||
      !user.accessToken
    ) {
      dispatch(setGuestModeModalVisible(true));
      return;
    }
    if (
      look?.try_on?.reason === "insufficient_credits" ||
      look?.try_on?.can_afford === false
    ) {
      dispatch(setTryOnPurchaseSuccessSource("tools"));
      router.push({
        pathname: "/(main)/tryOnPurchase",
        params: { screen: "reels" },
      });
      return;
    }
    setTryOnPickerVisible(true);
  }, [dispatch, isGuest, router, user.accessToken]);

  const handleTryOnImageSelected = useCallback(
    (uri: string) => {
      setTryOnPickerVisible(false);
      const reel = wantLookReelRef.current;
      if (!reel) return;
      void runReelTryOn(reel, uri, wantLookDataRef.current);
    },
    [runReelTryOn],
  );

  const categoryToastNode = categoryToast ? (
    <View
      pointerEvents="none"
      style={[styles.categoryToast, { top: insets.top + moderateHeightScale(58) }]}
    >
      <Text style={styles.categoryToastText}>{categoryToast}</Text>
    </View>
  ) : null;

  const showFeedTabs = !isPreviewMode && !isOwnerMode;
  // Freshy section: brand header in place of the tabs (on its reels and while
  // loading / empty). A Freshy reel in Following keeps the tabs to switch back.
  const showFallbackTabs = showFeedTabs && !isFreshySection(categoryId);
  // One list per tab + category, so a tab switch starts at that tab's reel
  const feedListKey = `${feedTab}-${categoryId || "all"}`;
  const categoryScoped = feedTab === "for_you" && !!categoryId;

  if (loading && reels.length === 0) {
    return (
      <GestureDetector gesture={categoryPanGesture}>
        <View style={styles.root} onLayout={onRootLayout}>
          <StatusBar
            translucent={true}
            backgroundColor="transparent"
            barStyle="light-content"
          />
          <ReelsFeedSkeleton onBack={goBack} />
          {showFallbackTabs ? (
            // Same row as on a reel, so the tabs don't jump in after loading
            <>
              <View
                pointerEvents="none"
                style={[
                  styles.feedTabsCover,
                  {
                    top: insets.top + moderateHeightScale(4),
                    height: TOP_ICON_SIZE + moderateHeightScale(8),
                  },
                ]}
              />
              <FeedTabsBar
                feedTab={feedTab}
                categoryScoped={categoryScoped}
                onFeedTabChange={handleFeedTabChange}
                onChallengesPress={openChallenges}
                styles={styles}
                theme={theme}
                style={[
                  styles.feedTabsFloating,
                  { top: insets.top + FEED_TABS_TOP },
                ]}
              />
            </>
          ) : null}
          {categoryToastNode}
        </View>
      </GestureDetector>
    );
  }

  if (!loading && reels.length === 0) {
    const emptyMessage =
      feedTab === "following"
        ? requiresLogin || isGuest
          ? t("signInToSeeFollowingReels")
          : followingCount === 0
            ? t("followBusinessesForReels")
            : t("nothingNewFromFollowing")
        : t("noReelsInFeed");
    const showSignIn =
      feedTab === "following" && (requiresLogin || isGuest);

    return (
      <GestureDetector gesture={categoryPanGesture}>
      <View style={styles.emptyWrap} onLayout={onRootLayout}>
        {categoryToastNode}
        <StatusBar
          translucent={true}
          backgroundColor="transparent"
          barStyle="light-content"
        />
        <TouchableOpacity
          style={[
            styles.iconBtn,
            {
              position: "absolute",
              top: insets.top + FEED_TABS_TOP,
              left: moderateWidthScale(12),
              zIndex: 26,
              elevation: 26,
            },
          ]}
          onPress={goBack}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel={t("back")}
        >
          <MaterialIcons
            name="arrow-back"
            style={rtlMirror()}
            size={moderateWidthScale(22)}
            color={theme.white}
          />
        </TouchableOpacity>
        {showFallbackTabs ? (
          // Row starts after the back button, so both stay tappable
          <FeedTabsBar
            feedTab={feedTab}
            categoryScoped={categoryScoped}
            onFeedTabChange={handleFeedTabChange}
            onChallengesPress={openChallenges}
            styles={styles}
            theme={theme}
            style={[
              styles.feedTabsFloating,
              { top: insets.top + FEED_TABS_TOP },
            ]}
          />
        ) : null}
        {feedTab === "challenges" ? (
          // Client p27: compact empty state, Explore Reels back to For You
          <>
            <MaterialIcons
              name="emoji-events"
              size={moderateWidthScale(52)}
              color={theme.goldenBuy}
              style={styles.wcEmptyIcon}
            />
            <Text style={styles.wcEmptyTitle}>
              {challengeFeed?.noQualifyingWinners
                ? t("wcFeedNoWinners")
                : t("wcFeedEmptyTitle")}
            </Text>
            <Text style={styles.emptySubtitle}>{t("wcFeedEmptyText")}</Text>
            <TouchableOpacity
              style={styles.wcExploreBtn}
              onPress={() => handleFeedTabChange("for_you")}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <Text style={styles.wcExploreText}>{t("wcFeedExploreReels")}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <Text style={styles.emptyTitle}>{emptyMessage}</Text>
        )}
        {showSignIn ? (
          <TouchableOpacity
            style={styles.emptyCta}
            onPress={() => dispatch(setGuestModeModalVisible(true))}
          >
            <Text style={styles.emptyCtaText}>{t("signIn")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      </GestureDetector>
    );
  }

  return (
    <View style={styles.root} onLayout={onRootLayout}>
      <StatusBar
        translucent={true}
        backgroundColor="transparent"
        barStyle="light-content"
      />
      <GestureDetector gesture={categoryPanGesture}>
        <View style={{ flex: 1 }}>
          <FlatList
            key={feedListKey}
            ref={listRef}
            data={reels}
            initialScrollIndex={
              restoreScroll?.key === feedListKey &&
              restoreScroll.index < reels.length
                ? restoreScroll.index
                : undefined
            }
            keyExtractor={(item) => String(item.id)}
            pagingEnabled
            showsVerticalScrollIndicator={false}
            snapToInterval={pageHeight}
            decelerationRate="fast"
            windowSize={3}
            maxToRenderPerBatch={2}
            initialNumToRender={2}
            // Off: clipped Android cells lose their video surface, so the
            // preloaded next reel couldn't show its first frame.
            removeClippedSubviews={false}
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            automaticallyAdjustsScrollIndicatorInsets={false}
            getItemLayout={(_, index) => ({
              length: pageHeight,
              offset: pageHeight * index,
              index,
            })}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            onEndReached={handleEndReached}
            onEndReachedThreshold={2}
            renderItem={({ item, index }) => (
              <ReelFeedItem
                reel={item}
                challenge={
                  feedTab === "challenges"
                    ? challengeOverlays.get(item.id) ?? null
                    : null
                }
                onVote={handleChallengeVote}
                isActive={item.id === activeId && playbackAllowed}
                isCurrent={item.id === activeId}
                // Next / previous reel loads paused so the swipe has no gap.
                preload={
                  isFeedFocused &&
                  activeIndex >= 0 &&
                  Math.abs(index - activeIndex) === 1
                }
                isOwnReel={
                  isOwnerMode ||
                  item.business?.is_own_business === true ||
                  (ownerBusinessId != null &&
                    item.business?.id != null &&
                    Number(item.business.id) === Number(ownerBusinessId))
                }
                isPreview={isPreviewMode}
                canPublish={
                  isPreviewMode && previewStatus === "draft" && previewCanChange
                }
                publishing={publishing}
                // Freshy section shows the brand header instead of the tabs
                showFeedTabs={showFallbackTabs}
                feedTab={feedTab}
                categoryScoped={categoryScoped}
                styles={styles}
                theme={theme}
                itemHeight={pageHeight}
                topInset={insets.top}
                bottomInset={feedBottomInset}
                onBack={goBack}
                onFeedTabChange={handleFeedTabChange}
                onChallengesPress={openChallenges}
                onLike={handleLike}
                onSave={handleSave}
                onComment={handleComment}
                onShare={handleShare}
                onMore={handleMore}
                onDelete={
                  isOwnerMode && canChangeReel(item, user.userRole)
                    ? handleDeleteReel
                    : undefined
                }
                onFollow={handleFollow}
                onProfile={openProfile}
                onPostedBy={openPostedBy}
                onMemberPress={openFeaturedMember}
                onWantLook={wantLook}
                productDismissed={dismissedProductReelIds.has(item.id)}
                onDismissProduct={dismissProduct}
                onOpenProduct={openReelProduct}
                classUnavailable={
                  item.master_class != null &&
                  unavailableClassIds.has(item.master_class.id)
                }
                onPublish={handlePublishPreview}
                // Opening I Want This Look ends the play (video keeps running)
                trackPlays={
                  !isPreviewMode &&
                  !isOwnerMode &&
                  wantLookReel?.id !== item.id
                }
                onPlayStart={handlePlayStart}
                onPlayEnd={handlePlayEnd}
              />
            )}
          />
        </View>
      </GestureDetector>

      {categoryToastNode}

      <ReelsSwipeGuide
        visible={showSwipeGuide}
        onDismiss={dismissSwipeGuide}
        blurImageUri={swipeGuideBlurUri}
      />

      <ReelCommentsSheet
        visible={!!commentsReel}
        reelId={commentsReel?.id ?? null}
        initialCount={commentsReel?.count ?? 0}
        onClose={() => setCommentsReel(null)}
        onCountChange={handleCommentCountChange}
        onReportComment={handleReportComment}
      />

      <ReelOptionsMenu
        visible={!!optionsReel}
        onClose={closeOptionsMenu}
        onReport={handleReportFromOptions}
      />

      <ReelReportSheet
        visible={!!reportTarget}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />

      <ReelWantLookSheet
        visible={!!wantLookReel}
        onClose={closeWantLookSheet}
        loading={wantLookLoading}
        look={wantLookData}
        lookTag={wantLookReel?.look_tag}
        saved={wantLookReel?.viewer?.saved}
        onTryOn={handleWantLookTryOn}
        onSave={handleWantLookSave}
        onBook={handleWantLookBook}
      />

      <ImagePickerModal
        visible={tryOnPickerVisible}
        onClose={() => setTryOnPickerVisible(false)}
        mirrorSelfie
        onImageSelected={handleTryOnImageSelected}
      />

      <HairPipelineProcessingModal
        state={tryOnPipeline}
        onClose={() => setTryOnPipeline(INITIAL_HAIR_PIPELINE_STATE)}
        onSeeStatus={() => {
          setTryOnPipeline(INITIAL_HAIR_PIPELINE_STATE);
          router.push({
            pathname: "/aiRequests",
            params: { fromProcessingModal: "1" },
          });
        }}
      />
    </View>
  );
}
