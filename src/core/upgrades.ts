import type { Stats } from './sim';

export type UpKey = 'power' | 'speed' | 'reload' | 'multi' | 'aim' | 'baseHp' | 'gold';

export interface UpDef {
  key: UpKey;
  name: string;
  desc: string;
  max: number;
  base: number; // 最初の費用
  grow: number; // 段階ごとの費用の倍率
  /** この段階からは費用の伸びをゆるくする（100 面まで強化が追いつくように） */
  soft?: { from: number; grow: number };
  fmt: (lv: number) => string;
}

const pow = (b: number, e: number) => Math.pow(b, e);

export const POWER = (lv: number) => Math.round(6 * pow(1.2, lv));
export const SPEED = (lv: number) => 640 + 28 * lv;
export const RELOAD = (lv: number) => +(0.62 * pow(0.92, lv)).toFixed(2);

export const UPS: UpDef[] = [
  { key: 'power', name: 'ちから', desc: '玉のダメージ', max: 40, base: 30, grow: 1.5, soft: { from: 10, grow: 1.3 }, fmt: (l) => String(POWER(l)) },
  { key: 'speed', name: 'ゴムの強さ', desc: '玉の速さ', max: 10, base: 40, grow: 1.62, fmt: (l) => String(SPEED(l)) },
  { key: 'reload', name: 'そうてん', desc: '次の玉までの秒', max: 10, base: 60, grow: 1.62, fmt: (l) => RELOAD(l) + '秒' },
  { key: 'multi', name: '玉の数', desc: '1 回に出る玉', max: 3, base: 500, grow: 4, fmt: (l) => String(1 + l) + '個' },
  { key: 'aim', name: 'ねらい線', desc: '予測線がのびる', max: 3, base: 150, grow: 2.6, fmt: (l) => ['みじかい', '1 回', '2 回', '3 回'][l] },
  { key: 'baseHp', name: 'おうちの丈夫さ', desc: '耐久', max: 15, base: 50, grow: 1.55, fmt: (l) => String(10 + 3 * l) },
  { key: 'gold', name: 'かねまわり', desc: 'お金の増え方', max: 15, base: 120, grow: 1.7, fmt: (l) => '×' + (1 + 0.12 * l).toFixed(2) },
];

export type Levels = Record<UpKey, number>;
export const ZERO_LEVELS: Levels = { power: 0, speed: 0, reload: 0, multi: 0, aim: 0, baseHp: 0, gold: 0 };

export function cost(def: UpDef, lv: number): number {
  if (def.soft && lv > def.soft.from) return Math.round(def.base * pow(def.grow, def.soft.from) * pow(def.soft.grow, lv - def.soft.from));
  return Math.round(def.base * pow(def.grow, lv));
}

export function statsOf(l: Levels): Stats {
  return {
    power: POWER(l.power),
    speed: SPEED(l.speed),
    reload: RELOAD(l.reload),
    multi: 1 + l.multi,
    baseHp: 10 + 3 * l.baseHp,
    gold: 1 + 0.12 * l.gold,
    aim: l.aim,
  };
}
