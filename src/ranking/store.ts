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
  try {
    localStorage.setItem(TEMPO_KEY, tempo);
  } catch {
    // ignore
  }
}

export type NameScript = 'en' | 'ko' | 'ja' | 'zh';

export function detectNameScript(text: string): NameScript {
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
  if (/\p{Script=Han}/u.test(text)) return 'zh';
  return 'en';
}

export function sanitizeCallsign(raw: string): string {
  const cleaned = raw
    .normalize('NFC')
    .replace(/[^A-Za-z0-9 _\-\u00B7\u30FB\u30FC\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sliced = Array.from(cleaned).slice(0, 12).join('');
  return sliced.replace(/[a-z]/g, (ch) => ch.toUpperCase()) || suggestCallsign();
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

function isValidEntry(value: unknown): value is LeaderboardEntry {
  if (!value || typeof value !== 'object') return false;
  const e = value as Partial<LeaderboardEntry>;
  return (
    typeof e.id === 'string' &&
    isValidTempo(e.tempo) &&
    typeof e.callsign === 'string' &&
    typeof e.score === 'number' &&
    Number.isFinite(e.score) &&
    typeof e.kills === 'number' &&
    typeof e.maxCombo === 'number' &&
    typeof e.onBeatPct === 'number' &&
    typeof e.createdAt === 'number' &&
    typeof e.dateKey === 'string'
  );
}

export class BoothRankingStore {
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<(msg: BoothMessage) => void>();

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
    this.channel?.postMessage(msg);
  }

  public loadAll(tempo?: TempoId): LeaderboardEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const migrated = this.migrateLegacy();
        const seeded = [...createAllBotSeeds(), ...migrated];
        const capped = capPerTempo(seeded);
        this.persist(capped);
        return tempo ? sortEntries(capped.filter((e) => e.tempo === tempo)) : capped;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const valid = parsed.filter(isValidEntry);
      return tempo ? sortEntries(valid.filter((e) => e.tempo === tempo)) : valid;
    } catch {
      const fallback = createAllBotSeeds();
      return tempo ? sortEntries(fallback.filter((e) => e.tempo === tempo)) : fallback;
    }
  }

  public loadToday(tempo: TempoId): LeaderboardEntry[] {
    const today = todayDateKey();
    return this.loadAll(tempo).filter((e) => e.dateKey === today);
  }

  public previewRank(tempo: TempoId, score: number): number {
    const all = this.loadAll(tempo);
    let rank = 1;
    for (const entry of all) {
      if (score <= entry.score) rank += 1;
    }
    return rank;
  }

  public saveRun(callsignRaw: string, summary: RunSummary): { entry: LeaderboardEntry; rank: number } {
    const entry: LeaderboardEntry = {
      id: `run-${summary.tempo}-${summary.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
      tempo: summary.tempo,
      callsign: sanitizeCallsign(callsignRaw),
      score: Math.max(0, Math.round(summary.score)),
      kills: summary.kills,
      maxCombo: summary.maxCombo,
      onBeatPct: summary.onBeatPct,
      cleared: summary.cleared,
      badge: computeBadge(summary),
      createdAt: summary.timestamp,
      dateKey: todayDateKey(new Date(summary.timestamp)),
    };

    const next = capPerTempo([...this.loadAll(), entry]);
    this.persist(next);
    const rank = sortEntries(next.filter((e) => e.tempo === entry.tempo)).findIndex((e) => e.id === entry.id) + 1;

    this.channel?.postMessage({ type: 'saved', entry, rank } satisfies BoothMessage);
    this.channel?.postMessage({ type: 'board-updated', updatedAt: Date.now() } satisfies BoothMessage);
    return { entry, rank };
  }

  public clearAll(keepBots = false): void {
    const next = keepBots ? createAllBotSeeds() : [];
    this.persist(next);
    this.channel?.postMessage({ type: 'board-updated', updatedAt: Date.now() } satisfies BoothMessage);
  }

  public clearToday(tempo?: TempoId): void {
    const today = todayDateKey();
    const next = this.loadAll().filter((e) => {
      if (e.dateKey !== today) return true;
      if (tempo && e.tempo !== tempo) return true;
      return false;
    });
    this.persist(next);
    this.channel?.postMessage({ type: 'board-updated', updatedAt: Date.now() } satisfies BoothMessage);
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
    const parsed: unknown = JSON.parse(jsonText);
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { entries?: unknown[] }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : [];
    const normalized = arr
      .map((item) => {
        if (item && typeof item === 'object' && !('tempo' in item)) {
          return { ...(item as object), tempo: 'groove' };
        }
        return item;
      })
      .filter(isValidEntry);
    const mergedById = new Map<string, LeaderboardEntry>();
    for (const e of [...this.loadAll(), ...normalized]) {
      mergedById.set(e.id, e);
    }
    const next = capPerTempo(Array.from(mergedById.values()));
    this.persist(next);
    this.channel?.postMessage({ type: 'board-updated', updatedAt: Date.now() } satisfies BoothMessage);
    return normalized.length;
  }

  private migrateLegacy(): LeaderboardEntry[] {
    try {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!legacyRaw) return [];
      const parsed: unknown = JSON.parse(legacyRaw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((e): e is Omit<LeaderboardEntry, 'tempo'> => {
          return (
            !!e &&
            typeof e === 'object' &&
            typeof (e as LeaderboardEntry).id === 'string' &&
            !(e as LeaderboardEntry).isBot &&
            typeof (e as LeaderboardEntry).score === 'number'
          );
        })
        .map((e) => ({ ...e, tempo: 'groove' as const }));
    } catch {
      return [];
    }
  }

  private persist(entries: LeaderboardEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore quota errors
    }
  }
}
