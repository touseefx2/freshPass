#!/usr/bin/env node
/**
 * Release env guard: makes sure a local build really uses the API in .env.
 *
 * Why: the 11-26 live Android build (128) shipped the DEV API although .env
 * was PROD. Gradle reused an old JS bundle (.env is not a Gradle input) and
 * android/ + ios/ still came from a dev prebuild (OTA channel "development").
 *
 * Used by android-release.js and ios-version.js. Also a CLI:
 *   npm run ios:verify   → checks the newest Xcode archive (JS + OTA channel)
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const DEV_HOSTS = ["dev.getfreshpass.com", "dev-ai.getfreshpass.com"];
// Only in LIVE bundles. Found inside a DEV bundle = half-live bundle from a stale Metro cache.
const LIVE_ONLY_URLS = ["https://ai.getfreshpass.com/"];

/** Metro transform cache: EXPO_PUBLIC_* values are baked into it (12-01 OTA incident). */
function clearMetroCache() {
  const targets = [path.join(ROOT, "node_modules/.cache")];
  for (const name of fs.readdirSync(os.tmpdir())) {
    if (name.startsWith("metro-") || name.startsWith("haste-map")) targets.push(path.join(os.tmpdir(), name));
  }
  for (const dir of targets) {
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("🧹 Metro cache deleted (bundle will be built fresh from the current .env)");
}

/** DEV bundle that still has live-only URLs → mixed env. Returns the URL or null. */
function liveUrlInDevBundle(text) {
  return LIVE_ONLY_URLS.find((u) => text.includes(u)) || null;
}

function fail(message) {
  console.error(`\n❌ ${message}\n`);
  process.exit(1);
}

/** API from .env (what Metro inlines) → which OTA channel the build must have. */
function readBuildEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) fail(".env not found — cp .env.prod .env (live) or cp .env.dev .env (dev)");
  const line = fs
    .readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith("EXPO_PUBLIC_API_BASE_URL="));
  const api = line ? line.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "") : "";
  if (!api) fail(".env has no EXPO_PUBLIC_API_BASE_URL");
  if (process.env.EXPO_PUBLIC_API_BASE_URL && process.env.EXPO_PUBLIC_API_BASE_URL !== api) {
    fail(
      `Shell has EXPO_PUBLIC_API_BASE_URL=${process.env.EXPO_PUBLIC_API_BASE_URL} but .env has ${api}. ` +
        "The shell value wins in Expo — unset it first.",
    );
  }
  const isDev = DEV_HOSTS.some((h) => api.includes(`//${h}`));
  return { api, isDev, channel: isDev ? "development" : "production" };
}

function printBuildEnv(env) {
  const label = env.isDev ? "🧪 DEV build" : "🟢 LIVE (prod) build";
  console.log(`${label}  API ${env.api}  OTA channel "${env.channel}"`);
}

/** Channel baked into native config by the last prebuild (null if not found). */
function nativeChannel(file) {
  if (!fs.existsSync(file)) return null;
  // Xcode stores Expo.plist inside the built .app as a BINARY plist — read it with plutil.
  if (file.endsWith(".plist") && process.platform === "darwin") {
    const r = spawnSync("plutil", ["-extract", "EXUpdatesRequestHeaders.expo-channel-name", "raw", file], {
      encoding: "utf8",
    });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  const text = fs.readFileSync(file, "utf8");
  const m =
    text.match(/expo-channel-name&quot;:&quot;([a-z]+)&quot;/) || // AndroidManifest.xml
    text.match(/<key>expo-channel-name<\/key>\s*<string>([a-z]+)<\/string>/); // Expo.plist
  return m ? m[1] : null;
}

/** JS bundle check: right API inside, no dev host in a live build. */
function checkBundleText(text, env, where) {
  if (!text.includes(env.api)) {
    fail(`${where}: JS bundle does not contain ${env.api} — it was built with a different .env. Do NOT upload.`);
  }
  if (!env.isDev) {
    const dev = DEV_HOSTS.find((h) => text.includes(`https://${h}/`));
    if (dev) fail(`${where}: LIVE build but JS bundle contains ${dev}. Do NOT upload.`);
  } else {
    const live = liveUrlInDevBundle(text);
    if (live) fail(`${where}: DEV build but JS bundle contains ${live} (half live, stale Metro cache). Do NOT share.`);
  }
  console.log(`✅ ${where}: JS bundle uses ${env.api}`);
}

function run(cmd, args, cwd = ROOT) {
  console.log(`\n▶ ${cmd} ${args.join(" ")}\n`);
  const result = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) fail(`Command failed: ${cmd} ${args.join(" ")}`);
}

/** OTA runtime version baked into the build (= app.json "version" at build time). */
function iosRuntimeVersion(expoPlist) {
  const r = spawnSync("plutil", ["-extract", "EXUpdatesRuntimeVersion", "raw", expoPlist]);
  return r.status === 0 ? r.stdout.toString().trim() : null;
}

/** aapt2 from the newest Android SDK build-tools (null if not installed). */
function findAapt2() {
  const bt = path.join(os.homedir(), "Library/Android/sdk/build-tools");
  const versions = fs.existsSync(bt) ? fs.readdirSync(bt).sort() : [];
  const aapt2 = versions.length ? path.join(bt, versions[versions.length - 1], "aapt2") : null;
  return aapt2 && fs.existsSync(aapt2) ? aapt2 : null;
}

/** Store version baked into the build: { name, code } (null values if not found). */
function androidStoreVersion(file, isAab, manifestText) {
  if (isAab) {
    // Proto manifest: attribute name, then its value as a short string.
    const code = manifestText.match(/versionCode[^0-9]{1,6}(\d+)/);
    const name = manifestText.match(/versionName[^0-9]{1,6}(\d[\w.\-]*)/);
    return { name: name ? name[1] : null, code: code ? code[1] : null };
  }
  const aapt2 = findAapt2();
  if (!aapt2) return { name: null, code: null };
  const out = (spawnSync(aapt2, ["dump", "badging", file], { maxBuffer: 64 * 1024 * 1024 }).stdout || "").toString();
  const code = out.match(/versionCode='(\d+)'/);
  const name = out.match(/versionName='([^']*)'/);
  return { name: name ? name[1] : null, code: code ? code[1] : null };
}

/** iOS store version from the archived app's Info.plist: { name, code }. */
function iosStoreVersion(appDir) {
  const read = (key) => {
    const r = spawnSync("plutil", ["-extract", key, "raw", path.join(appDir, "Info.plist")], { encoding: "utf8" });
    return r.status === 0 ? r.stdout.trim() : null;
  };
  return { name: read("CFBundleShortVersionString"), code: read("CFBundleVersion") };
}

/** Prints version name/code of the build, and warns when app.json has moved on since. */
function printStoreVersion(v, platform) {
  const codeLabel = platform === "ios" ? "build number" : "versionCode";
  console.log(`   Version     ${v.name || "❓"}`);
  console.log(`   Code        ${v.code || "❓"}  (${codeLabel})`);
  try {
    const expo = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8")).expo;
    const jsonCode = String(platform === "ios" ? expo.ios?.buildNumber : expo.android?.versionCode);
    if (v.name && v.code && (expo.version !== v.name || jsonCode !== v.code)) {
      console.log(`   ⚠️  app.json now says ${expo.version} / ${jsonCode} — this build is older than app.json`);
    }
  } catch {}
}

function androidRuntimeVersion(file, isAab) {
  if (isAab) {
    const pb = (spawnSync("unzip", ["-p", file, "base/resources.pb"], { maxBuffer: 256 * 1024 * 1024 }).stdout || Buffer.alloc(0)).toString("latin1");
    const i = pb.indexOf("expo_runtime_version");
    const m = i >= 0 ? pb.slice(i, i + 300).match(/(\d+\.\d+\.\d+)/) : null;
    return m ? m[1] : null;
  }
  // APK: compiled resources.arsc — ask aapt2 from the newest SDK build-tools
  const aapt2 = findAapt2();
  if (!aapt2) return null;
  const out = (spawnSync(aapt2, ["dump", "resources", file], { maxBuffer: 256 * 1024 * 1024 }).stdout || "").toString();
  const i = out.indexOf("string/expo_runtime_version");
  const m = i >= 0 ? out.slice(i, i + 300).match(/"(\d+\.\d+\.\d+)"/) : null;
  return m ? m[1] : null;
}

/**
 * After the build is live: which OTA command reaches it, and which app.json
 * "version" that command must be run with.
 */
function printOtaTarget(channel, runtime) {
  const cmd =
    channel === "production" ? "npm run update:prod" : channel === "development" ? "npm run update:dev" : null;
  let appVersion = null;
  try {
    // OTA version = pinned expo.runtimeVersion (string), else expo.version (appVersion policy)
    const expo = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8")).expo;
    appVersion = typeof expo.runtimeVersion === "string" ? expo.runtimeVersion : expo.version;
  } catch {}
  console.log("");
  console.log("   📲 OTA for this build (after it is on Play / App Store / TestFlight / shared):");
  console.log(`      Channel        ${channel}`);
  console.log(`      OTA version    ${runtime || "❓ could not read it from the build"}`);
  console.log(`      Send with      ${cmd ? `${cmd} -- "message"` : "❓ unknown channel — no OTA will reach it"}`);
  if (!runtime) {
    console.log("      app.json must  ❓ unknown — check by hand before sending an OTA (= app.json version when this build was made)");
  } else {
    console.log(`      app.json must  "runtimeVersion": "${runtime}" when you send the OTA`);
  }
  if (appVersion && runtime) {
    console.log(
      appVersion === runtime
        ? `      app.json OTA   "${appVersion}" ✅ an OTA sent now reaches this build`
        : `      app.json OTA   "${appVersion}" ⚠️  an OTA sent now will NOT reach this build (set app.json runtimeVersion to "${runtime}" first)`,
    );
  }
  console.log("");
}

/**
 * CLI: tells which env the newest FreshPass .xcarchive was built with
 * (DEV or LIVE — both are fine, your choice). Fails only when the JS and the
 * native OTA channel disagree (e.g. live JS on a dev prebuild, like 11-26).
 */
function verifyLatestIosArchive() {
  const root = path.join(os.homedir(), "Library/Developer/Xcode/Archives");
  const archives = [];
  for (const day of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    const dir = path.join(root, day);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".xcarchive")) continue;
      const appsDir = path.join(dir, name, "Products/Applications");
      // Other apps' archives live in the same folder — only FreshPass counts.
      const app = fs.existsSync(appsDir) && fs.readdirSync(appsDir).find((a) => a === "FreshPass.app");
      if (!app) continue;
      const full = path.join(appsDir, app);
      archives.push({ name: `${day}/${name}`, app: full, time: fs.statSync(full).mtimeMs });
    }
  }
  if (!archives.length) fail(`No .xcarchive with an app inside ${root}`);
  const latest = archives.sort((a, b) => b.time - a.time)[0];
  console.log(`📦 ${latest.name}`);

  const bundle = path.join(latest.app, "main.jsbundle");
  if (!fs.existsSync(bundle)) fail(`main.jsbundle missing in ${latest.app}`);
  const text = fs.readFileSync(bundle, "latin1");

  // Dev builds contain the dev host; live builds must not contain it at all.
  const devHost = DEV_HOSTS.find((h) => text.includes(`https://${h}/`));
  const isDev = Boolean(devHost);
  const api = isDev ? `https://${devHost}/` : "https://getfreshpass.com/";
  if (!isDev && !text.includes(api)) fail("Could not find the FreshPass API in the archive JS bundle");
  if (isDev && liveUrlInDevBundle(text)) {
    fail(`DEV archive but JS bundle also contains ${liveUrlInDevBundle(text)} (half live, stale Metro cache). Run npm run ios:sync, then archive again. Do NOT upload.`);
  }
  const expectedChannel = isDev ? "development" : "production";
  const channel = nativeChannel(path.join(latest.app, "Expo.plist"));

  console.log("");
  console.log(isDev ? "🧪 This archive is a DEV build" : "🟢 This archive is a LIVE (prod) build");
  console.log(`   API         ${api}`);
  console.log(`   OTA channel ${channel}`);
  printStoreVersion(iosStoreVersion(latest.app), "ios");
  printOtaTarget(channel, iosRuntimeVersion(path.join(latest.app, "Expo.plist")));

  if (channel !== expectedChannel) {
    fail(
      `JS is ${isDev ? "DEV" : "LIVE"} but OTA channel is "${channel}" (should be "${expectedChannel}"). ` +
        "ios/ is from an old prebuild — run npm run ios:sync, then archive again. Do NOT upload.",
    );
  }
  console.log("\n✅ JS and native config match — OK to upload\n");
}

/**
 * CLI: tells which env the release AAB AND the release APK in android/ were
 * built with (or only the file given as argument). Same rule as iOS: fails
 * only when a file's JS and OTA channel disagree.
 */
function verifyAndroidBuild(fileArg) {
  const files = fileArg
    ? [path.resolve(fileArg)]
    : [
        path.join(ROOT, "android/app/build/outputs/bundle/release/app-release.aab"),
        path.join(ROOT, "android/app/build/outputs/apk/release/app-release.apk"),
      ];
  let found = 0;
  let bad = 0;
  for (const file of files) {
    if (!fs.existsSync(file)) {
      console.log(`\n➖ ${path.relative(ROOT, file)} — not built`);
      continue;
    }
    found += 1;
    if (!verifyAndroidFile(file)) bad += 1;
  }
  if (!found) fail("No release AAB / APK found — build first");
  if (bad) fail(`${bad} file(s) have JS and OTA channel from different envs — do NOT upload / share them`);
  console.log("");
}

/** Prints the env of one APK/AAB; false when its JS and channel disagree. */
function verifyAndroidFile(file) {
  const isAab = file.endsWith(".aab");

  const unzip = (entry) =>
    spawnSync("unzip", ["-p", file, entry], { maxBuffer: 512 * 1024 * 1024 }).stdout || Buffer.alloc(0);
  const js = unzip(isAab ? "base/assets/index.android.bundle" : "assets/index.android.bundle").toString("latin1");
  if (!js.length) {
    console.log(`\n❌ ${path.relative(ROOT, file)} — no JS bundle inside`);
    return false;
  }
  // Binary manifest (UTF-16 in APK) — drop the zero bytes to read the channel.
  const manifest = unzip(isAab ? "base/manifest/AndroidManifest.xml" : "AndroidManifest.xml")
    .toString("latin1")
    .replace(/\0/g, "");
  const m = manifest.match(/expo-channel-name":"([a-z]+)"/);
  const channel = m ? m[1] : null;

  const devHost = DEV_HOSTS.find((h) => js.includes(`https://${h}/`));
  const isDev = Boolean(devHost);
  const api = isDev ? `https://${devHost}/` : "https://getfreshpass.com/";
  if (!isDev && !js.includes(api)) {
    console.log(`\n❌ ${path.relative(ROOT, file)} — FreshPass API not found in the JS bundle`);
    return false;
  }
  if (isDev && liveUrlInDevBundle(js)) {
    console.log(`\n❌ ${path.relative(ROOT, file)} — DEV build but JS bundle also contains ${liveUrlInDevBundle(js)} (half live, stale Metro cache). Do NOT share — build again.`);
    return false;
  }
  const expectedChannel = isDev ? "development" : "production";

  const stat = fs.statSync(file);
  console.log(`\n📦 ${path.relative(ROOT, file)}  (${new Date(stat.mtimeMs).toLocaleString()})`);
  console.log(isDev ? "🧪 This is a DEV build" : "🟢 This is a LIVE (prod) build");
  console.log(`   API         ${api}`);
  console.log(`   OTA channel ${channel}`);
  printStoreVersion(androidStoreVersion(file, isAab, manifest), "android");
  printOtaTarget(channel, androidRuntimeVersion(file, isAab));

  if (channel !== expectedChannel) {
    console.log(
      `   ❌ JS is ${isDev ? "DEV" : "LIVE"} but OTA channel is "${channel}" (should be "${expectedChannel}"). ` +
        `Do NOT upload / share — run npm run android:release:${isAab ? "aab" : "apk"} again.`,
    );
    return false;
  }
  console.log("   ✅ JS and native config match");
  return true;
}

module.exports = { readBuildEnv, printBuildEnv, nativeChannel, checkBundleText, clearMetroCache, liveUrlInDevBundle, run, fail };

if (require.main === module) {
  if (process.argv[2] === "ios") verifyLatestIosArchive();
  else if (process.argv[2] === "android") verifyAndroidBuild(process.argv[3]);
  else fail("Use: node scripts/release-env.js ios | android [file.apk|file.aab]");
}
