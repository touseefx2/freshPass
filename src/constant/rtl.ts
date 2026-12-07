import { I18nManager } from "react-native";

const MIRROR = { transform: [{ scaleX: -1 }] } as const;

/**
 * Style for direction arrows (back buttons, calendar previous / next): in
 * Arabic (RTL) the layout flips, so the arrows must point the other way too.
 * Use as `style={rtlMirror()}`.
 */
export const rtlMirror = () => (I18nManager.isRTL ? MIRROR : undefined);
