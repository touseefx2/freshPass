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
    const dev = DEV_HOSTS.find((h) => text.includes(`//${h}`));
    if (dev) fail(`${where}: LIVE build but JS bundle contains ${dev}. Do NOT upload.`);
  }
  console.log(`✅ ${where}: JS bundle uses ${env.api}`);
}

function run(cmd, args, cwd = ROOT) {
  console.log(`\n▶ ${cmd} ${args.join(" ")}\n`);
  const result = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) fail(`Command failed: ${cmd} ${args.join(" ")}`);
}

/** CLI: check the newest .xcarchive (run after Xcode → Archive, before upload). */
function verifyLatestIosArchive() {
  const env = readBuildEnv();
  printBuildEnv(env);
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
  checkBundleText(fs.readFileSync(bundle, "latin1"), env, "iOS archive");

  const channel = nativeChannel(path.join(latest.app, "Expo.plist"));
  if (channel !== env.channel) {
    fail(`iOS archive OTA channel is "${channel}", expected "${env.channel}". Run npm run ios:sync, then archive again.`);
  }
  console.log(`✅ iOS archive: OTA channel "${channel}"\n`);
}

module.exports = { readBuildEnv, printBuildEnv, nativeChannel, checkBundleText, run, fail };

if (require.main === module && process.argv[2] === "ios") verifyLatestIosArchive();
