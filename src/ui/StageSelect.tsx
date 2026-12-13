import { useState } from 'react';
import { motion } from 'motion/react';
import type { Save } from '../core/save';
import { PER_WORLD, WORLDS, WORLD_NAMES } from '../core/stages';
import { testMode } from '../core/testmode';
import { Art } from './ArtImg';

interface Props {
  save: Save;
  onBack: () => void;
  onUpgrade: () => void;
  onPick: (idx: number) => void;
}

export function StageSelect({ save, onBack, onUpgrade, onPick }: Props) {
  const cleared = save.stars.findIndex((s) => s === 0);
  const next = testMode || cleared < 0 ? 49 : cleared; // いちばん先の開いている面（テスト用モードは全部）
  const [w, setW] = useState(Math.floor(next / PER_WORLD));
  return (
    <motion.div className="screen stages" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30, pointerEvents: 'none' }}>
      <div className="bar">
        <button className="icon-btn" onClick={onBack} aria-label="もどる">
          <Art n="back" />
        </button>
        <h2>{WORLD_NAMES[w]}</h2>
        <div className="gold">
          <Art n="coin" className="coin" />
          {save.gold}
        </div>
      </div>
      <div className="tabs">
        {Array.from({ length: WORLDS }, (_, i) => {
          const open = i * PER_WORLD <= next;
          return (
            <button key={i} className={'tab' + (i === w ? ' on' : '')} disabled={!open} onClick={() => setW(i)}>
              {open ? i + 1 : <Art n="lock" className="lock-ic" />}
            </button>
          );
        })}
      </div>
      <div className="grid">
        {Array.from({ length: PER_WORLD }, (_, k) => {
          const idx = w * PER_WORLD + k;
          const open = idx <= next;
          const st = save.stars[idx];
          return (
            <motion.button key={idx} className={'cell' + (open ? '' : ' lock') + (idx === next ? ' now' : '') + (k === PER_WORLD - 1 ? ' boss' : '')} disabled={!open} whileTap={{ scale: 0.92 }} onClick={() => onPick(idx)}>
              <b>{k === PER_WORLD - 1 ? <Art n="star" className="boss-ic" /> : k + 1}</b>
              <span className="stars">{open ? [1, 2, 3].map((n) => <Art key={n} n="star" className={st >= n ? 'st on' : 'st'} />) : <Art n="lock" className="st lock-ic" />}</span>
            </motion.button>
          );
        })}
      </div>
      <button className="btn" onClick={onUpgrade}>
        パチンコをきたえる
      </button>
    </motion.div>
  );
}
