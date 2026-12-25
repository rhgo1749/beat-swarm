import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/silkscreen/latin-400.css';
import '@fontsource/silkscreen/latin-700.css';
import '@fontsource/galmuri11/400.css';
import '@fontsource/galmuri11/700.css';
import '@fontsource/dotgothic16/400.css';
import '@fontsource/fusion-pixel-12px-proportional-sc/400.css';
import '@fontsource/fusion-pixel-12px-proportional-tc/400.css';
import './styles.css';
import { MAX_LEADERBOARD_ENTRIES_PER_TEMPO, TEMPO_ORDER, TEMPOS } from './game/constants';
import { BeatSwarmEngine } from './game/engine';
import type { CoreKind, HudSnapshot, LeaderboardEntry, RunSummary, TempoId } from './game/types';
import {
  BoothRankingStore,
  detectNameScript,
  isValidTempo,
  loadPreferredTempo,
  savePreferredTempo,
  suggestCallsign,
} from './ranking/store';
import { mountBoardView } from './ui/boardView';
import { downloadCardPng, renderAchievementCard } from './ui/card';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatStat(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('en-US') : '—';
}

function renderRankRows(
  container: HTMLElement,
  entries: LeaderboardEntry[],
  highlightId?: string,
  fillEmpty = false,
): void {
  const header = `
    <div class="rank-row rank-head">
      <span>#</span>
      <span>NAME</span>
      <span style="text-align:right">BEAT</span>
      <span style="text-align:right">SCORE</span>
    </div>
  `;
  const rows: string[] = [];
  const limit = 5;
  for (let idx = 0; idx < limit; idx++) {
    const e = entries[idx];
    if (!e) {
      if (!fillEmpty) break;
      rows.push(`
        <div class="rank-row empty-slot">
          <span class="rank-num">#${idx + 1}</span>
          <span class="rank-name">—</span>
          <span class="rank-meta" style="text-align:right">—</span>
          <span class="rank-score" style="text-align:right">—</span>
        </div>
      `);
      continue;
    }
    const classes = ['rank-row'];
    if (idx === 0) classes.push('top1');
    if (highlightId && e.id === highlightId) classes.push('highlight');
    const botTag = e.isBot ? `<span class="rank-tag">BOT</span>` : '';
    const callsign = typeof e.callsign === 'string' ? e.callsign : '—';
    const script = detectNameScript(callsign);
    rows.push(`
      <div class="${classes.join(' ')}">
        <span class="rank-num">#${idx + 1}</span>
        <span class="rank-name"><span class="rank-callsign" data-script="${script}">${escapeHtml(callsign)}</span>${botTag}</span>
        <span class="rank-meta" style="text-align:right">${formatStat(e.onBeatPct)}%</span>
        <span class="rank-score" style="text-align:right">${formatStat(e.score)}</span>
      </div>
    `);
  }
  container.innerHTML = header + rows.join('');
}

function mountGameView(root: HTMLElement, store: BoothRankingStore): void {
  let selectedTempo: TempoId = loadPreferredTempo();
  let latestSummary: RunSummary | null = null;
  let savedEntry: LeaderboardEntry | undefined;
  let savedRank = 0;

  const tempoButtonsHtml = TEMPO_ORDER.map((id, idx) => {
    const t = TEMPOS[id];
    const active = id === selectedTempo ? 'active' : '';
    const pips = Array.from({ length: 4 }, (_, i) =>
      `<span class="diff-pip ${i <= idx ? 'on' : ''}"></span>`,
    ).join('');
    return `
      <button class="tempo-pill ${active}" data-tempo="${id}" type="button" style="--accent:${t.accent}">
        <span class="tempo-head">
          <span class="tempo-name">${t.label}</span>
          <span class="diff-pips" aria-hidden="true">${pips}</span>
        </span>
        <span class="tempo-bpm">${t.baseBpm}→${t.bossBpm} BPM</span>
        <span class="tempo-sub">${t.tagline} · ×${t.scoreMult}</span>
      </button>
    `;
  }).join('');

  root.innerHTML = `
    <div class="game-shell">
      <canvas class="game-canvas" id="game-canvas"></canvas>

      <div class="hud-top">
        <div class="hud-cluster">
          <div class="hud-pill">
            <span class="hud-label">Score</span>
            <span class="hud-val gold" id="hud-score">0</span>
          </div>
          <div class="hud-pill">
            <span class="hud-label">Combo</span>
            <span class="hud-val sky" id="hud-combo">0</span>
          </div>
          <div class="hud-pill">
            <span class="hud-label">Kills</span>
            <span class="hud-val" id="hud-kills">0</span>
          </div>
        </div>
      </div>

      <div class="hud-actions global-actions">
        <button class="icon-btn" id="btn-mute" type="button">SOUND ON</button>
        <a class="icon-btn" id="btn-board-link" href="?mode=board&tempo=${selectedTempo}" target="_blank" rel="noopener">BOARD</a>
        <button class="icon-btn" id="btn-fullscreen" type="button">FULLSCREEN</button>
      </div>

      <div class="hud-center">
        <div class="timer-badge" id="hud-timer">1:30</div>
        <div class="phase-tag" id="hud-phase">GROOVE • WARM-UP • 128 BPM</div>
      </div>

      <div class="hud-bottom">
        <div class="hp-wrap" id="hud-hp" aria-label="Shield HP"></div>
        <div class="beat-strip beat-strip-bottom" aria-hidden="true">
          <div class="beat-center-zone"></div>
          <div class="beat-pip beat-pip-next" id="beat-pip-left-next" style="left:6%"></div>
          <div class="beat-pip" id="beat-pip-left" style="left:28%"></div>
          <div class="beat-pip" id="beat-pip-right" style="left:72%"></div>
          <div class="beat-pip beat-pip-next" id="beat-pip-right-next" style="left:94%"></div>
        </div>
        <div class="upgrade-strip" id="hud-upgrades"></div>
      </div>

      <div class="countdown-overlay hidden" id="countdown-overlay" aria-live="assertive" aria-atomic="true">
        <div class="countdown-card">
          <span class="countdown-kicker">GET READY</span>
          <span class="countdown-value" id="countdown-value">3</span>
        </div>
      </div>

      <div class="orientation-gate hidden" id="orientation-gate" role="dialog" aria-modal="true" aria-labelledby="orientation-title">
        <div class="orientation-card">
          <span class="orientation-kicker">LANDSCAPE REQUIRED</span>
          <strong id="orientation-title">ROTATE TO LANDSCAPE</strong>
          <p>Mobile gameplay runs in landscape. Rotate your device to continue.</p>
          <button class="btn-primary orientation-button" id="btn-orientation" type="button">LANDSCAPE MODE</button>
        </div>
      </div>

      <!-- Title Overlay -->
      <div class="overlay" id="overlay-title">
        <div class="card">
          <div class="title-grid">
            <div>
              <h1 class="game-title">BEAT <span class="title-accent">SWARM</span></h1>
              <p class="subtitle">
                Dash on the beat. Slash through the swarm.
              </p>

              <div class="tempo-grid" id="tempo-selector">
                ${tempoButtonsHtml}
              </div>

              <div class="control-row">
                <span class="key-badge"><kbd>AIM</kbd> Cursor</span>
                <span class="key-badge"><kbd>CLICK / TAP</kbd> Dash</span>
                <span class="key-badge"><kbd>3 SHIELD</kbd> 90s</span>
              </div>
              <div class="cta-row">
                <button class="btn-primary" id="btn-play" type="button">PLAY ${TEMPOS[selectedTempo].label}</button>
                <button class="btn-secondary" id="btn-help" type="button">HELP</button>
              </div>
            </div>

            <div class="mini-board">
              <div class="mini-board-head">
                <span class="mini-board-title" id="title-board-heading">${TEMPOS[selectedTempo].label} TOP 5</span>
                <a class="rank-meta" id="btn-full-board" href="?mode=board&tempo=${selectedTempo}" target="_blank" rel="noopener" style="text-decoration:none">BOARD ↗</a>
              </div>
              <div class="rank-list" id="title-rank-list"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Finish Overlay -->
      <div class="overlay hidden" id="overlay-finish">
        <div class="card">
          <div class="finish-grid">
            <div>
              <span class="finish-banner" id="finish-banner">DONE</span>
              <div class="finish-score" id="finish-score">0</div>
              <div class="stat-grid">
                <div class="stat-box"><div class="k">Rank</div><div class="v" id="stat-rank">#1</div></div>
                <div class="stat-box"><div class="k">Beat</div><div class="v" id="stat-beat">0%</div></div>
                <div class="stat-box"><div class="k">Combo</div><div class="v" id="stat-combo">0</div></div>
                <div class="stat-box"><div class="k">Kills</div><div class="v" id="stat-kills">0</div></div>
              </div>

              <form class="name-form" id="save-form">
                <label class="name-label" for="callsign-input">NAME</label>
                <div class="name-input-row">
                  <div class="name-input-wrap" id="name-input-wrap">
                    <span class="name-prompt" id="name-prompt" aria-hidden="true">&gt;</span>
                    <input
                      class="name-input"
                      id="callsign-input"
                      type="text"
                      maxlength="12"
                      placeholder="TYPE NAME..."
                      autocomplete="off"
                      spellcheck="false"
                    />
                  </div>
                  <button class="btn-primary btn-gold name-save-btn" id="btn-save" type="submit">SAVE</button>
                </div>
              </form>

              <div class="mini-board" style="margin-bottom:14px">
                <div class="mini-board-head">
                  <span class="mini-board-title" id="finish-board-heading">TOP 5</span>
                </div>
                <div class="rank-list" id="finish-rank-list"></div>
              </div>

              <div class="cta-row">
                <button class="btn-primary" id="btn-replay" type="button">PLAY AGAIN</button>
                <button class="btn-secondary" id="btn-change-tempo" type="button">TRACKS</button>
                <a class="btn-secondary" id="btn-finish-board" href="?mode=board&tempo=${selectedTempo}" target="_blank" rel="noopener">BOARD ↗</a>
              </div>
            </div>

            <div class="card-preview">
              <div class="mini-board-title" style="align-self:flex-start">SCORE CARD</div>
              <canvas id="receipt-canvas" width="640" height="360"></canvas>
              <button class="btn-secondary" id="btn-download-card" type="button" style="width:100%;justify-content:center">
                ↓ SAVE PNG
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Help Overlay -->
      <div class="overlay hidden" id="overlay-help" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <div class="card help-card">
          <div class="mini-board-head">
            <span class="mini-board-title" id="help-title">HELP · SCORE &amp; POWER-UPS</span>
            <button class="btn-secondary help-close" id="btn-help-close" type="button">CLOSE</button>
          </div>
          <div class="help-content">
            <section>
              <h2>SCORE</h2>
              <ul>
                <li>Enemy kill: base score × combo multiplier. PERFECT dash kills are 1.25×.</li>
                <li>Gems: normal 35 / boss 1200 points, with combo multiplier. Collect them to gain.</li>
                <li>Dash: PERFECT 45 / GOOD 20 points, with combo and track multipliers.</li>
                <li>Power-up core: flat 300 points. Clear bonus: 1500 × track multiplier.</li>
              </ul>
              <p>Combo multipliers: 2× at 8, 3× at 18, 4× at 30. Track multipliers: CHILL 0.85, GROOVE 1, RUSH 1.35, OVERDRIVE 1.8.</p>
            </section>
            <section>
              <h2>POWER-UPS</h2>
              <ul>
                <li><strong>ORBIT</strong>: Level 1 by default. Attacks enemies, blocks enemy bullets, and defends against orange rusher lunges. Up to level 5 with cores; more blades and a larger rotation radius.</li>
                <li><strong>BOLT</strong>: Level 1 by default. Attacks the nearest enemy every beat. Cores increase shot count and damage, up to level 5.</li>
                <li><strong>WAVE</strong>: Level 1 by default. Expands dash trajectory and landing area, up to level 5.</li>
                <li><strong>SHIELD</strong>: Restores 1 HP, up to 3 HP.</li>
                <li><strong>SURGE</strong>: 8 seconds of overdrive. The core is consumed; collecting another resets the remaining time to 8 seconds.</li>
              </ul>
            </section>
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = root.querySelector<HTMLCanvasElement>('#game-canvas')!;
  const hudScore = root.querySelector<HTMLElement>('#hud-score')!;
  const hudCombo = root.querySelector<HTMLElement>('#hud-combo')!;
  const hudKills = root.querySelector<HTMLElement>('#hud-kills')!;
  const hudTimer = root.querySelector<HTMLElement>('#hud-timer')!;
  const hudPhase = root.querySelector<HTMLElement>('#hud-phase')!;
  const hudHp = root.querySelector<HTMLElement>('#hud-hp')!;
  const hudUpgrades = root.querySelector<HTMLElement>('#hud-upgrades')!;
  const countdownOverlay = root.querySelector<HTMLElement>('#countdown-overlay')!;
  const countdownValue = root.querySelector<HTMLElement>('#countdown-value')!;
  const orientationGate = root.querySelector<HTMLElement>('#orientation-gate')!;
  const btnOrientation = root.querySelector<HTMLButtonElement>('#btn-orientation')!;
  const beatLeft = root.querySelector<HTMLElement>('#beat-pip-left')!;
  const beatRight = root.querySelector<HTMLElement>('#beat-pip-right')!;
  const beatLeftNext = root.querySelector<HTMLElement>('#beat-pip-left-next')!;
  const beatRightNext = root.querySelector<HTMLElement>('#beat-pip-right-next')!;
  const btnMute = root.querySelector<HTMLButtonElement>('#btn-mute')!;
  const btnFullscreen = root.querySelector<HTMLButtonElement>('#btn-fullscreen')!;
  const btnPlay = root.querySelector<HTMLButtonElement>('#btn-play')!;
  const btnBoardLink = root.querySelector<HTMLAnchorElement>('#btn-board-link')!;
  const btnFullBoard = root.querySelector<HTMLAnchorElement>('#btn-full-board')!;
  const btnFinishBoard = root.querySelector<HTMLAnchorElement>('#btn-finish-board')!;

  const overlayTitle = root.querySelector<HTMLElement>('#overlay-title')!;
  const overlayFinish = root.querySelector<HTMLElement>('#overlay-finish')!;
  const overlayHelp = root.querySelector<HTMLElement>('#overlay-help')!;
  const btnHelp = root.querySelector<HTMLButtonElement>('#btn-help')!;
  const btnHelpClose = root.querySelector<HTMLButtonElement>('#btn-help-close')!;
  const titleRankList = root.querySelector<HTMLElement>('#title-rank-list')!;
  const titleBoardHeading = root.querySelector<HTMLElement>('#title-board-heading')!;
  const finishBoardHeading = root.querySelector<HTMLElement>('#finish-board-heading')!;
  const finishRankList = root.querySelector<HTMLElement>('#finish-rank-list')!;
  const finishBanner = root.querySelector<HTMLElement>('#finish-banner')!;
  const finishScore = root.querySelector<HTMLElement>('#finish-score')!;
  const statRank = root.querySelector<HTMLElement>('#stat-rank')!;
  const statBeat = root.querySelector<HTMLElement>('#stat-beat')!;
  const statCombo = root.querySelector<HTMLElement>('#stat-combo')!;
  const statKills = root.querySelector<HTMLElement>('#stat-kills')!;
  const saveForm = root.querySelector<HTMLFormElement>('#save-form')!;
  const nameInputWrap = root.querySelector<HTMLElement>('#name-input-wrap')!;
  const namePrompt = root.querySelector<HTMLElement>('#name-prompt')!;
  const callsignInput = root.querySelector<HTMLInputElement>('#callsign-input')!;
  const btnSave = root.querySelector<HTMLButtonElement>('#btn-save')!;
  const receiptCanvas = root.querySelector<HTMLCanvasElement>('#receipt-canvas')!;
  const tempoButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.tempo-pill'));

  const syncTempoLinks = () => {
    const href = `?mode=board&tempo=${selectedTempo}`;
    btnBoardLink.href = href;
    btnFullBoard.href = href;
    btnFinishBoard.href = href;
  };

  const syncInputScript = () => {
    callsignInput.dataset.script = detectNameScript(callsignInput.value);
  };

  const refreshTitleBoard = () => {
    const cfg = TEMPOS[selectedTempo];
    titleBoardHeading.textContent = `${cfg.label} TOP 5`;
    titleBoardHeading.style.color = cfg.accent;
    renderRankRows(titleRankList, store.loadToday(selectedTempo), undefined, true);
  };

  const applyHud = (snap: HudSnapshot) => {
    const cfg = TEMPOS[snap.tempo];
    let countdownLabel: string | null = null;
    if (snap.mode === 'countdown' && (snap.countdownBeats ?? 0) > 0) {
      countdownLabel = String(Math.ceil(snap.countdownBeats ?? 0));
    } else if (snap.mode === 'playing' && (snap.goSec ?? 0) > 0) {
      countdownLabel = 'GO!';
    }
    if (countdownLabel) {
      countdownValue.textContent = countdownLabel;
      countdownOverlay.dataset.state = countdownLabel === 'GO!' ? 'go' : 'count';
      countdownOverlay.classList.remove('hidden');
    } else {
      countdownOverlay.classList.add('hidden');
    }
    hudScore.textContent = snap.score.toLocaleString('en-US');
    hudCombo.textContent = snap.combo > 0 ? `${snap.combo} (×${snap.multiplier})` : '0';
    hudKills.textContent = String(snap.kills);
    hudTimer.textContent = formatClock(snap.remainingSec);

    const isFever = snap.phase === 'FEVER BOSS';
    hudTimer.classList.toggle('fever', isFever);
    hudPhase.classList.toggle('fever', isFever);
    hudPhase.textContent = `${cfg.label} • ${snap.phase} • ${snap.bpm} BPM`;

    // 2-beat lookahead scrolling pips: half travel speed while still hitting center on every beat
    const p = snap.beatPhase;
    const nearDist = ((1 - p) / 2) * 44;
    const farDist = ((2 - p) / 2) * 44;
    const nearAlpha = (0.76 + p * 0.24).toFixed(3);
    const farAlpha = (0.38 + p * 0.38).toFixed(3);
    beatLeft.style.left = `${50 - nearDist}%`;
    beatRight.style.left = `${50 + nearDist}%`;
    beatLeft.style.opacity = nearAlpha;
    beatRight.style.opacity = nearAlpha;
    beatLeft.classList.toggle('is-hot', nearDist <= 4.5);
    beatRight.classList.toggle('is-hot', nearDist <= 4.5);

    beatLeftNext.style.left = `${50 - farDist}%`;
    beatRightNext.style.left = `${50 + farDist}%`;
    beatLeftNext.style.opacity = farAlpha;
    beatRightNext.style.opacity = farAlpha;

    hudHp.innerHTML =
      `<span class="hud-label" style="margin-right:4px">SHIELD</span>` +
      Array.from({ length: snap.maxHp }, (_, i) =>
        `<span class="hp-pip ${i < snap.hp ? 'filled' : ''}"></span>`,
      ).join('');

    const chips: { kind: CoreKind; text: string }[] = [];
    if (snap.orbitLevel > 1) chips.push({ kind: 'ORBIT', text: `ORBIT L${snap.orbitLevel}` });
    if (snap.boltLevel > 1) chips.push({ kind: 'BOLT', text: `BOLT L${snap.boltLevel}` });
    if (snap.waveLevel > 1) chips.push({ kind: 'WAVE', text: `WAVE L${snap.waveLevel}` });
    if (snap.surgeSec > 0) chips.push({ kind: 'SURGE', text: `SURGE ${snap.surgeSec.toFixed(1)}S` });
    hudUpgrades.innerHTML = chips
      .map((c) => `<span class="upgrade-chip" data-core="${c.kind}">${c.text}</span>`)
      .join('');

    btnMute.textContent = snap.muted ? 'MUTED' : 'SOUND ON';
  };

  const engine = new BeatSwarmEngine(canvas, {
    onHud: applyHud,
    onLiveBroadcast: (snap) => {
      try {
        store.broadcastLive({
          active: snap.mode === 'playing',
          tempo: snap.tempo,
          score: snap.score,
          combo: snap.combo,
          kills: snap.kills,
          remainingSec: snap.remainingSec,
          phase: snap.phase,
          bpm: snap.bpm,
          hp: snap.hp,
          maxHp: snap.maxHp,
        });
      } catch {
        // A failed booth channel must not interrupt the game loop.
      }
    },
    onFinish: (summary) => {
      latestSummary = summary;
      savedEntry = undefined;
      savedRank = store.previewRank(summary.tempo, summary.score);
      const cfg = TEMPOS[summary.tempo];

      overlayFinish.classList.remove('hidden');
      finishScore.textContent = summary.score.toLocaleString('en-US');
      statRank.textContent = `#${savedRank}`;
      statBeat.textContent = `${summary.onBeatPct}%`;
      statCombo.textContent = String(summary.maxCombo);
      statKills.textContent = String(summary.kills);
      finishBoardHeading.textContent = `${cfg.label} TOP 5`;
      finishBoardHeading.style.color = cfg.accent;

      finishBanner.className = 'finish-banner';
      if (savedRank === 1) {
        finishBanner.classList.add('record');
        finishBanner.textContent = `NEW #1 · ${cfg.label}`;
      } else if (summary.cleared) {
        finishBanner.textContent = `${cfg.label} CLEAR`;
      } else {
        finishBanner.classList.add('ko');
        finishBanner.textContent = `${cfg.label} · ${summary.survivedSec.toFixed(0)}S`;
      }

      const defaultTag = suggestCallsign();
      callsignInput.disabled = false;
      callsignInput.value = defaultTag;
      nameInputWrap.classList.remove('is-saved');
      namePrompt.textContent = '>';
      syncInputScript();
      btnSave.disabled = false;
      btnSave.textContent = 'SAVE';
      renderRankRows(finishRankList, store.loadAll(summary.tempo), undefined, true);
      void renderAchievementCard(receiptCanvas, summary, defaultTag, savedRank);
      window.setTimeout(() => callsignInput.select(), 60);
    },
  });

  const mobileDevice = window.matchMedia('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const portraitQuery = window.matchMedia('(orientation: portrait)');

  const syncOrientationGate = () => {
    const blocked = mobileDevice && portraitQuery.matches;
    orientationGate.classList.toggle('hidden', !blocked);
    engine.setOrientationBlocked(blocked);
  };

  const requestLandscape = async () => {
    if (!mobileDevice) return;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
      const orientation = screen.orientation as (ScreenOrientation & {
        lock?: (orientation: 'landscape') => Promise<void>;
      }) | undefined;
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Manual rotation remains available when the browser does not allow locking.
    } finally {
      syncOrientationGate();
    }
  };

  btnOrientation.addEventListener('click', () => {
    void requestLandscape();
  });
  portraitQuery.addEventListener('change', syncOrientationGate);
  window.addEventListener('orientationchange', syncOrientationGate);

  engine.setTempo(selectedTempo);
  root.style.setProperty('--tempo-accent', TEMPOS[selectedTempo].accent);

  const selectTempo = (tempo: TempoId, userGesture = false) => {
    selectedTempo = tempo;
    savePreferredTempo(tempo);
    if (userGesture) engine.unlockAudio();
    engine.setTempo(tempo, userGesture);
    root.style.setProperty('--tempo-accent', TEMPOS[tempo].accent);
    tempoButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tempo === tempo);
    });
    btnPlay.textContent = `PLAY ${TEMPOS[tempo].label}`;
    syncTempoLinks();
    refreshTitleBoard();
  };

  tempoButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tempo;
      if (isValidTempo(id)) selectTempo(id, true);
    });
  });

  const startGame = () => {
    if (mobileDevice && portraitQuery.matches) {
      orientationGate.classList.remove('hidden');
      void requestLandscape();
      return;
    }
    overlayTitle.classList.add('hidden');
    overlayFinish.classList.add('hidden');
    overlayHelp.classList.add('hidden');
    latestSummary = null;
    savedEntry = undefined;
    engine.startRun(selectedTempo, true);
  };

  btnPlay.addEventListener('click', startGame);
  btnHelp.addEventListener('click', () => overlayHelp.classList.remove('hidden'));
  btnHelpClose.addEventListener('click', () => overlayHelp.classList.add('hidden'));
  root.querySelector('#btn-replay')?.addEventListener('click', startGame);
  root.querySelector('#btn-change-tempo')?.addEventListener('click', () => {
    overlayFinish.classList.add('hidden');
    overlayTitle.classList.remove('hidden');
    refreshTitleBoard();
  });
  btnMute.addEventListener('click', () => {
    engine.toggleMute();
  });

  const syncFullscreenLabel = () => {
    btnFullscreen.textContent = document.fullscreenElement ? 'EXIT FULL' : 'FULLSCREEN';
  };
  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  });
  document.addEventListener('fullscreenchange', syncFullscreenLabel);
  syncFullscreenLabel();

  nameInputWrap.addEventListener('click', () => {
    if (!callsignInput.disabled) callsignInput.focus();
  });

  callsignInput.addEventListener('input', () => {
    syncInputScript();
    if (!latestSummary) return;
    const tag = callsignInput.value.trim() || 'PLAYER';
    void renderAchievementCard(receiptCanvas, latestSummary, tag, savedRank, savedEntry);
  });

  saveForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!latestSummary || savedEntry) return;
    const res = store.saveRun(callsignInput.value, latestSummary);
    savedEntry = res.entry;
    savedRank = res.rank;
    callsignInput.value = res.entry.callsign;
    callsignInput.disabled = true;
    nameInputWrap.classList.add('is-saved');
    namePrompt.textContent = store.hasPendingWrites() || savedRank > MAX_LEADERBOARD_ENTRIES_PER_TEMPO ? '!' : '✓';
    syncInputScript();
    statRank.textContent = `#${savedRank}`;
    btnSave.disabled = true;
    btnSave.textContent = savedRank > MAX_LEADERBOARD_ENTRIES_PER_TEMPO ? `OUTSIDE TOP 50 (#${savedRank})` :
      store.hasPendingWrites() ? 'TEMPORARY — STORAGE UNAVAILABLE' : `SAVED (#${savedRank})`;
    renderRankRows(finishRankList, store.loadAll(latestSummary.tempo), res.entry.id, true);
    refreshTitleBoard();
    void renderAchievementCard(receiptCanvas, latestSummary, res.entry.callsign, savedRank, savedEntry);
  });

  root.querySelector('#btn-download-card')?.addEventListener('click', () => {
    if (!latestSummary) return;
    downloadCardPng(receiptCanvas, savedEntry?.callsign ?? callsignInput.value);
  });

  store.subscribe((msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'board-updated' || msg.type === 'saved') {
      refreshTitleBoard();
    }
  });

  syncTempoLinks();
  refreshTitleBoard();
  syncOrientationGate();
  engine.startLoop();
}

const appRoot = document.querySelector<HTMLElement>('#app');
if (!appRoot) throw new Error('Missing #app root');

const store = new BoothRankingStore();
const params = new URLSearchParams(window.location.search);

if (params.get('mode') === 'board') {
  mountBoardView(appRoot, store);
} else {
  mountGameView(appRoot, store);
}
