/* Campaign / Quick-Fight configuration — see GAME_METADATA.md (source of truth). */
import { WORDS_EASY, WORDS_MED, WORDS_HARD, type Arena } from "./data";

export interface LevelCfg {
  name: string;
  desc: string;
  playerHp: number;
  enemyDmg: number;
  boss: boolean;
  /** passage difficulty:0 easy,1 mixed,2 hard */
  passage: 0 | 1 | 2;
  arena: Arena; // themed background (id reused as key)
}

export const LEVELS: LevelCfg[] = [
  {
    name: "The Dojo", desc: "3 rivals · enemy hits5 HP",
    playerHp: 100, enemyDmg: 5, boss: false, passage: 0,
    arena: { id: "temple", name: "Dojo", desc: "sunny wood", sky: "#ffe3b8", ground: "#d9a45b", glow: "#ff9f43", emoji: "🥋" },
  },
  {
    name: "Rooftop Sunset", desc: "3 rivals · enemy hits5 HP",
    playerHp: 100, enemyDmg: 5, boss: false, passage: 1,
    arena: { id: "rooftop", name: "Rooftop", desc: "sunset", sky: "#ffd5a5", ground: "#e0894f", glow: "#ff6b6b", emoji: "🌇" },
  },
  {
    name: "Neon Alley", desc: "3 rivals · enemy hits10 HP",
    playerHp: 100, enemyDmg: 10, boss: false, passage: 1,
    arena: { id: "neon", name: "Neon Alley", desc: "neon day", sky: "#a5f3fc", ground: "#c4b5fd", glow: "#22d3ee", emoji: "🌃" },
  },
  {
    name: "Frozen Temple", desc: "3 rivals ·60 HP · enemy hits12 HP",
    playerHp: 60, enemyDmg: 12, boss: false, passage: 2,
    arena: { id: "factory", name: "Frozen Temple", desc: "ice", sky: "#e8f6ff", ground: "#bfe6ff", glow: "#38bdf8", emoji: "❄️" },
  },
  {
    name: "Shadow Lord's Lair", desc: "BOSS ·3 HP sudden death · enemy hits1 HP",
    playerHp: 3, enemyDmg: 1, boss: true, passage: 2,
    arena: { id: "burning", name: "Shadow Lair", desc: "pale void", sky: "#e4dcf5", ground: "#c3b7e8", glow: "#a78bfa", emoji: "💀" },
  },
];

/** Quick-fight typing pace:0 Beginner20 /1 Steady35 /2 Swift60 */
export interface PaceCfg { name: string; wpm: number; words: number; passage: 0 | 1 | 2 }
export const PACES: PaceCfg[] = [
  { name: "Beginner", wpm: 20, words: 3, passage: 0 },
  { name: "Steady", wpm: 35, words: 4, passage: 1 },
  { name: "Swift", wpm: 60, words: 5, passage: 2 },
];

/** Enemy attack cadence (index = quick difficulty0-2 OR campaign level0-4) */
export interface ThreatCfg { tick: number; chance: number; windup: number }
export const THREATS: ThreatCfg[] = [
  { tick: 1400, chance: 0.04, windup: 2000 },
  { tick: 1100, chance: 0.055, windup: 1800 },
  { tick: 900, chance: 0.07, windup: 1600 },
  { tick: 700, chance: 0.09, windup: 1400 },
  { tick: 550, chance: 0.11, windup: 1200 },
];

export const QUICK_DMG = [5, 10, 12]; // Easy / Normal / Hard (reference numbers)

function pick(pool: string[]): string {
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Quick-fight passage by pace */
export function genPassage(pace: number): string[] {
  const p = PACES[Math.min(2, Math.max(0, pace))];
  const out: string[] = [];
  for (let i = 0; i < p.words; i++) {
    if (p.passage === 0) out.push(pick(WORDS_EASY));
    else if (p.passage === 1) out.push(Math.random() < 0.5 ? pick(WORDS_EASY) : pick(WORDS_MED));
    else out.push(Math.random() < 0.4 ? pick(WORDS_MED) : pick(WORDS_HARD));
  }
  return out;
}

/** Campaign passage by level */
export function genCampaignPassage(level: number): string[] {
  const lv = LEVELS[Math.min(LEVELS.length - 1, Math.max(0, level))];
  return genPassage(lv.passage);
}

/* ---------- persistence (localStorage) ---------- */
export interface Settings {
  sfx: boolean;
  music: boolean;
  soundVol: number;
  musicVol: number;
  clicks: boolean;
  reduceMotion: boolean;
  reduceFlash: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  sfx: true, music: true, soundVol: 80, musicVol: 70,
  clicks: true, reduceMotion: false, reduceFlash: false,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem("skf_settings");
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem("skf_settings", JSON.stringify(s)); } catch { /* ignore */ }
}

/** highest cleared level index +1 (0 = none cleared) */
export function loadProgress(): number {
  try { return Math.min(LEVELS.length, Math.max(0, Number(localStorage.getItem("skf_progress")) || 0)); } catch { return 0; }
}
export function saveProgress(p: number) {
  try { localStorage.setItem("skf_progress", String(p)); } catch { /* ignore */ }
}
