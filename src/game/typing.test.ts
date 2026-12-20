import { describe, it, expect } from "vitest";
import { resolveTyping, styleRank } from "./typing";

const target = "cat dog bird fish";

describe("resolveTyping — word attacks (the reported bug)", () => {
  it("SPACE right after a typed word triggers the attack", () => {
    const r = resolveTyping("cat", "cat ", target);
    expect(r.wordCompleted).toBe(true);
    expect(r.charCorrect).toBe(true); // space is part of the target
  });

  it("letters alone never trigger an attack", () => {
    expect(resolveTyping("ca", "cat", target).wordCompleted).toBe(false);
  });

  it("double space does not double-attack", () => {
    const r = resolveTyping("cat ", "cat  ", target);
    expect(r.wordCompleted).toBe(false);
    expect(r.typed).toBe("cat "); // collapsed back
  });

  it("leading space on an empty line does nothing", () => {
    const r = resolveTyping("", " ", target);
    expect(r.wordCompleted).toBe(false);
    expect(r.newChar).toBe(false);
  });

  it("each word + space fires exactly one attack across a challenge", () => {
    let typed = "";
    let attacks = 0;
    for (const ch of "cat dog bird fish") {
      const r = resolveTyping(typed, typed + ch, target);
      typed = r.typed;
      if (r.wordCompleted) attacks++;
    }
    expect(attacks).toBe(3); // words 1-3 via SPACE; word 4 via completion
  });
});

describe("resolveTyping — challenge completion", () => {
  it("exact match completes the challenge", () => {
    const r = resolveTyping("cat dog bird fi", target, target);
    expect(r.challengeCompleted).toBe(true);
    expect(r.wordCompleted).toBe(false);
  });

  it("a typo blocks completion until fixed", () => {
    // appending a wrong letter → not correct, and string ≠ target
    const wrong = resolveTyping("cat dog bird fi", "cat dog bird fx", target);
    expect(wrong.charCorrect).toBe(false);
    expect(wrong.challengeCompleted).toBe(false);
    // even a fully typed string with one typo never completes
    expect(resolveTyping("cat dog bird fx", "cat dog bird fx", target).challengeCompleted).toBe(false);
  });

  it("completion never fires on an empty target", () => {
    expect(resolveTyping("", "", "").challengeCompleted).toBe(false);
  });
});

describe("resolveTyping — accuracy + sanitization", () => {
  it("correct letter → charCorrect true", () => {
    const r = resolveTyping("c", "ca", target);
    expect(r.newChar).toBe(true);
    expect(r.charCorrect).toBe(true);
  });

  it("wrong letter → charCorrect false (combo breaks in the page)", () => {
    const r = resolveTyping("c", "cx", target);
    expect(r.charCorrect).toBe(false);
  });

  it("uppercase and junk characters are stripped", () => {
    const r = resolveTyping("", "C4T!", target);
    expect(r.typed).toBe("ct");
  });

  it("backspace path: shrinking input keeps typed as sanitized input", () => {
    const r = resolveTyping("cat ", "cat", target);
    expect(r.typed).toBe("cat");
    expect(r.newChar).toBe(false);
    expect(r.wordCompleted).toBe(false);
  });
});

describe("styleRank — reference streak thresholds", () => {
  it("ranks D → C → B → A → S → SS at 0 / 3 / 6 / 10 / 15 / 22", () => {
    expect(styleRank(0)).toBe("D");
    expect(styleRank(2)).toBe("D");
    expect(styleRank(3)).toBe("C");
    expect(styleRank(6)).toBe("B");
    expect(styleRank(10)).toBe("A");
    expect(styleRank(15)).toBe("S");
    expect(styleRank(22)).toBe("SS");
    expect(styleRank(50)).toBe("SS");
  });
});
