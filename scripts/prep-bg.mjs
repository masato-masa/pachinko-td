// ChatGPT が描いた背景（art-src/bg0.png〜bg4.png、縦長 2:3）を、ゲーム用の JPEG（720×1080）にし、
// 赤いリボンの位置（高さの割合）と最上段の色を public/art/bg.json に書く。
import sharp from 'sharp';
import fs from 'node:fs';

const OUT = 'public/art';
fs.mkdirSync(OUT, { recursive: true });
const meta = { ribbon: [], top: [], cut: [] };

// ChatGPT の縦長画像は、いちばん上に単色の帯（余白）が付くことがある。帯の下の端（高さの割合）を返す。
// 帯が無ければ 0。ゲームはここから下だけを背景に使い、上の空きは帯の下の行を伸ばしてうめる。
export function topBandCut(data, width, height) {
  const avg = (y) => {
    let r = 0, g = 0, b = 0, c = 0;
    for (let x = 0; x < width; x += 9) { const o = (y * width + x) * 3; r += data[o]; g += data[o + 1]; b += data[o + 2]; c++; }
    return [r / c, g / c, b / c];
  };
  const a0 = avg(0);
  for (let y = 1; y < height * 0.12; y++) {
    const a = avg(y);
    if (Math.abs(a[0] - a0[0]) + Math.abs(a[1] - a0[1]) + Math.abs(a[2] - a0[2]) > 20) return y > 30 ? +((y + 3) / height).toFixed(4) : 0;
  }
  return 0;
}
for (let w = 0; w < 5; w++) {
  const src = `art-src/bg${w}.png`;
  if (!fs.existsSync(src)) { meta.ribbon.push(0.68); meta.top.push('#cde9f6'); meta.cut.push(0); console.log('skip', src); continue; }
  const { data, info } = await sharp(src).resize(720, 1080).flatten({ background: '#ffffff' }).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  // 赤いリボンの行（真ん中 60% の幅で、赤が強い行）を探す
  const rows = [];
  for (let y = 0; y < info.height; y++) {
    let red = 0, n = 0;
    for (let x = Math.floor(info.width * 0.2); x < info.width * 0.8; x += 4) {
      const o = (y * info.width + x) * 3;
      n++;
      if (data[o] > 170 && data[o + 1] < 120 && data[o + 2] < 120) red++;
    }
    if (red / n > 0.6) rows.push(y);
  }
  // いちばん長く続く赤い行のかたまりを、リボンとみなす
  let best = [0, -1], cur = [0, -1];
  for (const y of rows) { if (cur[1] >= 0 && y - cur[1] <= 2) cur[1] = y; else cur = [y, y]; if (cur[1] - cur[0] > best[1] - best[0]) best = [...cur]; }
  const ribbon = rows.length ? (best[0] + best[1]) / 2 / info.height : 0.68;
  // 最上段 4 行の平均色
  let r = 0, g = 0, b = 0, c = 0;
  for (let y = 0; y < 4; y++) for (let x = 0; x < info.width; x++) { const o = (y * info.width + x) * 3; r += data[o]; g += data[o + 1]; b += data[o + 2]; c++; }
  const hex = '#' + [r, g, b].map((v) => Math.round(v / c).toString(16).padStart(2, '0')).join('');
  meta.ribbon.push(+ribbon.toFixed(4));
  meta.top.push(hex);
  meta.cut.push(topBandCut(data, info.width, info.height));
  await sharp(src).resize(720, 1080).flatten({ background: '#ffffff' }).jpeg({ quality: 86, mozjpeg: true }).toFile(`${OUT}/bg${w}.jpg`);
  console.log(`bg${w}`, 'ribbon', ribbon.toFixed(3), 'rows', rows.length, 'top', hex);
}
fs.writeFileSync(`${OUT}/bg.json`, JSON.stringify(meta));
