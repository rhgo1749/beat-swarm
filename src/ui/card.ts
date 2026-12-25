import QRCode from 'qrcode';
import { TEMPO_ORDER, TEMPOS } from '../game/constants';
import type { LeaderboardEntry, RunSummary, TempoId } from '../game/types';
import { detectNameScript, type NameScript } from '../ranking/store';

const renderGenerations = new WeakMap<HTMLCanvasElement, number>();

function getNameFontSpec(script: NameScript): { font: string; primaryFamily: string; size: number } {
  switch (script) {
    case 'ko':
      return {
        font: '700 24px "Galmuri11", "Press Start 2P", monospace',
        primaryFamily: 'Galmuri11',
        size: 24,
      };
    case 'ja':
      return {
        font: '400 26px "DotGothic16", "Fusion Pixel 12px Proportional TC", monospace',
        primaryFamily: 'DotGothic16',
        size: 26,
      };
    case 'zh':
      return {
        font: '400 26px "Fusion Pixel 12px Proportional SC", "Fusion Pixel 12px Proportional TC", "DotGothic16", monospace',
        primaryFamily: 'Fusion Pixel 12px Proportional SC',
        size: 26,
      };
    default:
      return {
        font: '400 20px "Press Start 2P", "Galmuri11", monospace',
        primaryFamily: 'Press Start 2P',
        size: 20,
      };
  }
}

interface CardTheme {
  bands: string[];
  grid: string;
  boxBg: string;
  boxBorder: string;
  stars: string[];
}

const CARD_THEMES: Record<TempoId, CardTheme> = {
  chill: {
    bands: ['#031114', '#062023', '#093033', '#0d3d40', '#093033', '#062023', '#031114'],
    grid: 'rgba(52, 211, 153, 0.13)',
    boxBg: '#061c1f',
    boxBorder: '#1d7a64',
    stars: ['#6ee7b7', '#99f6e4', '#ecfdf5'],
  },
  groove: {
    bands: ['#040914', '#061124', '#091a36', '#0c2246', '#091a36', '#061124', '#040914'],
    grid: 'rgba(56, 189, 248, 0.12)',
    boxBg: '#071328',
    boxBorder: '#2f6599',
    stars: ['#7dd3fc', '#fde047', '#f1f5f9'],
  },
  rush: {
    bands: ['#140804', '#240f06', '#331608', '#421d0b', '#331608', '#240f06', '#140804'],
    grid: 'rgba(251, 146, 60, 0.13)',
    boxBg: '#1c0d07',
    boxBorder: '#9a5418',
    stars: ['#fdba74', '#facc15', '#fff7ed'],
  },
  overdrive: {
    bands: ['#09020c', '#180519', '#290720', '#3a0823', '#290720', '#180519', '#09020c'],
    grid: 'rgba(251, 113, 133, 0.14)',
    boxBg: '#1a0616',
    boxBorder: '#9f2a4b',
    stars: ['#fda4af', '#d8b4fe', '#fff1f2'],
  },
};

function drawPixelDisc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, px: number, color: string): void {
  ctx.fillStyle = color;
  for (let y = -r; y <= r; y += px) {
    for (let x = -r; x <= r; x += px) {
      if (x * x + y * y <= r * r) {
        ctx.fillRect(Math.round((cx + x) / px) * px, Math.round((cy + y) / px) * px, px, px);
      }
    }
  }
}

function drawPixelRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tilt: number,
  px: number,
  color: string,
  start: number,
  end: number,
): void {
  ctx.fillStyle = color;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  for (let i = 0; i <= 36; i++) {
    const a = start + (i / 36) * (end - start);
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    const wx = cx + lx * cosT - ly * sinT;
    const wy = cy + lx * sinT + ly * cosT;
    ctx.fillRect(Math.round(wx / px) * px, Math.round(wy / px) * px, px, px);
  }
}

function drawCardEmblem(ctx: CanvasRenderingContext2D, tempo: TempoId): void {
  const cx = 538;
  const cy = 92;
  ctx.save();
  ctx.globalAlpha = 0.9;
  if (tempo === 'chill') {
    drawPixelRing(ctx, cx, cy, 52, 12, -0.32, 4, 'rgba(110,231,183,0.55)', Math.PI, Math.PI * 2);
    drawPixelDisc(ctx, cx, cy, 28, 4, '#0f766e');
    drawPixelDisc(ctx, cx - 4, cy - 4, 20, 4, '#2dd4bf');
    drawPixelDisc(ctx, cx - 8, cy - 8, 10, 4, '#99f6e4');
    drawPixelRing(ctx, cx, cy, 52, 12, -0.32, 4, 'rgba(167,243,208,0.85)', 0, Math.PI);
  } else if (tempo === 'groove') {
    drawPixelDisc(ctx, cx, cy, 30, 4, '#0284c7');
    drawPixelDisc(ctx, cx - 4, cy - 4, 22, 4, '#38bdf8');
    drawPixelDisc(ctx, cx - 10, cy - 10, 10, 4, '#bae6fd');
    drawPixelDisc(ctx, cx + 40, cy - 20, 8, 4, '#facc15');
  } else if (tempo === 'rush') {
    drawPixelDisc(ctx, cx, cy, 36, 4, 'rgba(251,146,60,0.45)');
    drawPixelDisc(ctx, cx, cy, 28, 4, '#ea580c');
    drawPixelDisc(ctx, cx, cy, 20, 4, '#facc15');
    drawPixelDisc(ctx, cx + 2, cy - 2, 14, 4, '#140804');
  } else {
    drawPixelRing(ctx, cx, cy, 56, 13, -0.35, 4, '#fb7185', 0, Math.PI * 2);
    drawPixelRing(ctx, cx, cy, 42, 9, -0.35, 4, '#facc15', 0, Math.PI * 2);
    drawPixelDisc(ctx, cx, cy, 22, 4, '#4c0519');
    drawPixelDisc(ctx, cx, cy, 16, 4, '#09020c');
  }
  ctx.restore();
}

/**
 * Generates a shareable PNG score card on Canvas with difficulty-specific theme
 * and a locally generated QR code.
 */
export async function renderAchievementCard(
  canvas: HTMLCanvasElement,
  summary: RunSummary,
  callsign: string,
  rank: number,
  savedEntry?: LeaderboardEntry,
): Promise<void> {
  const generation = (renderGenerations.get(canvas) ?? 0) + 1;
  renderGenerations.set(canvas, generation);
  const isCurrent = () => renderGenerations.get(canvas) === generation;

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback monospace if font readiness check fails
    }
  }
  if (!isCurrent()) return;

  const cleanName = Array.from(callsign.trim() || 'PLAYER')
    .slice(0, 12)
    .join('')
    .replace(/[a-z]/g, (ch) => ch.toUpperCase());
  const nameSpec = getNameFontSpec(detectNameScript(cleanName));
  if (document.fonts?.load) {
    try {
      await document.fonts.load(nameSpec.font, cleanName);
    } catch {
      // Fall back to loaded stack if browser rejects load descriptor
    }
  }
  if (!isCurrent()) return;

  const width = 640;
  const height = 360;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const tempoCfg = TEMPOS[summary.tempo];
  const theme = CARD_THEMES[summary.tempo];
  const level = TEMPO_ORDER.indexOf(summary.tempo) + 1;

  // Stepped 8-bit sky bands matching the selected tempo
  const bandH = height / theme.bands.length;
  theme.bands.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, Math.floor(i * bandH), width, Math.ceil(bandH) + 1);
  });

  // Subtle retro pixel grid
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Pixel star flecks
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = theme.stars[i % theme.stars.length];
    ctx.globalAlpha = 0.35 + (i % 3) * 0.2;
    ctx.fillRect((i * 89 + 23) % (width - 20) + 10, (i * 53 + 17) % (height - 20) + 10, 3, 3);
  }
  ctx.globalAlpha = 1;

  // Star-system emblem for this difficulty
  drawCardEmblem(ctx, summary.tempo);

  // Sharp double arcade cabinet bezel
  ctx.strokeStyle = rank === 1 ? '#facc15' : tempoCfg.accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, width - 36, height - 36);

  // Pixel corner caps
  ctx.fillStyle = rank === 1 ? '#facc15' : tempoCfg.accent;
  const corners = [
    [6, 6],
    [width - 18, 6],
    [6, height - 18],
    [width - 18, height - 18],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx, cy, 12, 12);
  }

  // Header + difficulty level pips
  ctx.fillStyle = tempoCfg.accent;
  ctx.font = '700 13px "Silkscreen", monospace';
  ctx.fillText(`BEAT SWARM · ${tempoCfg.label}`, 34, 48);

  const pipsStartX = 274;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i < level ? tempoCfg.accent : 'rgba(148, 163, 184, 0.28)';
    ctx.fillRect(pipsStartX + i * 14, 37, 10, 10);
  }
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 11px "Silkscreen", monospace';
  ctx.fillText(`${tempoCfg.tagline} ×${tempoCfg.scoreMult}`, pipsStartX + 64, 47);

  // Rank badge
  const rankLabel = rank > 0 ? `RANK #${rank}` : 'UNRANKED';
  ctx.fillStyle = rank === 1 ? '#facc15' : tempoCfg.accent;
  ctx.fillRect(34, 64, 148, 30);
  ctx.fillStyle = '#040914';
  ctx.font = '400 12px "Press Start 2P", monospace';
  ctx.fillText(rankLabel, 46, 85);

  // Outcome tag
  ctx.fillStyle = summary.cleared ? '#34d399' : '#fb7185';
  ctx.font = '700 13px "Silkscreen", monospace';
  ctx.fillText(summary.cleared ? 'CLEAR' : `${summary.survivedSec.toFixed(0)}S`, 196, 84);

  // Player name with script-matched 8-bit bitmap font (EN / KO / JA / ZH)
  ctx.fillStyle = '#f8fafc';
  let nameFontSize = nameSpec.size;
  ctx.font = nameSpec.font;
  while (nameFontSize > 14 && ctx.measureText(cleanName).width > 395) {
    nameFontSize -= 2;
    ctx.font = nameSpec.font.replace(/\d+px/, `${nameFontSize}px`);
  }
  ctx.fillText(cleanName, 34, 134);

  // Score with hard pixel drop shadow
  const scoreText = summary.score.toLocaleString('en-US');
  ctx.font = '400 36px "Press Start 2P", monospace';
  ctx.fillStyle = '#02050c';
  ctx.fillText(scoreText, 38, 198);
  ctx.fillStyle = '#facc15';
  ctx.fillText(scoreText, 34, 194);

  // Stats row
  const stats = [
    ['BEAT', `${summary.onBeatPct}%`],
    ['COMBO', `${summary.maxCombo}`],
    ['KILLS', `${summary.kills}`],
  ];
  stats.forEach(([label, val], i) => {
    const x = 34 + i * 136;
    ctx.fillStyle = theme.boxBg;
    ctx.fillRect(x, 224, 124, 72);
    ctx.strokeStyle = theme.boxBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, 224, 124, 72);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 11px "Silkscreen", monospace';
    ctx.fillText(label, x + 12, 248);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '400 18px "Press Start 2P", monospace';
    ctx.fillText(val, x + 12, 282);
  });

  // Footer: BPM + date (no implementation/marketing text)
  const dateStr = savedEntry?.dateKey ?? new Date(summary.timestamp).toISOString().slice(0, 10);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 11px "Silkscreen", monospace';
  ctx.fillText(`${tempoCfg.baseBpm}→${tempoCfg.bossBpm} BPM · ${dateStr}`, 34, 326);

  // Local QR code payload
  const qrPayload = [
    'BEAT-SWARM',
    `MODE:${tempoCfg.label}`,
    `PLAYER:${cleanName}`,
    `RANK:${rank}`,
    `SCORE:${summary.score}`,
    `BEAT:${summary.onBeatPct}%`,
    `COMBO:${summary.maxCombo}`,
    `KILLS:${summary.kills}`,
    `DATE:${dateStr}`,
  ].join('|');

  try {
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, qrPayload, {
      width: 128,
      margin: 1,
      color: { dark: '#040914', light: '#f8fafc' },
    });
    if (!isCurrent()) return;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(468, 174, 140, 140);
    ctx.drawImage(qrCanvas, 474, 180, 128, 128);
    ctx.strokeStyle = tempoCfg.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(468, 174, 140, 140);
  } catch {
    // Skip QR only if canvas generation fails in unusual environments
  }
}

export function downloadCardPng(canvas: HTMLCanvasElement, callsign: string): void {
  const link = document.createElement('a');
  const safeName = callsign.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'player';
  link.download = `beat-swarm-${safeName}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
