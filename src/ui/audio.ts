// 効果音（WebAudio で合成。音声ファイルを持たない）と触覚。
// ?mute を付けて開くと一切鳴らさない（開発中は必ず ?mute。音は数値で確かめる）。
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNativeApp } from '../native/platform';

const forceMute = typeof location !== 'undefined' && new URLSearchParams(location.search).has('mute');

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let creak: { o: OscillatorNode; g: GainNode } | null = null;
export const prefs = { sound: true, haptics: true, shake: true };

function ac(): AudioContext | null {
  if (forceMute || !prefs.sound) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** 最初のタップで呼ぶ（iOS は操作の中でしか音を解除できない）。 */
export function unlockAudio(): void {
  const c = ac();
  if (!c) return;
  // 消音スイッチの影響を避けるための無音の再生（Web 版 Safari 向け。アプリでは不要だが害は無い）
  try {
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch {
    /* 無視 */
  }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol: number, hp = 800): void {
  const c = ac();
  if (!c || !master) return;
  const n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(master);
  s.start();
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // ペンタトニック。連続ヒットで上がる

export const sfx = {
  /** 引いている間のきしみ。p は 0〜1。引き始めで開始、離す・取り消しで止める */
  pull(p: number): void {
    const c = ac();
    if (!c || !master) return;
    if (!creak) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sawtooth';
      g.gain.value = 0;
      o.connect(g).connect(master);
      o.start();
      creak = { o, g };
    }
    creak.o.frequency.setTargetAtTime(110 + p * 260, c.currentTime, 0.03);
    creak.g.gain.setTargetAtTime(p > 0.04 ? 0.02 + p * 0.03 : 0, c.currentTime, 0.04);
  },
  pullStop(): void {
    if (creak && ctx) {
      creak.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    }
  },
  max(): void {
    tone(880, 0.09, 'triangle', 0.12);
    tone(1320, 0.12, 'triangle', 0.08, undefined, 0.04);
  },
  cancel(): void {
    tone(260, 0.1, 'sine', 0.08, 160);
  },
  release(p: number): void {
    tone(520 + p * 200, 0.14, 'triangle', 0.16, 150);
    noise(0.07, 0.1, 1500);
  },
  hit(combo: number): void {
    const f = 330 * Math.pow(2, SCALE[Math.min(SCALE.length - 1, Math.max(0, combo - 1))] / 12);
    tone(f, 0.12, 'triangle', 0.16);
    tone(f * 2, 0.06, 'sine', 0.05);
  },
  shield(): void {
    tone(180, 0.08, 'square', 0.07, 120);
  },
  wall(): void {
    tone(210, 0.05, 'sine', 0.05, 160);
  },
  kill(big: boolean): void {
    tone(big ? 130 : 200, 0.2, 'sine', 0.2, 60);
    noise(big ? 0.2 : 0.1, big ? 0.18 : 0.1, 600);
  },
  coin(n: number): void {
    const f = 988 * Math.pow(2, SCALE[Math.min(SCALE.length - 1, n)] / 12);
    tone(f, 0.1, 'square', 0.04);
    tone(f * 1.5, 0.12, 'square', 0.025, undefined, 0.05);
  },
  boom(): void {
    noise(0.3, 0.22, 200);
    tone(90, 0.3, 'sine', 0.25, 40);
  },
  leak(): void {
    tone(140, 0.3, 'sawtooth', 0.18, 60);
  },
  win(): void {
    [0, 4, 7, 12, 16].forEach((s, i) => tone(523 * Math.pow(2, s / 12), 0.35, 'triangle', 0.14, undefined, i * 0.1));
  },
  lose(): void {
    [7, 3, 0, -5].forEach((s, i) => tone(392 * Math.pow(2, s / 12), 0.4, 'sine', 0.14, undefined, i * 0.16));
  },
  buy(): void {
    tone(660, 0.08, 'square', 0.07);
    tone(990, 0.12, 'square', 0.06, undefined, 0.06);
  },
  tick(): void {
    tone(1500, 0.02, 'square', 0.03);
  },
  click(): void {
    tone(520, 0.05, 'triangle', 0.08);
  },
  denied(): void {
    tone(150, 0.12, 'square', 0.06);
  },
};

let lastHap = 0;
export function haptic(kind: 'light' | 'medium' | 'heavy' | 'success' | 'tick'): void {
  if (!isNativeApp || !prefs.haptics) return;
  const now = performance.now();
  if (kind !== 'success' && now - lastHap < 55) return; // 間引き
  lastHap = now;
  try {
    if (kind === 'success') void Haptics.notification({ type: NotificationType.Success });
    else if (kind === 'tick') void Haptics.selectionChanged();
    else
      void Haptics.impact({
        style: kind === 'heavy' ? ImpactStyle.Heavy : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light,
      });
  } catch {
    /* 触覚が使えなくても遊びは続く */
  }
}
