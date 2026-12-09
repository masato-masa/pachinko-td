# にゃんだまディフェンス（仮・pachinko-td）

画面下のゴム（パチンコ＝スリングショット）を引いて離し、上から降りる敵を玉で倒す iOS 縦画面ゲーム。
仕様・UI 方針・未決事項は Vault: `Projects/pachinko-td.md`（`C:\claude\claude-obsidian`）。

- 修正したら `npm run deploy` で GitHub Pages に反映（`gh-pages` へ orphan commit）
- 開発中は音を出さない: **必ず `?mute` を付けて開く**
- 戦闘の核 `src/core/sim.ts` は純 TypeScript（描画・DOM に依存しない）。バランスは `npm run sim`（腕前別の自動プレイ）で測る
- 描画は PixiJS v8（`src/ui/battle.ts`、WebGL を強制）。メニューは React + Motion
- 絵は今は図形の仮絵。差し替え口は `makeEnemyView` / `drawBall` / 猫の画像
- 広告: リワード中心・数ステージごとのインタースティシャル・タイトル画面の下にバナー（戦闘中なし）。`?ads=sim` でリワードの動作確認
