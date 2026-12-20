/* Offline AI tiers — easy / med / hard + a passive practice dummy.
   Produces a core Input each fixed step from simple spacing/ reaction
   rules with per-tier reaction time and aggression. */
import { type FighterState, type Input, NEUTRAL } from "./core";

export type Tier = "easy" | "med" | "hard" | "dummy";

export interface AiMem {
  think: number;          // seconds until next decision
  decision: Input;
  hold: number;           // how long to keep the current decision
}

export function makeAiMem(): AiMem {
  return { think: 0, decision: { ...NEUTRAL }, hold: 0 };
}

function attack(kind: "punch" | "heavy" | "kick"): Input {
  return { ...NEUTRAL, [kind]: true } as Input;
}

export function aiInput(
  self: FighterState, foe: FighterState, tier: Tier, mem: AiMem, dt: number,
): Input {
  if (tier === "dummy") return NEUTRAL;

  mem.think -= dt;
  mem.hold -= dt;
  if (mem.think > 0 && mem.hold > 0) return mem.decision;

  const dx = foe.x - self.x;
  const dist = Math.abs(dx);
  const toward:1 | -1 = dx > 0 ? 1 : -1;
  const foeAttacking = foe.action !== null;
  const inRange = dist < 115;

  let next: Input = { ...NEUTRAL };
  const r = Math.random();

  if (tier === "easy") {
    mem.think = 0.42 + Math.random() * 0.3;
    if (foeAttacking && dist < 130 && r < 0.25) {
      next = { ...NEUTRAL, down: true };             // late, rare block
    } else if (inRange && r < 0.45) {
      next = r < 0.7 ? attack("punch") : attack("kick");
    } else if (r < 0.75) {
      next = toward === 1 ? { ...NEUTRAL, right: true } : { ...NEUTRAL, left: true };
    } else if (r < 0.82) {
      next = { ...NEUTRAL, up: true };
    } // else idle
  } else if (tier === "med") {
    mem.think = 0.28 + Math.random() * 0.18;
    if (foeAttacking && dist < 150 && r < 0.6) {
      next = { ...NEUTRAL, down: true };             // react & block
    } else if (inRange && r < 0.7) {
      next = r < 0.5 ? attack("punch") : r < 0.85 ? attack("kick") : attack("heavy");
    } else if (dist > 130) {
      next = toward === 1 ? { ...NEUTRAL, right: true } : { ...NEUTRAL, left: true };
      if (r > 0.9) next = { ...next, up: true };     // occasional jump-in
    } else if (r < 0.3) {
      next = toward === 1 ? { ...NEUTRAL, left: true } : { ...NEUTRAL, right: true }; // space out
    }
  } else { // hard
    mem.think = 0.15 + Math.random() * 0.1;
    const foeStunned = foe.stun > 0 || foe.knockdown > 0 || foe.getup > 0;
    if (foeAttacking && dist < 160 && r < 0.85) {
      next = { ...NEUTRAL, down: true };             // tight guard reaction
    } else if (foeStunned && dist < 130 && r < 0.8) {
      next = r < 0.45 ? attack("heavy") : attack("kick"); // punish
    } else if (inRange && r < 0.85) {
      next = r < 0.45 ? attack("punch") : r < 0.8 ? attack("kick") : attack("heavy");
    } else if (dist > 105) {
      next = toward === 1 ? { ...NEUTRAL, right: true } : { ...NEUTRAL, left: true };
      if (dist > 260 && r > 0.75) next = { ...NEUTRAL, up: true, ...(toward === 1 ? { right: true } : { left: true }) };
    } else if (r < 0.4) {
      next = toward === 1 ? { ...NEUTRAL, left: true } : { ...NEUTRAL, right: true };
    }
  }

  mem.decision = next;
  mem.hold = Math.max(mem.think * 0.8, 0.12);
  return next;
}
