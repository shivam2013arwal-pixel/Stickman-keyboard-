"use client";
/* React host for the Phaser fight: mounts the game canvas, feeds a shared
   touch-control state into the scene, and exposes result/rematch callbacks
   to the surrounding lobby UI. Phaser is imported dynamically so the module
   never executes during SSR/static export. */
import { useEffect, useRef } from "react";
import { NEUTRAL, STAGE, type Input } from "./core";
import type { FightConfig } from "./FightScene";

export interface GameRootProps {
  config: Omit<FightConfig, "touch" | "onEnd" | "onReset">;
  onEnd?: (label: string) => void;
  onReset?: () => void;
  /** bumped by the parent to fully remount the game (new match) */
  runId?: number;
}

const BTN =
  "select-none touch-none flex items-center justify-center rounded-xl border-2 " +
  "bg-white/10 border-white/25 text-white font-black backdrop-blur-sm active:bg-white/30 active:scale-95";

export default function GameRoot({ config, onEnd, onReset, runId = 0 }: GameRootProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<Input>({ ...NEUTRAL });
  const cbRef = useRef({ onEnd, onReset });
  const cfgRef = useRef(config);

  // keep latest callbacks/config without writing refs during render
  useEffect(() => {
    cbRef.current = { onEnd, onReset };
    cfgRef.current = config;
  });

  useEffect(() => {
    let game: import("phaser").Game | null = null;
    let cancelled = false;
    const touch = touchRef.current;

    (async () => {
      const [Phaser, { default: FightScene }] = await Promise.all([
        import("phaser"),
        import("./FightScene"),
      ]);
      if (cancelled || !hostRef.current) return;
      const shared: FightConfig = {
        ...cfgRef.current,
        touch,
        onEnd: (label) => cbRef.current.onEnd?.(label),
        onReset: () => cbRef.current.onReset?.(),
      };
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: hostRef.current,
        width: STAGE.w,
        height: STAGE.h,
        backgroundColor: "#05060d",
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
        },
        render: { antialias: true, roundPixels: false },
        scene: [FightScene],
      });
      game.registry.set("fightConfig", shared);
    })().catch((e) => console.error("Phaser boot failed:", e));

    return () => {
      cancelled = true;
      game?.destroy(true);
      game = null;
      (Object.keys(touch) as (keyof Input) []).forEach((k) => { touch[k] = false; });
    };
    // runId forces a full remount for rematches that need a fresh boot
  }, [runId]);

  const hold = (k: keyof Input, v: boolean) => () => {
    touchRef.current[k] = v;
  };

  const btn = (k: keyof Input, label: string, cls = "") => (
    <button
      className={`${BTN} ${cls}`}
      onPointerDown={(e) => { e.preventDefault(); hold(k, true); }}
      onPointerUp={hold(k, false)}
      onPointerLeave={hold(k, false)}
      onPointerCancel={hold(k, false)}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={k}
    >
      {label}
    </button>
  );

  return (
    <div className="relative h-full w-full">
      <div ref={hostRef} className="h-full w-full" />

      {/* touch controls (shown on coarse-pointer devices) */}
      <div className="pointer-events-none absolute inset-0 md:hidden" data-touch>
        <div className="pointer-events-auto absolute bottom-3 left-3 grid w-40 grid-cols-3 gap-1.5">
          {btn("left", "◀", "h-12 text-xl")}
          {btn("up", "▲", "h-12 text-xl")}
          {btn("right", "▶", "h-12 text-xl")}
          {btn("down", "GUARD", "col-span-3 h-9 text-[11px] tracking-widest")}
        </div>
        <div className="pointer-events-auto absolute bottom-3 right-3 grid w-44 grid-cols-3 gap-1.5">
          {btn("punch", "P", "h-12 text-lg")}
          {btn("heavy", "H", "h-12 text-lg")}
          {btn("kick", "K", "h-12 text-lg")}
          <div className="col-span-3 text-center text-[10px] font-bold tracking-widest text-white/50">
            PUNCH · HEAVY · KICK
          </div>
        </div>
      </div>

      {/* keyboard legend (desktop) */}
      <div className="pointer-events-none absolute left-1/2 top-1 hidden -translate-x-1/2 rounded-md bg-black/45 px-3 py-1 text-[11px] font-bold tracking-wide text-white/70 md:block">
        A/D move · W jump · S guard · J punch · K heavy · L kick
      </div>
    </div>
  );
}
