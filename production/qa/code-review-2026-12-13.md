## Code Review: 戦闘（src/ui/battle.ts・src/core/sim.ts）と音（src/ui/audio.ts）

レビュー日 2026-12-13。Game Studios の `/code-review` の手順に沿って、スマホ幅（500×900）で実際に遊びながら確認した。

### Engine Specialist Findings: ISSUES FOUND
- 敵の当たり演出に `blendMode = 'add'` のスプライトを重ねていた。PixiJS 8 + 一部の WebGL では、これで
  戦闘画面の絵（敵・猫・パチンコ・HUD）がすべて白く飛び、背景にも白い線が出た。→ 加算合成をやめ、当たった瞬間は
  敵の色を赤みに変える方式にした（修正済み）
- 戦闘を閉じるときに `app.destroy(..., { texture: true })` で、次の戦闘でも使う画像テクスチャまで壊していた。
  → 戦闘内で作ったテクスチャだけ壊すようにした（修正済み）

### Testability: GAPS
- `sim.ts` は描画から切り離されていてテストしやすいが、テストの仕組みがまだ無い（adoption plan 4b）

### ADR Compliance: NO ADRS FOUND

### Standards Compliance: 5/6 passing
- 不合格だった 1 つ: 「コードで合成した音を本番の素材にしない」（technical-preferences.md）。→ 生成した録音に差し替えた（修正済み）

### Architecture: MINOR ISSUES
- `battle.ts` が 1,150 行あり、描画・入力・演出が 1 つのクラスに入っている。動作に問題は無いので今回は分けない

### SOLID: NOT ASSESSED

### Game-Specific Concerns（修正済み）
1. 着信や OS のジェスチャーで指が取り上げられる（`pointercancel`）と、引いていた向き・強さのまま玉が発射されていた → 引くのをやめるだけにした
2. アプリを裏に回したり画面を消しても戦闘が進み、戻ると敵に入られていた → 自動で一時停止するようにした
3. 分裂する敵を倒すと、生まれた子 2 匹がその場で同じ玉に当たって一緒に消えることがあった → 生まれて 0.25 秒は当たらない
4. 音の解除を `pointerdown` で待っていたため、iPhone の Safari ではタッチしても音が出ないことがあった → touchend / pointerup / click / keydown で解除
5. 背景画像より上の空きを単色でうめていたため、画像との境目に線が見えた → 画像の最上段を伸ばしてうめた

### Positive Observations
- 物理（sim.ts）と描画（battle.ts）が分かれていて、決まりの変更が描画に波及しない
- 発射の予約（装てん直前に離しても無駄にしない）など、手ざわりへの配慮が細かい

### Required Changes
なし（上記は修正済み）

### Suggestions
- このゲーム専用の効果音・BGM を生成する（adoption plan 4a）
- `sim.ts` のテストを足す（adoption plan 4b）

### Verdict: APPROVED WITH SUGGESTIONS
