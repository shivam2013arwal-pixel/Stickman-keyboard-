"use client";
/* Lobby menus -> Phaser fight (see GAME rebuild: frame-by-frame sprites,
   core.ts engine, ai.ts tiers, NetClient online rooms). */
import { useMemo, useRef, useState } from "react";
import GameRoot from "@/game/fight/GameRoot";
import { NetClient, type JoinResult } from "@/game/fight/net";
import type { Tier } from "@/game/fight/ai";
import { FIGHTERS, ARENAS } from "@/game/data";
import { sfx } from "@/game/audio";

type Screen = "home" | "ai" | "online" | "game";

interface GameCfg {
  mode: "ai" | "practice" | "online";
  tier: Tier;
  fighter: number;
  oppFighter: number;
  arena: string;
  net?: NetClient;
  code?: string;
  seat?: string;
  index?: number;
}

const DIFFICULTIES: { tier: Tier; label: string; sub: string }[] = [
  { tier: "easy", label: "EASY", sub: "Slow rookie" },
  { tier: "med", label: "NORMAL", sub: "Balanced pro" },
  { tier: "hard", label: "HARD", sub: "Punishing master" },
];

function randomArena() {
  return ARENAS[Math.floor(Math.random() * ARENAS.length)].id as string;
}
function otherFighter(me: number) {
  const i = (me + 1 + Math.floor(Math.random() * (FIGHTERS.length - 1))) % FIGHTERS.length;
  return i === me ? (i + 1) % FIGHTERS.length : i;
}
function fighterIndexById(id: string) {
  const i = FIGHTERS.findIndex((f) => f.id === id);
  return i >= 0 ? i : 0;
}

export default function Home() {
  const [screen, setScreen] = useState<Screen>("home");
  const [fighter, setFighter] = useState(0);
  const [gameCfg, setGameCfg] = useState<GameCfg | null>(null);
  const [runId, setRunId] = useState(0);
  const [result, setResult] = useState<string | null>(null);

  // online lobby state
  const [onlineStatus, setOnlineStatus] = useState<string>("");
  const [roomCode, setRoomCode] = useState<string>("");
  const [joinCode, setJoinCode] = useState("");
  const [waiting, setWaiting] = useState(false);
  const netRef = useRef<NetClient | null>(null);
  // deterministic, render-pure display name (handlers may use anything)
  const name = `Player${100 + fighter * 7}`;
  const fighterId = FIGHTERS[fighter].id;

  const startLocal = (mode: "ai" | "practice", tier: Tier) => {
    sfx.click();
    setResult(null);
    setGameCfg({
      mode, tier,
      fighter,
      oppFighter: otherFighter(fighter),
      arena: randomArena(),
    });
    setRunId((n) => n + 1);
    setScreen("game");
  };

  const ensureNet = async (): Promise<NetClient | null> => {
    if (netRef.current) return netRef.current;
    const net = new NetClient();
    try {
      await net.connect();
      netRef.current = net;
      return net;
    } catch {
      setOnlineStatus("Cannot reach the game server.");
      net.disconnect();
      return null;
    }
  };

  const beginOnline = (
    net: NetClient, r: JoinResult, index: number, oppFighterId?: string,
  ) => {
    if (!r.code || !r.seat) {
      setOnlineStatus(r.error ?? "Room failed.");
      setWaiting(false);
      return;
    }
    const oppId = oppFighterId
      ?? r.room?.players.find((p) => p.index !== index)?.fighter
      ?? "shadow";
    setResult(null);
    setGameCfg({
      mode: "online", tier: "med",
      fighter,
      oppFighter: fighterIndexById(oppId),
      arena: r.room?.arena ?? randomArena(),
      net, code: r.code, seat: r.seat, index,
    });
    setRunId((n) => n + 1);
    setWaiting(false);
    setScreen("game");
  };

  const quickMatch = async () => {
    const net = await ensureNet();
    if (!net) return;
    sfx.click();
    setOnlineStatus("Finding an opponent…");
    setWaiting(true);
    const r = await net.match(name, fighterId, randomArena());
    if (r.error) {
      setOnlineStatus(r.error); setWaiting(false); return;
    }
    if (r.matched) { setOnlineStatus(""); beginOnline(net, r, r.index ?? 1); return; }
    setOnlineStatus(`Searching… your code ${r.code} (you'll fight when someone joins)`);
    const off = net.on("opp:joined", ((p: { player: { fighter: string } }) => {
      off();
      setOnlineStatus("");
      beginOnline(net, { ...r, index: 0 }, 0, p.player.fighter);
    }) as never);
    // safety: stop waiting if user leaves
    setTimeout(() => { if (screen !== "online") off(); }, 120000);
  };

  const createRoom = async () => {
    const net = await ensureNet();
    if (!net) return;
    sfx.click();
    setOnlineStatus("Creating room…");
    const r = await net.create(name, fighterId, randomArena());
    if (r.error) { setOnlineStatus(r.error); return; }
    setRoomCode(r.code ?? "");
    setWaiting(true);
    setOnlineStatus("Waiting for opponent — share the code!");
    const off = net.on("opp:joined", (() => {
      off();
      setOnlineStatus("");
      beginOnline(net, { ...r, index: 0 }, 0);
    }) as never);
  };

  const joinRoom = async () => {
    const net = await ensureNet();
    if (!net) return;
    sfx.click();
    setOnlineStatus("Joining…");
    const r = await net.join(joinCode.trim(), name, fighterId);
    if (r.error) { setOnlineStatus(r.error); return; }
    setOnlineStatus("");
    beginOnline(net, r, r.index ?? 1);
  };

  const leaveOnline = () => {
    const net = netRef.current;
    if (net && roomCode) {
      const seat = gameCfg?.seat;
      if (seat) net.leave(roomCode, seat);
      net.disconnect();
    }
    netRef.current = null;
    setRoomCode(""); setWaiting(false); setOnlineStatus("");
  };

  const goHome = () => {
    leaveOnline();
    setResult(null);
    setScreen("home");
  };

  const rematch = () => {
    sfx.click();
    if (gameCfg?.mode === "online" && gameCfg.net && gameCfg.code && gameCfg.seat) {
      setResult(null);
      gameCfg.net.rematch(gameCfg.code, gameCfg.seat);
      // scene resets itself on match:reset (opponent may also trigger it)
      return;
    }
    // local modes: fresh boot
    setResult(null);
    setRunId((n) => n + 1);
  };

  const onGameEnd = (label: string) => setResult(label);
  const onGameReset = () => setResult(null);

  /* ------------------------------------------------------------ screens -- */

  const card = "rounded-2xl border border-white/10 bg-white/5 p-4";

  if (screen === "game" && gameCfg) {
    return (
      <div className="relative h-[100dvh] w-full overflow-hidden bg-black">
        <GameRoot
          key={undefined}
          runId={runId}
          config={gameCfg}
          onEnd={onGameEnd}
          onReset={onGameReset}
        />
        {result && (
          <div className="absolute inset-0 z-20 grid place-items-center bg-black/75 px-6">
            <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-neutral-900 p-7 text-center">
              <div
                className={`text-4xl font-black tracking-tight ${
                  result.includes("WIN") ? "text-yellow-400"
                    : result.includes("LOSE") ? "text-red-400"
                    : "text-white"
                }`}
              >
                {result}
              </div>
              <div className="mt-2 text-sm text-white/50">
                {gameCfg.mode === "online"
                  ? `Room ${gameCfg.code}`
                  : gameCfg.mode === "ai"
                    ? `${gameCfg.tier.toUpperCase()} match`
                    : "Practice"}
              </div>
              <div className="mt-6 flex gap-3">
                <button
                  onClick={rematch}
                  className="flex-1 rounded-xl bg-orange-600 py-3 font-black active:scale-95"
                >
                  REMATCH
                </button>
                <button
                  onClick={goHome}
                  className="flex-1 rounded-xl bg-white/15 py-3 font-black active:scale-95"
                >
                  MENU
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (screen === "ai") {
    return (
      <Shell title="VS CPU" onBack={() => setScreen("home")}>
        <p className="mb-4 text-sm text-white/50">Pick your rival&apos;s skill level.</p>
        <div className="grid gap-3">
          {DIFFICULTIES.map((d) => (
            <button
              key={d.tier}
              onClick={() => startLocal("ai", d.tier)}
              className={`${card} text-left active:scale-[0.98]`}
            >
              <div className="text-lg font-black text-orange-400">{d.label}</div>
              <div className="text-sm text-white/50">{d.sub}</div>
            </button>
          ))}
          <button
            onClick={() => startLocal("practice", "dummy")}
            className={`${card} text-left active:scale-[0.98]`}
          >
            <div className="text-lg font-black text-cyan-400">PRACTICE</div>
            <div className="text-sm text-white/50">Dummy that never fights back</div>
          </button>
        </div>
      </Shell>
    );
  }

  if (screen === "online") {
    return (
      <Shell title="ONLINE" onBack={() => { leaveOnline(); setScreen("home"); }}>
        <p className="mb-3 text-sm text-white/50">
          Playing as <b className="text-white">{name}</b> — fighting for{' '}
          <b className="text-orange-400">{FIGHTERS[fighter].name}</b>
        </p>

        {!waiting && (
          <div className="grid gap-3">
            <button
              onClick={quickMatch}
              className={`${card} text-left active:scale-[0.98]`}
            >
              <div className="text-lg font-black text-orange-400">QUICK MATCH</div>
              <div className="text-sm text-white/50">Pair with anyone searching now</div>
            </button>
            <button
              onClick={createRoom}
              className={`${card} text-left active:scale-[0.98]`}
            >
              <div className="text-lg font-black text-cyan-400">CREATE ROOM</div>
              <div className="text-sm text-white/50">Get a 6-digit code for a friend</div>
            </button>
            <div className={`${card} flex items-center gap-2`}>
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                placeholder="CODE"
                className="min-w-0 flex-1 rounded-lg bg-black/40 px-3 py-2.5 text-center text-lg font-black tracking-[0.3em] text-white outline-none placeholder:text-white/25"
              />
              <button
                onClick={joinRoom}
                disabled={joinCode.length !== 6}
                className="rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-black disabled:opacity-40"
              >
                JOIN
              </button>
            </div>
          </div>
        )}

        {waiting && roomCode && (
          <div className={`${card} text-center`}>
            <div className="text-sm text-white/50">YOUR ROOM CODE</div>
            <div className="my-3 text-5xl font-black tracking-[0.25em] text-yellow-400">
              {roomCode}
            </div>
            <div className="animate-pulse text-sm text-white/70">Waiting for opponent…</div>
          </div>
        )}

        {onlineStatus && (
          <p className="mt-4 rounded-lg bg-black/40 px-3 py-2 text-center text-sm text-white/70">
            {onlineStatus}
          </p>
        )}
      </Shell>
    );
  }

  /* -------------------------------------------------------------- home -- */
  return (
    <Shell>
      <div className="text-center">
        <h1 className="text-3xl font-black italic tracking-tight text-white drop-shadow-[3px_3px_0_#dc2626]">
          STICKMAN
        </h1>
        <h1 className="text-3xl font-black italic tracking-tight text-white drop-shadow-[3px_3px_0_#1d4ed8]">
          KEYBOARD FIGHTER
        </h1>
        <p className="mt-1 text-[11px] font-bold tracking-[0.4em] text-yellow-400">
          FRAME-BY-FRAME BRAWLER
        </p>
      </div>

      {/* fighter select */}
      <div className="mt-6">
        <div className="mb-2 text-xs font-black tracking-widest text-white/40">
          CHOOSE YOUR FIGHTER
        </div>
        <div className="grid grid-cols-5 gap-2">
          {FIGHTERS.map((f, i) => (
            <button
              key={f.id}
              onClick={() => { setFighter(i); sfx.click(); }}
              className={`rounded-xl border-2 p-2 text-center transition ${
                fighter === i
                  ? "border-orange-500 bg-orange-500/15"
                  : "border-white/10 bg-white/5"
              }`}
            >
              <div className="text-2xl">{f.emoji}</div>
              <div className="mt-0.5 truncate text-[9px] font-black text-white/70">
                {f.name.split(" ")[0]}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* modes */}
      <div className="mt-6 grid gap-3">
        <button
          onClick={() => { sfx.click(); setScreen("ai"); }}
          className="rounded-2xl border border-orange-500/40 bg-orange-600/20 p-4 text-left active:scale-[0.98]"
        >
          <div className="text-xl font-black text-orange-400">VS CPU</div>
          <div className="text-sm text-white/50">Offline fight — Easy / Normal / Hard</div>
        </button>
        <button
          onClick={() => { sfx.click(); setScreen("online"); }}
          className="rounded-2xl border border-cyan-500/40 bg-cyan-600/20 p-4 text-left active:scale-[0.98]"
        >
          <div className="text-xl font-black text-cyan-300">ONLINE</div>
          <div className="text-sm text-white/50">Quick match · room codes · rematch</div>
        </button>
        <button
          onClick={() => startLocal("practice", "dummy")}
          className="rounded-2xl border border-white/15 bg-white/5 p-4 text-left active:scale-[0.98]"
        >
          <div className="text-xl font-black text-white">PRACTICE</div>
          <div className="text-sm text-white/50">Warm up against a dummy</div>
        </button>
      </div>

      <p className="mt-6 text-center text-[11px] leading-relaxed text-white/35">
        A/D move · W jump · S guard · J punch · K heavy · L kick
        <br />
        Mobile: on-screen buttons appear during the fight
      </p>
    </Shell>
  );
}

function Shell({
  children, title, onBack,
}: { children: React.ReactNode; title?: string; onBack?: () => void }) {
  return (
    <div className="min-h-[100dvh] w-full bg-[radial-gradient(ellipse_at_top,#1b1035_0%,#07070d_65%)] text-white">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-4 py-5">
        {title && (
          <div className="mb-4 flex items-center gap-3">
            <button
              onClick={onBack}
              className="rounded-xl bg-white/10 px-3 py-2 text-sm font-black active:scale-95"
            >
              ←
            </button>
            <h2 className="text-xl font-black italic tracking-tight">{title}</h2>
          </div>
        )}
        <div className="flex flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}
