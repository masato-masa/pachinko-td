import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { BallKind, StageDef, Stats } from '../core/sim';
import { WORLD_NAMES } from '../core/stages';
import { Battle, type BattleResult, type Hud } from './battle';
import { sfx } from './audio';
import { Art } from './ArtImg';

interface Props {
  stage: StageDef;
  stats: Stats;
  loadout: BallKind[];
  onEnd: (r: BattleResult) => void;
  onQuit: () => void;
}

export function BattleScreen({ stage, stats, loadout, onEnd, onQuit }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const goldEl = useRef<HTMLSpanElement>(null);
  const battle = useRef<Battle | null>(null);
  const [hud, setHud] = useState<Hud>({ kills: 0, total: stage.spawns.length, cleared: 0, waves: stage.spawns.length, baseHp: stats.baseHp, baseMax: stats.baseHp, boss: null });
  const [paused, setPaused] = useState(false);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const b = new Battle({
      host: el,
      stage,
      stats,
      loadout,
      goldEl: goldEl.current,
      onHud: setHud,
      onEnd: (r) => endRef.current(r),
    });
    battle.current = b;
    void b.init();
    return () => {
      b.destroy();
      battle.current = null;
    };
    // 戦闘中は設定を変えない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // アプリを裏に回した・画面を消したときは自動で一時停止する（戻ったら敵が進んでいた、を防ぐ）
  useEffect(() => {
    const onVis = () => {
      if (!document.hidden || battle.current?.s.done) return;
      setPaused(true);
      battle.current?.setPaused(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const pause = (p: boolean) => {
    sfx.click();
    setPaused(p);
    battle.current?.setPaused(p);
  };

  // 進み具合: たおした敵だけでなく、おうちに入った敵も「片づいた」と数える（入られるとバーが止まったままになっていた）。
  // 分裂やボスが出す子は数えない（子が出るたびにバーが戻っていた）
  const pct = hud.waves ? Math.min(100, (hud.cleared / hud.waves) * 100) : 0;

  return (
    <motion.div className="screen battle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} transition={{ duration: 0.25 }}>
      <div className="field" ref={host} />
      <div className="hud-top">
        <button className="icon-btn" onClick={() => pause(true)} aria-label="一時停止">
          <Art n="pause" />
        </button>
        <div className="wave">
          <div className="wave-name">
            {WORLD_NAMES[stage.world]} {stage.no}
            {stage.boss ? ' ★ボス' : ''}
          </div>
          <div className="wave-bar">
            <i style={{ width: pct + '%' }} />
          </div>
        </div>
        <div className="gold">
          <Art n="coin" className="coin" />
          <span ref={goldEl}>0</span>
        </div>
      </div>
      {hud.boss && (
        <div className="boss-bar" aria-label="ボスの体力">
          <span>ボス</span>
          <div className="boss-gauge">
            <i style={{ width: Math.max(0, (hud.boss.hp / hud.boss.max) * 100) + '%' }} />
          </div>
        </div>
      )}
      {paused && (
        <div className="overlay">
          <motion.div className="sheet" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
            <h2>いちじていし</h2>
            <button className="btn big" onClick={() => pause(false)}>
              つづける
            </button>
            <button className="btn ghost" onClick={onQuit}>
              やめる
            </button>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
