import { useState } from 'react';
import { motion } from 'motion/react';
import type { Save } from '../core/save';
import { BANNER_H } from '../native/ads';
import { isNativeApp } from '../native/platform';
import { openPrivacy } from './privacy';
import { testMode } from '../core/testmode';
import { Art } from './ArtImg';

/** ゲーム棚（ブラウザ版のゲームの一覧）。棚のホーム画面アプリから開いたときも戻れるように置く。 */
const SHELF_URL = 'https://masato-masa.github.io/all-game/';

interface Props {
  save: Save;
  onPlay: () => void;
  onUpgrade: () => void;
  onSettings: (p: Partial<Save['settings']>) => void;
}

export function Title({ save, onPlay, onUpgrade, onSettings }: Props) {
  const [sheet, setSheet] = useState(false);
  const [testSheet, setTestSheet] = useState(false);
  const base = import.meta.env.BASE_URL;
  const total = save.stars.filter((s) => s > 0).length;
  return (
    <motion.div className="screen title" style={{ paddingBottom: isNativeApp ? BANNER_H + 16 : 16, backgroundImage: `url(${base}art/bg0.jpg)` }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }}>
      {testMode && <div className="test-badge">テスト用モード（玉・ステージぜんぶ解放）</div>}
      <div className="title-logo">
        <motion.img src={`${import.meta.env.BASE_URL}cats/normal.png`} alt="" className="title-cat" animate={{ y: [0, -8, 0] }} transition={{ repeat: Infinity, duration: 2.4, ease: 'easeInOut' }} />
        <h1>
          にゃんだま
          <br />
          ディフェンス
        </h1>
        <p className="sub">ゴムをひいて、はなして、おうちをまもれ</p>
      </div>
      <div className="title-menu">
        <motion.button className="btn big" whileTap={{ scale: 0.95 }} onClick={onPlay}>
          あそぶ {total > 0 && (
            <small>
              <Art n="star" className="st-inline" />
              {save.stars.reduce((a, b) => a + b, 0)}
            </small>
          )}
        </motion.button>
        <motion.button className="btn" whileTap={{ scale: 0.95 }} onClick={onUpgrade}>
          パチンコをきたえる
        </motion.button>
        <button className="btn ghost" onClick={() => setSheet(true)}>
          せってい
        </button>
        {!isNativeApp && (
          // ブラウザ版だけ：ゲーム棚へ戻る・テスト用メニュー（iPhone アプリには出さない）
          <div className="title-sub">
            <a className="btn test-btn shelf-btn" href={SHELF_URL}>
              ← ゲーム棚へ
            </a>
            <button className="btn test-btn" onClick={() => setTestSheet(true)}>
              テスト用
            </button>
          </div>
        )}
      </div>
      {testSheet && (
        <div className="overlay" onClick={() => setTestSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>テスト用</h2>
            {testMode ? (
              <button className="btn" onClick={() => location.assign(base)}>
                ふつうのモードにもどる
              </button>
            ) : (
              <button className="btn" onClick={() => location.assign(`${base}?test`)}>
                テスト用モード（ぜんぶ解放）
              </button>
            )}
            {/* Game Studios の作り方で作り直した別ゲーム（public/studio/） */}
            <button className="btn studio-btn" onClick={() => location.assign(`${base}studio/`)}>
              スタジオ版をためす
            </button>
            <button className="btn ghost" onClick={() => setTestSheet(false)}>
              とじる
            </button>
          </div>
        </div>
      )}
      {sheet && (
        <div className="overlay" onClick={() => setSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>せってい</h2>
            {(
              [
                ['sound', 'おと'],
                ['bgm', 'BGM'],
                ['haptics', 'しんどう（アプリのみ）'],
                ['shake', '画面のゆれ'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="row">
                <span>{label}</span>
                <input type="checkbox" checked={save.settings[k]} onChange={(e) => onSettings({ [k]: e.target.checked })} />
              </label>
            ))}
            <button className="btn ghost" onClick={() => void openPrivacy()}>
              広告とプライバシーの設定
            </button>
            <button className="btn" onClick={() => setSheet(false)}>
              とじる
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
