// 戦闘の核。描画・音・DOM に依存しない純 TypeScript（Node でも回せる＝バランスのシミュレーターが使う）。
//
// 2026-12-17 の作り直し（「パチンコで狙って当てる」ゲームへ）:
// - 狙い線は出さない。発射の向きは毎回すこしぶれる（引きが弱いほど大きく。ねらいの強化で小さく）。
// - 敵は基本 1 発で倒れる。かたい敵とボスだけ複数発。こちらの力がステージに足りないときだけ 2 発要る。
// - 敵は時間割どおりに現れ、それぞれの動き方で飛び回り、おうちへ弾を撃ち、しばらくすると帰っていく。
//   敵がおうちにぶつかることはない。おうちが減るのは敵の弾が届いたときだけ。
// - 玉は敵の弾も撃ち落とせる。
// - 玉は同時に 2 つまでしか飛ばせない（外すと次が撃てない＝連打では勝てない）。
//
// 物理は自前の「円 × 円」「円 × 壁」だけ。敵も玉も弾も円。
// 速度の上限 × 1 サブステップが最小の当たり半径より小さい → すり抜けない（CCD 不要）。

export const W = 360; // 論理幅（固定）。高さは端末の縦横比で変わる（H を create に渡す）
export const BALL_R = 8;
export const GRAV = 340; // 重力。敵が上の方に浮かぶので、強化前の玉でも画面の上まで届くように軽め
export const SUB = 4; // 1 フレームのサブステップ数

export type EnemyKind = 'normal' | 'fast' | 'tough' | 'shield' | 'split' | 'healer' | 'boss' | 'mini';
export type BallKind = 'yarn' | 'bell' | 'iron' | 'ice' | 'bomb';
/** 動き方。pop=ぱっと出て浮かぶ、sweep=左右に行き来、dive=おうちの方へ突っこんで戻る、arc=弧を描いて横切る、loop=8 の字 */
export type Pattern = 'pop' | 'sweep' | 'dive' | 'arc' | 'loop';

export interface EnemyDef {
  r: number;
  hits: number; // 倒すのに要る当たりの数（力が足りているとき）
  agility: number; // ばねの強さ（大きいほどきびきび動く）
  fireGap: number; // 弾を撃つ間かく（秒）。0 は撃たない
  volley: number; // 1 回に撃つ弾の数
  dwell: number; // 居すわる秒（過ぎると帰っていく）
  reward: number; // お金の倍率
}

export const ENEMY: Record<EnemyKind, EnemyDef> = {
  normal: { r: 17, hits: 1, agility: 6, fireGap: 4.2, volley: 1, dwell: 14, reward: 1 },
  fast: { r: 14, hits: 1, agility: 13, fireGap: 5.5, volley: 1, dwell: 11, reward: 1.3 },
  tough: { r: 22, hits: 2, agility: 3.5, fireGap: 4.6, volley: 2, dwell: 18, reward: 1.8 },
  shield: { r: 20, hits: 1, agility: 5, fireGap: 4.4, volley: 1, dwell: 16, reward: 1.5 },
  split: { r: 20, hits: 1, agility: 5.5, fireGap: 4.8, volley: 1, dwell: 14, reward: 1.2 },
  healer: { r: 16, hits: 1, agility: 7, fireGap: 0, volley: 0, dwell: 16, reward: 1.6 },
  boss: { r: 40, hits: 8, agility: 1.8, fireGap: 3.2, volley: 3, dwell: 999, reward: 6 },
  mini: { r: 11, hits: 1, agility: 11, fireGap: 0, volley: 0, dwell: 7, reward: 0.4 },
};

export interface Enemy {
  id: number;
  kind: EnemyKind;
  pat: Pattern;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number; // 残りの当たり（力が足りないと 1 回で 0.5 しか減らない）
  maxHp: number;
  ax: number; // 動きの中心（いる場所）
  ay: number;
  side: number; // 入ってくる向き（-1 左、1 右）
  ph: number; // ゆらぎの位相（同じ動きでも少しずつずらす）
  age: number; // 出てからの秒
  dwell: number; // 居すわる秒
  leaving: boolean;
  fireT: number; // 次に撃つまでの秒
  slow: number; // 残り秒（こおっている間）
  flash: number; // 当たった直後の白点滅（描画用）
  healT: number;
  summonT: number;
  grace: number; // 生まれた直後の、当たらない残り秒（分裂した子が親と同時に倒れないように）
  child: boolean; // 分裂・ボスが出した子（進み具合に数えない）
}

export interface Ball {
  id: number;
  kind: BallKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  walls: number; // 壁（左・右・上）に当たった回数。バウンドボーナスの元
  kills: number; // この玉で倒した数（続けて倒すとお金が増える）
  hitT: Record<number, number>; // 敵 id → 次に当たれる時刻（連続ヒットの防止）
}

/** 敵の弾。まっすぐおうちへ飛ぶ。玉で撃ち落とせる。 */
export interface Shot {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  big: boolean; // ボスの弾（おうちへのダメージ 2）
}

export type Ev =
  | { t: 'launch'; x: number; y: number; power: number }
  | { t: 'hit'; x: number; y: number; enemy: number; ball: BallKind; combo: number; front: boolean; mul: number }
  | { t: 'kill'; x: number; y: number; kind: EnemyKind; r: number; gold: number; big: boolean; mul: number; chain: number }
  | { t: 'wall'; x: number; y: number; walls: number; mul: number }
  | { t: 'fire'; x: number; y: number; kind: EnemyKind }
  | { t: 'pop'; x: number; y: number } // 敵の弾を撃ち落とした
  | { t: 'hurt'; x: number; y: number; dmg: number } // 敵の弾がおうちに届いた
  | { t: 'escape'; x: number; y: number }
  | { t: 'chain'; x1: number; y1: number; x2: number; y2: number }
  | { t: 'boom'; x: number; y: number; r: number }
  | { t: 'freeze'; x: number; y: number; r: number }
  | { t: 'spawn'; x: number; y: number }
  | { t: 'heal'; x: number; y: number }
  | { t: 'end'; win: boolean };

export interface Stats {
  power: number; // 玉の強さ（ステージの強さと比べて、1 発で倒せるかが決まる）
  speed: number; // 引き切ったときの玉の速さ
  reload: number; // 次の発射までの秒
  baseHp: number;
  gold: number; // お金の倍率
  aim: number; // ねらいの安定（0〜3。ぶれが小さくなる）
}

export interface SpawnDef {
  t: number;
  x: number; // 動きの中心の x
  y?: number; // 動きの中心の y（敵の場所の上端からの割合 0〜1。省くと 0.3）
  kind: EnemyKind;
  pat?: Pattern; // 省くと pop
  side?: number; // 入ってくる向き（arc・sweep）
}

export interface StageDef {
  index: number; // 0 始まり（全体）
  world: number; // 0〜9
  no: number; // ワールド内 1〜10
  hpScale: number; // ステージの強さ（これに見合う力があれば 1 発）
  spawns: SpawnDef[];
  boss: boolean;
  bossHp?: number; // ボスの当たりの数（ENEMY.boss.hits の代わり。ワールドごとに変える）
  goldMul?: number; // お金の補正
  shotSpeed?: number; // 敵の弾の速さ（px/秒）
  fireMul?: number; // 撃つ間かくの倍率（小さいほどよく撃つ）
}

export interface State {
  H: number;
  baseY: number;
  sling: { x: number; y: number };
  t: number;
  enemies: Enemy[];
  balls: Ball[];
  shots: Shot[];
  baseHp: number;
  baseMax: number;
  gold: number;
  reloadT: number;
  shotIdx: number;
  nextId: number;
  spawnIdx: number;
  kills: number;
  total: number;
  escaped: number; // 倒せずに帰っていった敵
  hurt: number; // おうちに届いた弾の数
  popped: number; // 撃ち落とした弾の数
  cleared: number; // 面の敵（子を除く）のうち、倒した＋帰った数（進み具合のバー用）
  done: null | 'win' | 'lose';
  stage: StageDef;
  stats: Stats;
  loadout: BallKind[];
  sel: number; // 今えらんでいる玉のスロット（プレイヤーがタップで切りかえる）
  events: Ev[];
  combo: number; // 直近 1 発の連続ヒット数（音階用。発射ごとに数える）
  rng: number; // ぶれと弾の向きに使う乱数の種（面ごとに決まる）
  lastSpread: number; // 直前の発射のぶれ（度。点検用）
}

// ---- 調整口（npm run sim で確かめる） ----
/** 同時に飛ばせる玉の数。 */
export const MAX_IN_FLIGHT = 2;
/** 引き切ったときのぶれ（度。左右どちらかへ最大この角度）。 */
export const SPREAD_BASE = 4.5;
/** 引きが弱いときに足されるぶれ（度。引き 0 でこの分だけ大きい）。 */
export const SPREAD_WEAK = 5;
/** ねらいの強化 1 段ごとにぶれを小さくする割合。 */
export const SPREAD_AIM = 0.15;
/** 力がステージの強さのこの割合より下だと、1 発で半分しか減らない（2 発要る）。 */
export const POWER_OK = 0.75;
/** ステージの強さ 1 に見合う玉の強さ。 */
export const NEED_K = 6;
/** 1 体倒したときのお金の係数。 */
export const GOLD_K = 1.0;
/** 敵の弾の当たり半径。 */
export const SHOT_R = 7;
/** 弾がおうちに届く線（おうちの線より少し下＝家の屋根）。 */
export const HOUSE_DY = 28;

// ---- バウンドボーナス（壁に当ててから倒すと、お金が増える） ----
export const BOUNCE_FIRST = 1.5;
export const BOUNCE_STEP = 0.5;
export const BOUNCE_MAX = 3;
/** 壁に当たった回数 → お金の倍率（0 回 ×1、1 回 ×1.5、2 回 ×2 …）。 */
export function bounceMul(walls: number): number {
  if (walls <= 0) return 1;
  return Math.min(BOUNCE_MAX, Math.round((BOUNCE_FIRST + BOUNCE_STEP * (walls - 1)) * 10) / 10);
}

export const MIN_SPEED = 380;
export const MAX_PULL = 95;
export const BASE_DY = 150; // 画面の下からおうちの線（自分のエリアの上端）まで
export const SLING_DY = 20; // おうちの線からパチンコの中心まで（Y 字の先が線のすぐ下に来る）
/** 敵が動ける一番下（おうちの線からこれだけ上）。 */
export const LOW_DY = 120;

/** 0〜1 の乱数（状態の種を進める。mulberry32）。 */
export function rand(s: State): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function create(stage: StageDef, stats: Stats, loadout: BallKind[], H: number, seed = stage.index * 7919 + 17): State {
  return {
    H,
    baseY: H - BASE_DY,
    sling: { x: W / 2, y: H - BASE_DY + SLING_DY },
    t: 0,
    enemies: [],
    balls: [],
    shots: [],
    baseHp: stats.baseHp,
    baseMax: stats.baseHp,
    gold: 0,
    reloadT: 0.3,
    shotIdx: 0,
    nextId: 1,
    spawnIdx: 0,
    kills: 0,
    total: stage.spawns.length,
    escaped: 0,
    hurt: 0,
    popped: 0,
    cleared: 0,
    done: null,
    stage,
    stats,
    // 同じ玉が 2 つ以上のスロットに入っていても、戦闘では 1 つにまとめる（同じ玉どうしの切りかえは意味がない）
    loadout: loadout.length ? [...new Set(loadout)] : ['yarn'],
    sel: 0,
    events: [],
    combo: 0,
    rng: seed | 0,
    lastSpread: 0,
  };
}

/** 敵の場所の上端・下端（y）。 */
export function fieldTop(): number {
  return 56;
}
export function fieldLow(s: State): number {
  return s.baseY - LOW_DY;
}

export function addEnemy(s: State, kind: EnemyKind, x: number, y: number, pat: Pattern = 'pop', ay?: number, side = 1): Enemy {
  const d = ENEMY[kind];
  const hits = kind === 'boss' && s.stage.bossHp ? s.stage.bossHp : d.hits;
  const top = fieldTop();
  const low = fieldLow(s);
  const e: Enemy = {
    id: s.nextId++,
    kind,
    pat,
    x,
    y,
    vx: 0,
    vy: 0,
    r: d.r,
    hp: hits,
    maxHp: hits,
    ax: Math.min(W - d.r - 8, Math.max(d.r + 8, x)),
    ay: ay ?? top + (low - top) * 0.3,
    side: side < 0 ? -1 : 1,
    ph: rand(s) * Math.PI * 2,
    age: 0,
    dwell: d.dwell * (pat === 'arc' ? 0.6 : 1),
    leaving: false,
    fireT: 1.4 + rand(s) * 1.2, // 出てすぐは撃たない（見てから狙う間）
    slow: 0,
    flash: 0,
    healT: 2.5,
    summonT: 7,
    grace: 0,
    child: false,
  };
  s.enemies.push(e);
  return e;
}

/** 次に出る玉の種類（えらんでいるスロットの玉）。 */
export function nextBallKind(s: State): BallKind {
  return s.loadout[s.sel % s.loadout.length];
}

/** 玉のスロットを切りかえる。変わったら true。 */
export function selectBall(s: State, i: number): boolean {
  if (s.done || i < 0 || i >= s.loadout.length || i === s.sel) return false;
  s.sel = i;
  return true;
}

export function canFire(s: State): boolean {
  return !s.done && s.reloadT <= 0 && s.balls.length < MAX_IN_FLIGHT;
}

/** 発射のぶれの最大（度）。引きが弱いほど大きく、ねらいの強化で小さくなる。 */
export function spreadDeg(s: State, pull01: number): number {
  const p = Math.min(1, Math.max(0, pull01));
  return (SPREAD_BASE + SPREAD_WEAK * (1 - p)) * (1 - SPREAD_AIM * Math.min(3, s.stats.aim));
}

/** pull: 引いた量（0〜1）、(dx,dy): 発射方向の単位ベクトル。撃てたら 1、撃てなければ 0。
 * 向きは毎回少しぶれる（真ん中ほど出やすい三角形の分布）。 */
export function fire(s: State, dx: number, dy: number, pull01: number): number {
  if (!canFire(s)) return 0;
  const p = Math.min(1, Math.max(0, pull01));
  const sp = MIN_SPEED + (s.stats.speed - MIN_SPEED) * p;
  const kind = nextBallKind(s);
  const spread = spreadDeg(s, p) * (rand(s) - rand(s));
  s.lastSpread = spread;
  const a = (spread * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const ux = dx * c - dy * sn;
  const uy = dx * sn + dy * c;
  s.balls.push({ id: s.nextId++, kind, x: s.sling.x, y: s.sling.y, vx: ux * sp, vy: uy * sp, life: 0, walls: 0, kills: 0, hitT: {} });
  s.shotIdx++;
  s.reloadT = s.stats.reload;
  s.combo = 0;
  s.events.push({ t: 'launch', x: s.sling.x, y: s.sling.y, power: p });
  return 1;
}

/** 玉ごとの調整値（バランスの調整口）。 */
export const BALL_K = {
  yarn: {},
  bell: { chainR: 110, clearR: 90 }, // 当たると近くの敵 1 体にもう 1 発、まわりの弾を消す
  iron: { gap: 0.22 }, // つらぬく（倒しても、かたい敵でも止まらない）
  ice: { R: 70, freezeT: 2.6 }, // 当たったまわりの敵を止める（動かず撃たない）
  bomb: { R: 72 }, // 当たったところで爆発。まわりの敵と弾に当たる
};

/** 1 回当たったときに減る量。力がステージの強さに見合っていれば 1、足りなければ 0.5（2 発要る）。
 * ボスだけは力が上回るほど多く減る（最大 1.6）。 */
export function hitDamage(s: State, e: Enemy): number {
  const need = NEED_K * s.stage.hpScale;
  const ratio = s.stats.power / need;
  if (e.kind === 'boss') return Math.min(1.6, Math.max(0.5, ratio));
  return ratio >= POWER_OK ? 1 : 0.5;
}

function damage(s: State, e: Enemy, b: Ball, x: number, y: number, front: boolean, chain = 0): void {
  if (e.hp <= 0 || e.grace > 0) return;
  s.combo++;
  const mul = bounceMul(b.walls);
  s.events.push({ t: 'hit', x, y, enemy: e.id, ball: b.kind, combo: s.combo, front, mul });
  if (front) return;
  e.hp = Math.round((e.hp - hitDamage(s, e)) * 100) / 100;
  e.flash = 0.12;
  if (e.hp <= 0) kill(s, e, b, chain);
}

function kill(s: State, e: Enemy, b: Ball, chain: number): void {
  b.kills++;
  const mul = bounceMul(b.walls) * (1 + 0.5 * (b.kills - 1)); // 1 発で続けて倒すと上乗せ
  const gold = Math.max(1, Math.round(GOLD_K * s.stage.hpScale * ENEMY[e.kind].reward * s.stats.gold * (s.stage.goldMul ?? 1) * mul));
  s.gold += gold;
  s.kills++;
  if (!e.child) s.cleared++;
  s.events.push({ t: 'kill', x: e.x, y: e.y, kind: e.kind, r: e.r, gold, big: e.kind === 'boss' || e.kind === 'tough', mul, chain: b.kills });
  void chain;
  if (e.kind === 'split') {
    for (const sx of [-1, 1]) {
      const m = addEnemy(s, 'mini', e.x + sx * 12, e.y, 'dive', Math.max(fieldTop(), e.y - 20), sx);
      m.ax = Math.min(W - 30, Math.max(30, e.x + sx * 70));
      m.vx = sx * 160;
      m.vy = -60;
      m.grace = 0.25;
      m.child = true;
      m.fireT = 99;
      s.total++;
      s.events.push({ t: 'spawn', x: m.x, y: m.y });
    }
  }
}

function nearest(s: State, x: number, y: number, R: number, skip: Enemy | null): Enemy | null {
  let best: Enemy | null = null;
  let bd = R * R;
  for (const o of s.enemies) {
    if (o === skip || o.hp <= 0 || o.grace > 0) continue;
    const d2 = (o.x - x) ** 2 + (o.y - y) ** 2;
    if (d2 < bd) {
      bd = d2;
      best = o;
    }
  }
  return best;
}

function clearShots(s: State, x: number, y: number, R: number): void {
  for (const sh of s.shots) {
    if (sh.r <= 0) continue;
    if ((sh.x - x) ** 2 + (sh.y - y) ** 2 < (R + sh.r) ** 2) popShot(s, sh);
  }
}

function popShot(s: State, sh: Shot): void {
  sh.r = 0; // 消す印
  s.popped++;
  s.events.push({ t: 'pop', x: sh.x, y: sh.y });
}

function hitEnemy(s: State, b: Ball, e: Enemy, nx: number, ny: number): void {
  // 盾は下向き（玉が下から来ると防ぐ）。壁や天井で跳ね返して、横か上から当てる
  const front = e.kind === 'shield' && ny > 0.45 && b.kind !== 'bomb';
  const px = e.x + nx * e.r;
  const py = e.y + ny * e.r;
  damage(s, e, b, px, py, front);
  if (front) return;
  if (b.kind === 'ice') {
    s.events.push({ t: 'freeze', x: e.x, y: e.y, r: BALL_K.ice.R });
    for (const o of s.enemies) if (o.hp > 0 && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < (BALL_K.ice.R + o.r) ** 2) o.slow = BALL_K.ice.freezeT;
  }
  if (b.kind === 'bell') {
    clearShots(s, e.x, e.y, BALL_K.bell.clearR);
    const o = nearest(s, e.x, e.y, BALL_K.bell.chainR, e);
    if (o) {
      s.events.push({ t: 'chain', x1: e.x, y1: e.y, x2: o.x, y2: o.y });
      damage(s, o, b, o.x, o.y, false, 1);
    }
  }
  if (b.kind === 'bomb') {
    const R = BALL_K.bomb.R;
    s.events.push({ t: 'boom', x: e.x, y: e.y, r: R });
    clearShots(s, e.x, e.y, R);
    for (const o of s.enemies) {
      if (o === e || o.hp <= 0) continue;
      if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 < (R + o.r) ** 2) damage(s, o, b, o.x, o.y, false, 1);
    }
    b.life = 999; // 消す
  }
}

function wallHit(s: State, b: Ball, x: number, y: number): void {
  b.walls++;
  s.events.push({ t: 'wall', x, y, walls: b.walls, mul: bounceMul(b.walls) });
}

function stepBall(s: State, b: Ball, h: number): void {
  b.vy += GRAV * h;
  b.x += b.vx * h;
  b.y += b.vy * h;
  b.life += h;
  const r = BALL_R;
  if (b.x < r) {
    b.x = r;
    b.vx = Math.abs(b.vx) * 0.96;
    wallHit(s, b, 0, b.y);
  } else if (b.x > W - r) {
    b.x = W - r;
    b.vx = -Math.abs(b.vx) * 0.96;
    wallHit(s, b, W, b.y);
  }
  if (b.y < r) {
    b.y = r;
    b.vy = Math.abs(b.vy) * 0.96;
    wallHit(s, b, b.x, 0);
  }
  // 敵の弾を撃ち落とす（玉は止まらない）
  for (const sh of s.shots) {
    if (sh.r <= 0) continue;
    const rr = r + sh.r + 2; // 少しだけ甘く
    if ((b.x - sh.x) ** 2 + (b.y - sh.y) ** 2 < rr * rr) {
      popShot(s, sh);
      if (b.kind === 'bomb') {
        s.events.push({ t: 'boom', x: b.x, y: b.y, r: BALL_K.bomb.R * 0.7 });
        clearShots(s, b.x, b.y, BALL_K.bomb.R * 0.7);
        b.life = 999;
        return;
      }
    }
  }
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.grace > 0) continue;
    const dx = b.x - e.x;
    const dy = b.y - e.y;
    const rr = r + e.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) continue;
    if ((b.hitT[e.id] ?? 0) > b.life) continue;
    const d = Math.sqrt(d2) || 0.001;
    const nx = dx / d;
    const ny = dy / d;
    b.hitT[e.id] = b.life + (b.kind === 'iron' ? BALL_K.iron.gap : 0.08);
    hitEnemy(s, b, e, nx, ny);
    if (b.life > 900) return;
    if (b.kind === 'iron') {
      b.vx *= 0.97;
      b.vy *= 0.97;
      continue;
    }
    if (e.hp <= 0) {
      // 倒したら、そのまま抜けていく（少しだけ遅くなる）
      b.vx *= 0.9;
      b.vy *= 0.9;
      continue;
    }
    // 倒しきれない（かたい・盾・ボス）ときは跳ね返る
    b.x = e.x + nx * rr;
    b.y = e.y + ny * rr;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= 1.85 * vn * nx;
      b.vy -= 1.85 * vn * ny;
    }
  }
}

// ---- 敵の動き ----

/** 動き方ごとの「行きたい場所」。ばねで追いかけるので、実際の動きは少しはみ出して丸くなる。 */
function target(s: State, e: Enemy): { x: number; y: number } {
  const t = e.age;
  const top = fieldTop();
  const low = fieldLow(s);
  if (e.leaving) {
    // 帰る: 来た向きへ、上へ抜けていく
    return { x: e.x + e.side * 60, y: -140 };
  }
  switch (e.pat) {
    case 'pop':
      return { x: e.ax + Math.sin(t * 1.3 + e.ph) * 10, y: e.ay + Math.sin(t * 1.9 + e.ph) * 7 };
    case 'sweep': {
      const A = Math.min(130, W / 2 - e.r - 10);
      const cx = Math.min(W - A - e.r - 6, Math.max(A + e.r + 6, e.ax));
      return { x: cx + e.side * A * Math.sin(t * 0.75 + 0.3), y: e.ay + Math.sin(t * 1.5 + e.ph) * 14 };
    }
    case 'loop': {
      const A = Math.min(95, W / 2 - e.r - 10);
      const cx = Math.min(W - A - e.r - 6, Math.max(A + e.r + 6, e.ax));
      return { x: cx + A * Math.sin(t * 0.7 + e.ph), y: e.ay + 42 * Math.sin(t * 1.4 + e.ph * 2) };
    }
    case 'dive': {
      // 浮かぶ → おうちの方へ突っこむ → 戻る、をくり返す（1 周 6 秒、うち突っこみ 2.4 秒）
      const cyc = 6;
      const u = ((t + e.ph) % cyc) / cyc;
      if (t < 1.2 || u < 0.6) return { x: e.ax + Math.sin(t * 1.2 + e.ph) * 12, y: e.ay };
      const k = Math.sin(((u - 0.6) / 0.4) * Math.PI); // 0 → 1 → 0
      const dx = (e.ax < W / 2 ? 1 : -1) * 70;
      return { x: e.ax + dx * k, y: e.ay + (low - e.ay) * k };
    }
    case 'arc': {
      // 弧を描いて横切る（入ってきた側の反対へ）
      const dur = e.dwell;
      const u = Math.min(1, t / dur);
      const x0 = e.side < 0 ? -40 : W + 40;
      const x1 = e.side < 0 ? W + 40 : -40;
      return { x: x0 + (x1 - x0) * u, y: top + (e.ay - top + 40) * Math.sin(u * Math.PI) };
    }
  }
}

function stepEnemy(s: State, e: Enemy, dt: number): void {
  e.age += dt;
  e.flash = Math.max(0, e.flash - dt);
  e.grace = Math.max(0, e.grace - dt);
  if (e.slow > 0) {
    e.slow = Math.max(0, e.slow - dt);
    e.vx *= 0.8;
    e.vy *= 0.8;
    return; // こおっている間は動かず撃たない
  }
  if (!e.leaving && e.age >= e.dwell) e.leaving = true;
  const tg = target(s, e);
  const k = ENEMY[e.kind].agility * (e.leaving ? 0.6 : 1);
  const c = 2 * 0.72 * Math.sqrt(k); // 少しだけ行きすぎる（機械的に止まらない）
  e.vx += (k * (tg.x - e.x) - c * e.vx) * dt;
  e.vy += (k * (tg.y - e.y) - c * e.vy) * dt;
  const vmax = 60 + ENEMY[e.kind].agility * 22;
  const v = Math.hypot(e.vx, e.vy);
  if (v > vmax) {
    e.vx *= vmax / v;
    e.vy *= vmax / v;
  }
  e.x += e.vx * dt;
  e.y += e.vy * dt;
  if (!e.leaving && e.pat !== 'arc') {
    e.x = Math.min(W - e.r, Math.max(e.r, e.x));
    e.y = Math.min(fieldLow(s), e.y);
  }

  // 撃つ（画面に入ってから。帰り道では撃たない）
  const d = ENEMY[e.kind];
  if (d.fireGap > 0 && !e.leaving && e.y > e.r && e.y < fieldLow(s) + 10 && e.x > 0 && e.x < W) {
    e.fireT -= dt;
    if (e.fireT <= 0) {
      e.fireT = d.fireGap * (s.stage.fireMul ?? 1) * (0.85 + rand(s) * 0.3);
      fireAt(s, e);
    }
  }
  if (e.kind === 'healer') {
    e.healT -= dt;
    if (e.healT <= 0) {
      e.healT = 3;
      for (const o of s.enemies) {
        if (o.hp > 0 && o !== e && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < 110 * 110 && o.hp < o.maxHp) {
          o.hp = Math.min(o.maxHp, o.hp + (o.kind === 'boss' ? 1 : 0.5));
          s.events.push({ t: 'heal', x: o.x, y: o.y });
        }
      }
    }
  }
  if (e.kind === 'boss') {
    e.summonT -= dt;
    if (e.summonT <= 0) {
      e.summonT = 9;
      for (const sx of [-1, 1]) {
        const m = addEnemy(s, 'mini', e.x + sx * 26, e.y + e.r * 0.5, 'dive', e.y + 30, sx);
        m.ax = Math.min(W - 30, Math.max(30, e.x + sx * 90));
        m.grace = 0.25;
        m.child = true;
        s.total++;
        s.events.push({ t: 'spawn', x: m.x, y: m.y });
      }
    }
  }
}

/** 敵がおうちへ弾を撃つ。ねらいは家のあたり（少しばらける）。 */
function fireAt(s: State, e: Enemy): void {
  const d = ENEMY[e.kind];
  const sp = s.stage.shotSpeed ?? 80;
  const tx = W / 2 + (rand(s) - 0.5) * 120;
  const ty = s.baseY + HOUSE_DY;
  const base = Math.atan2(ty - e.y, tx - e.x);
  const n = d.volley;
  const fan = e.kind === 'boss' ? 0.26 : 0.16;
  for (let i = 0; i < n; i++) {
    const a = base + (n === 1 ? 0 : (i - (n - 1) / 2) * fan);
    s.shots.push({
      id: s.nextId++,
      x: e.x + Math.cos(a) * e.r * 0.8,
      y: e.y + Math.sin(a) * e.r * 0.8,
      vx: Math.cos(a) * sp * (e.kind === 'boss' ? 0.9 : 1),
      vy: Math.sin(a) * sp * (e.kind === 'boss' ? 0.9 : 1),
      r: e.kind === 'boss' ? SHOT_R + 3 : SHOT_R,
      big: e.kind === 'boss',
    });
  }
  s.events.push({ t: 'fire', x: e.x, y: e.y + e.r * 0.6, kind: e.kind });
}

/** 1 フレーム進める。dt は秒（0.05 まで）。 */
export function step(s: State, dtRaw: number): void {
  // 先に前のコマの出来事を消す。勝ち負けが決まったあとも消さないと、
  // 画面側が最後のコマの出来事を毎コマ受け取り、コインや音が出つづける。
  s.events.length = 0;
  if (s.done) return;
  const dt = Math.min(dtRaw, 0.05);
  s.t += dt;
  s.reloadT = Math.max(0, s.reloadT - dt);

  // 出現（時間割どおり）
  const sp = s.stage.spawns;
  const top = fieldTop();
  const low = fieldLow(s);
  while (s.spawnIdx < sp.length && sp[s.spawnIdx].t <= s.t) {
    const d = sp[s.spawnIdx++];
    const pat = d.pat ?? 'pop';
    const side = d.side ?? (d.x < W / 2 ? -1 : 1);
    const ay = top + (low - top) * (d.y ?? 0.3);
    const r = ENEMY[d.kind].r;
    // 入ってくる場所: arc・sweep は横から、ほかは上から
    const sx = pat === 'arc' ? (side < 0 ? -r - 10 : W + r + 10) : pat === 'sweep' ? (side < 0 ? -r : W + r) : d.x;
    const sy = pat === 'arc' || pat === 'sweep' ? top + 10 : -r - 4;
    const e = addEnemy(s, d.kind, sx, sy, pat, ay, side);
    e.ax = Math.min(W - r - 8, Math.max(r + 8, d.x));
    if (pat === 'pop') e.vy = 260; // ぱっと飛びこむ
    s.events.push({ t: 'spawn', x: e.ax, y: Math.max(0, sy) });
  }

  // 玉（サブステップ）
  const h = dt / SUB;
  for (let k = 0; k < SUB; k++) {
    for (const b of s.balls) if (b.life < 900) stepBall(s, b, h);
  }
  // 落ちてきておうちの線より下に来た玉は役目を終えたので消す（次の玉を早く撃てる）
  s.balls = s.balls.filter((b) => b.life < 900 && !(b.vy > 0 && b.y > s.baseY + 10) && b.life < 14);

  // 敵
  for (const e of s.enemies) if (e.hp > 0) stepEnemy(s, e, dt);
  // 敵どうしが重なりすぎないよう、やんわり押し合う
  const en = s.enemies;
  for (let i = 0; i < en.length; i++) {
    const a = en[i];
    if (a.hp <= 0) continue;
    for (let j = i + 1; j < en.length; j++) {
      const c = en[j];
      if (c.hp <= 0) continue;
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      const rr = (a.r + c.r) * 0.9;
      if (Math.abs(dy) > rr || Math.abs(dx) > rr) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 0.001;
      const push = (rr - d) * 0.5 * Math.min(1, dt * 8);
      const ux = d2 > 0.01 ? dx / d : i % 2 ? 1 : -1;
      const uy = d2 > 0.01 ? dy / d : 0;
      a.x -= ux * push;
      a.y -= uy * push;
      c.x += ux * push;
      c.y += uy * push;
    }
  }
  // 帰っていった敵
  for (const e of en) {
    if (e.hp <= 0) continue;
    if (e.leaving && (e.y < -e.r - 30 || e.x < -e.r - 50 || e.x > W + e.r + 50)) {
      e.hp = 0;
      s.escaped++;
      if (!e.child) s.cleared++;
      s.events.push({ t: 'escape', x: Math.min(W, Math.max(0, e.x)), y: Math.max(0, e.y) });
    } else if (e.pat === 'arc' && e.age > e.dwell + 0.5 && (e.x < -e.r || e.x > W + e.r)) {
      e.leaving = true;
    }
  }
  s.enemies = en.filter((e) => e.hp > 0);

  // 敵の弾
  for (const sh of s.shots) {
    if (sh.r <= 0) continue;
    sh.x += sh.vx * dt;
    sh.y += sh.vy * dt;
    if (sh.y >= s.baseY + HOUSE_DY) {
      const dmg = sh.big ? 2 : 1;
      s.baseHp -= dmg;
      s.hurt++;
      sh.r = 0;
      s.events.push({ t: 'hurt', x: sh.x, y: s.baseY + HOUSE_DY, dmg });
    }
  }
  s.shots = s.shots.filter((sh) => sh.r > 0);

  if (s.baseHp <= 0) {
    s.baseHp = 0;
    s.done = 'lose';
    s.events.push({ t: 'end', win: false });
  } else if (s.spawnIdx >= sp.length && s.enemies.length === 0 && s.shots.length === 0) {
    s.done = 'win';
    s.events.push({ t: 'end', win: true });
  }
}

/** 玉の飛び方だけを先読みする（敵は見ない）。シミュレーターの狙いに使う。画面には出さない。 */
export function flight(s: State, vx: number, vy: number, maxT: number, dt = 1 / 120): { x: number; y: number; t: number; walls: number }[] {
  const out: { x: number; y: number; t: number; walls: number }[] = [];
  let x = s.sling.x;
  let y = s.sling.y;
  let walls = 0;
  const r = BALL_R;
  for (let t = 0; t < maxT; t += dt) {
    vy += GRAV * dt;
    x += vx * dt;
    y += vy * dt;
    if (x < r) {
      x = r;
      vx = Math.abs(vx) * 0.96;
      walls++;
    } else if (x > W - r) {
      x = W - r;
      vx = -Math.abs(vx) * 0.96;
      walls++;
    }
    if (y < r) {
      y = r;
      vy = Math.abs(vy) * 0.96;
      walls++;
    }
    out.push({ x, y, t, walls });
    if (y > s.H) break;
  }
  return out;
}
