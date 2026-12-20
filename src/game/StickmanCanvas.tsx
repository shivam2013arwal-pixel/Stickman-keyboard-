"use client";
import { useEffect, useRef } from "react";
import type { Arena, Fighter } from "./data";

export type AnimState = "idle" | "walk" | "punch" | "kick" | "block" | "dodge" | "special" | "hurt" | "fall" | "victory" | "defeat" | "run";

// NOTE: the bright meadow background (blue sky + green hills + drifting
// clouds) is painted by the page behind this canvas — the canvas itself
// stays transparent and only draws fighters + FX.

interface Props {
  left: Fighter;
  right: Fighter;
  arena: Arena;
  leftAnim: AnimState;
  rightAnim: AnimState;
  leftFlash: number; // timestamp of hit
  rightFlash: number;
  shake: number; // timestamp
  particles: { id: number; x: number; y: number; vx: number; vy: number; color: string; life: number }[];
  dmgNums: { id: number; x: number; y: number; text: string; color: string; life: number }[];
  comboFx: number;
}

function drawStickman(
  ctx: CanvasRenderingContext2D,
  x: number, groundY: number, scale: number, facing: 1 | -1,
  color: string, glow: string, anim: AnimState, t: number, flash: boolean
) {
  const bob = anim === "idle" ? Math.sin(t * 4) * 3 : anim === "walk" || anim === "run" ? Math.abs(Math.sin(t * 10)) * 4 : 0;
  const lean = anim === "punch" ? 0.35 * facing : anim === "kick" ? 0.2 * facing : anim === "hurt" ? -0.3 * facing : anim === "dodge" ? -0.5 * facing : anim === "block" ? 0.1 * facing : 0;
  const crouch = anim === "dodge" ? 14 : anim === "block" ? 6 : anim === "fall" ? 30 : 0;
  const jumpY = anim === "special" ? Math.sin(Math.min(1, (t % 1)) * Math.PI) * -18 : 0;

  const hipY = groundY - 52 * scale - bob - crouch + jumpY;
  const hipX = x + lean * 20 * scale;
  const chestY = hipY - 34 * scale;
  const chestX = hipX + lean * 12 * scale;
  const headY = chestY - 26 * scale;
  const headX = chestX + lean * 6 * scale;
  const headR = 13 * scale;

  ctx.save();
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath(); ctx.ellipse(x, groundY + 6, 34 * scale, 7 * scale, 0, 0, Math.PI * 2); ctx.fill();

  // trail for special
  if (anim === "special") {
    ctx.strokeStyle = glow; ctx.globalAlpha = 0.35; ctx.lineWidth = 6 * scale;
    ctx.beginPath(); ctx.moveTo(x - facing * 50 * scale, hipY); ctx.lineTo(x, hipY); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const bodyColor = flash ? "#ff2222" : color;
  ctx.strokeStyle = bodyColor;
  ctx.fillStyle = bodyColor;
  ctx.lineWidth = 5 * scale;
  ctx.lineCap = "round";
  ctx.shadowColor = glow; ctx.shadowBlur = anim === "special" || anim === "punch" || anim === "kick" ? 18 : 8;

  // legs
  const walkPhase = anim === "walk" || anim === "run" ? Math.sin(t * 12) * 18 * scale : 0;
  const kickLeg = anim === "kick";
  // back leg
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(hipX - facing * 14 * scale + (anim === "walk" ? -walkPhase : 0), hipY + 26 * scale);
  ctx.lineTo(hipX - facing * 16 * scale + (anim === "walk" ? -walkPhase : 0), groundY - 2);
  ctx.stroke();
  // front leg
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  if (kickLeg) {
    ctx.lineTo(hipX + facing * 28 * scale, hipY + 8 * scale);
    ctx.lineTo(hipX + facing * 62 * scale, hipY - 6 * scale);
  } else if (anim === "fall") {
    ctx.lineTo(hipX + facing * 20 * scale, hipY + 20 * scale);
    ctx.lineTo(hipX + facing * 44 * scale, groundY - 4);
  } else {
    ctx.lineTo(hipX + facing * 14 * scale + (anim === "walk" ? walkPhase : 0), hipY + 26 * scale);
    ctx.lineTo(hipX + facing * 16 * scale + (anim === "walk" ? walkPhase : 0), groundY - 2);
  }
  ctx.stroke();

  // torso
  ctx.beginPath(); ctx.moveTo(hipX, hipY); ctx.lineTo(chestX, chestY); ctx.stroke();

  // arms
  const punchArm = anim === "punch" || anim === "special";
  // back arm
  ctx.beginPath();
  ctx.moveTo(chestX, chestY + 4 * scale);
  if (anim === "block") {
    ctx.lineTo(chestX + facing * 16 * scale, chestY + 10 * scale);
    ctx.lineTo(chestX + facing * 18 * scale, chestY + 22 * scale);
  } else if (anim === "victory") {
    ctx.lineTo(chestX - facing * 18 * scale, chestY - 18 * scale);
    ctx.lineTo(chestX - facing * 22 * scale, chestY - 38 * scale);
  } else if (anim === "fall" || anim === "defeat") {
    ctx.lineTo(chestX - facing * 20 * scale, chestY + 14 * scale);
    ctx.lineTo(chestX - facing * 34 * scale, chestY + 26 * scale);
  } else {
    ctx.lineTo(chestX - facing * 12 * scale, chestY + 16 * scale);
    ctx.lineTo(chestX - facing * 10 * scale, chestY + 30 * scale);
  }
  ctx.stroke();
  // front arm
  ctx.beginPath();
  ctx.moveTo(chestX, chestY + 4 * scale);
  if (punchArm) {
    ctx.lineTo(chestX + facing * 30 * scale, chestY + 2 * scale);
    ctx.lineTo(chestX + facing * 64 * scale, chestY - 2 * scale);
  } else if (anim === "block") {
    ctx.lineTo(chestX + facing * 18 * scale, chestY + 8 * scale);
    ctx.lineTo(chestX + facing * 20 * scale, chestY + 20 * scale);
  } else if (anim === "victory") {
    ctx.lineTo(chestX + facing * 16 * scale, chestY - 20 * scale);
    ctx.lineTo(chestX + facing * 20 * scale, chestY - 40 * scale);
  } else if (anim === "fall" || anim === "defeat") {
    ctx.lineTo(chestX + facing * 22 * scale, chestY + 12 * scale);
    ctx.lineTo(chestX + facing * 36 * scale, chestY + 24 * scale);
  } else {
    ctx.lineTo(chestX + facing * 12 * scale, chestY + 16 * scale);
    ctx.lineTo(chestX + facing * 10 * scale, chestY + 30 * scale);
  }
  ctx.stroke();

  // head
  ctx.beginPath(); ctx.arc(headX, headY, headR, 0, Math.PI * 2); ctx.stroke();
  // eyes glow
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(headX + facing * 5 * scale, headY - 2 * scale, 2.5 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(headX + facing * 10 * scale, headY - 2 * scale, 2.5 * scale, 0, Math.PI * 2); ctx.fill();
  // headband
  ctx.strokeStyle = glow; ctx.lineWidth = 3 * scale;
  ctx.beginPath(); ctx.moveTo(headX - headR, headY - 4 * scale); ctx.lineTo(headX + headR, headY - 4 * scale); ctx.stroke();

  ctx.restore();
}

export default function StickmanCanvas(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(props);

  // keep the rAF loop reading fresh props without writing refs during render
  useEffect(() => {
    stateRef.current = props;
  });

  useEffect(() => {
    let raf = 0;
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    const start = performance.now();
    const loop = () => {
      const p = stateRef.current;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const t = (performance.now() - start) / 1000;
      ctx.clearRect(0, 0, w, h);

      // shake
      let sx = 0, sy = 0;
      if (p.shake && performance.now() - p.shake < 300) {
        sx = (Math.random() - 0.5) * 10; sy = (Math.random() - 0.5) * 8;
      }
      ctx.save(); ctx.translate(sx, sy);

      // neutral ground shading (works on any bright stage color)
      const gBand = ctx.createLinearGradient(0, h * 0.7, 0, h);
      gBand.addColorStop(0, "rgba(0,0,0,0)");
      gBand.addColorStop(1, "rgba(0,0,0,0.16)");
      ctx.fillStyle = gBand; ctx.fillRect(0, h * 0.7, w, h * 0.3);

      const groundY = h * 0.78;
      const scale = Math.min(w / 420, h / 260) * 1.05;
      const leftX = w * 0.28, rightX = w * 0.72;
      const now = performance.now();
      const lFlash = now - p.leftFlash < 180;
      const rFlash = now - p.rightFlash < 180;

      // combo shockwave
      if (p.comboFx && now - p.comboFx < 400) {
        ctx.strokeStyle = p.left.glow; ctx.globalAlpha = 1 - (now - p.comboFx) / 400;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(w / 2, groundY - 40, 30 + (now - p.comboFx) * 0.4, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // black stickmen like the reference (glow headband/eyes still identify each fighter)
      drawStickman(ctx, leftX, groundY, scale, 1, "#161616", p.left.glow, p.leftAnim, t, lFlash);
      drawStickman(ctx, rightX, groundY, scale, -1, "#161616", p.right.glow, p.rightAnim, t + 0.5, rFlash);

      // comic starburst impact between fighters when a hit lands
      const impact = (ax: number, ay: number, glow: string) => {
        const age = 1; // static per-frame shape; liveliness comes from anim timing
        void age;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(t * 2);
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.strokeStyle = "rgba(0,0,0,0.25)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        const spikes = 10;
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? 26 : 9;
          const a = (i * Math.PI) / spikes;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        // flying flecks
        ctx.fillStyle = "rgba(20,20,20,0.85)";
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + t;
          ctx.fillRect(Math.cos(a) * 34, Math.sin(a) * 30, 4, 4);
        }
      };
      if ((p.leftAnim === "punch" || p.leftAnim === "kick" || p.leftAnim === "special") && p.rightAnim === "hurt") {
        impact(w * 0.56, groundY - 62 * scale, p.left.glow);
      }
      if ((p.rightAnim === "punch" || p.rightAnim === "kick" || p.rightAnim === "special") && p.leftAnim === "hurt") {
        impact(w * 0.44, groundY - 62 * scale, p.right.glow);
      }

      // particles (page coords are designed for a 400×240 stage — normalize)
      for (const pt of p.particles) {
        ctx.fillStyle = pt.color; ctx.globalAlpha = Math.max(0, pt.life);
        ctx.beginPath(); ctx.arc((pt.x / 400) * w, (pt.y / 240) * h, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // damage numbers
      ctx.font = "bold 20px system-ui"; ctx.textAlign = "center";
      for (const d of p.dmgNums) {
        ctx.fillStyle = d.color; ctx.globalAlpha = Math.max(0, d.life);
        ctx.fillText(d.text, (d.x / 400) * w, (d.y / 240) * h);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);

  return <canvas ref={ref} className="h-full w-full" />;
}
