#!/usr/bin/env node
/**
 * Publish an OTA (EAS Update).
 *
 *   npm run update:dev  -- "message"   → dev builds   (channel development, .env.dev)
 *   npm run update:prod -- "message"   → live builds  (channel production,  .env.prod)
 *
 * Env values come from the local file, NOT from EAS environments: the EAS
 * "production" environment holds dev API values. Refuses to publish when the
 * file's API URL doesn't match the target.
 *
 * Only JS/TS changes. Native changes (new package, permissions, app.json
 * native settings, version bump) need a new build.
 */

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { liveUrlInDevBundle } = require("./release-env");

const ROOT = path.resolve(__dirname, "..");

const TARGETS = {
  dev: {
    channel: "development",
    envFile: ".env.dev",
    api: "https://dev.getfreshpass.com/",
  },
  prod: {
    channel: "production",
    envFile: ".env.prod",
    api: "https://getfreshpass.com/",
  },
};

function fail(message) {
  console.error(`\n❌ ${message}\n`);
  process.exit(1);
}

const target = TARGETS[process.argv[2]];
if (!target) fail("Use: node scripts/ota-update.js dev|prod \"message\"");

const envPath = path.join(ROOT, target.envFile);
if (!fs.existsSync(envPath)) fail(`${target.envFile} not found`);

const env = { ...process.env };
for (const raw of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith("#") || !line.includes("=")) continue;
  const i = line.indexOf("=");
  const key = line.slice(0, i).trim();
  let value = line.slice(i + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  // The env file wins over the shell and over .env (Expo never overrides set vars)
  env[key] = value;
}

if (env.EXPO_PUBLIC_API_BASE_URL !== target.api) {
  fail(
    `${target.envFile} API is "${env.EXPO_PUBLIC_API_BASE_URL}", expected "${target.api}". Not publishing.`,
  );
}

const message = process.argv.slice(3).join(" ").trim();
if (!message) fail(`Add a message: npm run update:${process.argv[2]} -- "what changed"`);

const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8"));
console.log(
  `\n🚀 OTA → ${target.channel} channel | OTA version ${typeof appJson.expo.runtimeVersion === "string" ? appJson.expo.runtimeVersion : appJson.expo.version} | API ${env.EXPO_PUBLIC_API_BASE_URL}\n`,
);

// 12-01: an update:prod shipped DEV URLs to live users. EXPO_PUBLIC_* values
// are inlined at transform time and Metro reused its cache from the dev
// `.env` run. So: always bundle with --clear, check the bundles, and only then
// publish those exact files (--skip-bundler).
const DIST = path.join(ROOT, "dist");
const DEV_HOSTS = ["dev.getfreshpass.com", "dev-ai.getfreshpass.com"];

fs.rmSync(DIST, { recursive: true, force: true });
console.log("📦 Bundling with a clean Metro cache (takes a few minutes)…\n");
const exported = spawnSync(
  "npx",
  ["expo", "export", "--platform", "android", "--platform", "ios", "--clear", "--output-dir", "dist"],
  { cwd: ROOT, env, stdio: "inherit" },
);
if (exported.status !== 0) fail("expo export failed. Nothing published.");

const jsDir = path.join(DIST, "_expo", "static", "js");
for (const platform of ["android", "ios"]) {
  const dir = path.join(jsDir, platform);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  if (!files.length) fail(`No ${platform} bundle in dist/. Nothing published.`);
  for (const file of files) {
    const text = fs.readFileSync(path.join(dir, file)).toString("latin1");
    if (!text.includes(target.api)) {
      fail(`${platform} bundle does not contain ${target.api}. Nothing published.`);
    }
    if (process.argv[2] === "prod") {
      const devHost = DEV_HOSTS.find((h) => text.includes(`https://${h}/`));
      if (devHost) {
        fail(`${platform} bundle contains ${devHost} (DEV) — would break live users. Nothing published.`);
      }
    } else {
      const live = liveUrlInDevBundle(text);
      if (live) fail(`${platform} DEV bundle contains ${live} (half live). Nothing published.`);
    }
  }
  console.log(`✅ ${platform} bundle uses ${target.api}`);
}

if (process.env.OTA_DRY_RUN) {
  console.log("\nOTA_DRY_RUN set: bundles checked, nothing published.\n");
  process.exit(0);
}

const result = spawnSync(
  "eas",
  [
    "update",
    "--channel", target.channel,
    "--message", message,
    "--skip-bundler",
    "--input-dir", "dist",
  ],
  { cwd: ROOT, env, stdio: "inherit" },
);
process.exit(result.status ?? 1);
