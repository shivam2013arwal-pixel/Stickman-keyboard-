# 📋 GAME METADATA — Stickman Keyboard Fighter (Typing Beat 'Em Up)

> Reference: "Keyboard Warrior Stickman" combat video (youtu.be/NcyOPqRyVx0).
> This document is the single source of truth for the regenerated game.
> ONE adaptation allowed: **portrait / vertical mobile layout** (per user).

---

## 1. Identity

| Field | Value |
| --- | --- |
| Title | STICKMAN KEYBOARD FIGHTER |
| Subtitle | TYPING BEAT EM UP |
| Genre | Typing beat 'em up (type-to-combo fighter) |
| Orientation | **Portrait / vertical only (mobile)** |
| Input | On-screen glowing QWERTY (mobile) + physical keyboard (desktop) |
| Persistence | localStorage: settings, campaign progress |
| Inspiration | Type prompts → execute combo strings; Devil May Cry-style spectacle |

## 2. Core combat rules (exact reference mechanics)

1. **Every correct letter = an immediate jab** (animation + chip damage + spark + typing click).
2. **Space after a word = heavy strike** (bigger damage, damage number, hit label KICK!/PUNCH!).
3. **Finishing the last word of a passage = FINISHING MOVE** (always a Special attack).
4. **Passage floats top-center** — typed letters dimmed, **next letter in a pulsing RED box**.
5. **Typo** → breaks style streak (rank drops), combo −1, error sound.
6. **Style rank** from clean-word streak: D (0) → C (3) → B (6) → A (10) → S (15) → SS (22).
7. **Enemy windup** → red warning banner + arena pulse + held punch pose. Window:
   Easy/Dojo 2000 ms → … → Hard/Boss 1200 ms.
8. **BLOCK**: finish a CLEAN word during the windup window → attack cancelled, "BLOCKED!" + block sound.
   There is NO random auto-block — an unblocked enemy hit always lands.
9. **Campaign typo counterattack**: in Classic Campaign a typo triggers an immediate enemy
   counterattack (1.5 s cooldown). Quick Fight: typo only breaks the streak.
10. Clean word (completed with zero typos since previous word) increments streak; word must be
    clean for the block to count too.

## 3. Modes

### 3.1 Classic Campaign
- **5 levels, unlock sequentially**, progress saved (`skf_progress`).
- **3 encounters (rivals) per level.** Rival HP resets each encounter; player HP carries over.
- Clearing an encounter (wave) in campaign → **heal +30** (capped at level max).
- Defeating all 3 rivals → level cleared → next level unlocks.

| # | Level | Player HP | Enemy hit | Theme (bg) |
| --- | --- | --- | --- | --- |
| 1 | The Dojo | 100 | 5 | warm wood brown |
| 2 | Rooftop Sunset | 100 | 5 | orange/purple sunset |
| 3 | Neon Alley | 100 | 10 | dark purple + cyan neon |
| 4 | Frozen Temple | 60 | 12 | ice blue / white |
| 5 | Shadow Lord's Lair (BOSS) | 3 | 1 | dark red/black |

- **Boss rules (sudden death)**: player 3 HP, enemy hits cost 1, no healing, boss has **3 HP**
  and takes **1 damage per word strike** (letters are visual only vs boss) → three hits to win.
- Passage per level: L13 easy words · L24 mixed · L3–L5 4–5 medium/hard words.

### 3.2 Quick Fight
- Setup screen: **Typing pace** + **Difficulty**, then START.
- Three rivals, one run; rival HP carries? No — rival HP resets per encounter, player HP persists (no between-encounter heal in quick fight).

| Pace | Passage | Enemy attack speed |
| --- | --- | --- |
| Beginner ·20 WPM | 3 easy words | see difficulty |
| Steady ·35 WPM | 4 mixed words | see difficulty |
| Swift ·60 WPM | 5 medium/hard words | see difficulty |

| Difficulty | Enemy hit | Windup window | Attack tick |
| --- | --- | --- | --- |
| Easy | 5 | 2000 ms |1400 ms, chance4% |
| Normal | 10 |1600 ms |900 ms, chance7% |
| Hard | 12 |1200 ms |550 ms, chance11% |

- Campaign attack cadence by level: L1→Easy-like … L5→Hard-like (see THREATS table in code).

## 4. Screens (flow)

```
MENU ──► CLASSIC CAMPAIGN ──► level list ──► FIGHT
     ──► QUICK FIGHT ──────► pace+difficulty ──► FIGHT
     ──► SETTINGS (back)
     ──► HOW TO PLAY (back)

FIGHT ──► countdown 3-2-1-GO ──► play
       ──► ⏸ pause ("READY WHEN YOU ARE": Resume / Quit)
       ──► rival HP0 ──► "RIVAL DOWN!" notice ──► next encounter (countdown again)
       ──► all3 rivals ──► FIGHT COMPLETE overlay
       ──► player HP0 or timer0 (lower HP loses) ──► DEFEAT overlay
       overlays: WPM · Accuracy · Best combo · PLAY AGAIN / MENU
```

## 5. HUD (portrait, top → bottom)

1. **Top row**: `You [green HP bar] {hp} HP` … `Rival{enc}/3 [green HP bar] {hp}%`
2. **Passage pill** (top-center of arena): full passage, typed dim, **next letter red box**
3. **Badge row** (center): `[combo COMBO]` + `[rank]` (D…SS, colored)
4. **Arena**: stickmen, impact starburst, floating damage, hit labels (KICK!/PUNCH!/BLOCKED!/OUCH!),
   comic `N HIT COMBO!` burst, `✨Special` pill, warning banner, RIVAL DOWN notice
5. **Stats block** (bottom-left, reference style):
   ```
   12 GOOD / 3 MISS / 96% / 0:46        ← accuracy + time remaining m:ss
   000,123                              ← big padded score
   [⏸ pause]
   ```
6. **Status chips**: `Health ❤100%` · `Type: {word w/ red-boxed next letter}` · `Mode: CAMPAIGN|QUICK`
7. **On-screen keyboard** (portrait requirement): cyan-glow shell, orange next-key highlight,
   SPACE/ENTER/⌫/⇧/🌐. Keys: SPACE = confirm word, ENTER = new passage, ⇧/🌐 = hint toggle.

## 6. Scoring & stats

- Score += chip damage (1/letter) + strike damage + finisher (shown padded, comma-grouped).
- `GOOD` = correct chars, `MISS` = wrong chars, accuracy = good/total.
- **WPM** = (correct chars ÷5) ÷ fight minutes, frozen at finish.
- Best combo = highest passage-combo during the run.

## 7. Settings (localStorage `skf_settings`)

| Setting | Effect |
| --- | --- |
| Combat sounds | master SFX on/off |
| Campaign music | local music track play on/off |
| Sound volume |0–100 |
| Music volume |0–100 |
| Typing clicks | per-letter click sound on/off |
| Reduce motion & effects | disables CSS animations (class `.rm`) |
| Reduce hit flashes | flashes/shake forced to0 |
| Music picker | choose local MP3/WAV/OGG (plays locally) |

## 8. Words & passages

- Pools: `WORDS_EASY` / `WORDS_MED` / `WORDS_HARD` (all a-z) from `src/game/data.ts`.
- Passage = array of words joined by single spaces; typed string is sanitized
  (lowercase, strip non a-z, collapse double spaces) — `resolveTyping()` is authoritative.

## 9. Audio (WebAudio, `src/game/audio.ts`)

sfx: punch · kick · crit · combo · hurt · block · dodge · special · victory · defeat ·
click · type · error · countdown · go.

## 10. Bug fixes required in this regeneration (glitch list)

| # | Bug (old build) | Fix |
| --- | --- | --- |
| 1 | **Enemy HP reached0 but no VICTORY — fight never ended** (AI/practice) | encounter/victory chain effect + `finish()` guarded by stateRef |
| 2 | Enemy hits randomly auto-blocked/dodged (35%/20%) — warning felt fake | removed; block ONLY by clean word during windup |
| 3 | Double result set races (timer vs death) | single `finish(outcome)` with result guard |
| 4 | WPM/accuracy recomputed after result | frozen inside `finish()` |
| 5 | Pause didn't exist; timer/AI ran freely | pause state guards timer, AI, typing, windup; windup cancelled on pause |
| 6 | Typo counterattack spam (campaign) |1.5 s cooldown |
| 7 | Passage overflow on small screens | wrap max2 lines, smaller font |
| 8 | Stuck enemy pose after windup cancelled | reset paths clear pose + pending timeout (reset/finish/pause/quit) |
| 9 | letter-strike chips applied after fight end | handleType guarded by result/paused/countdown |
| 10 | Encounter transition left stale state (typed/timer/warn) | full re-init per encounter |
| 11 | Countdown: enemy could windup/attack | guards in windup start + landing + interval |
| 12 | Boss HP/dmg rules missing | level config: boss3HP,1dmg/word, player3HP, no heal |

## 11. Tech / build

- Next16 + React19, Tailwind4, portrait `h-[100dvh]`, max-w440.
- Pure engine: `src/game/typing.ts` (`resolveTyping`, `styleRank`) — unit tested.
- Campaign config: `src/game/campaign.ts` (LEVELS, PACE, THREATS, passages, persistence).
- Canvas: `src/game/StickmanCanvas.tsx` (transparent, themed bg from page).
- REST/Socket.IO server (server.js) retained but **not referenced by UI** (reference game is single-player).
- Gates: `tsc0 · eslint0 · npm test · build · build:android · cap sync`.
