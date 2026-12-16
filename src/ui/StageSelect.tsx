import { useLayoutEffect, useRef } from 'react';
import { motion } from 'motion/react';
import type { Save } from '../core/save';
import { PER_WORLD, STAGES, WORLDS, WORLD_NAMES } from '../core/stages';
import { testMode } from '../core/testmode';
import { Art } from './ArtImg';

interface Props {
  save: Save;
  onBack: () => void;
  onUpgrade: () => void;
  onPick: (idx: number) => void;
}

/**
 * 面えらび。縦に並んだリストで、いちばん下が 1 面、上にのぼるほど先の面。
 * （画面のスクロールは入れない約束だが、ここだけはユーザーの希望で縦スクロールにしている）
 * 開いたときは、いま遊ぶ面が真ん中に来る。ワールド名は、見えている間その上に貼りつく。
 */
export function StageSelect({ save, onBack, onUpgrade, onPick }: Props) {
  const cleared = save.stars.findIndex((s) => s === 0);
  const next = testMode || cleared < 0 ? STAGES - 1 : cleared; // いちばん先の開いている面（テスト用モードは全部）
  const nowRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = nowRef.current;
    const list = listRef.current;
    if (!el || !list) return;
    list.scrollTop = el.offsetTop - list.clientHeight / 2 + el.offsetHeight / 2;
  }, []);
  const worlds = Array.from({ length: WORLDS }, (_, i) => WORLDS - 1 - i); // 上から 10 → 1
  return (
    <motion.div className="screen stages" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30, pointerEvents: 'none' }}>
      <div className="bar">
        <button className="icon-btn" onClick={onBack} aria-label="もどる">
          <Art n="back" />
        </button>
        <h2>ステージ</h2>
        <div className="gold">
          <Art n="coin" className="coin" />
          {save.gold}
        </div>
      </div>
      <div className="slist" ref={listRef}>
        {worlds.map((w) => {
          const wOpen = w * PER_WORLD <= next;
          return (
            <section key={w} className={'sworld' + (wOpen ? '' : ' lock')}>
              <h3 className="sw-name">
                <span className="sw-no">{w + 1}</span>
                {WORLD_NAMES[w]}
              </h3>
              {Array.from({ length: PER_WORLD }, (_, j) => {
                const k = PER_WORLD - 1 - j; // 上から ボス → 1
                const idx = w * PER_WORLD + k;
                const open = idx <= next;
                const boss = k === PER_WORLD - 1;
                const st = save.stars[idx] ?? 0;
                return (
                  <motion.button
                    key={idx}
                    ref={idx === next ? nowRef : undefined}
                    className={'srow' + (open ? '' : ' lock') + (idx === next ? ' now' : '') + (boss ? ' boss' : '') + (k % 2 ? ' odd' : '')}
                    disabled={!open}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onPick(idx)}
                  >
                    <b className="sr-no">{idx + 1}</b>
                    <span className="sr-name">{boss ? <>ボス <Art n="star" className="boss-ic" /></> : `${w + 1}-${k + 1}`}</span>
                    <span className="stars">{open ? [1, 2, 3].map((n) => <Art key={n} n="star" className={st >= n ? 'st on' : 'st'} />) : <Art n="lock" className="st lock-ic" />}</span>
                  </motion.button>
                );
              })}
            </section>
          );
        })}
      </div>
      <button className="btn" onClick={onUpgrade}>
        パチンコをきたえる
      </button>
    </motion.div>
  );
}
