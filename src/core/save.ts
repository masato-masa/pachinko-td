// 保存。お金と強化は失うと不満が大きいので、アプリではネイティブの Preferences に書く。
// Web 版は localStorage（Safari のタブは 7 日使わないと消える可能性があるが、確認用なので許容）。
import { Preferences } from '@capacitor/preferences';
import type { BallKind } from './sim';
import { isNativeApp } from '../native/platform';
import { ZERO_LEVELS, multiRefund, type Levels } from './upgrades';
import { BALL_ORDER, STAGES } from './stages';
import { TEST_GOLD, TEST_LOADOUT, testMode } from './testmode';

export interface Save {
  v: 1;
  gold: number;
  levels: Levels;
  balls: BallKind[]; // 持っている玉
  loadout: BallKind[]; // 3 スロット
  stars: number[]; // 面ごとの星（0 = 未クリア）。長さは STAGES
  settings: { sound: boolean; bgm: boolean; haptics: boolean; shake: boolean };
  clears: number; // 通算クリア数（広告の間隔用）
}

const KEY = testMode ? 'pachinko-td.save.test' : 'pachinko-td.save';

export function fresh(): Save {
  return {
    v: 1,
    gold: 0,
    levels: { ...ZERO_LEVELS },
    balls: ['yarn'],
    loadout: ['yarn', 'yarn', 'yarn'],
    stars: new Array(STAGES).fill(0),
    settings: { sound: true, bgm: true, haptics: true, shake: true },
    clears: 0,
  };
}

/** テスト用モード: 玉をぜんぶ持たせ、お金を足す。玉が 1 種類しか入っていなければ切りかえを試せる並びにする。 */
function applyTest(s: Save): Save {
  if (!testMode) return s;
  const lo = s.loadout.every((k) => k === s.loadout[0]) ? TEST_LOADOUT.slice() : s.loadout;
  return { ...s, balls: BALL_ORDER.slice(), loadout: lo, gold: Math.max(s.gold, TEST_GOLD) };
}

export async function load(): Promise<Save> {
  return applyTest(await loadRaw());
}

async function loadRaw(): Promise<Save> {
  try {
    const raw = isNativeApp ? (await Preferences.get({ key: KEY })).value : localStorage.getItem(KEY);
    if (!raw) return fresh();
    const o = JSON.parse(raw) as Partial<Save> | null;
    if (!o || o.v !== 1) return fresh();
    const f = fresh();
    // 面がふえても前の記録はそのまま（足りないぶんは 0 でうめる）
    const stars = Array.isArray(o.stars) ? o.stars.slice(0, STAGES).map((x) => (typeof x === 'number' ? x : 0)) : f.stars;
    while (stars.length < STAGES) stars.push(0);
    // 前の版の「玉の数」はなくしたので、買っていたぶんを返す（ねらい線は「ねらいの安定」にそのまま引きつぐ）
    const old = (o.levels ?? {}) as Partial<Levels> & { multi?: number };
    const refund = multiRefund(old.multi ?? 0);
    const levels = { ...f.levels };
    for (const k of Object.keys(levels) as (keyof Levels)[]) if (typeof old[k] === 'number') levels[k] = old[k] as number;
    return { ...f, ...o, gold: (o.gold ?? 0) + refund, stars, levels, settings: { ...f.settings, ...o.settings } } as Save;
  } catch {
    return fresh();
  }
}

export function persist(s: Save): void {
  const raw = JSON.stringify(s);
  try {
    if (isNativeApp) void Preferences.set({ key: KEY, value: raw });
    else localStorage.setItem(KEY, raw);
  } catch {
    /* 保存できなくても遊びは続ける */
  }
}
