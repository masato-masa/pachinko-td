// 遊び方と設定のシート。タイトルと一時停止の両方から同じものを開く（ニャンドクの HelpSheet / SettingsSheet にならう）。
// 画面はスクロールさせないので、遊び方は 3 ページに分けて「つぎへ」で送る。
import { useState } from 'react';
import { motion } from 'motion/react';
import type { Save } from '../core/save';
import { isNativeApp } from '../native/platform';
import { openPrivacy } from './privacy';

const PAGES: { title: string; lines: string[] }[] = [
  {
    title: 'うちかた',
    lines: [
      '画面のどこからでも、指を下へ引いて、はなすと玉がとびます。',
      '引いた向きの反対へ、長く引くほど強くとびます。ねらいの線は出ません。',
      '玉は毎回すこしだけ向きがぶれます。感覚でねらって当ててください。',
      '一度にとばせる玉は 2 つまで。むやみにうつより、よくねらう方が強いです。',
    ],
  },
  {
    title: 'まもりかた',
    lines: [
      '敵は出てきて動き回り、おうちへ弾をうってきます。弾が届くと耐久がへり、0 で負けです。',
      '赤い輪が光った敵は、もうすぐ弾をうちます。その前にたおせば弾は来ません。',
      '敵の弾にも玉を当てると、うち落とせます。',
      'たおさずにいると敵はやがて帰りますが、次の敵がどんどん来て弾がふえます。',
    ],
  },
  {
    title: 'つよくなる',
    lines: [
      '敵はたいてい 1 発でたおれます。かたい敵やボスは何発かいります。',
      'かべではねてから当てると、お金が多く出ます。1 発で何体もたおしても多く出ます。',
      '「パチンコをきたえる」でお金を使って強くなれます。ちからが足りないと 2 発いることがあります。',
    ],
  },
];

/** 遊び方。3 ページを左右のボタンで送る。 */
export function HelpSheet({ onClose }: { onClose: () => void }) {
  const [p, setP] = useState(0);
  const page = PAGES[p];
  const last = p === PAGES.length - 1;
  return (
    <div className="overlay" onClick={onClose}>
      <motion.div className="sheet help" onClick={(e) => e.stopPropagation()} initial={{ scale: 0.9, y: 18 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 28 }}>
        <h2>あそびかた</h2>
        <div className="help-dots" aria-hidden>
          {PAGES.map((_, i) => (
            <i key={i} className={i === p ? 'on' : ''} />
          ))}
        </div>
        <motion.div key={p} className="help-page" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }}>
          <h3>
            {p + 1}. {page.title}
          </h3>
          <ul>
            {page.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </motion.div>
        <div className="help-nav">
          <button className="btn ghost" disabled={p === 0} onClick={() => setP(p - 1)}>
            まえへ
          </button>
          {last ? (
            <button className="btn" onClick={onClose}>
              とじる
            </button>
          ) : (
            <button className="btn" onClick={() => setP(p + 1)}>
              つぎへ
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}

const ROWS = [
  ['sound', '効果音'],
  ['bgm', 'BGM'],
  ['haptics', 'しんどう'],
  ['shake', '画面のゆれ'],
] as const;

/** 設定の入切の行。ブラウザのチェックボックスではなく、ニャンドクと同じ入切スイッチ。しんどうはアプリだけ。 */
export function SettingRows({ save, onSettings }: { save: Save; onSettings: (p: Partial<Save['settings']>) => void }) {
  return (
    <>
      {ROWS.filter(([k]) => k !== 'haptics' || isNativeApp).map(([k, label]) => (
        <div key={k} className="row">
          <span>{label}</span>
          <button type="button" role="switch" className="switch" aria-checked={save.settings[k]} aria-label={label} onClick={() => onSettings({ [k]: !save.settings[k] })} />
        </div>
      ))}
    </>
  );
}

/** 設定のシート（タイトルから）。 */
export function SettingsSheet({ save, onSettings, onClose }: { save: Save; onSettings: (p: Partial<Save['settings']>) => void; onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <motion.div className="sheet" onClick={(e) => e.stopPropagation()} initial={{ scale: 0.9, y: 18 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 28 }}>
        <h2>せってい</h2>
        <SettingRows save={save} onSettings={onSettings} />
        {/* 広告の同意の画面はアプリにしかない（ブラウザ版では押しても何も起きなかった） */}
        {isNativeApp && (
          <button className="btn ghost" onClick={() => void openPrivacy()}>
            広告とプライバシーの設定
          </button>
        )}
        <button className="btn" onClick={onClose}>
          とじる
        </button>
      </motion.div>
    </div>
  );
}
