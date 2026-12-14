import { useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { Save } from '../core/save';
import type { BallKind } from '../core/sim';
import { BALL_INFO, BALL_ORDER } from '../core/stages';
import { UPS, cost, type UpDef } from '../core/upgrades';
import { haptic, sfx } from './audio';
import { fmt, useCount } from './count';

interface Props {
  save: Save;
  update: (fn: (s: Save) => Save) => void;
  onBack: () => void;
}

function Preview({ save }: { save: Save }) {
  const l = save.levels;
  const n = 1 + l.multi;
  const band = 3 + l.speed * 0.5;
  const glow = l.power / 18;
  return (
    <svg viewBox="0 0 320 150" className="preview" aria-hidden>
      <defs>
        <radialGradient id="gl" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f6c94c" stopOpacity={0.35 + glow * 0.5} />
          <stop offset="100%" stopColor="#f6c94c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="76" r={46 + glow * 26} fill="url(#gl)" />
      <line x1="160" y1="140" x2="160" y2="104" stroke="#4a3228" strokeWidth="15" strokeLinecap="round" />
      <line x1="160" y1="108" x2="128" y2="84" stroke="#4a3228" strokeWidth="13" strokeLinecap="round" />
      <line x1="160" y1="108" x2="192" y2="84" stroke="#4a3228" strokeWidth="13" strokeLinecap="round" />
      <line x1="160" y1="140" x2="160" y2="104" stroke="#a8723d" strokeWidth="11" strokeLinecap="round" />
      <line x1="160" y1="108" x2="128" y2="84" stroke="#a8723d" strokeWidth="9" strokeLinecap="round" />
      <line x1="160" y1="108" x2="192" y2="84" stroke="#a8723d" strokeWidth="9" strokeLinecap="round" />
      <line x1="128" y1="84" x2="160" y2="124" stroke="#c8553d" strokeWidth={band} strokeLinecap="round" />
      <line x1="192" y1="84" x2="160" y2="124" stroke="#c8553d" strokeWidth={band} strokeLinecap="round" />
      <ellipse cx="160" cy="125" rx="13" ry="9" fill="#8a5a32" stroke="#4a3228" strokeWidth="2" />
      {Array.from({ length: n }, (_, i) => {
        const a = ((i - (n - 1) / 2) * 12 * Math.PI) / 180;
        const d = 44 + l.speed * 2;
        return (
          <g key={i}>
            <line x1="160" y1="118" x2={160 + Math.sin(a) * d} y2={118 - Math.cos(a) * d} stroke="#4a3228" strokeOpacity="0.7" strokeDasharray="2 7" strokeWidth="3" strokeLinecap="round" />
            <circle cx="160" cy="117" r="8" fill="#f59aae" stroke="#4a3228" strokeWidth="2" />
          </g>
        );
      })}
    </svg>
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
      <div className="card-main">
        <div className="card-name">
          {def.name} <small>{def.desc}</small>
        </div>
        <div className="pips">
          {Array.from({ length: def.max }, (_, i) => (
            <i key={i} className={i < lv ? 'on' : ''} />
          ))}
        </div>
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
      <button className={'buy' + (can ? '' : ' off')} disabled={maxed} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}>
        {maxed ? 'MAX' : can ? <>¥{fmt(c)}</> : <>あと¥{fmt(c - save.gold)}</>}
      </button>
    </motion.div>
  );
}

export function Upgrade({ save, update, onBack }: Props) {
  const gold = useCount(save.gold, 500);
  const [slot, setSlot] = useState(0);
  const assign = (k: BallKind) => {
    if (!save.balls.includes(k)) return;
    sfx.click();
    update((s) => {
      const lo = s.loadout.slice();
      lo[slot] = k;
      return { ...s, loadout: lo };
    });
    setSlot((slot + 1) % 3);
  };
  const buyBall = (k: BallKind) => {
    const p = BALL_INFO[k].price;
    if (save.gold < p) return sfx.denied();
    sfx.buy();
    haptic('success');
    update((s) => ({ ...s, gold: s.gold - p, balls: [...s.balls, k] }));
  };
  return (
    <motion.div className="screen upgrade" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, pointerEvents: 'none' }}>
      <div className="bar">
        <button className="icon-btn" onClick={onBack} aria-label="もどる">
          ‹
        </button>
        <h2>パチンコをきたえる</h2>
        <div className="gold">
          <span className="coin" />
          {fmt(gold)}
        </div>
      </div>
      <div className="scroll">
        <Preview save={save} />
        <h3>戦闘にもっていく玉（3つ・戦闘中にタップで切りかえ）</h3>
        <div className="slots">
          {save.loadout.map((k, i) => (
            <button key={i} className={'slot' + (i === slot ? ' on' : '')} onClick={() => setSlot(i)}>
              <i style={{ background: BALL_INFO[k].color }} />
              <span>{BALL_INFO[k].name}</span>
            </button>
          ))}
        </div>
        <div className="balls">
          {BALL_ORDER.map((k) => {
            const own = save.balls.includes(k);
            const info = BALL_INFO[k];
            return (
              <button key={k} className={'ball' + (own ? '' : ' locked')} onClick={() => (own ? assign(k) : buyBall(k))}>
                <i style={{ background: info.color }} />
                <b>{info.name}</b>
                <small>{info.desc}</small>
                <em>{own ? 'えらぶ' : `¥${fmt(info.price)}`}</em>
              </button>
            );
          })}
        </div>
        <h3>つよさ</h3>
        {UPS.map((d) => (
          <Card key={d.key} def={d} save={save} update={update} />
        ))}
        <p className="note">お金がたりないときは、クリアしたステージをもう一度あそぶとかせげます（はんがく）。</p>
      </div>
    </motion.div>
  );
}
