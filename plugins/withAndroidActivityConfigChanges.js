const { withAndroidManifest } = require("@expo/config-plugins");

/**
 * MainActivity handles a few more config changes itself instead of being
 * destroyed and recreated. A recreate while the photo picker or camera is
 * open loses the picked photo. Samsung phones trigger these often: font
 * size/style, pop-up view, split screen, DeX, system language.
 *
 * - fontScale: font scaling is ignored app-wide (RN patch), so nothing to redo.
 * - smallestScreenSize: pairs with screenSize/screenLayout (multi-window).
 * - locale/layoutDirection: the app uses its own language and direction.
 *
 * density is left out on purpose: React Native does not re-read display
 * metrics on its own, so a screen zoom change must still recreate.
 * The expo-image-picker patch handles any recreate that still happens.
 */
const EXTRA_CONFIG_CHANGES = [
  "smallestScreenSize",
  "fontScale",
  "locale",
  "layoutDirection",
];

function withAndroidActivityConfigChanges(config) {
  return withAndroidManifest(config, (config) => {
    const app = config.modResults.manifest.application?.[0];
    const main = app?.activity?.find(
      (a) => a.$?.["android:name"] === ".MainActivity",
    );
    if (main) {
      const current = (main.$["android:configChanges"] || "")
        .split("|")
        .filter(Boolean);
      for (const change of EXTRA_CONFIG_CHANGES) {
        if (!current.includes(change)) current.push(change);
      }
      main.$["android:configChanges"] = current.join("|");
    }
    return config;
  });
}

module.exports = withAndroidActivityConfigChanges;
