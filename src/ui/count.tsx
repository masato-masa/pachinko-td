import { useEffect, useRef, useState } from 'react';
import { sfx } from './audio';

/** 数字が転がって目標値に近づく。変化の間は目盛りの音を鳴らす（tickSound）。 */
export function useCount(target: number, ms = 600, tickSound = false): number {
  const [v, setV] = useState(target);
  const from = useRef(target);
  const cur = useRef(target);
  useEffect(() => {
    const a = cur.current;
    if (a === target) return;
    from.current = a;
    const t0 = performance.now();
    let raf = 0;
    let lastTick = 0;
    const loop = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      cur.current = Math.round(from.current + (target - from.current) * e);
      setV(cur.current);
      if (tickSound && now - lastTick > 55 && k < 1) {
        lastTick = now;
        sfx.tick();
      }
      if (k < 1) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, tickSound]);
  return v;
}

/** 大きい数は日本語の単位で短くする。 */
export function fmt(n: number): string {
  if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '億';
  if (n >= 10000) return (n / 10000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '') + '万';
  return String(n);
}
