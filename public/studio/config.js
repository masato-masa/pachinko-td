// にゃんだま はじき盤（スタジオ版テスト）の調整値。
// Claude Code Game Studios の作り方にならい、調整できる数字はぜんぶここに置く。
// value / min / max / step を持ち、ゲームは tune.<名前> で毎回読む。
window.CONFIG = {
  seed: 1,
  volume: { value: 0.5, min: 0, max: 1, step: 0.05 },

  // パチンコ（スリングショット）
  maxPull: { value: 110, min: 60, max: 160, step: 5 },        // 引ける長さ（論理 px）
  minSpeed: { value: 430, min: 250, max: 700, step: 10 },      // 少し引いたときの玉の速さ（px/秒）
  maxSpeed: { value: 920, min: 600, max: 1400, step: 10 },     // 引き切ったときの玉の速さ（px/秒）
  reload: { value: 0.42, min: 0.15, max: 1.2, step: 0.01 },    // 次に撃てるまで（秒）
  gravity: { value: 300, min: 0, max: 700, step: 10 },         // 玉にかかる重力（px/秒²）
  ballLife: { value: 4.5, min: 2, max: 12, step: 0.5 },        // 玉が消えるまで（秒）
  wallBounce: { value: 0.9, min: 0.6, max: 1, step: 0.02 },    // かべで はね返ったあとの速さの割合

  // はね返り（このゲームの柱）
  baseDamage: { value: 1, min: 0.5, max: 3, step: 0.1 },       // 1 発の基本ダメージ
  bankBonus: { value: 0.5, min: 0, max: 1.5, step: 0.05 },     // はね返り 1 回ごとの上乗せ（×基本）
  bankCap: { value: 3, min: 1, max: 6, step: 0.5 },            // 上乗せの上限（倍）
  bumperKick: { value: 1.06, min: 0.9, max: 1.3, step: 0.01 }, // バンパーで加速する倍率
  splitAngle: { value: 0.32, min: 0.1, max: 0.8, step: 0.02 }, // 星で分かれる角度（ラジアン）

  // 敵（体力・速さ・お金）。wave が進むと体力に hpGrow を掛ける
  hpGrow: { value: 0.13, min: 0, max: 0.4, step: 0.01 },       // 1 波ごとの体力の伸び
  speedGrow: { value: 0.03, min: 0, max: 0.1, step: 0.005 },   // 1 波ごとの速さの伸び
  chibiHp: { value: 2, min: 1, max: 6, step: 0.5 },
  chibiSpeed: { value: 26, min: 10, max: 60, step: 1 },
  dashHp: { value: 1, min: 0.5, max: 4, step: 0.5 },
  dashSpeed: { value: 52, min: 20, max: 100, step: 1 },
  nabeHp: { value: 6, min: 2, max: 14, step: 0.5 },
  nabeSpeed: { value: 16, min: 6, max: 40, step: 1 },
  tateHp: { value: 3, min: 1, max: 8, step: 0.5 },
  tateSpeed: { value: 20, min: 8, max: 40, step: 1 },
  bossHp: { value: 70, min: 20, max: 200, step: 5 },
  bossSpeed: { value: 9, min: 3, max: 20, step: 1 },
  bossSummon: { value: 5, min: 2, max: 12, step: 0.5 },        // 親分が子分を呼ぶ間隔（秒）

  // お金とお店
  startCoins: { value: 15, min: 0, max: 200, step: 1 },
  coinChibi: { value: 3, min: 0, max: 10, step: 1 },
  coinDash: { value: 3, min: 0, max: 10, step: 1 },
  coinNabe: { value: 6, min: 0, max: 20, step: 1 },
  coinTate: { value: 5, min: 0, max: 20, step: 1 },
  coinBoss: { value: 40, min: 0, max: 100, step: 1 },
  waveBonus: { value: 8, min: 0, max: 40, step: 1 },           // 波をしのいだごほうび
  priceBumper: { value: 12, min: 1, max: 60, step: 1 },
  priceStar: { value: 22, min: 1, max: 80, step: 1 },
  pricePower: { value: 25, min: 1, max: 80, step: 1 },         // ゴムをきたえる（+powerStep）
  powerStep: { value: 0.5, min: 0.1, max: 2, step: 0.1 },
  powerMax: { value: 3, min: 1, max: 6, step: 1 },             // きたえられる回数
  priceFish: { value: 15, min: 1, max: 60, step: 1 },
  sellBack: { value: 0.7, min: 0, max: 1, step: 0.05 },        // 売ると戻るお金の割合
  maxPins: { value: 8, min: 2, max: 16, step: 1 },

  // おさかな（ライフ）
  fish: { value: 5, min: 1, max: 10, step: 1 },

  // 手ごたえ
  hitStop: { value: 0.06, min: 0, max: 0.2, step: 0.01 },      // 大きい敵を倒したときの一瞬の止まり（秒）
  shake: { value: 6, min: 0, max: 16, step: 1 },               // 画面のゆれの強さ（px）
};
