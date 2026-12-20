/* Typing engine — pure, unit-tested decision logic for the fight keyboard.
   Resolves what a keystroke does: append, accuracy, word attack (SPACE
   right after letters = punch/kick) and challenge completion (all 4 words
   exactly = combo attack + fresh words). */

export interface TypingResult {
  /** sanitized new typed string (lowercase, a-z + single spaces only) */
  typed: string;
  /** a new character was actually appended */
  newChar: boolean;
  /** did the appended character match the target (meaningful if newChar) */
  charCorrect: boolean;
  /** SPACE pressed right after letters → land an attack */
  wordCompleted: boolean;
  /** full target matched → combo attack + caller resets the challenge */
  challengeCompleted: boolean;
}

export function resolveTyping(prevTyped: string, input: string, target: string): TypingResult {
  // strip everything except letters/spaces, collapse repeated spaces
  const v = input.toLowerCase().replace(/[^a-z ]/g, "").replace(/ {2,}/g, " ");
  const tgt = target.toLowerCase();

  // ignore a bare space typed into an empty line (nothing to complete)
  const ignoreSpace = v.trim() === "" && prevTyped.trim() === "";
  const newChar = !ignoreSpace && v.length > prevTyped.length;
  const charCorrect = newChar && tgt[v.length - 1] === v[v.length - 1];

  // word attack: space appended directly after non-space letters
  const wordCompleted =
    v.endsWith(" ") && !prevTyped.endsWith(" ") && prevTyped.trim().length > 0;

  // challenge completion: exact match with a non-empty target
  const challengeCompleted = tgt.length > 0 && v === tgt;

  return { typed: v, newChar, charCorrect, wordCompleted, challengeCompleted };
}

/** D→C→B→A→S→SS style rank on the clean-word streak (reference thresholds). */
export function styleRank(streak: number): "D" | "C" | "B" | "A" | "S" | "SS" {
  if (streak >= 22) return "SS";
  if (streak >= 15) return "S";
  if (streak >= 10) return "A";
  if (streak >= 6) return "B";
  if (streak >= 3) return "C";
  return "D";
}
