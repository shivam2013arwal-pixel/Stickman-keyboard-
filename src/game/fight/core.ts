/* Pure fight engine — no Phaser, no DOM (unit-testable, used by FightScene).

   Physics: gravity, jump, stage clamps.
   Combat : startup/active/recovery attack windows, hitbox vs hurtbox,
            chip damage on a correctly-facing guard, combo counter with
            decay, cooldowns, knockback + knockdown, KO, 99s timer,
            checkRoundEnd(). All times in seconds; step() expects a fixed dt
            (1/60). */

export type MoveKind = "punch" | "heavy" | "kick" | "air";

export type AnimName =
  | "idle" | "walk" | "run" | "punch" | "heavy" | "kick" | "jump"
  | "air-attack" | "guard" | "hit" | "knockback" | "fall" | "get-up"
  | "victory" | "defeat" | "ko";

export interface Input {
  left: boolean; right: boolean; up: boolean; down: boolean;
  punch: boolean; heavy: boolean; kick: boolean;
}
export const NEUTRAL: Input = {
  left: false, right: false, up: false, down: false,
  punch: false, heavy: false, kick: false,
};

export interface AttackDef {
  kind: MoveKind;
  startup: number; active: number; recovery: number;
  dmg: number; range: number; kb: number; stun: number;
  knockdown: boolean;
}

export const ATTACKS: Record<MoveKind, AttackDef> = {
  punch: { kind: "punch", startup: 0.07, active: 0.06, recovery: 0.13, dmg: 6,  range: 82,  kb: 170, stun: 0.18, knockdown: false },
  heavy: { kind: "heavy", startup: 0.15, active: 0.08, recovery: 0.25, dmg: 12, range: 90,  kb: 360, stun: 0.30, knockdown: true  },
  kick:  { kind: "kick",  startup: 0.10, active: 0.07, recovery: 0.19, dmg: 9,  range: 100, kb: 250, stun: 0.24, knockdown: false },
  air:    { kind: "air",   startup: 0.06, active: 0.11, recovery: 0.15, dmg: 10, range: 86,  kb: 300, stun: 0.26, knockdown: false },
};

export const STAGE = { w: 960, h: 600, floor: 540 };
const GRAVITY = 2400;
const JUMP_V = -860;
const WALK_SPEED = 250;
const RUN_SPEED = 360;
const AIR_CONTROL = 0.55;
const WALL = 34;

export interface FighterState {
  x: number; y: number; vx: number; vy: number;
  hp: number; facing: 1 | -1;
  grounded: boolean; guard: boolean;
  action: { def: AttackDef; t: number; hasHit: boolean } | null;
  stun: number;
  knockdown: number;   // >0 while lying down (fall->get-up sequence)
  getup: number;       // >0 while rising
  ko: boolean;
  combo: number; comboT: number;
  cooldown: number;
  moveT: number;       // how long current move input held (walk -> run)
  anim: AnimName; animT: number;
  prev: Input;
}

export interface HitEvent {
  from: "a" | "b";
  kind: MoveKind;
  dmg: number; blocked: boolean;
  x: number; y: number;
  ko: boolean;
}

export interface World {
  a: FighterState;
  b: FighterState;
  timeLeft: number;
  over: null | "a" | "b" | "draw";
  endReason: "" | "ko" | "time";
  events: HitEvent[];
  started: boolean;
}

function blankInput(): Input { return { ...NEUTRAL }; }

export function makeFighter(x: number, facing: 1 | -1, hp = 100): FighterState {
  return {
    x, y: STAGE.floor, vx: 0, vy: 0,
    hp, facing,
    grounded: true, guard: false,
    action: null, stun: 0,
    knockdown: 0, getup: 0, ko: false,
    combo: 0, comboT: 0, cooldown: 0,
    moveT: 0,
    anim: "idle", animT: 0,
    prev: blankInput(),
  };
}

export function createWorld(): World {
  return {
    a: makeFighter(STAGE.w * 0.3, 1),
    b: makeFighter(STAGE.w * 0.7, -1),
    timeLeft: 99,
    over: null,
    endReason: "",
    events: [],
    started: false,
  };
}

function pressed(cur: boolean, prev: boolean) { return cur && !prev; }

function startAction(f: FighterState, kind: MoveKind) {
  f.action = { def: ATTACKS[kind], t: 0, hasHit: false };
  f.cooldown = 0.05;
  f.animT = 0;
}

/** Integrate physics only (used during the over-state freeze too). */
function physics(f: FighterState, dt: number) {
  f.vy += GRAVITY * dt;
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  if (f.y >= STAGE.floor) {
    f.y = STAGE.floor;
    f.vy = 0;
    f.grounded = true;
  } else {
    f.grounded = false;
  }
  f.x = Math.max(WALL, Math.min(STAGE.w - WALL, f.x));
}

function stepFighter(
  f: FighterState, foe: FighterState, inp: Input, dt: number,
) {
  // timers that always run
  if (f.stun > 0) f.stun = Math.max(0, f.stun - dt);
  if (f.cooldown > 0) f.cooldown = Math.max(0, f.cooldown - dt);
  if (f.comboT > 0) {
    f.comboT -= dt;
    if (f.comboT <= 0) f.combo = 0;
  }

  // knockdown sequence: fall (lying) -> get-up -> control back
  if (f.knockdown > 0) {
    f.knockdown -= dt;
    f.vx *= 0.94;
    physics(f, dt);
    if (f.knockdown <= 0 && !f.ko) { f.getup = 0.45; f.animT = 0; }
    f.prev = { ...inp };
    return;
  }
  if (f.getup > 0) {
    f.getup -= dt;
    f.vx = 0;
    physics(f, dt);
    if (f.getup <= 0) f.animT = 0;
    f.prev = { ...inp };
    return;
  }
  if (f.ko) { f.vx *= 0.9; physics(f, dt); f.prev = { ...inp }; return; }

  const busy = f.action !== null || f.stun > 0;
  const grounded = f.grounded;

  // guard: only while grounded, not acting, and facing the opponent
  const wantGuard = inp.down && grounded && !busy;
  const facingFoe = (foe.x - f.x) * f.facing >= -4;
  f.guard = wantGuard && facingFoe;

  // movement
  if (!busy && !f.guard) {
    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    if (dir !== 0) {
      f.moveT += dt;
      const speed = f.moveT > 0.32 ? RUN_SPEED : WALK_SPEED;
      f.vx = dir * speed;
      if (grounded) f.facing = dir as 1 | -1;
    } else {
      f.moveT = 0;
      if (grounded) f.vx = 0;
    }
    // jump
    if (pressed(inp.up, f.prev.up) && grounded) {
      f.vy = JUMP_V;
      f.grounded = false;
      f.animT = 0;
    }
    // attacks (edge triggered)
    if (f.cooldown <= 0) {
      if (pressed(inp.punch, f.prev.punch)) startAction(f, "punch");
      else if (pressed(inp.heavy, f.prev.heavy)) startAction(f, "heavy");
      else if (pressed(inp.kick, f.prev.kick)) startAction(f, grounded ? "kick" : "air");
    }
  } else if (f.guard) {
    f.vx = 0;
  } else if (busy) {
    // light friction while acting; keep some momentum from knockback
    if (grounded && f.stun === 0) f.vx *= 0.8;
  }

  if (!grounded) f.vx += 0; // air control applied on direction changes
  if (!grounded && !busy) {
    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    f.vx = dir * RUN_SPEED * AIR_CONTROL;
  }

  // attack timeline
  if (f.action) {
    f.action.t += dt;
    const d = f.action.def;
    if (f.action.t >= d.startup + d.active + d.recovery) f.action = null;
  }

  // physics
  physics(f, dt);

  // auto-face the opponent when idle/grounded — except while holding guard:
  // guarding locks your facing, so a crossed-up opponent hits your back
  if (f.grounded && !busy && !inp.down && Math.abs(foe.x - f.x) > 6) {
    f.facing = foe.x > f.x ? 1 : -1;
  }

  f.prev = { ...inp };
}

function animFor(f: FighterState, foe: FighterState): AnimName {
  void foe;
  if (f.ko) return f.animT < 0.62 ? "ko" : "defeat";
  if (f.knockdown > 0) return "fall";
  if (f.getup > 0) return "get-up";
  if (f.stun > 0) return f.animT < 0.34 ? "knockback" : "hit";
  if (f.action) {
    const k = f.action.def.kind;
    return k === "air" ? "air-attack" : k;
  }
  if (f.guard) return "guard";
  if (!f.grounded) return "jump";
  if (Math.abs(f.vx) > 20) return f.moveT > 0.32 ? "run" : "walk";
  return "idle";
}

function hitboxActive(f: FighterState): boolean {
  if (!f.action) return false;
  const d = f.action.def;
  return f.action.t >= d.startup && f.action.t < d.startup + d.active;
}

/** Resolve an incoming hit on `def` from `atk` (shared by local + online). */
export function applyHit(atk: FighterState, def: FighterState, ev: {
  blocked: boolean; dmg: number; kb: number; stun: number; knockdown: boolean;
  fromX: number;
}): void {
  const dir: 1 | -1 = def.x >= ev.fromX ? 1 : -1;
  def.hp = Math.max(0, def.hp - ev.dmg);
  def.combo = 0;
  def.action = null;
  def.guard = false;
  def.animT = 0;
  def.vx = dir * ev.kb * (ev.blocked ? 0.45 : 1);
  if (!ev.blocked) def.vy = Math.min(def.vy, -140);
  def.stun = ev.stun;
  if (!ev.blocked && ev.knockdown && def.hp > 0) {
    def.knockdown = 0.75;
    def.stun = 0;
    def.animT = 0;
  }
  if (def.hp <= 0) {
    def.ko = true;
    def.knockdown = 0;
    def.getup = 0;
    def.stun = 0;
    def.vx = dir * 320;
    def.vy = -260;
    def.grounded = false;
    def.animT = 0;
  } else if (!ev.blocked) {
    atk.combo += 1;
    atk.comboT = 1.3;
  }
}

function tryHit(atk: FighterState, def: FighterState, from: "a" | "b", world: World) {
  if (!hitboxActive(atk) || !atk.action || atk.action.hasHit) return;
  if (def.ko) return;
  const d = atk.action.def;
  const dx = def.x - atk.x;
  const inFront = dx * atk.facing >= -8;
  const close = Math.abs(dx) <= d.range + 26;
  const heightOk = Math.abs((def.y - 60) - (atk.y - 60)) < 90 || def.grounded;
  if (!inFront || !close || !heightOk) return;
  atk.action.hasHit = true;

  // block only when the defender guards AND faces the attacker
  const facingAttacker = (atk.x - def.x) * def.facing >= -4;
  const blocked = def.guard && facingAttacker && def.grounded;
  const dmg = blocked ? Math.max(1, Math.ceil(dmgOf(d) * 0.25)) : d.dmg;
  applyHit(atk, def, {
    blocked, dmg, kb: d.kb, stun: blocked ? 0.1 : d.stun,
    knockdown: d.knockdown, fromX: atk.x,
  });
  world.events.push({
    from, kind: d.kind, dmg, blocked, ko: def.hp <= 0,
    x: (atk.x + def.x) / 2 + atk.facing * 20, y: atk.y - 74,
  });
  if (def.hp <= 0) { world.over = from; world.endReason = "ko"; }
}

function dmgOf(d: AttackDef) { return d.dmg; }

/** Decide the winner when time runs out (higher HP wins; equal = draw). */
export function checkRoundEnd(world: World): null | "a" | "b" | "draw" {
  if (world.over) return world.over;
  if (world.timeLeft > 0) return null;
  if (world.a.hp > world.b.hp) return "a";
  if (world.b.hp > world.a.hp) return "b";
  return "draw";
}

export function step(world: World, inA: Input, inB: Input, dt: number) {
  if (world.over) {
    // keep the end pose settling: physics + anim only, no control
    for (const f of [world.a, world.b]) {
      physics(f, dt);
      f.vx *= 0.9;
      f.animT += dt;
      const next = animFor(f, f === world.a ? world.b : world.a);
      if (next !== f.anim) { f.anim = next; f.animT = 0; }
    }
    world.events.length = 0;
    return;
  }

  stepFighter(world.a, world.b, inA, dt);
  stepFighter(world.b, world.a, inB, dt);

  tryHit(world.a, world.b, "a", world);
  tryHit(world.b, world.a, "b", world);

  // animation bookkeeping (animT resets on anim change)
  for (const f of [world.a, world.b]) {
    const next = animFor(f, f === world.a ? world.b : world.a);
    if (next !== f.anim) { f.anim = next; f.animT = 0; }
    else f.animT += dt;
  }

  world.timeLeft = Math.max(0, world.timeLeft - dt);
  const end = checkRoundEnd(world);
  if (end && !world.over) {
    world.over = end;
    world.endReason = "time";
  }
}
