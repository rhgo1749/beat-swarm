import { TEMPO_ORDER, TEMPOS } from '../game/constants';
import type { LeaderboardEntry, LiveStatusPacket, TempoId } from '../game/types';
import { BoothRankingStore, detectNameScript, isValidTempo, loadPreferredTempo } from '../ranking/store';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Full-screen second-monitor / TV ranking view (`?mode=board`).
 * Supports separate per-tempo rankings (CHILL / GROOVE / RUSH / OVERDRIVE)
 * and syncs live from the game tab over BroadcastChannel with zero server required.
 */
export function mountBoardView(root: HTMLElement, store: BoothRankingStore): void {
  const urlTempo = new URLSearchParams(window.location.search).get('tempo');
  let activeTempo: TempoId = isValidTempo(urlTempo) ? urlTempo : loadPreferredTempo();
  let scope: 'today' | 'all' = 'today';
  let highlightId: string | null = null;
  let lastLive: LiveStatusPacket | null = null;
  let resetArmed = false;
  let resetTimer: number | null = null;
  let toastTimer: number | null = null;

  const tempoTabsHtml = TEMPO_ORDER.map((id) => {
    const t = TEMPOS[id];
    const active = id === activeTempo ? 'active' : '';
    return `<button class="tab-btn tempo-tab ${active}" data-tempo="${id}" type="button" style="--accent:${t.accent}">${t.label} <span class="tab-bpm">${t.baseBpm}→${t.bossBpm}</span></button>`;
  }).join('');

  root.innerHTML = `
    <div class="board-page">
      <div class="board-header">
        <div>
          <h1 class="board-title">LEADERBOARD</h1>
        </div>
        <div class="hud-actions">
          <a class="icon-btn" href="./">← PLAY</a>
          <button class="icon-btn" id="btn-fullscreen" type="button">FULLSCREEN</button>
        </div>
      </div>

      <div class="live-banner idle" id="live-banner">
        <div>
          <span class="live-dot idle" id="live-dot"></span>
          <strong id="live-state">IDLE</strong>
        </div>
        <div class="live-metrics" id="live-metrics"></div>
      </div>

      <div class="board-tempo-bar" id="board-tempo-bar">
        ${tempoTabsHtml}
      </div>

      <div class="podium-grid" id="podium-grid"></div>

      <table class="board-table">
        <thead>
          <tr>
            <th>#</th>
            <th>NAME</th>
            <th class="num">SCORE</th>
            <th class="num">BEAT</th>
            <th class="num">COMBO</th>
            <th class="num">KILLS</th>
            <th>BADGE</th>
          </tr>
        </thead>
        <tbody id="board-tbody"></tbody>
      </table>

      <div class="board-controls">
        <button class="tab-btn active" id="tab-today" type="button">TODAY</button>
        <button class="tab-btn" id="tab-all" type="button">ALL-TIME</button>
        <span style="flex:1"></span>
        <button class="icon-btn" id="btn-admin-toggle" type="button">DATA</button>
        <div id="admin-panel" style="display:none;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="icon-btn" id="btn-export" type="button">↓ EXPORT JSON</button>
          <button class="icon-btn" id="btn-import" type="button">↑ IMPORT JSON</button>
          <input id="file-import" type="file" accept="application/json" style="display:none" />
          <button class="danger-btn" id="btn-reset-today" type="button">CLEAR TEMPO TODAY</button>
          <button class="danger-btn" id="btn-reset-all" type="button">RESET ALL</button>
        </div>
      </div>
    </div>
  `;

  const liveBanner = root.querySelector<HTMLElement>('#live-banner')!;
  const liveDot = root.querySelector<HTMLElement>('#live-dot')!;
  const liveState = root.querySelector<HTMLElement>('#live-state')!;
  const liveMetrics = root.querySelector<HTMLElement>('#live-metrics')!;
  const podiumGrid = root.querySelector<HTMLElement>('#podium-grid')!;
  const tbody = root.querySelector<HTMLElement>('#board-tbody')!;
  const tabToday = root.querySelector<HTMLButtonElement>('#tab-today')!;
  const tabAll = root.querySelector<HTMLButtonElement>('#tab-all')!;
  const btnResetAll = root.querySelector<HTMLButtonElement>('#btn-reset-all')!;
  const fileInput = root.querySelector<HTMLInputElement>('#file-import')!;
  const tempoButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.tempo-tab'));

  const showToast = (message: string) => {
    const old = document.querySelector('.toast');
    if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    document.body.appendChild(el);
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.remove(), 2200);
  };

  const setActiveTempo = (tempo: TempoId) => {
    activeTempo = tempo;
    tempoButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tempo === tempo);
    });
    renderTable();
  };

  const renderTable = () => {
    const entries: LeaderboardEntry[] =
      scope === 'today' ? store.loadToday(activeTempo) : store.loadAll(activeTempo);
    const top3 = [0, 1, 2].map((i) => entries[i]);

    podiumGrid.innerHTML = top3
      .map((entry, idx) => {
        const cls = idx === 0 ? 'p1' : idx === 1 ? 'p2' : 'p3';
        const rankColor = idx === 0 ? 'var(--gold)' : idx === 1 ? '#e2e8f0' : '#f59e0b';
        if (!entry) {
          return `
            <div class="podium-card ${cls}">
              <div class="podium-rank" style="color:${rankColor}">#${idx + 1}</div>
              <div class="podium-name" style="color: var(--muted)">—</div>
              <div class="podium-score">—</div>
            </div>
          `;
        }
        const script = detectNameScript(entry.callsign);
        return `
          <div class="podium-card ${cls}">
            <div class="podium-rank" style="color:${rankColor}">#${idx + 1} ${entry.isBot ? '· CPU' : `· ${entry.badge}`}</div>
            <div class="podium-name" data-script="${script}">${escapeHtml(entry.callsign)}</div>
            <div class="podium-score">${entry.score.toLocaleString('en-US')}</div>
            <div class="rank-meta">${entry.onBeatPct}% BEAT · ${entry.maxCombo} COMBO · ${entry.kills} KILLS</div>
          </div>
        `;
      })
      .join('');

    if (entries.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:28px;">No ${TEMPOS[activeTempo].label} records yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = entries
      .slice(0, 15)
      .map((e, i) => {
        const isNew = e.id === highlightId;
        const botTag = e.isBot ? `<span class="rank-tag">BOT</span>` : '';
        const script = detectNameScript(e.callsign);
        return `
          <tr class="${isNew ? 'is-new' : ''}">
            <td>#${i + 1}</td>
            <td><span class="board-callsign" data-script="${script}">${escapeHtml(e.callsign)}</span>${botTag}</td>
            <td class="num" style="color:var(--gold);font-family:var(--mono)">${e.score.toLocaleString('en-US')}</td>
            <td class="num" style="color:var(--sky-bright);font-family:var(--mono)">${e.onBeatPct}%</td>
            <td class="num" style="font-family:var(--mono)">${e.maxCombo}</td>
            <td class="num" style="font-family:var(--mono)">${e.kills}</td>
            <td style="font-family:var(--mono);font-size:12px">${e.cleared ? 'CLEAR · ' : ''}${e.badge}</td>
          </tr>
        `;
      })
      .join('');
  };

  const renderLive = () => {
    const stale = !lastLive || Date.now() - lastLive.updatedAt > 2500;
    if (!lastLive || !lastLive.active || stale) {
      liveBanner.classList.add('idle');
      liveDot.classList.add('idle');
      liveState.textContent = 'IDLE';
      liveMetrics.innerHTML = '';
      return;
    }
    const cfg = TEMPOS[lastLive.tempo];
    liveBanner.classList.remove('idle');
    liveDot.classList.remove('idle');
    liveState.textContent = `NOW PLAYING • ${cfg.label} • ${lastLive.phase} (${lastLive.bpm} BPM)`;
    liveMetrics.innerHTML = `
      <span>SCORE<strong>${lastLive.score.toLocaleString('en-US')}</strong></span>
      <span>COMBO<strong>${lastLive.combo}x</strong></span>
      <span>TIME<strong>${Math.ceil(lastLive.remainingSec)}s</strong></span>
      <span>KILLS<strong>${lastLive.kills}</strong></span>
    `;
  };

  store.subscribe((msg) => {
    if (msg.type === 'live') {
      const changedTempo = lastLive?.tempo !== msg.tempo;
      lastLive = msg;
      renderLive();
      if (msg.active && changedTempo) {
        setActiveTempo(msg.tempo);
      }
    } else if (msg.type === 'saved') {
      highlightId = msg.entry.id;
      setActiveTempo(msg.entry.tempo);
      showToast(
        `NEW [${TEMPOS[msg.entry.tempo].label}]: ${msg.entry.callsign} (#${msg.rank} — ${msg.entry.score.toLocaleString('en-US')})`,
      );
      window.setTimeout(() => {
        highlightId = null;
        renderTable();
      }, 6000);
    } else {
      renderTable();
    }
  });

  window.setInterval(renderLive, 1000);

  tempoButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tempo;
      if (isValidTempo(id)) setActiveTempo(id);
    });
  });

  tabToday.addEventListener('click', () => {
    scope = 'today';
    tabToday.classList.add('active');
    tabAll.classList.remove('active');
    renderTable();
  });

  tabAll.addEventListener('click', () => {
    scope = 'all';
    tabAll.classList.add('active');
    tabToday.classList.remove('active');
    renderTable();
  });

  root.querySelector('#btn-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  });

  const btnAdminToggle = root.querySelector<HTMLButtonElement>('#btn-admin-toggle')!;
  const adminPanel = root.querySelector<HTMLElement>('#admin-panel')!;
  btnAdminToggle.addEventListener('click', () => {
    const open = adminPanel.style.display !== 'none';
    adminPanel.style.display = open ? 'none' : 'flex';
    btnAdminToggle.textContent = open ? 'DATA' : 'HIDE';
  });

  root.querySelector('#btn-export')?.addEventListener('click', () => {
    const blob = new Blob([store.exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `beat-swarm-ranking-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('EXPORTED RANKING JSON');
  });

  root.querySelector('#btn-import')?.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const count = store.importJson(await file.text());
      showToast(`IMPORTED ${count} ENTRIES`);
      renderTable();
    } catch {
      showToast('INVALID JSON FILE');
    } finally {
      fileInput.value = '';
    }
  });

  root.querySelector('#btn-reset-today')?.addEventListener('click', () => {
    store.clearToday(activeTempo);
    showToast(`${TEMPOS[activeTempo].label} TODAY CLEARED`);
    renderTable();
  });

  btnResetAll.addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      btnResetAll.textContent = 'CLICK AGAIN TO CONFIRM';
      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        resetArmed = false;
        btnResetAll.textContent = 'RESET ALL';
      }, 3000);
      return;
    }
    resetArmed = false;
    btnResetAll.textContent = 'RESET ALL';
    store.clearAll(true);
    showToast('RESET TO DEFAULTS');
    renderTable();
  });

  renderTable();
  renderLive();
}
