const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

/**
 * Stripe's CardFormView requires a MaterialComponents theme on Android.
 * The default AppCompat theme causes an InflateException crash.
 *
 * The app has no dark theme, so the theme is Light (not DayNight) and
 * force-dark is off: native popups (Alert, pickers) stay light even when
 * the phone is in dark mode.
 */
function withAndroidMaterialTheme(config) {
  return withDangerousMod(config, [
    "android",
    (config) => {
      const stylesPath = path.join(
        config.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "values",
        "styles.xml",
      );
      if (fs.existsSync(stylesPath)) {
        let content = fs.readFileSync(stylesPath, "utf-8");
        content = content
          .replace(
            /Theme\.(AppCompat|MaterialComponents)\.DayNight\.NoActionBar/,
            "Theme.MaterialComponents.Light.NoActionBar",
          );
        if (!content.includes("android:forceDarkAllowed")) {
          content = content.replace(
            /(<style name="AppTheme"[^>]*>)/,
            '$1\n    <item name="android:forceDarkAllowed" tools:targetApi="29">false</item>',
          );
        }
        fs.writeFileSync(stylesPath, content, "utf-8");
      }
      return config;
    },
  ]);
}

module.exports = withAndroidMaterialTheme;
