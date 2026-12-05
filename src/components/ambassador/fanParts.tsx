import React, { useMemo } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { resolveApiImageUrl } from "@/src/utils/media";
import { FanRankBadge, formatCount } from "@/src/components/ambassador/parts";
import type { FanProfile } from "@/src/types/fanProfile";
import type { FeedReel } from "@/src/types/reels";

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    avatar: {
      backgroundColor: theme.mintTint,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      borderColor: theme.goldBorder,
    },
    initials: {
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    tile: {
      aspectRatio: 9 / 16,
      borderRadius: moderateWidthScale(10),
      overflow: "hidden",
      backgroundColor: theme.darkGreen,
    },
    tileViews: {
      position: "absolute",
      left: moderateWidthScale(6),
      bottom: moderateHeightScale(6),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(3),
      paddingHorizontal: moderateWidthScale(6),
      paddingVertical: moderateHeightScale(2),
      borderRadius: 999,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    tileViewsText: {
      fontSize: fontSize.size11,
      fontFamily: fonts.fontBold,
      color: theme.white,
      fontVariant: ["tabular-nums"],
    },
    tilePosted: {
      position: "absolute",
      top: moderateHeightScale(6),
      right: moderateWidthScale(6),
      width: moderateWidthScale(22),
      height: moderateWidthScale(22),
      borderRadius: moderateWidthScale(11),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(64),
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(10),
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(16),
      borderWidth: 1,
      borderColor: theme.borderNormal,
    },
    rowBody: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    rowName: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    rowUser: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    rowTitle: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: moderateWidthScale(6),
    },
  });

function useFanStyles() {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  return { theme, styles };
}

/** Round member photo; initials when there is none. */
export function FanAvatar({
  uri,
  name,
  size,
  ring = false,
  style,
}: {
  uri: string | null | undefined;
  name: string;
  size: number;
  ring?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { styles } = useFanStyles();
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "?";
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: ring ? 2 : 0,
        },
        style,
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          transition={150}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text style={[styles.initials, { fontSize: size * 0.36 }]}>{initials}</Text>
      )}
    </View>
  );
}

/** Width of one tile in a 3-column grid with the given side padding and gap. */
export function useGridTileWidth(sidePadding: number, gap: number, columns = 3) {
  const { width } = useWindowDimensions();
  return Math.floor((width - sidePadding * 2 - gap * (columns - 1)) / columns);
}

/** Reel thumbnail with its view count (fan profile grid, previews). */
export function ReelGridTile({
  reel,
  width,
  aspectRatio,
  onPress,
}: {
  reel: FeedReel;
  width: number;
  /** width / height; default 9 / 16 */
  aspectRatio?: number;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const { theme, styles } = useFanStyles();
  const thumb = resolveApiImageUrl(reel.video?.thumbnail_url ?? null);
  const views = formatCount(reel.stats?.views);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={!onPress}
      style={[styles.tile, { width }, aspectRatio ? { aspectRatio } : null]}
      accessibilityRole="button"
      accessibilityLabel={[reel.caption, t("fanReelViews", { views })]
        .filter(Boolean)
        .join(", ")}
    >
      {thumb ? (
        <Image
          source={{ uri: thumb }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      ) : null}
      {reel.posted_by_member ? (
        <View style={styles.tilePosted}>
          <MaterialCommunityIcons
            name="account-star"
            size={iconScale(13)}
            color={theme.goldenBuy}
          />
        </View>
      ) : null}
      <View style={styles.tileViews}>
        <MaterialCommunityIcons name="play" size={iconScale(12)} color={theme.white} />
        <Text style={styles.tileViewsText}>{views}</Text>
      </View>
    </TouchableOpacity>
  );
}

/** One member in the followers / following / blocked lists. */
export function MemberRow({
  profile,
  onPress,
  right,
}: {
  profile: FanProfile;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  const { styles } = useFanStyles();
  const name = profile.display_name || profile.username;
  const body = (
    <>
      <FanAvatar uri={profile.photo_url} name={name} size={moderateWidthScale(44)} />
      <View style={styles.rowBody}>
        <View style={styles.rowTitle}>
          <Text style={styles.rowName} numberOfLines={1}>
            {name}
          </Text>
          <FanRankBadge rank={profile.rank} small />
        </View>
        {profile.username ? (
          <Text style={styles.rowUser} numberOfLines={1}>
            @{profile.username}
          </Text>
        ) : null}
      </View>
      {right}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={[name, profile.username ? `@${profile.username}` : null]
        .filter(Boolean)
        .join(", ")}
    >
      {body}
    </TouchableOpacity>
  );
}
