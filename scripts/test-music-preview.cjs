// Run with node scripts/test-music-preview.cjs. No native device or network required.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const path = require("node:path");
const tick = () => new Promise(resolve => setImmediate(resolve));
const source = fs.readFileSync(path.join(__dirname, "../src/hooks/useMusicPreview.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
} }).outputText;

function mount() {
  const seeks = [], plays = [], deleted = [], timers = new Set(), alerts = [];
  let state, cleanup, release;
  class Sound {
    setOnPlaybackStatusUpdate(fn) { this.listener = fn; }
    async loadAsync({uri}, settings) {
      assert.equal(settings.shouldPlay, false);
      this.uri = uri;
      if (uri === "https://slow") await new Promise(resolve => { release = resolve; });
      if (uri === "file://missing" || uri === "https://fail") throw Error("load");
    }
    async playAsync() {
      plays.push(this.uri);
      if (this.uri === "https://error") return { isLoaded: false, error: "network" };
      return { isLoaded: true, isPlaying: this.uri !== "https://stall", positionMillis: 5, durationMillis: 10 };
    }
    async pauseAsync() { return { isLoaded: true, isPlaying: false }; }
    async setPositionAsync(ms) { seeks.push(ms); return { isLoaded: true, isPlaying: true, positionMillis: ms, durationMillis: 10 }; }
    async unloadAsync() {}
  }
  const mocks = {
    react: { useRef: current => ({current}), useState: initial => [initial, next => {state = typeof next === "function" ? next(state) : next;}],
      useEffect: effect => { cleanup = effect(); }, useCallback: fn => fn },
    "react-native": { Alert: {alert: (...args) => alerts.push(args)} },
    "react-i18next": {useTranslation: () => ({t: key => key})},
    "expo-av": {Audio: {Sound, setAudioModeAsync: async () => {}}},
    "expo-file-system/legacy": {cacheDirectory: "file://cache/",
      createDownloadResumable: url => ({ downloadAsync: async () => ({status: url === "https://fail" ? 403 : 200}) }),
      deleteAsync: async uri => deleted.push(uri)},
  };
  const mod = {};
  new Function("__DEV__","exports","require","setTimeout","clearTimeout",js)(
    false, mod, key => mocks[key], fn => {timers.add(fn); return fn;}, fn => timers.delete(fn));
  return {...mod.useMusicPreview(), plays, seeks, alerts, deleted, state: () => state,
    expire: () => [...timers][0](), release: () => release(), unmount: () => cleanup()};
}
(async () => {
  const a = mount();
  await a.toggle("a", "https://a", "file://a");
  assert.deepEqual(a.plays, ["file://a"]);
  assert.equal(a.state().ratio, 0.5);
  await a.seek(8);
  assert.deepEqual(a.seeks, [8]);
  assert.deepEqual([a.state().ratio, a.state().playing], [0.8, true]);
  await a.toggle("a", "https://a");
  assert.equal(a.state().playing, false);
  await a.toggle("a", "https://a");
  assert.equal(a.state().playing, true);
  await a.toggle("b", "https://b", "file://missing");
  await tick();
  assert.equal(a.plays.at(-1), "https://b");
  for (const mode of ["stall", "error"]) {
    const b = mount();
    await b.toggle(mode, "https://" + mode);
    if (mode === "stall") b.expire();
    await tick();
    assert.match(b.plays.at(-1), /^file:\/\/cache\//);
    assert.equal(b.state().playing, true);
    await b.stopPreview();
    assert.deepEqual(b.deleted, [b.plays.at(-1)]);
  }
  for (const mode of ["switch", "close", "timeout"]) {
    const c = mount();
    const pending = c.toggle("a", "https://slow");
    await tick();
    if (mode === "close") c.unmount();
    if (mode === "switch") await c.toggle("b", "https://b");
    if (mode === "timeout") c.expire();
    c.release();
    await pending;
    await tick();
    assert(!c.plays.includes("https://slow"));
    assert.equal(c.plays.length, mode === "close" ? 0 : 1);
  }
  const d = mount();
  await d.toggle("x", "https://fail");
  await tick();
  assert.equal(d.alerts.length, 1);
  assert.equal(d.state().id, null);
  await d.toggle("y", "https://y", "file://missing", true);
  assert.equal(d.alerts.length, 2);
  assert.equal(d.plays.length, 0);
  console.log("PASS local, progress, pause/resume, stale file, stall, error, cleanup, switch, close, timeout, HTTP failure, offline");
})().catch(error => { console.error(error); process.exitCode = 1; });
