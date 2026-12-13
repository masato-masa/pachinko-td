// ChatGPT が描いた「マゼンタ背景のスプライトシート」を、1 個ずつの透過 PNG に切り出す（常設スクリプト）。
// 使い方: node scripts/slice-sheet.mjs   元画像は art-src/、出力は public/art/
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const SRC = 'art-src';
const OUT = 'public/art';
const SIZE = 256; // 出力 1 個の一辺（表示サイズは 2 倍まで鮮明）
const PAD = 0.04;

// 列×行、順番に並ぶ名前。uniform: 全員を同じ倍率にする（玉の直径をそろえる）
const SHEETS = [
  { file: 'enemies-sheet.png', cols: 4, rows: 2, names: ['normal', 'fast', 'tough', 'shield', 'split', 'healer', 'boss', 'mini'], uniform: [] },
  { file: 'parts-sheet.png', cols: 4, rows: 2, names: ['sling', 'pouch', 'band', 'pause', 'lock', 'back', 'paw', 'house'], uniform: [], tight: ['band'] },
  { file: 'icons-sheet.png', cols: 4, rows: 2, names: ['ic-speed', 'ic-reload', 'ic-aim', 'ic-multi', 'ic-gear', 'ic-sound', 'ic-crown', 'ic-sparkle'], uniform: [], merge: 3 },
  { file: 'items-sheet.png', cols: 4, rows: 2, names: ['yarn', 'bell', 'iron', 'ice', 'bomb', 'coin', 'heart', 'star'], uniform: ['yarn', 'bell', 'iron', 'ice', 'coin'] },
];

/** マゼンタ背景を透明にする。ピンク（敵・ハート）を消さないよう「G が R・B より十分低い」ものだけを背景とみなす。 */
function key(data, n) {
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    const m = Math.min(r, b) - g; // マゼンタ度
    let a = 255;
    if (m > 150) a = 0;
    else if (m > 90) a = Math.round(255 * (150 - m) / 60);
    data[o + 3] = a;
    if (a > 0 && a < 255) {
      // 縁のにじみ: 紫がかった分を落とす
      data[o] = Math.min(r, g + 60);
      data[o + 2] = Math.min(b, g + 60);
    }
  }
}

function bbox(data, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

fs.mkdirSync(OUT, { recursive: true });
for (const sh of SHEETS) {
  const p = path.join(SRC, sh.file);
  if (!fs.existsSync(p)) { console.log('skip', p); continue; }
  const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  key(data, info.width * info.height);
  const W = info.width, H = info.height;
  // 連結成分でキャラを見つける（枠からはみ出す大きなキャラも切れない）。4px に縮めて 1 マス太らせてから数える
  const D = 4, gw = Math.ceil(W / D), gh = Math.ceil(H / D);
  let grid = new Uint8Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 40) grid[Math.floor(y / D) * gw + Math.floor(x / D)] = 1;
  const R = sh.merge ?? 1;
  const dil = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (grid[y * gw + x]) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) dil[yy * gw + xx] = 1; }
  const lab = new Int32Array(gw * gh);
  const comps = [];
  for (let i = 0; i < gw * gh; i++) {
    if (!dil[i] || lab[i]) continue;
    const id = comps.length + 1; const st = [i]; lab[i] = id; let n = 0, sx = 0, sy = 0;
    while (st.length) { const j = st.pop(); n++; sx += j % gw; sy += Math.floor(j / gw);
      for (const k of [j - 1, j + 1, j - gw, j + gw]) if (k >= 0 && k < gw * gh && dil[k] && !lab[k] && !((k === j - 1 && j % gw === 0) || (k === j + 1 && k % gw === 0))) { lab[k] = id; st.push(k); } }
    comps.push({ id, n, cx: sx / n, cy: sy / n });
  }
  const big = comps.filter((c) => c.n > 40);
  if (big.length !== sh.names.length) throw new Error(`${sh.file}: キャラ ${big.length} 個（期待 ${sh.names.length}）`);
  big.sort((a, b) => Math.round(a.cy / (gh / sh.rows) - 0.5) - Math.round(b.cy / (gh / sh.rows) - 0.5) || a.cx - b.cx);
  const cells = big.map((c, i) => {
    const buf = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (lab[Math.floor(y / D) * gw + Math.floor(x / D)] === c.id) data.copy(buf, (y * W + x) * 4, (y * W + x) * 4, (y * W + x) * 4 + 4);
    }
    return { name: sh.names[i], buf, bb: bbox(buf, W, H) };
  });
  const cw = W, ch = H;
  const uni = cells.filter((c) => sh.uniform.includes(c.name));
  const uniMax = uni.length ? Math.max(...uni.map((c) => Math.max(c.bb.w, c.bb.h))) : 0;
  const allMax = Math.max(...cells.map((c) => Math.max(c.bb.w, c.bb.h)));
  for (const c of cells) {
    const side = sh.uniform.includes(c.name) ? uniMax : Math.max(c.bb.w, c.bb.h);
    const box = Math.round(side * (1 + PAD * 2));
    const scale = SIZE / box;
    const crop = await sharp(c.buf, { raw: { width: cw, height: ch, channels: 4 } })
      .extract({ left: c.bb.x0, top: c.bb.y0, width: c.bb.w, height: c.bb.h })
      .resize(Math.max(1, Math.round(c.bb.w * scale)), Math.max(1, Math.round(c.bb.h * scale)), { kernel: 'lanczos3' })
      .png().toBuffer();
    const m = await sharp(crop).metadata();
    if (sh.tight?.includes(c.name)) { await sharp(crop).png({ compressionLevel: 9 }).toFile(path.join(OUT, c.name + '.png')); console.log(c.name, 'tight', m.width + 'x' + m.height); continue; }
    // 玉は中心を、それ以外は底をそろえず中央に置く
    await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: crop, left: Math.round((SIZE - m.width) / 2), top: Math.round((SIZE - m.height) / 2) }])
      .png({ compressionLevel: 9 }).toFile(path.join(OUT, c.name + '.png'));
    console.log(c.name, `${c.bb.w}x${c.bb.h}`, '→', SIZE);
  }
}
