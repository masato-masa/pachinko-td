import { type BallKind, type EnemyKind, type SpawnDef, type StageDef, W } from './sim';

export const WORLDS = 5;
export const PER_WORLD = 10;
export const STAGES = WORLDS * PER_WORLD;

export const WORLD_NAMES = ['おうちのにわ', 'キッチン', 'おふろ', 'そうじのひ', 'かみなりのよる'];

/** ワールドごとに新しく出る敵（最初は 1 種ずつ足す）。 */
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
export const HP_GROW = 1.105; // 1 面ごとの基本の伸び
export const LATE_FROM = 24; // この面から後半の上乗せが始まる（強化が追いつきすぎるのを抑える）
export const LATE_TO = 44; // ここで上乗せが最大になり、あとは増えない
export const LATE_K = 1.3; // 後半の上乗せの強さ（最大で ×2.3）。お金はこの分を増やさない
export const SAW = 0.12; // ワールドの最初の面をどれだけ弱くするか（ボスのあとにひと息つく）
export const BOSS_HP = [12, 16, 20, 22, 22]; // ワールドごとのボスの体力（ふつう＝1 の倍率）

/** ワールドの中のノコギリ（最初の面 1-SAW → ボス 1）。 */
export function sawOf(index: number): number {
  return 1 - SAW + (SAW * (index % PER_WORLD)) / (PER_WORLD - 1);
}

/** 後半の上乗せ（LATE_FROM〜LATE_TO でなめらかに 1 → 1+LATE_K）。 */
export function lateOf(index: number): number {
  const u = Math.min(1, Math.max(0, (index - LATE_FROM) / (LATE_TO - LATE_FROM)));
  return 1 + LATE_K * u * u * (3 - 2 * u);
}

/** 面ごとの敵の体力の倍率。指数で伸びる基本 × 後半の上乗せ × ワールド内のノコギリ。 */
export function hpScaleOf(index: number): number {
  return Math.pow(HP_GROW, index) * lateOf(index) * sawOf(index);
}

/** レベル番号から決まる（同じ番号なら必ず同じ面）。 */
export function stageDef(index: number): StageDef {
  const world = Math.floor(index / PER_WORLD);
  const no = (index % PER_WORLD) + 1;
  const rnd = mulberry32(1000 + index * 7919);
  const boss = no === PER_WORLD;
  const pool: EnemyKind[] = ['normal'];
  for (let w = 0; w <= world; w++) {
    if (w === 0 && no < 3) continue; // ワールド 1 の最初の 2 面は「ふつう」だけ
    pool.push(NEW_KIND[w]);
  }
  const newest = pool[pool.length - 1];
  const n = Math.round(13 + index * 0.9) - (boss ? 6 : 0);
  const dur = 36 + Math.min(index, 40) * 0.25;
  const spawns: SpawnDef[] = [];
  for (let i = 0; i < n; i++) {
    const r = rnd();
    let kind: EnemyKind = 'normal';
    if (pool.length > 1) {
      if (r < 0.34) kind = newest;
      else if (r < 0.6) kind = pool[1 + Math.floor(rnd() * (pool.length - 1))];
    }
    const t = dur * Math.pow(i / n, 0.92) + rnd() * 0.8;
    spawns.push({ t, x: 28 + rnd() * (W - 56), kind });
  }
  if (boss) spawns.push({ t: dur * 0.5, x: W / 2, kind: 'boss' });
  spawns.sort((a, b) => a.t - b.t);
  return { index, world, no, hpScale: hpScaleOf(index), spawns, boss, bossHp: boss ? BOSS_HP[world] : undefined, goldMul: 1 / (sawOf(index) * lateOf(index)) };
}

export const BALL_INFO: Record<BallKind, { name: string; desc: string; price: number; color: string }> = {
  yarn: { name: 'けいと玉', desc: 'ふつうの玉。よくはねる', price: 0, color: '#ff8fa3' },
  bell: { name: 'すず玉', desc: 'あたると近くの敵にもひびく', price: 350, color: '#ffd166' },
  iron: { name: 'てつ玉', desc: 'つらぬいて進む', price: 900, color: '#8d99ae' },
  ice: { name: 'こおり玉', desc: 'あたった敵がおそくなる', price: 1700, color: '#8ecae6' },
  bomb: { name: 'ばくだん玉', desc: 'あたるとはんいダメージ', price: 3000, color: '#e76f51' },
};
export const BALL_ORDER: BallKind[] = ['yarn', 'bell', 'iron', 'ice', 'bomb'];
