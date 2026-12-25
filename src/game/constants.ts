import type { TempoConfig, TempoId } from './types';

export const ROUND_DURATION_SEC = 90;
export const FEVER_START_SEC = 55;
export const RUSH_START_SEC = 20;

export const PLAYER_MAX_HP = 3;
export const PLAYER_RADIUS = 16;
export const INVULN_AFTER_HIT_SEC = 0.65;

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;

export const ARENA_PADDING_X = 36;
export const ARENA_PADDING_TOP = 108;
export const ARENA_PADDING_BOTTOM = 62;

export const STORAGE_KEY = 'beat-swarm.leaderboard.v2';
export const LEGACY_STORAGE_KEY = 'beat-swarm.leaderboard.v1';
export const MUTE_KEY = 'beat-swarm.muted.v1';
export const TEMPO_KEY = 'beat-swarm.tempo.v1';
export const BROADCAST_CHANNEL = 'beat-swarm-booth';
export const MAX_LEADERBOARD_ENTRIES_PER_TEMPO = 50;

export const TEMPO_ORDER: TempoId[] = ['chill', 'groove', 'rush', 'overdrive'];

export const TEMPOS: Record<TempoId, TempoConfig> = {
  chill: {
    id: 'chill',
    label: 'CHILL',
    baseBpm: 108,
    bossBpm: 116,
    scoreMult: 0.85,
    perfectWindowSec: 0.115,
    goodWindowSec: 0.195,
    spawnFactor: 0.85,
    enemySpeedFactor: 0.88,
    accent: '#34d399',
    tagline: 'EASY',
  },
  groove: {
    id: 'groove',
    label: 'GROOVE',
    baseBpm: 128,
    bossBpm: 138,
    scoreMult: 1.0,
    perfectWindowSec: 0.095,
    goodWindowSec: 0.165,
    spawnFactor: 1.0,
    enemySpeedFactor: 1.0,
    accent: '#38bdf8',
    tagline: 'NORMAL',
  },
  rush: {
    id: 'rush',
    label: 'RUSH',
    baseBpm: 148,
    bossBpm: 158,
    scoreMult: 1.35,
    perfectWindowSec: 0.084,
    goodWindowSec: 0.145,
    spawnFactor: 1.22,
    enemySpeedFactor: 1.15,
    accent: '#f59e0b',
    tagline: 'HARD',
  },
  overdrive: {
    id: 'overdrive',
    label: 'OVERDRIVE',
    baseBpm: 168,
    bossBpm: 180,
    scoreMult: 1.8,
    perfectWindowSec: 0.072,
    goodWindowSec: 0.125,
    spawnFactor: 1.44,
    enemySpeedFactor: 1.28,
    accent: '#fb7185',
    tagline: 'EXTREME',
  },
};

export const COLORS = {
  bg: '#060d1b',
  bgGrid: 'rgba(56, 189, 248, 0.08)',
  bgGridFever: 'rgba(250, 204, 21, 0.12)',
  sky: '#38bdf8',
  skyBright: '#7dd3fc',
  gold: '#facc15',
  mint: '#34d399',
  coral: '#fb7185',
  violet: '#a78bfa',
  white: '#f8fafc',
} as const;
