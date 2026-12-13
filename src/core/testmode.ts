// テスト用モード。ブラウザ版で URL に ?test を付けたときだけ有効（iPhone アプリでは常に無効）。
// - 玉をぜんぶ持っている・全ステージが開いている・お金がたっぷり
// - 保存は本番とは別のキーに書くので、ふだんの遊びのデータは変わらない
import type { BallKind } from './sim';
import { isNativeApp } from '../native/platform';

export const testMode: boolean = !isNativeApp && typeof location !== 'undefined' && new URLSearchParams(location.search).has('test');

export const TEST_GOLD = 999999;
export const TEST_LOADOUT: BallKind[] = ['yarn', 'bell', 'bomb'];
