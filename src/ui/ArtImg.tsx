// ChatGPT で描いた画像（public/art/）を <img> で出す。絵はコードで描かない。
import type { CSSProperties } from 'react';

const SRC = (n: string) => `${import.meta.env.BASE_URL}art/${n}.png`;

export function Art({ n, className, style, alt = '' }: { n: string; className?: string; style?: CSSProperties; alt?: string }) {
  return <img src={SRC(n)} className={className} style={style} alt={alt} draggable={false} />;
}
