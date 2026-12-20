/* Phaser fight scene: loads the generated sprite sheets, drives the pure
   core engine at a fixed 60Hz, renders stage + HUD + FX, and wires the
   online mode through NetClient (prediction + server HP reconciliation). */
import * as Phaser from "phaser";
import {
  createWorld, step, applyHit as applyHitLocal, NEUTRAL, STAGE, ATTACKS,
  type Input, type World, type MoveKind, type AnimName,
} from "./core";
import { registerFighterAnims, type Manifest } from "./anims";
import { aiInput, makeAiMem, type AiMem, type Tier } from "./ai";
import type { NetClient } from "./net";
import { sfx } from "../audio";
import { ARENAS, FIGHTERS, type Arena } from "../data";

export interface FightConfig {
  mode: "ai" | "practice" | "online";
  tier: Tier;
  fighter: number;          // local sheet index 0..4
  oppFighter: number;
  arena: ArenaIdLike;
  touch: Input;             // shared mutable touch state from GameRoot
  net?: NetClient;
  code?: string;
  seat?: string;
  index?: number;           // my room index0/1
  onEnd?: (label: string) => void;
  onReset?: () => void;
}
type ArenaIdLike = string;

const DT = 1 / 60;
const SHEET_KEYS = ["f0", "f1", "f2", "f3", "f4"];

function hexToNum(h: string): number {
  let s = h.replace("#", "");
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  return parseInt(s, 16);
}

function parseGradient(css: string): string[] {
  const found = css.match(/#[0-9a-fA-F]{6}/g);
  return found && found.length ? found : ["#101020", "#181830", "#202040"];
}

export default class FightScene extends Phaser.Scene {
  private cfg!: FightConfig;
  private world!: World;
  private manifest!: Manifest;
  private spA!: Phaser.GameObjects.Sprite;
  private spB!: Phaser.GameObjects.Sprite;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private aiMemA!: AiMem;
  private aiMemB!: AiMem;
  private acc = 0;
  private introT = 1.6;
  private endT = -1;
  private prevOver: World["over"] = null;
  private remote: { x: number; y: number; facing: number; anim: string } | null = null;
  private offs: (() => void)[] = [];
  private msgText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private hpA!: Phaser.GameObjects.Rectangle;
  private hpB!: Phaser.GameObjects.Rectangle;
  private hpAMax = 400;
  private hpBMax = 400;
  private ended = false;

  constructor() {
    super("fight");
  }

  init() {
    this.cfg = this.game.registry.get("fightConfig") as FightConfig;
  }

  preload() {
    this.load.json("manifest", "/sprites/manifest.json");
    for (let i = 0; i < 5; i++) {
      this.load.spritesheet(SHEET_KEYS[i], `/sprites/sheet${i}.png`, {
        frameWidth: 180, frameHeight: 180,
      });
    }
  }

  create() {
    this.manifest = this.cache.json.get("manifest") as Manifest;
    for (let i = 0; i < 5; i++) registerFighterAnims(this, this.manifest, i);

    this.buildStage();
    this.buildHud();

    this.spA = this.add.sprite(0, 0, SHEET_KEYS[this.cfg.fighter], 0)
      .setOrigin(0.5, 166 / 180).setScale(1.15);
    this.spB = this.add.sprite(0, 0, SHEET_KEYS[this.cfg.oppFighter], 0)
      .setOrigin(0.5, 166 / 180).setScale(1.15);
    // draw order: fighters above stage, HUD text on top (added later)

    this.world = createWorld();
    this.aiMemA = makeAiMem();
    this.aiMemB = makeAiMem();

    this.keys = this.input.keyboard!.addKeys(
      "W,A,S,D,UP,LEFT,DOWN,RIGHT,J,K,L",
    ) as Record<string, Phaser.Input.Keyboard.Key>;

    if (this.cfg.net) this.wireNet(this.cfg.net);

    this.introT = this.cfg.mode === "online" ? 1.2 : 1.6;
    this.showMsg("FIGHT!", 900, "#facc15");
    sfx.go?.();
  }

  /* ------------------------------------------------------------- stage -- */
  private buildStage() {
    const arena: Arena | undefined = ARENAS.find((a) => a.id === this.cfg.arena)
      ?? ARENAS[0];
    const cols = parseGradient(arena.sky);
    // gradient background via canvas texture
    const tex = this.textures.createCanvas("stage-sky", STAGE.w, STAGE.h)!;
    const ctx = tex.getContext();
    const g = ctx.createLinearGradient(0, 0, 0, STAGE.h);
    cols.forEach((c, i) => g.addColorStop(i / Math.max(1, cols.length - 1), c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, STAGE.w, STAGE.h);
    tex.refresh();

    const groundY = STAGE.floor;
    const groundCol = hexToNum(arena.ground);
    const glowCol = hexToNum(arena.glow);

    const sky = this.add.image(0, 0, "stage-sky").setOrigin(0).setDepth(-10);
    void sky;

    // ground band
    this.add.rectangle(0, groundY, STAGE.w, STAGE.h - groundY, groundCol)
      .setOrigin(0, 0).setDepth(-9);
    // horizon glow line
    this.add.rectangle(0, groundY - 3, STAGE.w, 4, glowCol, 0.9)
      .setOrigin(0, 0).setDepth(-8);
    // perspective grid on the ground
    const grid = this.add.graphics().setDepth(-7);
    grid.lineStyle(1, glowCol, 0.22);
    for (let x = -STAGE.w; x <= STAGE.w * 2; x += 80) {
      grid.lineBetween(STAGE.w / 2, groundY, x, STAGE.h);
    }
    for (let y = groundY + 14; y < STAGE.h; y += 14) {
      grid.lineBetween(0, y, STAGE.w, y);
    }
    // side neon pillars
    this.add.rectangle(14, 0, 6, STAGE.h, glowCol, 0.5).setOrigin(0, 0).setDepth(-8);
    this.add.rectangle(STAGE.w - 20, 0, 6, STAGE.h, glowCol, 0.5).setOrigin(0, 0).setDepth(-8);
    // arena name plaque
    this.add.text(STAGE.w / 2, 96, arena.name.toUpperCase(), {
      fontFamily: "system-ui, sans-serif", fontSize: "20px", fontStyle: "bold",
      color: "#ffffff", backgroundColor: "rgba(0,0,0,0.35)",
      padding: { x: 14, y: 4 },
    }).setOrigin(0.5).setAlpha(0.55).setDepth(-6);
  }

  private buildHud() {
    const top = 18;
    // player bars
    this.add.rectangle(30, top, this.hpAMax, 22, 0x111827, 0.85)
      .setOrigin(0, 0).setDepth(5);
    this.hpA = this.add.rectangle(32, top + 2, this.hpAMax - 4, 18, 0x22c55e, 1)
      .setOrigin(0, 0).setDepth(6);
    this.add.rectangle(STAGE.w - 30 - this.hpBMax, top, this.hpBMax, 22, 0x111827, 0.85)
      .setOrigin(0, 0).setDepth(5);
    this.hpB = this.add.rectangle(STAGE.w - 32 - (this.hpBMax - 4), top + 2, this.hpBMax - 4, 18, 0xef4444, 1)
      .setOrigin(1, 0).setDepth(6);

    const names = this.playerNames();
    this.add.text(34, top + 26, names[0], {
      fontFamily: "system-ui", fontSize: "13px", fontStyle: "bold", color: "#e5e7eb",
    }).setOrigin(0, 0).setDepth(6);
    this.add.text(STAGE.w - 34, top + 26, names[1], {
      fontFamily: "system-ui", fontSize: "13px", fontStyle: "bold", color: "#e5e7eb",
    }).setOrigin(1, 0).setDepth(6);

    this.timerText = this.add.text(STAGE.w / 2, top + 4, "99", {
      fontFamily: "system-ui", fontSize: "40px", fontStyle: "bold",
      color: "#facc15", stroke: "#000000", strokeThickness: 5,
    }).setOrigin(0.5, 0).setDepth(6);

    this.comboText = this.add.text(STAGE.w / 2, 92, "", {
      fontFamily: "system-ui", fontSize: "26px", fontStyle: "bold",
      color: "#f97316", stroke: "#000", strokeThickness: 5,
    }).setOrigin(0.5, 0).setDepth(6);

    this.msgText = this.add.text(STAGE.w / 2, STAGE.h / 2 - 60, "", {
      fontFamily: "system-ui", fontSize: "64px", fontStyle: "bold",
      color: "#facc15", stroke: "#000", strokeThickness: 8,
    }).setOrigin(0.5).setDepth(10).setAlpha(0);
  }

  private playerNames(): [string, string] {
    if (this.cfg.mode === "online") {
      const room = this.cfg.net?.lastRoom;
      if (room) {
        const mine = room.players.find((p) => p.index === this.cfg.index);
        const opp = room.players.find((p) => p.index !== this.cfg.index);
        return [mine?.name ?? "You", opp?.name ?? "Rival"];
      }
    }
    if (this.cfg.mode === "ai") {
      const t = this.cfg.tier;
      return ["You", t === "hard" ? "Master" : t === "med" ? "Pro" : "Rookie"];
    }
    return ["You", "Dummy"];
  }

  /* ---------------------------------------------------------------- net -- */
  private wireNet(net: NetClient) {
    const my = this.cfg.index ?? 0;
    const off1 = net.on("opp:state", ((s: { x: number; y: number; facing: number; anim: string }) => {
      // server coords are stage coords from the opponent's client
      this.remote = { x: s.x, y: s.y, facing: s.facing, anim: s.anim };
    }) as never);
    const off2 = net.on("opp:hit", ((p: {
      from: number; kind: MoveKind; dmg: number; hp: number[];
    }) => {
      if (p.from === my) return;                    // my own hit echoed: hp reconcile only
      this.applyIncoming(p.kind, p.dmg);
      this.reconcileHp(p.hp);
    }) as never);
    const off3 = net.on("hp:update", ((p: { hp: number[] }) => {
      this.reconcileHp(p.hp);
    }) as never);
    const off4 = net.on("match:end", ((p: { winner: number }) => {
      if (!this.world.over) {
        this.world.over = p.winner === my ? "a" : "b";
        this.world.endReason = "ko";
        this.world.a.ko = p.winner !== my;
        this.world.b.ko = p.winner === my;
        this.world.a.animT = 0; this.world.b.animT = 0;
      }
    }) as never);
    const off5 = net.on("match:reset", (() => this.resetWorld()) as never);
    this.offs = [off1, off2, off3, off4, off5];
  }

  private reconcileHp(hp: number[]) {
    const my = this.cfg.index ?? 0;
    if (typeof hp[my] === "number") this.world.a.hp = hp[my];
    if (typeof hp[1 - my] === "number") this.world.b.hp = hp[1 - my];
  }

  /** Opponent hit landed on me — predict locally with server damage. */
  private applyIncoming(kind: MoveKind, dmg: number) {
    const d = ATTACKS[kind] ?? ATTACKS.punch;
    const atk = this.world.b;
    const def = this.world.a;
    const blocked = def.guard && (atk.x - def.x) * def.facing >= -4 && def.grounded;
    // reuse core's applyHit for consistent knockback/stun/KO
    // (imported lazily to keep the module graph tidy)
    applyHitLocal(atk, def, {
      blocked, dmg, kb: d.kb, stun: blocked ? 0.1 : d.stun,
      knockdown: d.knockdown && !blocked, fromX: atk.x,
    });
    this.spawnHitFx(def.x - 30, def.y - 74, blocked, d.kind);
    if (blocked) sfx.block(); else { sfx.hurt(); this.cameras.main.shake(120, 0.006); }
    if (this.world.a.hp <= 0) {
      this.world.over = "b";
      this.world.endReason = "ko";
    }
  }

  /* ------------------------------------------------------------- update -- */
  update(_t: number, delta: number) {
    if (!this.world) return;
    this.acc += Math.min(delta, 100);
    let guard = 0;
    while (this.acc >= DT * 1000 && guard < 5) {
      this.acc -= DT * 1000;
      guard++;
      if (this.introT > 0) {
        this.introT -= DT;
        if (this.introT <= 0) this.showMsg("", 0, "#fff", true);
        // freeze inputs during the intro
        step(this.world, NEUTRAL, NEUTRAL, DT);
      } else {
        this.stepOnce();
      }
    }

    this.syncSprites();
    this.syncHud();
    this.checkEnd();
  }

  private localInput(): Input {
    const k = this.keys;
    const t = this.cfg.touch;
    return {
      left: k.A.isDown || k.LEFT.isDown || t.left,
      right: k.D.isDown || k.RIGHT.isDown || t.right,
      up: k.W.isDown || k.UP.isDown || t.up,
      down: k.S.isDown || k.DOWN.isDown || t.down,
      punch: k.J.isDown || t.punch,
      heavy: k.K.isDown || t.heavy,
      kick: k.L.isDown || t.kick,
    };
  }

  private stepOnce() {
    const w = this.world;
    const inA = this.localInput();
    let inB: Input = NEUTRAL;

    if (this.cfg.mode === "ai") {
      inB = aiInput(w.b, w.a, this.cfg.tier, this.aiMemB, DT);
    } // practice: dummy stays neutral; online: remote is network-driven

    step(w, inA, inB, DT);

    if (this.cfg.mode === "practice") {
      // dummy never dies: gentle regen + revive
      w.b.hp = Math.min(100, w.b.hp + 9 * DT);
      if (w.b.hp <= 0) w.b.hp = 60;
      w.b.ko = false;
      if (w.over === "b" || (w.over === "a" && w.b.hp <= 0)) w.over = null;
      if (w.over === "a") w.over = null; // local can't lose either
    }

    // local hits -> FX + sfx + network
    for (const ev of w.events) {
      if (ev.from !== "a") continue;
      this.spawnHitFx(ev.x, ev.y, ev.blocked, ev.kind);
      if (ev.blocked) sfx.block();
      else if (ev.kind === "kick" || ev.kind === "air") sfx.kick();
      else if (ev.kind === "heavy") sfx.crit();
      else sfx.punch();
      if (!ev.blocked) this.cameras.main.shake(90, 0.004);
      if (ev.ko) sfx.special();
      if (this.cfg.net && this.cfg.code && this.cfg.seat) {
        this.cfg.net.sendHit(this.cfg.code, this.cfg.seat, ev.kind, ev.dmg);
      }
    }

    // online: replicate my state, reconcile remote fighter
    if (this.cfg.mode === "online" && this.cfg.net && this.cfg.code && this.cfg.seat) {
      this.cfg.net.sendState(this.cfg.code, this.cfg.seat, {
        x: Math.round(w.a.x), y: Math.round(w.a.y),
        facing: w.a.facing, anim: w.a.anim,
      });
      if (this.remote) {
        const r = this.remote;
        w.b.x += (r.x - w.b.x) * 0.35;
        w.b.y += (r.y - w.b.y) * 0.35;
        w.b.facing = r.facing === -1 ? -1 : 1;
        w.b.anim = (r.anim || "idle") as AnimName;
        w.b.guard = r.anim === "guard";
      }
    }
  }

  private resetWorld() {
    this.world = createWorld();
    this.remote = null;
    this.endT = -1;
    this.ended = false;
    this.prevOver = null;
    this.introT = 1.0;
    this.showMsg("FIGHT!", 700, "#facc15");
    sfx.go?.();
    this.cfg.onReset?.();
  }

  /* ------------------------------------------------------------- render -- */
  private syncSprites() {
    const w = this.world;
    const apply = (sp: Phaser.GameObjects.Sprite, f: typeof w.a) => {
      sp.x = f.x;
      sp.y = f.y;
      sp.flipX = f.facing === -1;
      const animKey = `${this.sheetIndexOf(sp)}-${f.anim}`;
      if (sp.anims.currentAnim?.key !== animKey && this.anims.exists(animKey)) {
        sp.play(animKey);
      }
    };
    apply(this.spA, w.a);
    apply(this.spB, w.b);
    // fighters above stage, below HUD
    this.spA.setDepth(2);
    this.spB.setDepth(2);
  }

  private sheetIndexOf(sp: Phaser.GameObjects.Sprite): number {
    const i = SHEET_KEYS.indexOf(sp.texture.key);
    return i >= 0 ? i : 0;
  }

  private syncHud() {
    const w = this.world;
    this.hpA.width = Math.max(0, (this.hpAMax - 4) * (w.a.hp / 100));
    this.hpB.width = Math.max(0, (this.hpBMax - 4) * (w.b.hp / 100));
    this.hpA.fillColor = w.a.hp > 30 ? 0x22c55e : 0xef4444;
    this.hpB.fillColor = w.b.hp > 30 ? 0xef4444 : 0xf59e0b;
    this.timerText.setText(String(Math.ceil(w.timeLeft)).padStart(2, "0"));
    const c = w.a.combo;
    this.comboText.setText(c >= 2 ? `${c} HIT COMBO` : "");
    if (c >= 2) {
      this.comboText.setScale(1 + Math.min(0.4, (c % 10) * 0.04));
    }
  }

  private spawnHitFx(x: number, y: number, blocked: boolean, kind: MoveKind) {
    const col = blocked ? 0x9ca3af : kind === "heavy" ? 0xef4444 : 0xfde047;
    const poly = this.add.polygon(x, y, [
      0, -18, 5, -6, 18, -8, 8, 2, 14, 14, 0, 8, -14, 14, -8, 2, -18, -8, -5, -6,
    ], col, 0.95).setDepth(8);
    this.tweens.add({
      targets: poly, scale: 1.7, alpha: 0, angle: 40,
      duration: 260, ease: "Cubic.easeOut",
      onComplete: () => poly.destroy(),
    });
    if (blocked) {
      const t = this.add.text(x, y - 30, "BLOCK", {
        fontFamily: "system-ui", fontSize: "18px", fontStyle: "bold",
        color: "#d1d5db", stroke: "#000", strokeThickness: 4,
      }).setOrigin(0.5).setDepth(9);
      this.tweens.add({
        targets: t, y: y - 58, alpha: 0, duration: 550,
        onComplete: () => t.destroy(),
      });
    }
  }

  private showMsg(text: string, ms: number, color: string, hide = false) {
    if (hide || !text) {
      this.msgText.setAlpha(0);
      return;
    }
    this.msgText.setText(text).setColor(color).setAlpha(1).setScale(0.6);
    this.tweens.add({
      targets: this.msgText, scale: 1, duration: 180, ease: "Back.easeOut",
    });
    if (ms > 0) {
      this.tweens.add({
        targets: this.msgText, alpha: 0, delay: ms, duration: 250,
      });
    }
  }

  private checkEnd() {
    const w = this.world;
    if (w.over && !this.prevOver) {
      // round just ended
      this.prevOver = w.over;
      this.endT = 1.4;
      if (w.endReason === "ko") {
        this.showMsg("KO!", 1200, "#ef4444");
        sfx.hurt();
      } else {
        this.showMsg("TIME UP!", 1200, "#facc15");
      }
    }
    if (this.endT > 0) {
      this.endT -= DT;
      if (this.endT <= 0 && !this.ended) {
        this.ended = true;
        const over = w.over;
        let label: string;
        if (over === "draw") label = "DRAW";
        else if (this.cfg.mode === "online") {
          const myWin = over === "a";
          label = myWin ? "YOU WIN!" : "YOU LOSE!";
        } else {
          label = over === "a" ? "YOU WIN!" : over === "b" ? "YOU LOSE!" : "DRAW";
        }
        if (over === "a") sfx.victory(); else if (over === "b") sfx.defeat();
        this.cfg.onEnd?.(label);
      }
    }
  }

  shutdown() {
    for (const off of this.offs) off();
    this.offs = [];
  }
}
