// 効果音・BGM と触覚。
//
// 音はすべて生成した音声ファイルを鳴らす（コードで音を合成しない）。
//  - 効果音: src/assets/sfx/*.wav … ニャンドクの ElevenLabs 製の録音をそのまま流用（cat / cross / conflict / win）。
//    1 つの録音を再生速度で高さを変えて、玉・敵・お金などの場面ごとに使い分ける。
//  - BGM: src/assets/bgm/main.mp3 … ニャンドクの Suno 製の曲「Lilting Garden Path」（2026-12-06 作成）を流用。
//    鳴らし方は shared-ui の bgm.ts（src/ui/shared/bgm.ts）。
// このゲーム専用の音（ゴムの伸び・はじく音・当たる音・爆発など）は、生成したら同じ場所に置いて差し替える。
// ?mute を付けて開くと一切鳴らさない（開発中は必ず ?mute）。
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNativeApp } from '../native/platform';
import { createBgm } from './shared/bgm';

const forceMute = typeof location !== 'undefined' && new URLSearchParams(location.search).has('mute');

export const prefs = { sound: true, bgm: true, haptics: true, shake: true };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function ac(): AudioContext | null {
  if (forceMute || typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0.6;
    // 重なったときの音割れと急な大音量を抑える
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.15;
    master.connect(comp).connect(ctx.destination);
    loadSamples(ctx);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// ---- 録音 ----

type SampleName = 'cat' | 'cross' | 'conflict' | 'win';
const sampleUrls = import.meta.glob('../assets/sfx/*.wav', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const buffers = new Map<SampleName, AudioBuffer>();
/** 録音はピーク 0.9 にそろえてあるので、役割に合わせて下げる。 */
const SAMPLE_GAIN: Record<SampleName, number> = { cat: 0.42, cross: 0.24, conflict: 0.24, win: 0.7 };

function loadSamples(c: AudioContext): void {
  for (const [path, url] of Object.entries(sampleUrls)) {
    const m = /\/(\w+)\.wav$/.exec(path);
    if (!m) continue;
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((d) => c.decodeAudioData(d))
      .then((buf) => buffers.set(m[1] as SampleName, buf))
      .catch(() => {
        /* 読めなければその音だけ鳴らない */
      });
  }
}

const lastAt = new Map<string, number>();
const MIN_GAP_MS = 40;

/**
 * 録音を鳴らす。rate は再生速度（音の高さ）、key は間引きの単位（同じ key は 40ms 以内に重ねない）。
 * 当たりが連続しても音が濁らないように、同じ場面の音は間引く。
 */
function play(name: SampleName, rate = 1, gainScale = 1, delay = 0, key: string = name): void {
  if (!prefs.sound) return;
  const c = ac();
  if (!c || !master) return;
  const buf = buffers.get(name);
  if (!buf) return;
  const now = performance.now();
  if (delay === 0) {
    if (now - (lastAt.get(key) ?? -1e9) < MIN_GAP_MS) return;
    lastAt.set(key, now);
  }
  const s = c.createBufferSource();
  s.buffer = buf;
  s.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.value = SAMPLE_GAIN[name] * gainScale;
  s.connect(g).connect(master);
  s.start(c.currentTime + delay);
}

/** 半音 n 個ぶん高くする再生速度。 */
const semis = (n: number): number => Math.pow(2, n / 12);
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // ペンタトニック。連続ヒットで上がる
const ladder = (i: number): number => SCALE[Math.min(SCALE.length - 1, Math.max(0, i))];

// ---- BGM ----

const bgmUrl = Object.values(
  import.meta.glob('../assets/bgm/main.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>,
)[0];
const bgm = createBgm({ url: bgmUrl, on: false, native: isNativeApp });

/** 設定（おと・BGM）を反映する。セーブを読んだとき・設定を変えたときに呼ぶ。 */
export function applySoundPrefs(): void {
  bgm.setOn(!forceMute && prefs.sound && prefs.bgm);
}

/**
 * ユーザー操作の中で呼ぶ。iOS Safari はタッチの pointerdown を「操作」と数えないので、
 * touchend / pointerup / click / keydown で呼ぶこと（App.tsx）。
 */
export function unlockAudio(): void {
  if (forceMute || !prefs.sound) return;
  ac();
  bgm.start();
}

// ---- 効果音 ----

let pullStep = -1;

export const sfx = {
  /** 引いている間。p は 0〜1。4 段階で少しずつ高くなる「きゅっ」で、ゴムが伸びる手ごたえを出す */
  pull(p: number): void {
    if (p < 0.08) {
      pullStep = -1;
      return;
    }
    const step = Math.min(3, Math.floor(p * 4));
    if (step <= pullStep) return;
    pullStep = step;
    play('cross', semis(step * 3 - 2), 0.7, 0, 'pull');
  },
  pullStop(): void {
    pullStep = -1;
  },
  max(): void {
    play('cat', semis(12), 0.55, 0, 'max');
  },
  cancel(): void {
    play('cross', semis(-6), 0.7, 0, 'cancel');
  },
  release(p: number): void {
    play('cat', semis(-8 + p * 5), 0.9, 0, 'release');
  },
  hit(combo: number): void {
    play('cat', semis(ladder(combo - 1) - 2), 1, 0, 'hit');
  },
  shield(): void {
    play('conflict', semis(6), 0.6, 0, 'shield');
  },
  /** 壁に当たった音。当たった回数が増えるほど少しずつ高くなる */
  wall(n = 1): void {
    play('cross', semis(-4 + Math.min(9, (n - 1) * 1.5)), 0.45, 0, 'wall');
  },
  /** 敵が弾を撃った音（小さく低く。何発も重なっても耳ざわりにならない大きさ） */
  enemyFire(): void {
    play('cross', semis(-14), 0.32, 0, 'efire');
  },
  /** 敵の弾を撃ち落とした音（高く軽い） */
  pop(): void {
    play('cat', semis(9), 0.6, 0, 'pop');
  },
  /** 敵が帰っていった音 */
  escape(): void {
    play('cross', semis(-9), 0.35, 0, 'escape');
  },
  kill(big: boolean): void {
    play('cross', semis(big ? -10 : 2), big ? 1.6 : 1.1, 0, 'kill');
    if (big) play('conflict', semis(-10), 0.9, 0.02);
  },
  coin(n: number): void {
    play('cross', semis(12 + ladder(n)), 0.5, 0, 'coin');
  },
  boom(): void {
    play('conflict', semis(-12), 1.4, 0, 'boom');
  },
  /** 敵の弾がおうちに届いた音 */
  hurt(): void {
    play('conflict', semis(-4), 1.1, 0, 'hurt');
  },
  win(): void {
    play('win', 1, 1, 0, 'win');
  },
  lose(): void {
    play('conflict', semis(-6), 1, 0, 'lose');
    play('conflict', semis(-10), 1, 0.28);
  },
  buy(): void {
    play('cat', semis(10), 0.8, 0, 'buy');
  },
  tick(): void {
    play('cross', semis(9), 0.4, 0, 'tick');
  },
  click(): void {
    play('cross', semis(5), 0.85, 0, 'click');
  },
  denied(): void {
    play('conflict', 1, 0.7, 0, 'denied');
  },
};

// ---- 触覚 ----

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
