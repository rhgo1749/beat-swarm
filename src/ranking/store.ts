import {
  BROADCAST_CHANNEL,
  LEGACY_STORAGE_KEY,
  MAX_LEADERBOARD_ENTRIES_PER_TEMPO,
  STORAGE_KEY,
  TEMPO_KEY,
  TEMPO_ORDER,
  TEMPOS,
} from '../game/constants';
import type { BoothMessage, LeaderboardEntry, LiveStatusPacket, RunSummary, TempoId } from '../game/types';

export function todayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidTempo(value: unknown): value is TempoId {
  return value === 'chill' || value === 'groove' || value === 'rush' || value === 'overdrive';
}

export function loadPreferredTempo(): TempoId {
  try {
    const saved = localStorage.getItem(TEMPO_KEY);
    if (isValidTempo(saved)) return saved;
  } catch {
    // ignore storage restriction
  }
  return 'groove';
}

export function savePreferredTempo(tempo: TempoId): void {
  if (!isValidTempo(tempo)) return;
  try {
    localStorage.setItem(TEMPO_KEY, tempo);
  } catch {
    // ignore
  }
}

export type NameScript = 'en' | 'ko' | 'ja' | 'zh';

export function detectNameScript(text: string): NameScript {
  const normalized = text.normalize('NFKC');
  if (/\p{Script=Hangul}/u.test(normalized)) return 'ko';
  if (/[\p{Script=Hiragana}\p{Script=Katakana}\u30FC]/u.test(normalized)) return 'ja';
  if (/\p{Script=Han}/u.test(normalized)) return 'zh';
  if (/\u30FB/u.test(normalized)) return 'ja';
  return 'en';
}

function normalizeCallsign(raw: string): string {
  const cleaned = raw
    .normalize('NFKC')
    .toUpperCase()
    .normalize('NFC')
    .replace(/[^\p{Script=Latin}0-9 _\-\u00B7\u30FB\u30FC\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(cleaned).slice(0, 12).join('').trim();
}

export function sanitizeCallsign(raw: string): string {
  return normalizeCallsign(raw) || suggestCallsign();
}

export function suggestCallsign(): string {
  const num = String(Math.floor(100 + Math.random() * 900));
  return `SKY-${num}`;
}

function computeBadge(summary: RunSummary): LeaderboardEntry['badge'] {
  if (summary.cleared && summary.onBeatPct >= 75) return 'CROWN';
  if (summary.onBeatPct >= 70) return 'RHYTHM';
  if (summary.kills >= 90) return 'SLAYER';
  return 'ROOKIE';
}

function createBotSeedsForTempo(tempo: TempoId): LeaderboardEntry[] {
  const dk = todayDateKey();
  const now = Date.now();
  const mult = TEMPOS[tempo].scoreMult;
  return [
    {
      id: `bot-${tempo}-1`,
      tempo,
      callsign: 'HOUSE-ACE',
      score: Math.round(16500 * mult),
      kills: Math.round(125 * TEMPOS[tempo].spawnFactor),
      maxCombo: 44,
      onBeatPct: 86,
      cleared: true,
      badge: 'CROWN',
      createdAt: now - 3600_000,
      dateKey: dk,
      isBot: true,
    },
    {
      id: `bot-${tempo}-2`,
      tempo,
      callsign: 'HOUSE-PULSE',
      score: Math.round(10400 * mult),
      kills: Math.round(86 * TEMPOS[tempo].spawnFactor),
      maxCombo: 26,
      onBeatPct: 72,
      cleared: true,
      badge: 'RHYTHM',
      createdAt: now - 2400_000,
      dateKey: dk,
      isBot: true,
    },
    {
      id: `bot-${tempo}-3`,
      tempo,
      callsign: 'HOUSE-ROOKIE',
      score: Math.round(4800 * mult),
      kills: Math.round(48 * TEMPOS[tempo].spawnFactor),
      maxCombo: 12,
      onBeatPct: 54,
      cleared: false,
      badge: 'ROOKIE',
      createdAt: now - 1200_000,
      dateKey: dk,
      isBot: true,
    },
  ];
}

function createAllBotSeeds(): LeaderboardEntry[] {
  return TEMPO_ORDER.flatMap((t) => createBotSeedsForTempo(t));
}

function sortEntries(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.onBeatPct !== a.onBeatPct) return b.onBeatPct - a.onBeatPct;
    return a.createdAt - b.createdAt;
  });
}

function capPerTempo(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const out: LeaderboardEntry[] = [];
  for (const t of TEMPO_ORDER) {
    out.push(...sortEntries(entries.filter((e) => e.tempo === t)).slice(0, MAX_LEADERBOARD_ENTRIES_PER_TEMPO));
  }
  return out;
}

export const MAX_JSON_LENGTH = 5 * 1024 * 1024;
const MESSAGE_KEY = 'beat-swarm.message.v1';

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function normalizeEntry(value: unknown): LeaderboardEntry | null {
  if (!value || typeof value !== 'object') return null;
  const e = value as Partial<LeaderboardEntry>;
  if (
    typeof e.id !== 'string' || !e.id.trim() || e.id.length > 128 ||
    !isValidTempo(e.tempo) || typeof e.callsign !== 'string' ||
    !Number.isSafeInteger(e.score) || e.score! < 0 ||
    !Number.isSafeInteger(e.kills) || e.kills! < 0 ||
    !Number.isSafeInteger(e.maxCombo) || e.maxCombo! < 0 ||
    typeof e.onBeatPct !== 'number' || !Number.isFinite(e.onBeatPct) || e.onBeatPct < 0 || e.onBeatPct > 100 ||
    typeof e.cleared !== 'boolean' ||
    (e.badge !== 'CROWN' && e.badge !== 'RHYTHM' && e.badge !== 'SLAYER' && e.badge !== 'ROOKIE') ||
    typeof e.createdAt !== 'number' || !Number.isFinite(e.createdAt) || !Number.isFinite(new Date(e.createdAt).getTime()) ||
    !isValidDateKey(e.dateKey) ||
    (e.isBot !== undefined && typeof e.isBot !== 'boolean')
  ) return null;
  const callsign = normalizeCallsign(e.callsign);
  if (!callsign) return null;
  return {
    id: e.id,
    tempo: e.tempo,
    callsign,
    score: e.score!,
    kills: e.kills!,
    maxCombo: e.maxCombo!,
    onBeatPct: e.onBeatPct,
    cleared: e.cleared,
    badge: e.badge,
    createdAt: e.createdAt,
    dateKey: e.dateKey,
    ...(e.isBot === undefined ? {} : { isBot: e.isBot }),
  };
}

function normalizeEntries(values: unknown[], legacy = false): LeaderboardEntry[] {
  const byId = new Map<string, LeaderboardEntry>();
  for (const value of values) {
    const candidate = legacy && value && typeof value === 'object' && !('tempo' in value)
      ? { ...value, tempo: 'groove' }
      : value;
    const entry = normalizeEntry(candidate);
    if (entry) byId.set(entry.id, entry);
  }
  return Array.from(byId.values());
}

export class BoothRankingStore {
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<(msg: BoothMessage) => void>();
  private pendingEntries: LeaderboardEntry[] | null = null;
  private messageSequence = 0;

  constructor() {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(BROADCAST_CHANNEL);
        this.channel.onmessage = (ev: MessageEvent<BoothMessage>) => {
          this.listeners.forEach((fn) => fn(ev.data));
        };
      } catch {
        this.channel = null;
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (ev) => {
        if (ev.key === STORAGE_KEY) {
          this.listeners.forEach((fn) => fn({ type: 'board-updated', updatedAt: Date.now() }));
        } else if (ev.key === MESSAGE_KEY && ev.newValue && ev.newValue.length <= 16384) {
          try {
            const packet: unknown = JSON.parse(ev.newValue);
            if (packet && typeof packet === 'object' && 'message' in packet) {
              const msg = (packet as { message: BoothMessage }).message;
              if (msg && (msg.type === 'live' || msg.type === 'saved' || msg.type === 'board-updated')) {
                this.listeners.forEach((fn) => fn(msg));
              }
            }
          } catch {
            // Ignore malformed cross-tab messages.
          }
        }
      });
    }
  }

  public subscribe(listener: (msg: BoothMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public broadcastLive(packet: Omit<LiveStatusPacket, 'type' | 'updatedAt'>): void {
    const msg: LiveStatusPacket = {
      type: 'live',
      ...packet,
      updatedAt: Date.now(),
    };
    this.broadcast(msg);
  }

  public hasPendingWrites(): boolean {
    return this.pendingEntries !== null;
  }

  public loadAll(tempo?: TempoId): LeaderboardEntry[] {
    const select = (entries: LeaderboardEntry[]) =>
      (tempo === undefined ? entries : sortEntries(entries.filter((e) => e.tempo === tempo))).map((e) => ({ ...e }));
    if (this.pendingEntries) return select(this.pendingEntries);

    let raw: string | null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch {
      this.pendingEntries = createAllBotSeeds();
      return select(this.pendingEntries);
    }
    if (raw === null) {
      const seeded = normalizeEntries([...createAllBotSeeds(), ...this.migrateLegacy()]);
      const capped = capPerTempo(seeded);
      this.persist(capped);
      return select(capped);
    }
    try {
      if (raw.length > MAX_JSON_LENGTH) return select(createAllBotSeeds());
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return select(createAllBotSeeds());
      return select(capPerTempo(normalizeEntries(parsed)));
    } catch {
      return select(createAllBotSeeds());
    }
  }

  public loadToday(tempo: TempoId): LeaderboardEntry[] {
    const today = todayDateKey();
    return this.loadAll(tempo).filter((e) => e.dateKey === today);
  }

  public previewRank(tempo: TempoId, score: number): number {
    if (!isValidTempo(tempo) || !Number.isFinite(score) || score < 0 || score > Number.MAX_SAFE_INTEGER) {
      throw new RangeError('Invalid tempo or score');
    }
    const all = this.loadAll(tempo);
    let rank = 1;
    for (const entry of all) {
      if (score <= entry.score) rank += 1;
    }
    return rank;
  }

  public saveRun(callsignRaw: string, summary: RunSummary): { entry: LeaderboardEntry; rank: number } {
    if (!isValidTempo(summary.tempo) || !Number.isFinite(summary.score) || summary.score < 0) {
      throw new RangeError('Invalid run summary');
    }
    const baseId = `run-${summary.tempo}-${summary.timestamp}-${Math.random().toString(36).slice(2, 7)}`;
    const entry = normalizeEntry({
      id: baseId,
      tempo: summary.tempo,
      callsign: sanitizeCallsign(callsignRaw),
      score: Math.round(summary.score),
      kills: summary.kills,
      maxCombo: summary.maxCombo,
      onBeatPct: summary.onBeatPct,
      cleared: summary.cleared,
      badge: computeBadge(summary),
      createdAt: summary.timestamp,
      dateKey: todayDateKey(new Date(summary.timestamp)),
    });
    if (!entry) throw new RangeError('Invalid run summary');
    const all = this.loadAll();
    for (let suffix = 1; all.some((e) => e.id === entry.id); suffix += 1) entry.id = `${baseId}-${suffix}`;

    const sorted = sortEntries([...all.filter((e) => e.tempo === entry.tempo), entry]);
    const rank = sorted.findIndex((e) => e.id === entry.id) + 1;
    const next = capPerTempo([...all, entry]);
    this.persist(next);

    if (!this.hasPendingWrites()) {
      if (rank <= MAX_LEADERBOARD_ENTRIES_PER_TEMPO) this.broadcast({ type: 'saved', entry, rank });
      this.broadcast({ type: 'board-updated', updatedAt: Date.now() });
    }
    return { entry, rank };
  }

  public clearAll(keepBots = false): void {
    const next = keepBots ? createAllBotSeeds() : [];
    this.persist(next);
    if (!this.hasPendingWrites()) this.broadcast({ type: 'board-updated', updatedAt: Date.now() });
  }

  public clearToday(tempo?: TempoId): void {
    if (tempo !== undefined && !isValidTempo(tempo)) throw new RangeError('Invalid tempo');
    const today = todayDateKey();
    const next = this.loadAll().filter((e) => {
      if (e.dateKey !== today) return true;
      if (tempo && e.tempo !== tempo) return true;
      return false;
    });
    this.persist(next);
    if (!this.hasPendingWrites()) this.broadcast({ type: 'board-updated', updatedAt: Date.now() });
  }

  public exportJson(): string {
    return JSON.stringify(
      {
        version: 2,
        exportedAt: new Date().toISOString(),
        entries: this.loadAll(),
      },
      null,
      2,
    );
  }

  public importJson(jsonText: string): number {
    if (jsonText.length > MAX_JSON_LENGTH) throw new RangeError('JSON file is too large');
    const parsed: unknown = JSON.parse(jsonText);
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { entries?: unknown[] }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : null;
    if (!arr) throw new TypeError('Invalid ranking JSON');
    const normalized = normalizeEntries(arr, true);
    if (!normalized.length) return 0;
    const mergedById = new Map<string, LeaderboardEntry>();
    for (const e of [...this.loadAll(), ...normalized]) {
      mergedById.set(e.id, e);
    }
    const next = capPerTempo(Array.from(mergedById.values()));
    this.persist(next);
    if (!this.hasPendingWrites()) this.broadcast({ type: 'board-updated', updatedAt: Date.now() });
    const importedIds = new Set(normalized.map((e) => e.id));
    return next.filter((e) => importedIds.has(e.id)).length;
  }

  private migrateLegacy(): LeaderboardEntry[] {
    try {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw || legacyRaw.length > MAX_JSON_LENGTH) return [];
      const parsed: unknown = JSON.parse(legacyRaw);
      if (!Array.isArray(parsed)) return [];
      return normalizeEntries(parsed.filter((e) => e && typeof e === 'object' && !e.isBot), true);
    } catch {
      return [];
    }
  }

  private broadcast(message: BoothMessage): void {
    if (this.channel) {
      try {
        this.channel.postMessage(message);
        return;
      } catch {
        this.channel = null;
      }
    }
    try {
      localStorage.setItem(MESSAGE_KEY, JSON.stringify({ message, sequence: ++this.messageSequence }));
    } catch {
      // Storage may also be unavailable in restricted kiosk modes.
    }
  }

  private persist(entries: LeaderboardEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
      this.pendingEntries = null;
    } catch {
      this.pendingEntries = entries.map((e) => ({ ...e }));
    }
  }
}
