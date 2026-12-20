"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import StickmanCanvas, { type AnimState } from "@/game/StickmanCanvas";
import MobileKeyboard from "@/game/MobileKeyboard";
import { FIGHTERS, SPECIALS, type Arena } from "@/game/data";
import { resolveTyping, styleRank } from "@/game/typing";
import { setSfxVol, sfx } from "@/game/audio";
import {
  LEVELS, PACES, QUICK_DMG, THREATS, genPassage, genCampaignPassage,
  loadSettings, saveSettings, loadProgress, saveProgress,
  DEFAULT_SETTINGS, type Settings,
} from "@/game/campaign";

let pid = 0;

/* reference-style padded score:000,123 */
function fmtScore(n: number): string {
  const s = String(Math.max(0, Math.floor(n))).padStart(6, "0");
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
function mmss(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/* shared nav for sub-screens (module scope) */
function Nav({ title, back }: { title: string; back: () => void }) {
  return (
    <div className="mb-3 flex items-center gap-3 pt-4">
      <button onClick={back} aria-label="Back" className="rounded-xl bg-white/10 px-3 py-2 text-sm font-black active:scale-95">←</button>
      <h1 className="text-xl font-black tracking-tight">{title}</h1>
    </div>
  );
}

interface Mirror {
  countdown: number | null;
  result: string | null;
  typed: string;
  playerHp: number;
  enemyHp: number;
  screen: string;
  correctChars: number;
  paused: boolean;
}

export default function Home() {
  /* ================= screens & run config ================= */
  const [screen, setScreen] = useState<"menu" | "campaign" | "quick" | "settings" | "howto" | "fight">("menu");
  const [runKind, setRunKind] = useState<"campaign" | "quick">("quick");
  const [levelIdx, setLevelIdx] = useState(0);
  const [pace, setPace] = useState(1);
  const [difficulty, setDifficulty] = useState(1);
  const [encounter, setEncounter] = useState(1); //1..3 rivals
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [progress, setProgress] = useState(0);

  /* ================= fight state ================= */
  const [typed, setTyped] = useState("");
  const [challenge, setChallenge] = useState<string[]>([]);
  const [enemyHp, setEnemyHp] = useState(60);
  const [playerHp, setPlayerHp] = useState(100);
  const [timer, setTimer] = useState(99);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [totalChars, setTotalChars] = useState(0);
  const [correctChars, setCorrectChars] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [wpm, setWpm] = useState(0);
  const [paused, setPaused] = useState(false);
  const [leftAnim, setLeftAnim] = useState<AnimState>("idle");
  const [rightAnim, setRightAnim] = useState<AnimState>("idle");
  const [leftFlash, setLeftFlash] = useState(0);
  const [rightFlash, setRightFlash] = useState(0);
  const [shake, setShake] = useState(0);
  const [particles, setParticles] = useState<{ id: number; x: number; y: number; vx: number; vy: number; color: string; life: number }[]>([]);
  const [dmgNums, setDmgNums] = useState<{ id: number; x: number; y: number; text: string; color: string; life: number }[]>([]);
  const [comboFx, setComboFx] = useState(0);
  const [lastSpecial, setLastSpecial] = useState("");
  const [score, setScore] = useState(0);
  const [hitLabel, setHitLabel] = useState<{ id: number; text: string; side: "left" | "right"; enemy?: boolean } | null>(null);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const [highlightOn, setHighlightOn] = useState(true);
  const [streak, setStreak] = useState(0);
  const [enemyWarn, setEnemyWarn] = useState(false);
  const [isBoss, setIsBoss] = useState(false); // render-safe boss flag (engine uses bossRef)

  /* ================= refs ================= */
  const stateRef = useRef<Mirror>({
    countdown: null, result: null, typed: "", playerHp: 100, enemyHp: 60,
    screen: "menu", correctChars: 0, paused: false,
  });
  const wordCleanRef = useRef(true);
  const pendingHitRef = useRef<number | null>(null);
  const lastLetterAnimRef = useRef(0);
  const fightStartRef = useRef(0); // set in startFight (Date.now() is impure in render)
  const enemyDmgRef = useRef(10);
  const bossRef = useRef(false);
  const maxHpRef = useRef(100);
  const counterRef = useRef(0);
  const lastFightRef = useRef<[string, number, number]>(["quick", 1, 1]);
  const threatRef = useRef({ tick: 900, chance: 0.07, windup: 1600 });

  const target = challenge.join(" ");

  /* ================= settings persistence ================= */
  useEffect(() => {
    // deferred load (avoids hydration mismatch + setState-in-effect lint)
    const t = window.setTimeout(() => {
      setSettings(loadSettings());
      setProgress(loadProgress());
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => { saveSettings(settings); }, [settings]);
  useEffect(() => { setSfxVol(settings.sfx ? settings.soundVol / 100 : 0); }, [settings.sfx, settings.soundVol]);
  useEffect(() => {
    document.documentElement.classList.toggle("rm", settings.reduceMotion);
  }, [settings.reduceMotion]);

  /* ================= fx helpers ================= */
  const burst = useCallback((x: number, y: number, color: string) => {
    const ps: typeof particles = [];
    for (let i = 0; i < 14; i++) {
      ps.push({ id: pid++, x, y, vx: (Math.random() - 0.5) * 180, vy: -Math.random() * 140, color, life: 1 });
    }
    setParticles((p) => [...p, ...ps]);
  }, []);
  const addDmg = useCallback((x: number, y: number, text: string, color: string) => {
    setDmgNums((d) => [...d, { id: pid++, x, y, text, color, life: 1 }]);
  }, []);

  // reference: EVERY correct letter lands an immediate jab
  const letterStrike = useCallback(() => {
    const now = Date.now();
    if (now - lastLetterAnimRef.current >= 140) {
      lastLetterAnimRef.current = now;
      setLeftAnim("punch");
      window.setTimeout(() => setLeftAnim((a) => (a === "punch" ? "idle" : a)), 150);
    }
    if (!bossRef.current) {
      // chip damage (vs boss: letters are visual only — boss takes word strikes)
      window.setTimeout(() => setEnemyHp((h) => Math.max(0, h - 1)), 50);
    }
    burst(238, 112, FIGHTERS[0].glow);
  }, [burst]);

  useEffect(() => {
    const iv = setInterval(() => {
      setParticles((ps) => ps.map((p) => ({ ...p, x: p.x + p.vx * 0.03, y: p.y + p.vy * 0.03, vy: p.vy + 12, life: p.life - 0.03 })).filter((p) => p.life > 0));
      setDmgNums((ds) => ds.map((d) => ({ ...d, y: d.y - 1, life: d.life - 0.02 })).filter((d) => d.life > 0));
    }, 30);
    return () => clearInterval(iv);
  }, []);

  /* ================= fight setup ================= */
  const cancelWindup = useCallback(() => {
    if (pendingHitRef.current !== null) {
      window.clearTimeout(pendingHitRef.current);
      pendingHitRef.current = null;
    }
    setEnemyWarn(false);
  }, []);

  const startFight = useCallback((kind: "campaign" | "quick", a: number, b: number) => {
    const lv = kind === "campaign" ? LEVELS[a] : null;
    const maxHp = lv ? lv.playerHp : 100;
    const dmg = lv ? lv.enemyDmg : QUICK_DMG[b];
    lastFightRef.current = [kind, a, b];
    setRunKind(kind);
    setLevelIdx(kind === "campaign" ? a : 0);
    setPace(kind === "quick" ? a : 1);
    setDifficulty(kind === "quick" ? b : 0);
    setEncounter(1);
    setPlayerHp(maxHp);
    setEnemyHp(lv?.boss ? 3 : 60);
    setChallenge(kind === "campaign" ? genCampaignPassage(a) : genPassage(a));
    setTyped(""); setTimer(99); setCombo(0); setBestCombo(0);
    setTotalChars(0); setCorrectChars(0); setScore(0); setStreak(0);
    setCountdown(3); setResult(null); setWpm(0); setPaused(false);
    setLeftAnim("idle"); setRightAnim("idle"); setLeftFlash(0); setRightFlash(0); setShake(0);
    setParticles([]); setDmgNums([]); setComboFx(0); setLastSpecial("");
    setHitLabel(null); setNotice(null); setEnemyWarn(false);
    wordCleanRef.current = true;
    if (pendingHitRef.current !== null) { window.clearTimeout(pendingHitRef.current); pendingHitRef.current = null; }
    counterRef.current = 0;
    enemyDmgRef.current = dmg;
    bossRef.current = !!lv?.boss;
    setIsBoss(!!lv?.boss);
    maxHpRef.current = maxHp;
    // attack cadence: campaign by level, quick by difficulty
    threatRef.current = THREATS[kind === "campaign" ? a : b];
    fightStartRef.current = Date.now();
    setScreen("fight");
  }, []);

  /* ================= countdown / timer / labels ================= */
  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      sfx.go();
      const t = setTimeout(() => setCountdown(null), 700);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      setCountdown((c) => (c === null ? c : c - 1));
      sfx.countdown();
    }, 800);
    return () => clearTimeout(t);
  }, [countdown]);

  useEffect(() => {
    if (screen !== "fight" || countdown !== null || result || paused) return;
    const iv = setInterval(() => setTimer((t) => Math.max(0, t - 1)), 1000);
    return () => clearInterval(iv);
  }, [screen, countdown, result, paused]);

  // single guarded finish — freezes WPM, prevents double-result races
  const finish = useCallback((outcome: "VICTORY!" | "DEFEAT") => {
    if (stateRef.current.result) return;
    const mins = Math.max(0.05, (Date.now() - fightStartRef.current) / 60000);
    setWpm(Math.round((stateRef.current.correctChars / 5) / mins));
    setResult(outcome);
    if (outcome === "VICTORY!") {
      sfx.victory();
      if (runKind === "campaign") {
        setProgress((p) => {
          const n = Math.max(p, levelIdx + 1);
          saveProgress(n);
          return n;
        });
      }
    } else sfx.defeat();
  }, [runKind, levelIdx]);

  // time up → decide by remaining HP
  useEffect(() => {
    if (screen !== "fight" || countdown !== null || result || paused || timer > 0) return;
    const t = setTimeout(() => {
      const s = stateRef.current;
      finish(s.playerHp >= s.enemyHp ? "VICTORY!" : "DEFEAT");
    }, 200);
    return () => clearTimeout(t);
  }, [timer, screen, countdown, result, paused, finish]);

  useEffect(() => {
    if (!hitLabel) return;
    const t = setTimeout(() => setHitLabel(null), 750);
    return () => clearTimeout(t);
  }, [hitLabel]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 1700);
    return () => clearTimeout(t);
  }, [notice]);

  // mirror state for async guards
  useEffect(() => {
    stateRef.current = { countdown, result, typed, playerHp, enemyHp, screen, correctChars, paused };
  });

  /* ================= attacks ================= */
  const doAttack = useCallback((isCombo: boolean, isSpecial: boolean) => {
    const base = isCombo ? 18 : 9;
    const power = isSpecial ? 1.8 : 1;
    const crit = Math.random() < 0.2 ? 1.5 : 1;
    // boss sudden-death: every strike deals exactly1
    const dmg = bossRef.current ? 1 : Math.min(35, Math.round(base * power * crit * (1 + combo * 0.03)));
    const anim: AnimState = isSpecial ? "special" : Math.random() < 0.5 ? "kick" : "punch";
    setScore((s) => s + dmg);
    setLeftAnim(anim);
    let sp = "";
    if (isSpecial) {
      sp = SPECIALS[Math.floor(Math.random() * SPECIALS.length)];
      setLastSpecial(sp);
      sfx.special();
    } else sfx.kick();
    setHitLabel({ id: pid++, text: (isSpecial ? sp.split(" ")[0] : anim === "kick" ? "KICK" : "PUNCH") + "!", side: "right" });
    const now = Date.now();
    // (flash/shake reduction is applied at render — see flashOff)
    setRightFlash(now);
    if (anim !== "special") setShake(now);
    burst(240, 110, FIGHTERS[0].glow);
    addDmg(210, 100, dmg.toString(), isCombo ? "#fde047" : "#fff");
    if (isCombo) { setComboFx(now); sfx.combo(); }
    setTimeout(() => setRightAnim("hurt"), 80);
    setTimeout(() => setLeftAnim("idle"), isSpecial ? 450 : 300);
    setTimeout(() => setRightAnim("idle"), 450);
    setTimeout(() => setEnemyHp((h) => Math.max(0, h - dmg)), 200);
  }, [combo, burst, addDmg]);

  const doEnemyAttack = useCallback(() => {
    if (stateRef.current.result || stateRef.current.paused) return;
    const now = Date.now();
    const dmg = enemyDmgRef.current;
    const isSpecial = Math.random() < 0.2;
    const anim: AnimState = isSpecial ? "special" : Math.random() < 0.5 ? "kick" : "punch";
    setRightAnim(anim);
    if (isSpecial) { sfx.special(); } else sfx.hurt();
    setHitLabel({ id: pid++, text: anim === "kick" ? "HIT!" : isSpecial ? "SUPER!" : "OUCH!", side: "left", enemy: true });
    setLeftFlash(now);
    if (anim !== "special") setShake(now);
    burst(160, 110, FIGHTERS[1].glow);
    addDmg(190, 100, dmg.toString(), "#f87171");
    setTimeout(() => setLeftAnim("hurt"), 80);
    setTimeout(() => setRightAnim("idle"), isSpecial ? 450 : 300);
    setTimeout(() => setLeftAnim("idle"), 450);
    setTimeout(() => {
      const nh = Math.max(0, stateRef.current.playerHp - dmg);
      setPlayerHp(nh);
      if (nh <= 0) queueMicrotask(() => finish("DEFEAT"));
    }, 200);
  }, [burst, addDmg, finish]);

  // reference: enemy windup → warning window → hit lands unless clean-word block
  const windupRef = useRef(1600);
  const startWindup = useCallback(() => {
    if (pendingHitRef.current !== null) return;
    const st = stateRef.current;
    if (st.countdown !== null || st.paused || st.result || st.enemyHp <= 0) return;
    setEnemyWarn(true);
    setRightAnim("punch");
    pendingHitRef.current = window.setTimeout(() => {
      pendingHitRef.current = null;
      setEnemyWarn(false);
      const s = stateRef.current;
      if (s.result || s.paused || s.screen !== "fight" || s.countdown !== null || s.enemyHp <= 0) return;
      doEnemyAttack();
    }, windupRef.current);
  }, [doEnemyAttack]);

  /** clean word during windup → BLOCKED */
  const tryBlock = useCallback(() => {
    if (pendingHitRef.current === null) return false;
    window.clearTimeout(pendingHitRef.current);
    pendingHitRef.current = null;
    setEnemyWarn(false);
    setLeftAnim("block");
    setRightAnim("idle");
    window.setTimeout(() => { setLeftAnim((a) => (a === "block" ? "idle" : a)); }, 420);
    setHitLabel({ id: pid++, text: "BLOCKED!", side: "left" });
    sfx.block();
    return true;
  }, []);

  /* ================= enemy attack timer ================= */
  useEffect(() => {
    if (screen !== "fight" || result || paused || countdown !== null) return;
    const th = threatRef.current;
    windupRef.current = th.windup;
    const iv = window.setInterval(() => {
      const st = stateRef.current;
      if (st.paused || st.result || st.countdown !== null || st.screen !== "fight" || st.enemyHp <= 0) return;
      if (Math.random() < th.chance) startWindup();
    }, th.tick);
    return () => window.clearInterval(iv);
  }, [screen, result, paused, countdown, startWindup]);

  /* ================= encounter / victory chain ================= */
  useEffect(() => {
    if (screen !== "fight" || paused || countdown !== null || result || enemyHp > 0) return;
    let t2 = 0;
    const t1 = window.setTimeout(() => {
      setNotice({ id: pid++, text: encounter < 3 ? "RIVAL DOWN!" : "K.O.!" });
      t2 = window.setTimeout(() => {
        if (stateRef.current.result) return;
        if (encounter < 3) {
          // next rival: full re-init (metadata §10.10)
          if (runKind === "campaign") setPlayerHp((h) => Math.min(maxHpRef.current, h + 30));
          setEncounter((e) => e + 1);
          setEnemyHp(bossRef.current ? 3 : 60);
          setChallenge(runKind === "campaign" ? genCampaignPassage(levelIdx) : genPassage(pace));
          setTyped("");
          setTimer(99);
          setCountdown(3);
          wordCleanRef.current = true;
          setHitLabel(null); setLastSpecial("");
          if (pendingHitRef.current !== null) { window.clearTimeout(pendingHitRef.current); pendingHitRef.current = null; }
          setEnemyWarn(false);
        } else {
          finish("VICTORY!");
        }
      }, 1400);
    }, 150);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [enemyHp, screen, paused, countdown, result, encounter, runKind, levelIdx, pace, finish]);

  /* ================= typing ================= */
  const handleType = (val: string) => {
    if (countdown !== null || result || paused || screen !== "fight") return;
    if (stateRef.current.enemyHp <= 0) return; // RIVAL DOWN window
    const r = resolveTyping(typed, val, target);
    if (r.newChar) {
      setTotalChars((t) => t + 1);
      if (r.charCorrect) {
        setCorrectChars((c) => c + 1);
        if (settings.clicks) sfx.click();
        if (/[a-z]/.test(r.typed.slice(-1))) letterStrike();
      } else {
        sfx.error();
        setCombo((c) => Math.max(0, c - 1));
        setStreak(0); // typo breaks the style streak
        wordCleanRef.current = false;
        // campaign rule: typo → nearest rival counterattacks (1.5s cooldown)
        if (runKind === "campaign" && Date.now() - counterRef.current > 1500) {
          counterRef.current = Date.now();
          window.setTimeout(() => {
            if (!stateRef.current.result && !stateRef.current.paused) doEnemyAttack();
          }, 150);
        }
      }
    }
    setTyped(r.typed);
    if (r.wordCompleted) {
      sfx.type();
      doAttack(false, Math.random() < 0.08);
      if (wordCleanRef.current) {
        setStreak((s) => s + 1);
        tryBlock();
      }
      wordCleanRef.current = true;
    }
    if (r.challengeCompleted) {
      const nc = combo + 1;
      setCombo(nc);
      setBestCombo((b) => Math.max(b, nc));
      doAttack(true, true); // FINISHING MOVE — always a special
      if (wordCleanRef.current) {
        setStreak((s) => s + 1);
        tryBlock();
      }
      wordCleanRef.current = true;
      setTyped("");
      setChallenge(runKind === "campaign" ? genCampaignPassage(levelIdx) : genPassage(pace));
    }
  };
  const handleBack = () => {
    if (stateRef.current.countdown !== null || stateRef.current.result || stateRef.current.paused) return;
    setTyped((t) => t.slice(0, -1));
  };
  const handleNewWords = () => {
    if (stateRef.current.countdown !== null || stateRef.current.result || stateRef.current.paused) return;
    setChallenge(runKind === "campaign" ? genCampaignPassage(levelIdx) : genPassage(pace));
    setTyped("");
    sfx.click();
  };
  const togglePause = () => {
    if (screen !== "fight" || countdown !== null || result) return;
    const next = !paused;
    if (next && pendingHitRef.current !== null) {
      window.clearTimeout(pendingHitRef.current);
      pendingHitRef.current = null;
      setEnemyWarn(false);
      setRightAnim("idle");
    }
    setPaused(next);
    sfx.click();
  };

  // fresh closures for the window keydown listener
  const uiRef = useRef({ type: handleType, back: handleBack, words: handleNewWords, pause: togglePause });
  useEffect(() => {
    uiRef.current = { type: handleType, back: handleBack, words: handleNewWords, pause: togglePause };
  });

  // physical keyboard (desktop): letters/space type, Enter = new passage, Esc = pause
  useEffect(() => {
    if (screen !== "fight") return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); uiRef.current.pause(); return; }
      if (e.repeat) return;
      if (e.key === "Backspace") { e.preventDefault(); uiRef.current.back(); }
      else if (e.key === "Enter") { e.preventDefault(); uiRef.current.words(); }
      else if (e.key === " " || /^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        uiRef.current.type(stateRef.current.typed + e.key.toLowerCase());
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [screen]);

  /* ================= local music (settings) ================= */
  const [tracks, setTracks] = useState<{ name: string; url: string }[]>([]);
  const [nowPlaying, setNowPlaying] = useState<string | null>(null);
  const [musicOn, setMusicOn] = useState(false);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const onMusicFiles = (files: FileList | null) => {
    if (!files) return;
    const list: { name: string; url: string }[] = [];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("audio/")) continue;
      list.push({ name: f.name, url: URL.createObjectURL(f) });
    }
    setTracks((prev) => [...prev, ...list]);
  };
  const playTrack = (t: { name: string; url: string }) => {
    musicAudioRef.current?.pause();
    const a = new Audio(t.url);
    a.loop = true;
    a.volume = settings.musicVol / 100;
    a.play().catch(() => {});
    musicAudioRef.current = a;
    setNowPlaying(t.name);
    setMusicOn(true);
  };
  const toggleMusic = async () => {
    const a = musicAudioRef.current;
    if (!a) { if (tracks.length > 0) playTrack(tracks[0]); return; }
    if (musicOn) { a.pause(); setMusicOn(false); }
    else { await a.play().catch(() => {}); setMusicOn(true); }
  };
  useEffect(() => {
    if (musicAudioRef.current) musicAudioRef.current.volume = settings.musicVol / 100;
  }, [settings.musicVol]);

  /* ================= derived (render) ================= */
  const player = FIGHTERS[0];
  const rival = FIGHTERS[1 + ((encounter - 1 + levelIdx) % 4)];
  const theme: Arena = runKind === "campaign"
    ? LEVELS[levelIdx].arena
    : LEVELS[(encounter + pace) % 4].arena;
  // stage background: sky on top, ground band where the stickmen stand (78%)
  const bg = `linear-gradient(180deg, ${theme.sky} 0%, ${theme.sky} 70%, ${theme.ground} 70%, ${theme.ground} 100%)`;

  const leftAnimShown: AnimState = result ? (result === "VICTORY!" ? "victory" : "defeat") : leftAnim;
  const rightAnimShown: AnimState = result ? (result === "VICTORY!" ? "defeat" : "victory") : rightAnim;

  const trimmedTyped = typed.trim();
  const wordIdx = Math.min(trimmedTyped ? trimmedTyped.split(" ").length : 0, Math.max(0, challenge.length - 1));
  const curWord = challenge[wordIdx] ?? "";
  const spIdx = typed.lastIndexOf(" ");
  const curTypedPart = spIdx === -1 ? typed : typed.slice(spIdx + 1);
  const acc = totalChars > 0 ? Math.round((correctChars / totalChars) * 100) : 100;
  const misses = totalChars - correctChars;
  const rank = styleRank(streak);
  const rankCls = rank === "SS" ? "text-fuchsia-400" : rank === "S" ? "text-orange-400"
    : rank === "A" ? "text-yellow-300" : rank === "B" ? "text-cyan-300"
    : rank === "C" ? "text-emerald-300" : "text-slate-300";
  const modeChip = runKind === "campaign" ? `CAMPAIGN · L${levelIdx + 1}` : `QUICK · ${PACES[pace].name}`;
  const flashOff = settings.reduceFlash;

  /* ================= render ================= */
  return (
    <div className="min-h-screen bg-black text-white">
      {/* ===== MENU ===== */}
      {screen === "menu" && (
        <div className="mx-auto max-w-md px-5 pt-10 pb-10">
          <div className="title-logo">STICKMAN KEYBOARD FIGHTER</div>
          <div className="title-sub">TYPING BEAT EM UP</div>
          <button onClick={() => setScreen("campaign")} className="menu-card">
            <div className="t">🏆 CLASSIC CAMPAIGN</div>
            <div className="s">Five levels · three rivals each · boss at the end</div>
          </button>
          <button onClick={() => setScreen("quick")} className="menu-card">
            <div className="t">⚡ QUICK FIGHT</div>
            <div className="s">Pick your pace and difficulty · three rivals, one run</div>
          </button>
          <div className="mt-4 flex gap-2">
            <button onClick={() => setScreen("settings")} className="menu-small">⚙️ SETTINGS</button>
            <button onClick={() => setScreen("howto")} className="menu-small">❓ HOW TO PLAY</button>
          </div>
          <p className="mt-6 text-center text-xs text-white/40">
            Letters jab · Space = heavy strike · finish a clean word to BLOCK!
          </p>
        </div>
      )}

      {/* ===== CAMPAIGN LEVEL LIST ===== */}
      {screen === "campaign" && (
        <div className="mx-auto max-w-md px-4 pb-10">
          <Nav title="🏆 Classic Campaign" back={() => setScreen("menu")} />
          <p className="mb-3 text-xs text-white/50">Progress saves on this device. Boss unlocks after Frozen Temple.</p>
          {LEVELS.map((lv, i) => {
            const locked = i > progress;
            const cleared = i < progress;
            return (
              <button
                key={lv.name}
                disabled={locked}
                onClick={() => { sfx.click(); startFight("campaign", i, 0); }}
                className={`mb-2.5 block w-full rounded-2xl p-4 text-left border-2 ${locked ? "border-white/5 bg-white/5 opacity-50" : cleared ? "border-emerald-500/60 bg-emerald-500/10" : "border-white/15 bg-white/10"} ${locked ? "" : "active:scale-98"}`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-xl">{lv.arena.emoji}</span>
                  <span className="font-black">{i + 1}. {lv.name}</span>
                  {cleared && <span className="ml-auto rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-black">CLEARED</span>}
                  {locked && <span className="ml-auto text-sm">🔒</span>}
                </div>
                <div className="mt-1 text-xs text-white/55">{lv.desc}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* ===== QUICK FIGHT SETUP ===== */}
      {screen === "quick" && (
        <div className="mx-auto max-w-md px-4 pb-10">
          <Nav title="⚡ Quick Fight" back={() => setScreen("menu")} />
          <div className="mb-1 text-xs font-black tracking-wider text-white/60">TYPING PACE</div>
          <div className="mb-4 grid grid-cols-3 gap-2">
            {PACES.map((p, i) => (
              <button key={p.name} onClick={() => { setPace(i); sfx.click(); }}
                className={`rounded-xl p-3 text-center border-2 ${pace === i ? "border-orange-500 bg-orange-500/20" : "border-white/10 bg-white/5"}`}>
                <div className="text-sm font-black">{p.name}</div>
                <div className="text-[11px] text-white/50">{p.wpm} WPM</div>
              </button>
            ))}
          </div>
          <div className="mb-1 text-xs font-black tracking-wider text-white/60">DIFFICULTY</div>
          <div className="mb-4 grid grid-cols-3 gap-2">
            {["Easy", "Normal", "Hard"].map((d, i) => (
              <button key={d} onClick={() => { setDifficulty(i); sfx.click(); }}
                className={`rounded-xl p-3 text-center border-2 ${difficulty === i ? "border-orange-500 bg-orange-500/20" : "border-white/10 bg-white/5"}`}>
                <div className="text-sm font-black">{d}</div>
                <div className="text-[11px] text-white/50">{QUICK_DMG[i]} HP/hit</div>
              </button>
            ))}
          </div>
          <p className="mb-3 text-xs text-white/50">Three rivals · one run · no heal between rivals.</p>
          <button onClick={() => { sfx.click(); startFight("quick", pace, difficulty); }}
            className="w-full rounded-2xl bg-orange-600 py-4 text-lg font-black active:scale-98">
            ▶ START FIGHT
          </button>
        </div>
      )}

      {/* ===== SETTINGS ===== */}
      {screen === "settings" && (
        <div className="mx-auto max-w-md px-4 pb-10">
          <Nav title="⚙️ Settings" back={() => setScreen("menu")} />
          <div className="space-y-2.5">
            {([
              ["sfx", "Combat sounds"],
              ["music", "Campaign music"],
              ["clicks", "Typing clicks"],
              ["reduceMotion", "Reduce motion and effects"],
              ["reduceFlash", "Reduce hit flashes"],
            ] as const).map(([key, label]) => (
              <button key={key}
                onClick={() => { setSettings((s) => ({ ...s, [key]: !s[key] })); sfx.click(); }}
                className="flex w-full items-center justify-between rounded-xl bg-white/10 p-3.5">
                <span className="text-sm font-black">{label}</span>
                <span className={`rounded-full px-3 py-1 text-xs font-black ${settings[key] ? "bg-emerald-600" : "bg-white/20"}`}>
                  {settings[key] ? "ON" : "OFF"}
                </span>
              </button>
            ))}
            <div className="rounded-xl bg-white/10 p-3.5">
              <div className="text-xs font-bold">Sound volume {settings.soundVol}%</div>
              <input type="range" min={0} max={100} value={settings.soundVol}
                onChange={(e) => setSettings((s) => ({ ...s, soundVol: Number(e.target.value) }))} className="w-full" />
              <div className="mt-2 text-xs font-bold">Music volume {settings.musicVol}%</div>
              <input type="range" min={0} max={100} value={settings.musicVol}
                onChange={(e) => setSettings((s) => ({ ...s, musicVol: Number(e.target.value) }))} className="w-full" />
            </div>
            <div className="rounded-xl bg-white/10 p-3.5">
              <div className="text-sm font-black">Campaign music track</div>
              <div className="text-[11px] text-white/50">MP3 / WAV / OGG — plays locally, never uploaded</div>
              <input type="file" accept="audio/*" className="mt-2 w-full text-xs"
                onChange={(e) => onMusicFiles(e.target.files)} />
              <div className="mt-2 flex gap-2">
                <button onClick={toggleMusic} className="flex-1 rounded-lg bg-orange-600 py-2 text-xs font-black">
                  {musicOn ? "⏸ Pause" : "▶ Play"}
                </button>
                {nowPlaying && <span className="self-center text-[11px] text-emerald-300">♪ {nowPlaying}</span>}
              </div>
            </div>
            <button onClick={() => { saveProgress(0); setProgress(0); sfx.click(); }}
              className="w-full rounded-xl bg-red-900/40 p-3.5 text-sm font-black">
              Reset campaign progress
            </button>
          </div>
        </div>
      )}

      {/* ===== HOW TO ===== */}
      {screen === "howto" && (
        <div className="mx-auto max-w-md px-4 pb-10">
          <Nav title="❓ How to Play" back={() => setScreen("menu")} />
          <div className="space-y-2.5 text-sm leading-relaxed text-white/80">
            <div className="rounded-xl bg-white/5 p-3"><b>1.</b> Type the highlighted letters — <b>every letter lands a jab</b>.</div>
            <div className="rounded-xl bg-white/5 p-3"><b>2.</b> Press <b>SPACE</b> to confirm a word — a <b>clean word lands a heavy strike</b>.</div>
            <div className="rounded-xl bg-white/5 p-3"><b>3.</b> Finish the passage — the last word triggers a <b>FINISHING MOVE</b>.</div>
            <div className="rounded-xl bg-white/5 p-3"><b>4.</b> When the <span className="text-red-400">warning</span> appears, finish a <b>CLEAN word</b> during it to <b>BLOCK</b> the enemy strike.</div>
            <div className="rounded-xl bg-white/5 p-3"><b>5.</b> Typos break your streak and drop your rank. In Campaign the rival <b>counterattacks</b>!</div>
            <div className="rounded-xl bg-white/5 p-3"><b>6.</b> Style rank: <b>D→C→B→A→S→SS</b> at3/6/10/15/22 clean words in a row.</div>
            <div className="rounded-xl bg-white/5 p-3"><b>7.</b> Three rivals per fight. <b>Esc</b> or ⏸ pauses — “READY WHEN YOU ARE”.</div>
            <div className="rounded-xl bg-white/5 p-3"><b>Mobile:</b> SPACE confirms words · ENTER = new passage · 🌐/⇧ toggles the orange next-key hint.</div>
          </div>
        </div>
      )}

      {/* ===== FIGHT (portrait) ===== */}
      {screen === "fight" && (
        <div className="fight-col select-none">
          {/* top HUD: You / encounter / Rival */}
          <div className="fight-top">
            <div className="hp-side">
              <div className="hp-name">You</div>
              <div className="hp-bar"><div className={`hp-fill ${playerHp < 30 ? "low" : ""}`} style={{ width: `${playerHp}%` }} /></div>
              <div className="hp-num">{playerHp} HP</div>
            </div>
            <div className="enc-badge">{encounter}/3</div>
            <div className="hp-side right">
              <div className="hp-name">Rival</div>
              <div className="hp-bar"><div className={`hp-fill ${enemyHp < 20 ? "low" : ""}`} style={{ width: `${Math.min(100, (enemyHp / (isBoss ? 3 : 60)) * 100)}%` }} /></div>
              <div className="hp-num">{enemyHp}%</div>
            </div>
          </div>

          {/* arena — bright stage so the black stickmen stay visible */}
          <div className={`arena ${enemyWarn ? "arena-warn" : ""}`} style={{ background: bg }}>
            <StickmanCanvas
              left={player} right={rival} arena={theme}
              leftAnim={leftAnimShown} rightAnim={rightAnimShown}
              leftFlash={flashOff ? 0 : leftFlash} rightFlash={flashOff ? 0 : rightFlash}
              shake={flashOff ? 0 : shake}
              particles={particles} dmgNums={dmgNums} comboFx={comboFx}
            />

            {/* floating passage — next letter red-boxed */}
            <div className="passage">
              {target.split("").map((ch, i) => {
                const cls = i < typed.length ? "done" : i === typed.length && ch !== " " ? "next" : "";
                return <span key={i} className={cls}>{ch === " " ? "\u00A0" : ch}</span>;
              })}
            </div>

            {/* combo + rank badge row */}
            <div className="badge-row">
              <span className="combo-badge">{combo} COMBO</span>
              <span className={`rank-badge ${rankCls}`}>{rank}</span>
            </div>

            {/* enemy windup warning */}
            {enemyWarn && (
              <div className="warn-banner">⚠ ENEMY ATTACK — clean word se BLOCK!</div>
            )}

            {/* comic combo burst */}
            {combo >= 2 && comboFx > 0 && (
              <div key={comboFx} className="combo-burst">
                <span className="n">{combo}</span>
                <span className="t">HIT COMBO!</span>
              </div>
            )}

            {/* hit labels */}
            {hitLabel && (
              <div key={hitLabel.id} className={`hit-label ${hitLabel.side} ${hitLabel.enemy ? "enemy" : ""}`}>{hitLabel.text}</div>
            )}

            {/* special pill */}
            {lastSpecial && !result && (
              <div className="absolute left-1/2 top-[104px] z-10 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs font-black text-yellow-300 shadow">
                ✨ {lastSpecial}!
              </div>
            )}

            {/* RIVAL DOWN notice */}
            {notice && (
              <div key={notice.id} className="notice">{notice.text}</div>
            )}

            {/* countdown */}
            {countdown !== null && (
              <div className="absolute inset-0 z-20 grid place-items-center bg-black/70">
                <div className="text-center">
                  <div className="text-7xl font-black drop-shadow-[0_0_30px_rgba(255,255,255,.6)]">{countdown === 0 ? "GO!" : countdown}</div>
                  <div className="mt-2 text-sm font-bold text-white/80">Orange key = next letter</div>
                </div>
              </div>
            )}

            {/* pause overlay */}
            {paused && !result && (
              <div className="absolute inset-0 z-30 grid place-items-center bg-black/85">
                <div className="text-center">
                  <div className="text-3xl font-black tracking-wide">READY WHEN YOU ARE</div>
                  <div className="mt-4 flex gap-2">
                    <button onClick={togglePause} className="rounded-xl bg-orange-600 px-6 py-3 font-black active:scale-95">RESUME</button>
                    <button onClick={() => { setPaused(false); setScreen("menu"); }} className="rounded-xl bg-white/20 px-6 py-3 font-black active:scale-95">QUIT</button>
                  </div>
                </div>
              </div>
            )}

            {/* fight complete / defeat */}
            {result && (
              <div className="absolute inset-0 z-30 grid place-items-center bg-black/85">
                <div className="w-full max-w-xs rounded-3xl bg-white/10 p-6 text-center">
                  <div className={`text-3xl font-black ${result === "VICTORY!" ? "text-yellow-400" : "text-red-500"}`}>
                    {result === "VICTORY!" ? "FIGHT COMPLETE" : "DEFEAT"}
                  </div>
                  <div className="mt-1 text-sm text-white/70">
                    {result === "VICTORY!"
                      ? (runKind === "campaign" ? `${LEVELS[levelIdx].name} cleared!` : "Three rivals defeated!")
                      : (runKind === "campaign" ? LEVELS[levelIdx].name : "Quick Fight")}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-black/40 py-2"><div className="text-lg font-black text-yellow-300">{wpm}</div><div className="text-[10px] text-white/50">WPM</div></div>
                    <div className="rounded-xl bg-black/40 py-2"><div className="text-lg font-black text-yellow-300">{acc}%</div><div className="text-[10px] text-white/50">Accuracy</div></div>
                    <div className="rounded-xl bg-black/40 py-2"><div className="text-lg font-black text-yellow-300">{bestCombo}</div><div className="text-[10px] text-white/50">Best combo</div></div>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button onClick={() => { const [k, a, b] = lastFightRef.current; startFight(k as "campaign" | "quick", a, b); }}
                      className="flex-1 rounded-xl bg-orange-600 py-3 font-black active:scale-95">
                      {result === "VICTORY!" ? "PLAY AGAIN" : "RETRY"}
                    </button>
                    <button onClick={() => setScreen("menu")} className="flex-1 rounded-xl bg-white/20 py-3 font-black active:scale-95">MENU</button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* reference-style stats block */}
          <div className="stats-block">
            <div className="stats-line">
              {correctChars} GOOD / {misses} MISS / {acc}% / {mmss(timer)}
            </div>
            <div className="stats-row">
              <div className="big-score">{fmtScore(score)}</div>
              <div className="stats-right">
                <span className="mode-chip">{modeChip}</span>
                <button onClick={togglePause} aria-label="Pause" className="mini-btn" disabled={countdown !== null || !!result}>⏸</button>
              </div>
            </div>
          </div>

          {/* status chips */}
          <div className="status-row">
            <div className="status-chip">Health<br />❤️ {playerHp}%</div>
            <div className="type-box">
              <div className="lbl">Type:</div>
              <div className="word">
                {curWord.split("").map((ch, i) => (
                  <span key={i} className={i < curTypedPart.length ? "done" : ""}>
                    {i === curTypedPart.length ? <b className="next-ch">{ch}</b> : ch}
                  </span>
                ))}
              </div>
            </div>
            <div className="status-chip">Mode:<br /><span className="text-cyan-300">{runKind === "campaign" ? "CAMPAIGN" : "QUICK"}</span></div>
          </div>

          {/* on-screen keyboard (portrait requirement) */}
          <div className="kb-wrap">
            <MobileKeyboard
              nextChar={countdown === null && !result && !paused && enemyHp > 0 ? (target[typed.length] ?? "").toLowerCase() : ""}
              onKey={(ch) => handleType(typed + ch)}
              onBackspace={handleBack}
              onEnter={handleNewWords}
              highlightOn={highlightOn}
              onToggleHighlight={() => setHighlightOn((v) => !v)}
              disabled={countdown !== null || !!result || paused || enemyHp <= 0}
            />
          </div>
        </div>
      )}
    </div>
  );
}
