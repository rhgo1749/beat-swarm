export type GameMode = 'idle' | 'countdown' | 'playing' | 'finished';

export type TempoId = 'chill' | 'groove' | 'rush' | 'overdrive';

export type PhaseId = 'WARM-UP' | 'SWARM RUSH' | 'FEVER BOSS';

export type BeatJudgment = 'PERFECT' | 'GOOD' | 'OFF';

export type CoreKind = 'ORBIT' | 'BOLT' | 'WAVE' | 'SHIELD' | 'SURGE';

export type EnemyKind = 'rusher' | 'dasher' | 'shooter' | 'warper' | 'boss';

export interface TempoConfig {
  id: TempoId;
  label: string;
  baseBpm: number;
  bossBpm: number;
  scoreMult: number;
  perfectWindowSec: number;
  goodWindowSec: number;
  spawnFactor: number;
  enemySpeedFactor: number;
  accent: string;
  tagline: string;
}

export interface ArenaBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface RunSummary {
  tempo: TempoId;
  bpmEnd: number;
  score: number;
  kills: number;
  maxCombo: number;
  onBeatPct: number;
  perfectCount: number;
  goodCount: number;
  offCount: number;
  survivedSec: number;
  cleared: boolean;
  phaseReached: PhaseId;
  timestamp: number;
}

export interface LeaderboardEntry {
  id: string;
  tempo: TempoId;
  callsign: string;
  score: number;
  kills: number;
  maxCombo: number;
  onBeatPct: number;
  cleared: boolean;
  badge: 'CROWN' | 'RHYTHM' | 'SLAYER' | 'ROOKIE';
  createdAt: number;
  dateKey: string; // YYYY-MM-DD local booth date
  isBot?: boolean;
}

export interface LiveStatusPacket {
  type: 'live';
  active: boolean;
  tempo: TempoId;
  score: number;
  combo: number;
  kills: number;
  remainingSec: number;
  phase: PhaseId;
  bpm: number;
  hp: number;
  maxHp: number;
  updatedAt: number;
}

export interface ScoreSavedPacket {
  type: 'saved';
  entry: LeaderboardEntry;
  rank: number;
}

export interface BoardUpdatedPacket {
  type: 'board-updated';
  updatedAt: number;
}

export type BoothMessage = LiveStatusPacket | ScoreSavedPacket | BoardUpdatedPacket;

export interface HudSnapshot {
  mode: GameMode;
  tempo: TempoId;
  score: number;
  combo: number;
  multiplier: number;
  kills: number;
  hp: number;
  maxHp: number;
  remainingSec: number;
  phase: PhaseId;
  bpm: number;
  beatPhase: number; // 0..1 progress to next beat
  surgeSec: number;
  orbitLevel: number;
  boltLevel: number;
  waveLevel: number;
  muted: boolean;
  countdownSec?: number;
  countdownBeats?: number;
  goSec?: number;
}
