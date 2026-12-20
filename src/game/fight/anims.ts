/* manifest.json -> Phaser animation registrations.
   Each fighter sheet (texture `f0..f4`) gets one animation per manifest
   entry; keys are `${sheet}-${name}` (e.g. "f2-punch"). */
import type * as Phaser from "phaser";

export interface AnimDef {
  row: number; start: number; frames: number;
  fps: number; repeat: number;
}
export interface Manifest {
  frameW: number; frameH: number; cols: number; rows: number;
  sheets: { file: string; fighter: string; glow: string }[];
  anims: Record<string, AnimDef>;
}

export function registerFighterAnims(
  scene: Phaser.Scene, manifest: Manifest, sheet: number,
) {
  for (const [name, a] of Object.entries(manifest.anims)) {
    const start = a.row * manifest.cols + a.start;
    const key = `${sheet}-${name}`;
    if (scene.anims.exists(key)) continue;
    scene.anims.create({
      key,
      frames: scene.anims.generateFrameNumbers(`f${sheet}`, {
        start, end: start + a.frames - 1,
      }),
      frameRate: a.fps,
      repeat: a.repeat,
    });
  }
}
