// バランスのシミュレーター。腕前（候補の数）別に、50 面を順に進めたときの必要プレイ回数を出す。
// 使い方: npm run sim [-- skill ...]   skill = 1（でたらめ）/ 4 / 12（よく狙う）
import { create, fire, preview, step, canFire, MAX_PULL, type BallKind } from '../src/core/sim';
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

function play(idx: number, lv: Levels, skill: number, rnd: () => number, loadout: BallKind[]) {
  const st = stageDef(idx);
  const s = create(st, statsOf(lv), loadout, 700);
  const dt = 1 / 60;
  while (!s.done && s.t < 200) {
    if (canFire(s)) {
      let best = { sc: -1, dx: 0, dy: -1, pull: 1 };
      for (let k = 0; k < skill; k++) {
        const ang = -Math.PI / 2 + (rnd() - 0.5) * 2 * 1.2;
        const pull = 0.75 + rnd() * 0.25;
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        const sp = 380 + (s.stats.speed - 380) * pull;
        const r = preview(s, dx * sp, dy * sp, 2, 1.6);
        const sc = r.score + rnd() * 0.5;
        if (sc > best.sc) best = { sc, dx, dy, pull };
      }
      fire(s, best.dx, best.dy, best.pull);
    }
    step(s, dt);
  }
  return { win: s.done === 'win', gold: s.gold, hpLeft: s.baseHp / s.baseMax, t: s.t, leaked: s.leaked, kills: s.kills };
}

function run(skill: number, seed: number, verbose: boolean) {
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
    const r = play(target, lv, skill, rnd, ['yarn', 'yarn', 'yarn']);
    plays++;
    const replay = target < cleared;
    if (r.win) {
      gold += Math.round(r.gold * (replay ? 0.5 : 1));
      if (!replay) {
        cleared++;
        if (verbose) rows.push(`${cleared}\tplays=${plays}\tfails=${fails}\thp=${r.hpLeft.toFixed(2)}\tt=${r.t.toFixed(0)}s\tlv=${Object.values(lv).join('/')}`);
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

const skills = process.argv.slice(2).map(Number).filter(Boolean);
for (const sk of skills.length ? skills : [1, 4, 12]) {
  const t0 = Date.now();
  const r = run(sk, 7, true);
  console.log(`\n== skill ${sk}: cleared ${r.cleared}/${STAGES} in ${r.plays} plays (${((Date.now() - t0) / 1000).toFixed(1)}s) final lv ${Object.values(r.lv).join('/')} gold ${r.gold}`);
  if (process.env.V) console.log(r.rows.join('\n'));
  else console.log(r.rows.filter((_, i) => i % 5 === 4).join('\n'));
}
