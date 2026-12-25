# BEAT SWARM — 90s Rhythm Survivor (Booth Edition)

**Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game**

A fast, zero-tutorial, 90-second **visual-first rhythm survivor** mini-game engineered specifically for offline esports event booths — complete with a **second-monitor live leaderboard (`?mode=board`)**, procedural copyright-safe Web Audio synth beats, and an offline PNG + QR receipt card.

## Why It Fits an Event Booth
- **Strictly under 3 minutes**: Every run ends at **90 seconds** (`0:00–0:20` Warm-Up → `0:20–0:55` Swarm Rush → `0:55–1:30` Boss Drop with a 3-second spawn-zone telegraph, tempo lift, and track rearrangement).
- **Pure single-action controls**: Aim with the mouse or touch (clamped inside the arena bounds) and **Click / Tap** on the visual beat ring to **dash-slash through enemies** with a landing shockwave. No keyboard walking mode — everyone competes on the same fair input.
- **High-stakes 3-shield survival**: Only **3 Shield HP**, dash invulnerability strictly capped to the dash itself (no free post-landing grace), and scarce `SHIELD` recovery cores keep every run tense and booth lines moving.
- **4 tempo tracks with separate rankings**: `CHILL` (108→116 BPM), `GROOVE` (128→138 BPM), `RUSH` (148→158 BPM), and `OVERDRIVE` (168→180 BPM) — each with its own procedural synth composition, boss arrangement, and dedicated leaderboard tab.
- **No-pause upgrades**: Collect glowing icon cores (`ORBIT`, `BOLT`, `WAVE`, `SURGE`, `SHIELD`) right on the arena floor — no text popup walls stalling the booth line.
- **Works 100% muted**: Contracting player beat ring, 2-beat lookahead bottom beat strip, pulsing arena grid, and beat-hopping enemies make timing unmistakable even in loud convention halls.
- **Cross-device booth fairness & mobile ergonomics**: Fixed `1280×720` logical world uniformly scaled to every screen (desktop and mobile share identical dash ratios and hitboxes), landscape lock with auto-pause on rotation, and bundled offline pixel fonts for Latin, Korean, Japanese, and Chinese callsigns.
- **Zero-Wi-Fi dual-screen ranking**:
  - Open `./` on the player station.
  - Open `./?mode=board` on a second TV/monitor for live **NOW PLAYING** telemetry, top-3 podium, today/all-time filters, JSON export/import, and two-click operator reset.
  - Syncs instantaneously across tabs/windows with `BroadcastChannel` + `localStorage` (`storage` event fallback with message deduplication) — no backend required.
- **Shareable offline receipt card**: Generates a PNG achievement card with an embedded QR code locally on `<canvas>`.
- **100% original art, audio, and IP**: Zero third-party assets or trademarks. Music and SFX are synthesized live via Web Audio API.

## Quick Start
```bash
npm install
npm run dev
```

Open:
- Game station: `http://localhost:5173/`
- Second-monitor Live Ranking Board: `http://localhost:5173/?mode=board`

## Test, Typecheck & Build
```bash
npm run typecheck
npm test
npm run build
npm run preview
```

The production bundle in `dist/` uses relative paths (`base: './'`) and requires no server backend.

## Architecture
- `src/audio/beatEngine.ts` — Procedural Web Audio synthesizer & visual beat clock across 4 tempo tracks (`108→116`, `128→138`, `148→158`, and `168→180 BPM` Boss Drop).
- `src/game/engine.ts` — Fixed-world (`1280×720`) 90-second simulation loop, BPM-synced countdown, enemy waves, boss patterns, icon cores, and Canvas renderer.
- `src/ranking/store.ts` — Offline `localStorage` leaderboard store with durable recovery journaling and cross-tab `BroadcastChannel` + `storage` fallback telemetry.
- `src/ui/boardView.ts` — Dedicated TV / second-monitor ranking view (`?mode=board`).
- `src/ui/card.ts` — Offline Canvas PNG achievement card & local QR receipt generator.
- `src/main.ts` — Mode router, booth HUD, mobile landscape gate, and finish flow.
- `tests/booth.test.mjs` — 29 dependency-free automated tests (`node:test` + Vite's bundled `esbuild`) verifying persistence recovery, cross-tab sync, fairness, timing, boss spawn telegraph & arrival grace, audio lifecycle, and build licensing.

## AI-Powered Workflow Story (JetBrains Junie CLI)
See [AI_SHOWCASE.md](./AI_SHOWCASE.md) for the full audit, `--review`, remediation, and real prompt-usage breakdown built with JetBrains Junie CLI (`Junie 26.12.2`).

## License
MIT — see [LICENSE](./LICENSE).
The bundled qrcode library is MIT licensed; its notice is in [QRCODE-LICENSE.txt](./QRCODE-LICENSE.txt) and `dist/licenses/qrcode.txt`.
