# Beat Swarm — Project Guidelines for Junie CLI

## Product Contract
- **Event**: Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 (Category 3: Event Mini Game).
- **Session length**: Strictly 90 seconds max (`ROUND_DURATION_SEC = 90`) with track BPM-synced `3 · 2 · 1 · GO` countdown and zero-tutorial entry.
- **Cross-device leaderboard fairness**: Simulation always runs in a fixed `1280×720` logical world (`WORLD_WIDTH × WORLD_HEIGHT`) uniformly scaled to fit the viewport, keeping collision radii (`PLAYER_RADIUS = 16`) and dash-distance ratios identical across desktop and mobile.
- **Visual-first rhythm**: Every beat cue must be legible completely muted — contracting player beat ring, 2-beat lookahead bottom beat strip (half travel speed, hitting center on every beat), pulsing arena grid, and beat-synced enemy telegraphs. Audio is 100% procedurally synthesized via Web Audio API with zero external copyrighted assets.
- **High-visibility pickups**: Color-coded diamond power cores (`ORBIT`, `BOLT`, `WAVE`, `SURGE`, `SHIELD`) render above ground hazards with sonar beacon rings and high-contrast labels so they remain unmistakable on small mobile screens.
- **Mobile booth ergonomics**: Touch/coarse-pointer devices enforce landscape orientation with automatic simulation pause/resume on rotation; all UI copy is English while player callsigns support Latin, Korean, Japanese, and Chinese via bundled offline pixel fonts.
- **Offline booth ranking**: All persistence lives in `localStorage` under explicit versioned keys; cross-tab live board sync uses `BroadcastChannel('beat-swarm-booth')` with `storage` event fallback. Never add mandatory external network dependencies.
- **Original IP only**: Never reference, mimic, or import third-party game franchises, trademarks, character names, art, or audio.

## Code Conventions
- Strict TypeScript (`npm run typecheck && npm run build`).
- Keep simulation state decoupled from DOM overlays (`src/game/` vs `src/ui/`).
- Preserve clean per-run reset invariants: restarting must zero all timers, enemies, projectiles, particles, pending pickups, and live broadcast status cleanly.
- All user-facing UI copy and documentation must be in English (hackathon rule).
