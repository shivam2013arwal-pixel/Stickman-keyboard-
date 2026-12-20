# ⌨️ Stickman Keyboard Fighter

**Type-to-fight, portrait mode.** A bright, vertical typing battle game —
challenge words appear, you type them on the glowing in-game QWERTY keyboard,
and every word lands a punch or kick on the stickman opposite you.

- 📱 **Portrait / vertical** layout (Android activity locked to portrait)
- ⌨️ **On-screen keyboard** with a cyan glow and an **orange next-key hint**
  (desktop players can also just type on their physical keyboard)
- 🟢 **Screenshot-style HUD** — Player 1 / big `99 TIME` / Player 2, green HP
  bars, comic `3 HIT COMBO!` bursts, `KICK!` / `PUNCH!` labels, Score + Combo box
- ☀️ **Bright meadow arena** — blue sky, drifting clouds, black stickmen,
  white comic impact starbursts
- 🤖 **AI opponents** (Easy → Hard) + **PRACTICE** mode (no stress)
- 🌐 **Real online multiplayer** — 6-digit rooms, server-authoritative HP sync
- 🎵 Local music player (MP3/WAV/OGG from your phone) + SFX volume controls
- 5 fighters, 7 arenas, combos, special moves, critical hits, RAGE mode

## How to play

1. The fight screen shows the current word in the **Type:** box — the orange
   key on the keyboard is the next letter.
2. Type the word, then **SPACE** → attack lands.
3. Finish all 4 words for a **COMBO** attack (every 3rd combo = Special Move).
4. Mistakes break your combo. Fast + accurate typing = more damage & crits.
5. Reduce the enemy to 0 HP before the 99-second timer runs out.
   Below 30% HP you enter **RAGE** mode.
6. `ENTER` = new words. `⌫` = backspace. The 🌐/⇧ keys toggle the next-key hint.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Dev server (custom Next + Socket.IO server on one port) |
| `npm run build` + `npm start` | Production build + serve (multiplayer works here) |
| `npm run typecheck` / `npm run lint` / `npm test` | tsc / eslint / vitest |
| `npm run build:android` | Static export (`out/`) for the APK |
| `npm run cap:sync` | Copy `out/` into the Android project |
| `npm run android` | build:android + cap:sync (then open Android Studio) |

## Architecture

```
src/app/page.tsx           — menus + portrait fight screen + typing engine
src/app/globals.css        — meadow/HUD/combo/keyboard styles
src/game/MobileKeyboard.tsx— glowing on-screen QWERTY (touch) keyboard
src/game/StickmanCanvas.tsx— procedural stickman canvas (anim states, FX)
src/game/data.ts           — fighters, arenas, word lists, challenge generator
src/game/audio.ts          — WebAudio SFX + local music file helpers
server.js                  — custom server: Next handler + /api REST + Socket.IO
backend/rest-api.js        — /api/rooms (create/join/match/poll/attack/leave)
backend/sockets.js         — Socket.IO realtime layer (legacy/alternative)
android/                   — Capacitor project (portrait, fullscreen)
```

### Online multiplayer

The lobby REST API (`/api/rooms`) is served by **server.js**, not by Next
route handlers — the APK build uses `next build` with `output: "export"`,
which cannot host route handlers. So:

- Web (`npm run dev` / `npm start`): full multiplayer, server-authoritative
  HP, winner-by-side-index, damage clamped 1–35 to match the client.
- APK (`out/`): offline vs AI/practice works; online shows a friendly
  "server offline" message (the packaged app cannot run the Node server).

## Testing

- `backend/sockets.test.mjs` — Socket.IO room lifecycle, hit relay, rate limits
- REST E2E — create → join → poll → attack → KO → `winner === side index`
  (verified with curl/node against the running server)

> Note: no browser automation runs in this environment — visual verification
> of the fight screen is manual (open `http://localhost:3000`).
