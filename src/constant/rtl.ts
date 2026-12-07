import { I18nManager } from "react-native";

const MIRROR = { transform: [{ scaleX: -1 }] } as const;

/**
 * Style for back arrows: in Arabic (RTL) the back button sits on the right,
 * so its arrow must point right too. Use as `style={rtlMirror()}`.
 */
export const rtlMirror = () => (I18nManager.isRTL ? MIRROR : undefined);
