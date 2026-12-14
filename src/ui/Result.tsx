import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { rewardedAvailable, showRewarded } from '../native/ads';
import { haptic, sfx } from './audio';
import { fmt, useCount } from './count';
import { Art } from './ArtImg';

export interface ResultData {
  win: boolean;
  stars: number;
  gold: number;
  killed: number;
  total: number;
  first: boolean;
}

interface Props {
  data: ResultData;
  gold: number;
  hasNext: boolean;
  onDouble: (extra: number) => void;
  onNext: () => void;
  onRetry: () => void;
  onUpgrade: () => void;
  onStages: () => void;
}

export function Result({ data, gold, hasNext, onDouble, onNext, onRetry, onUpgrade, onStages }: Props) {
  const [started, setStarted] = useState(false);
  const [doubled, setDoubled] = useState(false);
  const [busy, setBusy] = useState(false);
  const shown = useCount(started ? data.gold : 0, 900, true);
  const [starsOn, setStarsOn] = useState(0);
  const total = useCount(gold, 500);

  useEffect(() => {
    const t = window.setTimeout(() => setStarted(true), 400);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!data.win) return;
    const ts = [1, 2, 3].filter((n) => n <= data.stars).map((n) =>
      window.setTimeout(() => {
        setStarsOn(n);
        sfx.coin(n * 2);
        haptic('medium');
      }, 900 + n * 380),
    );
    return () => ts.forEach(window.clearTimeout);
  }, [data.win, data.stars]);

  const double = async () => {
    if (busy || doubled) return;
    setBusy(true);
    const ok = await showRewarded();
    setBusy(false);
    if (ok) {
      setDoubled(true);
      onDouble(data.gold);
      sfx.buy();
      haptic('success');
    }
  };

  return (
    <motion.div className="screen result" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }}>
      <motion.h1 initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 14 }} className={data.win ? 'win' : 'lose'}>
        {data.win ? 'クリア！' : 'まけちゃった…'}
      </motion.h1>
      {data.win && (
        <div className="big-stars">
          {[1, 2, 3].map((n) => (
            <motion.span key={n} className={n <= starsOn ? 'on' : ''} animate={n <= starsOn ? { scale: [2.2, 1], rotate: [-30, 0] } : { scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 13 }}>
              <Art n="star" />
            </motion.span>
          ))}
        </div>
      )}
      <div className="stat">たおした {data.killed} / {data.total}</div>
      <div className="gain">
        <Art n="coin" className="coin" /> +{fmt(shown)}
        {!data.win && <small>（まけても 3わり）</small>}
        {data.win && !data.first && <small>（クリアずみは はんがく）</small>}
        {doubled && <small className="x2">×2！</small>}
      </div>
      <div className="have">もちお金 {fmt(total)}</div>
      {/* 主ボタンは 1 つだけ。ほかは同じ大きさの控えめなボタンを横に並べる（Apple の指針: 目立つボタンは 1〜2 個） */}
      <div className="actions">
        {rewardedAvailable && !doubled && data.gold > 0 && (
          <motion.button className="btn reward" whileTap={{ scale: 0.95 }} onClick={() => void double()} disabled={busy}>
            広告を見て ×2
          </motion.button>
        )}
        {data.win && hasNext ? (
          <motion.button className="btn big" whileTap={{ scale: 0.95 }} onClick={onNext}>
            つぎへ
          </motion.button>
        ) : (
          <motion.button className="btn big" whileTap={{ scale: 0.95 }} onClick={data.win ? onStages : onRetry}>
            {data.win ? 'ステージいちらん' : 'もういちど'}
          </motion.button>
        )}
        <div className="actions-row">
          {data.win && (
            <button className="btn ghost" onClick={onRetry}>
              もういちど
            </button>
          )}
          <button className="btn ghost" onClick={onUpgrade}>
            きたえる
          </button>
          {!(data.win && !hasNext) && (
            <button className="btn ghost" onClick={onStages}>
              いちらん
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}
