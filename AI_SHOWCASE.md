# AI-Powered Workflow Story — Beat Swarm

> Submission artifact for the **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026** Bonus Prize (*Best AI-Powered Workflow Story*).
> All session IDs, commits, bug findings, test counts, and token metrics below come directly from real **JetBrains Junie CLI (`Junie 26.12.2 (4327.12)`)** runs executed inside this repository.

## 1. Why We Used JetBrains Junie CLI in a Three-Pass Loop

An offline esports booth mini-game fails in ways normal web apps rarely test: a browser tab loses `localStorage` write access mid-event, a second-monitor TV tab falls back when `BroadcastChannel` is blocked, a player rotates a phone mid-countdown, or someone mashes **PLAY AGAIN** while finish-screen audio is still decaying.

Instead of using an AI coding agent only for initial scaffolding, we used **JetBrains Junie CLI** as an end-to-end **contract-driven hardening, adversarial code review, and remediation loop**:

1. **Encode booth invariants in [`.junie/guidelines.md`](./.junie/guidelines.md)** — fixed `1280×720` cross-device fairness, strict 90-second round cap, 100% muted readability, zero external runtime dependencies, and original IP rules.
2. **Pass 1 (`junie --task`)** — Audit the booth runtime and build a fast, zero-new-dependency test suite (`node:test` + Vite's bundled `esbuild`).
3. **Pass 2 (`junie --review`)** — Run Junie's dedicated review mode against our own Pass 1 commit (`1260a36`) and the full codebase to try to *break* our own fixes.
4. **Pass 3 (`junie --task`)** — Fix every confirmed finding from the review pass with minimal diffs and lock each failure mode down with a regression test.

---

## 2. The Real Turning Point: `junie --review` Caught a Critical Regression in Pass 1

The most valuable moment in the workflow happened during **Pass 2 (`session-261225-063753-14z7`)**.

After Pass 1 (`commit 1260a36`) added 16 passing tests and storage-error handling, everything looked green (`npm test` 16/16 pass). Running `junie --review` changed the outcome completely: Junie automatically spawned focused sub-reviewers (`ranking-reviewer` and `engine-reviewer`), wrote temporary reproduction tests against our committed code, and returned **`Needs changes`** with concrete, reproducible failures:

| Severity | Area | What `junie --review` Reproduced | How Pass 3 (`c5d38b6`) Fixed It |
| :--- | :--- | :--- | :--- |
| **Critical** | `src/ranking/store.ts` | A transient `localStorage.getItem` failure cached fallback bot seeds as a "pending snapshot." Once storage recovered, the next save or import wrote that synthetic snapshot over durable records — **permanently erasing prior booth scores**. Likewise, a tab with pending writes could overwrite another tab's intervening saves. | Separated transient read unavailability from real user mutations via an ordered **pending operation journal** (`add`, `import`, `clearToday`, `clearAll`). On recovery, the store reloads the latest durable snapshot and replays pending operations in order before clearing the queue. |
| **Medium** | `src/ranking/store.ts` | A sender tab with a working `BroadcastChannel` returned early without writing the `localStorage` fallback key, so a receiver tab whose channel constructor threw missed live and saved banners. | Published cross-tab messages to both transports with unique message IDs and added receiver-side deduplication so mixed-transport tabs receive every update exactly once. |
| **Medium** | `src/ui/boardView.ts` | The 6-second `NOW PLAYING` staleness check trusted the sender's `updatedAt` timestamp, leaving future-dated or clock-skewed packets stuck on screen. | Anchored staleness expiry to local receipt time and rejected implausibly future-dated packets. |
| **Medium** | `src/game/engine.ts` | Countdown overshoot desynchronized `elapsedSec` from the beat clock on `GO`; fatal collisions still allowed same-frame gem/shield pickups; orientation rotation dropped active time between the last frame and pause; late inputs after `90.0s` (before the next `rAF`) could still score; slow devices simulated less gameplay per second. | Synchronized `elapsedSec = 0` and `beat.reset()` at the exact `GO` instant; returned immediately on fatal finish; reconciled monotonic active time across rotation and late inputs; added bounded fixed-step catch-up while preserving the 90-second active cap. |
| **Medium** | `src/audio/beatEngine.ts` | Calling `unlock()` on an already-running `AudioContext` re-anchored timing to stale `beatAccum`; rejected `ctx.resume()` promises escaped synchronous `try/catch`; external audio resume rewound fallback beat timing; immediate restarts bled prior finish-cadence audio into the new countdown. | Made `unlock()` safe for running contexts, handled `resume()` rejections with generation guards, detected external suspended→running transitions cleanly, isolated each run behind a replaceable `GainNode` bus, and added phase-preserving `pause()` / `resume()` for orientation blocking. |
| **Medium** | `src/ui/card.ts` | Rapid callsign edits could let an older async QR canvas render overwrite a newer callsign. | Added a per-canvas monotonic render generation token to discard superseded async draws. |
| **Medium** | `vite.config.ts` | Production builds bundled `qrcode` without emitting its MIT copyright notice. | Added a Vite `generateBundle` plugin emitting `dist/licenses/qrcode.txt` from [`QRCODE-LICENSE.txt`](./QRCODE-LICENSE.txt). |
| **Low** | `README.md` | One sentence named a third-party game publisher explicitly in a disclaimer despite the zero-third-party-reference guideline. | Replaced with clean original-IP wording in `README.md` and `.junie/guidelines.md`. |

Without `junie --review`, the Pass 1 storage-recovery bug would have shipped with 16 green tests.

---

## 3. Verifiable Session & Prompt-Usage Metrics

Every session ran via `junie --trust-project --log-prompt-usage --output-format=json` with `Junie 26.12.2 (4327.12)`:

| Pass | Junie Session ID | Mode & Commit | Models Routed by Junie | LLM Calls | Output Tokens | Cache Read Tokens | Cost (USD) | Outcome |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| **1. Booth Audit & Test Suite** | `session-261225-062808-s5fa` | `--task` → [`1260a36`](../../commit/1260a36) | `gpt-6.1-terra` (56), `gpt-6-luna` (153) | 209 | 45,364 | 2,563,978 | $0.5866 | 6 files changed (`+673 / -118`), 16 automated tests passing |
| **2. Release-Readiness Review** | `session-261225-063753-14z7` | `--review` (read-only audit of `1260a36`) | `gpt-6.1-terra` (52), `gpt-6-luna` (157), `gpt-5.4-nano` (2) | 211 | 39,317 | 2,524,423 | $0.5909 | Verdict: `Needs changes` — 1 Critical, 7 Medium, 1 Low reproduced |
| **3. Review Remediation** | `session-261225-064502-1dn1` | `--task` → [`c5d38b6`](../../commit/c5d38b6) | `gpt-6.1-terra` (105), `gpt-6-luna` (262) | 367 | 62,103 | 4,438,703 | $0.9797 | 9 files changed (`+713 / -154`), expanded to 28 regression tests |
| **Total** | **3 real Junie CLI sessions** | **2 verified code commits + 1 review** | Multi-tier routing (`terra` + `luna` + `nano`) | **787** | **146,784** | **9,527,104** | **$2.1573** | **28/28 tests pass, clean build & browser checks** |

---

## 4. Verification Performed After the Final Junie Pass

All checks below were executed directly after commit `c5d38b6`:

- **TypeScript & Production Bundle**: `npm run typecheck && npm run build` — **PASS** (`dist/licenses/qrcode.txt` emitted cleanly, zero TypeScript errors).
- **Automated Booth Suite (`npm test`)**: **28 / 28 PASS** (`~155 ms`, zero added npm dependencies) covering per-tempo ranking isolation, corrupt/oversized storage & JSON import defense, durable recovery journaling & replay, mixed-transport cross-tab deduplication, superseded QR card race protection, fixed `1280×720` viewport fairness, 4-tempo BPM countdowns, 90-second round cap under hitstop/slow frames, fatal-frame early exit, mobile rotation pause/resume, and Web Audio unlock/resume/voice isolation.
- **Headless Chromium Multi-Viewport Layout Probe**: **PASS** across 10 viewports (`667×375` compact mobile landscape through `1920×1080` desktop) with zero HUD-to-arena overlap.
- **Headless Chromium Mobile Landscape Gate Check**: **PASS** — portrait mobile blocks game start, landscape unlocks cleanly, rotating mid-run pauses the round clock (`1:27` held steady), 0 JS exceptions.
- **Headless Chromium Multilingual Pixel-Font & Dual-Screen Check**: **PASS** — offline bundled fonts (`Press Start 2P`, `Galmuri11`, `DotGothic16`, `Fusion Pixel 12px Proportional SC/TC`) rendered Latin, Korean, Japanese, and Chinese callsigns identically on both the game HUD and `?mode=board` TV view with 0 JS exceptions.
- **Simulation Invariant Probes**: **PASS** across 4-tempo countdown durations (`108 / 128 / 148 / 168 BPM`), identical `5`-dash arena span across 7 desktop/mobile viewports, landing shockwave radii, power-up defenses, enemy arena clamping, and 90-second music phase transitions.
- **Post-Pass Fairness Update (`56bb92e`)**: Added a 3-second 12 o'clock boss spawn telegraph (`52–55s`) plus 1.0-second arrival contact grace in `src/game/engine.ts` and a 29th regression test in `tests/booth.test.mjs` — current `main` runs **29 / 29 PASS** (`npm run typecheck && npm test && npm run build`).

---

## 5. Key Takeaways for AI-Assisted Engineering

1. **Guidelines pay off immediately**: Putting explicit invariants in `.junie/guidelines.md` kept all three Junie sessions aligned on zero-dependency constraints, fixed logical world coordinates, and English-only UI rules without drifting into visual or gameplay rewrites.
2. **Never skip `--review` on AI-authored hardening**: Pass 1's own storage-recovery fallback looked reasonable in diff review and passed 16 unit tests, yet Pass 2's adversarial `--review` proved it could wipe a booth leaderboard after a transient read error.
3. **Turn every review finding into a permanent test**: Locking all 9 review findings into `tests/booth.test.mjs` took the suite from 16 to 28 tests in under 160 ms total runtime, making future booth iterations fast and safe.
