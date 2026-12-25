import { BeatEngine } from '../audio/beatEngine';
import type { MusicSection } from '../audio/beatEngine';
import {
  ARENA_PADDING_BOTTOM,
  ARENA_PADDING_TOP,
  ARENA_PADDING_X,
  COLORS,
  FEVER_START_SEC,
  INVULN_AFTER_HIT_SEC,
  PLAYER_MAX_HP,
  PLAYER_RADIUS,
  ROUND_DURATION_SEC,
  RUSH_START_SEC,
  TEMPOS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants';
import type {
  ArenaBounds,
  BeatJudgment,
  CoreKind,
  EnemyKind,
  GameMode,
  HudSnapshot,
  PhaseId,
  RunSummary,
  TempoId,
} from './types';

const CORE_STYLES: Record<CoreKind, { accent: string; fill: string; glow: string }> = {
  ORBIT: { accent: '#34d399', fill: '#064e3b', glow: 'rgba(52, 211, 153, 0.52)' },
  BOLT: { accent: '#38bdf8', fill: '#0c4a6e', glow: 'rgba(56, 189, 248, 0.52)' },
  WAVE: { accent: '#c084fc', fill: '#4c1d95', glow: 'rgba(192, 132, 252, 0.52)' },
  SHIELD: { accent: '#4ade80', fill: '#14532d', glow: 'rgba(74, 222, 128, 0.55)' },
  SURGE: { accent: '#facc15', fill: '#713f12', glow: 'rgba(250, 204, 21, 0.58)' },
};

const MUSIC_RISE_LEAD_SEC = 15;
const MUSIC_OUTRO_SEC = 4;
const BOSS_TELEGRAPH_LEAD_SEC = 3.0;
const BOSS_SPAWN_GRACE_SEC = 1.0;
const ORBIT_BLADE_RADIUS = 14;
const DASHER_ZONE_RADIUS = 56;
const SIMULATION_STEP_SEC = 1 / 60;
const MAX_FRAME_SIMULATION_SEC = 0.25;

interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  scoreValue: number;
  preActionFlash: boolean;
  chargeDirX: number;
  chargeDirY: number;
  chargeState: 'idle' | 'telegraph' | 'dash';
  chargeTimer: number;
  targetX: number;
  targetY: number;
  angle: number;
  arriveGraceSec?: number;
}

interface EnemyHazard {
  kind: 'trail' | 'zone' | 'laser';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  armDelay?: number;
  startAngle?: number;
  endAngle?: number;
  range?: number;
  sweepDuration?: number;
}

interface Bolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  color: string;
  friendly: boolean;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
  lineWidth: number;
}

interface Gem {
  x: number;
  y: number;
  value: number;
  life: number;
}

interface PowerCore {
  kind: CoreKind;
  x: number;
  y: number;
  radius: number;
  pulse: number;
  life: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface Afterimage {
  x: number;
  y: number;
  life: number;
}

// Crisp 2-frame Space Invaders pixel bitmaps ('#' = body, 'o' = bright core/eye)
const PIXEL_SPRITES = {
  // Player arcade starfighter (9x8, pointing right +X when rotated by aim angle)
  player: [
    [
      '000000#00',
      '0000###00',
      '00#####00',
      '####oo###',
      '####oo###',
      '00#####00',
      '0000###00',
      '000000#00',
    ],
    [
      '000000#00',
      '000####00',
      '0######00',
      '###ooo###',
      '###ooo###',
      '0######00',
      '000####00',
      '000000#00',
    ],
  ],
  // Orange rusher: classic crab invader
  rusher: [
    [
      '00#000#00',
      '000#0#000',
      '00#####00',
      '0##o#o##0',
      '#########',
      '#0#####0#',
      '#0#000#0#',
    ],
    [
      '00#000#00',
      '#00#0#00#',
      '#0#####0#',
      '###o#o###',
      '0#######0',
      '00#000#00',
      '0#00000#0',
    ],
  ],
  // Green shooter: classic squid/turret invader
  shooter: [
    [
      '000###000',
      '0#####000',
      '0##o#o##0',
      '0#######0',
      '00#0#0#00',
      '0#00000#0',
      '#00#0#00#',
    ],
    [
      '000###000',
      '0#####000',
      '0##o#o##0',
      '0#######0',
      '0#0#0#0#0',
      '00#0#0#00',
      '00#000#00',
    ],
  ],
  // Red dasher: sharp winged X-blade invader
  dasher: [
    [
      '#000#000#',
      '##0###0##',
      '0##o#o##0',
      '00##o##00',
      '0##o#o##0',
      '##0###0##',
      '#000#000#',
    ],
    [
      '0#00#00#0',
      '#0#####0#',
      '0##o#o##0',
      '###ooo###',
      '0##o#o##0',
      '#0#####0#',
      '0#00#00#0',
    ],
  ],
  // Purple warper: retro blinking saucer/phantom
  warper: [
    [
      '00#####00',
      '0#######0',
      '#o#o#o#o#',
      '#########',
      '0###0###0',
      '0#00000#0',
      '00#000#00',
    ],
    [
      '00#####00',
      '0#######0',
      '##o#o#o##',
      '#########',
      '0#0###0#0',
      '#0000000#',
      '0#00000#0',
    ],
  ],
  // Boss dreadnought mothership (13x9)
  boss: [
    [
      '0000#####0000',
      '00#########00',
      '0###o###o###0',
      '###ooo#ooo###',
      '#############',
      '##0###0###0##',
      '#00#00000#00#',
      '00##00000##00',
      '0#000000000#0',
    ],
    [
      '0000#####0000',
      '00#########00',
      '0###o###o###0',
      '###ooo#ooo###',
      '#############',
      '0##0#####0##0',
      '0#00#0#0#00#0',
      '#00##000##00#',
      '00#0000000#00',
    ],
  ],
} as const;

const STARFIELD = Array.from({ length: 64 }, (_, i) => ({
  xFrac: ((i * 73 + 19) % 97) / 97,
  yFrac: ((i * 41 + 11) % 89) / 89,
  size: i % 6 === 0 ? 3 : 2,
  speed: 12 + (i % 5) * 9,
}));

interface StarSystemTheme {
  bgInner: string;
  bgOuter: string;
  nebulaA: string;
  nebulaB: string;
  gridColor: string;
  starColors: [string, string, string];
  starSpeedMult: number;
  streak: boolean;
}

const STAR_SYSTEMS: Record<TempoId, StarSystemTheme> = {
  // CHILL: Emerald Nebula & Ringed Ice Twin System
  chill: {
    bgInner: '#0d3638',
    bgOuter: '#031114',
    nebulaA: 'rgba(52, 211, 153, 0.24)',
    nebulaB: 'rgba(45, 212, 191, 0.16)',
    gridColor: 'rgba(52, 211, 153, 0.11)',
    starColors: ['#6ee7b7', '#99f6e4', '#ecfdf5'],
    starSpeedMult: 0.72,
    streak: false,
  },
  // GROOVE: Arctic Cobalt Orbital System
  groove: {
    bgInner: '#0e2854',
    bgOuter: '#040a18',
    nebulaA: 'rgba(56, 189, 248, 0.24)',
    nebulaB: 'rgba(129, 140, 248, 0.16)',
    gridColor: 'rgba(56, 189, 248, 0.11)',
    starColors: ['#7dd3fc', '#fde047', '#f1f5f9'],
    starSpeedMult: 1.0,
    streak: false,
  },
  // RUSH: Solar Flare Desert Eclipse System
  rush: {
    bgInner: '#3b1512',
    bgOuter: '#140610',
    nebulaA: 'rgba(249, 115, 22, 0.22)',
    nebulaB: 'rgba(190, 24, 93, 0.16)',
    gridColor: 'rgba(251, 146, 60, 0.10)',
    starColors: ['#fdba74', '#fef08a', '#fff7ed'],
    starSpeedMult: 1.9,
    streak: true,
  },
  // OVERDRIVE: Crimson Black Hole Singularity System
  overdrive: {
    bgInner: '#2e0926',
    bgOuter: '#07030e',
    nebulaA: 'rgba(225, 29, 72, 0.24)',
    nebulaB: 'rgba(126, 34, 206, 0.22)',
    gridColor: 'rgba(244, 114, 182, 0.11)',
    starColors: ['#fda4af', '#d8b4fe', '#fff1f2'],
    starSpeedMult: 2.9,
    streak: true,
  },
};

export interface EngineCallbacks {
  onHud: (snapshot: HudSnapshot) => void;
  onFinish: (summary: RunSummary) => void;
  onLiveBroadcast: (snapshot: HudSnapshot) => void;
}

export class BeatSwarmEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly beat = new BeatEngine();
  private readonly callbacks: EngineCallbacks;
  private readonly spriteCache = new Map<string, { canvas: HTMLCanvasElement; halfW: number; halfH: number }>();

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTs = 0;

  private mode: GameMode = 'idle';
  private orientationBlocked = false;
  private countdownSec = 0;
  private countdownBeats = 0;
  private countdownBeatDuration = 60 / TEMPOS.groove.baseBpm;
  private lastCountdownStep = 0;
  private goSec = 0;
  private tempo: TempoId = 'groove';
  private elapsedSec = 0;
  private phase: PhaseId = 'WARM-UP';
  private hitstopSec = 0;
  private shakeMag = 0;
  private beatPulseVisual = 0;
  private ambientTime = 0;
  private liveBroadcastTimer = 0;

  // Player state
  private px = 0;
  private py = 0;
  private pDirX = 1;
  private pDirY = 0;
  private hp = PLAYER_MAX_HP;
  private invulnSec = 0;
  private hitInvulnSec = 0;
  private dashSec = 0;
  private dashDuration = 0.12;
  private dashStartX = 0;
  private dashStartY = 0;
  private dashEndX = 0;
  private dashEndY = 0;
  private dashColor: string = COLORS.gold;
  private slashTrails: { x1: number; y1: number; x2: number; y2: number; halfWidth: number; color: string; life: number; maxLife: number }[] = [];
  private orbitAngle = 0;
  private orbitLevel = 1;
  private boltLevel = 1;
  private waveLevel = 1;
  private overdriveSec = 0;
  private lastPulseCooldown = 0;
  private lastActionBeat = -999;
  private queuedDash: { aimX: number; aimY: number; judgment: BeatJudgment } | null = null;
  private pendingTurnBeat: number | null = null;

  // Scoring & rhythm stats
  private score = 0;
  private kills = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfectCount = 0;
  private goodCount = 0;
  private offCount = 0;

  // Spawners
  private nextEntityId = 1;
  private spawnTimer = 0;
  private coreTimer = 7.5;
  private bossWarningShown = false;
  private bossSpawned = false;
  private bossEnraged = false;
  private bossBeatCount = 0;

  // Pools
  private enemies: Enemy[] = [];
  private bolts: Bolt[] = [];
  private waves: Shockwave[] = [];
  private gems: Gem[] = [];
  private cores: PowerCore[] = [];
  private particles: Particle[] = [];
  private floaters: FloatingText[] = [];
  private afterimages: Afterimage[] = [];
  private enemyHazards: EnemyHazard[] = [];

  // Input state (pointer/touch only — single fair booth input)
  private pointerActive = false;
  private pointerX = 0;
  private pointerY = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.callbacks = callbacks;

    this.resize();
    const initialBounds = this.getArenaBounds();
    this.px = (initialBounds.left + initialBounds.right) / 2;
    this.py = (initialBounds.top + initialBounds.bottom) / 2;
    this.bindEvents();
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    const tick = (ts: number) => {
      this.advanceTo(ts);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private advanceTo(ts: number): void {
    const rawDt = Math.max(0, (ts - this.lastTs) / 1000);
    this.lastTs = Math.max(this.lastTs, ts);
    if (this.orientationBlocked || rawDt === 0) return;

    const simulationDt = Math.min(rawDt, MAX_FRAME_SIMULATION_SEC);
    const steps = Math.ceil(simulationDt / SIMULATION_STEP_SEC);
    for (let i = 0; i < steps; i++) {
      const dt = Math.min(SIMULATION_STEP_SEC, simulationDt - i * SIMULATION_STEP_SEC);
      const wasCountdown = this.mode === 'countdown';
      const wasActive = this.mode === 'playing' || this.mode === 'countdown';
      this.update(dt, rawDt * (dt / simulationDt));
      if (wasCountdown && this.mode === 'playing') break;
      if (wasActive && this.mode !== 'playing' && this.mode !== 'countdown') break;
    }
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
  }

  public setOrientationBlocked(blocked: boolean): void {
    if (this.orientationBlocked === blocked) return;
    const now = performance.now();
    if (blocked && (this.mode === 'playing' || this.mode === 'countdown')) this.advanceTo(now);
    this.orientationBlocked = blocked;
    this.lastTs = now;
    if (blocked) {
      this.beat.pause();
    } else {
      this.beat.resume();
    }
  }

  public isMuted(): boolean {
    return this.beat.isMuted();
  }

  public unlockAudio(): void {
    this.beat.unlock();
  }

  public toggleMute(): boolean {
    const muted = this.beat.toggleMute();
    if (!muted) this.beat.unlock();
    this.emitHud();
    return muted;
  }

  public setTempo(tempo: TempoId, restartPreview = false): void {
    this.tempo = tempo;
    if (restartPreview && this.mode !== 'playing') {
      this.beat.reset(tempo);
    } else {
      this.beat.setTempo(tempo);
    }
    this.emitHud();
  }

  public getTempo(): TempoId {
    return this.tempo;
  }

  public getArenaBounds(): ArenaBounds {
    // Fixed canonical world arena so PC and mobile share identical proportions, dash count, and leaderboard fairness.
    return {
      left: ARENA_PADDING_X,
      right: WORLD_WIDTH - ARENA_PADDING_X,
      top: ARENA_PADDING_TOP,
      bottom: WORLD_HEIGHT - ARENA_PADDING_BOTTOM,
    };
  }

  public getArenaViewport(): {
    scale: number;
    offsetX: number;
    offsetY: number;
    screenLeft: number;
    screenRight: number;
    screenTop: number;
    screenBottom: number;
  } {
    const narrowPortrait = this.width <= 700 && this.height > this.width;
    const short = this.height <= 500;
    const mediumShort = !short && this.height <= 600;
    const padX = narrowPortrait ? 12 : short ? 14 : mediumShort ? 24 : ARENA_PADDING_X;
    const padTop = narrowPortrait ? 160 : short ? 48 : mediumShort ? 74 : ARENA_PADDING_TOP;
    const padBottom = narrowPortrait
      ? 86
      : short
        ? (this.width >= 760 ? 40 : 56)
        : mediumShort
          ? 64
          : ARENA_PADDING_BOTTOM;

    const b = this.getArenaBounds();
    const bw = b.right - b.left;
    const bh = b.bottom - b.top;
    const availW = Math.max(80, this.width - padX * 2);
    const availH = Math.max(80, this.height - padTop - padBottom);
    const scale = Math.min(availW / bw, availH / bh);
    const drawW = bw * scale;
    const drawH = bh * scale;
    const screenLeft = padX + (availW - drawW) / 2;
    const screenTop = padTop + (availH - drawH) / 2;
    return {
      scale,
      offsetX: screenLeft - b.left * scale,
      offsetY: screenTop - b.top * scale,
      screenLeft,
      screenRight: screenLeft + drawW,
      screenTop,
      screenBottom: screenTop + drawH,
    };
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const vp = this.getArenaViewport();
    return {
      x: (sx - vp.offsetX) / vp.scale,
      y: (sy - vp.offsetY) / vp.scale,
    };
  }

  private getVisualBeatPhase(): number {
    if (this.mode === 'countdown') {
      const elapsedBeats = Math.max(0, 3 - this.countdownBeats);
      return elapsedBeats - Math.floor(elapsedBeats);
    }
    return this.beat.getBeatPhase();
  }

  private getClampedPointer(): { x: number; y: number; clampedLeft: boolean; clampedRight: boolean; clampedTop: boolean; clampedBottom: boolean } {
    const b = this.getArenaBounds();
    return {
      x: Math.max(b.left, Math.min(b.right, this.pointerX)),
      y: Math.max(b.top, Math.min(b.bottom, this.pointerY)),
      clampedLeft: this.pointerX < b.left,
      clampedRight: this.pointerX > b.right,
      clampedTop: this.pointerY < b.top,
      clampedBottom: this.pointerY > b.bottom,
    };
  }

  public startRun(tempo?: TempoId, withCountdown = false): void {
    if (tempo) this.tempo = tempo;
    this.lastTs = performance.now();
    this.beat.unlock();
    this.beat.reset(this.tempo);
    if (this.orientationBlocked) this.beat.pause();

    const beatSec = 60 / TEMPOS[this.tempo].baseBpm;
    this.mode = withCountdown ? 'countdown' : 'playing';
    this.countdownBeatDuration = beatSec;
    this.countdownBeats = withCountdown ? 3 : 0;
    this.countdownSec = withCountdown ? 3 * beatSec : 0;
    this.lastCountdownStep = withCountdown ? 3 : 0;
    this.goSec = 0;
    if (withCountdown) {
      this.beat.playCountdownTick(3);
    }
    this.canvas.classList.add('is-playing');
    this.elapsedSec = 0;
    this.phase = 'WARM-UP';
    this.hitstopSec = 0;
    this.shakeMag = 0;
    this.beatPulseVisual = 1;
    this.liveBroadcastTimer = 0;

    const b = this.getArenaBounds();
    this.px = (b.left + b.right) / 2;
    this.py = (b.top + b.bottom) / 2;
    this.pointerX = this.px + 90;
    this.pointerY = this.py;
    this.pointerActive = true;
    this.pDirX = 1;
    this.pDirY = 0;
    this.hp = PLAYER_MAX_HP;
    this.invulnSec = 0.5;
    this.hitInvulnSec = 0.5;
    this.dashSec = 0;
    this.orbitAngle = 0;
    this.orbitLevel = 1;
    this.boltLevel = 1;
    this.waveLevel = 1;
    this.overdriveSec = 0;
    this.lastPulseCooldown = 0;
    this.lastActionBeat = -999;
    this.queuedDash = null;
    this.pendingTurnBeat = null;

    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfectCount = 0;
    this.goodCount = 0;
    this.offCount = 0;

    this.nextEntityId = 1;
    this.spawnTimer = 0.4;
    this.coreTimer = 7.5;
    this.bossWarningShown = false;
    this.bossSpawned = false;
    this.bossEnraged = false;
    this.bossBeatCount = 0;

    this.enemies = [];
    this.bolts = [];
    this.waves = [];
    this.gems = [];
    this.cores = [];
    this.particles = [];
    this.floaters = [];
    this.afterimages = [];
    this.slashTrails = [];
    this.enemyHazards = [];

    // Seed a balanced opening ring: 3 melee (2 rusher, 1 dasher) : 3 ranged (2 shooter, 1 warper)
    const openingKinds: EnemyKind[] = ['rusher', 'shooter', 'dasher', 'warper', 'rusher', 'shooter'];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.spawnEnemy(openingKinds[i], this.px + Math.cos(a) * 260, this.py + Math.sin(a) * 220);
    }

    this.emitHud();
    this.callbacks.onLiveBroadcast(this.buildHudSnapshot());
  }

  public getMode(): GameMode {
    return this.mode;
  }

  private distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  private boltDistanceToPoint(b: Bolt, x: number, y: number): number {
    return Math.hypot(b.x - x, b.y - y);
  }

  public triggerPulse(): void {
    if (!this.acceptsInput() || this.mode !== 'playing') return;
    this.beat.unlock();

    const judgment: BeatJudgment = this.beat.judge();
    const clamped = this.getClampedPointer();
    const cfg = TEMPOS[this.tempo];
    const beatSec = 60 / this.beat.getBpm();
    const phase = this.beat.getBeatPhase();
    const currentBeat = this.beat.getWholeBeat();
    const sinceBeatSec = phase * beatSec;

    // Beat-quantized turn feel:
    // - Slightly late inside the current beat's window (and unused this beat) -> fire immediately on beat
    // - Early / way off-beat / already acted this beat -> buffer and snap execution onto the NEXT beat!
    if (this.lastActionBeat !== currentBeat && sinceBeatSec <= cfg.goodWindowSec) {
      this.lastActionBeat = currentBeat;
      this.queuedDash = null;
      this.executeDash(clamped.x, clamped.y, judgment);
    } else {
      this.queuedDash = { aimX: clamped.x, aimY: clamped.y, judgment };
    }
  }

  private acceptsInput(): boolean {
    if (this.orientationBlocked) return false;
    if (this.mode === 'playing') this.advanceTo(performance.now());
    return this.mode === 'playing' || this.mode === 'countdown';
  }

  private executeDash(targetX: number, targetY: number, judgment: BeatJudgment): void {
    if (this.mode !== 'playing') return;
    this.beat.playPulse(judgment);

    const waveBonus = (this.waveLevel - 1) * 4;
    const slashHalfWidth = PLAYER_RADIUS + 12 + waveBonus;
    // Match the red dasher's arrival zone at base level; WAVE still expands it.
    let landingRadius = DASHER_ZONE_RADIUS + waveBonus;
    let damage = 18;
    let landingDamage = 12;
    let color: string = COLORS.coral;
    let maxDashDist = 105;

    if (judgment === 'PERFECT') {
      this.perfectCount += 1;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      landingRadius = DASHER_ZONE_RADIUS + waveBonus * 2;
      damage = this.overdriveSec > 0 ? 78 : 58;
      landingDamage = Math.round(damage * 0.8);
      color = COLORS.gold;
      maxDashDist = this.overdriveSec > 0 ? 310 : 265;
      this.score += Math.round(45 * this.getMultiplier() * TEMPOS[this.tempo].scoreMult);
      this.shakeMag = Math.max(this.shakeMag, 8);
      this.hitstopSec = 0.022;
      this.invulnSec = Math.max(this.invulnSec, 0.12);
      this.spawnFloater(this.px, this.py - 72, `PERFECT ×${this.getMultiplier()}`, COLORS.gold, 16);
    } else if (judgment === 'GOOD') {
      this.goodCount += 1;
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      landingRadius = DASHER_ZONE_RADIUS + Math.round(waveBonus * 1.5);
      damage = 36;
      landingDamage = Math.round(damage * 0.75);
      color = COLORS.skyBright;
      maxDashDist = 190;
      this.score += Math.round(20 * this.getMultiplier() * TEMPOS[this.tempo].scoreMult);
      this.shakeMag = Math.max(this.shakeMag, 4);
      this.invulnSec = Math.max(this.invulnSec, 0.09);
      this.spawnFloater(this.px, this.py - 68, 'GOOD', COLORS.skyBright, 14);
    } else {
      this.offCount += 1;
      this.combo = Math.floor(this.combo * 0.4); // honest bad timing, still snapped to beat turn
      maxDashDist = 105;
      this.spawnFloater(this.px, this.py - 64, 'OFF-BEAT', COLORS.coral, 12);
    }

    // Compute exact clamped click-to-dash landing target
    const bounds = this.getArenaBounds();
    const startX = this.px;
    const startY = this.py;
    const dxAim = targetX - startX;
    const dyAim = targetY - startY;
    const distAim = Math.hypot(dxAim, dyAim);
    let aimX = targetX;
    let aimY = targetY;

    if (distAim > 4) {
      const travel = Math.min(distAim, maxDashDist);
      this.pDirX = dxAim / distAim;
      this.pDirY = dyAim / distAim;
      aimX = startX + this.pDirX * travel;
      aimY = startY + this.pDirY * travel;
    }

    const endX = Math.max(bounds.left, Math.min(bounds.right, aimX));
    const endY = Math.max(bounds.top, Math.min(bounds.bottom, aimY));

    // Start snappy point-to-point dash interpolation
    this.dashDuration = judgment === 'PERFECT' ? 0.12 : judgment === 'GOOD' ? 0.11 : 0.095;
    this.dashSec = this.dashDuration;
    this.dashStartX = startX;
    this.dashStartY = startY;
    this.dashEndX = endX;
    this.dashEndY = endY;
    this.dashColor = color;

    if (Math.hypot(endX - startX, endY - startY) > 6) {
      this.slashTrails.push({
        x1: startX,
        y1: startY,
        x2: endX,
        y2: endY,
        halfWidth: slashHalfWidth,
        color,
        life: 0.3,
        maxLife: 0.3,
      });
    }

    // Landing impact ring matches exact landing splash hitbox
    this.waves.push({
      x: endX,
      y: endY,
      radius: PLAYER_RADIUS,
      maxRadius: landingRadius,
      alpha: 0.9,
      color,
      lineWidth: judgment === 'PERFECT' ? 5 : judgment === 'GOOD' ? 3.5 : 2,
    });

    // Red trail / purple laser check: landing on an active (post-grace) beam hurts; crossing mid-dash passes through
    for (const h of this.enemyHazards) {
      if (h.kind !== 'trail' && h.kind !== 'laser') continue;
      if ((h.armDelay ?? 0) > 0) continue;
      const hitR = PLAYER_RADIUS + h.radius - 3;
      const endDist = this.distToSegment(endX, endY, h.x1, h.y1, h.x2, h.y2);
      if (endDist <= hitR) {
        this.hurtPlayer(h.kind === 'laser' ? 'LASER!' : 'RED TRAIL!', true);
        break;
      }
    }
    if (this.mode !== 'playing') return;

    // Trajectory slash + landing-zone splash damage (bullet clear remains strictly trajectory-only!)
    const knock = judgment === 'PERFECT' ? 195 : judgment === 'GOOD' ? 115 : 60;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const trailDist = this.distToSegment(e.x, e.y, startX, startY, endX, endY);
      const dx = e.x - endX;
      const dy = e.y - endY;
      const landDist = Math.hypot(dx, dy);
      const onTrail = trailDist <= e.radius + slashHalfWidth;
      const inLanding = landDist <= landingRadius + e.radius;
      if (onTrail || inLanding) {
        const nx = landDist > 0.01 ? dx / landDist : this.pDirX;
        const ny = landDist > 0.01 ? dy / landDist : this.pDirY;
        const kScale = (e.kind === 'boss' ? 0.15 : 1) * (onTrail ? 1 : 0.72);
        e.vx += nx * knock * kScale;
        e.vy += ny * knock * kScale;
        this.damageEnemy(e, onTrail ? damage : landingDamage, judgment === 'PERFECT' && onTrail);
      }
    }

    // Trajectory-only bullet slice on PERFECT beat (no screen/landing circle wipe!)
    if (judgment === 'PERFECT') {
      const kept: Bolt[] = [];
      for (const b of this.bolts) {
        if (b.friendly) {
          kept.push(b);
          continue;
        }
        const boltTrailDist = this.distToSegment(b.x, b.y, startX, startY, endX, endY);
        if (boltTrailDist <= slashHalfWidth + b.radius) {
          this.spawnBurst(b.x, b.y, 4, COLORS.gold, 140);
        } else {
          kept.push(b);
        }
      }
      this.bolts = kept;
      this.spawnBurst(endX, endY, 14, COLORS.gold, 240);
    } else if (judgment === 'GOOD') {
      this.spawnBurst(endX, endY, 8, COLORS.skyBright, 160);
    }
  }

  private getMultiplier(): number {
    if (this.combo >= 30) return 4;
    if (this.combo >= 18) return 3;
    if (this.combo >= 8) return 2;
    return 1;
  }

  private getMusicSection(): MusicSection {
    if (this.elapsedSec >= ROUND_DURATION_SEC - MUSIC_OUTRO_SEC) return 'outro';
    if (this.phase === 'FEVER BOSS') return 'boss';
    if (this.elapsedSec >= FEVER_START_SEC - MUSIC_RISE_LEAD_SEC) return 'rise';
    if (this.elapsedSec >= RUSH_START_SEC) return 'build';
    return 'intro';
  }

  private update(dt: number, clockDt = dt): void {
    if (this.orientationBlocked) return;
    this.ambientTime += dt;
    this.beatPulseVisual = Math.max(0, this.beatPulseVisual - dt * 3.4);
    this.shakeMag = Math.max(0, this.shakeMag - dt * 28);

    if (this.mode === 'countdown') {
      const beatSec = this.countdownBeatDuration;
      this.countdownBeats = Math.max(0, this.countdownBeats - clockDt / beatSec);
      this.countdownSec = this.countdownBeats * beatSec;
      const currentStep = Math.ceil(this.countdownBeats);
      if (currentStep > 0 && currentStep < this.lastCountdownStep) {
        this.lastCountdownStep = currentStep;
        this.beatPulseVisual = 1;
        this.beat.playCountdownTick(currentStep);
      }
      if (this.countdownBeats <= 0) {
        this.mode = 'playing';
        this.countdownBeats = 0;
        this.countdownSec = 0;
        this.lastCountdownStep = 0;
        this.goSec = beatSec;
        this.beatPulseVisual = 1;
        this.beat.reset(this.tempo);
        this.beat.playCountdownTick(0);
        this.elapsedSec = 0;
        this.spawnTimer = 0.4;
        this.invulnSec = 0.5;
        this.lastActionBeat = -999;
        this.pendingTurnBeat = null;
      }
      this.emitHud();
      return;
    }

    if (this.mode !== 'playing') {
      // Gentle idle beat preview in background at selected tempo
      this.beat.setBpm(TEMPOS[this.tempo].baseBpm);
      const { beatFired } = this.beat.step(dt, false);
      if (beatFired) this.beatPulseVisual = 0.7;
      const b = this.getArenaBounds();
      this.px = (b.left + b.right) / 2 + Math.cos(this.ambientTime * 0.5) * 40;
      this.py = (b.top + b.bottom) / 2 + Math.sin(this.ambientTime * 0.8) * 26;
      this.orbitAngle += dt * 1.8;
      return;
    }

    this.elapsedSec = Math.min(ROUND_DURATION_SEC, this.elapsedSec + clockDt);
    if (this.elapsedSec >= ROUND_DURATION_SEC) {
      this.finishRun(true);
      return;
    }

    // Keep beat clock running through hitstop so music & timing stay hardware-locked
    const { beatFired, beatIndex } = this.beat.step(clockDt, this.phase === 'FEVER BOSS', this.getMusicSection());
    if (beatFired) {
      this.beatPulseVisual = 1;
      this.pendingTurnBeat = beatIndex;
    }

    if (this.hitstopSec > 0) {
      this.hitstopSec = Math.max(0, this.hitstopSec - dt);
      return;
    }

    this.goSec = Math.max(0, this.goSec - dt);
    this.invulnSec = Math.max(0, this.invulnSec - dt);
    this.hitInvulnSec = Math.max(0, this.hitInvulnSec - dt);
    this.overdriveSec = Math.max(0, this.overdriveSec - dt);
    this.lastPulseCooldown = Math.max(0, this.lastPulseCooldown - dt);

    // Phase progression (triggers tempo-specific boss music arrangement + BPM lift!)
    if (this.elapsedSec >= FEVER_START_SEC) {
      if (this.phase !== 'FEVER BOSS') {
        const cfg = TEMPOS[this.tempo];
        this.phase = 'FEVER BOSS';
        this.beat.setBpm(cfg.bossBpm);
        this.beat.playBossDrop();
        this.spawnFloater(this.px, this.py - 72, `BOSS DROP • ${cfg.bossBpm} BPM`, COLORS.gold, 24);
        this.shakeMag = 12;
      }
      if (!this.bossSpawned) {
        this.bossSpawned = true;
        this.spawnBoss();
      }
    } else if (this.elapsedSec >= RUSH_START_SEC) {
      if (this.phase !== 'SWARM RUSH') {
        this.phase = 'SWARM RUSH';
        this.spawnFloater(this.px, this.py - 72, 'SWARM RUSH!', COLORS.skyBright, 22);
      }
      if (!this.bossWarningShown && this.elapsedSec >= FEVER_START_SEC - BOSS_TELEGRAPH_LEAD_SEC) {
        this.bossWarningShown = true;
        const pt = this.getBossSpawnPoint();
        this.spawnFloater(pt.x, pt.y + 62, '⚠ BOSS INCOMING!', COLORS.coral, 22);
        this.shakeMag = Math.max(this.shakeMag, 4);
      }
    }


    // Execute queued dash & enemy beat turn once hitstop finishes
    if (this.pendingTurnBeat !== null) {
      const turnBeat = this.pendingTurnBeat;
      this.pendingTurnBeat = null;
      if (this.queuedDash) {
        const q = this.queuedDash;
        this.queuedDash = null;
        this.lastActionBeat = turnBeat;
        this.executeDash(q.aimX, q.aimY, q.judgment);
      }
      if (this.mode !== 'playing') return;
      this.onBeat(turnBeat);
      if (this.mode !== 'playing') return;
    }

    this.updatePlayer(dt);
    if (this.mode !== 'playing') return;
    this.updateSpawners(dt);
    if (this.mode !== 'playing') return;
    this.updateEnemies(dt);
    if (this.mode !== 'playing') return;
    this.updateBolts(dt);
    if (this.mode !== 'playing') return;
    this.updateHazards(dt);
    if (this.mode !== 'playing') return;
    this.updateGems(dt);
    if (this.mode !== 'playing') return;
    this.updateCores(dt);
    if (this.mode !== 'playing') return;
    this.updateFx(dt);
    if (this.mode !== 'playing') return;

    // HUD & live booth board broadcast
    this.emitHud();
    this.liveBroadcastTimer += dt;
    if (this.liveBroadcastTimer >= 0.25) {
      this.liveBroadcastTimer = 0;
      this.callbacks.onLiveBroadcast(this.buildHudSnapshot());
    }
  }

  private onBeat(beatIndex: number): void {
    // Auto-fire beat-synced bolts (beginner safety net!)
    const target = this.findNearestEnemy(this.px, this.py);
    if (target) {
      const baseAngle = Math.atan2(target.y - this.py, target.x - this.px);
      const count = this.boltLevel + (this.overdriveSec > 0 ? 1 : 0);
      const spread = 0.19;
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * spread;
        const a = baseAngle + offset;
        this.bolts.push({
          x: this.px + Math.cos(a) * 16,
          y: this.py + Math.sin(a) * 16,
          vx: Math.cos(a) * 560,
          vy: Math.sin(a) * 560,
          radius: 5.5,
          damage: 14 + (this.boltLevel - 1) * 4,
          life: 1.5,
          color: this.overdriveSec > 0 ? COLORS.gold : COLORS.skyBright,
          friendly: true,
        });
      }
    }

    // Distinct beat cues for each color-coded enemy archetype
    const spd = TEMPOS[this.tempo].enemySpeedFactor;
    const beatSec = 60 / this.beat.getBpm();
    const bounds = this.getArenaBounds();
    for (const e of this.enemies) {
      // Never calculate an attack from an off-screen origin, even after crowd separation
      this.clampEnemyToArena(e);
      const dx = this.px - e.x;
      const dy = this.py - e.y;
      const d = Math.hypot(dx, dy) || 1;

      if (e.kind === 'rusher') {
        // Orange: flashes 1 beat prior, then lunges every 2 beats
        if (beatIndex % 2 === 0 && d < 520) {
          e.vx += (dx / d) * 390 * spd;
          e.vy += (dy / d) * 390 * spd;
          e.preActionFlash = false;
        } else {
          e.preActionFlash = (beatIndex + 1) % 2 === 0 && d < 520;
        }
      } else if (e.kind === 'dasher') {
        // Red: locks on beat N, slashes on beat N+1 (AFTER queued player dash executes!)
        if (e.chargeState === 'telegraph') {
          this.fireDasherSlash(e);
        } else if (e.chargeState === 'idle' && (beatIndex + e.id) % 3 === 0) {
          const dashLen = Math.min(d + 50, 290);
          e.chargeDirX = dx / d;
          e.chargeDirY = dy / d;
          e.targetX = Math.max(bounds.left + 12, Math.min(bounds.right - 12, e.x + e.chargeDirX * dashLen));
          e.targetY = Math.max(bounds.top + 12, Math.min(bounds.bottom - 12, e.y + e.chargeDirY * dashLen));
          e.chargeState = 'telegraph';
          e.chargeTimer = beatSec;
        }
      } else if (e.kind === 'shooter') {
        // Green: flashes 1 beat prior, then fires readable 1-bar bullet bursts
        if ((beatIndex + e.id) % 4 === 0 && d < 640) {
          const baseA = Math.atan2(dy, dx);
          const count = this.phase === 'WARM-UP' ? 1 : 2;
          const spread = 0.24;
          const bSpeed = (this.phase === 'WARM-UP' ? 205 : 225) * spd;
          for (let i = 0; i < count; i++) {
            const a = baseA + (i - (count - 1) / 2) * spread;
            this.bolts.push({
              x: e.x + Math.cos(a) * e.radius,
              y: e.y + Math.sin(a) * e.radius,
              vx: Math.cos(a) * bSpeed,
              vy: Math.sin(a) * bSpeed,
              radius: 6.5,
              damage: 1,
              life: 3.8,
              color: '#4ade80',
              friendly: false,
            });
          }
          e.preActionFlash = false;
        } else {
          e.preActionFlash = (beatIndex + 1 + e.id) % 4 === 0 && d < 640;
        }
      } else if (e.kind === 'warper') {
        // Purple (ranged): locks a mid-range fan-sweep laser on beat N, sweeps on beat N+1
        if (e.chargeState === 'telegraph') {
          this.fireWarperLaser(e);
        } else if (e.chargeState === 'idle' && (beatIndex + e.id) % 4 === 1 && d < 520) {
          const laserLen = Math.min(330, Math.max(210, d + 30));
          e.chargeDirX = dx / d;
          e.chargeDirY = dy / d;
          e.targetX = e.x + e.chargeDirX * laserLen;
          e.targetY = e.y + e.chargeDirY * laserLen;
          e.chargeState = 'telegraph';
          e.chargeTimer = beatSec;
        }
      } else if (e.kind === 'boss') {
        if (e.chargeState === 'telegraph') {
          this.fireBossLunge(e);
        } else if (e.chargeState === 'idle') {
          this.fireBossBeatPattern(e);
        }
      }
    }
  }

  private emitBossRing(e: Enemy, spokes: number, speed: number, phaseOffset: number, radius = 7, color: string = COLORS.coral): void {
    for (let s = 0; s < spokes; s++) {
      const a = phaseOffset + (s / spokes) * Math.PI * 2;
      this.bolts.push({
        x: e.x + Math.cos(a) * e.radius * 0.9,
        y: e.y + Math.sin(a) * e.radius * 0.9,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius,
        damage: 1,
        life: 4.5,
        color,
        friendly: false,
      });
    }
  }

  private fireBossBeatPattern(e: Enemy): void {
    const step = this.bossBeatCount % 8;
    this.bossBeatCount += 1;
    const spd = TEMPOS[this.tempo].enemySpeedFactor;
    const enraged = this.bossEnraged;
    const beatSec = 60 / this.beat.getBpm();
    const toPlayerAngle = Math.atan2(this.py - e.y, this.px - e.x);

    const startLungeTelegraph = () => {
      e.chargeDirX = Math.cos(toPlayerAngle);
      e.chargeDirY = Math.sin(toPlayerAngle);
      e.chargeState = 'telegraph';
      e.chargeTimer = beatSec;
      this.spawnFloater(e.x, e.y - e.radius - 16, enraged ? 'APEX LUNGE!' : 'LUNGE!', COLORS.gold, 15);
    };

    if (step === 7 || (enraged && step === 3)) {
      startLungeTelegraph();
      return;
    }

    if (step === 2 || step === 5) {
      // Aimed sniper fan forces constant repositioning off camping spots
      const count = enraged ? 7 : 5;
      const spread = enraged ? 0.145 : 0.175;
      const speed = (enraged ? 355 : 300) * spd;
      for (let i = 0; i < count; i++) {
        const a = toPlayerAngle + (i - (count - 1) / 2) * spread;
        this.bolts.push({
          x: e.x + Math.cos(a) * e.radius,
          y: e.y + Math.sin(a) * e.radius,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          radius: 7.5,
          damage: 1,
          life: 4.0,
          color: enraged ? COLORS.gold : '#fb7185',
          friendly: false,
        });
      }
      return;
    }

    if (step === 4) {
      // Offset double ring: inner slow + outer fast
      const spokes = enraged ? 10 : 8;
      const base = this.bossBeatCount * 0.24;
      this.emitBossRing(e, spokes, (enraged ? 210 : 185) * spd, base, 7.5, '#f43f5e');
      this.emitBossRing(e, spokes, (enraged ? 320 : 280) * spd, base + Math.PI / spokes, 6.5, COLORS.gold);
      return;
    }

    // Sweeping spiral ring (counter-rotates during Enraged Phase 2)
    const dir = enraged && step % 2 === 1 ? -1 : 1;
    const spokes = enraged ? 14 : 10;
    const offset = this.bossBeatCount * 0.26 * dir;
    this.emitBossRing(e, spokes, (enraged ? 265 : 225) * spd, offset, 7, enraged ? '#f43f5e' : COLORS.coral);
  }

  private getOrbitBlades(): { x: number; y: number; angle: number }[] {
    const count = this.orbitLevel + (this.overdriveSec > 0 ? 1 : 0);
    const radius = 56 + this.orbitLevel * 6;
    return Array.from({ length: count }, (_, i) => {
      const angle = this.orbitAngle + (i / count) * Math.PI * 2;
      return {
        x: this.px + Math.cos(angle) * radius,
        y: this.py + Math.sin(angle) * radius,
        angle,
      };
    });
  }

  private updatePlayer(dt: number): void {
    // Pure pointer/touch aim: player holds position until click/tap dash-slash
    if (this.pointerActive) {
      const target = this.getClampedPointer();
      const dx = target.x - this.px;
      const dy = target.y - this.py;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) {
        this.pDirX = dx / dist;
        this.pDirY = dy / dist;
      }
    }

    if (this.dashSec > 0) {
      this.dashSec = Math.max(0, this.dashSec - dt);
      const tRaw = 1 - this.dashSec / Math.max(0.01, this.dashDuration);
      const tEase = 1 - Math.pow(1 - tRaw, 3); // snappy cubic ease-out
      this.px = this.dashStartX + (this.dashEndX - this.dashStartX) * tEase;
      this.py = this.dashStartY + (this.dashEndY - this.dashStartY) * tEase;
      this.afterimages.push({ x: this.px, y: this.py, life: 0.22 });
    }

    const bounds = this.getArenaBounds();
    this.px = Math.max(bounds.left, Math.min(bounds.right, this.px));
    this.py = Math.max(bounds.top, Math.min(bounds.bottom, this.py));

    // Orbiting blades damage enemies and intercept incoming bolts
    this.orbitAngle += dt * (this.overdriveSec > 0 ? 5.2 : 3.4);
    for (const blade of this.getOrbitBlades()) {
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (Math.hypot(e.x - blade.x, e.y - blade.y) <= e.radius + ORBIT_BLADE_RADIUS) {
          this.damageEnemy(e, 26 * dt * 4.2, false);
        }
      }
    }
  }

  private updateSpawners(dt: number): void {
    const cfg = TEMPOS[this.tempo];
    this.spawnTimer -= dt;
    const maxEnemies =
      this.tempo === 'chill' ? 26 : this.tempo === 'groove' ? 32 : this.tempo === 'rush' ? 38 : 44;
    const baseInterval =
      this.phase === 'FEVER BOSS' ? 0.56 : this.phase === 'SWARM RUSH' ? 0.72 : 1.08;
    const interval = baseInterval / cfg.spawnFactor;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = interval;
      const activeCount = this.enemies.reduce((n, e) => n + (e.kind === 'boss' ? 0 : 1), 0);
      const room = Math.max(0, maxEnemies - activeCount);
      const pack = Math.min(room, this.phase === 'FEVER BOSS' ? 3 : this.phase === 'SWARM RUSH' ? 3 : 2);
      for (let i = 0; i < pack; i++) {
        const roll = Math.random();
        let kind: EnemyKind = 'rusher';
        if (this.phase === 'WARM-UP') {
          // 50% melee (30% rusher, 20% dasher) : 50% ranged (28% shooter, 22% warper)
          if (roll > 0.78) kind = 'warper';
          else if (roll > 0.50) kind = 'shooter';
          else if (roll > 0.30) kind = 'dasher';
        } else {
          // 50% melee (25% rusher, 25% dasher) : 50% ranged (25% shooter, 25% warper)
          if (roll > 0.75) kind = 'warper';
          else if (roll > 0.50) kind = 'shooter';
          else if (roll > 0.25) kind = 'dasher';
        }
        this.spawnEnemyAtEdge(kind);
      }
    }

    this.coreTimer -= dt;
    if (this.coreTimer <= 0) {
      this.coreTimer = 9.5;
      if (this.cores.length < 3) {
        this.spawnPowerCore();
      }
    }
  }

  private clampEnemyToArena(e: Enemy): void {
    const b = this.getArenaBounds();
    const pad = e.kind === 'boss' ? e.radius * 0.6 : e.radius + 4;
    e.x = Math.max(b.left + pad, Math.min(b.right - pad, e.x));
    e.y = Math.max(b.top + pad, Math.min(b.bottom - pad, e.y));
  }

  private spawnEnemyAtEdge(kind: EnemyKind): void {
    const pad = 28;
    const side = Math.floor(Math.random() * 4);
    let x = pad;
    let y = pad;
    if (side === 0) {
      x = Math.random() * WORLD_WIDTH;
      y = -pad;
    } else if (side === 1) {
      x = WORLD_WIDTH + pad;
      y = Math.random() * WORLD_HEIGHT;
    } else if (side === 2) {
      x = Math.random() * WORLD_WIDTH;
      y = WORLD_HEIGHT + pad;
    } else {
      x = -pad;
      y = Math.random() * WORLD_HEIGHT;
    }
    this.spawnEnemy(kind, x, y);
    this.clampEnemyToArena(this.enemies[this.enemies.length - 1]);
  }

  private spawnEnemy(kind: EnemyKind, x: number, y: number): void {
    const spd = TEMPOS[this.tempo].enemySpeedFactor;
    if (kind === 'rusher') {
      this.enemies.push({
        id: this.nextEntityId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 13,
        hp: 1,
        maxHp: 1,
        speed: 118 * spd,
        scoreValue: 90,
        preActionFlash: false,
        chargeDirX: 0,
        chargeDirY: 0,
        chargeState: 'idle',
        chargeTimer: 0,
        targetX: x,
        targetY: y,
        angle: Math.random() * Math.PI * 2,
      });
    } else if (kind === 'shooter') {
      this.enemies.push({
        id: this.nextEntityId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 15,
        hp: 1,
        maxHp: 1,
        speed: 58 * spd,
        scoreValue: 130,
        preActionFlash: false,
        chargeDirX: 0,
        chargeDirY: 0,
        chargeState: 'idle',
        chargeTimer: 0,
        targetX: x,
        targetY: y,
        angle: 0,
      });
    } else if (kind === 'warper') {
      this.enemies.push({
        id: this.nextEntityId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 16,
        hp: 1,
        maxHp: 1,
        speed: 48 * spd,
        scoreValue: 165,
        preActionFlash: false,
        chargeDirX: 0,
        chargeDirY: 0,
        chargeState: 'idle',
        chargeTimer: 0,
        targetX: x,
        targetY: y,
        angle: 0,
      });
    } else {
      this.enemies.push({
        id: this.nextEntityId++,
        kind: 'dasher',
        x,
        y,
        vx: 0,
        vy: 0,
        radius: 16,
        hp: 1,
        maxHp: 1,
        speed: 74 * spd,
        scoreValue: 175,
        preActionFlash: false,
        chargeDirX: 0,
        chargeDirY: 0,
        chargeState: 'idle',
        chargeTimer: 0,
        targetX: x,
        targetY: y,
        angle: 0,
      });
    }
  }

  private getBossSpawnPoint(): { x: number; y: number } {
    const b = this.getArenaBounds();
    return {
      x: (b.left + b.right) / 2,
      y: b.top + 98,
    };
  }

  private getBossTelegraphRemainingSec(): number {
    if (this.mode !== 'playing' || this.bossSpawned) return 0;
    const remaining = FEVER_START_SEC - this.elapsedSec;
    if (remaining <= 0 || remaining > BOSS_TELEGRAPH_LEAD_SEC) return 0;
    return remaining;
  }

  private spawnBoss(): void {
    const cfg = TEMPOS[this.tempo];
    const maxHp = Math.round(2200 * cfg.scoreMult);
    const { x: sx, y: sy } = this.getBossSpawnPoint();
    this.bossEnraged = false;
    this.bossBeatCount = 0;
    this.enemies.push({
      id: this.nextEntityId++,
      kind: 'boss',
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      radius: 42,
      hp: maxHp,
      maxHp,
      speed: 78 * cfg.enemySpeedFactor,
      scoreValue: Math.round(5000 * cfg.scoreMult),
      preActionFlash: false,
      chargeDirX: 0,
      chargeDirY: 0,
      chargeState: 'idle',
      chargeTimer: 0,
      targetX: sx,
      targetY: sy,
      angle: 0,
      arriveGraceSec: BOSS_SPAWN_GRACE_SEC,
    });
    this.spawnBurst(sx, sy, 24, COLORS.coral, 260);
    this.spawnFloater(sx, sy + 60, `APEX CORE • ${maxHp.toLocaleString('en-US')} HP`, COLORS.coral, 22);
  }

  private spawnPowerCore(): void {
    const pool: CoreKind[] = ['ORBIT', 'BOLT', 'WAVE', 'SURGE', 'SHIELD'];
    const kind = this.hp < PLAYER_MAX_HP && Math.random() < 0.15
      ? 'SHIELD'
      : pool[Math.floor(Math.random() * 4)];
    const b = this.getArenaBounds();
    const pad = 42;
    const x = b.left + pad + Math.random() * Math.max(40, b.right - b.left - pad * 2);
    const y = b.top + pad + Math.random() * Math.max(40, b.bottom - b.top - pad * 2);
    this.cores.push({ kind, x, y, radius: 22, pulse: 0, life: 14 });
  }

  private fireDasherSlash(e: Enemy): void {
    // Instant slash dash leaving a red trail armed after the tempo's beat escape window
    const sx = e.x;
    const sy = e.y;
    e.x = e.targetX;
    e.y = e.targetY;
    e.vx = 0;
    e.vy = 0;
    e.chargeState = 'idle';
    e.chargeTimer = 0;
    e.arriveGraceSec = TEMPOS[this.tempo].goodWindowSec;
    const beatSec = 60 / this.beat.getBpm();
    const trailLife = beatSec * 0.85;
    const armDelay = TEMPOS[this.tempo].goodWindowSec;
    this.enemyHazards.push({
      kind: 'trail',
      x1: sx,
      y1: sy,
      x2: e.x,
      y2: e.y,
      radius: 10,
      color: '#ef4444',
      life: trailLife,
      maxLife: trailLife,
      armDelay,
    });
    // Merged purple zone hazard at red dasher's arrival spot (same 1-beat lifecycle & grace)
    this.enemyHazards.push({
      kind: 'zone',
      x1: e.x,
      y1: e.y,
      x2: e.x,
      y2: e.y,
      radius: DASHER_ZONE_RADIUS,
      color: '#ef4444',
      life: trailLife,
      maxLife: trailLife,
      armDelay,
    });
    this.spawnBurst(e.x, e.y, 12, '#ef4444', 185);
  }

  private fireWarperLaser(e: Enemy): void {
    // Sweeps a mid-range purple laser beam in a fan arc across the locked aim direction
    const beatSec = 60 / this.beat.getBpm();
    const laserLife = beatSec * 0.85;
    const armDelay = TEMPOS[this.tempo].goodWindowSec;
    const range = Math.max(180, Math.hypot(e.targetX - e.x, e.targetY - e.y));
    const centerAngle = Math.atan2(e.chargeDirY, e.chargeDirX);
    const halfArc = 0.56; // ~±32 deg (64 deg total fan)
    const dir = e.id % 2 === 0 ? 1 : -1;
    const startAngle = centerAngle - halfArc * dir;
    const endAngle = centerAngle + halfArc * dir;
    e.chargeState = 'idle';
    e.chargeTimer = 0;
    this.enemyHazards.push({
      kind: 'laser',
      x1: e.x,
      y1: e.y,
      x2: e.x + Math.cos(startAngle) * range,
      y2: e.y + Math.sin(startAngle) * range,
      radius: 8,
      color: '#a855f7',
      life: laserLife,
      maxLife: laserLife,
      armDelay,
      startAngle,
      endAngle,
      range,
      sweepDuration: Math.max(0.05, laserLife - armDelay),
    });
    this.spawnBurst(e.x, e.y, 10, '#c084fc', 170);
  }

  private fireBossLunge(e: Enemy): void {
    const spd = TEMPOS[this.tempo].enemySpeedFactor;
    const lungeSpeed = (this.bossEnraged ? 660 : 560) * spd;
    e.chargeState = 'dash';
    e.chargeTimer = 0.34;
    e.arriveGraceSec = TEMPOS[this.tempo].goodWindowSec;
    e.vx = e.chargeDirX * lungeSpeed;
    e.vy = e.chargeDirY * lungeSpeed;
    this.shakeMag = Math.max(this.shakeMag, 6);
  }

  private updateEnemies(dt: number): void {
    const orbitBlades = this.getOrbitBlades();
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const previousX = e.x;
      const previousY = e.y;
      if ((e.arriveGraceSec ?? 0) > 0) {
        e.arriveGraceSec = Math.max(0, (e.arriveGraceSec ?? 0) - dt);
      }
      e.angle += dt * (e.kind === 'boss' ? 1.4 : 2.1);

      const dx = this.px - e.x;
      const dy = this.py - e.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (e.kind === 'dasher') {
        if (e.chargeState === 'telegraph') {
          // Hold aim in place; actual slash triggers on the next beat in onBeat()
          e.chargeTimer = Math.max(0, e.chargeTimer - dt);
        } else {
          e.x += (dx / dist) * e.speed * dt;
          e.y += (dy / dist) * e.speed * dt;
        }
      } else if (e.kind === 'warper') {
        if (e.chargeState === 'telegraph') {
          // Hold aim in place; mid-range laser fires on the next beat in onBeat()
          e.chargeTimer = Math.max(0, e.chargeTimer - dt);
        } else if (dist > 310) {
          e.x += (dx / dist) * e.speed * dt;
          e.y += (dy / dist) * e.speed * dt;
        } else if (dist < 200) {
          e.x -= (dx / dist) * e.speed * 0.75 * dt;
          e.y -= (dy / dist) * e.speed * 0.75 * dt;
        } else {
          e.x += (dy / dist) * e.speed * 0.5 * dt;
          e.y += (-dx / dist) * e.speed * 0.5 * dt;
        }
      } else if (e.kind === 'shooter') {
        // Hold mid-range distance while strafing slightly
        if (dist > 270) {
          e.x += (dx / dist) * e.speed * dt;
          e.y += (dy / dist) * e.speed * dt;
        } else if (dist < 170) {
          e.x -= (dx / dist) * e.speed * 0.7 * dt;
          e.y -= (dy / dist) * e.speed * 0.7 * dt;
        } else {
          e.x += (-dy / dist) * e.speed * 0.55 * dt;
          e.y += (dx / dist) * e.speed * 0.55 * dt;
        }
      } else if (e.kind === 'boss') {
        if (e.chargeState === 'telegraph') {
          // Hold lunge telegraph visually; lunge triggers on the next beat in onBeat()
          e.chargeTimer = Math.max(0, e.chargeTimer - dt);
        } else if (e.chargeState === 'dash') {
          e.chargeTimer -= dt;
          if (e.chargeTimer <= 0) {
            e.chargeState = 'idle';
            e.arriveGraceSec = 0;
            const spd = TEMPOS[this.tempo].enemySpeedFactor;
            this.emitBossRing(
              e,
              this.bossEnraged ? 12 : 8,
              (this.bossEnraged ? 255 : 215) * spd,
              this.bossBeatCount * 0.35,
              7,
              COLORS.gold,
            );
            this.shakeMag = Math.max(this.shakeMag, 8);
            this.spawnBurst(e.x, e.y, 14, COLORS.gold, 220);
          }
        } else {
          const chaseMult = this.bossEnraged ? 1.24 : 1;
          e.x += (dx / dist) * e.speed * chaseMult * dt;
          e.y += (dy / dist) * e.speed * chaseMult * dt;
        }
      } else {
        // Orange rusher
        e.x += (dx / dist) * e.speed * dt;
        e.y += (dy / dist) * e.speed * dt;
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;
      const damp = e.kind === 'boss' && e.chargeState === 'dash' ? 0.25 : 0.06;
      e.vx *= Math.pow(damp, dt);
      e.vy *= Math.pow(damp, dt);

      // Soft separation for swarm readability
      for (let j = i - 1; j >= 0; j--) {
        const other = this.enemies[j];
        const sx = e.x - other.x;
        const sy = e.y - other.y;
        const sd = Math.hypot(sx, sy);
        const minDist = e.radius + other.radius;
        if (sd > 0.01 && sd < minDist) {
          const push = (minDist - sd) * 0.25;
          const nx = sx / sd;
          const ny = sy / sd;
          e.x += nx * push;
          e.y += ny * push;
          other.x -= nx * push;
          other.y -= ny * push;
        }
      }

      // Keep every enemy, including crowd pushes, inside the playfield
      this.clampEnemyToArena(e);

      // ORBIT intercepts orange rusher lunges after movement, before contact damage
      if (e.kind === 'rusher' && orbitBlades.some((blade) =>
        this.distToSegment(blade.x, blade.y, previousX, previousY, e.x, e.y) <= e.radius + ORBIT_BLADE_RADIUS,
      )) {
        this.damageEnemy(e, 26 * dt * 4.2, false);
        continue;
      }

      // Unified contact damage across all enemy archetypes (honors shields, dash i-frames, and beat arrival grace)
      if (Math.hypot(e.x - this.px, e.y - this.py) < e.radius + PLAYER_RADIUS - 3) {
        if ((e.arriveGraceSec ?? 0) > 0) continue;
        const hit = this.hurtPlayer();
        // hurtPlayer filters this.enemies; stop iterating stale indices immediately!
        if (hit) return;
      }
    }
  }

  private damageEnemy(e: Enemy, amount: number, fromPerfect: boolean): void {
    if (e.kind === 'boss') {
      e.hp -= amount;
    } else {
      e.hp = 0;
    }
    if (e.kind === 'boss' && !this.bossEnraged && e.hp > 0 && e.hp / e.maxHp <= 0.5) {
      this.bossEnraged = true;
      this.shakeMag = Math.max(this.shakeMag, 14);
      this.hitstopSec = 0.05;
      this.beat.playBossDrop();
      this.spawnBurst(e.x, e.y, 26, COLORS.gold, 290);
      this.spawnFloater(e.x, e.y - e.radius - 18, 'PHASE 2 • ENRAGED!', COLORS.gold, 22);
    }
    if (e.hp > 0) return;

    const idx = this.enemies.indexOf(e);
    if (idx === -1) return;
    this.enemies.splice(idx, 1);

    this.kills += 1;
    this.score += Math.round(e.scoreValue * this.getMultiplier() * (fromPerfect ? 1.25 : 1));
    this.gems.push({ x: e.x, y: e.y, value: e.kind === 'boss' ? 1200 : 35, life: 12 });
    const burstColor =
      e.kind === 'boss'
        ? COLORS.gold
        : e.kind === 'dasher'
          ? '#ef4444'
          : e.kind === 'shooter'
            ? '#22c55e'
            : e.kind === 'warper'
              ? '#a855f7'
              : '#f97316';
    this.spawnBurst(e.x, e.y, e.kind === 'boss' ? 42 : 10, burstColor, e.kind === 'boss' ? 340 : 170);

    if (e.kind === 'boss') {
      this.shakeMag = 16;
      this.hitstopSec = 0.06;
      this.spawnFloater(e.x, e.y, `APEX SHATTERED! +${e.scoreValue.toLocaleString('en-US')}`, COLORS.gold, 24);
      this.spawnPowerCore();
    }
  }

  private updateBolts(dt: number): void {
    const orbitBlades = this.getOrbitBlades();
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -40 || b.x > WORLD_WIDTH + 40 || b.y < -40 || b.y > WORLD_HEIGHT + 40) {
        this.bolts.splice(i, 1);
        continue;
      }

      // ORBIT blades destroy incoming bolts before player collision
      if (!b.friendly && orbitBlades.some((blade) => {
        return this.boltDistanceToPoint(b, blade.x, blade.y) <= b.radius + ORBIT_BLADE_RADIUS;
      })) {
        this.spawnBurst(b.x, b.y, 5, COLORS.mint, 140);
        this.bolts.splice(i, 1);
        continue;
      }

      if (b.friendly) {
        let hit = false;
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (Math.hypot(e.x - b.x, e.y - b.y) <= e.radius + b.radius) {
            if (e.kind === 'boss') {
              this.damageEnemy(e, b.damage, false);
            } else {
              const bLen = Math.hypot(b.vx, b.vy) || 1;
              e.vx += (b.vx / bLen) * 145;
              e.vy += (b.vy / bLen) * 145;
              this.spawnBurst(b.x, b.y, 3, b.color, 95);
              this.damageEnemy(e, b.damage, false);
            }
            hit = true;
            break;
          }
        }
        if (hit) this.bolts.splice(i, 1);
      } else if (this.boltDistanceToPoint(b, this.px, this.py) <= PLAYER_RADIUS + b.radius - 2) {
        this.bolts.splice(i, 1);
        this.hurtPlayer();
        if (this.mode !== 'playing') return;
      }
    }
  }

  private updateHazards(dt: number): void {
    for (let i = this.enemyHazards.length - 1; i >= 0; i--) {
      const h = this.enemyHazards[i];
      h.life -= dt;
      if (h.life <= 0) {
        this.enemyHazards.splice(i, 1);
        continue;
      }
      if ((h.armDelay ?? 0) > 0) {
        h.armDelay = Math.max(0, (h.armDelay ?? 0) - dt);
        continue;
      }
      if (h.kind === 'trail' || h.kind === 'laser') {
        if (h.kind === 'laser' && h.startAngle !== undefined && h.endAngle !== undefined && h.range !== undefined) {
          const sweepDur = Math.max(0.01, h.sweepDuration ?? h.maxLife);
          const p = Math.max(0, Math.min(1, 1 - h.life / sweepDur));
          const currAngle = h.startAngle + (h.endAngle - h.startAngle) * p;
          h.x2 = h.x1 + Math.cos(currAngle) * h.range;
          h.y2 = h.y1 + Math.sin(currAngle) * h.range;
        }
        // executeDash() already validates beam landing; skip sliding interpolation frames
        if (this.dashSec > 0) continue;
        if (this.distToSegment(this.px, this.py, h.x1, h.y1, h.x2, h.y2) <= PLAYER_RADIUS + h.radius - 3) {
          this.hurtPlayer(h.kind === 'laser' ? 'LASER!' : 'RED TRAIL!', true);
          if (this.mode !== 'playing') return;
        }
      } else if (this.invulnSec <= 0 && this.dashSec <= 0) {
        if (Math.hypot(this.px - h.x1, this.py - h.y1) <= h.radius + PLAYER_RADIUS - 5) {
          this.hurtPlayer();
          if (this.mode !== 'playing') return;
        }
      }
    }
  }

  private updateGems(dt: number): void {
    const magnet = this.overdriveSec > 0 ? 290 : 135;
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      g.life -= dt;
      const dx = this.px - g.x;
      const dy = this.py - g.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < magnet) {
        const pull = 540 * dt;
        g.x += (dx / dist) * pull;
        g.y += (dy / dist) * pull;
      }
      if (dist < PLAYER_RADIUS + 12) {
        this.score += Math.round(g.value * this.getMultiplier());
        this.gems.splice(i, 1);
      } else if (g.life <= 0) {
        this.gems.splice(i, 1);
      }
    }
  }

  private updateCores(dt: number): void {
    for (let i = this.cores.length - 1; i >= 0; i--) {
      const c = this.cores[i];
      c.pulse += dt * 4.5;
      c.life -= dt;
      if (c.life <= 0) {
        this.cores.splice(i, 1);
        continue;
      }
      if (Math.hypot(c.x - this.px, c.y - this.py) < c.radius + PLAYER_RADIUS + 10) {
        this.applyCore(c.kind);
        this.cores.splice(i, 1);
      }
    }
  }

  private applyCore(kind: CoreKind): void {
    this.beat.playPickup();
    this.score += 300;
    let label = '';
    if (kind === 'ORBIT') {
      this.orbitLevel = Math.min(5, this.orbitLevel + 1);
      label = `ORBIT LV.${this.orbitLevel}`;
    } else if (kind === 'BOLT') {
      this.boltLevel = Math.min(5, this.boltLevel + 1);
      label = `BOLT LV.${this.boltLevel}`;
    } else if (kind === 'WAVE') {
      this.waveLevel = Math.min(5, this.waveLevel + 1);
      label = `WAVE LV.${this.waveLevel}`;
    } else if (kind === 'SHIELD') {
      this.hp = Math.min(PLAYER_MAX_HP, this.hp + 1);
      label = 'SHIELD +1';
    } else {
      this.overdriveSec = 8.0;
      label = 'SURGE 8S!';
    }
    const style = CORE_STYLES[kind];
    this.spawnBurst(this.px, this.py, 22, style.accent, 220);
    this.spawnFloater(this.px, this.py - 40, label, style.accent, 21);
  }

  private updateFx(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.radius += (w.maxRadius - w.radius) * Math.min(1, dt * 11) + 120 * dt;
      w.alpha -= dt * 2.4;
      if (w.alpha <= 0) this.waves.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.18, dt);
      p.vy *= Math.pow(0.18, dt);
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) this.afterimages.splice(i, 1);
    }

    for (let i = this.slashTrails.length - 1; i >= 0; i--) {
      const s = this.slashTrails[i];
      s.life -= dt;
      if (s.life <= 0) this.slashTrails.splice(i, 1);
    }
  }

  private hurtPlayer(reason = 'SHIELD CRACK!', bypassDashInvuln = false): boolean {
    if (this.mode !== 'playing') return false;
    if (bypassDashInvuln ? this.hitInvulnSec > 0 : this.invulnSec > 0) return false;
    this.hp -= 1;
    this.invulnSec = INVULN_AFTER_HIT_SEC;
    this.hitInvulnSec = INVULN_AFTER_HIT_SEC;
    this.combo = 0;
    this.shakeMag = 14;
    this.hitstopSec = 0.04;
    this.beat.playHit();
    this.spawnBurst(this.px, this.py, 18, COLORS.coral, 240);
    this.spawnFloater(this.px, this.py - 32, reason, COLORS.coral, 18);

    // Clear very close threats for fairness
    this.enemies = this.enemies.filter((e) => e.kind === 'boss' || Math.hypot(e.x - this.px, e.y - this.py) > 95);

    if (this.hp <= 0) {
      this.finishRun(false);
    }
    return true;
  }

  private finishRun(cleared: boolean): void {
    if (this.mode !== 'playing') return;
    this.mode = 'finished';
    this.countdownSec = 0;
    this.goSec = 0;
    this.canvas.classList.remove('is-playing');
    if (cleared) {
      this.score += Math.round(1500 * TEMPOS[this.tempo].scoreMult);
    }
    this.beat.playFinish(cleared);

    const total = this.perfectCount + this.goodCount + this.offCount;
    const onBeatPct = total > 0 ? Math.round(((this.perfectCount + this.goodCount) / total) * 100) : 0;

    const summary: RunSummary = {
      tempo: this.tempo,
      bpmEnd: this.beat.getBpm(),
      score: Math.round(this.score),
      kills: this.kills,
      maxCombo: this.maxCombo,
      onBeatPct,
      perfectCount: this.perfectCount,
      goodCount: this.goodCount,
      offCount: this.offCount,
      survivedSec: Math.min(ROUND_DURATION_SEC, this.elapsedSec),
      cleared,
      phaseReached: this.phase,
      timestamp: Date.now(),
    };

    const snap = this.buildHudSnapshot();
    this.callbacks.onHud(snap);
    this.callbacks.onLiveBroadcast({ ...snap, mode: 'finished' });
    this.callbacks.onFinish(summary);
  }

  private findNearestEnemy(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bestDist = Infinity;
    for (const e of this.enemies) {
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private spawnBurst(x: number, y: number, count: number, color: string, speed: number): void {
    const maxParticles = 160;
    const allowed = Math.min(count, Math.max(0, maxParticles - this.particles.length));
    for (let i = 0; i < allowed; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.65);
      const maxLife = 0.28 + Math.random() * 0.28;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        radius: 2 + Math.random() * 3.5,
        color,
        life: maxLife,
        maxLife,
      });
    }
  }

  private spawnFloater(x: number, y: number, text: string, color: string, size: number): void {
    this.floaters.push({ x, y, vy: -48, text, color, size, life: 0.78, maxLife: 0.78 });
  }

  private buildHudSnapshot(): HudSnapshot {
    return {
      mode: this.mode,
      tempo: this.tempo,
      score: Math.round(this.score),
      combo: this.combo,
      multiplier: this.getMultiplier(),
      kills: this.kills,
      hp: this.hp,
      maxHp: PLAYER_MAX_HP,
      remainingSec: Math.max(0, ROUND_DURATION_SEC - this.elapsedSec),
      phase: this.phase,
      bpm: this.beat.getBpm(),
      beatPhase: this.getVisualBeatPhase(),
      surgeSec: this.overdriveSec,
      orbitLevel: this.orbitLevel,
      boltLevel: this.boltLevel,
      waveLevel: this.waveLevel,
      muted: this.beat.isMuted(),
      countdownSec: this.countdownSec,
      countdownBeats: this.countdownBeats,
      goSec: this.goSec,
    };
  }

  private emitHud(): void {
    this.callbacks.onHud(this.buildHudSnapshot());
  }

  // ───── Rendering ─────

  private drawPixelSprite(
    ctx: CanvasRenderingContext2D,
    rows: readonly string[],
    pxSize: number,
    bodyColor: string,
    coreColor: string,
    shadowColor = '',
    shadowBlur = 0,
  ): void {
    const cacheKey = `${rows[0]}|${rows.length}|${pxSize}|${bodyColor}|${coreColor}|${shadowColor}|${shadowBlur}`;
    if (typeof document !== 'undefined') {
      let cached = this.spriteCache.get(cacheKey);
      if (!cached) {
        const h = rows.length;
        const w = rows[0].length;
        const pad = Math.ceil(shadowBlur * 1.6) + 4;
        const cw = Math.ceil(w * pxSize) + pad * 2;
        const ch = Math.ceil(h * pxSize) + pad * 2;
        const off = document.createElement('canvas');
        off.width = cw;
        off.height = ch;
        const octx = off.getContext('2d');
        if (octx) {
          if (shadowBlur > 0 && shadowColor) {
            octx.shadowColor = shadowColor;
            octx.shadowBlur = shadowBlur;
          }
          const ox = pad;
          const oy = pad;
          for (let r = 0; r < h; r++) {
            const row = rows[r];
            for (let c = 0; c < w; c++) {
              const pix = row[c];
              if (pix === '0') continue;
              octx.fillStyle = pix === 'o' ? coreColor : bodyColor;
              octx.fillRect(Math.round(ox + c * pxSize), Math.round(oy + r * pxSize), pxSize, pxSize);
            }
          }
        }
        cached = { canvas: off, halfW: cw / 2, halfH: ch / 2 };
        this.spriteCache.set(cacheKey, cached);
      }
      ctx.drawImage(cached.canvas, -cached.halfW, -cached.halfH);
      return;
    }

    const h = rows.length;
    const w = rows[0].length;
    const ox = -(w * pxSize) / 2;
    const oy = -(h * pxSize) / 2;
    for (let r = 0; r < h; r++) {
      const row = rows[r];
      for (let c = 0; c < w; c++) {
        const ch = row[c];
        if (ch === '0') continue;
        ctx.fillStyle = ch === 'o' ? coreColor : bodyColor;
        ctx.fillRect(Math.round(ox + c * pxSize), Math.round(oy + r * pxSize), pxSize, pxSize);
      }
    }
  }

  private drawPixelCircle(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    px: number,
    color: string,
  ): void {
    ctx.fillStyle = color;
    const steps = Math.ceil(radius / px);
    for (let dy = -steps; dy <= steps; dy++) {
      for (let dx = -steps; dx <= steps; dx++) {
        if (dx * dx + dy * dy <= (steps + 0.25) * (steps + 0.25)) {
          ctx.fillRect(Math.round(cx + dx * px), Math.round(cy + dy * px), px, px);
        }
      }
    }
  }

  private drawPixelEllipseRing(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    tilt: number,
    px: number,
    color: string,
    startAngle: number,
    endAngle: number,
    steps = 56,
  ): void {
    ctx.fillStyle = color;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    for (let i = 0; i <= steps; i++) {
      const a = startAngle + (i / steps) * (endAngle - startAngle);
      const lx = Math.cos(a) * rx;
      const ly = Math.sin(a) * ry;
      const wx = cx + lx * cosT - ly * sinT;
      const wy = cy + lx * sinT + ly * cosT;
      ctx.fillRect(Math.round(wx / px) * px, Math.round(wy / px) * px, px, px);
    }
  }

  private drawPixelDitherHalo(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    px: number,
    color: string,
    alpha: number,
  ): void {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    const steps = Math.ceil(radius / px);
    const rSq = (steps + 0.2) * (steps + 0.2);
    const innerSq = (steps * 0.62) * (steps * 0.62);
    for (let dy = -steps; dy <= steps; dy++) {
      for (let dx = -steps; dx <= steps; dx++) {
        const dSq = dx * dx + dy * dy;
        if (dSq > rSq) continue;
        // Outer fringe uses crisp 8-bit checkerboard dithering; inner core stays solid
        if (dSq > innerSq && ((dx + dy) & 1) !== 0) continue;
        ctx.fillRect(Math.round(cx + dx * px), Math.round(cy + dy * px), px, px);
      }
    }
    ctx.restore();
  }

  private drawPixelAsteroid(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    px: number,
    variant: 0 | 1 | 2,
    shadowColor: string,
    midColor: string,
    rimColor: string,
  ): void {
    const shapes: readonly (readonly string[])[] = [
      // Small rocky shard
      [
        '012',
        '112',
        '010',
      ],
      // Medium jagged asteroid (rim-lit on upper-right)
      [
        '001220',
        '011122',
        '111112',
        '101110',
        '001100',
      ],
      // Large cratered asteroid (rim-lit on upper-right)
      [
        '0011220',
        '0111122',
        '1101112',
        '1111122',
        '0110110',
        '0011100',
      ],
    ];
    const rows = shapes[variant];
    const ox = Math.round(cx - (rows[0].length * px) / 2);
    const oy = Math.round(cy - (rows.length * px) / 2);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === '0') continue;
        ctx.fillStyle = ch === '2' ? rimColor : r >= rows.length - 2 || c === 0 ? shadowColor : midColor;
        ctx.fillRect(ox + c * px, oy + r * px, px, px);
      }
    }
  }

  private drawStarSystemBackdrop(ctx: CanvasRenderingContext2D, isFever: boolean): void {
    const sys = STAR_SYSTEMS[this.tempo];
    const idleBoost = this.mode === 'playing' ? 0.56 : 0.96;
    const pulse = this.beatPulseVisual * (isFever ? 0.18 : 0.08);

    // 1. Stepped 8-bit sky horizon bands (authentic retro arcade backdrop)
    ctx.fillStyle = sys.bgOuter;
    ctx.fillRect(0, 0, this.width, this.height);
    const bandCount = 7;
    const bandH = Math.ceil(this.height / bandCount);
    for (let i = 0; i < bandCount; i++) {
      const centerFactor = 1 - Math.abs(i - (bandCount - 1) / 2) / ((bandCount - 1) / 2);
      ctx.save();
      ctx.globalAlpha = 0.22 + centerFactor * 0.58;
      ctx.fillStyle = sys.bgInner;
      ctx.fillRect(0, i * bandH, this.width, bandH);
      ctx.restore();
    }

    // Subtle 8-bit checkered dither band along top and bottom borders
    ctx.save();
    ctx.fillStyle = sys.gridColor;
    ctx.globalAlpha = 0.55;
    for (let x = 0; x < this.width; x += 16) {
      ctx.fillRect(x, 0, 8, 8);
      ctx.fillRect(x + 8, this.height - 8, 8, 8);
    }
    ctx.restore();

    // 2. Dual pixel-stepped nebula clusters framing left & right flanks
    ctx.save();
    ctx.globalAlpha = idleBoost + pulse;
    const nebA = ctx.createRadialGradient(
      this.width * 0.14,
      this.height * 0.24,
      10,
      this.width * 0.14,
      this.height * 0.24,
      this.width * 0.34,
    );
    nebA.addColorStop(0, sys.nebulaA);
    nebA.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = nebA;
    ctx.fillRect(0, 0, this.width, this.height);

    const nebB = ctx.createRadialGradient(
      this.width * 0.87,
      this.height * 0.76,
      10,
      this.width * 0.87,
      this.height * 0.76,
      this.width * 0.36,
    );
    nebB.addColorStop(0, sys.nebulaB);
    nebB.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = nebB;
    ctx.fillRect(0, 0, this.width, this.height);

    // 3. Unique signature pixel celestial bodies per star system!
    const bob = Math.sin(this.ambientTime * 0.65) * 6;
    if (this.tempo === 'chill') {
      // Ringed emerald gas giant (upper-right) + icy twin moon (lower-left)
      const px = this.width * 0.88;
      const py = this.height * 0.22 + bob;
      this.drawPixelEllipseRing(ctx, px, py, 96, 22, -0.32, 6, 'rgba(110, 231, 183, 0.55)', Math.PI, Math.PI * 2);
      this.drawPixelCircle(ctx, px, py, 52, 6, '#0f766e');
      this.drawPixelCircle(ctx, px - 6, py - 6, 40, 6, '#2dd4bf');
      this.drawPixelCircle(ctx, px - 14, py - 14, 20, 6, '#99f6e4');
      this.drawPixelEllipseRing(ctx, px, py, 96, 22, -0.32, 6, 'rgba(167, 243, 208, 0.85)', 0, Math.PI);
      // Twin icy moon
      this.drawPixelCircle(ctx, this.width * 0.1, this.height * 0.78 - bob * 0.7, 28, 5, '#115e59');
      this.drawPixelCircle(ctx, this.width * 0.095, this.height * 0.77 - bob * 0.7, 20, 5, '#5eead4');
    } else if (this.tempo === 'groove') {
      // Orbital sky ocean planet (upper-left) + golden satellite ring (bottom-right)
      const px = this.width * 0.11;
      const py = this.height * 0.22 + bob;
      this.drawPixelCircle(ctx, px, py, 50, 6, '#0369a1');
      this.drawPixelCircle(ctx, px - 6, py - 6, 38, 6, '#38bdf8');
      // Cloud bands
      ctx.fillStyle = 'rgba(224, 242, 254, 0.65)';
      ctx.fillRect(px - 34, py - 16, 46, 6);
      ctx.fillRect(px - 18, py + 6, 42, 6);
      // Orbiting satellite dot
      const satA = this.ambientTime * 0.9;
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(px, py, 82, 26, -0.25, 0, Math.PI * 2);
      ctx.stroke();
      const satX = px + Math.cos(satA) * 82 * Math.cos(-0.25) - Math.sin(satA) * 26 * Math.sin(-0.25);
      const satY = py + Math.cos(satA) * 82 * Math.sin(-0.25) + Math.sin(satA) * 26 * Math.cos(-0.25);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(Math.round(satX - 4), Math.round(satY - 4), 8, 8);
      // Distant ringed cobalt moon (lower-right)
      this.drawPixelCircle(ctx, this.width * 0.9, this.height * 0.8 - bob * 0.6, 26, 5, '#1e3a8a');
      this.drawPixelCircle(ctx, this.width * 0.895, this.height * 0.795 - bob * 0.6, 18, 5, '#60a5fa');
    } else if (this.tempo === 'rush') {
      // RUSH: Pixel-dithered Solar Eclipse (upper-right) + Obsidian Volcanic Moon with asymmetric magma rivers (lower-left)
      const bgScale = Math.max(0.58, Math.min(1.08, Math.min(this.width / 1280, this.height / 720)));
      const px = Math.max(3, Math.round(4 * bgScale));
      const beatStep = this.beatPulseVisual > 0.45 ? 1 : 0;

      // Eclipsed solar star (positioned cleanly inside the upper-right sky, toned for foreground bullet clarity)
      const sx = Math.round(this.width * 0.855);
      const sy = Math.round(this.height * 0.245 + bob * 0.4);
      const sunR = Math.round(42 * bgScale);
      this.drawPixelDitherHalo(ctx, sx, sy, Math.round((82 + beatStep * 8) * bgScale), px * 2, '#9a3412', 0.28);
      this.drawPixelDitherHalo(ctx, sx, sy, Math.round((62 + beatStep * 6) * bgScale), px, '#ea580c', 0.34);
      this.drawPixelDitherHalo(ctx, sx, sy, Math.round((50 + beatStep * 4) * bgScale), px, '#f59e0b', 0.40);

      // Subtle asymmetric pixel corona wisps (discrete 2-frame beat pulse)
      const rayAngles = [0.25, 0.95, 1.85, 2.55, 3.45, 4.15, 5.05, 5.75];
      for (let i = 0; i < rayAngles.length; i++) {
        const angle = rayAngles[i];
        const rayLen = ((i % 2 === 0 ? 22 : 14) + beatStep * 5) * bgScale;
        const steps = Math.max(3, Math.round(rayLen / px));
        for (let k = 0; k < steps; k++) {
          const dist = sunR + k * px;
          const rx = Math.round((sx + Math.cos(angle) * dist) / px) * px;
          const ry = Math.round((sy + Math.sin(angle) * dist) / px) * px;
          ctx.fillStyle = k < steps * 0.4 ? '#fbbf24' : '#ea580c';
          ctx.fillRect(rx, ry, px, px);
        }
      }

      // Solar rim + solid opaque eclipsing moon disc with crimson atmospheric limb
      this.drawPixelCircle(ctx, sx, sy, sunR, px, '#ea580c');
      this.drawPixelCircle(ctx, sx, sy, Math.round(sunR * 0.88), px, '#f59e0b');
      this.drawPixelCircle(ctx, sx - px, sy + px, Math.round(sunR * 0.80), px, '#fde68a');
      ctx.save();
      ctx.globalAlpha = 1;
      this.drawPixelCircle(ctx, sx + Math.round(4 * bgScale), sy - Math.round(3 * bgScale), Math.round(sunR * 0.78), px, '#450a0a');
      this.drawPixelCircle(ctx, sx + Math.round(5 * bgScale), sy - Math.round(4 * bgScale), Math.round(sunR * 0.72), px, '#12050d');
      ctx.restore();

      // Focused diamond-ring glint at a single point on the lower-left exposed arc
      const gx = Math.round((sx - sunR * 0.66) / px) * px;
      const gy = Math.round((sy + sunR * 0.52) / px) * px;
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(gx - px * (2 + beatStep), gy, px * (5 + beatStep * 2), px);
      ctx.fillRect(gx, gy - px * (2 + beatStep), px, px * (5 + beatStep * 2));
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(gx, gy, px, px);

      // Obsidian Volcanic Moon (lower-left) with unified upper-right solar rim lighting + curved asymmetric magma rivers
      const mx = Math.round(this.width * 0.12);
      const my = Math.round(this.height * 0.77 - bob * 0.45);
      const moonR = Math.round(36 * bgScale);
      this.drawPixelDitherHalo(ctx, mx, my, Math.round(48 * bgScale), px, '#7c2d12', 0.22);
      // Warm amber sunlit rim facing upper-right eclipse
      this.drawPixelCircle(ctx, mx + px, my - px, moonR, px, '#d97706');
      this.drawPixelCircle(ctx, mx + Math.round(px * 1.4), my - Math.round(px * 1.4), Math.round(moonR * 0.90), px, '#fbbf24');
      // Solid opaque volcanic basalt body (slightly lighter than space so silhouette stays crisp)
      ctx.save();
      ctx.globalAlpha = Math.min(1, idleBoost + 0.32);
      this.drawPixelCircle(ctx, mx, my, moonR, px, '#4c1d1b');
      this.drawPixelCircle(ctx, mx - px, my + px, Math.round(moonR * 0.88), px, '#2f1218');
      ctx.restore();
      // Organic curving magma fissures following sphere contour (non-symmetric)
      const veinBright = beatStep ? '#fbbf24' : '#f97316';
      const veinDim = beatStep ? '#ea580c' : '#9a3412';
      const veins: [number, number, string][] = [
        [-4, -2, veinDim],
        [-3, -2, veinBright],
        [-2, -1, veinBright],
        [-1, 0, veinDim],
        [0, 1, veinBright],
        [1, 2, veinBright],
        [2, 3, veinDim],
        [-2, 0, veinDim],
        [-3, 1, veinBright],
        [-3, 2, veinDim],
        [1, 1, veinDim],
        [2, 0, veinBright],
        [3, -1, veinDim],
      ];
      for (const [vx, vy, col] of veins) {
        ctx.fillStyle = col;
        ctx.fillRect(mx + vx * px, my + vy * px, px, px);
      }
      // Small glowing volcanic caldera on lower-right slope
      ctx.fillStyle = '#18070d';
      ctx.fillRect(mx - px * 2, my + px * 2, px * 2, px * 2);
      ctx.fillStyle = veinBright;
      ctx.fillRect(mx - px, my + px * 2, px, px);

      // Small cluster of silhouetted volcanic rocks with visible dark-warm body + restrained rim light
      const rushShards: [number, number, 0 | 1 | 2][] = [
        [0.195, 0.67, 1],
        [0.065, 0.64, 0],
        [0.23, 0.82, 0],
      ];
      for (let i = 0; i < rushShards.length; i++) {
        const [fx, fy, v] = rushShards[i];
        const drift = Math.sin(this.ambientTime * (0.65 + i * 0.2) + i * 1.7) * 4 * bgScale;
        this.drawPixelAsteroid(
          ctx,
          this.width * fx + drift,
          this.height * fy - drift * 0.5,
          Math.max(2, Math.round(3 * bgScale)),
          v,
          '#451a1d',
          '#6b2a24',
          '#e07a3c',
        );
      }
    } else {
      // OVERDRIVE: True-black Gargantua Pixel Black Hole (opaque core + 3D front/back disk) + Visible Rim-Lit Asteroid Belt
      const bgScale = Math.max(0.58, Math.min(1.08, Math.min(this.width / 1280, this.height / 720)));
      const px = Math.max(3, Math.round(4 * bgScale));
      const beatStep = this.beatPulseVisual > 0.45 ? 1 : 0;

      const bx = Math.round(this.width * 0.845);
      const by = Math.round(this.height * 0.26);
      const tilt = -0.34;
      const holeR = Math.round(30 * bgScale);

      // 1. Stepped pixel plasma aura (subtle outer glow without sharp circular sticker edge)
      this.drawPixelDitherHalo(ctx, bx, by, Math.round((88 + beatStep * 8) * bgScale), px * 2, '#581c87', 0.24);
      this.drawPixelDitherHalo(ctx, bx, by, Math.round((64 + beatStep * 6) * bgScale), px * 2, '#9d174d', 0.28);
      this.drawPixelDitherHalo(ctx, bx, by, Math.round((46 + beatStep * 4) * bgScale), px, '#e11d48', 0.34);

      // 2. Tapered relativistic polar jets perpendicular to the accretion disk
      const jetAngle = tilt - Math.PI / 2;
      const perpAngle = tilt;
      const jetLen = Math.round((76 + beatStep * 14) * bgScale);
      const jetSteps = Math.max(6, Math.round(jetLen / px));
      for (const dir of [-1, 1]) {
        for (let k = 0; k < jetSteps; k++) {
          const d = holeR + k * px;
          const jx = bx + Math.cos(jetAngle) * d * dir;
          const jy = by + Math.sin(jetAngle) * d * dir;
          const col = k < jetSteps * 0.25 ? '#fde047' : k < jetSteps * 0.6 ? '#fb7185' : '#9333ea';
          ctx.fillStyle = col;
          ctx.globalAlpha = Math.max(0.18, 0.72 - (k / jetSteps) * 0.54);
          ctx.fillRect(Math.round(jx / px) * px, Math.round(jy / px) * px, px, px);
          // Wider plasma base near poles for beam volume
          if (k < jetSteps * 0.4) {
            const sideOff = px * 0.7;
            ctx.globalAlpha = 0.36;
            ctx.fillRect(Math.round((jx + Math.cos(perpAngle) * sideOff) / px) * px, Math.round((jy + Math.sin(perpAngle) * sideOff) / px) * px, px, px);
            ctx.fillRect(Math.round((jx - Math.cos(perpAngle) * sideOff) / px) * px, Math.round((jy - Math.sin(perpAngle) * sideOff) / px) * px, px, px);
          }
        }
      }
      ctx.globalAlpha = idleBoost + pulse;

      // 3. Accretion disk BACK half (drawn behind the opaque black event horizon)
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(108 * bgScale), Math.round(23 * bgScale), tilt, px, '#7e22ce', Math.PI, Math.PI * 2, 72);
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(94 * bgScale), Math.round(19 * bgScale), tilt, px, '#e11d48', Math.PI, Math.PI * 2, 72);
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(78 * bgScale), Math.round(14 * bgScale), tilt, px, '#f97316', Math.PI, Math.PI * 2, 64);
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(62 * bgScale), Math.round(10 * bgScale), tilt, px, '#f59e0b', Math.PI, Math.PI * 2, 56);

      // 4. Gravitationally lensed upper & lower photon arches (Gargantua silhouette)
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(42 * bgScale), Math.round(40 * bgScale), tilt, px, '#e11d48', Math.PI * 1.08, Math.PI * 1.92, 48);
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(37 * bgScale), Math.round(35 * bgScale), tilt, px, '#f59e0b', Math.PI * 1.14, Math.PI * 1.86, 44);
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(38 * bgScale), Math.round(34 * bgScale), tilt, px, '#be123c', Math.PI * 0.14, Math.PI * 0.86, 40);

      // 5. TRUE PITCH-BLACK event horizon core (full opacity so it absorbs background glow cleanly!) + sharp photon ring
      ctx.save();
      ctx.globalAlpha = 1;
      this.drawPixelCircle(ctx, bx, by, holeR + px, px, beatStep ? '#fde68a' : '#f59e0b');
      this.drawPixelCircle(ctx, bx, by, holeR, px, '#030107');
      ctx.restore();

      // 6. Accretion disk FRONT half (cuts crisply IN FRONT of the pitch-black event horizon!)
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(108 * bgScale), Math.round(23 * bgScale), tilt, px, '#a855f7', 0, Math.PI, 72);
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(94 * bgScale), Math.round(19 * bgScale), tilt, px, '#fb7185', 0, Math.PI, 72);
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(78 * bgScale), Math.round(14 * bgScale), tilt, px, '#f59e0b', 0, Math.PI, 64);
      this.drawPixelEllipseRing(ctx, bx, by, Math.round(62 * bgScale), Math.round(10 * bgScale), tilt, px, '#fde68a', 0.15, Math.PI - 0.15, 56);

      // 7. Sweeping rim-lit pixel asteroid belt with readable dark-violet rock silhouettes (no stray floating dots)
      const belt: [number, number, 0 | 1 | 2, number][] = [
        [0.09, 0.79, 2, 0.55],
        [0.155, 0.73, 1, 0.70],
        [0.11, 0.66, 1, 0.82],
        [0.21, 0.78, 2, 0.58],
        [0.245, 0.68, 1, 0.78],
        [0.175, 0.59, 0, 0.64],
      ];
      const rockPx = Math.max(3, Math.round(4 * bgScale));
      ctx.save();
      ctx.globalAlpha = Math.min(0.92, idleBoost + 0.25);
      for (let i = 0; i < belt.length; i++) {
        const [fx, fy, variant, spd] = belt[i];
        const phase = this.ambientTime * spd + i * 1.4;
        const ox = Math.cos(phase) * 7 * bgScale;
        const oy = Math.sin(phase * 1.2) * 4 * bgScale;
        this.drawPixelAsteroid(
          ctx,
          this.width * fx + ox,
          this.height * fy + oy,
          rockPx,
          variant,
          '#2b123d',
          '#4c2166',
          i % 3 === 0 ? '#e59966' : '#d96690',
        );
      }
      ctx.restore();
    }
    ctx.restore();

    // 4. Starfield (calm twinkling vs 3-layer parallax warp streaks!)
    ctx.save();
    for (let i = 0; i < STARFIELD.length; i++) {
      const st = STARFIELD[i];
      const color = sys.starColors[i % sys.starColors.length];
      const sx = Math.round(st.xFrac * this.width);
      const depthMult = sys.streak ? (i % 3 === 0 ? 0.35 : i % 3 === 1 ? 0.75 : 1.2) : 1;
      const sy = Math.round((st.yFrac * this.height + this.ambientTime * st.speed * sys.starSpeedMult * depthMult) % this.height);
      ctx.globalAlpha = 0.30 + 0.44 * Math.abs(Math.sin(this.ambientTime * (sys.streak ? 3.0 : 1.7) + i));
      ctx.fillStyle = color;
      if (sys.streak) {
        if (i % 7 === 0) {
          // Distant twinkling 4-point cross star behind warp streaks
          ctx.fillRect(sx - 3, sy, 7, 2);
          ctx.fillRect(sx, sy - 3, 2, 7);
        } else if (i % 3 === 0) {
          // Slow deep-background dot star
          ctx.fillRect(sx, sy, 2, 2);
        } else {
          // Fast foreground 2-tone warp streak (dimmer tail + bright head)
          const h = this.tempo === 'overdrive' ? st.size * 5 : st.size * 3.5;
          const w = Math.max(2, st.size);
          ctx.fillRect(sx, sy, w, h);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx, sy + h - w, w, w);
        }
      } else if (i % 9 === 0) {
        ctx.fillRect(sx - 4, sy, 10, 2);
        ctx.fillRect(sx, sy - 4, 2, 10);
      } else {
        ctx.fillRect(sx, sy, st.size, st.size);
      }
    }
    ctx.restore();

    // 5. Subtle beat-pulsing retro arcade grid tinted to the active star system
    const gridSize = 56;
    ctx.strokeStyle = isFever ? COLORS.bgGridFever : sys.gridColor;
    ctx.lineWidth = 1 + this.beatPulseVisual * 1.0;
    const driftY = (this.ambientTime * (18 * sys.starSpeedMult)) % gridSize;
    for (let x = 0; x <= this.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }
    for (let y = driftY - gridSize; y <= this.height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const isFever = this.phase === 'FEVER BOSS' && this.mode === 'playing';
    const beatPhase = this.getVisualBeatPhase();
    const judgmentPreview = this.beat.judge();

    ctx.save();
    if (this.shakeMag > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shakeMag * 2, (Math.random() - 0.5) * this.shakeMag * 2);
    }

    // Tempo-reactive star system backdrop (Emerald Nebula / Orbital Sky / Solar Flare / Black Hole)
    this.drawStarSystemBackdrop(ctx, isFever);

    // Uniformly scale canonical world arena into the viewport safe area for 1:1 PC/mobile proportions
    const vp = this.getArenaViewport();
    ctx.save();
    ctx.translate(vp.offsetX, vp.offsetY);
    ctx.scale(vp.scale, vp.scale);
    ctx.imageSmoothingEnabled = false;

    // Exact movable arena boundary (single source of truth for player & clamped cursor!)
    const bounds = this.getArenaBounds();
    const bw = bounds.right - bounds.left;
    const bh = bounds.bottom - bounds.top;
    const tempoAccent = TEMPOS[this.tempo].accent;

    ctx.save();
    ctx.strokeStyle = isFever
      ? `rgba(250, 204, 21, ${0.42 + this.beatPulseVisual * 0.35})`
      : `rgba(56, 189, 248, ${0.28 + this.beatPulseVisual * 0.28})`;
    ctx.lineWidth = 2 + this.beatPulseVisual * 1.5;
    ctx.strokeRect(bounds.left, bounds.top, bw, bh);

    // Corner bracket accents so the movable box reads instantly
    const corner = 18;
    ctx.strokeStyle = isFever ? COLORS.gold : tempoAccent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(bounds.left, bounds.top + corner);
    ctx.lineTo(bounds.left, bounds.top);
    ctx.lineTo(bounds.left + corner, bounds.top);
    ctx.moveTo(bounds.right - corner, bounds.top);
    ctx.lineTo(bounds.right, bounds.top);
    ctx.lineTo(bounds.right, bounds.top + corner);
    ctx.moveTo(bounds.left, bounds.bottom - corner);
    ctx.lineTo(bounds.left, bounds.bottom);
    ctx.lineTo(bounds.left + corner, bounds.bottom);
    ctx.moveTo(bounds.right - corner, bounds.bottom);
    ctx.lineTo(bounds.right, bounds.bottom);
    ctx.lineTo(bounds.right, bounds.bottom - corner);
    ctx.stroke();

    // Crisp 8-bit corner rivets
    ctx.fillStyle = isFever ? COLORS.gold : tempoAccent;
    ctx.fillRect(bounds.left - 3, bounds.top - 3, 6, 6);
    ctx.fillRect(bounds.right - 3, bounds.top - 3, 6, 6);
    ctx.fillRect(bounds.left - 3, bounds.bottom - 3, 6, 6);
    ctx.fillRect(bounds.right - 3, bounds.bottom - 3, 6, 6);

    // Subtle wall glow when raw mouse pushes past the arena edge
    if ((this.mode === 'playing' || this.mode === 'countdown') && this.pointerActive) {
      const clamped = this.getClampedPointer();
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 4;
      if (clamped.clampedLeft) {
        ctx.beginPath();
        ctx.moveTo(bounds.left, Math.max(bounds.top, clamped.y - 36));
        ctx.lineTo(bounds.left, Math.min(bounds.bottom, clamped.y + 36));
        ctx.stroke();
      }
      if (clamped.clampedRight) {
        ctx.beginPath();
        ctx.moveTo(bounds.right, Math.max(bounds.top, clamped.y - 36));
        ctx.lineTo(bounds.right, Math.min(bounds.bottom, clamped.y + 36));
        ctx.stroke();
      }
      if (clamped.clampedTop) {
        ctx.beginPath();
        ctx.moveTo(Math.max(bounds.left, clamped.x - 36), bounds.top);
        ctx.lineTo(Math.min(bounds.right, clamped.x + 36), bounds.top);
        ctx.stroke();
      }
      if (clamped.clampedBottom) {
        ctx.beginPath();
        ctx.moveTo(Math.max(bounds.left, clamped.x - 36), bounds.bottom);
        ctx.lineTo(Math.min(bounds.right, clamped.x + 36), bounds.bottom);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Clip playfield entities cleanly inside the arena frame (fixes outside-border HUD overlap!)
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds.left + 1, bounds.top + 1, bw - 2, bh - 2);
    ctx.clip();

    // Gems
    for (const g of this.gems) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(this.ambientTime * 3);
      ctx.fillStyle = g.value > 100 ? COLORS.gold : COLORS.skyBright;
      const r = g.value > 100 ? 7 : 4.5;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }

    // Shockwaves (filled soft gradient burst so it never visually collides with the crisp beat ring)
    for (const w of this.waves) {
      ctx.save();
      const grad = ctx.createRadialGradient(w.x, w.y, Math.max(1, w.radius * 0.68), w.x, w.y, w.radius);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.85, w.color);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = Math.max(0, w.alpha * 0.42);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.max(0, w.alpha * 0.8);
      ctx.strokeStyle = COLORS.white;
      ctx.lineWidth = Math.max(1.5, w.lineWidth * 0.45);
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Boss drop telegraph at 12 o'clock (3 seconds before spawn so players are never blindsided)
    const bossWarnRem = this.getBossTelegraphRemainingSec();
    if (bossWarnRem > 0) {
      const pt = this.getBossSpawnPoint();
      const progress = Math.max(0, Math.min(1, 1 - bossWarnRem / BOSS_TELEGRAPH_LEAD_SEC));
      const dangerRadius = 56;
      const pulse = 0.5 + 0.5 * Math.sin(this.ambientTime * 18);

      ctx.save();
      // Pulsing hazard fill inside boss footprint
      const warnGrad = ctx.createRadialGradient(pt.x, pt.y, 6, pt.x, pt.y, dangerRadius);
      warnGrad.addColorStop(0, `rgba(251, 113, 133, ${0.34 + progress * 0.28})`);
      warnGrad.addColorStop(0.75, `rgba(239, 68, 68, ${0.18 + pulse * 0.16})`);
      warnGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = warnGrad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, dangerRadius, 0, Math.PI * 2);
      ctx.fill();

      // Rotating dashed outer danger boundary
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(this.ambientTime * 2.4);
      ctx.setLineDash([10, 8]);
      ctx.strokeStyle = pulse > 0.5 ? COLORS.coral : COLORS.gold;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, dangerRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Contracting drop ring that reaches boss core radius exactly at spawn
      const contractRadius = 42 + (1 - progress) * 74;
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 2.5 + progress * 2;
      ctx.globalAlpha = 0.55 + progress * 0.45;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, contractRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Crosshair markers at exact spawn center
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = COLORS.white;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pt.x - 12, pt.y);
      ctx.lineTo(pt.x + 12, pt.y);
      ctx.moveTo(pt.x, pt.y - 12);
      ctx.lineTo(pt.x, pt.y + 12);
      ctx.stroke();

      // High-contrast warning badge + countdown
      const countText = `BOSS IN ${Math.ceil(bossWarnRem)}`;
      ctx.globalAlpha = 1;
      ctx.font = '700 13px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#040914';
      ctx.strokeText(countText, pt.x, pt.y - dangerRadius - 14);
      ctx.fillStyle = pulse > 0.5 ? COLORS.gold : COLORS.coral;
      ctx.fillText(countText, pt.x, pt.y - dangerRadius - 14);
      ctx.restore();
    }

    // Active enemy hazards (red dasher trails + arrival zones + purple mid-range lasers)
    for (const h of this.enemyHazards) {
      const alpha = Math.max(0, h.life / h.maxLife);
      ctx.save();
      if (h.kind === 'trail' || h.kind === 'laser') {
        const isWarming = (h.armDelay ?? 0) > 0;
        const isLaser = h.kind === 'laser';
        if (isLaser && h.startAngle !== undefined && h.endAngle !== undefined && h.range !== undefined) {
          // Keep both the fan fill and the moving beam inside the playfield
          ctx.beginPath();
          ctx.rect(bounds.left + 1, bounds.top + 1, bw - 2, bh - 2);
          ctx.clip();
          const anticlockwise = h.endAngle < h.startAngle;
          const sweepDur = Math.max(0.01, h.sweepDuration ?? h.maxLife);
          const p = isWarming ? 0 : Math.max(0, Math.min(1, 1 - h.life / sweepDur));
          const currAngle = h.startAngle + (h.endAngle - h.startAngle) * p;
          // Faint full fan arc background
          ctx.globalAlpha = isWarming ? 0.1 : 0.14 * Math.min(1, alpha * 2);
          ctx.fillStyle = h.color;
          ctx.beginPath();
          ctx.moveTo(h.x1, h.y1);
          ctx.arc(h.x1, h.y1, h.range, h.startAngle, h.endAngle, anticlockwise);
          ctx.closePath();
          ctx.fill();
          // Bright swept trail wedge behind the moving beam
          if (!isWarming && p > 0.01) {
            ctx.globalAlpha = 0.24 * Math.min(1, alpha * 2);
            ctx.fillStyle = '#c084fc';
            ctx.beginPath();
            ctx.moveTo(h.x1, h.y1);
            ctx.arc(h.x1, h.y1, h.range, h.startAngle, currAngle, anticlockwise);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.lineCap = isLaser ? 'butt' : 'round';
        ctx.globalAlpha = isWarming ? 0.36 : alpha * 0.82;
        ctx.strokeStyle = h.color;
        ctx.lineWidth = h.radius * 2 * (isWarming ? 0.85 : 0.65 + alpha * 0.35);
        ctx.beginPath();
        ctx.moveTo(h.x1, h.y1);
        ctx.lineTo(h.x2, h.y2);
        ctx.stroke();

        ctx.globalAlpha = isWarming ? 0.92 : alpha;
        ctx.strokeStyle = isLaser
          ? (isWarming ? '#f3e8ff' : '#e9d5ff')
          : (isWarming ? '#fff1f2' : '#fecaca');
        ctx.lineWidth = isWarming ? 2.5 : isLaser ? 3.5 : 4;
        if (isWarming) ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(h.x1, h.y1);
        ctx.lineTo(h.x2, h.y2);
        ctx.stroke();
        if (isWarming) ctx.setLineDash([]);
      } else {
        const isWarming = (h.armDelay ?? 0) > 0;
        const isRed = h.color === '#ef4444';
        ctx.globalAlpha = isWarming ? 0.16 : 0.28 + alpha * 0.22;
        ctx.fillStyle = h.color;
        ctx.beginPath();
        ctx.arc(h.x1, h.y1, h.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = isWarming ? 0.92 : 0.85 * Math.min(1, alpha * 2);
        ctx.strokeStyle = isRed
          ? (isWarming ? '#fff1f2' : '#fca5a5')
          : (isWarming ? '#f3e8ff' : '#d8b4fe');
        ctx.lineWidth = 3;
        if (isWarming) ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(h.x1, h.y1, h.radius, 0, Math.PI * 2);
        ctx.stroke();
        if (isWarming) ctx.setLineDash([]);

        // Shrinking 1.0s remaining countdown arc
        ctx.strokeStyle = COLORS.white;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(h.x1, h.y1, h.radius - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * alpha);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Player dash slash beam trails (width matches actual trajectory hitbox!)
    for (const s of this.slashTrails) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.56;
      ctx.strokeStyle = s.color;
      ctx.lineCap = 'round';
      ctx.lineWidth = s.halfWidth * 2 * (0.45 + alpha * 0.55);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = COLORS.white;
      ctx.lineWidth = 6 * alpha + 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Dash afterimages
    for (const a of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = a.life * 2.2;
      ctx.fillStyle = this.dashColor;
      ctx.beginPath();
      ctx.arc(a.x, a.y, PLAYER_RADIUS * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Visual-first contracting beat ring around player (dashed target ring vs solid pulse)
    const ringRadius = PLAYER_RADIUS + 20 + (1 - beatPhase) * 62;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 6]);
    ctx.arc(this.px, this.py, PLAYER_RADIUS + 20, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(this.px, this.py, ringRadius, 0, Math.PI * 2);
    ctx.strokeStyle =
      judgmentPreview === 'PERFECT'
        ? COLORS.gold
        : judgmentPreview === 'GOOD'
          ? COLORS.skyBright
          : 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = judgmentPreview === 'PERFECT' ? 4 : 2.5;
    ctx.stroke();
    ctx.restore();

    // Telegraphs for Red Dasher, Purple Warper, and Boss lunge (clipped inside arena)
    const beatSecForVis = Math.max(0.25, 60 / this.beat.getBpm());
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds.left, bounds.top, bw, bh);
    ctx.clip();
    for (const e of this.enemies) {
      if (e.chargeState !== 'telegraph') continue;
      if (e.kind === 'dasher') {
        const pct = Math.max(0, Math.min(1, e.chargeTimer / beatSecForVis));
        ctx.save();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.34)';
        ctx.lineWidth = 20;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.targetX, e.targetY);
        ctx.stroke();
        ctx.setLineDash([10, 7]);
        ctx.strokeStyle = 'rgba(254, 202, 202, 0.9)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.targetX, e.targetY);
        ctx.stroke();
        // Arrival zone preview (merged from old purple warper)
        ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
        ctx.beginPath();
        ctx.arc(e.targetX, e.targetY, 56, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(254, 202, 202, 0.85)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.targetX, e.targetY, Math.max(8, 56 * pct), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (e.kind === 'warper') {
        const range = Math.max(180, Math.hypot(e.targetX - e.x, e.targetY - e.y));
        const centerAngle = Math.atan2(e.chargeDirY, e.chargeDirX);
        const halfArc = 0.56;
        const dir = e.id % 2 === 0 ? 1 : -1;
        const startAngle = centerAngle - halfArc * dir;
        const endAngle = centerAngle + halfArc * dir;
        const anticlockwise = dir < 0;
        ctx.save();
        ctx.beginPath();
        ctx.rect(bounds.left + 1, bounds.top + 1, bw - 2, bh - 2);
        ctx.clip();
        ctx.fillStyle = 'rgba(168, 85, 247, 0.14)';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.arc(e.x, e.y, range, startAngle, endAngle, anticlockwise);
        ctx.closePath();
        ctx.fill();
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = 'rgba(233, 213, 255, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.arc(e.x, e.y, range, startAngle, endAngle, anticlockwise);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        // Highlight start edge so player knows which way the beam begins sweeping
        ctx.strokeStyle = '#e9d5ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(startAngle) * range, e.y + Math.sin(startAngle) * range);
        ctx.stroke();
        ctx.restore();
      } else if (e.kind === 'boss') {
        const len = 520;
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.32)';
        ctx.lineWidth = e.radius * 1.45;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + e.chargeDirX * len, e.y + e.chargeDirY * len);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + e.chargeDirX * len, e.y + e.chargeDirY * len);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();

    // Space Invaders 2-frame animated pixel enemies (flipping on every beat!)
    const beatHop = 1 + this.beatPulseVisual * 0.1;
    const frameIdx = Math.abs(this.beat.getWholeBeat()) % 2;
    for (const e of this.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.scale(beatHop, beatHop);

      const willActNextBeat = e.chargeState === 'telegraph' || e.preActionFlash;
      const fill =
        willActNextBeat && beatPhase >= 0.5
          ? COLORS.white
          : e.kind === 'boss'
            ? (this.bossEnraged ? '#f43f5e' : '#e11d48')
            : e.kind === 'dasher'
              ? '#ef4444'
              : e.kind === 'shooter'
                ? '#22c55e'
                : e.kind === 'warper'
                  ? '#a855f7'
                  : '#f97316';

      if (e.kind === 'rusher') {
        this.drawPixelSprite(ctx, PIXEL_SPRITES.rusher[frameIdx], 3.5, fill, '#ffedd5', fill, 9);
      } else if (e.kind === 'shooter') {
        this.drawPixelSprite(ctx, PIXEL_SPRITES.shooter[frameIdx], 3.8, fill, '#dcfce7', fill, 9);
      } else if (e.kind === 'warper') {
        this.drawPixelSprite(ctx, PIXEL_SPRITES.warper[frameIdx], 4, fill, '#f3e8ff', fill, 9);
      } else if (e.kind === 'dasher') {
        // Red dasher keeps its danger pulse halo + cached neon pixel X-invader
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, e.radius * 1.4 + this.beatPulseVisual * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        this.drawPixelSprite(ctx, PIXEL_SPRITES.dasher[frameIdx], 4, fill, '#fee2e2', fill, 12);
      } else {
        // Boss pixel dreadnought mothership
        this.drawPixelSprite(
          ctx,
          PIXEL_SPRITES.boss[frameIdx],
          7,
          fill,
          this.bossEnraged ? COLORS.gold : '#fecdd3',
          fill,
          20,
        );
        if (this.bossEnraged) {
          ctx.rotate(-e.angle * 1.8);
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();

      // Sleek top-arena boss HP bar (always readable regardless of boss position)
      if (e.kind === 'boss') {
        const barW = Math.min(440, bw * 0.56);
        const barH = 12;
        const bx = (bounds.left + bounds.right - barW) / 2;
        const by = bounds.top + 12;
        const pct = Math.max(0, Math.min(1, e.hp / e.maxHp));
        ctx.save();
        ctx.fillStyle = 'rgba(6, 13, 27, 0.88)';
        ctx.strokeStyle = this.bossEnraged ? COLORS.gold : 'rgba(251, 113, 133, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx, by, barW, barH);
        ctx.strokeRect(bx, by, barW, barH);
        ctx.fillStyle = this.bossEnraged ? '#f43f5e' : '#fb7185';
        ctx.fillRect(bx + 2, by + 2, (barW - 4) * pct, barH - 4);
        // 50% Phase 2 threshold tick
        ctx.fillStyle = COLORS.gold;
        ctx.fillRect(bx + barW / 2 - 1, by - 2, 2, barH + 4);
        ctx.font = '700 10px "Silkscreen", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = this.bossEnraged ? COLORS.gold : '#fecdd3';
        ctx.fillText(
          `${this.bossEnraged ? 'APEX CORE • ENRAGED' : 'APEX CORE'}  ${Math.max(0, Math.ceil(e.hp)).toLocaleString('en-US')} / ${e.maxHp.toLocaleString('en-US')}`,
          bx + barW / 2,
          by + barH + 4,
        );
        ctx.restore();
      }
    }

    // High-visibility icon power cores (drawn above hazards/waves so mobile players never lose sight of pickups)
    for (const c of this.cores) {
      const style = CORE_STYLES[c.kind];
      const expiring = c.life < 3.0;
      const blinkAlpha = expiring ? (Math.floor(c.life * 8) % 2 === 0 ? 0.55 : 1) : 1;
      const s = 1 + Math.sin(c.pulse) * 0.1;
      const r = c.radius * s;
      const sonarP = (c.pulse * 0.22) % 1;

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.globalAlpha = blinkAlpha;

      // 1. Luminous outer glow aura so cores pop immediately against dark space & combat FX
      const aura = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 2.25);
      aura.addColorStop(0, style.glow);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.25, 0, Math.PI * 2);
      ctx.fill();

      // 2. Expanding sonar beacon ring (distinct collectible cue, never looks like an enemy bullet)
      ctx.save();
      ctx.strokeStyle = style.accent;
      ctx.globalAlpha = blinkAlpha * (1 - sonarP) * 0.8;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.05 + sonarP * 1.35), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 3. Rotating corner pickup brackets around the diamond badge
      ctx.save();
      ctx.rotate(this.ambientTime * 1.1);
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 3;
      const br = r * 1.24;
      const bl = 7;
      for (let q = 0; q < 4; q++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(br - bl, -br);
        ctx.lineTo(br, -br);
        ctx.lineTo(br, -br + bl);
        ctx.stroke();
      }
      ctx.restore();

      // 4. High-contrast diamond collectible badge (bright filled core + double crisp border)
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.12);
      ctx.lineTo(r * 1.12, 0);
      ctx.lineTo(0, r * 1.12);
      ctx.lineTo(-r * 1.12, 0);
      ctx.closePath();
      ctx.fillStyle = style.fill;
      ctx.fill();
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // 5. Bold unmistakable icon inside the badge (reads cleanly even at 0.5x mobile scale)
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#ffffff';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (c.kind === 'ORBIT') {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = style.accent;
        ctx.fillRect(-r * 0.56 - 3.5, -3.5, 7, 7);
        ctx.fillRect(r * 0.56 - 3.5, -3.5, 7, 7);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (c.kind === 'BOLT') {
        ctx.beginPath();
        ctx.moveTo(3, -11);
        ctx.lineTo(-7, 1);
        ctx.lineTo(1, 1);
        ctx.lineTo(-3, 11);
        ctx.lineTo(8, -2);
        ctx.lineTo(0, -2);
        ctx.closePath();
        ctx.fill();
      } else if (c.kind === 'WAVE') {
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = style.accent;
        ctx.beginPath();
        ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (c.kind === 'SHIELD') {
        ctx.fillRect(-3.2, -10, 6.4, 20);
        ctx.fillRect(-10, -3.2, 20, 6.4);
      } else {
        // SURGE blazing 4-point star
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4 - Math.PI / 2;
          const rad = k % 2 === 0 ? 12.5 : 4.8;
          if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 6. Crisp high-contrast label pill below the badge so every core name reads clearly on phones
      ctx.save();
      ctx.font = '700 14px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelY = r * 1.12 + 15;
      const textW = Math.max(54, ctx.measureText(c.kind).width + 14);
      ctx.fillStyle = 'rgba(2, 6, 18, 0.96)';
      ctx.fillRect(-textW / 2, labelY - 10, textW, 20);
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-textW / 2, labelY - 10, textW, 20);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(c.kind, 0, labelY + 0.5);
      ctx.restore();

      ctx.restore();
    }

    // Orbiting blades (same positions and radius as the collision layer)
    for (const blade of this.getOrbitBlades()) {
      ctx.save();
      ctx.translate(blade.x, blade.y);
      ctx.rotate(blade.angle + Math.PI / 4);
      ctx.fillStyle = this.overdriveSec > 0 ? COLORS.gold : COLORS.mint;
      ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
    }

    // Player arcade starfighter pixel sprite (rotates cleanly along aim angle!)
    ctx.save();
    ctx.translate(this.px, this.py);
    ctx.rotate(Math.atan2(this.pDirY, this.pDirX));
    const flicker = this.mode === 'playing' && this.invulnSec > 0 && Math.floor(this.invulnSec * 20) % 2 === 0;
    ctx.globalAlpha = flicker ? 0.45 : 1;
    const shipColor = this.overdriveSec > 0 ? COLORS.gold : COLORS.skyBright;
    const shipGlow = this.overdriveSec > 0 ? COLORS.gold : COLORS.sky;
    this.drawPixelSprite(ctx, PIXEL_SPRITES.player[frameIdx], 4, shipColor, COLORS.white, shipGlow, 16);
    ctx.restore();

    // Bolts (enemy bullets get dark rim + bright core for bullet-hell clarity)
    for (const b of this.bolts) {
      if (b.friendly) {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.fillStyle = b.color;
        ctx.strokeStyle = '#040914';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff1f2';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Chunky retro pixel explosion particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      const sz = Math.max(3, Math.round(p.radius * 2));
      ctx.fillRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz);
      ctx.restore();
    }

    // End arena clip (cursor reticle & floating judgments render crisply above clip edge)
    ctx.restore();

    // Clamped in-arena cursor + exact dash landing preview (never leaves movable bounds!)
    if ((this.mode === 'playing' || this.mode === 'countdown') && this.pointerActive) {
      const target = this.getClampedPointer();
      const clampedAny = target.clampedLeft || target.clampedRight || target.clampedTop || target.clampedBottom;
      const reticleColor = clampedAny ? COLORS.gold : tempoAccent;
      const dx = target.x - this.px;
      const dy = target.y - this.py;
      const dist = Math.hypot(dx, dy);
      const maxReach = this.overdriveSec > 0 ? 310 : 265;
      const travel = Math.min(dist, maxReach);
      const landX = dist > 1 ? this.px + (dx / dist) * travel : target.x;
      const landY = dist > 1 ? this.py + (dy / dist) * travel : target.y;

      ctx.save();
      if (this.mode === 'playing') {
        // Dim live preview line slightly while a turn-snapped move is already queued
        ctx.globalAlpha = this.queuedDash ? 0.28 : 1;
        // Reachable dash preview segment (solid bright tether)
        ctx.strokeStyle = judgmentPreview === 'PERFECT' ? 'rgba(250, 204, 21, 0.72)' : 'rgba(125, 211, 252, 0.52)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(this.px, this.py);
        ctx.lineTo(landX, landY);
        ctx.stroke();

        // Overflow dotted line if cursor is farther than one PERFECT dash
        if (dist > maxReach + 4) {
          ctx.setLineDash([5, 7]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(landX, landY);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Landing marker showing where one PERFECT dash lands
          ctx.fillStyle = judgmentPreview === 'PERFECT' ? COLORS.gold : COLORS.skyBright;
          ctx.beginPath();
          ctx.arc(landX, landY, 5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Subtle dashed landing-zone splash preview ring (matches exact executeDash landingRadius)
        const previewWaveBonus = (this.waveLevel - 1) * 4;
        const previewSplashR =
          judgmentPreview === 'PERFECT'
            ? DASHER_ZONE_RADIUS + previewWaveBonus * 2
            : judgmentPreview === 'GOOD'
              ? DASHER_ZONE_RADIUS + Math.round(previewWaveBonus * 1.5)
              : DASHER_ZONE_RADIUS + previewWaveBonus;
        ctx.save();
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle =
          judgmentPreview === 'PERFECT' ? 'rgba(250, 204, 21, 0.34)' : 'rgba(125, 211, 252, 0.24)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(landX, landY, previewSplashR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Clamped crosshair reticle
      ctx.translate(target.x, target.y);
      ctx.strokeStyle = reticleColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-17, 0); ctx.lineTo(-7, 0);
      ctx.moveTo(7, 0); ctx.lineTo(17, 0);
      ctx.moveTo(0, -17); ctx.lineTo(0, -7);
      ctx.moveTo(0, 7); ctx.lineTo(0, 17);
      ctx.stroke();

      ctx.fillStyle = reticleColor;
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Buffered beat-snap dash lock indicator (shows queued move waiting for next beat)
    if (this.mode === 'playing' && this.queuedDash) {
      const q = this.queuedDash;
      const qColor =
        q.judgment === 'PERFECT' ? COLORS.gold : q.judgment === 'GOOD' ? COLORS.skyBright : COLORS.coral;
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = qColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(this.px, this.py);
      ctx.lineTo(q.aimX, q.aimY);
      ctx.stroke();
      ctx.setLineDash([]);
      const pulseR = 10 + (1 - beatPhase) * 14;
      ctx.strokeStyle = qColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(q.aimX, q.aimY, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = qColor;
      ctx.beginPath();
      ctx.arc(q.aimX, q.aimY, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating judgments with crisp outline for readability over rings
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = `400 ${Math.max(10, Math.round(f.size * 0.78))}px "Press Start 2P", monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(4, 9, 20, 0.9)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  // ───── Events ─────

  private readonly onResize = () => this.resize();

  private readonly onPointerMove = (ev: PointerEvent) => {
    if (!this.acceptsInput()) return;
    const rect = this.canvas.getBoundingClientRect();
    const world = this.screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top);
    this.pointerX = world.x;
    this.pointerY = world.y;
    if (this.mode === 'playing' || this.mode === 'countdown') {
      this.pointerActive = true;
    }
  };

  private readonly onPointerDown = (ev: PointerEvent) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (!this.acceptsInput()) return;
    const rect = this.canvas.getBoundingClientRect();
    const world = this.screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top);
    this.pointerX = world.x;
    this.pointerY = world.y;
    this.pointerActive = true;
    if (this.mode === 'playing') {
      this.triggerPulse();
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width || window.innerWidth);
    this.height = Math.max(1, rect.height || window.innerHeight);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
}
