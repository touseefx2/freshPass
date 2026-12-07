import React, { useCallback, useMemo, useRef, useEffect } from "react";
import {
  View,
  Modal,
  Pressable,
  StyleSheet,
  Dimensions,
  StatusBar,
  NativeSyntheticEvent,
  NativeScrollEvent,
  LayoutChangeEvent,
} from "react-native";
import AppImage from "@/src/components/AppImage";
import { useDispatch, useSelector } from "react-redux";
import Zoom from "react-native-zoom-reanimated";
// Gesture-handler FlatList + root view: on Android the plain RN list sits
// outside the gesture system and steals a pinch as a page swipe (cancelling
// it half-way, leaving the photo stuck zoomed/shifted). Inside RNGH the
// pinch wins and the list stops scrolling.
import { FlatList, GestureHandlerRootView } from "react-native-gesture-handler";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import {
  moderateHeightScale,
  moderateWidthScale,
  widthScale,
  heightScale,
} from "@/src/theme/dimensions";
import { CloseIcon } from "@/assets/icons";
import { closeFullImageModal } from "@/src/state/slices/generalSlice";
import type { RootState } from "@/src/state/store";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    imageModal: {
      flex: 1,
      backgroundColor: theme.black || "#000000",
      justifyContent: "center",
      alignItems: "center",
    },
    modalCloseButton: {
      position: "absolute",
      top: moderateHeightScale(50),
      right: moderateWidthScale(20),
      zIndex: 10,
      width: widthScale(40),
      height: widthScale(40),
      borderRadius: widthScale(40 / 2),
      backgroundColor: "rgba(255, 255, 255, 0.2)",
      alignItems: "center",
      justifyContent: "center",
    },
    imagePage: {
      width: SCREEN_WIDTH,
      height: SCREEN_HEIGHT,
      justifyContent: "center",
      alignItems: "center",
    },
    dotsContainer: {
      position: "absolute",
      bottom: moderateHeightScale(50),
      left: 0,
      right: 0,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: moderateWidthScale(8),
      zIndex: 10,
    },
    dot: {
      width: widthScale(8),
      height: widthScale(8),
      borderRadius: widthScale(4),
    },
    dotActive: {
      opacity: 1,
    },
    dotInactive: {
      opacity: 0.4,
    },
  });

export default function FullImageModal() {
  const dispatch = useDispatch();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const visible = useSelector(
    (s: RootState) =>
      s.general.fullImageModalVisible &&
      !s.general.maintenanceModeActive &&
      !s.general.forceUpdateActive,
  );
  const images = useSelector((s: RootState) => s.general.fullImageModalImages);
  const initialIndex = useSelector(
    (s: RootState) => s.general.fullImageModalInitialIndex,
  );

  const flatListRef = useRef<FlatList<string> | null>(null);
  const [currentIndex, setCurrentIndex] = React.useState(0);
  // While a photo is zoomed the list itself must not scroll: one-finger pans
  // move the photo, and Zoom scrolls the list via the ref at the edges.
  const [zoomed, setZoomed] = React.useState(false);
  useEffect(() => {
    if (!visible) setZoomed(false);
  }, [visible]);
  // Real size of the full-screen modal. Dimensions "window" height is wrong on
  // edge-to-edge Android (Android 15+), which pushed photos below center.
  const [size, setSize] = React.useState({
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  });
  const onRootLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height },
    );
  }, []);
  const pageStyle = useMemo(
    () => [styles.imagePage, { width: size.width, height: size.height }],
    [styles, size],
  );
  const imageStyle = useMemo(
    () => ({ width: size.width, height: size.height }),
    [size],
  );

  const onClose = useCallback(() => {
    dispatch(closeFullImageModal());
  }, [dispatch]);

  // When modal opens with initialIndex, scroll to it and sync currentIndex
  useEffect(() => {
    if (visible && images.length > 1 && flatListRef.current) {
      setCurrentIndex(initialIndex);
      setTimeout(() => {
        flatListRef.current?.scrollToIndex({
          index: initialIndex,
          animated: false,
        });
      }, 50);
    }
  }, [visible, images.length, initialIndex, size.width]);

  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offset = e.nativeEvent.contentOffset.x;
      const index = Math.round(offset / size.width);
      setCurrentIndex(Math.min(index, images.length - 1));
    },
    [images.length, size.width],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: string; index: number }) => (
      <View style={pageStyle}>
        <Zoom
          enableGallerySwipe
          parentScrollRef={flatListRef}
          currentIndex={index}
          itemWidth={size.width}
          minScale={1}
          maxScale={4}
          onZoomStateChange={setZoomed}
        >
          <AppImage
            uri={item}
            style={imageStyle}
            resizeMode="contain"
            // No fade: an interrupted one can leave the photo invisible (Android)
            transition={0}
            iconSize={48}
            iconColor="#999"
          />
        </Zoom>
      </View>
    ),
    [pageStyle, imageStyle, size.width],
  );

  const keyExtractor = useCallback(
    (item: string, index: number) => `${index}`,
    [],
  );

  if (!visible) {
    return null;
  }

  const hasMultiple = images.length > 1;
  const displayImages = images.length ? images : [];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.imageModal} onLayout={onRootLayout}>
        <StatusBar barStyle="light-content" />
        <Pressable style={styles.modalCloseButton} onPress={onClose}>
          <CloseIcon
            width={widthScale(24)}
            height={heightScale(24)}
            color={theme.white}
          />
        </Pressable>

        {displayImages.length === 1 && (
          <View style={pageStyle}>
            <Zoom minScale={1} maxScale={4}>
              <AppImage
                uri={displayImages[0]}
                style={imageStyle}
                resizeMode="contain"
                iconSize={48}
                iconColor="#999"
              />
            </Zoom>
          </View>
        )}

        {hasMultiple && (
          <>
            <FlatList<string>
              ref={flatListRef}
              data={displayImages}
              renderItem={renderItem}
              keyExtractor={keyExtractor}
              horizontal
              pagingEnabled
              scrollEnabled={!zoomed}
              // Android default (true) detaches side pages while their photo is
              // still loading; swiping right after opening then showed them black.
              removeClippedSubviews={false}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={onMomentumScrollEnd}
              getItemLayout={(_, index) => ({
                length: size.width,
                offset: size.width * index,
                index,
              })}
              onScrollToIndexFailed={(info) => {
                setTimeout(() => {
                  flatListRef.current?.scrollToOffset({
                    offset: info.index * size.width,
                    animated: false,
                  });
                }, 100);
              }}
            />
            <View style={styles.dotsContainer}>
              {displayImages.map((_, index) => (
                <View
                  key={`dot-${index}`}
                  style={[
                    styles.dot,
                    index === currentIndex
                      ? styles.dotActive
                      : styles.dotInactive,
                    { backgroundColor: theme.white },
                  ]}
                />
              ))}
            </View>
          </>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}
