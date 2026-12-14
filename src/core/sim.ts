// 戦闘の核。描画・音・DOM に依存しない純 TypeScript（Node でも回せる＝バランスのシミュレーターが使う）。
// 物理は自前の「円 × 円」「円 × 壁」だけ。敵も玉も円なので、Box2D 系は要らない。
// 速度の上限 × 1 サブステップが最小の敵の半径より小さい → すり抜けない（CCD 不要）。

export const W = 360; // 論理幅（固定）。高さは端末の縦横比で変わる（H を create に渡す）
export const BALL_R = 8;
export const GRAV = 520;
export const SUB = 4; // 1 フレームのサブステップ数

export type EnemyKind = 'normal' | 'fast' | 'tough' | 'shield' | 'split' | 'healer' | 'boss' | 'mini';
export type BallKind = 'yarn' | 'bell' | 'iron' | 'ice' | 'bomb';

export interface EnemyDef {
  r: number;
  hp: number; // normal=1 とした体力の倍率
  speed: number;
  reward: number; // 体力 1 あたりのお金
}

export const ENEMY: Record<EnemyKind, EnemyDef> = {
  normal: { r: 17, hp: 1, speed: 20, reward: 0.5 },
  fast: { r: 14, hp: 0.55, speed: 38, reward: 0.7 },
  tough: { r: 22, hp: 2.6, speed: 14, reward: 0.45 },
  shield: { r: 20, hp: 1.6, speed: 17, reward: 0.55 },
  split: { r: 20, hp: 1.3, speed: 18, reward: 0.5 },
  healer: { r: 16, hp: 1.1, speed: 16, reward: 0.9 },
  boss: { r: 40, hp: 22, speed: 9, reward: 0.3 },
  mini: { r: 11, hp: 0.4, speed: 30, reward: 0.5 },
};

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  reward: number;
  slow: number; // 残り秒（遅くなっている間）
  flash: number; // 当たった直後の白点滅（描画用）
  healT: number;
  summonT: number;
  grace: number; // 生まれた直後の、当たらない残り秒（分裂した子が親と同時に倒れないように）
}

export interface Ball {
  id: number;
  kind: BallKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  bounces: number;
  hitT: Record<number, number>; // 敵 id → 次に当たれる時刻（連続ヒットの防止）
}

export type Ev =
  | { t: 'launch'; x: number; y: number; power: number }
  | { t: 'hit'; x: number; y: number; dmg: number; enemy: number; ball: BallKind; combo: number; front: boolean }
  | { t: 'kill'; x: number; y: number; kind: EnemyKind; r: number; gold: number; big: boolean }
  | { t: 'wall'; x: number; y: number }
  | { t: 'leak'; x: number; y: number; dmg: number }
  | { t: 'chain'; x1: number; y1: number; x2: number; y2: number }
  | { t: 'boom'; x: number; y: number; r: number }
  | { t: 'spawn'; x: number; y: number }
  | { t: 'heal'; x: number; y: number }
  | { t: 'end'; win: boolean };

export interface Stats {
  power: number; // 1 発のダメージ
  speed: number; // 引き切ったときの玉の速さ
  reload: number; // 次の発射までの秒
  multi: number; // 1 回に出る玉の数
  baseHp: number;
  gold: number; // お金の倍率
  aim: number; // 狙い線の長さ（0〜3）
}

export interface SpawnDef {
  t: number;
  x: number;
  kind: EnemyKind;
}

export interface StageDef {
  index: number; // 0 始まり（全体）
  world: number; // 0〜4
  no: number; // ワールド内 1〜10
  hpScale: number;
  spawns: SpawnDef[];
  boss: boolean;
  bossHp?: number; // ボスの体力の倍率（ENEMY.boss.hp の代わり。ワールドごとに変える）
  goldMul?: number; // お金の補正（体力の上乗せ・ノコギリでお金の量が変わらないように）
}

export interface State {
  H: number;
  baseY: number;
  sling: { x: number; y: number };
  t: number;
  enemies: Enemy[];
  balls: Ball[];
  baseHp: number;
  baseMax: number;
  gold: number;
  reloadT: number;
  shotIdx: number;
  nextId: number;
  spawnIdx: number;
  kills: number;
  total: number;
  leaked: number;
  cleared: number; // 面の敵（分裂・ボスが出した子を除く）のうち、たおした＋おうちに入った数（進み具合のバー用）
  done: null | 'win' | 'lose';
  stage: StageDef;
  stats: Stats;
  loadout: BallKind[];
  sel: number; // 今えらんでいる玉のスロット（プレイヤーがタップで切りかえる）
  events: Ev[];
  combo: number; // 直近 1 発の連続ヒット数（音階用。発射ごとに数える）
}

export const MIN_SPEED = 380;
export const MAX_PULL = 95;
export const BASE_DY = 150; // 画面の下からおうちの線（自分のエリアの上端）まで
export const SLING_DY = 20; // おうちの線からパチンコの中心まで（Y 字の先が線のすぐ下に来る）

export function create(stage: StageDef, stats: Stats, loadout: BallKind[], H: number): State {
  return {
    H,
    baseY: H - BASE_DY,
    sling: { x: W / 2, y: H - BASE_DY + SLING_DY },
    t: 0,
    enemies: [],
    balls: [],
    baseHp: stats.baseHp,
    baseMax: stats.baseHp,
    gold: 0,
    reloadT: 0.3,
    shotIdx: 0,
    nextId: 1,
    spawnIdx: 0,
    kills: 0,
    total: stage.spawns.length,
    leaked: 0,
    cleared: 0,
    done: null,
    stage,
    stats,
    // 同じ玉が 2 つ以上のスロットに入っていても、戦闘では 1 つにまとめる（同じ玉どうしの切りかえは意味がない）
    loadout: loadout.length ? [...new Set(loadout)] : ['yarn'],
    sel: 0,
    events: [],
    combo: 0,
  };
}

export function addEnemy(s: State, kind: EnemyKind, x: number, y: number, hpMul = 1): Enemy {
  const d = ENEMY[kind];
  if (kind === 'boss' && s.stage.bossHp) hpMul *= s.stage.bossHp / d.hp;
  const hp = Math.max(1, Math.round(BASE_HP * s.stage.hpScale * d.hp * hpMul));
  const e: Enemy = {
    id: s.nextId++,
    kind,
    x,
    y,
    r: d.r,
    hp,
    maxHp: hp,
    speed: d.speed,
    reward: d.reward,
    slow: 0,
    flash: 0,
    healT: 2,
    summonT: 6,
    grace: 0,
  };
  s.enemies.push(e);
  return e;
}

export const BASE_HP = 14;
const SPAWN_GRACE = 0.25;
export const GOLD_K = 0.2; // お金の全体の係数（バランス用）
export const SPEED_K = 1.35; // 敵の速さの全体の係数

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
  return !s.done && s.reloadT <= 0;
}

/** pull: 引いた量（0〜1）、(dx,dy): 発射方向の単位ベクトル。出た玉の数を返す。 */
export function fire(s: State, dx: number, dy: number, pull01: number): number {
  if (!canFire(s)) return 0;
  const sp = MIN_SPEED + (s.stats.speed - MIN_SPEED) * Math.min(1, Math.max(0, pull01));
  const n = s.stats.multi;
  const spread = (9 * Math.PI) / 180;
  const base = Math.atan2(dy, dx);
  const kind = nextBallKind(s);
  for (let i = 0; i < n; i++) {
    const a = base + (i - (n - 1) / 2) * spread;
    s.balls.push({
      id: s.nextId++,
      kind,
      x: s.sling.x,
      y: s.sling.y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0,
      bounces: 0,
      hitT: {},
    });
  }
  s.shotIdx++;
  s.reloadT = s.stats.reload;
  s.combo = 0;
  s.events.push({ t: 'launch', x: s.sling.x, y: s.sling.y, power: pull01 });
  return n;
}

/** 玉ごとの調整値（バランスの調整口）。dmg = ちからに掛ける倍率。 */
export const BALL_K = {
  yarn: { dmg: 1 },
  bell: { dmg: 0.9, chain: 0.55, chainR: 100 },
  iron: { dmg: 0.85, gap: 0.22 }, // 貫通。gap = 同じ敵に次に当たれるまでの秒
  ice: { dmg: 0.9, slowT: 2.6, slowMul: 0.42 }, // 足止めの代わりに少し弱い
  bomb: { dmg: 1.3, area: 1.0, R: 72 }, // 1 回で消えるぶん、1 発を重く
};

function ballDamage(s: State, b: Ball): number {
  return s.stats.power * BALL_K[b.kind].dmg;
}

function damage(s: State, e: Enemy, dmg: number, x: number, y: number, ball: BallKind, front: boolean): void {
  if (e.hp <= 0 || e.grace > 0) return;
  const d = Math.max(1, Math.round(dmg));
  e.hp -= d;
  e.flash = 0.12;
  s.combo++;
  s.events.push({ t: 'hit', x, y, dmg: d, enemy: e.id, ball, combo: s.combo, front });
  if (e.hp <= 0) kill(s, e);
}

function kill(s: State, e: Enemy): void {
  const gold = Math.max(1, Math.round(e.maxHp * e.reward * GOLD_K * s.stats.gold * (s.stage.goldMul ?? 1)));
  s.gold += gold;
  s.kills++;
  if (e.kind !== 'mini') s.cleared++;
  s.events.push({ t: 'kill', x: e.x, y: e.y, kind: e.kind, r: e.r, gold, big: e.kind === 'boss' || e.kind === 'tough' });
  if (e.kind === 'split') {
    for (const dx of [-12, 12]) {
      const m = addEnemy(s, 'mini', e.x + dx, e.y, 1);
      m.grace = SPAWN_GRACE;
      s.total++;
      s.events.push({ t: 'spawn', x: m.x, y: m.y });
    }
  }
}

function hitEnemy(s: State, b: Ball, e: Enemy, nx: number, ny: number): void {
  const front = e.kind === 'shield' && ny > 0.45; // 盾は下側（玉が来る側）
  let dmg = ballDamage(s, b) * (front ? 0.35 : 1);
  const px = e.x + nx * e.r;
  const py = e.y + ny * e.r;
  damage(s, e, dmg, px, py, b.kind, front);
  if (b.kind === 'ice') e.slow = BALL_K.ice.slowT;
  if (b.kind === 'bell') {
    let best: Enemy | null = null;
    let bd = BALL_K.bell.chainR ** 2;
    for (const o of s.enemies) {
      if (o === e || o.hp <= 0 || o.grace > 0) continue; // 生まれたばかりの子には響かない
      const d2 = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
      if (d2 < bd) {
        bd = d2;
        best = o;
      }
    }
    if (best) {
      s.events.push({ t: 'chain', x1: e.x, y1: e.y, x2: best.x, y2: best.y });
      dmg = ballDamage(s, b) * BALL_K.bell.chain;
      damage(s, best, dmg, best.x, best.y, b.kind, false);
    }
  }
  if (b.kind === 'bomb') {
    const R = BALL_K.bomb.R;
    s.events.push({ t: 'boom', x: e.x, y: e.y, r: R });
    for (const o of s.enemies) {
      if (o === e || o.hp <= 0) continue;
      if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 < (R + o.r) ** 2) damage(s, o, s.stats.power * BALL_K.bomb.area, o.x, o.y, b.kind, false);
    }
    b.life = 999; // 消す
  }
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
    b.bounces++;
    s.events.push({ t: 'wall', x: 0, y: b.y });
  } else if (b.x > W - r) {
    b.x = W - r;
    b.vx = -Math.abs(b.vx) * 0.96;
    b.bounces++;
    s.events.push({ t: 'wall', x: W, y: b.y });
  }
  if (b.y < r) {
    b.y = r;
    b.vy = Math.abs(b.vy) * 0.96;
    b.bounces++;
    s.events.push({ t: 'wall', x: b.x, y: 0 });
  }
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.grace > 0) continue;
    const dx = b.x - e.x;
    const dy = b.y - e.y;
    const rr = r + e.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 0.001;
    const nx = dx / d;
    const ny = dy / d;
    if (b.kind === 'iron') {
      // 貫通: 跳ね返らず、同じ敵には一定時間あけて当たる
      if ((b.hitT[e.id] ?? 0) <= b.life) {
        b.hitT[e.id] = b.life + BALL_K.iron.gap;
        hitEnemy(s, b, e, nx, ny);
        b.vx *= 0.985;
        b.vy *= 0.985;
      }
      continue;
    }
    b.x = e.x + nx * rr;
    b.y = e.y + ny * rr;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= 1.92 * vn * nx;
      b.vy -= 1.92 * vn * ny;
    }
    if ((b.hitT[e.id] ?? 0) <= b.life) {
      b.hitT[e.id] = b.life + 0.06;
      b.bounces++;
      hitEnemy(s, b, e, nx, ny);
    }
    if (b.life > 900) return;
  }
}

/** 1 フレーム進める。dt は秒（0.05 まで）。 */
export function step(s: State, dtRaw: number): void {
  // 先に前のコマの出来事を消す。勝ち負けが決まったあとも消さないと、
  // 画面側が最後のコマの「たおした」「おうちに来た」を毎コマ受け取り、コインや音が出つづける。
  s.events.length = 0;
  if (s.done) return;
  const dt = Math.min(dtRaw, 0.05);
  s.t += dt;
  s.reloadT = Math.max(0, s.reloadT - dt);

  // 出現
  const sp = s.stage.spawns;
  while (s.spawnIdx < sp.length && sp[s.spawnIdx].t <= s.t) {
    const d = sp[s.spawnIdx++];
    const e = addEnemy(s, d.kind, d.x, -ENEMY[d.kind].r);
    s.events.push({ t: 'spawn', x: e.x, y: e.y });
  }

  // 玉（サブステップ）
  const h = dt / SUB;
  for (let k = 0; k < SUB; k++) for (const b of s.balls) if (b.life < 900) stepBall(s, b, h);
  s.balls = s.balls.filter((b) => b.life < 900 && b.y < s.H + 30 && b.life < 14);

  // 敵
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    e.slow = Math.max(0, e.slow - dt);
    e.flash = Math.max(0, e.flash - dt);
    e.grace = Math.max(0, e.grace - dt);
    e.y += e.speed * SPEED_K * (e.slow > 0 ? BALL_K.ice.slowMul : 1) * dt;
    if (e.kind === 'healer') {
      e.healT -= dt;
      if (e.healT <= 0) {
        e.healT = 2.2;
        for (const o of s.enemies) {
          if (o.hp > 0 && o !== e && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < 90 * 90 && o.hp < o.maxHp) {
            o.hp = Math.min(o.maxHp, o.hp + Math.ceil(o.maxHp * 0.12));
            s.events.push({ t: 'heal', x: o.x, y: o.y });
          }
        }
      }
    }
    if (e.kind === 'boss') {
      e.summonT -= dt;
      if (e.summonT <= 0) {
        e.summonT = 7;
        for (const dx of [-26, 26]) {
          const m = addEnemy(s, 'mini', e.x + dx, e.y + e.r * 0.5);
          m.grace = SPAWN_GRACE;
          s.total++;
          s.events.push({ t: 'spawn', x: m.x, y: m.y });
        }
      }
    }
  }
  // 敵どうしが重なりすぎないよう、横にやんわり押し合う
  const en = s.enemies;
  for (let i = 0; i < en.length; i++) {
    const a = en[i];
    if (a.hp <= 0) continue;
    for (let j = i + 1; j < en.length; j++) {
      const c = en[j];
      if (c.hp <= 0) continue;
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      const rr = (a.r + c.r) * 0.8;
      if (Math.abs(dy) > rr || Math.abs(dx) > rr) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const push = ((rr - Math.sqrt(d2)) * 0.5 * Math.sign(dx || (i % 2 ? 1 : -1))) * Math.min(1, dt * 8);
      a.x -= push;
      c.x += push;
    }
  }
  for (const e of en) {
    if (e.hp <= 0) continue;
    e.x = Math.min(W - e.r, Math.max(e.r, e.x));
    if (e.y >= s.baseY) {
      const dmg = e.kind === 'boss' ? 5 : e.kind === 'tough' ? 2 : 1;
      s.baseHp -= dmg;
      s.leaked++;
      if (e.kind !== 'mini') s.cleared++;
      e.hp = 0;
      s.events.push({ t: 'leak', x: e.x, y: s.baseY, dmg });
    }
  }
  s.enemies = en.filter((e) => e.hp > 0);

  if (s.baseHp <= 0) {
    s.baseHp = 0;
    s.done = 'lose';
    s.events.push({ t: 'end', win: false });
  } else if (s.spawnIdx >= sp.length && s.enemies.length === 0) {
    s.done = 'win';
    s.events.push({ t: 'end', win: true });
  }
}

export interface PreviewResult {
  pts: { x: number; y: number }[];
  firstHit: number | null;
  hits: number;
}

/** 狙い線: 今の敵の位置を止めたものとして、玉の経路を先読みする。bounces 回の跳ね返りまで。
 * 玉の種類ごとの動きに合わせる（てつ玉はつらぬく、ばくだん玉は最初に当たったところで止まる）。 */
export function preview(s: State, vx: number, vy: number, maxBounces: number, maxT: number, kind: BallKind = nextBallKind(s)): PreviewResult {
  const pts: { x: number; y: number }[] = [];
  let x = s.sling.x;
  let y = s.sling.y;
  let bounces = 0;
  let firstHit: number | null = null;
  const h = 1 / 240;
  const r = BALL_R;
  let hits = 0;
  const through = new Set<number>(); // てつ玉がもう通りぬけた敵
  for (let i = 0; i * h < maxT; i++) {
    vy += GRAV * h;
    x += vx * h;
    y += vy * h;
    if (x < r) {
      x = r;
      vx = Math.abs(vx) * 0.96;
      bounces++;
    } else if (x > W - r) {
      x = W - r;
      vx = -Math.abs(vx) * 0.96;
      bounces++;
    }
    if (y < r) {
      y = r;
      vy = Math.abs(vy) * 0.96;
      bounces++;
    }
    for (const e of s.enemies) {
      const dx = x - e.x;
      const dy = y - e.y;
      const rr = r + e.r;
      if (dx * dx + dy * dy < rr * rr) {
        if (kind === 'iron') {
          if (!through.has(e.id)) {
            through.add(e.id);
            if (firstHit === null) firstHit = e.id;
            hits++;
          }
          continue;
        }
        if (kind === 'bomb') {
          if (firstHit === null) firstHit = e.id;
          // 爆風に入る敵も数える
          for (const o of s.enemies) if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 < (BALL_K.bomb.R + o.r) ** 2) hits++;
          pts.push({ x, y });
          return { pts, firstHit, hits };
        }
        const d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        const nx = dx / d;
        const ny = dy / d;
        x = e.x + nx * rr;
        y = e.y + ny * rr;
        const vn = vx * nx + vy * ny;
        if (vn < 0) {
          vx -= 1.92 * vn * nx;
          vy -= 1.92 * vn * ny;
        }
        if (firstHit === null) firstHit = e.id;
        hits++;
        bounces++;
      }
    }
    if (i % 3 === 0) pts.push({ x, y });
    if (bounces > maxBounces || y > s.H) break;
  }
  return { pts, firstHit, hits };
}
