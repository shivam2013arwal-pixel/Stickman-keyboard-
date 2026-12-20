// WebAudio SFX + local music player (no server upload)
let ctx: AudioContext | null = null;
let musicAudio: HTMLAudioElement | null = null;
let musicUrl: string | null = null;
let sfxVol = 0.8;
let musicVol = 0.6;

export function setSfxVol(v: number) { sfxVol = v; }
export function setMusicVol(v: number) {
  musicVol = v;
  if (musicAudio) musicAudio.volume = v;
}

function ac(): AudioContext {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType = "square", vol = 0.2, slide = 0) {
  try {
    const c = ac();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), c.currentTime + dur);
    g.gain.value = vol * sfxVol;
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g); g.connect(c.destination);
    o.start(); o.stop(c.currentTime + dur);
  } catch {}
}

function noise(dur: number, vol = 0.25) {
  try {
    const c = ac();
    const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource(); src.buffer = buf;
    const g = c.createGain(); g.gain.value = vol * sfxVol;
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1200;
    src.connect(f); f.connect(g); g.connect(c.destination); src.start();
  } catch {}
}

export const sfx = {
  punch() { noise(0.12, 0.4); tone(180, 0.1, "square", 0.25, -100); },
  kick() { noise(0.15, 0.45); tone(120, 0.15, "square", 0.3, -60); },
  crit() { tone(880, 0.2, "sawtooth", 0.3, 400); noise(0.2, 0.4); },
  combo() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.12, "square", 0.2), i * 60)); },
  hurt() { tone(200, 0.15, "sawtooth", 0.25, -120); },
  block() { tone(600, 0.08, "triangle", 0.2); },
  dodge() { tone(400, 0.12, "sine", 0.2, 300); },
  special() { tone(200, 0.4, "sawtooth", 0.3, 800); noise(0.3, 0.3); },
  victory() { [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.25, "triangle", 0.25), i * 120)); },
  defeat() { [400, 350, 300, 200].forEach((f, i) => setTimeout(() => tone(f, 0.3, "sawtooth", 0.2), i * 150)); },
  click() { tone(800, 0.05, "square", 0.12); },
  type() { tone(1200, 0.03, "square", 0.06); },
  error() { tone(150, 0.15, "square", 0.2); },
  countdown() { tone(440, 0.15, "square", 0.25); },
  go() { tone(880, 0.3, "square", 0.3); },
};

export interface Track { name: string; url: string; }

export function playMusicFile(file: File): Track {
  if (musicUrl) URL.revokeObjectURL(musicUrl);
  musicUrl = URL.createObjectURL(file);
  if (!musicAudio) musicAudio = new Audio();
  musicAudio.src = musicUrl;
  musicAudio.volume = musicVol;
  musicAudio.loop = true;
  musicAudio.play().catch(() => {});
  return { name: file.name, url: musicUrl };
}
export function pauseMusic() { musicAudio?.pause(); }
export function resumeMusic() { musicAudio?.play().catch(() => {}); }
export function stopMusic() { musicAudio?.pause(); if (musicAudio) musicAudio.currentTime = 0; }
export function isMusicPlaying() { return !!musicAudio && !musicAudio.paused; }
