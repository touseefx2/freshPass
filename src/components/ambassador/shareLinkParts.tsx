import React, { useMemo } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import type { TFunction } from "i18next";
import { useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { iconScale, moderateWidthScale } from "@/src/theme/dimensions";
import { formatShopPrice } from "@/src/constants/demoShopProduct";
import type { CommunityIcon } from "@/src/components/ambassador/parts";
import type { ShareLink, ShareLinkType } from "@/src/types/sharedReel";

dayjs.extend(relativeTime);

/** Small helpers shared by My share links and Link stats (Phase 5 Part A). */

export const SHARE_LINK_ICON: Record<ShareLinkType, CommunityIcon> = {
  reel: "play-box-outline",
  business: "storefront-outline",
  product: "shopping-outline",
};

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

function priceText(v: unknown): string | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (Number.isFinite(n)) return formatShopPrice(n);
  return text(v);
}

export function shareLinkTypeLabel(type: ShareLinkType, t: TFunction): string {
  return type === "business"
    ? t("shlTypeBusiness")
    : type === "product"
      ? t("shlTypeProduct")
      : t("shlTypeReel");
}

/**
 * Title + optional second line from `shareable_summary`:
 * reel = caption / business_name, business = name, product = name + price.
 */
export function shareLinkTitle(
  link: ShareLink,
  t: TFunction,
): { title: string; subtitle: string | null } {
  const s = link.shareable_summary ?? {};
  if (link.type === "business") {
    return { title: text(s.name) ?? t("shlTypeBusiness"), subtitle: null };
  }
  if (link.type === "product") {
    return {
      title: text(s.name) ?? t("shlTypeProduct"),
      subtitle: priceText(s.price),
    };
  }
  const caption = text(s.caption);
  const business = text(s.business_name);
  if (caption) return { title: caption, subtitle: business };
  return { title: business ?? t("shlTypeReel"), subtitle: null };
}

/** "5 minutes ago" within a week, then "Dec 4, 2026". */
export function formatShareTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = dayjs(iso);
  if (!d.isValid()) return null;
  return dayjs().diff(d, "day") < 7 ? d.fromNow() : d.format("MMM D, YYYY");
}

export function ShareLinkTypeIcon({
  type,
  size = 44,
  style,
}: {
  type: ShareLinkType;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const box = moderateWidthScale(size);
  return (
    <View
      style={[
        styles.icon,
        { width: box, height: box, borderRadius: box / 2 },
        type === "product" && styles.iconWarm,
        style,
      ]}
    >
      <MaterialCommunityIcons
        name={SHARE_LINK_ICON[type]}
        size={iconScale(size * 0.48)}
        color={type === "product" ? theme.goldTextDark : theme.buttonBack}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    icon: {
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.mintTint,
    },
    iconWarm: {
      backgroundColor: theme.tileGoldCream,
    },
  });
