# Adoption Plan

> **Generated**: 2026-12-13
> **Project phase**: Production（遊べる版を GitHub Pages に公開中。iOS 版は Capacitor）
> **Engine**: Web（Vite 6 + React 19 + PixiJS 8.23、TypeScript）
> **Template version**: Claude Code Game Studios v1.3.0（commit abc0de7）

既存のゲームに Game Studios を後から入れたので、設計書（GDD・ADR・ストーリー）は
まだ 1 つも無い。コードとゲームはすでに動いているため、設計書は「今のコードから起こす」方針にする。
上から順に進め、終わったらチェックを付ける。`/adopt` をもう一度実行すると残りが分かる。

---

## Step 1: Fix Blocking Gaps

なし。ビルド（`npm run build`）は通り、Web 版は公開できている。

---

## Step 2: Fix High-Priority Gaps

### 2a. ゲームの説明書（コンセプト）が無い
今のゲーム（パチンコで猫玉を飛ばして、降りてくる敵からおうちを守る）を文書にする。
`/reverse-document concept src/` で起こす。
- [ ] `design/gdd/game-concept.md`

### 2b. 主要システムの GDD が無い
戦闘（`src/core/sim.ts`）、強化（`src/core/upgrades.ts`）、ステージ（`src/core/stages.ts`）を GDD にする。
`/reverse-document design src/core/sim.ts` などで 1 つずつ。
- [ ] 戦闘・玉の種類・敵の種類
- [ ] 強化とお金の流れ
- [ ] ステージとワールド

---

## Step 3: Bootstrap Infrastructure

### 3a. Register existing requirements
GDD ができたら `/architecture-review` で tr-registry.yaml を作る。
- [ ] tr-registry.yaml

### 3b. Set authoritative project stage
`/gate-check production` で project.yaml の `project.stage` を書く。
- [ ] project.stage

---

## Step 4: Medium-Priority Gaps

### 4a. このゲーム専用の音を生成する
今はニャンドクの録音（ElevenLabs 製）と曲（Suno 製）を流用している。
`/team-audio` で音の一覧（下の表）を作り、ElevenLabs と Suno で生成して `src/assets/sfx/` `src/assets/bgm/` に置く。
- [ ] ゴムを引く「きゅっ」、はなす「ぱちん」
- [ ] 玉が敵に当たる「ぽふっ」、敵が消える「ぽん」、ボスを倒す音
- [ ] 爆弾の爆発、お金を拾う音、おうちに入られた音
- [ ] 戦闘用の BGM（ワールドごとに変えるならワールド数ぶん）

### 4b. 自動テスト
`package.json` に test が無い。`src/core/sim.ts` は描画と切り離されているので、`/test-setup` で Vitest を入れて
「分裂した子が生まれた瞬間に倒れない」などの決まりを固定できる。
- [ ] テストの土台

---

## Step 5: Optional Improvements

- [ ] `/art-bible` で絵の決まりを文書にする（絵は ChatGPT 製で揃っている）
- [ ] `/ux-review` を画面ごとに（タイトル・ステージ選択・戦闘・結果・強化）
