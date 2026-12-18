import { type BallKind, type EnemyKind, type Pattern, type SpawnDef, type StageDef, W } from './sim';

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

// ---- ステージの強さ（バランスの調整口。npm run sim で確かめる） ----
// 敵はどれも基本 1 発。ちからが「そのステージの強さ」の 75% に届かないと 2 発要る（sim.ts の hitDamage）。
// だから強さはゆっくり上げるだけ。むずかしさは、敵の数・動き・弾の速さ・撃つ間かくでつける。
export const HP_GROW = 1.056; // 1 面ごとの強さの伸び（ちから 1 段＝×1.2 なので、およそ 3.3 面に 1 段）
export const SAW = 0.05; // ワールドの最初の面をほんの少し弱くする（ボスのあとにひと息つく）
/** ワールドごとのボスの当たりの数（ちからが足りていれば、この回数当てると倒れる）。 */
export const BOSS_HITS = [6, 7, 8, 8, 9, 9, 10, 10, 11, 12];

/** ワールドの中のノコギリ（最初の面 1-SAW → ボス 1）。 */
export function sawOf(index: number): number {
  return 1 - SAW + (SAW * (index % PER_WORLD)) / (PER_WORLD - 1);
}

/** 面ごとの強さ（これに見合うちからがあれば、敵は 1 発で倒れる）。 */
export function hpScaleOf(index: number): number {
  return Math.pow(HP_GROW, index) * sawOf(index);
}

/** 0〜1 のなめらかな進み（面の番号から）。 */
function prog(index: number): number {
  return Math.min(1, index / (STAGES - 1));
}

/** 敵の弾の速さ（px/秒）。 */
export function shotSpeedOf(index: number): number {
  return Math.round(84 + 96 * prog(index));
}
/** 撃つ間かくの倍率（小さいほどよく撃つ）。最初の面は特にゆっくり。 */
export function fireMulOf(index: number): number {
  if (index < 6) return 2.1 - index * 0.15; // 最初の数面は弾をゆっくり（狙いに慣れるまで）
  return 1.2 - 0.62 * prog(index);
}

/** 出てくる動き方。ワールド 1 の途中から少しずつ足す。 */
function patternsOf(index: number): Pattern[] {
  const p: Pattern[] = ['pop'];
  if (index >= 3) p.push('sweep');
  if (index >= 6) p.push('dive');
  if (index >= 10) p.push('arc');
  if (index >= 20) p.push('loop');
  return p;
}

/** 種類ごとに似合う動き方（なければ面の動き方から選ぶ）。 */
const LIKES: Partial<Record<EnemyKind, Pattern[]>> = {
  fast: ['arc', 'sweep', 'dive'],
  tough: ['pop', 'loop', 'sweep'],
  shield: ['pop', 'sweep'],
  split: ['dive', 'sweep', 'loop'],
  healer: ['pop', 'loop'],
};

function pickKind(pool: EnemyKind[], newest: EnemyKind, rnd: () => number): EnemyKind {
  if (pool.length <= 1) return 'normal';
  const r = rnd();
  if (r < 0.3) return newest;
  if (r < 0.55) return pool[1 + Math.floor(rnd() * (pool.length - 1))];
  return 'normal';
}

function pickPattern(kind: EnemyKind, pats: Pattern[], rnd: () => number): Pattern {
  const liked = (LIKES[kind] ?? []).filter((p) => pats.includes(p));
  if (liked.length && rnd() < 0.7) return liked[Math.floor(rnd() * liked.length)];
  return pats[Math.floor(rnd() * pats.length)];
}

/**
 * レベル番号から決まる（同じ番号なら必ず同じ面）。
 * 面は「時間割」: 決まった時刻に、決まった種類・動き方の敵が 1〜4 匹の組で出てくる。
 * 敵はしばらく居座って弾を撃ち、時間がたつと帰っていく。早く倒せば撃たれずにすむ。
 */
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
  const pats = patternsOf(index);
  const u = prog(index);
  // 敵の数（子は数えない）。ボスの面は少なめ
  const n = Math.round(7 + 21 * Math.pow(u, 0.8) + (index < 10 ? index * 0.3 : 0)) - (boss ? 5 : 0);
  // 組と組の間（秒）。後ほど詰まる。組の大きさで少し伸ばす
  const gap0 = 5.2 - 2.0 * Math.pow(u, 0.7);
  const maxGroup = index < 3 ? 1 : index < 10 ? 2 : index < 30 ? 3 : 4;

  const spawns: SpawnDef[] = [];
  let t = 1.2;
  let made = 0;
  while (made < n) {
    const m = Math.min(n - made, 1 + Math.floor(rnd() * maxGroup));
    const kind = pickKind(pool, newest, rnd);
    const pat = pickPattern(kind, pats, rnd);
    const y = 0.12 + rnd() * 0.5;
    if (pat === 'arc') {
      // 同じ側から、少しずつ間をあけて弧を描いて横切る列
      const side = rnd() < 0.5 ? -1 : 1;
      for (let k = 0; k < m; k++) spawns.push({ t: t + k * 0.7, x: W / 2, y, kind: k === 0 ? kind : 'normal', pat, side });
    } else if (pat === 'pop' && m >= 2) {
      // 左右に分かれて、ぱっと飛びこむ
      for (let k = 0; k < m; k++) {
        const x = m === 2 ? W / 2 + (k === 0 ? -1 : 1) * (60 + rnd() * 70) : 40 + (k * (W - 80)) / (m - 1) + (rnd() - 0.5) * 20;
        spawns.push({ t: t + k * 0.25, x, y: Math.min(0.7, y + (rnd() - 0.5) * 0.2), kind: k === 0 ? kind : 'normal', pat });
      }
    } else {
      // 横に動く・突っこむ・8 の字。高さをずらして重ならないように
      for (let k = 0; k < m; k++) {
        const side = rnd() < 0.5 ? -1 : 1;
        spawns.push({
          t: t + k * 0.9,
          x: 50 + rnd() * (W - 100),
          y: Math.min(0.72, y + k * 0.13),
          kind: k === 0 ? kind : 'normal',
          pat,
          side,
        });
      }
    }
    made += m;
    t += gap0 * (0.75 + 0.25 * m) * (0.85 + rnd() * 0.3);
  }
  if (boss) {
    spawns.push({ t: 2.5, x: W / 2, y: 0.12, kind: 'boss', pat: 'sweep', side: 1 });
    // ボスのまわりは少し間をあける
    for (const s of spawns) if (s.kind !== 'boss') s.t = s.t * 1.15 + 3;
  }
  spawns.sort((a, b) => a.t - b.t);
  return {
    index,
    world,
    no,
    hpScale: hpScaleOf(index),
    spawns,
    boss,
    bossHp: boss ? BOSS_HITS[world] : undefined,
    goldMul: 1 / sawOf(index),
    shotSpeed: shotSpeedOf(index),
    fireMul: fireMulOf(index),
  };
}

export const BALL_INFO: Record<BallKind, { name: string; desc: string; price: number; color: string }> = {
  yarn: { name: 'けいと玉', desc: 'ふつうの玉。よくはねる', price: 0, color: '#ff8fa3' },
  bell: { name: 'すず玉', desc: '近くの敵にもひびき、まわりの弾を消す', price: 350, color: '#ffd166' },
  iron: { name: 'てつ玉', desc: '敵も弾もつらぬいて進む', price: 900, color: '#8d99ae' },
  ice: { name: 'こおり玉', desc: 'まわりの敵をしばらく止める', price: 1700, color: '#8ecae6' },
  bomb: { name: 'ばくだん玉', desc: 'ばくはつで敵も弾もまとめて消す', price: 3000, color: '#e76f51' },
};
export const BALL_ORDER: BallKind[] = ['yarn', 'bell', 'iron', 'ice', 'bomb'];
