export type CharacterId = "hero" | "shadow" | "cyber" | "fire" | "lightning";
export type ArenaId = "neon" | "factory" | "underground" | "cyberpunk" | "burning" | "temple" | "rooftop";

export interface Fighter {
  id: CharacterId;
  name: string;
  title: string;
  color: string;
  glow: string;
  accent: string;
  power: number; // damage multiplier
  speed: number; // word difficulty bonus
  special: string;
  desc: string;
  emoji: string;
}

export const FIGHTERS: Fighter[] = [
  { id: "hero", name: "Stickman Hero", title: "The Keyboard Legend", color: "#ffffff", glow: "#ff6a00", accent: "#ff6a00", power: 1.0, speed: 1.0, special: "Shadow Punch", desc: "Balanced legend. Fast hands, clean combos.", emoji: "🥷" },
  { id: "shadow", name: "Shadow Warrior", title: "Silent Strike", color: "#a78bfa", glow: "#7c3aed", accent: "#7c3aed", power: 1.15, speed: 0.95, special: "Void Strike", desc: "Heavy damage, slower typing rhythm.", emoji: "🥷" },
  { id: "cyber", name: "Cyber Fighter", title: "Neon Machine", color: "#22d3ee", glow: "#06b6d4", accent: "#22d3ee", power: 1.05, speed: 1.15, special: "Energy Blast", desc: "Fastest typing. Critical hits often.", emoji: "🤖" },
  { id: "fire", name: "Fire Warrior", title: "Inferno Fist", color: "#fb923c", glow: "#ef4444", accent: "#ef4444", power: 1.2, speed: 0.9, special: "Fire Strike", desc: "Burning combos. Massive finishing damage.", emoji: "🔥" },
  { id: "lightning", name: "Lightning Fighter", title: "Thunder Hands", color: "#facc15", glow: "#eab308", accent: "#facc15", power: 1.1, speed: 1.1, special: "Lightning Kick", desc: "Electric speed. Chain combos quickly.", emoji: "⚡" },
];

export interface Arena {
  id: ArenaId;
  name: string;
  desc: string;
  sky: string;
  ground: string;
  glow: string;
  emoji: string;
}

export const ARENAS: Arena[] = [
  { id: "neon", name: "Dark Neon City", desc: "Rain-slick streets & neon signs", sky: "linear-gradient(180deg,#0b0620 0%,#1a0b2e 55%,#2a0a12 100%)", ground: "#1a1a22", glow: "#ff2d78", emoji: "🌃" },
  { id: "factory", name: "Abandoned Factory", desc: "Rust, sparks & broken machines", sky: "linear-gradient(180deg,#111827 0%,#1f2937 60%,#111 100%)", ground: "#222", glow: "#f97316", emoji: "🏭" },
  { id: "underground", name: "Underground Arena", desc: "Concrete pit. No rules.", sky: "linear-gradient(180deg,#000 0%,#111827 100%)", ground: "#111", glow: "#ef4444", emoji: "🥊" },
  { id: "cyberpunk", name: "Cyberpunk Street", desc: "Holograms & chrome lights", sky: "linear-gradient(180deg,#020617 0%,#0f172a 50%,#1e1b4b 100%)", ground: "#0f172a", glow: "#22d3ee", emoji: "🤖" },
  { id: "burning", name: "Burning Battlefield", desc: "Embers, smoke & fire", sky: "linear-gradient(180deg,#1a0500 0%,#431407 60%,#7c2d12 100%)", ground: "#292524", glow: "#f97316", emoji: "🔥" },
  { id: "temple", name: "Shadow Temple", desc: "Ancient stone & spirit flames", sky: "linear-gradient(180deg,#0f0f0f 0%,#1c1917 100%)", ground: "#1c1917", glow: "#a78bfa", emoji: "⛩️" },
  { id: "rooftop", name: "Night Rooftop", desc: "City lights below, stars above", sky: "linear-gradient(180deg,#020617 0%,#1e3a5f 70%,#0f172a 100%)", ground: "#1e293b", glow: "#38bdf8", emoji: "🌆" },
];

export const WORDS_EASY = ["shadow","blade","fire","storm","punch","kick","fast","hero","strike","light","dark","ninja","power","fight","win","dash","jump","block","combo","rage","neon","city","night","steel","fist","bolt","flame","storm","quick","brave"];
export const WORDS_MED = ["shadow","blade","thunder","warrior","dragon","phoenix","crimson","velvet","obsidian","tempest","samurai","phantom","inferno","electric","mystic","savage","hunter","rebel","titan","vortex","chaos","storm","strike","flame","power","ninja","legend","battle","energy","fury"];
export const WORDS_HARD = ["keyboard","fighter","champion","lightning","overdrive","nightmare","warrior","phoenix","inferno","tempest","samurai","phantom","obsidian","crimson","velvet","thunder","dragon","mystic","savage","vortex","chaos","rebel","titan","legend","battle","energy","fury","strike","flame","power"];

export function randWord(pool: string[]) { return pool[Math.floor(Math.random() * pool.length)]; }

export function genChallenge(level: number): string[] {
  // level 0 easy, 1 med, 2 hard, mixed
  const words: string[] = [];
  for (let i = 0; i < 4; i++) {
    const r = Math.random();
    if (level === 0) words.push(randWord(WORDS_EASY));
    else if (level === 1) words.push(r < 0.5 ? randWord(WORDS_EASY) : randWord(WORDS_MED));
    else words.push(r < 0.3 ? randWord(WORDS_MED) : randWord(WORDS_HARD));
  }
  // ensure unique-ish
  return words;
}

export const SPECIALS = ["Shadow Punch","Lightning Kick","Fire Strike","Energy Blast","Ultimate Combo","Rage Mode","Void Strike","Thunder Fist"];
