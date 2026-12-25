import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: `export * from './src/game/engine.ts';
      export * from './src/game/constants.ts';
      export * from './src/ranking/store.ts';
      export * from './src/ui/boardView.ts';`,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  logLevel: 'silent',
});
const game = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

let nextFrame;
const windowListeners = new Map();
globalThis.window = {
  devicePixelRatio: 1,
  addEventListener(type, callback) {
    if (!windowListeners.has(type)) windowListeners.set(type, []);
    windowListeners.get(type).push(callback);
  },
  removeEventListener() {},
  requestAnimationFrame(callback) { nextFrame = callback; return 1; },
  cancelAnimationFrame() {},
};
const storage = new Map();
let storageBlocked = false;
globalThis.localStorage = {
  getItem(key) { return storage.get(key) ?? null; },
  setItem(key, value) {
    if (storageBlocked) throw new Error('quota exceeded');
    storage.set(key, String(value));
  },
};
globalThis.BroadcastChannel = undefined;
let randomSeed = 123456789;
Math.random = () => {
  randomSeed = (1664525 * randomSeed + 1013904223) >>> 0;
  return randomSeed / 2 ** 32;
};

function engineAt(width = 1280, height = 720) {
  const snapshots = [];
  const summaries = [];
  const canvas = {
    getContext: () => ({ setTransform() {} }),
    getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }),
    addEventListener() {},
    removeEventListener() {},
    classList: { add() {}, remove() {} },
  };
  const engine = new game.BeatSwarmEngine(canvas, {
    onHud: () => {},
    onFinish: (summary) => summaries.push(summary),
    onLiveBroadcast: (snapshot) => snapshots.push(snapshot),
  });
  return { engine, snapshots, summaries };
}

const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

function newStore() {
  storage.clear();
  storageBlocked = false;
  windowListeners.clear();
  return new game.BoothRankingStore();
}

function record(id, overrides = {}) {
  return {
    id, tempo: 'groove', callsign: 'PLAYER', score: 100, kills: 2, maxCombo: 3,
    onBeatPct: 80, cleared: true, badge: 'CROWN', createdAt: Date.now(),
    dateKey: game.todayDateKey(), ...overrides,
  };
}

function summary(overrides = {}) {
  return {
    tempo: 'groove', score: 250, kills: 4, maxCombo: 5, onBeatPct: 80,
    cleared: true, timestamp: Date.now(), ...overrides,
  };
}

test('rankings stay isolated by tempo and filter today versus all-time', () => {
  const store = newStore();
  store.clearAll();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  store.importJson(JSON.stringify([
    record('today', { score: 300 }),
    record('past', { score: 200, dateKey: game.todayDateKey(yesterday) }),
    record('other', { tempo: 'rush', score: 9999 }),
  ]));
  assert.deepEqual(store.loadAll('groove').map((e) => e.id), ['today', 'past']);
  assert.deepEqual(store.loadToday('groove').map((e) => e.id), ['today']);
  assert.deepEqual(store.loadAll('rush').map((e) => e.id), ['other']);
  assert.equal(store.previewRank('groove', 250), 2);
  store.clearToday('groove');
  assert.deepEqual(store.loadAll('groove').map((e) => e.id), ['past']);
  assert.equal(store.loadToday('rush').length, 1);
});

test('corrupt storage and malformed or oversized imports cannot poison the board', () => {
  const store = newStore();
  for (const raw of ['{', '{}', 'null', 'x'.repeat(5 * 1024 * 1024 + 1)]) {
    storage.set(game.STORAGE_KEY, raw);
    assert.equal(store.loadAll().length, 12);
  }
  storage.set(game.STORAGE_KEY, JSON.stringify([null, record('valid'), { id: 'broken' }]));
  assert.deepEqual(store.loadAll().map((e) => e.id), ['valid']);
  const before = store.exportJson();
  for (const text of ['{', '{}', 'null', '"x"', ' '.repeat(5 * 1024 * 1024 + 1)]) {
    assert.throws(() => store.importJson(text));
  }
  assert.deepEqual(JSON.parse(store.exportJson()).entries, JSON.parse(before).entries);
});

test('imports deduplicate IDs, reject invalid tempos and scores, and cap each tempo', () => {
  const store = newStore();
  store.clearAll();
  const entries = Array.from({ length: 55 }, (_, i) => record(`g-${i}`, { score: i }));
  entries.push(record('g-54', { score: 500 }), record('rush', { tempo: 'rush', score: 3 }));
  for (const overrides of [
    { tempo: 'constructor' }, { tempo: null }, { score: -1 }, { score: 1.5 },
    { score: Number.MAX_SAFE_INTEGER + 1 }, { onBeatPct: 101 }, { callsign: '<>' },
  ]) entries.push(record(`invalid-${entries.length}`, overrides));
  assert.equal(store.importJson(JSON.stringify(entries)), 51);
  const groove = store.loadAll('groove');
  assert.equal(groove.length, 50);
  assert.equal(groove[0].id, 'g-54');
  assert.equal(groove[0].score, 500);
  assert.equal(new Set(groove.map((e) => e.id)).size, 50);
  assert.equal(store.loadAll('rush').length, 1);
  assert.equal(store.saveRun('player', summary({ score: 0 })).rank, 51);
  assert.throws(() => store.previewRank('constructor', 1));
  assert.throws(() => store.saveRun('player', summary({ score: -1 })));
});

test('callsigns normalize safely and recognize Latin, Korean, Japanese and Chinese', () => {
  assert.equal(game.sanitizeCallsign('  ｓｋｙ <script>  '), 'SKY SCRIPT');
  for (const [name, script] of [['Sky-01', 'en'], ['한글', 'ko'], ['ｶﾀｶﾅ', 'ja'], ['東京ー', 'ja'], ['中文', 'zh'], ['𠀀', 'zh']]) {
    assert.equal(game.detectNameScript(name), script);
  }
  const astral = '𠀀'.repeat(13);
  assert.equal(game.sanitizeCallsign(astral), '𠀀'.repeat(12));
  assert.match(game.sanitizeCallsign('<>'), /^SKY-\d{3}$/);
});

test('failed storage writes retain scores in memory and recover on the next write', () => {
  const store = newStore();
  store.clearAll();
  assert.equal(store.hasPendingWrites(), false);
  storageBlocked = true;
  const { entry } = store.saveRun('A', summary());
  assert.equal(store.hasPendingWrites(), true);
  assert.equal(store.loadAll('groove')[0].id, entry.id);
  storageBlocked = false;
  store.saveRun('B', summary());
  assert.equal(store.hasPendingWrites(), false);
  assert.equal(JSON.parse(storage.get(game.STORAGE_KEY)).length, 2);
});

test('legacy migration and import keep valid old records and ignore duplicates', () => {
  const store = newStore();
  const legacy = record('legacy', { score: 777 });
  delete legacy.tempo;
  storage.set(game.LEGACY_STORAGE_KEY, JSON.stringify([legacy, { ...legacy, score: 778 }, null]));
  assert.equal(store.loadAll('groove').find((entry) => entry.id === 'legacy').score, 778);
  assert.equal(store.importJson(JSON.stringify({ entries: [{ ...legacy, score: 999 }] })), 1);
  assert.equal(store.loadAll('groove').find((entry) => entry.id === 'legacy').score, 999);
});

test('colliding run IDs remain unique and nonqualifying runs do not broadcast as saved', () => {
  const posted = [];
  globalThis.BroadcastChannel = class { postMessage(message) { posted.push(message); } };
  const store = newStore();
  store.clearAll();
  const random = Math.random;
  Math.random = () => 0.5;
  const run = summary();
  const first = store.saveRun('A', run);
  const second = store.saveRun('B', run);
  Math.random = random;
  assert.notEqual(first.entry.id, second.entry.id);
  assert.equal(store.loadAll('groove').length, 2);
  store.clearAll();
  store.importJson(JSON.stringify(Array.from({ length: 50 }, (_, i) => record(`top-${i}`, { score: 100 + i }))));
  posted.length = 0;
  assert.equal(store.saveRun('C', summary({ score: 1 })).rank, 51);
  assert.equal(posted.some((message) => message.type === 'saved'), false);
  globalThis.BroadcastChannel = undefined;
});

test('broadcast failures cannot break saves and live messages fall back to storage', () => {
  class BrokenChannel {
    postMessage() { throw new Error('channel closed'); }
  }
  globalThis.BroadcastChannel = BrokenChannel;
  const store = newStore();
  const messages = [];
  store.subscribe((message) => messages.push(message));
  store.clearAll();
  const result = store.saveRun('A', summary());
  assert.equal(store.loadAll('groove')[0].id, result.entry.id);
  store.broadcastLive({ active: true, tempo: 'rush', score: 1, combo: 0, kills: 0,
    remainingSec: 90, phase: 'WARM-UP', bpm: 148, hp: 3, maxHp: 3 });
  const eventKey = [...storage.keys()].find((key) => key !== game.STORAGE_KEY);
  assert.ok(eventKey, 'fallback message was written');
  for (const callback of windowListeners.get('storage')) callback({ key: eventKey, newValue: storage.get(eventKey) });
  assert.equal(messages.at(-1).type, 'live');
  assert.equal(messages.at(-1).tempo, 'rush');
  for (const callback of windowListeners.get('storage')) callback({ key: eventKey, newValue: '{' });
  assert.equal(messages.length, 1);
  globalThis.BroadcastChannel = undefined;
});

test('channel construction errors fall back, while working channels post directly', () => {
  globalThis.BroadcastChannel = class { constructor() { throw new Error('unavailable'); } };
  let store = newStore();
  store.clearAll();
  assert.ok([...storage.keys()].some((key) => key !== game.STORAGE_KEY));
  const posted = [];
  globalThis.BroadcastChannel = class { postMessage(message) { posted.push(message); } };
  store = newStore();
  store.clearAll();
  assert.equal(posted[0].type, 'board-updated');
  assert.deepEqual([...storage.keys()], [game.STORAGE_KEY]);
  globalThis.BroadcastChannel = undefined;
});

test('board ignores malformed messages, escapes records, and rejects oversized files before reading', async () => {
  const nodes = new Map();
  const makeNode = () => ({
    innerHTML: '', textContent: '', dataset: {}, style: {}, handlers: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, fn) { this.handlers[type] = fn; },
    remove() {}, click() {},
  });
  const root = {
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, makeNode());
      return nodes.get(selector);
    },
    querySelectorAll() { return []; },
  };
  let subscriber;
  const boardStore = {
    loadToday: () => [record('safe', { callsign: '<한글>', badge: '<bad>' })],
    loadAll: () => [],
    subscribe(fn) { subscriber = fn; },
    importJson() { throw new Error('must not import oversized file'); },
    hasPendingWrites: () => false,
  };
  window.location = { search: '' };
  window.setInterval = () => 1;
  window.setTimeout = () => 1;
  window.clearTimeout = () => {};
  let toast;
  globalThis.document = {
    querySelector: () => null,
    createElement: makeNode,
    body: { appendChild(element) { toast = element; } },
  };
  game.mountBoardView(root, boardStore);
  assert.match(nodes.get('#board-tbody').innerHTML, /&lt;한글&gt;/);
  assert.match(nodes.get('#board-tbody').innerHTML, /&lt;bad&gt;/);
  assert.doesNotThrow(() => subscriber({ type: 'live', active: true, tempo: '__proto__' }));
  assert.equal(nodes.get('#live-state').textContent, 'IDLE');
  assert.doesNotThrow(() => subscriber({ type: 'saved', entry: null }));
  subscriber({ type: 'live', active: true, tempo: 'rush', phase: 'WARM-UP', score: 1,
    combo: 0, kills: 0, remainingSec: 90, bpm: 148, hp: 3, maxHp: 3, updatedAt: Date.now() });
  assert.match(nodes.get('#live-state').textContent, /RUSH/);
  nodes.get('#file-import').files = [{ size: game.MAX_JSON_LENGTH + 1, text() { throw new Error('read'); } }];
  await nodes.get('#file-import').handlers.change();
  assert.equal(toast.textContent, 'INVALID JSON FILE');
  delete globalThis.document;
});

test('fixed world keeps player radius and dash-to-arena ratio across viewports', () => {
  assert.equal(game.WORLD_WIDTH, 1280);
  assert.equal(game.WORLD_HEIGHT, 720);
  assert.equal(game.PLAYER_RADIUS, 16);
  const runs = [[1920, 1080], [844, 390], [390, 844]].map(([w, h]) => {
    const { engine } = engineAt(w, h);
    engine.startRun('groove');
    engine.enemies = [];
    const bounds = engine.getArenaBounds();
    const viewport = engine.getArenaViewport();
    const world = engine.screenToWorld(viewport.offsetX + 900 * viewport.scale, viewport.offsetY + 400 * viewport.scale);
    close(world.x, 900);
    close(world.y, 400);
    engine.executeDash(bounds.right, engine.py, 'PERFECT');
    assert.equal(engine.waves[0].radius, game.PLAYER_RADIUS);
    return {
      bounds,
      ratio: (engine.dashEndX - engine.dashStartX) / (bounds.right - bounds.left),
      screenRatio: ((engine.dashEndX - engine.dashStartX) * viewport.scale) / (viewport.screenRight - viewport.screenLeft),
      radiusRatio: (game.PLAYER_RADIUS * viewport.scale) / (viewport.screenRight - viewport.screenLeft),
    };
  });
  for (const run of runs) {
    assert.deepEqual(run.bounds, runs[0].bounds);
    close(run.ratio, runs[0].ratio);
    close(run.screenRatio, runs[0].ratio);
    close(run.radiusRatio, runs[0].radiusRatio);
  }
});

test('countdown lasts three track beats for each tempo and pauses on rotation', () => {
  for (const tempo of game.TEMPO_ORDER) {
    const { engine } = engineAt();
    engine.startRun(tempo, true);
    const beat = 60 / game.TEMPOS[tempo].baseBpm;
    close(engine.countdownSec, 3 * beat);
    engine.update(beat);
    close(engine.countdownSec, 2 * beat);
    engine.setOrientationBlocked(true);
    engine.update(beat);
    close(engine.countdownSec, 2 * beat);
    engine.setOrientationBlocked(false);
    engine.update(beat);
    close(engine.countdownSec, beat);
    engine.update(beat + 1e-9);
    assert.equal(engine.getMode(), 'playing');
    close(engine.goSec, beat);
    close(engine.elapsedSec, 0);
  }
});

test('delayed frames advance the countdown by real time and carry over to the round', () => {
  const { engine } = engineAt();
  const beat = 60 / game.TEMPOS.groove.baseBpm;
  engine.startRun('groove', true);
  engine.render = () => {};
  engine.startLoop();
  nextFrame(engine.lastTs + beat * 2000);
  close(engine.countdownSec, beat);
  nextFrame(engine.lastTs + (beat + 0.2) * 1000);
  assert.equal(engine.getMode(), 'playing');
  close(engine.elapsedSec, 0.2);
  engine.destroy();
});

test('round cap counts hitstop and delayed animation frames', () => {
  const { engine, summaries } = engineAt();
  engine.startRun('groove');
  engine.hitstopSec = 1;
  engine.elapsedSec = 89.98;
  engine.update(0.05);
  assert.equal(engine.getMode(), 'finished');
  assert.equal(summaries[0].survivedSec, 90);

  engine.startRun('groove');
  engine.elapsedSec = 89.8;
  engine.render = () => {};
  engine.startLoop();
  nextFrame(engine.lastTs + 300);
  assert.equal(engine.getMode(), 'finished');
  assert.equal(summaries[1].survivedSec, 90);
  engine.update(1);
  assert.equal(summaries.length, 2);
  engine.destroy();
});

test('rotation pauses the round clock before normal completion', () => {
  const { engine, summaries } = engineAt();
  engine.startRun('chill');
  engine.elapsedSec = 89.9;
  engine.setOrientationBlocked(true);
  engine.update(1);
  close(engine.elapsedSec, 89.9);
  engine.setOrientationBlocked(false);
  engine.update(0.11);
  assert.equal(engine.getMode(), 'finished');
  assert.equal(summaries[0].survivedSec, 90);
});

test('starting again clears prior run state and reseeds enemy IDs', () => {
  const { engine, snapshots } = engineAt();
  engine.startRun('rush');
  for (const field of ['bolts', 'waves', 'gems', 'cores', 'particles', 'floaters', 'afterimages', 'slashTrails', 'enemyHazards']) {
    engine[field].push({});
  }
  Object.assign(engine, {
    score: 42, kills: 9, combo: 5, maxCombo: 8, perfectCount: 3, goodCount: 2, offCount: 1,
    elapsedSec: 50, hitstopSec: 1, dashSec: 1, overdriveSec: 1, liveBroadcastTimer: 0.2,
    queuedDash: {}, pendingTurnBeat: 9, bossSpawned: true, bossEnraged: true, bossBeatCount: 9,
    orbitLevel: 3, boltLevel: 3, waveLevel: 3,
  });
  engine.startRun('chill', true);
  for (const field of ['bolts', 'waves', 'gems', 'cores', 'particles', 'floaters', 'afterimages', 'slashTrails', 'enemyHazards']) {
    assert.equal(engine[field].length, 0, field);
  }
  for (const field of ['score', 'kills', 'combo', 'maxCombo', 'perfectCount', 'goodCount', 'offCount', 'elapsedSec', 'hitstopSec', 'dashSec', 'overdriveSec', 'liveBroadcastTimer', 'bossBeatCount']) {
    assert.equal(engine[field], 0, field);
  }
  assert.equal(engine.queuedDash, null);
  assert.equal(engine.pendingTurnBeat, null);
  assert.equal(engine.bossSpawned, false);
  assert.equal(engine.bossEnraged, false);
  assert.deepEqual(engine.enemies.map((enemy) => enemy.id), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([engine.orbitLevel, engine.boltLevel, engine.waveLevel], [1, 1, 1]);
  const live = snapshots.at(-1);
  assert.equal(live.mode, 'countdown');
  assert.equal(live.score, 0);
  assert.equal(live.remainingSec, 90);
});