import { describe, it, expect } from "vitest";
import {
  createWorld, step, makeFighter, applyHit, checkRoundEnd,
  ATTACKS, STAGE, NEUTRAL, type Input,
} from "./core";

const DT = 1 / 60;
function frames(n: number, inA: Input = NEUTRAL, inB: Input = NEUTRAL, w = createWorld()) {
  for (let i = 0; i < n; i++) step(w, inA, inB, DT);
  return w;
}
function hold(partial: Partial<Input>): Input { return { ...NEUTRAL, ...partial }; }

describe("physics", () => {
  it("fighters start grounded on the floor", () => {
    const w = createWorld();
    expect(w.a.y).toBe(STAGE.floor);
    expect(w.a.grounded).toBe(true);
    expect(w.timeLeft).toBe(99);
  });

  it("jump lifts then lands", () => {
    const w = createWorld();
    frames(5, hold({ up: true }), NEUTRAL, w);      // press frame
    expect(w.a.grounded).toBe(false);
    expect(w.a.y).toBeLessThan(STAGE.floor);
    frames(120, NEUTRAL, NEUTRAL, w);               // gravity brings it back
    expect(w.a.grounded).toBe(true);
    expect(w.a.y).toBe(STAGE.floor);
  });

  it("movement is clamped inside stage walls", () => {
    const w = createWorld();
    w.a.x = 5;
    frames(60, hold({ left: true }), NEUTRAL, w);
    expect(w.a.x).toBeGreaterThanOrEqual(34);
  });
});

describe("attacks & hitboxes", () => {
  it("punch in active window connects and deals damage", () => {
    const w = createWorld();
    w.a.x = 200; w.b.x = 260;                       // 60px apart (< punch range)
    frames(1, hold({ punch: true }), NEUTRAL, w);    // edge press
    expect(w.a.action).not.toBeNull();
    frames(8, NEUTRAL, NEUTRAL, w);                  // through startup+active
    expect(w.b.hp).toBe(100 - ATTACKS.punch.dmg);
    expect(w.events.length).toBe(1);
    expect(w.events[0].blocked).toBe(false);
  });

  it("attack whiffs when opponent is out of range", () => {
    const w = createWorld();
    w.a.x = 100; w.b.x = 500;
    frames(1, hold({ punch: true }), NEUTRAL, w);
    frames(10, NEUTRAL, NEUTRAL, w);
    expect(w.b.hp).toBe(100);
  });

  it("one active window lands exactly once (no multi-hit)", () => {
    const w = createWorld();
    w.a.x = 200; w.b.x = 260;
    frames(1, hold({ punch: true }), NEUTRAL, w);
    frames(30, NEUTRAL, NEUTRAL, w);                 // whole attack + recovery
    expect(w.events.length).toBe(1);
  });

  it("air attack only triggers while airborne", () => {
    const w = createWorld();
    frames(1, hold({ up: true }), NEUTRAL, w);
    frames(6, NEUTRAL, NEUTRAL, w);
    expect(w.a.grounded).toBe(false);
    frames(1, hold({ kick: true }), NEUTRAL, w);
    expect(w.a.action?.def.kind).toBe("air");
  });
});

describe("guard / chip", () => {
  it("facing guard blocks with chip damage and blocked flag", () => {
    const w = createWorld();
    w.a.x = 200; w.b.x = 260;
    w.b.facing = -1;                                 // b faces a (a is to the left)
    frames(1, hold({ punch: true }), hold({ down: true }), w);
    frames(8, NEUTRAL, hold({ down: true }), w);
    const ev = w.events[0];
    expect(ev.blocked).toBe(true);
    expect(ev.dmg).toBeLessThan(ATTACKS.punch.dmg);
    expect(w.b.hp).toBe(100 - ev.dmg);
    expect(w.b.hp).toBeGreaterThan(100 - ATTACKS.punch.dmg);
  });

  it("guard while facing AWAY does not block", () => {
    const w = createWorld();
    w.a.x = 200; w.b.x = 260;
    w.b.facing = 1;                                  // b faces away from a
    frames(1, hold({ punch: true }), hold({ down: true }), w);
    frames(8, NEUTRAL, hold({ down: true }), w);
    expect(w.events[0].blocked).toBe(false);
    expect(w.b.hp).toBe(100 - ATTACKS.punch.dmg);
  });
});

describe("combos", () => {
  it("consecutive clean hits build combo; it decays after the window", () => {
    const w = createWorld();
    w.a.x = 200; w.b.x = 262;
    frames(1, hold({ punch: true }), NEUTRAL, w);
    frames(8, NEUTRAL, NEUTRAL, w);
    expect(w.a.combo).toBe(1);
    // second punch after recovery
    frames(12, NEUTRAL, NEUTRAL, w);
    frames(1, hold({ punch: true }), NEUTRAL, w);
    frames(8, NEUTRAL, NEUTRAL, w);
    expect(w.a.combo).toBe(2);
    // decay: comboT (1.3s) expires without hits
    frames(Math.ceil(1.4 / DT), NEUTRAL, NEUTRAL, w);
    expect(w.a.combo).toBe(0);
  });

  it("taking a hit resets your own combo", () => {
    const w = createWorld();
    w.a.combo = 5; w.a.comboT = 1.3;
    applyHit(w.a, w.b, { blocked: false, dmg: 5, kb: 100, stun: 0.2, knockdown: false, fromX: w.a.x - 40 });
    expect(w.b.combo).toBe(0);
    w.b.combo = 3; w.b.comboT = 1.3;
    applyHit(w.b, w.a, { blocked: false, dmg: 5, kb: 100, stun: 0.2, knockdown: false, fromX: w.b.x + 40 });
    expect(w.a.combo).toBe(0);
  });
});

describe("knockback, knockdown, KO", () => {
  it("heavy hit knocks the defender back and down", () => {
    const w = createWorld();
    w.a.x = 200; w.b.x = 270;
    const startX = w.b.x;
    frames(1, hold({ heavy: true }), NEUTRAL, w);
    frames(20, NEUTRAL, NEUTRAL, w);
    expect(w.events.length).toBe(1);
    expect(w.b.x).toBeGreaterThan(startX + 40);       // pushed away
    expect(w.b.knockdown).toBeGreaterThan(0);         // fell down
    expect(w.b.anim).toBe("fall");
  });

  it("hp reaching zero ends the round as KO", () => {
    const w = createWorld();
    w.b.hp = 4;
    w.a.x = 200; w.b.x = 262;
    frames(1, hold({ punch: true }), NEUTRAL, w);
    frames(8, NEUTRAL, NEUTRAL, w);
    expect(w.b.hp).toBe(0);
    expect(w.over).toBe("a");
    expect(w.endReason).toBe("ko");
    expect(w.b.ko).toBe(true);
    // loser settles into defeat anim while physics keep running
    frames(60, NEUTRAL, NEUTRAL, w);
    expect(["ko", "defeat"]).toContain(w.b.anim);
  });
});

describe("99s timer & checkRoundEnd", () => {
  it("timer counts down", () => {
    const w = createWorld();
    frames(60, NEUTRAL, NEUTRAL, w);
    expect(w.timeLeft).toBeCloseTo(98, 5);
  });

  it("time out awards the fighter with more HP", () => {
    const w = createWorld();
    w.timeLeft = 0.05;
    w.a.hp = 70; w.b.hp = 55;
    frames(10, NEUTRAL, NEUTRAL, w);
    expect(w.over).toBe("a");
    expect(w.endReason).toBe("time");
    expect(checkRoundEnd({ ...w, over: null, timeLeft: 0 })).toBe("a");
  });

  it("equal HP at time out is a draw", () => {
    const w = createWorld();
    w.timeLeft = 0.02;
    frames(10, NEUTRAL, NEUTRAL, w);
    expect(w.over).toBe("draw");
  });
});

describe("combat constraints", () => {
  it("cannot start an attack while already acting (cooldown/action gate)", () => {
    const w = createWorld();
    frames(1, hold({ punch: true }), NEUTRAL, w);
    const first = w.a.action;
    frames(2, hold({ punch: true, heavy: true, kick: true }), NEUTRAL, w);
    expect(w.a.action).toBe(first);                  // still the same action
  });

  it("stunned fighter cannot act", () => {
    const w = createWorld();
    applyHit(w.b, w.a, { blocked: false, dmg: 5, kb: 200, stun: 0.4, knockdown: false, fromX: w.b.x });
    expect(w.a.stun).toBeGreaterThan(0);
    frames(3, hold({ punch: true }), NEUTRAL, w);
    expect(w.a.action).toBeNull();
  });

  it("makeFighter clamps facing values", () => {
    const f = makeFighter(100, -1, 60);
    expect(f.facing).toBe(-1);
    expect(f.hp).toBe(60);
  });
});
