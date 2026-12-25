import { MUTE_KEY, TEMPOS } from '../game/constants';
import type { BeatJudgment, TempoId } from '../game/types';

export type MusicSection = 'normal' | 'intro' | 'build' | 'rise' | 'boss' | 'outro';

/**
 * 8-bit / 16-bit arcade chiptune sequencer specification.
 * All melodies use MIDI note numbers (0 = rest) for clean musical phrasing:
 * - 32 eighth-note steps = 4 full bars per section (A/B call-and-response)
 * - Distinct normal vs boss compositions per tempo (key shift, counterpoint, 16th arps)
 * - Per-section pitch-class scales for consonant diatonic harmonies (zero out-of-key clashes)
 * - 100% original procedural Web Audio synthesis — zero external audio files.
 */
interface ChiptuneTrack {
  bass: number[]; // 16 quarter-note MIDI roots (4 bars × 4 beats)
  lead: number[]; // 32 eighth-note MIDI melody notes (0 = rest)
  arpChords: number[][]; // 4 bar triad intervals in semitones relative to bar root
  scale: number[]; // pitch classes (0..11) for diatonic harmony
  bossBass: number[];
  bossLead: number[];
  bossArpChords: number[][];
  bossScale: number[];
  leadWave: OscillatorType;
  subLeadWave: OscillatorType;
  leadVol: number;
  bassVol: number;
  finish: number[]; // Track-specific cleared-run cadence in MIDI notes
}

const TRACKS: Record<TempoId, ChiptuneTrack> = {
  // CHILL (108→116 BPM): Starlight Game Boy (Am – F – C – G → Boss Am – Dm – F – E)
  chill: {
    bass: [
      45, 45, 52, 48, // Am
      41, 41, 48, 45, // F
      48, 48, 55, 52, // C
      43, 43, 50, 47, // G
    ],
    lead: [
      69, 0, 72, 76, 74, 0, 72, 69, // bar 1: gentle heroic motif
      72, 0, 76, 77, 76, 72, 69, 0, // bar 2: rising lift
      79, 0, 76, 72, 74, 0, 76, 72, // bar 3: bright sparkle
      71, 0, 74, 71, 67, 0, 69, 0,  // bar 4: warm turnaround
    ],
    arpChords: [
      [0, 3, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 11],
    ],
    scale: [9, 11, 0, 2, 4, 5, 7], // A natural minor
    bossBass: [
      45, 57, 45, 52, // Am
      50, 62, 50, 57, // Dm
      41, 53, 41, 48, // F
      40, 52, 47, 56, // E7
    ],
    bossLead: [
      76, 74, 72, 76, 81, 0, 79, 76,
      77, 74, 72, 74, 77, 0, 76, 74,
      72, 76, 77, 81, 84, 0, 81, 77,
      76, 74, 76, 80, 83, 0, 80, 76,
    ],
    bossArpChords: [
      [0, 3, 7, 12],
      [0, 3, 7, 10],
      [0, 4, 7, 12],
      [0, 4, 7, 10],
    ],
    bossScale: [9, 11, 0, 2, 4, 5, 8], // A harmonic minor
    leadWave: 'square',
    subLeadWave: 'triangle',
    leadVol: 0.068,
    bassVol: 0.24,
    finish: [69, 72, 76, 81, 80, 76, 72, 69], // A harmonic minor → A
  },

  // GROOVE (128→138 BPM): Classic Arcade Heroic (F#m – D – A – E → Boss G#m – E – B – D#)
  groove: {
    bass: [
      42, 54, 42, 49, // F#m
      38, 50, 38, 45, // D
      45, 57, 45, 52, // A
      40, 52, 40, 47, // E
    ],
    lead: [
      66, 0, 69, 73, 76, 73, 69, 73, // bar 1: jumping arcade hook
      74, 0, 73, 71, 69, 0, 73, 74,  // bar 2: step-down
      76, 0, 81, 78, 76, 73, 69, 73, // bar 3: high climb
      71, 73, 74, 76, 71, 0, 68, 0,  // bar 4: punchy answer
    ],
    arpChords: [
      [0, 3, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
    ],
    scale: [9, 11, 1, 2, 4, 6, 8], // A major / F# minor
    bossBass: [
      44, 56, 44, 51, // G#m
      40, 52, 40, 47, // E
      47, 59, 47, 54, // B
      39, 51, 46, 51, // D#7 (fixed: D# instead of clashing F#)
    ],
    bossLead: [
      75, 75, 78, 80, 83, 80, 78, 75,
      76, 80, 83, 80, 76, 75, 73, 75,
      78, 75, 78, 83, 87, 83, 80, 78,
      79, 75, 79, 82, 87, 82, 79, 75,
    ],
    bossArpChords: [
      [0, 3, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 10],
    ],
    bossScale: [11, 1, 3, 4, 6, 8, 10], // B major / G# minor
    leadWave: 'square',
    subLeadWave: 'sawtooth',
    leadVol: 0.072,
    bassVol: 0.27,
    finish: [68, 71, 75, 80, 78, 75, 71, 68], // G# minor → G#
  },

  // RUSH (148→158 BPM): Turbo Shoot-'Em-Up (Em – C – G – D → Boss E – F – G#m – B)
  rush: {
    bass: [
      40, 52, 40, 52, // Em
      36, 48, 36, 48, // C
      43, 55, 43, 55, // G
      38, 50, 38, 50, // D
    ],
    lead: [
      76, 71, 74, 76, 79, 76, 74, 71,
      72, 76, 79, 84, 79, 76, 72, 74,
      79, 74, 76, 79, 83, 79, 78, 76,
      74, 78, 81, 78, 74, 71, 74, 76,
    ],
    arpChords: [
      [0, 3, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
    ],
    scale: [7, 9, 11, 0, 2, 4, 6], // G major / E minor
    bossBass: [
      40, 52, 40, 47, // E
      41, 53, 41, 48, // F
      44, 56, 44, 51, // G#m
      47, 59, 47, 54, // B
    ],
    bossLead: [
      76, 77, 76, 80, 83, 80, 77, 76,
      77, 81, 84, 81, 77, 76, 74, 76,
      80, 83, 87, 83, 80, 77, 80, 83,
      83, 80, 83, 88, 87, 83, 80, 79,
    ],
    bossArpChords: [
      [0, 4, 7, 12], // E major
      [0, 4, 7, 12], // F major (matches A natural in lead)
      [0, 3, 7, 12], // G#m (matches B natural in lead)
      [0, 4, 7, 11], // B major
    ],
    bossScale: [4, 5, 8, 9, 11, 0, 2], // E Phrygian dominant
    leadWave: 'square',
    subLeadWave: 'square',
    leadVol: 0.075,
    bassVol: 0.28,
    finish: [64, 68, 71, 76, 74, 71, 68, 64], // E Phrygian dominant → E
  },

  // OVERDRIVE (168→180 BPM): Boss-Rush 8-Bit (Cm – Ab – Bb – G → Boss Cm – Db – Bb – G)
  overdrive: {
    bass: [
      36, 48, 36, 43, // Cm
      32, 44, 32, 39, // Ab
      34, 46, 34, 41, // Bb
      31, 43, 31, 38, // G
    ],
    lead: [
      72, 75, 79, 84, 82, 79, 75, 79,
      80, 79, 75, 72, 75, 80, 79, 75,
      82, 79, 77, 74, 77, 82, 84, 82,
      79, 74, 79, 83, 86, 83, 79, 74,
    ],
    arpChords: [
      [0, 3, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 12],
      [0, 4, 7, 11],
    ],
    scale: [0, 2, 3, 5, 7, 8, 11], // C harmonic minor
    bossBass: [
      36, 48, 36, 48, // Cm
      37, 49, 37, 49, // Db
      34, 46, 34, 46, // Bb
      31, 43, 38, 47, // G7
    ],
    bossLead: [
      84, 82, 80, 79, 84, 79, 80, 82,
      85, 84, 80, 77, 85, 80, 84, 85, // fixed: Ab (80) instead of clashing A (81)
      82, 86, 89, 86, 82, 80, 79, 77,
      79, 83, 86, 91, 89, 86, 83, 79,
    ],
    bossArpChords: [
      [0, 3, 7, 12], // Cm (fixed: G instead of clashing F#)
      [0, 4, 7, 12], // Db major
      [0, 3, 7, 12], // Bb minor/major lead color
      [0, 4, 7, 10], // G7
    ],
    bossScale: [0, 1, 3, 5, 7, 8, 11], // C harmonic/Phrygian mix
    leadWave: 'square',
    subLeadWave: 'sawtooth',
    leadVol: 0.078,
    bassVol: 0.28,
    finish: [60, 63, 67, 72, 71, 67, 63, 60], // C harmonic minor → C
  },
};

const LOOKAHEAD_SEC = 0.065;
const MAX_CATCHUP_BEATS = 2;
const ADDED_VOICE_VOLUME_BOOST = 1.2;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Finds a consonant diatonic harmony note inside the active scale (defaults to
 * a scale-3rd below/above, falling back to a perfect 5th if the melody note is
 * a chromatic passing tone).
 */
function diatonicHarmonyMidi(midi: number, scale: number[], degreeOffset: number): number {
  const pc = ((midi % 12) + 12) % 12;
  const idx = scale.indexOf(pc);
  if (idx === -1) return midi - 5; // consonant 4th below for passing tones
  const targetIdx = idx + degreeOffset;
  const octShift = Math.floor(targetIdx / scale.length);
  const wrapped = ((targetIdx % scale.length) + scale.length) % scale.length;
  const targetPc = scale[wrapped];
  const candidate = midi - pc + targetPc + octShift * 12;
  // Keep harmony close and clean below or above the melody
  if (Math.abs(candidate - midi) > 12) return candidate + (candidate < midi ? 12 : -12);
  return candidate;
}

/**
 * Hardware-clock-locked procedural rhythm clock & 8-bit chiptune synthesizer.
 * Anchors beat subdivisions directly to AudioContext.currentTime so rAF jitter
 * and gameplay hitstop never push the music out of sync.
 */
export class BeatEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private clockRunning = false;
  private paused = false;
  private muted: boolean;
  private tempo: TempoId = 'groove';
  private bpm = TEMPOS.groove.baseBpm;
  private beatAccum = 0;
  private lastWholeBeat = -1;
  private nextScheduleBeat = 0;
  private anchorAudioTime = 0;
  private anchorBeat = 0;
  private generation = 0;

  constructor() {
    this.muted = this.loadMute();
  }

  private loadMute(): boolean {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage errors in restricted kiosk modes
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  public unlock(): void {
    let newContext: AudioContext | null = null;
    try {
      if (this.ctx?.state === 'closed') {
        this.syncClockSource();
        this.ctx = null;
        this.masterGain = null;
        this.voiceGain = null;
        this.noiseBuffer = null;
      }
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        newContext = ctx;
        const masterGain = ctx.createGain();
        masterGain.gain.value = this.muted ? 0 : 0.42;

        // Gentle limiter so stacked chiptune voices + SFX stay crisp without clipping
        if (typeof ctx.createDynamicsCompressor === 'function') {
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -10;
          comp.knee.value = 12;
          comp.ratio.value = 6;
          comp.attack.value = 0.004;
          comp.release.value = 0.12;
          masterGain.connect(comp).connect(ctx.destination);
        } else {
          masterGain.connect(ctx.destination);
        }
        const voiceGain = ctx.createGain();
        voiceGain.connect(masterGain);
        const noiseBuffer = this.createNoiseBuffer(ctx);
        this.ctx = ctx;
        this.masterGain = masterGain;
        this.voiceGain = voiceGain;
        this.noiseBuffer = noiseBuffer;
        ctx.onstatechange = () => {
          if (this.ctx === ctx) this.syncClockSource();
        };
      }
      this.syncClockSource();
      const ctx = this.ctx;
      if (ctx.state !== 'running' && ctx.state !== 'closed') {
        const generation = this.generation;
        void Promise.resolve(ctx.resume()).then(() => {
          if (this.ctx === ctx && this.generation === generation) this.syncClockSource();
        }).catch(() => {});
      }
    } catch {
      if (newContext && this.ctx !== newContext) {
        try {
          void newContext.close().catch(() => {});
        } catch {
          // Ignore cleanup errors from unavailable Web Audio implementations
        }
      }
      // Visual-first mode keeps working without Web Audio
    }
  }

  private replaceVoiceBus(): void {
    this.voiceGain?.disconnect();
    this.voiceGain = null;
    if (!this.ctx || !this.masterGain || this.ctx.state === 'closed') return;
    this.voiceGain = this.ctx.createGain();
    this.voiceGain.connect(this.masterGain);
  }

  private syncClockSource(): void {
    const running = !!this.ctx && this.ctx.state === 'running' && !this.paused;
    if (running === this.clockRunning) return;
    if (this.clockRunning && this.ctx) {
      this.beatAccum = Math.max(
        this.beatAccum,
        this.anchorBeat + ((this.ctx.currentTime - this.anchorAudioTime) * this.bpm) / 60,
      );
      this.replaceVoiceBus();
    }
    this.clockRunning = running;
    if (running && this.ctx) {
      this.anchorAudioTime = this.ctx.currentTime;
      this.anchorBeat = this.beatAccum;
      this.nextScheduleBeat = this.beatAccum === 0 && this.lastWholeBeat < 0
        ? 0
        : Math.floor(this.beatAccum) + 1;
    }
  }

  public pause(): void {
    if (this.paused) return;
    this.syncClockSource();
    const wasRunning = this.clockRunning;
    this.paused = true;
    this.syncClockSource();
    if (!wasRunning) this.replaceVoiceBus();
  }

  public resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.syncClockSource();
    if (this.ctx && this.ctx.state !== 'running') this.unlock();
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      if (i % 2 === 0) last = Math.random() * 2 - 1;
      data[i] = last;
    }
    return buf;
  }

  public reset(tempo: TempoId): void {
    this.generation += 1;
    this.syncClockSource();
    this.replaceVoiceBus();
    this.tempo = tempo;
    this.bpm = TEMPOS[tempo].baseBpm;
    this.beatAccum = 0;
    this.lastWholeBeat = -1;
    this.nextScheduleBeat = 0;
    this.anchorBeat = 0;
    this.anchorAudioTime = this.ctx ? this.ctx.currentTime : 0;
  }

  public setTempo(tempo: TempoId): void {
    this.tempo = tempo;
    this.setBpm(TEMPOS[tempo].baseBpm);
  }

  public setBpm(bpm: number): void {
    if (bpm === this.bpm) return;
    this.syncClockSource();
    // Re-anchor at the current exact beat so BPM lifts never skip or snap the bar
    if (this.ctx && this.clockRunning) {
      const now = this.ctx.currentTime;
      this.anchorBeat = this.anchorBeat + ((now - this.anchorAudioTime) * this.bpm) / 60;
      this.anchorAudioTime = now;
      this.beatAccum = this.anchorBeat;
    }
    this.bpm = bpm;
  }

  public getBpm(): number {
    return this.bpm;
  }

  public getBeatPhase(): number {
    return this.beatAccum - Math.floor(this.beatAccum);
  }

  public getWholeBeat(): number {
    return this.lastWholeBeat;
  }

  public step(
    dt: number,
    bossPhase: boolean,
    section: MusicSection = bossPhase ? 'boss' : 'normal',
  ): { beatFired: boolean; beatIndex: number } {
    this.syncClockSource();
    if (this.paused) return { beatFired: false, beatIndex: Math.floor(this.beatAccum) };
    if (this.ctx && this.clockRunning) {
      const now = this.ctx.currentTime;
      const beatSec = 60 / this.bpm;
      let exactBeat = this.anchorBeat + (now - this.anchorAudioTime) / beatSec;

      // Guard against long background tab suspension causing a wall of stacked notes
      if (exactBeat - this.nextScheduleBeat > MAX_CATCHUP_BEATS) {
        this.anchorAudioTime = now;
        this.anchorBeat = exactBeat;
        this.nextScheduleBeat = Math.ceil(exactBeat);
        this.lastWholeBeat = Math.floor(exactBeat);
      }

      // Schedule upcoming beats at their exact hardware AudioContext timestamps
      const horizonBeat = exactBeat + LOOKAHEAD_SEC / beatSec;
      while (this.nextScheduleBeat <= horizonBeat) {
        const scheduledBeat = this.nextScheduleBeat;
        let targetTime = this.anchorAudioTime + (scheduledBeat - this.anchorBeat) * beatSec;
        if (targetTime < now) {
          targetTime = now;
        }
        this.playBeatArrangement(scheduledBeat, bossPhase, section, targetTime);
        this.nextScheduleBeat += 1;
      }

      this.beatAccum = exactBeat;
      const whole = Math.floor(exactBeat);
      if (whole > this.lastWholeBeat) {
        this.lastWholeBeat = whole;
        return { beatFired: true, beatIndex: whole };
      }
      return { beatFired: false, beatIndex: whole };
    }

    // Visual-only fallback when muted/suspended/headless before user gesture
    this.beatAccum += (dt * this.bpm) / 60;
    const whole = Math.floor(this.beatAccum);
    if (whole > this.lastWholeBeat) {
      this.lastWholeBeat = whole;
      return { beatFired: true, beatIndex: whole };
    }
    return { beatFired: false, beatIndex: whole };
  }

  public judge(): BeatJudgment {
    const cfg = TEMPOS[this.tempo];
    const phase = this.getBeatPhase();
    const distBeats = Math.min(phase, 1 - phase);
    const distSec = distBeats * (60 / this.bpm);
    if (distSec <= cfg.perfectWindowSec) return 'PERFECT';
    if (distSec <= cfg.goodWindowSec) return 'GOOD';
    return 'OFF';
  }

  private playBeatArrangement(
    beatIndex: number,
    bossPhase: boolean,
    section: MusicSection,
    startTime: number,
  ): void {
    if (this.muted || this.paused || !this.ctx || !this.voiceGain || this.ctx.state !== 'running') return;
    const beatSec = 60 / this.bpm;
    const spec = TRACKS[this.tempo];

    const step16 = beatIndex % 16;
    const stepInBar = beatIndex % 4;
    const barIndex = Math.floor(step16 / 4);
    const isIntro = section === 'intro';
    const isBuild = section === 'build';
    const isRise = section === 'rise';
    const isOutro = section === 'outro';
    const useBoss = bossPhase || section === 'boss' || isOutro;
    const bassSeq = useBoss ? spec.bossBass : spec.bass;
    const leadSeq = useBoss ? spec.bossLead : spec.lead;
    const arpChords = useBoss ? spec.bossArpChords : spec.arpChords;
    const scale = useBoss ? spec.bossScale : spec.scale;

    const bassMidi = bassSeq[step16];
    const barRootMidi = bassSeq[barIndex * 4];
    const chord = arpChords[barIndex];

    // 1. Punchy 8-bit pitch-swept kick; intro leaves space, outro lands softly
    const kickLevel = this.tempo === 'chill' ? 0.48 : this.tempo === 'overdrive' ? 0.72 : 0.62;
    const isBreak =
      this.tempo === 'overdrive' &&
      !useBoss &&
      !isIntro &&
      !isBuild &&
      !isRise &&
      !isOutro &&
      stepInBar === 2;
    if (!isOutro && !isBreak && (!isIntro || stepInBar === 0 || stepInBar === 2)) {
      this.triggerChipKick(startTime, stepInBar === 0 ? kickLevel * 1.12 : kickLevel, useBoss ? 205 : 170);
    }
    if (useBoss && !isOutro && barIndex === 3 && stepInBar === 3) {
      this.triggerChipKick(startTime + beatSec * 0.5, kickLevel * 0.82, 190);
    }

    // 2. Retro LFSR noise snare on backbeats 2 & 4 (+ bar-4 turnaround fill)
    if (
      !isIntro &&
      !isOutro &&
      (stepInBar === 1 || stepInBar === 3 || (useBoss && this.tempo === 'overdrive' && stepInBar === 2))
    ) {
      this.triggerSnare(
        startTime,
        this.tempo === 'chill' ? 0.085 : useBoss ? 0.16 : 0.12,
        useBoss ? 2350 : 1850,
      );
    }
    if (
      !isIntro &&
      !isOutro &&
      barIndex === 3 &&
      stepInBar === 3 &&
      (useBoss || isRise || this.tempo === 'rush' || this.tempo === 'overdrive')
    ) {
      this.triggerSnare(startTime + beatSec * 0.25, 0.1, 2550);
      this.triggerSnare(startTime + beatSec * 0.5, 0.13, 2850);
      this.triggerSnare(startTime + beatSec * 0.75, 0.16, 3200);
    }

    // 3. Crisp chip hi-hat locked cleanly to subdivisions
    if (!isOutro) {
      const hatVol = isIntro
        ? 0.018
        : this.tempo === 'chill'
          ? 0.03
          : useBoss
            ? 0.068
            : 0.044;
      this.triggerHat(startTime + beatSec * 0.5, hatVol);
      if (!isIntro && (useBoss || isRise || isBuild || this.tempo === 'rush' || this.tempo === 'overdrive')) {
        this.triggerHat(startTime + beatSec * 0.25, hatVol * 0.42);
        this.triggerHat(startTime + beatSec * 0.75, hatVol * 0.42);
      }
    }

    // 4. NES triangle bassline (with locked octave/5th offbeat pulse)
    const bassVol = spec.bassVol * (isIntro ? 0.72 : 1);
    this.triggerChipBass(startTime, midiToHz(bassMidi), beatSec * (isOutro ? 0.8 : 0.46), bassVol);
    if (!isIntro && !isOutro && (useBoss || this.tempo !== 'chill' || isBuild || isRise)) {
      const altMidi = stepInBar % 2 === 0 ? bassMidi + 12 : barRootMidi + chord[2];
      this.triggerChipBass(startTime + beatSec * 0.5, midiToHz(altMidi), beatSec * 0.34, bassVol * 0.62);
    }

    // 5. Phase-aligned 8th/16th pseudo-chord arpeggio shimmer
    if (!isIntro && !isOutro) {
      const arpVol = (useBoss ? 0.028 : isRise ? 0.026 : 0.02) * ADDED_VOICE_VOLUME_BOOST;
      const arpStepCount = useBoss || isRise || this.tempo === 'overdrive' ? 4 : 2;
      for (let k = 0; k < arpStepCount; k++) {
        const chordIdx = arpStepCount === 4 ? k % chord.length : ((stepInBar % 2) * 2 + k) % chord.length;
        const arpFreq = midiToHz(barRootMidi + 24 + chord[chordIdx]);
        const t = startTime + (k / arpStepCount) * beatSec;
        this.triggerChipVoice(t, arpFreq, 'square', beatSec * (useBoss ? 0.15 : isRise ? 0.17 : 0.2), arpVol, 3000);
      }
    }

    // 6. Chiptune LEAD melody with in-key diatonic harmony
    const mA = leadSeq[step16 * 2];
    const mB = leadSeq[step16 * 2 + 1];
    const playLead = !isOutro || stepInBar % 2 === 0;
    const lVol = isOutro
      ? spec.leadVol * 0.85
      : useBoss
        ? spec.leadVol * 1.12
        : isIntro
          ? spec.leadVol * 0.72
          : isRise
            ? spec.leadVol * 1.05
            : spec.leadVol;
    const leadCutoff = isOutro ? 2400 : useBoss ? 3600 : 2750;
    const addHarmony =
      !isOutro &&
      (useBoss ||
        isRise ||
        (barIndex % 2 === 1 && (this.tempo !== 'chill' || isBuild)));

    if (playLead && mA > 0) {
      this.triggerChipVoice(startTime, midiToHz(mA), spec.leadWave, beatSec * (mB === 0 ? 0.7 : 0.43), lVol, leadCutoff);
      if (addHarmony) {
        const harm = diatonicHarmonyMidi(mA, scale, -2);
        this.triggerChipVoice(startTime, midiToHz(harm), spec.subLeadWave, beatSec * (mB === 0 ? 0.6 : 0.37), lVol * 0.42 * ADDED_VOICE_VOLUME_BOOST, 2100);
      }
    }
    if (playLead && mB > 0) {
      this.triggerChipVoice(startTime + beatSec * 0.5, midiToHz(mB), spec.leadWave, beatSec * 0.39, lVol * 0.92, leadCutoff);
      if (!isOutro && (useBoss || isRise)) {
        const harmB = diatonicHarmonyMidi(mB, scale, -2);
        this.triggerChipVoice(startTime + beatSec * 0.5, midiToHz(harmB), spec.subLeadWave, beatSec * 0.33, lVol * 0.38 * ADDED_VOICE_VOLUME_BOOST, 2100);
      }
    }
  }

  private triggerChipKick(time: number, vol: number, startFreq: number): void {
    if (!this.ctx || !this.voiceGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.095);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    osc.connect(gain).connect(this.voiceGain);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  private triggerSnare(time: number, vol: number, cutoff: number): void {
    if (!this.ctx || !this.voiceGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.Q.setValueAtTime(0.95, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
    src.connect(filter).connect(gain).connect(this.voiceGain);
    src.start(time);
    src.stop(time + 0.11);
  }

  private triggerHat(time: number, vol: number): void {
    if (!this.ctx || !this.voiceGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7200, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
    src.connect(filter).connect(gain).connect(this.voiceGain);
    src.start(time);
    src.stop(time + 0.045);
  }

  private triggerChipBass(time: number, freq: number, duration: number, vol: number): void {
    if (!this.ctx || !this.voiceGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.setValueAtTime(vol * 0.85, time + duration * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(gain).connect(this.voiceGain);
    osc.start(time);
    osc.stop(time + duration + 0.015);
  }

  private triggerChipVoice(
    time: number,
    freq: number,
    type: OscillatorType,
    duration: number,
    vol: number,
    cutoff: number,
  ): void {
    if (!this.ctx || !this.voiceGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.setValueAtTime(vol * 0.72, time + duration * 0.6);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(filter).connect(gain).connect(this.voiceGain);
    osc.start(time);
    osc.stop(time + duration + 0.015);
  }

  public playCountdownTick(step: number): void {
    if (this.muted || this.paused || !this.ctx || !this.voiceGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freq = step <= 0 ? 1046.5 : step === 1 ? 783.99 : 587.33;
    const dur = step <= 0 ? 0.13 : 0.075;
    const vol = step <= 0 ? 0.08 : 0.085;
    this.triggerHat(now, 0.045);
    this.triggerChipVoice(now, freq, 'square', dur, vol, 3600);
  }

  public playBossDrop(): void {
    if (this.muted || this.paused || !this.ctx || !this.voiceGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [0, 0.16, 0.32].forEach((offset, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 520 : 410, now + offset);
      osc.frequency.exponentialRampToValueAtTime(i % 2 === 0 ? 180 : 120, now + offset + 0.15);
      gain.gain.setValueAtTime(0.13, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);
      osc.connect(gain).connect(this.voiceGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.16);
    });
  }

  public playPulse(judgment: BeatJudgment): void {
    if (this.muted || this.paused || !this.ctx || !this.voiceGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (judgment === 'PERFECT') {
      [659.25, 880, 1318.5].forEach((freq, i) => {
        this.triggerChipVoice(now + i * 0.025, freq, 'square', 0.11, 0.085, 4400);
      });
    } else if (judgment === 'GOOD') {
      this.triggerChipVoice(now, 523.25, 'square', 0.09, 0.075, 3200);
      this.triggerChipVoice(now + 0.03, 659.25, 'square', 0.08, 0.055, 3200);
    } else {
      this.triggerChipVoice(now, 185, 'sawtooth', 0.075, 0.05, 1100);
    }
  }

  public playPickup(): void {
    if (this.muted || this.paused || !this.ctx || !this.voiceGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      this.triggerChipVoice(now + i * 0.036, freq, 'square', 0.12, 0.08, 4200);
    });
  }

  public playHit(): void {
    if (this.muted || this.paused || !this.ctx || !this.voiceGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.triggerSnare(now, 0.22, 900);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.19);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain).connect(this.voiceGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playFinish(cleared: boolean): void {
    if (this.muted || this.paused || !this.ctx || !this.voiceGain || this.ctx.state !== 'running') return;
    const spec = TRACKS[this.tempo];
    const notes = cleared
      ? spec.finish.map(midiToHz)
      : [440, 392, 349.23, 293.66, 220];
    const now = this.ctx.currentTime;
    notes.forEach((freq, i) => {
      this.triggerChipVoice(now + i * 0.085, freq, 'square', 0.24, 0.09, 3600);
    });
  }
}
