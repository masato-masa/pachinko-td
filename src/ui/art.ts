// 絵本風の絵。ぜんぶコードで描く（画像ファイルは猫だけ）。
// 共通のきまり: 線はこげ茶のインク（INK）、色は水彩っぽく少しくすませ、輪郭は手描きのようにわずかにゆらす。
import { Graphics } from 'pixi.js';
import type { BallKind, EnemyKind } from '../core/sim';
import { W } from '../core/sim';

export const INK = 0x4a3228;
export const PAPER = 0xfbf3e2;

export const hex = (c: string) => parseInt(c.slice(1), 16);

export function mix(a: string | number, b: string | number, t: number): number {
  const ar = typeof a === 'number' ? a : hex(a);
  const br = typeof b === 'number' ? b : hex(b);
  const r = Math.round(((ar >> 16) & 255) * (1 - t) + ((br >> 16) & 255) * t);
  const g = Math.round(((ar >> 8) & 255) * (1 - t) + ((br >> 8) & 255) * t);
  const bl = Math.round((ar & 255) * (1 - t) + (br & 255) * t);
  return (r << 16) | (g << 8) | bl;
}

/** 決まった種から同じ乱数を出す（毎回おなじ絵になるように）。 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 手描きふうにゆらいだ円の点列。 */
export function wobble(cx: number, cy: number, r: number, seed: number, amp = 0.045, n = 30): number[] {
  const rnd = rng(seed);
  const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + amp * (Math.sin(a * 2 + ph[0]) * 0.6 + Math.sin(a * 3 + ph[1]) * 0.3 + Math.sin(a * 5 + ph[2]) * 0.2);
    pts.push(cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k);
  }
  return pts;
}

// ---------------- 敵 ----------------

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

/** 敵の体と顔。中心 (0,0)、半径 r。 */
export function drawEnemy(g: Graphics, kind: EnemyKind, r: number, seed: number): void {
  const col = ENEMY_COLOR[kind];
  const base = hex(col);
  const lw = Math.max(2, Math.min(3.2, r * 0.13));
  // 影（紙に落ちる）
  g.ellipse(2, r * 0.92, r * 0.85, r * 0.22).fill({ color: INK, alpha: 0.13 });
  // 体（水彩: ベタ → 明るいにじみ → 下に影色）
  const body = wobble(0, 0, r, seed);
  g.poly(body).fill(base);
  g.poly(wobble(-r * 0.12, -r * 0.16, r * 0.72, seed + 7, 0.08)).fill({ color: mix(col, '#ffffff', 0.45), alpha: 0.55 });
  g.ellipse(r * 0.18, r * 0.45, r * 0.62, r * 0.32).fill({ color: mix(col, '#3b2a6a', 0.35), alpha: 0.22 });
  g.poly(body).stroke({ width: lw, color: INK, join: 'round' });
  // ハイライト
  g.ellipse(-r * 0.38, -r * 0.48, r * 0.2, r * 0.12).fill({ color: 0xffffff, alpha: 0.7 });
  // ほっぺ
  for (const sx of [-1, 1]) g.ellipse(sx * r * 0.55, r * 0.2, r * 0.17, r * 0.1).fill({ color: 0xff6f7d, alpha: 0.35 });
  // 目（ちょっとむっとした顔）
  const ey = -r * 0.06;
  for (const sx of [-1, 1]) {
    g.ellipse(sx * r * 0.3, ey, r * 0.11, r * 0.15).fill(INK);
    g.circle(sx * r * 0.3 - r * 0.03, ey - r * 0.06, r * 0.04).fill(0xffffff);
    g.moveTo(sx * r * 0.5, ey - r * 0.3)
      .quadraticCurveTo(sx * r * 0.32, ey - r * 0.22, sx * r * 0.14, ey - r * 0.2)
      .stroke({ width: lw * 0.8, color: INK, cap: 'round' });
  }
  // 口（への字）
  g.moveTo(-r * 0.14, r * 0.3)
    .quadraticCurveTo(0, r * 0.2, r * 0.14, r * 0.3)
    .stroke({ width: lw * 0.75, color: INK, cap: 'round' });

  if (kind === 'shield') {
    // 下向きの鍋ぶた（前からの玉をふせぐ）
    g.arc(0, 0, r + 5, Math.PI * 0.15, Math.PI * 0.85).stroke({ width: 8, color: INK, cap: 'round' });
    g.arc(0, 0, r + 5, Math.PI * 0.15, Math.PI * 0.85).stroke({ width: 5, color: 0xd9dfe4, cap: 'round' });
    g.circle(0, r + 9, 3.2).fill(0xd9dfe4).stroke({ width: 1.6, color: INK });
  }
  if (kind === 'healer') {
    // ナースキャップ
    g.poly([-r * 0.42, -r * 0.82, r * 0.42, -r * 0.82, r * 0.32, -r * 1.22, -r * 0.32, -r * 1.22]).fill(0xffffff).stroke({ width: 1.8, color: INK, join: 'round' });
    g.rect(-1.6, -r * 1.14, 3.2, r * 0.26).fill(0xe0525e);
    g.rect(-r * 0.13, -r * 1.03, r * 0.26, 3.2).fill(0xe0525e);
  }
  if (kind === 'fast') {
    // 小さなはね と スピード線（上にのびる）
    for (const sx of [-1, 1]) {
      g.ellipse(sx * r * 1.02, -r * 0.15, r * 0.32, r * 0.18).fill(0xffffff).stroke({ width: 1.6, color: INK });
    }
    for (const dx of [-0.4, 0, 0.4]) g.moveTo(dx * r, -r * 1.15).lineTo(dx * r, -r * 1.55).stroke({ width: 1.6, color: INK, alpha: 0.5, cap: 'round' });
  }
  if (kind === 'tough') {
    // ばんそうこう
    g.roundRect(-r * 0.5, -r * 0.62, r * 0.6, r * 0.2, 3).fill(0xf6d9b8).stroke({ width: 1.4, color: INK });
    g.circle(-r * 0.27, -r * 0.52, 1).fill(INK);
    g.circle(-r * 0.15, -r * 0.52, 1).fill(INK);
  }
  if (kind === 'split') {
    // 真ん中の縫い目（われる）
    for (let y = -r * 0.85; y < -r * 0.3; y += 5) g.moveTo(-3, y).lineTo(3, y + 2).stroke({ width: 1.4, color: INK, cap: 'round' });
  }
  if (kind === 'mini') {
    g.moveTo(0, -r * 0.95).lineTo(0, -r * 1.3).stroke({ width: 1.6, color: INK });
    g.ellipse(r * 0.22, -r * 1.32, r * 0.24, r * 0.12).fill(0x7cbf5a).stroke({ width: 1.3, color: INK });
  }
  if (kind === 'boss') {
    // 王冠
    const c = [-r * 0.55, -r * 0.78, -r * 0.62, -r * 1.25, -r * 0.3, -r * 1.0, 0, -r * 1.35, r * 0.3, -r * 1.0, r * 0.62, -r * 1.25, r * 0.55, -r * 0.78];
    g.poly(c).fill(0xf6c94c).stroke({ width: 2.2, color: INK, join: 'round' });
    g.circle(0, -r * 0.95, r * 0.08).fill(0x5bc0eb).stroke({ width: 1.2, color: INK });
    g.circle(-r * 0.36, -r * 0.9, r * 0.06).fill(0xe0525e);
    g.circle(r * 0.36, -r * 0.9, r * 0.06).fill(0xe0525e);
  }
}

// ---------------- 玉 ----------------

export const BALL_ART: Record<BallKind, { fill: number; dark: number }> = {
  yarn: { fill: 0xf59aae, dark: 0xc4566f },
  bell: { fill: 0xf6c94c, dark: 0xb5861b },
  iron: { fill: 0x9aa3b5, dark: 0x5d6578 },
  ice: { fill: 0xa8dcf0, dark: 0x4f9ec0 },
  bomb: { fill: 0x3d3a4f, dark: 0x1e1c29 },
};

/** 玉の絵。中心 (0,0)、半径 r。 */
export function drawBall(g: Graphics, kind: BallKind, r: number): void {
  const a = BALL_ART[kind];
  if (kind === 'ice') {
    // 六角の氷
    const pts: number[] = [];
    for (let i = 0; i < 6; i++) pts.push(Math.cos((i / 6) * Math.PI * 2 + 0.5) * r * 1.08, Math.sin((i / 6) * Math.PI * 2 + 0.5) * r * 1.08);
    g.poly(pts).fill(a.fill);
    g.moveTo(pts[0], pts[1]).lineTo(0, 0).lineTo(pts[6], pts[7]).moveTo(0, 0).lineTo(pts[8], pts[9]).stroke({ width: 1, color: 0xffffff, alpha: 0.8 });
    g.poly(pts).stroke({ width: 1.8, color: INK, join: 'round' });
    g.circle(-r * 0.35, -r * 0.35, r * 0.18).fill({ color: 0xffffff, alpha: 0.9 });
    return;
  }
  g.circle(0, 0, r).fill(a.fill);
  if (kind === 'yarn') {
    g.arc(0, 0, r * 0.62, 0.2, 2.5).stroke({ width: 1.4, color: a.dark });
    g.arc(0, 0, r * 0.38, 3.3, 5.7).stroke({ width: 1.4, color: a.dark });
    g.moveTo(-r * 0.8, -r * 0.3).quadraticCurveTo(0, r * 0.2, r * 0.6, -r * 0.75).stroke({ width: 1.3, color: a.dark });
  }
  if (kind === 'bell') {
    g.moveTo(-r * 0.9, -r * 0.05).lineTo(r * 0.9, -r * 0.05).stroke({ width: 1.3, color: a.dark });
    g.circle(0, r * 0.38, r * 0.17).fill(INK);
    g.moveTo(0, r * 0.38).lineTo(0, r * 0.85).stroke({ width: 1.2, color: INK });
  }
  if (kind === 'iron') {
    g.circle(0, 0, r * 0.62).stroke({ width: 1.2, color: a.dark });
    for (let i = 0; i < 3; i++) {
      const t = (i / 3) * Math.PI * 2 + 0.4;
      g.circle(Math.cos(t) * r * 0.62, Math.sin(t) * r * 0.62, 1.2).fill(a.dark);
    }
  }
  if (kind === 'bomb') {
    g.roundRect(-r * 0.3, -r * 1.15, r * 0.6, r * 0.35, 1.5).fill(0x8a8aa0).stroke({ width: 1.2, color: INK });
    g.moveTo(0, -r * 1.15).quadraticCurveTo(r * 0.3, -r * 1.6, r * 0.7, -r * 1.45).stroke({ width: 1.4, color: 0x8b5a2b });
    g.star(r * 0.75, -r * 1.45, 5, r * 0.32, r * 0.14).fill(0xffb03b);
  }
  g.circle(0, 0, r).stroke({ width: 1.8, color: INK });
  // 暗い玉は夜の背景でも見えるよう、外側に明るいふち
  if (kind === 'bomb') g.circle(0, 0, r + 1.5).stroke({ width: 1.2, color: 0xfff8e7, alpha: 0.7 });
  g.ellipse(-r * 0.35, -r * 0.4, r * 0.25, r * 0.17).fill({ color: 0xffffff, alpha: kind === 'bomb' ? 0.45 : 0.75 });
}

// ---------------- 背景 ----------------

interface Theme {
  sky: [string, string];
  floor: [string, string];
  ribbon: string;
  dark: boolean;
}

export const THEMES: Theme[] = [
  { sky: ['#cde9f6', '#e9f3d6'], floor: ['#c99a64', '#a8794a'], ribbon: '#e8806a', dark: false }, // にわ
  { sky: ['#fbe9c8', '#f6dcb4'], floor: ['#c79b6d', '#a27650'], ribbon: '#d9705b', dark: false }, // キッチン
  { sky: ['#d6eef2', '#c4e2ec'], floor: ['#b7c9cf', '#97adb5'], ribbon: '#6aa9c4', dark: false }, // おふろ
  { sky: ['#e9e2f1', '#ddd3ea'], floor: ['#b89577', '#93725a'], ribbon: '#9b7fc2', dark: false }, // そうじ
  { sky: ['#2a2849', '#3d3866'], floor: ['#5b4a6e', '#463a58'], ribbon: '#f2c14e', dark: true }, // かみなりの夜
];

function cloud(g: Graphics, x: number, y: number, s: number, color: number, alpha: number, line: number): void {
  const parts = [
    [0, 0, 16],
    [16, -6, 13],
    [30, 2, 12],
    [-14, 4, 11],
  ];
  for (const [dx, dy, r] of parts) g.circle(x + dx * s, y + dy * s, r * s).fill({ color, alpha });
  for (const [dx, dy, r] of parts) g.circle(x + dx * s, y + dy * s, r * s).stroke({ width: 1.4, color: line, alpha: alpha * 0.45 });
  for (const [dx, dy, r] of parts) g.circle(x + dx * s, y + dy * s, r * s - 1).fill({ color, alpha });
}

/** 背景（空・その面の小物・自分のエリアの床・おうちの線のリボン）。 */
export function drawBackground(g: Graphics, world: number, H: number, baseY: number): void {
  const th = THEMES[world] ?? THEMES[0];
  const rnd = rng(1000 + world * 17);
  // 空（水彩のにじみ）
  const bands = 32;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    g.rect(0, (baseY / bands) * i, W, baseY / bands + 1).fill(mix(th.sky[0], th.sky[1], t));
  }
  for (let i = 0; i < 7; i++) {
    g.ellipse(rnd() * W, rnd() * baseY, 60 + rnd() * 70, 30 + rnd() * 40).fill({ color: th.dark ? 0x6b63a8 : 0xffffff, alpha: th.dark ? 0.12 : 0.22 });
  }
  const line = th.dark ? 0xd9d2f0 : INK;

  if (world === 0) {
    // おか と 雲 と 花
    g.ellipse(70, baseY - 10, 160, 60).fill({ color: 0xb6d99a, alpha: 0.55 });
    g.ellipse(300, baseY - 4, 170, 52).fill({ color: 0xa3cf86, alpha: 0.55 });
    cloud(g, 70, 90, 1.1, 0xffffff, 0.9, line);
    cloud(g, 270, 150, 0.8, 0xffffff, 0.85, line);
    for (let i = 0; i < 14; i++) {
      const x = 14 + rnd() * (W - 28);
      const y = baseY - 12 - rnd() * 110;
      const c = [0xf59aae, 0xf6c94c, 0xffffff, 0xb59bd9][i % 4];
      for (let k = 0; k < 5; k++) g.circle(x + Math.cos(k * 1.256) * 3.2, y + Math.sin(k * 1.256) * 3.2, 2.6).fill({ color: c, alpha: 0.75 });
      g.circle(x, y, 1.8).fill({ color: 0xf2a33a, alpha: 0.8 });
    }
    // さく
    for (let x = 6; x < W; x += 22) {
      g.poly([x, baseY - 4, x, baseY - 30, x + 6, baseY - 36, x + 12, baseY - 30, x + 12, baseY - 4]).fill({ color: 0xfff6e2, alpha: 0.75 }).stroke({ width: 1.3, color: INK, alpha: 0.35 });
    }
    g.rect(0, baseY - 24, W, 4).fill({ color: 0xfff6e2, alpha: 0.75 });
  } else if (world === 1) {
    // タイルの壁 と 窓 と たな
    for (let y = 0; y < baseY; y += 30) for (let x = (y / 30) % 2 ? 15 : 0; x < W; x += 30) g.roundRect(x + 2, y + 2, 26, 26, 4).fill({ color: 0xffffff, alpha: 0.28 });
    g.roundRect(W / 2 - 60, 70, 120, 90, 8).fill({ color: 0xcde9f6, alpha: 0.85 }).stroke({ width: 2, color: INK, alpha: 0.45 });
    g.moveTo(W / 2, 70).lineTo(W / 2, 160).moveTo(W / 2 - 60, 115).lineTo(W / 2 + 60, 115).stroke({ width: 2, color: INK, alpha: 0.35 });
    for (const sx of [-1, 1]) g.poly([W / 2 + sx * 66, 62, W / 2 + sx * 40, 62, W / 2 + sx * 56, 170, W / 2 + sx * 72, 170]).fill({ color: 0xf29e6b, alpha: 0.6 });
    const sy = baseY - 90;
    g.rect(14, sy, 110, 6).fill({ color: 0xb88a5e, alpha: 0.7 });
    for (let i = 0; i < 3; i++) {
      g.roundRect(22 + i * 34, sy - 28, 24, 28, 6).fill({ color: [0xf6c94c, 0xf59aae, 0x93c47d][i], alpha: 0.55 }).stroke({ width: 1.3, color: INK, alpha: 0.35 });
      g.rect(24 + i * 34, sy - 32, 20, 6).fill({ color: 0xb88a5e, alpha: 0.6 });
    }
  } else if (world === 2) {
    // タイル と あわ
    for (let y = 0; y < baseY; y += 24) g.moveTo(0, y).lineTo(W, y).stroke({ width: 1, color: 0xffffff, alpha: 0.5 });
    for (let x = 0; x < W; x += 24) g.moveTo(x, 0).lineTo(x, baseY).stroke({ width: 1, color: 0xffffff, alpha: 0.5 });
    for (let i = 0; i < 16; i++) {
      const r = 4 + rnd() * 12;
      const x = rnd() * W;
      const y = 40 + rnd() * (baseY - 60);
      g.circle(x, y, r).fill({ color: 0xffffff, alpha: 0.25 }).stroke({ width: 1.2, color: 0xffffff, alpha: 0.8 });
      g.circle(x - r * 0.35, y - r * 0.35, r * 0.22).fill({ color: 0xffffff, alpha: 0.9 });
    }
    g.roundRect(-20, baseY - 70, 150, 80, 30).fill({ color: 0xffffff, alpha: 0.55 }).stroke({ width: 1.6, color: INK, alpha: 0.3 });
  } else if (world === 3) {
    // しまの壁紙 と ほこり
    for (let x = 0; x < W; x += 28) g.rect(x, 0, 12, baseY).fill({ color: 0xffffff, alpha: 0.22 });
    g.rect(0, baseY - 40, W, 40).fill({ color: 0xc8a888, alpha: 0.35 });
    for (let i = 0; i < 9; i++) {
      const x = rnd() * W;
      const y = 40 + rnd() * (baseY - 120);
      g.circle(x, y, 5 + rnd() * 5).fill({ color: 0xa79bb5, alpha: 0.35 });
    }
    // ほうき
    g.moveTo(W - 40, baseY - 140).lineTo(W - 60, baseY - 30).stroke({ width: 4, color: 0xb88a5e, alpha: 0.8, cap: 'round' });
    g.poly([W - 72, baseY - 40, W - 48, baseY - 36, W - 44, baseY - 4, W - 82, baseY - 6]).fill({ color: 0xf2c14e, alpha: 0.75 }).stroke({ width: 1.3, color: INK, alpha: 0.4 });
  } else {
    // 夜: 月 と 星 と 雲
    g.circle(W - 70, 90, 34).fill({ color: 0xfff1c1, alpha: 0.18 });
    g.circle(W - 70, 90, 24).fill(0xfff1c1).stroke({ width: 1.6, color: 0xd9c98a });
    g.circle(W - 78, 84, 5).fill({ color: 0xe8d89a, alpha: 0.8 });
    g.circle(W - 62, 98, 3.5).fill({ color: 0xe8d89a, alpha: 0.8 });
    for (let i = 0; i < 30; i++) {
      const x = rnd() * W;
      const y = rnd() * (baseY - 40);
      const s = 1.5 + rnd() * 2.5;
      g.star(x, y, 4, s * 1.6, s * 0.45).fill({ color: 0xfff6d6, alpha: 0.5 + rnd() * 0.45 });
    }
    cloud(g, 60, 170, 1.2, 0x4b4677, 0.9, line);
    cloud(g, 250, 250, 0.9, 0x4b4677, 0.85, line);
  }

  // 紙の目（細かい点）
  for (let i = 0; i < 420; i++) {
    g.circle(rnd() * W, rnd() * H, 0.6 + rnd() * 0.8).fill({ color: th.dark ? 0xffffff : INK, alpha: 0.025 + rnd() * 0.035 });
  }

  // 自分のエリア（木の床）
  g.rect(0, baseY, W, H - baseY).fill(hex(th.floor[0]));
  for (let y = baseY + 26; y < H; y += 26) g.rect(0, y, W, 2).fill({ color: hex(th.floor[1]), alpha: 0.7 });
  for (let row = 0, y = baseY; y < H; y += 26, row++) {
    for (let x = (row % 2) * 60 + 40; x < W; x += 120) g.rect(x, y + 2, 2, 24).fill({ color: hex(th.floor[1]), alpha: 0.55 });
  }
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W;
    const y = baseY + 6 + rnd() * (H - baseY - 10);
    g.moveTo(x, y).lineTo(x + 10 + rnd() * 18, y).stroke({ width: 1, color: hex(th.floor[1]), alpha: 0.35 });
  }
  g.rect(0, baseY, W, 14).fill({ color: INK, alpha: 0.12 });
  // おうちの線 = 縫い目のあるリボン
  g.rect(0, baseY - 4, W, 8).fill(hex(th.ribbon));
  g.rect(0, baseY - 4, W, 8).stroke({ width: 1.4, color: INK, alpha: 0.6 });
  for (let x = 4; x < W; x += 12) g.moveTo(x, baseY).lineTo(x + 6, baseY).stroke({ width: 1.3, color: 0xffffff, alpha: 0.85, cap: 'round' });
}

// ---------------- パチンコ ----------------

/** パチンコの木の部分（ゴムと袋は毎フレーム描く）。sx,sy はパチンコの中心。 */
export function drawSlingWood(g: Graphics, sx: number, sy: number): { lx: number; rx: number; ty: number } {
  const lx = sx - 24;
  const rx = sx + 24;
  const ty = sy - 14;
  const wood = 0xa8723d;
  const woodD = 0x7a4f27;
  g.ellipse(sx + 3, sy + 38, 22, 5).fill({ color: INK, alpha: 0.18 });
  // 輪郭（太いインク）→ 中身の木
  const trunk = (w: number, c: number) => {
    g.moveTo(sx, sy + 36).lineTo(sx, sy + 4).stroke({ width: w + 1, color: c, cap: 'round' });
    g.moveTo(sx, sy + 6).quadraticCurveTo(sx - 16, sy + 2, lx, ty).stroke({ width: w - 1, color: c, cap: 'round' });
    g.moveTo(sx, sy + 6).quadraticCurveTo(sx + 16, sy + 2, rx, ty).stroke({ width: w - 1, color: c, cap: 'round' });
  };
  trunk(14, INK);
  trunk(10, wood);
  g.moveTo(sx - 2, sy + 30).lineTo(sx - 2, sy + 12).stroke({ width: 1.3, color: woodD, alpha: 0.8 });
  g.moveTo(sx + 2, sy + 24).lineTo(sx + 2, sy + 16).stroke({ width: 1.3, color: woodD, alpha: 0.8 });
  // はっぱ
  g.ellipse(lx - 9, ty + 10, 8, 4).fill(0x8cc46a).stroke({ width: 1.4, color: INK });
  g.ellipse(rx + 8, ty + 14, 6, 3).fill(0x8cc46a).stroke({ width: 1.4, color: INK });
  g.circle(lx, ty, 4.5).fill(woodD).stroke({ width: 1.4, color: INK });
  g.circle(rx, ty, 4.5).fill(woodD).stroke({ width: 1.4, color: INK });
  return { lx, rx, ty };
}
