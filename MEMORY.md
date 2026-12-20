# Session Memory

## Current State
_What is being worked on right now, what is unfinished, and the immediate next steps._

**REFERENCE-VIDEO MECHANICS ADDED (latest) and verified live.** User provided the long-missing reference video: https://youtu.be/NcyOPqRyVx0 → **"Keyboard Warrior Stickman — Typing Beat Em Up"** by Good Knight Collective (Steam app 4691530,22s combat clip by AlexEValdez). Could not watch the video itself; extracted spec from title/description + web research +4 Steam screenshots (image-search/keyboard-warrior-stickman-*.jpg): type→combo beat-em-up, per-letter strikes, passage with boxed next letter, clean-word-streak style rank D/C/B/A/S/SS (thresholds3/6/10/15/22), opponent windup→finish clean word to block, GOOD/MISS HUD. Implemented in our PORTRAIT mobile game (keeping user's meadow/screenshot visual spec): (1) `letterStrike()` jab per correct letter (140ms anim throttle,1 chip dmg local-only online excluded, sfx.click); (2) floating `.passage` over arena — typed dimmed, next letter red pulsing box; Type box next letter also red-boxed `.next-ch`; (3) `startEnemyWindup()` AI-only telegraph (punch pose held, warn banner + arena red pulse, dur 2000/1600/1200ms by difficulty) → `tryBlock()` cancels pending hit on clean word ("BLOCKED!" + sfx.block); typo breaks `streak` instantly; (4) `styleRank()` in typing.ts + tests; score box now Score / Combo·Rank / G-M line; (5) guards: no windup during countdown, landing checks result/screen/countdown. Gates tsc0 lint0 **18/18 tests**, build+build:android+sync OK, server restarted (game-server-09a82bf4 pid12028) — served chunk3j1nqj1jy7eze.js verified contains BLOCKED/ENEMY ATTACK/passage/warn-banner; CSS verified. Nothing committed (not authorized). Online mode intentionally excludes letter-chip dmg (server-authoritative HP) and windup-block (can't predict opponent timing).

**Prior: bug fix "word type hota hai par fight nahi hoti"** — old `newWords > prevWords && v.endsWith(" ")` impossible with single-char appends (trim hides trailing space). Fixed via pure `resolveTyping()` (src/game/typing.ts) +12 regression tests; wired into handleType. /tmp/orig had the SAME bug.

**PHASE COMPLETE (prior) — NEW portrait typing-keyboard fight game (screenshot spec) SHIPPED.** Branch arena/374917e3-stickman-keyboard; REST E2E PASS10/10 earlier; nothing committed (not authorized).

## Task
Typing-keyboard fight game: VERTICAL/portrait, gameplay = typing words on an on-screen glowing QWERTY keyboard, bright light aesthetic exactly like the reference screenshot (top HUD Player1 [green HP] 99 TIME Player2, comic "3 HIT COMBO!", Score/Combo box, meadow arena + black stickmen + white starburst + "KICK!", status row Health/Type/Mode, dark keyboard with cyan glow + orange next-key). Supersedes all earlier directions (old original UI rejected; Phaser d-pad game rejected).

## User Constraints & Corrections
- **"old wala nahi chahiye, new me he"** — do NOT ship the old original UI; new bright portrait look per screenshot. Old ENGINE logic may be reused internally (it was).
- Typing on mobile keyboard = core gameplay; glow/light effects like screenshot.
- **Vertical/portrait orientation required** (android manifest = portrait).
- Commit only if authorized — **NOT committed**.
- Fix errors rather than hiding them; no `|| echo` masking in CI.
- Reference video never received; screenshot is the visual spec.

## Workspace
- /home/user/Stickman-keyboard- — branch arena/374917e3-stickman-keyboard; all source untracked (only zip f4b4f81 tracked);17 untracked root entries.
- **src/app/page.tsx (834 lines)** — menus (old structure/copy, Hinglish howto) + PORTRAIT fight screen per screenshot + typing engine: countdown3-2-1-GO,99s timer, doAttack (score+hitLabel+comboFx), doEnemyAttack, AI typer, practice, REST online (myIndex-correct poll incl. lobby→fight switch, winner-by-index), derived `acc`, uiRef/stateRef for fresh closures, no text input (custom keyboard + physical keydown only → old double-key bug gone). `handleType` delegates to `resolveTyping` (wordCompleted→light attack, challengeCompleted→combo+reset).
- **src/game/typing.ts + typing.test.ts** — pure typing decision logic (resolveTyping: wordCompleted/challengeCompleted; styleRank D/C/B/A/S/SS at3/6/10/15/22) — THE bug fix for "no fight on word" + rank.18 tests total (13 typing +5 backend).
- **Reference video (finally received):** https://youtu.be/NcyOPqRyVx0 = "Keyboard Warrior Stickman" combat clip (Good Knight Collective). Screenshots in image-search/. Implemented: letterStrike per letter, floating passage+boxed next letter, AI windup→block window, style rank, G/M in score box.
- **src/game/MobileKeyboard.tsx** — glowing QWERTY: rows q-p/a-l/z-m, ⇧/⌫/🌐/SPACE/ENTER; orange `kb-hot` on nextChar (letters AND space); pointerdown press (preventDefault), disabled during countdown/result; ⇧/🌐 toggle highlight.
- **src/game/StickmanCanvas.tsx** — MODIFIED: transparent canvas (page paints meadow via .fight-bg + cloud divs), black stickmen (#161616, glow headband/eyes keep identity), comic white starburst impact, particles/dmgNums normalized from400×240 design space, stateRef synced via effect (lint).
- **src/app/globals.css** — .fight-bg (url /bg/meadow.png cover), .cloud-drift (animated divs), .avatar-tile, .hp-bar/.hp-fill(.low), .time-block, .combo-burst (pop+fade, red number/yellow text, black stroke), .hit-label (left/right/enemy), .score-box, .status-chip, .type-box (.word .done green), .mini-btn, .kb-shell (cyan glow), .kb-key/.kb-hot (orange pulse)/.kb-space/.kb-enter.
- **backend/rest-api.js** — NEW: /api/rooms (create/join/match/poll/attack/leave; winner=side INDEX; dmg clamp1-35; log {from,dmg,kind,at}) + /api/health (pg check if DATABASE_URL else ok). Served by server.js (`req.url.startsWith("/api/")` intercept BEFORE Next handle).
- **server.js** — intercepts /api → rest-api; Next handler otherwise; Socket.IO unchanged.
- **src/app/api/ DELETED** — Next route handlers can't coexist with `output:"export"` (dynamic must be static string literal → conditional impossible; also stale .next/types break tsc). This solved build:android vs api.
- **src/game/phaser/ + vitest.smoke.config.ts + scripts/ + public/sprites/ DELETED** (rejected d-pad game + sprite pipeline). package.json: phaser dep gone, test=`vitest run`, assets script gone. vitest.config exclude removed.
- **android/AndroidManifest.xml** — screenOrientation="portrait" ✓. CI workflow step renamed "Unit + integration tests".
- **README.md** — REWRITTEN for portrait typing game (commands, architecture, online = server.js REST, APK offline caveat, testing notes).
- /tmp/orig/ — extracted original zip (reference for restored engine; page.tsx now superseded by rewrite).
- Screenshot spec: /tmp/arena-coding-uploads/file_000000003c4c8208b2b77467f250aada.png

## Actions Taken
- Restored old page/StickmanCanvas/api routes from /tmp/orig (superseded by rewrite; api routes DELETED again in favor of server.js REST).
- Read old engine fully; wrote new page.tsx (portrait fight + ported engine); wrote MobileKeyboard.tsx; rewrote globals.css.
- Adapted to CURRENT repo APIs (old zip page expected different audio/data): sfx keys = punch/kick/crit/combo/hurt/block/dodge/special/victory/defeat/click/type/error/countdown/go (select→click, hit→hurt, lose→defeat); NO pause/resume/stop/playMusic exports — music player fully local via musicAudioRef + URL.createObjectURL; Fighter has no `stars` (power→⚡ stars).
- Fixes while porting: winner-by-name→by-index (server+client), dmg clamp2-25→1-35 (server matches client), myIndex actually used (poll me/opp mapping, attack playerIndex, randomMatch uses r.matched), poll reads room.log (players have no .last), lobby→fight switch in poll (screen online+fight both poll), setResult outside setState-updater (queueMicrotask/timer), accuracy derived in render (no state/effect), Nav module-scope, refs synced via effects, sfx/accuracy/lint issues cleared.
- Deleted phaser game + sprites + smoke config; package.json/vitest.config cleanup; manifest portrait; README rewrite.
- Gates: tsc0, eslint0, npm test5/5, npm run build OK, build:android OK (out/ with kb-shell+fight-bg CSS), cap:sync OK.
- Restarted prod server (game-server-73ac84ed, pid9884, port3000, NODE_ENV=production): GET /200, health {ok:true}, CSS bundle contains fight styles, REST create/leave work.
- **REST E2E PASS10/10** (/tmp/rest-e2e.mjs, deleted): create6-digit, join→fighting, dup names OK, clamp (200→35, hp65), KO loop, winner===1 (index not name), status finished, log from=1, poll echo, health ok.

## External Sources
None this phase.

## Errors & Dead Ends
- **`export const dynamic` must be a static string literal** — conditional `STATIC_EXPORT ? "force-static" : "force-dynamic"` fails Next compile. Combined with `output:"export"` POST ban → solved by DELETING src/app/api entirely and serving REST from server.js. Do NOT re-add Next route handlers.
- Stale `.next/types/validator.ts` references deleted routes → tsc fails until `rm -rf .next` + rebuild.
- Old zip page expected audio API that doesn't exist in this repo (playMusic/pause/resume/stop, sfx.select/hit/lose, Fighter.stars, playMusicFile(file,cb)) — adapt to repo's actual exports (listed above).
- KO test math: clamp35 means100hp needs3 hits from70-damage attacks — test error, not code error.
- Browser E2E impossible (playwright CDN blocked, no system browser) — verification = unit/integration + curl + CSS-bundle greps only. Visual check is manual.
- Historical (still valid): Capacitor CLI9 needs Node≥24 (pinned v8); globalThis overrides break Vite runner; phaser gone so phaser-specific pitfalls moot; node-canvas no cairo; pip PEP668 --break-system-packages.

## Key Results
- **FINAL GATES (this phase): tsc=0, eslint=0, npm test5/5 (backend sockets only — phaser tests deleted), npm run build OK, npm run build:android OK → out/ (static, no api routes), cap:sync OK, REST E2E10/10, prod server live :3000.** CI runs typecheck/lint/test/build/build:android/sync/gradle.
- REST contract (served by server.js): POST /api/rooms {action:create|join|match|poll|attack|leave} → {code,room,...}; attack {code,playerIndex,damage(1-35),kind}; winner=side index (0|1); log[{from,dmg,kind,at}]; GET → summaries; GET /api/health.
- Engine facts: challenge = genChallenge(diff)4 words; type word + SPACE = light attack (8% special); finish4 = combo attack, every3rd combo = SPECIAL; ENTER = new words; combo reset on wrong char; AI delays1400/900/550ms; timer99; RAGE <30%; score += damage; acc = correct/total (derived).
- Online flow: create(index0)/join(index1)/randomMatch(matched?1:0) → screen "online" (countdown null) → poll(700ms, lobby+fight) sees status fighting → setScreen fight + countdown3; poll maps players[myIndex]↔playerHp; enemy attack = last log entry with from≠myIndex (lastLogAtRef dedupe); winner===myIndex → result.
- Fight layout (portrait, max-w440, h-100dvh): HUD(avatar|Player1+HP|TIME|Player2+HP|avatar) → arena(flex-1: combo-burst, score-box, hit-label, special pill, ✕↻, AI strip, countdown, result) → status row(grid1fr/1.6fr/1fr: Health❤|Type box|Mode PVP/AI/PRACTICE) → MobileKeyboard (mx-2 mb-2).
- Environment: next16.4.6, react19.2.6, vitest5.1.2, socket.io4.8.4, @capacitor/*8.7.1 (NO phaser), node v22.22.3, npm10.9.8; server process game-server-73ac84ed (pid9884, port3000, NODE_ENV=production npm start).
- Decisions: commit only if authorized (NOT committed); meadow.png = fight background (page-level, canvas transparent); "Vortex"=Vertical; online multiplayer needs the Node server (APK shows friendly offline message).
