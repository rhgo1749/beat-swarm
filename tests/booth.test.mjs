import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { loadConfigFromFile } from 'vite';

const bundle = await build({
  stdin: {
    contents: `export * from './src/game/engine.ts';
      export * from './src/game/constants.ts';
      export * from './src/ranking/store.ts';
      export * from './src/ui/boardView.ts';
      export * from './src/ui/card.ts';
      export * from './src/audio/beatEngine.ts';`,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
  logLevel: 'silent',
});
const game = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

let nextFrame;
const windowListeners = new Map();
globalThis.window = {
  devicePixelRatio: 1,
  AudioContext: undefined,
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
let readsBlocked = false;
globalThis.localStorage = {
  getItem(key) {
    if (readsBlocked) throw new Error('storage unavailable');
    return storage.get(key) ?? null;
  },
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
  readsBlocked = false;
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

function audioContextClass(initialState = 'running') {
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  const node = () => ({
    gain: param(), frequency: param(), Q: param(), disconnected: false,
    connect(destination) { this.destination = destination; return destination; },
    disconnect() { this.disconnected = true; },
    start() {}, stop() {},
  });
  return class {
    state = initialState;
    currentTime = 0;
    sampleRate = 100;
    destination = {};
    createGain() { return node(); }
    createOscillator() { return node(); }
    createBiquadFilter() { return node(); }
    createBufferSource() { return node(); }
    createBuffer() { return { getChannelData: () => new Float32Array(25) }; }
    resume() { return Promise.resolve(); }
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

test('failed reads never promote fallback seeds or overwrite durable records', () => {
  const store = newStore();
  const durable = record('durable');
  storage.set(game.STORAGE_KEY, JSON.stringify([durable]));
  readsBlocked = true;
  store.loadAll();
  assert.equal(store.hasPendingWrites(), false);
  const saved = store.saveRun('OFFLINE', summary()).entry;
  assert.equal(store.hasPendingWrites(), true);
  assert.deepEqual(JSON.parse(storage.get(game.STORAGE_KEY)), [durable]);
  assert.ok(store.loadAll().some((entry) => entry.id === saved.id));
  const remote = record('remote', { score: 200 });
  storage.set(game.STORAGE_KEY, JSON.stringify([durable, remote]));
  readsBlocked = false;
  store.saveRun('RECOVERED', summary());
  assert.equal(store.hasPendingWrites(), false);
  const ids = JSON.parse(storage.get(game.STORAGE_KEY)).map((entry) => entry.id);
  for (const id of ['durable', 'remote', saved.id]) assert.ok(ids.includes(id), id);
  assert.equal(ids.length, 4);
});

test('pending operations replay in order over the latest durable snapshot', () => {
  const store = newStore();
  store.clearAll();
  const past = new Date();
  past.setDate(past.getDate() - 1);
  storageBlocked = true;
  store.importJson(JSON.stringify([record('before-clear')]));
  store.clearToday('groove');
  store.importJson(JSON.stringify([record('after-clear')]));
  storage.set(game.STORAGE_KEY, JSON.stringify([
    record('remote-today'), record('remote-past', { dateKey: game.todayDateKey(past) }),
    record('remote-rush', { tempo: 'rush' }),
  ]));
  storageBlocked = false;
  store.saveRun('RECOVERED', summary());
  const ids = JSON.parse(storage.get(game.STORAGE_KEY)).map((entry) => entry.id);
  assert.ok(ids.includes('remote-past'));
  assert.ok(ids.includes('remote-rush'));
  assert.ok(ids.includes('after-clear'));
  assert.ok(!ids.includes('before-clear'));
  assert.ok(!ids.includes('remote-today'));
  assert.equal(store.hasPendingWrites(), false);
});

test('clearAll stays pending across repeated failures and clears the recovered snapshot', () => {
  const store = newStore();
  storage.set(game.STORAGE_KEY, JSON.stringify([record('original')]));
  storageBlocked = true;
  store.clearAll();
  store.importJson(JSON.stringify([record('kept')]));
  assert.equal(store.hasPendingWrites(), true);
  assert.deepEqual(JSON.parse(storage.get(game.STORAGE_KEY)).map((entry) => entry.id), ['original']);
  storage.set(game.STORAGE_KEY, JSON.stringify([record('remote')]));
  storageBlocked = false;
  store.importJson(JSON.stringify([record('final')]));
  assert.deepEqual(new Set(JSON.parse(storage.get(game.STORAGE_KEY)).map((entry) => entry.id)), new Set(['kept', 'final']));
  assert.equal(store.hasPendingWrites(), false);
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

test('channel construction errors fall back, while working channels also publish to storage', () => {
  globalThis.BroadcastChannel = class { constructor() { throw new Error('unavailable'); } };
  let store = newStore();
  store.clearAll();
  assert.ok([...storage.keys()].some((key) => key !== game.STORAGE_KEY));
  const posted = [];
  globalThis.BroadcastChannel = class { postMessage(message) { posted.push(message); } };
  store = newStore();
  store.clearAll();
  assert.equal(posted[0].type, 'board-updated');
  assert.ok([...storage.keys()].some((key) => key !== game.STORAGE_KEY));
  globalThis.BroadcastChannel = undefined;
});

test('mixed transports deliver each message once, including board updates', () => {
  const channels = [];
  const posted = [];
  globalThis.BroadcastChannel = class {
    constructor() { channels.push(this); }
    postMessage(message) { posted.push(message); }
  };
  const sender = newStore();
  const receiver = new game.BoothRankingStore();
  globalThis.BroadcastChannel = class { constructor() { throw new Error('unavailable'); } };
  const fallback = new game.BoothRankingStore();
  const received = [];
  const fallbackReceived = [];
  receiver.subscribe((msg) => received.push(msg));
  fallback.subscribe((msg) => fallbackReceived.push(msg));
  const deliver = () => {
    const key = [...storage.keys()].find((key) => key !== game.STORAGE_KEY);
    for (const listener of windowListeners.get('storage')) {
      listener({ key: game.STORAGE_KEY, newValue: storage.get(game.STORAGE_KEY) });
      listener({ key, newValue: storage.get(key) });
    }
    channels[1].onmessage({ data: posted.at(-1) });
  };
  try {
    sender.clearAll();
    deliver();
    sender.broadcastLive({ active: true, tempo: 'rush', score: 1, combo: 0, kills: 0,
      remainingSec: 90, phase: 'WARM-UP', bpm: 148, hp: 3, maxHp: 3 });
    deliver();
    sender.saveRun('PLAYER', summary());
    const saved = posted.at(-2);
    channels[1].onmessage({ data: saved });
    const key = [...storage.keys()].find((key) => key !== game.STORAGE_KEY);
    for (const listener of windowListeners.get('storage')) {
      listener({ key, newValue: JSON.stringify({ message: saved, messageId: saved.messageId }) });
    }
    assert.equal(received.at(-1).type, 'saved');
    deliver();
    assert.deepEqual(received.map((msg) => msg.type), ['board-updated', 'live', 'saved', 'board-updated']);
    assert.deepEqual(fallbackReceived.map((msg) => msg.type), ['board-updated', 'live', 'saved', 'board-updated']);
    assert.notEqual(posted[0].messageId, posted[1].messageId);
  } finally {
    globalThis.BroadcastChannel = undefined;
  }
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
  let interval;
  window.setInterval = (fn) => { interval = fn; return 1; };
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
  const now = Date.now;
  let clock = now();
  Date.now = () => clock;
  try {
    subscriber({ type: 'live', active: true, tempo: 'chill', phase: 'WARM-UP', score: 1,
      combo: 0, kills: 0, remainingSec: 90, bpm: 100, hp: 3, maxHp: 3, updatedAt: clock - 60000 });
    interval();
    assert.match(nodes.get('#live-state').textContent, /CHILL/);
    subscriber({ type: 'live', active: true, tempo: 'rush', phase: 'WARM-UP', score: 1,
      combo: 0, kills: 0, remainingSec: 90, bpm: 148, hp: 3, maxHp: 3, updatedAt: clock + 86400000 });
    assert.match(nodes.get('#live-state').textContent, /CHILL/);
    clock += 5999;
    interval();
    assert.match(nodes.get('#live-state').textContent, /CHILL/);
    clock += 2;
    interval();
    assert.equal(nodes.get('#live-state').textContent, 'IDLE');
  } finally {
    Date.now = now;
  }
  nodes.get('#file-import').files = [{ size: game.MAX_JSON_LENGTH + 1, text() { throw new Error('read'); } }];
  await nodes.get('#file-import').handlers.change();
  assert.equal(toast.textContent, 'INVALID JSON FILE');
  delete globalThis.document;
});

test('superseded card renders cannot draw an old QR over a newer callsign', async () => {
  const labels = [];
  const qrDraws = [];
  const ctx = new Proxy({
    fillText(text) { labels.push(text); },
    measureText() { return { width: 10 }; },
    drawImage(image) { qrDraws.push(image); },
  }, { get(target, prop) { return prop in target ? target[prop] : () => {}; } });
  const canvas = { getContext: () => ctx };
  globalThis.document = {
    createElement() {
      return { getContext: () => ({
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        clearRect() {}, putImageData() {},
      }) };
    },
  };
  try {
    const old = game.renderAchievementCard(canvas, summary(), 'OLD', 1);
    const latest = game.renderAchievementCard(canvas, summary(), 'NEW', 1);
    await Promise.all([old, latest]);
    assert.ok(labels.includes('NEW'));
    assert.equal(qrDraws.length, 1);
    assert.ok(labels.lastIndexOf('NEW') > labels.lastIndexOf('OLD'));
  } finally {
    delete globalThis.document;
  }
});

test('production build emits the full qrcode MIT license', async () => {
  const config = await loadConfigFromFile({ command: 'build', mode: 'production' });
  const plugin = config.config.plugins.find((item) => item.name === 'qrcode-license');
  let emitted;
  plugin.generateBundle.call({ emitFile(file) { emitted = file; } });
  assert.equal(emitted.fileName, 'licenses/qrcode.txt');
  assert.equal(emitted.source.trim(), readFileSync('node_modules/qrcode/license', 'utf8').trim());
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

test('countdown lasts three track beats for each tempo and pauses on rotation', (t) => {
  t.mock.method(performance, 'now', () => 1000);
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

test('delayed countdown frames start the round and beat together at zero', () => {
  const { engine } = engineAt();
  const beat = 60 / game.TEMPOS.groove.baseBpm;
  engine.startRun('groove', true);
  engine.render = () => {};
  engine.startLoop();
  nextFrame(engine.lastTs + beat * 2000);
  close(engine.countdownSec, beat);
  engine.beat.beatAccum = 9;
  nextFrame(engine.lastTs + (beat + 0.2) * 1000);
  assert.equal(engine.getMode(), 'playing');
  close(engine.elapsedSec, 0);
  close(engine.beat.beatAccum, 0);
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

test('rotation pauses the round clock before normal completion', (t) => {
  t.mock.method(performance, 'now', () => 1000);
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

test('slow frames use bounded simulation steps while the round follows active time', (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const { engine } = engineAt();
  engine.startRun('groove');
  engine.enemies = [];
  engine.render = () => {};
  const steps = [];
  engine.updateSpawners = (dt) => steps.push(dt);
  engine.startLoop();
  for (let i = 0; i < 10; i++) {
    now += 100;
    nextFrame(now);
  }
  close(engine.elapsedSec, 1);
  close(steps.reduce((a, b) => a + b, 0), 1);
  assert.ok(steps.every((dt) => dt <= 0.05));
  steps.length = 0;
  now += 1000;
  nextFrame(now);
  close(engine.elapsedSec, 2);
  close(steps.reduce((a, b) => a + b, 0), 0.25);
  assert.ok(steps.length <= 16);
  engine.destroy();
});

test('fatal subsystems stop same-frame pickup updates and later broadcasts', () => {
  const { engine, summaries, snapshots } = engineAt();
  engine.startRun('groove');
  let pickups = 0;
  engine.updateHazards = () => engine.finishRun(false);
  engine.updateGems = () => { pickups++; engine.score += 100; };
  engine.updateCores = () => { pickups++; engine.hp++; };
  const count = snapshots.length;
  engine.update(0.01);
  assert.equal(summaries.length, 1);
  assert.equal(pickups, 0);
  assert.equal(engine.score, summaries[0].score);
  assert.equal(snapshots.length, count + 1);
});

test('a fatal hazard cannot collect a gem or shield in the finishing frame', () => {
  const { engine, summaries } = engineAt();
  engine.startRun('groove');
  engine.enemies = [];
  engine.updateSpawners = () => {};
  engine.hp = 1;
  engine.invulnSec = 0;
  engine.hitInvulnSec = 0;
  engine.enemyHazards = [{ kind: 'zone', x1: engine.px, y1: engine.py, x2: engine.px, y2: engine.py,
    radius: 30, color: '#fff', life: 1, maxLife: 1 }];
  engine.gems = [{ x: engine.px, y: engine.py, value: 100, life: 1 }];
  engine.cores = [{ kind: 'SHIELD', x: engine.px, y: engine.py, radius: 10, pulse: 0, life: 1 }];
  engine.update(0.01);
  assert.equal(engine.getMode(), 'finished');
  assert.equal(engine.hp, 0);
  assert.equal(engine.score, summaries[0].score);
  assert.equal(engine.gems.length, 1);
  assert.equal(engine.cores.length, 1);
});

test('rotation accrues active time and blocks input; late pulses finish instead of scoring', (t) => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const { engine, summaries } = engineAt();
  engine.startRun('groove');
  engine.render = () => {};
  engine.startLoop();
  now += 250;
  engine.setOrientationBlocked(true);
  close(engine.elapsedSec, 0.25);
  const position = [engine.pointerX, engine.pointerY];
  engine.onPointerDown({ pointerType: 'touch', clientX: 0, clientY: 0 });
  engine.onPointerMove({ clientX: 10, clientY: 10 });
  engine.triggerPulse();
  assert.deepEqual([engine.pointerX, engine.pointerY], position);
  assert.equal(engine.score, 0);
  now += 10000;
  engine.setOrientationBlocked(false);
  close(engine.elapsedSec, 0.25);
  engine.elapsedSec = 89.9;
  now += 200;
  engine.triggerPulse();
  assert.equal(engine.getMode(), 'finished');
  assert.equal(summaries[0].survivedSec, 90);
  assert.equal(engine.score, summaries[0].score);
  assert.equal(engine.perfectCount + engine.goodCount + engine.offCount, 0);
  engine.destroy();
});

test('audio unlock, interruption, pause, and reset preserve phase and isolate voices', (t) => {
  t.mock.property(window, 'AudioContext', audioContextClass());
  const beat = new game.BeatEngine();
  beat.unlock();
  beat.reset('groove');
  const ctx = beat.ctx;
  ctx.currentTime = 0.1;
  beat.step(0.1, false);
  close(beat.beatAccum, 0.1 * game.TEMPOS.groove.baseBpm / 60);
  ctx.currentTime = 1;
  beat.unlock();
  beat.step(0, false);
  close(beat.beatAccum, game.TEMPOS.groove.baseBpm / 60);
  ctx.state = 'suspended';
  ctx.onstatechange();
  beat.step(2, false);
  const fallback = beat.beatAccum;
  ctx.state = 'running';
  ctx.onstatechange();
  beat.step(0, false);
  close(beat.beatAccum, fallback);
  beat.playFinish(true);
  const finishBus = beat.voiceGain;
  beat.reset('groove');
  assert.equal(finishBus.disconnected, true);
  const runBus = beat.voiceGain;
  ctx.currentTime += 0.2;
  beat.pause();
  assert.equal(runBus.disconnected, true);
  const paused = beat.beatAccum;
  ctx.currentTime += 5;
  beat.step(5, false);
  close(beat.beatAccum, paused);
  beat.resume();
  ctx.currentTime += 0.25;
  beat.step(0.25, false);
  close(beat.beatAccum, paused + 0.25 * game.TEMPOS.groove.baseBpm / 60);
});

test('rejected and stale audio resumes do not disturb a reset', async (t) => {
  let resolveResume;
  class Suspended extends audioContextClass('suspended') {
    resume() { return new Promise((resolve) => { resolveResume = resolve; }); }
  }
  t.mock.property(window, 'AudioContext', Suspended);
  const beat = new game.BeatEngine();
  beat.unlock();
  beat.reset('rush');
  beat.ctx.state = 'running';
  resolveResume();
  await Promise.resolve();
  assert.equal(beat.clockRunning, false);
  close(beat.beatAccum, 0);
  beat.step(0, false);
  assert.equal(beat.clockRunning, true);
  beat.ctx.state = 'suspended';
  beat.ctx.onstatechange();
  beat.ctx.resume = () => Promise.reject(new Error('autoplay blocked'));
  beat.unlock();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(beat.clockRunning, false);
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

test('boss spawn telegraphs 3 seconds early and grants arrival grace to avoid blindside hits', () => {
  const { engine } = engineAt();
  engine.startRun('groove');
  engine.enemies = [];
  engine.elapsedSec = game.FEVER_START_SEC - 3.5;
  engine.update(0.05);
  assert.equal(engine.bossWarningShown, false);
  assert.equal(engine.bossSpawned, false);
  assert.equal(engine.getBossTelegraphRemainingSec(), 0);

  // Enter the 3-second telegraph window
  engine.elapsedSec = game.FEVER_START_SEC - 2.0;
  engine.update(0.05);
  assert.equal(engine.bossWarningShown, true);
  assert.equal(engine.bossSpawned, false);
  assert.ok(engine.getBossTelegraphRemainingSec() > 1.5);

  // Stand directly on the 12 o'clock boss spawn point right as the boss drops
  const spawnPt = engine.getBossSpawnPoint();
  engine.px = spawnPt.x;
  engine.py = spawnPt.y;
  const hpBefore = engine.hp;
  engine.elapsedSec = game.FEVER_START_SEC - 0.01;
  engine.update(0.05);
  assert.equal(engine.bossSpawned, true);
  const boss = engine.enemies.find((e) => e.kind === 'boss');
  assert.ok(boss, 'boss should spawn at FEVER_START_SEC');
  assert.ok((boss.arriveGraceSec ?? 0) > 0.5, 'boss should spawn with arrival grace');
  assert.equal(engine.hp, hpBefore, 'player standing on spawn point must not take instant blindside contact damage');
});