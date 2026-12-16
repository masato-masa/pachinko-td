import { useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { Save } from '../core/save';
import type { BallKind } from '../core/sim';
import { BALL_INFO, BALL_ORDER } from '../core/stages';
import { UPS, cost, type UpDef } from '../core/upgrades';
import { haptic, sfx } from './audio';
import { fmt, useCount } from './count';
import { Art } from './ArtImg';

const ICON: Record<string, string> = { power: 'paw', speed: 'ic-speed', reload: 'ic-reload', multi: 'ic-multi', aim: 'ic-aim', baseHp: 'house', gold: 'coin' };

interface Props {
  save: Save;
  update: (fn: (s: Save) => Save) => void;
  onBack: () => void;
}

function Preview({ save }: { save: Save }) {
  const l = save.levels;
  const n = 1 + l.multi;
  const glow = Math.min(1, l.power / 30);
  const kind = save.loadout[0] ?? 'yarn';
  return (
    <div className="preview" aria-hidden>
      <div className="pv-glow" style={{ opacity: 0.35 + glow * 0.5, transform: `scale(${1 + glow * 0.5})` }} />
      <Art n="sling" className="pv-sling" />
      <Art n="pouch" className="pv-pouch" />
      {Array.from({ length: n }, (_, i) => {
        // 玉の数がふえても同じ向きに縦に並んで飛ぶ（連射）
        return <Art key={i} n={kind} className="pv-ball" style={{ transform: `translate(-50%, 0) translateY(${-(34 + l.speed * 3) + i * 26}px)`, opacity: 1 - i * 0.18 }} />;
      })}
    </div>
  );
}

function Card({ def, save, update }: { def: UpDef; save: Save; update: Props['update'] }) {
  const lv = save.levels[def.key];
  const maxed = lv >= def.max;
  const c = maxed ? 0 : cost(def, lv);
  const can = !maxed && save.gold >= c;
  const [bump, setBump] = useState(0);
  const timer = useRef<number | null>(null);
  const hold = useRef(0);
  const saveRef = useRef(save);
  saveRef.current = save;

  const buy = (): boolean => {
    const s = saveRef.current;
    const l = s.levels[def.key];
    if (l >= def.max) return false;
    const cc = cost(def, l);
    if (s.gold < cc) {
      sfx.denied();
      return false;
    }
    update((x) => ({ ...x, gold: x.gold - cc, levels: { ...x.levels, [def.key]: x.levels[def.key] + 1 } }));
    saveRef.current = { ...s, gold: s.gold - cc, levels: { ...s.levels, [def.key]: l + 1 } };
    setBump((b) => b + 1);
    sfx.buy();
    haptic('light');
    return true;
  };
  const stop = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const start = () => {
    if (!buy()) return;
    hold.current = 0;
    const loop = () => {
      hold.current++;
      const delay = Math.max(60, 190 - hold.current * 12);
      timer.current = window.setTimeout(() => {
        if (buy()) loop();
        else stop();
      }, delay);
    };
    timer.current = window.setTimeout(loop, 420);
  };

  return (
    <motion.div className={'card' + (can ? ' can' : '')} layout>
      <Art n={ICON[def.key]} className="card-ic" />
      <div className="card-main">
        <div className="card-name">
          {def.name} <small>{def.desc}</small>
        </div>
        {def.max > 15 ? (
          <div className="pips meter" aria-label={`${lv} / ${def.max}`}>
            <i className="on" style={{ width: `${(lv / def.max) * 100}%` }} />
            <span>
              {lv}/{def.max}
            </span>
          </div>
        ) : (
          <div className="pips">
            {Array.from({ length: def.max }, (_, i) => (
              <i key={i} className={i < lv ? 'on' : ''} />
            ))}
          </div>
        )}
        <motion.div key={bump} className="delta" initial={{ scale: 1.25 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }}>
          {def.fmt(lv)}
          {!maxed && (
            <>
              {' '}
              <span className="arrow">→</span> <b>{def.fmt(lv + 1)}</b>
            </>
          )}
        </motion.div>
      </div>
      <button className={'buy' + (can ? '' : ' off')} data-sfx="off" disabled={maxed} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}>
        {maxed ? 'MAX' : can ? <>¥{fmt(c)}</> : <>あと¥{fmt(c - save.gold)}</>}
      </button>
    </motion.div>
  );
}

export function Upgrade({ save, update, onBack }: Props) {
  const gold = useCount(save.gold, 500);
  const [slot, setSlot] = useState(0);
  const [tab, setTab] = useState<'power' | 'balls'>('power');
  const assign = (k: BallKind) => {
    if (!save.balls.includes(k)) return;
    update((s) => {
      const lo = s.loadout.slice();
      // ほかのスロットに同じ玉があれば入れかえる（同じ玉が 2 つ並ぶと、戦闘ではスロットが減るだけになる）
      const j = lo.indexOf(k);
      if (j >= 0 && j !== slot) lo[j] = lo[slot];
      lo[slot] = k;
      return { ...s, loadout: lo };
    });
    setSlot((slot + 1) % 3);
  };
  const buyBall = (k: BallKind) => {
    const p = BALL_INFO[k].price;
    if (save.balls.includes(k)) return;
    if (save.gold < p) return sfx.denied();
    sfx.buy();
    haptic('success');
    // 買った玉はすぐ戦闘にもっていく（買っても「えらぶ」を押すまで使えず、買ったのに出ない、になっていた）。
    // 同じ玉が重なっているスロットがあればそこへ、なければ今えらんでいるスロットへ
    update((s) => {
      const lo = s.loadout.slice();
      const dup = lo.findIndex((x, i) => lo.indexOf(x) !== i);
      lo[dup >= 0 ? dup : slot] = k;
      return { ...s, gold: s.gold - p, balls: [...s.balls, k], loadout: lo };
    });
  };
  return (
    <motion.div className="screen upgrade" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, pointerEvents: 'none' }}>
      <div className="bar">
        <button className="icon-btn" onClick={onBack} aria-label="もどる">
          <Art n="back" />
        </button>
        <h2>パチンコをきたえる</h2>
        <div className="gold">
          <Art n="coin" className="coin" />
          {fmt(gold)}
        </div>
      </div>
      <div className="up-tabs">
        <button className={'up-tab' + (tab === 'power' ? ' on' : '')} onClick={() => setTab('power')}>
          つよさ
        </button>
        <button className={'up-tab' + (tab === 'balls' ? ' on' : '')} onClick={() => setTab('balls')}>
          玉
        </button>
      </div>
      {/* 画面はスクロールさせない。つよさ と 玉 を切りかえて、どちらも 1 画面に収める */}
      {tab === 'balls' ? (
        <div className="up-page up-balls">
          <Preview save={save} />
          <h3>戦闘にもっていく玉（戦闘中にタップで切りかえ）</h3>
          <div className="slots">
            {save.loadout.map((k, i) => {
              // 同じ玉が前のスロットにあれば、ここは空き（戦闘では 1 つにまとめる）。同じ絵が 3 つ並んで見えていた
              const empty = save.loadout.indexOf(k) !== i;
              return (
                <button key={i} className={'slot' + (i === slot ? ' on' : '') + (empty ? ' empty' : '')} onClick={() => setSlot(i)}>
                  {empty ? <span className="slot-empty">あき</span> : <Art n={k} className="ball-ic" />}
                  <span>{empty ? '玉をえらぶ' : BALL_INFO[k].name}</span>
                </button>
              );
            })}
          </div>
          <div className="balls">
            {BALL_ORDER.map((k) => {
              const own = save.balls.includes(k);
              const info = BALL_INFO[k];
              return (
                <button key={k} className={'ball' + (own ? '' : ' locked')} data-sfx={own ? undefined : 'off'} onClick={() => (own ? assign(k) : buyBall(k))}>
                  <Art n={k} className="ball-ic" />
                  <b>{info.name}</b>
                  <small>{info.desc}</small>
                  <em>{own ? 'えらぶ' : `¥${fmt(info.price)}`}</em>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="up-page up-power">
          {UPS.map((d) => (
            <Card key={d.key} def={d} save={save} update={update} />
          ))}
          <p className="note">お金がたりないときは、クリアしたステージをもう一度あそぶとかせげます（はんがく）。</p>
        </div>
      )}
    </motion.div>
  );
}
