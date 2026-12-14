import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { fresh, load, persist, type Save } from './core/save';
import { STAGES, stageDef } from './core/stages';
import { statsOf } from './core/upgrades';
import { applySoundPrefs, prefs, sfx, unlockAudio } from './ui/audio';
import { hideBanner, maybeInterstitial, showBanner, startAds } from './native/ads';
import { Title } from './ui/Title';
import { StageSelect } from './ui/StageSelect';
import { Upgrade } from './ui/Upgrade';
import { BattleScreen } from './ui/BattleScreen';
import { Result, type ResultData } from './ui/Result';
import type { BattleResult } from './ui/battle';

type Screen = { k: 'title' } | { k: 'stages' } | { k: 'upgrade'; back: 'title' | 'stages' | 'result' } | { k: 'battle'; idx: number } | { k: 'result'; idx: number; r: ResultData };

export function App() {
  const [save, setSave] = useState<Save | null>(null);
  const [screen, setScreen] = useState<Screen>({ k: 'title' });
  const saveRef = useRef<Save>(fresh());

  useEffect(() => {
    void load().then((s) => {
      saveRef.current = s;
      Object.assign(prefs, s.settings);
      applySoundPrefs();
      setSave(s);
    });
    void startAds();
  }, []);

  const update = useCallback((fn: (s: Save) => Save) => {
    const n = fn(saveRef.current);
    saveRef.current = n;
    Object.assign(prefs, n.settings);
    applySoundPrefs();
    persist(n);
    setSave(n);
  }, []);

  // 音の解除。iOS Safari・Android Chrome はタッチの pointerdown を「操作」と数えないので、
  // touchend / pointerup / click / keydown のどれかで解除する（鳴り始めるまで毎回試す。軽い処理）
  useEffect(() => {
    const evs = ['touchend', 'pointerup', 'click', 'keydown'] as const;
    const f = () => unlockAudio();
    for (const e of evs) window.addEventListener(e, f, true);
    return () => {
      for (const e of evs) window.removeEventListener(e, f, true);
    };
  }, []);

  // ボタンを押したら必ず音を返す（ニャンドクの installUiSounds と同じ考え）。
  // 自分で別の音を鳴らすボタン（買う・撃つなど）は data-sfx="off" を付けて外す
  useEffect(() => {
    const f = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('button, a');
      if (!el || el.closest('[data-sfx="off"]') || (el as HTMLButtonElement).disabled) return;
      sfx.click();
    };
    document.addEventListener('click', f, true);
    return () => document.removeEventListener('click', f, true);
  }, []);

  // バナーはタイトル画面だけ
  useEffect(() => {
    if (screen.k === 'title') void showBanner();
    else void hideBanner();
  }, [screen.k]);

  if (!save)
    return (
      <div className="boot">
        <img src={`${import.meta.env.BASE_URL}cats/normal.png`} alt="" />
        <p>じゅんびちゅう…</p>
      </div>
    );

  const go = (s: Screen) => setScreen(s);
  const setSettings = (p: Partial<Save['settings']>) => update((s) => ({ ...s, settings: { ...s.settings, ...p } }));

  const onEnd = (idx: number, r: BattleResult) => {
    const first = save.stars[idx] === 0;
    const stars = r.win ? (r.hpRatio >= 0.9 ? 3 : r.hpRatio >= 0.5 ? 2 : 1) : 0;
    // お金: 勝てば全額（クリア済みは半額）、負けは 30%
    const base = r.win ? (first ? r.gold : Math.round(r.gold * 0.5)) : Math.round(r.gold * 0.3);
    update((s) => {
      const st = s.stars.slice();
      if (r.win) st[idx] = Math.max(st[idx], stars);
      return { ...s, gold: s.gold + base, stars: st, clears: s.clears + (r.win ? 1 : 0) };
    });
    setScreen({ k: 'result', idx, r: { win: r.win, stars, gold: base, killed: r.kills, total: r.total, first } });
  };

  return (
    <div className="app">
      <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        <motion.div key={screen.k === 'battle' ? 'battle' + screen.idx : screen.k} className="wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} transition={{ duration: 0.18 }}>
        {screen.k === 'title' && (
          <Title key="title" save={save} onResume={(idx) => go({ k: 'battle', idx })} onPlay={() => go({ k: 'stages' })} onUpgrade={() => go({ k: 'upgrade', back: 'title' })} onSettings={setSettings} />
        )}
        {screen.k === 'stages' && (
          <StageSelect key="stages" save={save} onBack={() => go({ k: 'title' })} onUpgrade={() => go({ k: 'upgrade', back: 'stages' })} onPick={(idx) => go({ k: 'battle', idx })} />
        )}
        {screen.k === 'upgrade' && <Upgrade key="upgrade" save={save} update={update} onBack={() => go(screen.back === 'result' ? { k: 'stages' } : { k: screen.back })} />}
        {screen.k === 'battle' && (
          <BattleScreen
            key={'battle' + screen.idx}
            stage={stageDef(screen.idx)}
            stats={statsOf(save.levels)}
            loadout={save.loadout}
            onEnd={(r) => onEnd(screen.idx, r)}
            onQuit={() => go({ k: 'stages' })}
            save={save}
            onSettings={setSettings}
          />
        )}
        {screen.k === 'result' && (
          <Result
            key="result"
            data={screen.r}
            gold={save.gold}
            hasNext={screen.idx + 1 < STAGES && save.stars[screen.idx] > 0}
            onDouble={(extra) => update((s) => ({ ...s, gold: s.gold + extra }))}
            onNext={() => {
              if (screen.r.win) maybeInterstitial(save.clears);
              go({ k: 'battle', idx: Math.min(STAGES - 1, screen.idx + 1) });
            }}
            onRetry={() => go({ k: 'battle', idx: screen.idx })}
            onUpgrade={() => go({ k: 'upgrade', back: 'result' })}
            onStages={() => {
              if (screen.r.win) maybeInterstitial(save.clears);
              go({ k: 'stages' });
            }}
          />
        )}
        </motion.div>
      </AnimatePresence>
      </MotionConfig>
    </div>
  );
}
