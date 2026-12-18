// バランスのシミュレーター。腕前（ねらいのずれ）別に、全部の面を順に進めたときの必要プレイ回数を出す。
// 使い方: npm run sim [-- err ...]   err = 人がねらうときのずれ（度）。3（うまい）/ 6（ふつう）/ 10（へた）
// ボットは軌道を先読みして狙いを決め（人の感覚の代わり）、そこへ err 度ぶんのずれを足してから撃つ。
// 発射そのもののぶれ（sim の fire）はその上に乗る。
import { create, fire, flight, step, canFire, MIN_SPEED, type BallKind, type State } from '../src/core/sim';
import { stageDef, STAGES } from '../src/core/stages';
import { UPS, ZERO_LEVELS, cost, statsOf, type Levels } from '../src/core/upgrades';

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 1 本の軌道の点数。敵（いまの速さでまっすぐ進むと見込んだ位置）と、おうちへ来る弾に近いほど高い。
 * ボットは補助線を見ないので、ここで「人が感覚で狙う」の代わりをする。 */
const THINK = Number(process.env.THINK ?? 0.25);

function score(s: State, vx: number, vy: number): number {
  const path = flight(s, vx, vy, 1.6, 1 / 60);
  let best = 0;
  for (const p of path) {
    for (const e of s.enemies) {
      if (e.leaving) continue;
      const ex = e.x + e.vx * p.t;
      const ey = e.y + e.vy * p.t;
      const d = Math.hypot(ex - p.x, ey - p.y) - e.r;
      if (d < 18) best = Math.max(best, 2 - d / 18 - p.t * 0.3);
    }
    for (const sh of s.shots) {
      const sx = sh.x + sh.vx * p.t;
      const sy = sh.y + sh.vy * p.t;
      const d = Math.hypot(sx - p.x, sy - p.y);
      // おうちに近い弾ほど急いで落とす
      const urgent = Math.max(0, 1 - (s.baseY - sy) / 260);
      if (d < 16) best = Math.max(best, 1 + urgent * 1.5 - d / 16);
    }
  }
  return best;
}

function play(idx: number, lv: Levels, err: number, rnd: () => number, loadout: BallKind[]) {
  const st = stageDef(idx);
  const s = create(st, statsOf(lv), loadout, 700);
  const dt = 1 / 60;
  let think = 0;
  while (!s.done && s.t < 400) {
    think -= dt;
    if (canFire(s) && think <= 0) {
      think = THINK; // 人は狙うのに少し時間がかかる（THINK=秒で変えられる）
      let best = { sc: 0, dx: 0, dy: -1, pull: 1 };
      for (let k = 0; k < 10; k++) {
        const ang = -Math.PI / 2 + (rnd() - 0.5) * 2 * 1.25;
        const pull = 0.75 + rnd() * 0.25;
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        const sp = MIN_SPEED + (s.stats.speed - MIN_SPEED) * pull;
        const sc = score(s, dx * sp, dy * sp);
        if (sc > best.sc) best = { sc, dx, dy, pull };
      }
      if (best.sc > 0.6) {
        const e = (((rnd() + rnd() + rnd()) / 3 - 0.5) * 2 * err * 1.7 * Math.PI) / 180; // ほぼ ±err 度
        const c = Math.cos(e);
        const sn = Math.sin(e);
        fire(s, best.dx * c - best.dy * sn, best.dx * sn + best.dy * c, best.pull);
      }
    }
    step(s, dt);
  }
  return { win: s.done === 'win', gold: s.gold, hpLeft: s.baseHp / s.baseMax, t: s.t, hurt: s.hurt, escaped: s.escaped, kills: s.kills, popped: s.popped };
}

function run(err: number, seed: number, verbose: boolean) {
  const rnd = mulberry32(seed);
  const lv: Levels = { ...ZERO_LEVELS };
  let gold = 0;
  let cleared = 0;
  let plays = 0;
  let fails = 0;
  const rows: string[] = [];
  let stuck = 0;
  while (cleared < STAGES && plays < 1500) {
    // 買う: 買える中でいちばん安いものを繰り返す（玉の数は費用が高いので自然に後回し）
    for (;;) {
      let pick = -1;
      let pc = Infinity;
      UPS.forEach((u, i) => {
        const l = lv[u.key];
        if (l >= u.max) return;
        const c = cost(u, l);
        if (c <= gold && c < pc) {
          pc = c;
          pick = i;
        }
      });
      if (pick < 0) break;
      gold -= pc;
      lv[UPS[pick].key]++;
    }
    const target = stuck >= 3 ? Math.max(0, cleared - 1) : cleared; // 3 回負けたら 1 つ前で稼ぐ
    const r = play(target, lv, err, rnd, ['yarn', 'yarn', 'yarn']);
    plays++;
    const replay = target < cleared;
    if (r.win) {
      gold += Math.round(r.gold * (replay ? 0.5 : 1));
      if (!replay) {
        cleared++;
        if (verbose) rows.push(`${cleared}\tplays=${plays}\tfails=${fails}\thp=${r.hpLeft.toFixed(2)}\tt=${r.t.toFixed(0)}s\tkills=${r.kills}\tescaped=${r.escaped}\tpopped=${r.popped}\tlv=${Object.values(lv).join('/')}`);
        fails = 0;
      }
      stuck = 0;
    } else {
      gold += Math.round(r.gold * 0.3);
      fails++;
      stuck++;
      if (stuck >= 3 && stuck % 3 === 0) stuck = 3;
    }
  }
  return { cleared, plays, lv, rows, gold };
}

const errs = process.argv.slice(2).map(Number).filter(Boolean);
for (const sk of errs.length ? errs : [3, 6, 10]) {
  const t0 = Date.now();
  const r = run(sk, 7, true);
  console.log(`\n== err ${sk}°: cleared ${r.cleared}/${STAGES} in ${r.plays} plays (${((Date.now() - t0) / 1000).toFixed(1)}s) final lv ${Object.values(r.lv).join('/')} gold ${r.gold}`);
  if (process.env.V) console.log(r.rows.join('\n'));
  else console.log(r.rows.filter((_, i) => i % 5 === 4).join('\n'));
}
