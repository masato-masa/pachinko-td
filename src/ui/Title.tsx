import { useState } from 'react';
import { motion } from 'motion/react';
import type { Save } from '../core/save';
import { BANNER_H } from '../native/ads';
import { isNativeApp } from '../native/platform';
import { HelpSheet, SettingsSheet } from './Sheets';
import { PER_WORLD, STAGES, WORLD_NAMES } from '../core/stages';
import { testMode } from '../core/testmode';
import { Art } from './ArtImg';

/** ゲーム棚（ブラウザ版のゲームの一覧）。棚のホーム画面アプリから開いたときも戻れるように置く。 */
const SHELF_URL = 'https://masato-masa.github.io/all-game/';

interface Props {
  save: Save;
  /** つづきから（いちばん先の開いている面へ、ワンタップで入る） */
  onResume: (idx: number) => void;
  onPlay: () => void;
  onUpgrade: () => void;
  onSettings: (p: Partial<Save['settings']>) => void;
}

export function Title({ save, onResume, onPlay, onUpgrade, onSettings }: Props) {
  const [sheet, setSheet] = useState<'none' | 'settings' | 'help' | 'test'>('none');
  const base = import.meta.env.BASE_URL;
  const total = save.stars.reduce((a, b) => a + b, 0);
  const firstOpen = save.stars.findIndex((s) => s === 0);
  const next = firstOpen < 0 ? STAGES - 1 : firstOpen;
  const started = save.stars.some((s) => s > 0);
  return (
    <motion.div className="screen title" style={{ paddingBottom: isNativeApp ? BANNER_H + 16 : 16, backgroundImage: `url(${base}art/bg0.jpg)` }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }}>
      {testMode && <div className="test-badge">テスト用モード（玉・ステージぜんぶ解放）</div>}
      {/* 右上: 遊び方と設定（ニャンドクと同じ並び。? が左、設定が右） */}
      <div className="title-top">
        <button className="round-btn" onClick={() => setSheet('help')} aria-label="あそびかた">
          ?
        </button>
        <button className="round-btn" onClick={() => setSheet('settings')} aria-label="せってい">
          <Art n="ic-gear" />
        </button>
      </div>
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
        <motion.button className="btn big" whileTap={{ scale: 0.95 }} onClick={() => onResume(next)}>
          {started ? 'つづきから' : 'はじめる'}
          <small className="resume-sub">
            {WORLD_NAMES[Math.floor(next / PER_WORLD)]} {(next % PER_WORLD) + 1}
          </small>
        </motion.button>
        <motion.button className="btn" whileTap={{ scale: 0.95 }} onClick={onPlay}>
          ステージをえらぶ
          {total > 0 && (
            <small className="stars-sub">
              <Art n="star" className="st-inline" />
              {total}
            </small>
          )}
        </motion.button>
        <motion.button className="btn" whileTap={{ scale: 0.95 }} onClick={onUpgrade}>
          パチンコをきたえる
        </motion.button>
        {!isNativeApp && (
          // ブラウザ版だけ：ゲーム棚へ戻る・テスト用メニュー（iPhone アプリには出さない）
          <div className="title-sub">
            <a className="btn test-btn shelf-btn" href={SHELF_URL}>
              ← ゲーム棚へ
            </a>
            <button className="btn test-btn" onClick={() => setSheet('test')}>
              テスト用
            </button>
          </div>
        )}
      </div>
      {sheet === 'help' && <HelpSheet onClose={() => setSheet('none')} />}
      {sheet === 'settings' && <SettingsSheet save={save} onSettings={onSettings} onClose={() => setSheet('none')} />}
      {sheet === 'test' && (
        <div className="overlay" onClick={() => setSheet('none')}>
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
            <button className="btn ghost" onClick={() => setSheet('none')}>
              とじる
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
