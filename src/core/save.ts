// 保存。お金と強化は失うと不満が大きいので、アプリではネイティブの Preferences に書く。
// Web 版は localStorage（Safari のタブは 7 日使わないと消える可能性があるが、確認用なので許容）。
import { Preferences } from '@capacitor/preferences';
import type { BallKind } from './sim';
import { isNativeApp } from '../native/platform';
import { ZERO_LEVELS, type Levels } from './upgrades';

export interface Save {
  v: 1;
  gold: number;
  levels: Levels;
  balls: BallKind[]; // 持っている玉
  loadout: BallKind[]; // 3 スロット
  stars: number[]; // 面ごとの星（0 = 未クリア）。長さは STAGES
  settings: { sound: boolean; haptics: boolean; shake: boolean };
  clears: number; // 通算クリア数（広告の間隔用）
}

const KEY = 'pachinko-td.save';

export function fresh(): Save {
  return {
    v: 1,
    gold: 0,
    levels: { ...ZERO_LEVELS },
    balls: ['yarn'],
    loadout: ['yarn', 'yarn', 'yarn'],
    stars: new Array(50).fill(0),
    settings: { sound: true, haptics: true, shake: true },
    clears: 0,
  };
}

export async function load(): Promise<Save> {
  try {
    const raw = isNativeApp ? (await Preferences.get({ key: KEY })).value : localStorage.getItem(KEY);
    if (!raw) return fresh();
    const o = JSON.parse(raw) as Partial<Save> | null;
    if (!o || o.v !== 1) return fresh();
    const f = fresh();
    return { ...f, ...o, levels: { ...f.levels, ...o.levels }, settings: { ...f.settings, ...o.settings } } as Save;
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
