import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Image } from "expo-image";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  heightScale,
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { ApiService, isRequestCanceled } from "@/src/services/api";
import { exploreEndpoints } from "@/src/services/endpoints";
import { getOwnBusinessIds } from "@/src/state/slices/userSlice";
import { resolveApiImageUrl } from "@/src/utils/media";
import Logger from "@/src/services/logger";

export type PickedPro = {
  id: number;
  title: string;
  image_url: string | null;
  /** Category · address line from the picker, when known */
  subtitle?: string | null;
};

type ProRow = PickedPro & {
  subtitle: string | null;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onSelect: (pro: PickedPro) => void;
  title?: string;
};

const DEBOUNCE_MS = 350;

type AnyRecord = Record<string, unknown>;
const asRecord = (v: unknown): AnyRecord | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as AnyRecord) : null;
const toText = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

/** `data.businesses` of GET /api/service-business-list (same as Explore search). */
function readPros(response: unknown, exclude: number[]): ProRow[] {
  const data = asRecord(asRecord(response)?.data);
  const list = Array.isArray(data?.businesses) ? data.businesses : [];
  const rows: ProRow[] = [];
  const seen = new Set<number>();
  for (const raw of list) {
    const b = asRecord(raw);
    const id = Number(b?.id);
    if (!b || !Number.isFinite(id) || seen.has(id) || exclude.includes(id)) {
      continue;
    }
    seen.add(id);
    const address = [toText(b.street_address), toText(b.city)]
      .filter(Boolean)
      .join(", ");
    const category = toText(asRecord(b.category)?.name);
    rows.push({
      id,
      title: toText(b.title) ?? toText(b.name) ?? "",
      image_url: resolveApiImageUrl(
        toText(b.logo_url) ?? toText(b.image_url) ?? null,
      ),
      subtitle: [category, address].filter(Boolean).join(" · ") || null,
    });
  }
  return rows;
}

/**
 * Bottom sheet to pick a pro (any active business except your own) by name.
 * Used by Share a Reel and "Send again" on My Reels.
 */
export default function ProPickerSheet({ visible, onClose, onSelect, title }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { bottom: safeBottom } = useSafeAreaInsets();
  // A string, so other user-state updates don't restart the search
  const ownKey = useAppSelector((state) => getOwnBusinessIds(state.user).join(","));
  const ownIds = useMemo(
    () => (ownKey ? ownKey.split(",").map(Number) : []),
    [ownKey],
  );

  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<ProRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [searched, setSearched] = useState(false);
  const requestRef = useRef(0);

  const runSearch = useCallback(
    async (search: string) => {
      const request = ++requestRef.current;
      const trimmed = search.trim();
      setLoading(true);
      setError(false);
      try {
        const url = exploreEndpoints.serviceBusinessList(trimmed, {
          businesses_only: true,
          exclude_business_id: ownIds[0],
        });
        const response = await ApiService.get(url);
        if (request !== requestRef.current) return;
        setRows(readPros(response, ownIds));
        setSearched(true);
      } catch (err) {
        if (request !== requestRef.current || isRequestCanceled(err)) return;
        setRows([]);
        // An empty search may not be allowed: just ask for a name then
        if (trimmed) {
          Logger.warn("Pro search failed:", err);
          setError(true);
          setSearched(true);
        } else {
          setSearched(false);
        }
      } finally {
        if (request === requestRef.current) setLoading(false);
      }
    },
    [ownIds],
  );

  // Fresh, empty search every time the sheet opens
  useEffect(() => {
    if (!visible) {
      // Drop answers that arrive after closing
      requestRef.current += 1;
      setLoading(false);
      return;
    }
    setQuery("");
    setRows([]);
    setSearched(false);
    setError(false);
    setLoading(true);
  }, [visible]);

  // Debounced search on every change (also the first, empty one on open)
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      void runSearch(query);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, visible, runSearch]);

  const onChangeQuery = useCallback((text: string) => {
    setQuery(text);
  }, []);

  const handleSelect = useCallback(
    (row: ProRow) => {
      Keyboard.dismiss();
      onSelect({
        id: row.id,
        title: row.title,
        image_url: row.image_url,
        subtitle: row.subtitle,
      });
      onClose();
    },
    [onClose, onSelect],
  );

  const renderEmpty = () => {
    if (loading) {
      return (
        <View style={styles.state}>
          <ActivityIndicator size="small" color={theme.darkGreen} />
        </View>
      );
    }
    if (error) {
      return (
        <View style={styles.state}>
          <MaterialCommunityIcons
            name="cloud-off-outline"
            size={iconScale(28)}
            color={theme.lightGreen}
          />
          <Text style={styles.stateText}>{t("srProSearchFailed")}</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => void runSearch(query)}
            style={styles.retry}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="refresh" size={iconScale(16)} color={theme.white} />
            <Text style={styles.retryText}>{t("retry")}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (!searched || !query.trim()) {
      // Empty search box: ask for a name
      return (
        <View style={styles.state}>
          <MaterialCommunityIcons
            name="store-search-outline"
            size={iconScale(28)}
            color={theme.lightGreen}
          />
          <Text style={styles.stateText}>{t("srProSearchHint")}</Text>
        </View>
      );
    }
    return (
      <View style={styles.state}>
        <MaterialCommunityIcons
          name="store-remove-outline"
          size={iconScale(28)}
          color={theme.lightGreen}
        />
        <Text style={styles.stateTitle}>{t("srProNoneFound")}</Text>
        <Text style={styles.stateText}>{t("srProNoneFoundText")}</Text>
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity
          activeOpacity={1}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("close")}
        />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(moderateHeightScale(20), safeBottom + moderateHeightScale(8)) },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title} accessibilityRole="header">
              {title ?? t("srChooseYourPro")}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("close")}
            >
              <MaterialCommunityIcons name="close" size={iconScale(22)} color={theme.darkGreen} />
            </TouchableOpacity>
          </View>

          <View style={styles.searchBox}>
            <MaterialCommunityIcons name="magnify" size={iconScale(20)} color={theme.lightGreen} />
            <TextInput
              value={query}
              onChangeText={onChangeQuery}
              placeholder={t("srProSearchPlaceholder")}
              placeholderTextColor={theme.lightGreen5}
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              onSubmitEditing={() => void runSearch(query)}
              accessibilityLabel={t("srProSearchPlaceholder")}
            />
            {query ? (
              <TouchableOpacity
                onPress={() => setQuery("")}
                style={styles.clearButton}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("srProSearchClear")}
              >
                <MaterialCommunityIcons
                  name="close-circle"
                  size={iconScale(18)}
                  color={theme.lightGreen}
                />
              </TouchableOpacity>
            ) : null}
          </View>

          <FlatList
            data={loading && rows.length === 0 ? [] : rows}
            keyExtractor={(item) => String(item.id)}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            style={styles.list}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={renderEmpty}
            ListHeaderComponent={
              loading && rows.length > 0 ? (
                <ActivityIndicator
                  size="small"
                  color={theme.darkGreen}
                  style={styles.inlineLoader}
                />
              ) : null
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => handleSelect(item)}
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={[item.title, item.subtitle].filter(Boolean).join(", ")}
              >
                <View style={styles.avatar}>
                  {item.image_url ? (
                    <Image
                      source={{ uri: item.image_url }}
                      style={styles.avatarImage}
                      contentFit="cover"
                      transition={120}
                    />
                  ) : (
                    <MaterialCommunityIcons
                      name="storefront-outline"
                      size={iconScale(20)}
                      color={theme.darkGreen}
                    />
                  )}
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  {item.subtitle ? (
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {item.subtitle}
                    </Text>
                  ) : null}
                </View>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={iconScale(20)}
                  color={theme.lightGreen}
                />
              </TouchableOpacity>
            )}
            showsVerticalScrollIndicator={false}
          />
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "flex-end",
    },
    sheet: {
      backgroundColor: theme.background,
      borderTopLeftRadius: moderateWidthScale(20),
      borderTopRightRadius: moderateWidthScale(20),
      paddingHorizontal: moderateWidthScale(20),
      paddingTop: moderateHeightScale(12),
      height: "82%",
    },
    handle: {
      alignSelf: "center",
      width: moderateWidthScale(40),
      height: moderateHeightScale(4),
      borderRadius: moderateWidthScale(2),
      backgroundColor: theme.borderNormal,
      marginBottom: moderateHeightScale(10),
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: moderateHeightScale(10),
    },
    title: {
      flex: 1,
      fontSize: fontSize.size18,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    closeButton: {
      width: heightScale(44),
      height: heightScale(44),
      alignItems: "center",
      justifyContent: "center",
      marginRight: -moderateWidthScale(10),
    },
    searchBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(8),
      minHeight: heightScale(48),
      paddingHorizontal: moderateWidthScale(14),
      borderRadius: moderateWidthScale(14),
      borderWidth: 1,
      borderColor: theme.borderNormal,
      backgroundColor: theme.white,
    },
    searchInput: {
      flex: 1,
      alignSelf: "stretch",
      fontSize: fontSize.size15,
      fontFamily: fonts.fontRegular,
      color: theme.darkGreen,
      paddingVertical: 0,
    },
    clearButton: {
      width: heightScale(32),
      height: heightScale(32),
      alignItems: "center",
      justifyContent: "center",
    },
    list: {
      flex: 1,
      marginTop: moderateHeightScale(8),
    },
    listContent: {
      flexGrow: 1,
      paddingBottom: moderateHeightScale(12),
    },
    inlineLoader: {
      paddingVertical: moderateHeightScale(8),
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(12),
      minHeight: heightScale(60),
      paddingVertical: moderateHeightScale(10),
      borderBottomWidth: 1,
      borderBottomColor: theme.borderLight,
    },
    avatar: {
      width: moderateWidthScale(44),
      height: moderateWidthScale(44),
      borderRadius: moderateWidthScale(22),
      backgroundColor: theme.mintTint,
      borderWidth: 1,
      borderColor: theme.goldBorder,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    avatarImage: {
      width: "100%",
      height: "100%",
    },
    rowBody: {
      flex: 1,
      gap: moderateHeightScale(2),
    },
    rowTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
    },
    rowSub: {
      fontSize: fontSize.size12,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
    },
    state: {
      flex: 1,
      alignItems: "center",
      paddingTop: moderateHeightScale(36),
      paddingHorizontal: moderateWidthScale(16),
      gap: moderateHeightScale(8),
    },
    stateTitle: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontBold,
      color: theme.darkGreen,
      textAlign: "center",
    },
    stateText: {
      fontSize: fontSize.size13,
      lineHeight: fontSize.size13 * 1.45,
      fontFamily: fonts.fontRegular,
      color: theme.lightGreen,
      textAlign: "center",
    },
    retry: {
      marginTop: moderateHeightScale(6),
      flexDirection: "row",
      alignItems: "center",
      gap: moderateWidthScale(6),
      minHeight: heightScale(44),
      paddingHorizontal: moderateWidthScale(18),
      borderRadius: 999,
      backgroundColor: theme.darkGreen,
    },
    retryText: {
      fontSize: fontSize.size14,
      fontFamily: fonts.fontBold,
      color: theme.white,
    },
  });
