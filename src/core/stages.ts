import { type BallKind, type EnemyKind, type SpawnDef, type StageDef, W } from './sim';

export const WORLDS = 10;
export const PER_WORLD = 10;
export const STAGES = WORLDS * PER_WORLD;

export const WORLD_NAMES = [
  'おうちのにわ',
  'キッチン',
  'おふろ',
  'そうじのひ',
  'かみなりのよる',
  'ゆうやけのにわ',
  'よるのキッチン',
  'あわあわおふろ',
  'おおそうじ',
  'あらしのよる',
];

/** ワールドの背景の絵（6 ワールド目からは 1〜5 の絵を色を変えて使う）。 */
export function bgOf(world: number): number {
  return world % 5;
}
/** 6 ワールド目からの背景の色合い（かける色。0xffffff = そのまま）。 */
export const BG_TINT = [0xffffff, 0xffffff, 0xffffff, 0xffffff, 0xffffff, 0xffc79e, 0x8f9fd8, 0xdcefff, 0xeedcb8, 0xa898e0];

/** ワールドごとに新しく出る敵（最初は 1 種ずつ足す）。6 ワールド目からは全種がまざる。 */
const NEW_KIND: EnemyKind[] = ['fast', 'tough', 'shield', 'split', 'healer'];

function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 敵の強さのカーブ（バランスの調整口。npm run sim で確かめる） ----
// 1 面ごとに同じ割合で少しずつ強くなる（途中で急に強くなる上乗せはなくした）
export const HP_GROW = 1.075;
export const RAMP_FROM = 25; // ここから強化（玉の数・そうてん）が追いつきすぎる分を、ゆっくり上乗せする
export const RAMP_TO = 85;
export const RAMP_K = 7; // 上乗せの最大（×3）。70 面かけて少しずつ。お金はこの分を増やさない
export const SAW = 0.05; // ワールドの最初の面をほんの少し弱くする（ボスのあとにひと息つく）
export const BOSS_HP = [12, 15, 17, 19, 20, 21, 22, 23, 24, 25]; // ワールドごとのボスの体力（ふつう＝1 の倍率）

/** ワールドの中のノコギリ（最初の面 1-SAW → ボス 1）。 */
export function sawOf(index: number): number {
  return 1 - SAW + (SAW * (index % PER_WORLD)) / (PER_WORLD - 1);
}

/** 中盤のゆるい上乗せ（RAMP_FROM〜RAMP_TO で 1 → 1+RAMP_K。1 面あたりは多いところでも 4% ほど）。 */
export function rampOf(index: number): number {
  const u = Math.min(1, Math.max(0, (index - RAMP_FROM) / (RAMP_TO - RAMP_FROM)));
  // 倍率の対数をなめらかに上げる（1 面ごとの伸びがなめらかに増えて、なめらかに戻る）
  return Math.pow(1 + RAMP_K, u * u * (3 - 2 * u));
}

/** 面ごとの敵の体力の倍率。 */
export function hpScaleOf(index: number): number {
  return Math.pow(HP_GROW, index) * rampOf(index) * sawOf(index);
}

/**
 * 並び方。壁ぞいの縦の列や横一列で出てくると、壁で跳ねさせて 1 発でまとめて当てやすい。
 * 1-3 から少しずつまざり、後半ほど多い。
 */
type Formation = 'one' | 'wallCol' | 'row' | 'both';

function pickKind(pool: EnemyKind[], newest: EnemyKind, rnd: () => number): EnemyKind {
  if (pool.length <= 1) return 'normal';
  const r = rnd();
  if (r < 0.34) return newest;
  if (r < 0.6) return pool[1 + Math.floor(rnd() * (pool.length - 1))];
  return 'normal';
}

/** レベル番号から決まる（同じ番号なら必ず同じ面）。 */
export function stageDef(index: number): StageDef {
  const world = Math.floor(index / PER_WORLD);
  const no = (index % PER_WORLD) + 1;
  const rnd = mulberry32(1000 + index * 7919);
  const boss = no === PER_WORLD;
  const pool: EnemyKind[] = ['normal'];
  for (let w = 0; w <= Math.min(world, NEW_KIND.length - 1); w++) {
    if (w === 0 && no < 3) continue; // ワールド 1 の最初の 2 面は「ふつう」だけ
    pool.push(NEW_KIND[w]);
  }
  // 6 ワールド目からは、そのワールドで多めに出る種類を決める
  const newest = world < NEW_KIND.length ? pool[pool.length - 1] : NEW_KIND[world % NEW_KIND.length];
  const n = Math.round(13 + Math.min(index, 60) * 0.55) - (boss ? 6 : 0);
  const dur = 36 + Math.min(index, 60) * 0.22;
  // 並びで出す割合（1-3 から 0.2 → 後半 0.6）
  const formRate = index < 2 ? 0 : Math.min(0.6, 0.2 + index * 0.006);
  const spawns: SpawnDef[] = [];
  let i = 0;
  while (i < n) {
    const t0 = dur * Math.pow(i / n, 0.92) + rnd() * 0.8;
    let f: Formation = 'one';
    if (rnd() < formRate && n - i >= 3) {
      const r = rnd();
      f = r < 0.45 ? 'wallCol' : r < 0.8 ? 'row' : 'both';
    }
    const kind = pickKind(pool, newest, rnd);
    if (f === 'wallCol') {
      // 壁ぞいに縦に 3 匹（壁で跳ねた玉が続けて当たる）
      const left = rnd() < 0.5;
      const x = left ? 26 : W - 26;
      for (let k = 0; k < 3 && i < n; k++, i++) spawns.push({ t: t0 + k * 2.1, x, kind: k === 0 ? kind : 'normal' });
    } else if (f === 'row') {
      // 横一列に 3〜4 匹（浅い角度で壁を行き来すると全部に当たる）
      const m = Math.min(n - i, rnd() < 0.5 ? 3 : 4);
      const x0 = 40 + rnd() * 20;
      const gap = (W - 80 - (x0 - 40)) / Math.max(1, m - 1);
      for (let k = 0; k < m; k++, i++) spawns.push({ t: t0 + k * 0.05, x: x0 + k * gap, kind: k === 1 ? kind : 'normal' });
    } else if (f === 'both') {
      // 左右の壁ぎわに 1 匹ずつ（斜めに撃って壁で返すと両方に当たる）
      spawns.push({ t: t0, x: 26, kind });
      spawns.push({ t: t0 + 0.4, x: W - 26, kind: 'normal' });
      i += 2;
    } else {
      spawns.push({ t: t0, x: 28 + rnd() * (W - 56), kind });
      i++;
    }
  }
  if (boss) spawns.push({ t: dur * 0.5, x: W / 2, kind: 'boss' });
  spawns.sort((a, b) => a.t - b.t);
  return { index, world, no, hpScale: hpScaleOf(index), spawns, boss, bossHp: boss ? BOSS_HP[world] : undefined, goldMul: 1 / (sawOf(index) * rampOf(index)) };
}

export const BALL_INFO: Record<BallKind, { name: string; desc: string; price: number; color: string }> = {
  yarn: { name: 'けいと玉', desc: 'ふつうの玉。よくはねる', price: 0, color: '#ff8fa3' },
  bell: { name: 'すず玉', desc: 'あたると近くの敵にもひびく', price: 350, color: '#ffd166' },
  iron: { name: 'てつ玉', desc: 'つらぬいて進む', price: 900, color: '#8d99ae' },
  ice: { name: 'こおり玉', desc: 'あたった敵がおそくなる', price: 1700, color: '#8ecae6' },
  bomb: { name: 'ばくだん玉', desc: 'あたるとはんいダメージ', price: 3000, color: '#e76f51' },
};
export const BALL_ORDER: BallKind[] = ['yarn', 'bell', 'iron', 'ice', 'bomb'];
