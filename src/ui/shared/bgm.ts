// BGM（パズル共通。shared-ui が唯一の出どころ。生成物なので配り先で直接編集しない）。
//
// 何を解決するか（2026-12-09）:
//  - 「ボタンを押さないと曲が流れない」の原因は 2 つあった。
//    1. 最初の操作を待つ合図に pointerdown / keydown だけを見ていた。iOS Safari・Android Chrome は
//       タッチの pointerdown を「ユーザー操作」と数えない（touchend / pointerup / click が数えられる）ので、
//       画面のどこを触っても始まらず、ボタンを押して sfx.unlock() が走ったときだけ鳴っていた。
//    2. むれづくり 2 は、音量の包絡線が効果音側の AudioContext を見ていた。効果音を 1 回鳴らすまで
//       音量が 0 のままで、やはりボタンを押さないと聞こえなかった。
//  - 方針: 開いた瞬間に鳴らそうとする（アプリ版は WKWebView が許すのでそのまま鳴る）。ブラウザが止めたら、
//    最初の touchend / pointerup / click / keydown のどれでも、その場で（同期で）始める。鳴り始めるまで外さない。
//  - 曲のつなぎ目: 端の 2.5 秒で音量を下げ/上げる（<audio loop> の折り返しのプチッを隠す）。
//
// 使い方:
//   const bgm = createBgm({ url, on: !forceMute && settings.bgm(), native: isNativeApp });
//   bgm.setOn(true/false); bgm.isOn(); bgm.start();

export interface BgmOptions {
  /** 曲の URL（import.meta.glob の ?url など）。無ければ何もしない。 */
  url: string | undefined;
  /** 最初に鳴らすか（?mute や設定でオフなら false）。 */
  on: boolean;
  /** 音量（0〜1）。効果音の下で考えるのを邪魔しない約 −20dB。 */
  gain?: number;
  /** アプリ版（Capacitor）か。起動直後から流し、ブラウザでは操作を待つ。 */
  native?: boolean;
}

export interface Bgm {
  isOn(): boolean;
  setOn(v: boolean): void;
  /** 今すぐ鳴らそうとする（ユーザー操作の中で呼ぶと確実）。 */
  start(): void;
}

const EDGE_FADE = 2.5;

// iPhone のサイレントスイッチ（消音）に従わせる（2026-12-10）。
//  - 原因: <audio> を鳴らすと WebKit は音声セッションを playback にし、消音スイッチを無視して鳴る。
//  - 対処: アプリ版（Capacitor）だけ、Audio Session API で 'ambient'（消音に従い、他アプリの音も止めない）にする。
//    iOS 16.4 以上で有効。それ未満（deployment target は 16.0）は AppDelegate.swift の AVAudioSession が受け持つ。
//    Web 版（ブラウザ）には何もしない。bgm.ts を読み込んだ時点（効果音・BGM の初期化より前）で 1 回だけ設定する。
function followSilentSwitch(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return;
  const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (!session) return;
  try { session.type = 'ambient'; } catch { /* 非対応値なら何もしない */ }
}
followSilentSwitch();

export function createBgm(opts: BgmOptions): Bgm {
  const gainMax = opts.gain ?? 0.1;
  let on = opts.on;
  let el: HTMLAudioElement | null = null;
  let ctx: AudioContext | null = null;
  let bus: GainNode | null = null;
  let node: MediaElementAudioSourceNode | null = null;
  let envTimer = 0;
  let playStart = 0;
  let armed = false;
  const EVENTS = ['touchend', 'pointerup', 'click', 'keydown', 'pointerdown', 'mousedown'];

  const audioContext = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
      bus = ctx.createGain();
      bus.gain.value = 0.0001;
      bus.connect(ctx.destination);
    }
    return ctx;
  };

  const element = (): HTMLAudioElement | null => {
    if (!opts.url || typeof Audio === 'undefined') return null;
    if (!el) {
      el = new Audio(opts.url);
      el.preload = 'auto';
      el.loop = true;
      el.addEventListener('playing', () => {
        playStart = performance.now();
      });
    }
    return el;
  };

  /** 鳴っている（要素が再生中で、AudioContext も動いている）か。 */
  const isPlaying = (): boolean => !!el && !el.paused && !!ctx && ctx.state === 'running';

  const envelope = (): void => {
    if (!el || !ctx || !bus || el.paused) return;
    const d = el.duration;
    // 再生を始めた（再開した）直後は 1.2 秒かけて上げる
    let k = Math.min(1, (performance.now() - playStart) / 1200);
    if (Number.isFinite(d) && d > EDGE_FADE * 2) k = Math.min(k, el.currentTime / EDGE_FADE, (d - el.currentTime) / EDGE_FADE);
    k = Math.max(0, Math.min(1, k));
    bus.gain.setTargetAtTime(gainMax * k * k, ctx.currentTime, 0.03);
  };

  const disarm = (): void => {
    if (!armed) return;
    armed = false;
    for (const ev of EVENTS) window.removeEventListener(ev, onGesture, true);
  };

  const arm = (): void => {
    if (armed || typeof window === 'undefined') return;
    armed = true;
    for (const ev of EVENTS) window.addEventListener(ev, onGesture, true);
  };

  /** 最初の操作。ここは同期で始める（setTimeout に回すと「操作の中」と見なされないブラウザがある）。 */
  function onGesture(): void {
    start();
  }

  function start(): void {
    if (!on) return;
    const e = element();
    const ac = audioContext();
    if (!e || !ac || !bus) return;
    if (!node) {
      node = ac.createMediaElementSource(e);
      node.connect(bus);
    }
    if (ac.state !== 'running') void ac.resume().catch(() => undefined);
    if (e.paused) {
      bus.gain.cancelScheduledValues(ac.currentTime);
      bus.gain.setValueAtTime(0.0001, ac.currentTime);
      playStart = performance.now();
      void e.play().then(settle, () => arm());
    } else settle();
    if (!envTimer) envTimer = window.setInterval(envelope, 50);
  }

  /** play() が通った後、AudioContext も動いたら見張りを外す。まだなら次の操作でもう一度。 */
  let retries = 0;
  function settle(): void {
    window.setTimeout(() => {
      if (isPlaying()) {
        retries = 0;
        disarm();
      } else if (on) {
        arm();
        // アプリ版は操作を待たず、鳴り始めるまで 0.5 秒おきに再試行する（最大 20 回 = 10 秒。
        // 起動直後は WKWebView の AudioContext がまだ止まっていることがあるため）。
        if (opts.native && retries < 20 && !document.hidden) {
          retries++;
          window.setTimeout(() => {
            if (on && !document.hidden) start();
          }, 500);
        }
      }
    }, 250);
  }

  let stuck = 0;
  /** 画面に戻った（または前面に来た）とき。鳴っていなければ再開し、ダメなら作り直す。 */
  function wake(): void {
    if (!on || (typeof document !== 'undefined' && document.hidden)) return;
    if (isPlaying()) return;
    retries = 0;
    stuck = 0;
    if (!node) {
      start();
      return;
    }
    void ctx?.resume().catch(() => undefined);
    void el?.play().then(settle, () => arm());
    window.setTimeout(recover, 1500);
  }

  function recover(): void {
    if (!on || document.hidden || isPlaying()) return;
    stuck++;
    try {
      el?.pause();
      void ctx?.close().catch(() => undefined);
    } catch {
      /* 閉じられていれば何もしない */
    }
    el = null;
    node = null;
    ctx = null;
    bus = null;
    start();
    if (stuck < 3) window.setTimeout(recover, 1500);
  }

  function setOn(v: boolean): void {
    on = v;
    if (v) {
      start();
      arm();
    } else {
      el?.pause();
      disarm();
    }
  }

  if (typeof document !== 'undefined') {
    if (on) {
      element(); // 読み込みを先に始める
      arm(); // ブラウザが自動再生を止めたときのため、最初の操作でも始める
      // アプリ版は WKWebView が自動再生を許す（Capacitor の既定で mediaTypesRequiringUserActionForPlayback = []）。
      // ブラウザでも許されることがあるので、どちらも開いた瞬間に試す。
      if (!document.hidden) start();
    }
    // 別のタブやアプリに移ったら止め、戻ったら続きから流す。
    // 2026-12-11: アプリ版でホームに戻って開き直すと曲が止まったままだった。iOS はバックグラウンドで
    //  AudioContext を 'interrupted' にし、resume() / play() を 1 回呼んだだけでは戻らないことがある。
    //  → 戻ったら再開を試し、1.5 秒たっても鳴らなければ AudioContext と <audio> を作り直す（最大 3 回）。
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) el?.pause();
      else wake();
    });
    window.addEventListener('pageshow', () => wake());
    window.addEventListener('focus', () => wake());
  }

  return { isOn: () => on, setOn, start };
}
