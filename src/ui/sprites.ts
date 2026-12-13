// ChatGPT で描いた画像（public/art/）の読み込み口。絵はコードで描かず、ここから取り出す。
import { Assets, Sprite, Texture } from 'pixi.js';

export const ART_NAMES = [
  'normal', 'fast', 'tough', 'shield', 'split', 'healer', 'boss', 'mini', // 敵
  'yarn', 'bell', 'iron', 'ice', 'bomb', 'coin', 'heart', 'star', // 玉・アイテム
  'sling', 'pouch', 'band', // パチンコの部品
  'bg0', 'bg1', 'bg2', 'bg3', 'bg4', // 背景（ワールドごと）
] as const;
export type ArtName = (typeof ART_NAMES)[number];

const cache = new Map<string, Texture>();

export async function loadArt(names: readonly string[] = ART_NAMES): Promise<void> {
  const base = import.meta.env.BASE_URL;
  await Promise.all(
    names.map(async (n) => {
      try {
        cache.set(n, await Assets.load<Texture>(`${base}art/${n}${n.startsWith('bg') ? '.jpg' : '.png'}`));
      } catch {
        /* 画像が読めなくても遊べる（その絵だけ出ない） */
      }
    }),
  );
}

/** 背景のリボンの位置（画像の高さの割合）と最上段の色、上の単色の帯の下端（割合）。scripts/prep-bg.mjs が書く。 */
export const bgMeta: { ribbon: number[]; top: string[]; cut: number[] } = { ribbon: [], top: [], cut: [] };

export async function loadBgMeta(): Promise<void> {
  try {
    // 公開先のキャッシュで古い値が返らないよう、毎回確かめる（小さいファイル）
    const r = await fetch(`${import.meta.env.BASE_URL}art/bg.json`, { cache: 'no-cache' });
    const j = await r.json();
    bgMeta.ribbon = j.ribbon;
    bgMeta.top = j.top;
    bgMeta.cut = j.cut ?? [];
  } catch {
    /* 無ければ既定の値 */
  }
}

export const art = (n: string): Texture | undefined => cache.get(n);

/** 画像の Sprite。中心合わせで、幅 size に拡縮する（縦横比はそのまま）。画像が無ければ空の Sprite。 */
export function artSprite(n: string, size: number): Sprite {
  const t = cache.get(n);
  const s = new Sprite(t ?? Texture.EMPTY);
  s.anchor.set(0.5);
  if (t) {
    const k = size / Math.max(t.width, t.height);
    s.scale.set(k);
  }
  return s;
}
