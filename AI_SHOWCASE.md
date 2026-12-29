# AI-Powered Workflow Story — Beat Swarm

> Submission artifact for the **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026** Bonus Prize (*Best AI-Powered Workflow Story*).
> All session IDs, prompts, commits, bug findings, rejected designs, screenshots, test counts, and token metrics below come directly from real **JetBrains Junie CLI (`Junie 26.12.2 (4327.12)`)** runs executed inside this repository.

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

After Pass 1 (`commit 1260a36`) added 16 passing tests and storage-error handling, everything looked green (`npm test` 16/16 pass). Running `junie --review` changed the outcome completely: Junie automatically spawned focused sub-reviewers (`ranking-reviewer` and `engine-reviewer`), wrote temporary reproduction tests against our committed code (`review-ranking.test.mjs` `0/4` passed, `review-engine.test.mjs` `1/12` passed, `review-card.test.mjs` `0/1` passed), and returned **`Needs changes`** with concrete, reproducible failures:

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

## 3. The Exact Prompts That Worked

All three passes ran via `junie --trust-project --skip-update-check --log-prompt-usage --output-format=json` (with `--review` added for Pass 2; the single third-party publisher name in Pass 2's original prompt is redacted below to stay consistent with `.junie/guidelines.md`). Pairing explicit product invariants in `.junie/guidelines.md` with hard **non-goals** (no unrequested visual/balance/music rewrites, zero added dependencies) kept every diff minimal and verifiable.

<details>
<summary><strong>Pass 1 prompt (<code>session-261225-062808-s5fa</code>, <code>--task</code> → <code>1260a36</code>)</strong></summary>

```text
Audit Beat Swarm against .junie/guidelines.md for offline esports booth reliability and add a clean, fast automated test suite runnable via 'npm test' (zero new external dependencies; you may use Node's built-in node:test and Vite's bundled esbuild if needed). Specifically:
1. Audit src/ranking/store.ts, src/game/engine.ts, src/main.ts, and src/ui/boardView.ts for real booth edge cases (corrupt/oversized localStorage or JSON import entries, duplicate or invalid tempo/score imports, per-run reset completeness, BroadcastChannel error resilience, safe callsign normalization). Fix any real bugs you find with minimal, clean diffs — do NOT alter visual art, CSS layout, gameplay balance, or audio composition.
2. Add tests/booth.test.mjs (or .ts bundled via esbuild) wired to 'npm test' in package.json covering:
   - Offline leaderboard store: per-tempo ranking isolation, corrupt/malformed JSON import hardening, duplicate/bounds handling, multilingual script detection (EN/KO/JA/ZH), and today/all-time filtering.
   - Core engine booth invariants: fixed 1280x720 world fairness across desktop and mobile viewports (identical dash-across ratio and player radius), track BPM-synced countdown durations across all 4 tempos, 90-second round cap, and clean per-run reset invariants.
3. Run 'npm run typecheck && npm test && npm run build' and confirm all pass before finishing. Summarize every bug found/fixed and every test added.
```

</details>

<details>
<summary><strong>Pass 2 prompt (<code>session-261225-063753-14z7</code>, <code>--review</code>)</strong></summary>

```text
Review HEAD (commit 1260a36) and the overall Beat Swarm codebase against .junie/guidelines.md for final hackathon release readiness. Check: (1) any remaining edge cases in src/ranking/store.ts, src/ui/boardView.ts, src/ui/card.ts, src/audio/beatEngine.ts, src/game/engine.ts, and src/main.ts (XSS/HTML escaping, AudioContext resume/mute safety, Canvas QR card generation with multilingual callsigns, mobile orientation pause/resume); (2) hackathon rules compliance (100% English UI copy, zero external network dependencies, zero third-party IP/[third-party publisher] assets, clean MIT license). List concrete findings by severity (Critical/Medium/Low) with file and line references, or confirm release readiness.
```

</details>

<details>
<summary><strong>Pass 3 prompt (<code>session-261225-064502-1dn1</code>, <code>--task</code> → <code>c5d38b6</code>)</strong></summary>

```text
Fix every confirmed finding from the Junie --review pass (session-261225-063753-14z7) with minimal, clean diffs and add regression tests in tests/booth.test.mjs. Do NOT alter visual art, CSS layout, gameplay balance, or music composition.

Address each item:
1. [Critical] src/ranking/store.ts — Never overwrite durable leaderboard data after a transient read failure or stale pending snapshot:
   - Distinguish a read failure (unloaded/unavailable state) from actual pending user edits (saves/imports/clears). Never mark fallback bot seeds as authoritative pending writes.
   - Journal pending operations (add/import/clearToday/clearAll) so when storage recovers, we first reload the latest durable snapshot from localStorage (merging/replaying pending ops on top of any other tab's saves), and only clear the pending queue once persistence succeeds. If localStorage is still unreadable/unwritable, keep edits in memory and keep hasPendingWrites() true without clobbering durable records.
2. [Medium] src/ranking/store.ts — Mixed-transport cross-tab notifications:
   - When broadcasting live/saved/board-updated messages, support tabs where BroadcastChannel failed by also writing the storage fallback key (with a unique message id) and deduplicating received messages by id on the listener side so BroadcastChannel + storage listeners never double-fire. Update tests/booth.test.mjs accordingly.
3. [Medium] src/ui/boardView.ts — Stale live-packet expiry:
   - Use local receipt time (Date.now() at receipt) for the 6s live-banner staleness timer instead of trusting sender updatedAt blindly, and reject implausibly future-dated packets.
4. [Medium] src/game/engine.ts — Fix timing, pause, and fatal-finish edge cases:
   - On countdown -> playing transition (GO), initialize both elapsedSec = 0 and beat.reset(this.tempo) cleanly at the same GO instant (do not carry over partial overshoot into elapsedSec without the beat clock, keeping round clock and beat clock 100% in sync at 0 on GO).
   - Return immediately from update() as soon as any subsystem transitions mode away from 'playing' (e.g., fatal hazard/collision calling finishRun) so later same-frame pickup/gem collection cannot mutate score or HP after the finish summary is emitted.
   - In triggerPulse() and pointer handling, reject actions while orientationBlocked is true, and check the 90-second deadline (accruing elapsed time up to now when playing) before accepting a late pulse after the deadline.
   - In setOrientationBlocked(blocked), accrue active time up to the block transition before pausing, and pause/resume the beat engine cleanly so audio doesn't keep running or jump ahead during rotation pause.
   - In the RAF loop, for delayed frames (>50ms), advance gameplay simulation with bounded fixed substeps (e.g., up to 4 substeps of <=50ms, capped to prevent spiral of death) so slower devices stay closer to real-time gameplay while strictly honoring the 90s cap.
5. [Medium] src/audio/beatEngine.ts — Fix Web Audio lifecycle and timing bugs:
   - Make unlock() a no-op if ctx.state === 'running' (do NOT re-anchor beatStartAudioTime to stale beatAccum on every click/tap!).
   - Handle ctx.resume() Promise rejection with .catch(...) so rejected resume never causes an unhandled rejection, and guard async completion against stale resets.
   - Detect external transitions from non-running back to 'running' and re-anchor smoothly to the fallback beat clock without rewinding timing.
   - Track/isolate per-run audio voices via a replaceable per-run GainNode bus (disconnected/replaced on reset()) so prior run finish-cadence notes never bleed into an immediate restart's countdown.
   - Add pause()/resume() helpers for orientation blocking that suspend/disconnect active cues cleanly and preserve beat phase on resume.
6. [Medium] src/ui/card.ts — Prevent concurrent renderReceiptCard() calls from overwriting a newer callsign with an older async QR draw (add a monotonic render generation token per canvas and bail if superseded before drawing/returning).
7. [Medium] vite.config.ts — Ensure third-party MIT license notice for the bundled qrcode library is preserved or emitted cleanly in dist/ (e.g., include a THIRD_PARTY_LICENSES.txt or preserve license banner comment).
8. [Low] README.md — Remove the specific third-party company name on line 19 and state cleanly that all art, audio, and IP are 100% original with zero third-party assets or trademarks.
9. Update and expand tests/booth.test.mjs with regression tests covering all the fixes above, then run 'npm run typecheck && npm test && npm run build' and verify everything passes.
```

</details>

**Why this structure worked:**
- Anchoring every prompt to `.junie/guidelines.md` prevented scope creep into gameplay, visuals, or audio.
- Asking Pass 2 to *break* Pass 1 with temporary diagnostic tests caught defects that unit tests authored in the same pass missed.
- Passing Pass 3 the exact severity-ranked findings and concrete failure invariants turned review output directly into minimal diffs plus permanent regression tests.

---

## 4. Changes We Rejected or Replaced (and Why)

Not every plausible change survived scrutiny. These are the concrete implementations we explicitly rejected and replaced:

1. **Rejected: Caching fallback bot seeds as `pendingEntries` on read failure (`1260a36` → replaced in `c5d38b6`)**
   - Pass 1 wrote `catch { this.pendingEntries = createAllBotSeeds(); return select(this.pendingEntries); }` inside `BoothRankingStore.loadAll()`.
   - **Why rejected:** It looked defensive in diff review and passed all 16 initial tests, but `ranking-reviewer` proved that once `localStorage` recovered, the next save or import replaced real durable records with synthetic bot seeds — wiping booth leaderboards.
   - **Replaced with:** An explicit `pendingOperations` journal (`add`, `import`, `clearToday`, `clearAll`) replayed over the latest durable snapshot on recovery.
2. **Rejected: Early-return `BroadcastChannel` optimization (`1260a36` → replaced in `c5d38b6`)**
   - Pass 1 skipped writing the `localStorage` message fallback when the sender tab had a working `BroadcastChannel`.
   - **Why rejected:** If a second-monitor TV tab's `BroadcastChannel` constructor threw, it silently missed every live status and saved-score update from a healthy sender tab.
   - **Replaced with:** Dual-transport publishing (`BroadcastChannel` + `localStorage` message key) with unique message IDs and receiver-side `seenMessages` deduplication.
3. **Rejected: Trusting sender `updatedAt` timestamps for live-banner expiry (`src/ui/boardView.ts`)**
   - **Why rejected:** Clock skew or a forged future-dated packet kept `NOW PLAYING` stuck on the booth TV indefinitely.
   - **Replaced with:** Local receipt-time expiry and rejection of implausibly future-dated packets.
4. **Rejected: Re-anchoring a running `AudioContext` on every click/tap & sharing one audio bus across runs (`src/audio/beatEngine.ts`)**
   - **Why rejected:** Re-anchoring inside `unlock()` rewound beat phase mid-song, and resetting only counters left finish-cadence oscillators scheduled into an immediate restart's countdown.
   - **Replaced with:** Running-state no-op in `unlock()`, rejection-safe `.catch()` with generation guards, and a replaceable per-run `voiceGain` bus.
5. **Rejected: Naming a third-party game publisher in a `README.md` disclaimer (`1260a36` → replaced in `c5d38b6`)**
   - **Why rejected:** Violated our strict original-IP guideline in `.junie/guidelines.md` (flagged as Low in Pass 2).
   - **Replaced with:** Neutral wording — `"100% original art, audio, and IP: Zero third-party assets or trademarks."`

---

## 5. Build Screenshots

All screenshots below are captured directly from the built `Beat Swarm` application (zero external assets, zero real-user personal data):

| Desktop Gameplay (`1280×720`, muted-legible rhythm cues) | Mobile Landscape (`844×390`, `BOLT` core & fixed-world scaling) |
| :---: | :---: |
| ![Beat Swarm desktop gameplay showing 128 BPM Swarm Rush phase and bottom beat strip](./docs/screenshots/gameplay-desktop.png) | ![Beat Swarm mobile landscape gameplay showing BOLT power-up diamond and PERFECT x1 feedback](./docs/screenshots/gameplay-mobile-landscape.png) |

| Zero-Wi-Fi Live Leaderboard (`?mode=board`, EN/KO/JA/ZH fonts) | End-of-Run Summary & Offline QR Receipt Card (`SAVE PNG`) |
| :---: | :---: |
| ![Beat Swarm live leaderboard with Korean, Japanese, Chinese, and English callsigns](./docs/screenshots/live-board-multilang.png) | ![Beat Swarm finish screen showing Korean callsign and locally generated QR receipt card](./docs/screenshots/finish-card-qr.png) |

---

## 6. Verifiable Session & Prompt-Usage Metrics

Every session ran via `junie --trust-project --log-prompt-usage --output-format=json` with `Junie 26.12.2 (4327.12)`:

| Pass | Junie Session ID | Mode & Commit | Models Routed by Junie | LLM Calls | Output Tokens | Cache Read Tokens | Cost (USD) | Outcome |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| **1. Booth Audit & Test Suite** | `session-261225-062808-s5fa` | `--task` → [`1260a36`](../../commit/1260a36) | `gpt-6.1-terra` (56), `gpt-6-luna` (153) | 209 | 45,364 | 2,563,978 | $0.5866 | 6 files changed (`+673 / -118`), 16 automated tests passing |
| **2. Release-Readiness Review** | `session-261225-063753-14z7` | `--review` (read-only audit of `1260a36`) | `gpt-6.1-terra` (52), `gpt-6-luna` (157), `gpt-5.4-nano` (2) | 211 | 39,317 | 2,524,423 | $0.5909 | Verdict: `Needs changes` — 1 Critical, 7 Medium, 1 Low reproduced |
| **3. Review Remediation** | `session-261225-064502-1dn1` | `--task` → [`c5d38b6`](../../commit/c5d38b6) | `gpt-6.1-terra` (105), `gpt-6-luna` (262) | 367 | 62,103 | 4,438,703 | $0.9797 | 9 files changed (`+713 / -154`), expanded to 28 regression tests |
| **Total** | **3 real Junie CLI sessions** | **2 verified code commits + 1 review** | Multi-tier routing (`terra` + `luna` + `nano`) | **787** | **146,784** | **9,527,104** | **$2.1573** | **28/28 tests pass, clean build & browser checks** |

---

## 7. Verification Performed After the Final Junie Pass

All checks below were executed directly after commit `c5d38b6`:

- **TypeScript & Production Bundle**: `npm run typecheck && npm run build` — **PASS** (`dist/licenses/qrcode.txt` emitted cleanly, zero TypeScript errors).
- **Automated Booth Suite (`npm test`)**: **28 / 28 PASS** (`~155 ms`, zero added npm dependencies) covering per-tempo ranking isolation, corrupt/oversized storage & JSON import defense, durable recovery journaling & replay, mixed-transport cross-tab deduplication, superseded QR card race protection, fixed `1280×720` viewport fairness, 4-tempo BPM countdowns, 90-second round cap under hitstop/slow frames, fatal-frame early exit, mobile rotation pause/resume, and Web Audio unlock/resume/voice isolation.
- **Headless Chromium Multi-Viewport Layout Probe**: **PASS** across 10 viewports (`667×375` compact mobile landscape through `1920×1080` desktop) with zero HUD-to-arena overlap.
- **Headless Chromium Mobile Landscape Gate Check**: **PASS** — portrait mobile blocks game start, landscape unlocks cleanly, rotating mid-run pauses the round clock (`1:27` held steady), 0 JS exceptions.
- **Headless Chromium Multilingual Pixel-Font & Dual-Screen Check**: **PASS** — offline bundled fonts (`Press Start 2P`, `Galmuri11`, `DotGothic16`, `Fusion Pixel 12px Proportional SC/TC`) rendered Latin, Korean, Japanese, and Chinese callsigns identically on both the game HUD and `?mode=board` TV view with 0 JS exceptions.
- **Simulation Invariant Probes**: **PASS** across 4-tempo countdown durations (`108 / 128 / 148 / 168 BPM`), identical `5`-dash arena span across 7 desktop/mobile viewports, landing shockwave radii, power-up defenses, enemy arena clamping, and 90-second music phase transitions.
- **Post-Pass Fairness Update (`56bb92e`)**: Added a 3-second 12 o'clock boss spawn telegraph (`52–55s`) plus 1.0-second arrival contact grace in `src/game/engine.ts` and a 29th regression test in `tests/booth.test.mjs` — current `main` runs **29 / 29 PASS** (`npm run typecheck && npm test && npm run build`).

---

## 8. Key Takeaways for AI-Assisted Engineering

1. **Guidelines pay off immediately**: Putting explicit invariants in `.junie/guidelines.md` kept all three Junie sessions aligned on zero-dependency constraints, fixed logical world coordinates, and English-only UI rules without drifting into visual or gameplay rewrites.
2. **Never skip `--review` on AI-authored hardening**: Pass 1's own storage-recovery fallback looked reasonable in diff review and passed 16 unit tests, yet Pass 2's adversarial `--review` proved it could wipe a booth leaderboard after a transient read error.
3. **Turn every review finding into a permanent test**: Locking all 9 review findings into `tests/booth.test.mjs` took the suite from 16 to 28 tests in under 160 ms total runtime, making future booth iterations fast and safe.
