import React, { useMemo, useRef, useState } from "react";
import {
  I18nManager,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector, useTheme } from "@/src/hooks/hooks";
import { Theme } from "@/src/theme/colors";
import { fontSize, fonts } from "@/src/theme/fonts";
import {
  iconScale,
  moderateHeightScale,
  moderateWidthScale,
} from "@/src/theme/dimensions";
import { APP_LANGUAGES, requestAppLanguage } from "@/src/constant/appLanguages";

type Anchor = { x: number; y: number; width: number; height: number };

const MENU_WIDTH = moderateWidthScale(190);

/**
 * Globe icon for screens before login (role, login, sign up): tap opens a
 * small dropdown with every language in its own name, so someone who picked
 * a language they can't read can still find theirs.
 */
export default function LanguageMenuButton({
  style,
  color,
}: {
  style?: StyleProp<ViewStyle>;
  /** Globe color; defaults to the brand green (white on photo screens) */
  color?: string;
}) {
  const { colors } = useTheme();
  const theme = colors as Theme;
  const styles = useMemo(() => createStyles(theme), [colors]);
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const current = useAppSelector((state) => state.general.language) || "en";
  const { width: screenWidth } = useWindowDimensions();

  const buttonRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  // Separate from `anchor`: the menu fades out after closing, and clearing the
  // position at the same time jumped it to the top-left corner (iOS blink)
  const [visible, setVisible] = useState(false);

  const open = () => {
    // measure (page coordinates), not measureInWindow: on Android the latter
    // leaves out the status bar while the modal starts under it, so the menu
    // opened on top of the icon
    buttonRef.current?.measure((_x, _y, width, height, pageX, pageY) => {
      setAnchor({ x: pageX, y: pageY, width, height });
      setVisible(true);
    });
  };
  const close = () => setVisible(false);

  const pick = (code: string) => {
    close();
    requestAppLanguage(code, current, dispatch);
  };

  // Menu opens under the icon and stays inside the screen. The icon sits at
  // the screen edge (right in English, left in Arabic), so the menu grows
  // inward from it. page x is physical, but `left` means the start
  // side in Arabic, so convert back.
  const rtl = I18nManager.isRTL;
  const gutter = moderateWidthScale(12);
  const physicalLeft = anchor
    ? Math.min(
        Math.max(rtl ? anchor.x : anchor.x + anchor.width - MENU_WIDTH, gutter),
        screenWidth - MENU_WIDTH - gutter,
      )
    : 0;
  const menuStart = rtl
    ? screenWidth - physicalLeft - MENU_WIDTH
    : physicalLeft;
  const menuTop = anchor
    ? anchor.y + anchor.height + moderateHeightScale(6)
    : 0;

  return (
    <>
      <TouchableOpacity
        ref={buttonRef}
        onPress={open}
        activeOpacity={0.7}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={[styles.button, style]}
        accessibilityRole="button"
        accessibilityLabel={t("language")}
      >
        <MaterialIcons
          name="language"
          size={iconScale(22)}
          color={color ?? theme.marketGreen}
        />
      </TouchableOpacity>

      <Modal
        visible={visible && anchor != null}
        transparent
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
      >
        <TouchableWithoutFeedback onPress={close}>
          <View style={StyleSheet.absoluteFill} />
        </TouchableWithoutFeedback>
        <View
          style={[
            styles.menu,
            { position: "absolute", top: menuTop, left: menuStart },
          ]}
        >
          {APP_LANGUAGES.map((lang, index) => {
            const selected = lang.code === current;
            return (
              <TouchableOpacity
                key={lang.code}
                onPress={() => pick(lang.code)}
                activeOpacity={0.7}
                style={[
                  styles.row,
                  index > 0 && styles.rowBorder,
                  selected && styles.rowSelected,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[styles.rowText, selected && styles.rowTextSelected]}
                  numberOfLines={1}
                >
                  {lang.nativeName}
                </Text>
                {selected ? (
                  <MaterialIcons
                    name="check"
                    size={iconScale(18)}
                    color={theme.darkGreen}
                  />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </Modal>
    </>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    // No circle behind the globe: it sits on the screen's own background
    button: {
      width: moderateWidthScale(38),
      height: moderateWidthScale(38),
      alignItems: "center",
      justifyContent: "center",
    },
    menu: {
      width: MENU_WIDTH,
      backgroundColor: theme.white,
      borderRadius: moderateWidthScale(12),
      paddingVertical: moderateHeightScale(4),
      shadowColor: "#000",
      shadowOpacity: 0.15,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: moderateWidthScale(14),
      paddingVertical: moderateHeightScale(11),
    },
    rowBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.borderLight,
    },
    rowSelected: {
      backgroundColor: theme.darkGreen15,
    },
    rowText: {
      fontSize: fontSize.size15,
      fontFamily: fonts.fontMedium,
      color: theme.darkGreen,
    },
    rowTextSelected: {
      fontFamily: fonts.fontBold,
    },
  });
