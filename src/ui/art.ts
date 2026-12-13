// 色の定数と小さな道具だけ。絵そのものは ChatGPT で描いた画像（public/art/、読み込みは sprites.ts）。
import type { BallKind, EnemyKind } from '../core/sim';

export const INK = 0x4a3228;
export const PAPER = 0xfbf3e2;

export function mix(a: number, b: number, t: number): number {
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
}

/** 撃破のときの粒の色（敵の絵の主な色）。 */
export const ENEMY_COLOR: Record<EnemyKind, string> = {
  normal: '#93c47d',
  fast: '#f2c14e',
  tough: '#a08bc8',
  shield: '#74bfb9',
  split: '#f29e6b',
  healer: '#f29bb5',
  boss: '#d9574f',
  mini: '#bcd88a',
};

/** 玉の軌跡の色。 */
export const BALL_ART: Record<BallKind, { fill: number; dark: number }> = {
  yarn: { fill: 0xe8574a, dark: 0xa83a30 },
  bell: { fill: 0xf2c14e, dark: 0xb5861b },
  iron: { fill: 0x7d8290, dark: 0x4e525e },
  ice: { fill: 0x8fd3f2, dark: 0x4a9cc4 },
  bomb: { fill: 0x3d3a4f, dark: 0x1e1c29 },
};
