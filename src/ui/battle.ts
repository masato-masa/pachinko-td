// 戦闘画面（PixiJS v8）。ゲームロジックは core/sim.ts。ここは「描く・入力を受ける・演出を出す」だけ。
// 絵は art.ts（絵本風。コードで描く）。猫だけ画像。
import { Application, Assets, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import {
  BALL_R,
  MAX_PULL,
  W,
  canFire,
  create,
  fire,
  nextBallKind,
  preview,
  selectBall,
  step,
  addEnemy,
  bounceMul,
  MIN_SPEED,
  type BallKind,
  type Enemy,
  type Ev,
  type State,
  type Stats,
  type StageDef,
} from '../core/sim';
import { BALL_INFO, BG_TINT, bgOf } from '../core/stages';
import { testMode } from '../core/testmode';
import { haptic, prefs, sfx } from './audio';
import { BALL_ART, ENEMY_COLOR, INK } from './art';
import { art, artSprite, bgMeta, loadArt, loadBgMeta } from './sprites';

const COIN_SIZE = 15;
/** バウンド倍率の色（×1.3 は黄みのオレンジ → ×2.0 は赤みのオレンジ） */
function bounceColor(mul: number): number {
  const k = Math.max(0, Math.min(1, (mul - 1.3) / 0.7));
  const r = 0xff;
  const g = Math.round(0xc8 - k * (0xc8 - 0x6a));
  const b = Math.round(0x4a - k * (0x4a - 0x2e));
  return (r << 16) | (g << 8) | b;
}

/** 端末で「視差効果を減らす」がオンなら、ゆれ・上下のゆらゆらをやめる */
const REDUCED_MOTION = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface BattleResult {
  win: boolean;
  gold: number;
  kills: number;
  total: number;
  hpRatio: number;
  leaked: number;
}

export interface Hud {
  kills: number;
  total: number;
  cleared: number; // 面の敵のうち、片づいた数（進み具合のバー用。分裂などの子は数えない）
  waves: number; // 面の敵の数
  baseHp: number;
  baseMax: number;
  boss: { hp: number; max: number } | null; // ボスが出ている間だけ
}

const FONT = "'Hiragino Maru Gothic ProN', 'Yu Gothic', 'Meiryo', system-ui, sans-serif";
const CREAM = 0xfff8e7;
/** 引きはじめた点からこの距離までは「タップ」とみなす（玉の切りかえ用）。 */
const TAP_SLOP = 10;

/** 発射の先行入力: 装てん中に離しても、残りがこの秒数以内なら装てんしだい撃つ。 */
const FIRE_BUFFER = 0.25;
/** おうちの線からこの距離まで来た敵に赤い輪を出す。 */
const DANGER_DIST = 90;

export interface BattleOpts {
  host: HTMLElement;
  stage: StageDef;
  stats: Stats;
  loadout: BallKind[];
  goldEl: HTMLElement | null;
  onHud: (h: Hud) => void;
  onEnd: (r: BattleResult) => void;
}

interface EView {
  c: Container;
  body: Sprite;
  bar: Graphics;
  ring: Graphics;
  warn: Graphics;
  sq: number;
  hp: number;
  ph: number; // ゆらゆらの位相
}

interface Particle {
  s: Sprite;
  vx: number;
  vy: number;
  life: number;
  max: number;
  g: number;
  shrink: boolean;
}

interface Coin {
  s: Sprite;
  x0: number;
  y0: number;
  delay: number;
  t: number;
  amount: number;
}

function makeEnemyView(e: Enemy): EView {
  const c = new Container();
  const r = e.r;
  const body = artSprite(e.kind, r * 2.16);
  // ねらっている敵の目じるし（点線の輪）
  const ring = new Graphics();
  for (const [w, col] of [
    [4, 0xffffff],
    [2, INK],
  ] as const) {
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2;
      ring.moveTo(Math.cos(a0) * (r + 7), Math.sin(a0) * (r + 7)).arc(0, 0, r + 7, a0, a0 + 0.32);
    }
    ring.stroke({ width: w, color: col, cap: 'round' });
  }
  ring.visible = false;
  // おうちの線に近づいた敵の赤い輪（あぶない）
  const warn = new Graphics().circle(0, 0, r + 5).stroke({ width: 4, color: 0xe0525e, alpha: 0.95 });
  warn.visible = false;
  const bar = new Graphics();
  c.addChild(warn, body, ring, bar);
  return { c, body, bar, ring, warn, sq: 0, hp: e.hp, ph: (e.id * 1.7) % 6.28 };
}

const SLING_H = 70; // パチンコの木の画像の高さ（論理 px）
const SLING_DY0 = 16; // パチンコの中心から画像の中心までのずれ

export class Battle {
  app!: Application;
  s: State;
  o: BattleOpts;
  scale = 1;
  H = 640;
  world = new Container();
  layerBg = new Container();
  layerFx = new Container();
  layerE = new Container();
  layerB = new Container();
  layerTop = new Container();
  trails = new Graphics();
  bandBack = new Sprite();
  bandFront = new Sprite();
  slingWood = new Sprite();
  pouchSpr = new Sprite();
  sling = new Graphics();
  touch = new Graphics();
  pouchBall = new Sprite();
  slotBalls: Sprite[] = [];
  heartSpr: Sprite | null = null;
  slingTips = { lx: 0, rx: 0, ty: 0 };
  aim = new Graphics();
  hud = new Graphics();
  views = new Map<number, EView>();
  bviews = new Map<number, Sprite>();
  trailPts = new Map<number, { x: number; y: number }[]>();
  parts: Particle[] = [];
  partFree: Sprite[] = [];
  coins: Coin[] = [];
  texts: { t: Text; life: number; vy: number; pop?: number; max?: number }[] = [];
  /** 狙い線の上に出す「×1.3」などの倍率（使い回す） */
  aimLabels: Text[] = [];
  textFree: Text[] = [];
  dot!: Texture;
  starTex!: Texture;
  coinTex!: Texture;
  cat: Sprite | null = null;
  catTex: Record<string, Texture> = {};
  catT = 0;
  shake = 0;
  stopT = 0;
  paused = false;
  destroyed = false;
  ended = false;
  endT = 0;
  private ownTex: Texture[] = [];
  hudT = 0;
  // 入力
  pulling = false;
  startX = 0;
  startY = 0;
  pull = { x: 0, y: 0 };
  pouch = { x: 0, y: 0, vx: 0, vy: 0 };
  atMax = false;
  comboT = 0;
  comboN = 0;
  comboText!: Text;
  ballName!: Text;
  slotTap = -1; // 玉のスロットの上で押しはじめたとき、そのスロット
  queued: { dx: number; dy: number; p01: number } | null = null; // 先行入力した発射
  hpText!: Text;
  hintText!: Text;
  /** 1-1 だけ：パチンコの上に出す「うちかた」。最初の1発でけす（遊びながら覚える） */
  guide: Text | null = null;
  // テスト用モードのコマ送り
  qaFreeze = false;
  qaStep = 0;
  qaSpeed = 1;
  guideT = 0;
  banner!: Text;
  bannerT = 0;
  hurtT = 0; // おうちが傷ついた直後（耐久バーを赤く光らせる）
  bossSeen = false;
  shownGold = 0;
  pending = 0;
  private offX = 0;
  private offY = 0;
  private cleanup: (() => void)[] = [];

  constructor(o: BattleOpts) {
    this.o = o;
    this.s = create(o.stage, o.stats, o.loadout, 640);
  }

  async init(): Promise<void> {
    const { host } = this.o;
    const app = new Application();
    const w = host.clientWidth || 390;
    const hh = host.clientHeight || 760;
    await app.init({
      width: w,
      height: hh,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      backgroundAlpha: 0,
      preference: 'webgl',
    });
    if (this.destroyed) {
      app.destroy(true, { children: true, texture: true });
      return;
    }
    this.app = app;
    host.appendChild(app.canvas);
    app.canvas.style.touchAction = 'none';
    app.canvas.style.display = 'block';

    this.fit(w, hh);
    this.s = create(this.o.stage, this.o.stats, this.o.loadout, this.H);
    this.world.scale.set(this.scale);
    this.world.position.set(this.offX, this.offY);
    app.stage.addChild(this.world);
    this.world.addChild(this.layerBg, this.layerE, this.layerB, this.layerFx, this.layerTop);

    // 共通テクスチャ
    const dg = new Graphics().circle(8, 8, 8).fill(0xffffff);
    this.dot = app.renderer.generateTexture(dg);
    const sg = new Graphics().star(10, 10, 5, 10, 4.5).fill(0xffffff);
    this.starTex = app.renderer.generateTexture(sg);
    this.ownTex.push(this.dot, this.starTex);
    dg.destroy();
    sg.destroy();


    await Promise.all([loadArt(), loadBgMeta()]);
    if (this.destroyed) return;
    this.coinTex = art('coin') ?? this.dot;
    this.starTex = art('star') ?? this.starTex;
    this.drawBg();
    try {
      const base = import.meta.env.BASE_URL;
      for (const k of ['normal', 'happy', 'sad', 'blink']) this.catTex[k] = await Assets.load(`${base}cats/${k}.png`);
      const cat = new Sprite(this.catTex.normal);
      cat.anchor.set(0.5, 1);
      cat.width = 76;
      cat.scale.y = cat.scale.x;
      cat.position.set(W - 50, this.H - 14);
      this.cat = cat;
      this.layerBg.addChild(cat);
    } catch {
      /* 猫の画像が読めなくても遊べる */
    }
    this.layerB.addChild(this.trails);
    this.setupSling();
    this.layerTop.addChild(this.touch, this.aim, this.bandBack, this.slingWood, this.bandFront, this.pouchSpr, this.sling, this.pouchBall, this.hud);
    for (const k of this.s.loadout) {
      const sb = artSprite(k, 28);
      this.slotBalls.push(sb);
      this.layerTop.addChild(sb);
    }
    this.comboText = new Text({
      text: '',
      style: { fontSize: 44, fontWeight: '900', fill: 0xf6c94c, stroke: { color: INK, width: 7 }, fontFamily: FONT },
    });
    this.comboText.anchor.set(0.5);
    this.comboText.position.set(W / 2, this.H * 0.3);
    this.comboText.alpha = 0;
    this.layerTop.addChild(this.comboText);
    this.ballName = new Text({
      text: '',
      style: { fontSize: 13, fontWeight: '900', fill: CREAM, stroke: { color: INK, width: 4 }, fontFamily: FONT },
    });
    this.ballName.anchor.set(0, 1);
    this.layerTop.addChild(this.ballName);
    this.hpText = new Text({
      text: '',
      style: { fontSize: 12, fontWeight: '900', fill: CREAM, stroke: { color: INK, width: 3 }, fontFamily: FONT },
    });
    this.hpText.anchor.set(0.5, 0.5);
    this.layerTop.addChild(this.hpText);
    this.hintText = new Text({
      text: 'はなすと やめる',
      style: { fontSize: 12, fontWeight: '900', fill: CREAM, stroke: { color: INK, width: 4 }, fontFamily: FONT },
    });
    this.hintText.anchor.set(0.5, 0);
    this.hintText.visible = false;
    this.layerTop.addChild(this.hintText);
    if (this.o.stage.index === 0) {
      this.guide = new Text({
        text: 'ゴムを下にひいて\nはなすと 玉がとぶ',
        style: { fontSize: 16, fontWeight: '900', fill: CREAM, stroke: { color: INK, width: 5 }, fontFamily: FONT, align: 'center', lineHeight: 22 },
      });
      this.guide.anchor.set(0.5, 1);
      this.layerTop.addChild(this.guide);
    }
    this.banner = new Text({
      text: '',
      style: { fontSize: 34, fontWeight: '900', fill: 0xfff8e7, stroke: { color: 0xc0434e, width: 8 }, fontFamily: FONT },
    });
    this.banner.anchor.set(0.5);
    this.banner.position.set(W / 2, this.H * 0.22);
    this.banner.alpha = 0;
    this.layerTop.addChild(this.banner);

    this.bindInput(app.canvas);
    const onResize = () => this.resize();
    window.addEventListener('resize', onResize);
    this.cleanup.push(() => window.removeEventListener('resize', onResize));
    app.ticker.add((tk) => this.frame(Math.min(0.05, tk.deltaMS / 1000)));
    this.pushHud(true);
  }

  /** 画面に合わせた倍率と位置。横長でも下が切れないよう、高さが足りなければ高さに合わせて左右を空ける。 */
  private fit(w: number, hh: number, keepH = false): void {
    if (!keepH) {
      this.scale = Math.min(w / W, hh / 560);
      this.H = Math.min(780, Math.max(560, hh / this.scale));
    } else this.scale = Math.min(w / W, hh / this.H);
    this.offX = Math.max(0, (w - W * this.scale) / 2);
    this.offY = Math.max(0, (hh - this.H * this.scale) / 2);
  }

  private resize(): void {
    if (!this.app || this.destroyed) return;
    const { host } = this.o;
    const w = host.clientWidth;
    const hh = host.clientHeight;
    this.app.renderer.resize(w, hh);
    this.fit(w, hh, true);
    this.world.scale.set(this.scale);
    this.world.position.set(this.offX, this.offY);
  }

  private drawBg(): void {
    const world = bgOf(this.o.stage.world);
    const tint = BG_TINT[this.o.stage.world] ?? 0xffffff;
    const bgTex = art('bg' + world) ?? art('bg0');
    if (bgTex) {
      // 画像（幅 W）の赤いリボンを「おうちの線」(baseY) に合わせる。足りない上のぶんは、画像の最上段の色でうめる
      const wi = bgTex === art('bg' + world) ? world : 0;
      const h = (bgTex.height / bgTex.width) * W;
      const ribbon = bgMeta.ribbon[wi] ?? 0.68;
      const top = bgMeta.top[wi] ?? '#cde9f6';
      // 画像のいちばん上に単色の帯があれば、帯の下から使う（帯と絵の境目が横線に見えるため）
      const cutPx = Math.round((bgMeta.cut[wi] ?? 0) * bgTex.source.height);
      const src = bgTex.source;
      const body = cutPx > 0 ? new Texture({ source: src, frame: new Rectangle(0, cutPx, src.width, src.height - cutPx) }) : bgTex;
      const bg = new Sprite(body);
      bg.width = W;
      bg.height = h * (1 - cutPx / src.height);
      bg.y = this.s.baseY - ribbon * h + (cutPx / src.height) * h;
      // 上の空きは、画像のいちばん上の 1 行を縦に伸ばしてうめる（単色だと画像との境目に線が出る）
      const topH = Math.max(0, bg.y) + 2;
      const fill = new Graphics().rect(0, 0, W, topH).fill(parseInt(top.slice(1), 16));
      const rowTex = new Texture({ source: src, frame: new Rectangle(0, cutPx + 1, src.width, 1) });
      const row = new Sprite(rowTex);
      row.width = W;
      row.height = topH;
      // 6 ワールド目からは同じ絵に色をかけて、夕方・夜などにする
      fill.tint = tint;
      row.tint = tint;
      bg.tint = tint;
      this.layerBg.addChild(fill, row, bg);
    }
    // 横長の画面で、はみ出した飾りが見えないように切りとる
    const m = new Graphics().rect(0, 0, W, this.H).fill(0xffffff);
    this.layerBg.addChild(m);
    this.layerBg.mask = m;
  }

  /** パチンコの木・袋・ゴムの画像を置く。ゴムの付け根（先端）の位置はここで決める。 */
  private setupSling(): void {
    const { x, y } = this.s.sling;
    this.slingTips = { lx: x - 24, rx: x + 24, ty: y - 14 };
    const wt = art('sling');
    if (wt) {
      this.slingWood.texture = wt;
      this.slingWood.anchor.set(0.5, 0.5);
      this.slingWood.scale.set(SLING_H / wt.height);
      this.slingWood.position.set(x, y + SLING_DY0);
    }
    const pt = art('pouch');
    if (pt) {
      this.pouchSpr.texture = pt;
      this.pouchSpr.anchor.set(0.5);
      this.pouchSpr.scale.set(34 / Math.max(pt.width, pt.height));
    }
    const bt = art('band');
    for (const b of [this.bandBack, this.bandFront]) {
      if (bt) b.texture = bt;
      b.anchor.set(0, 0.5);
    }
  }

  private placeBand(b: Sprite, x0: number, y0: number, x1: number, y1: number, thick: number): void {
    b.position.set(x0, y0);
    b.rotation = Math.atan2(y1 - y0, x1 - x0);
    b.width = Math.hypot(x1 - x0, y1 - y0);
    b.height = thick;
  }

  // ---------- 玉のスロット（左下。タップで切りかえ） ----------
  private slotPos(i: number): { x: number; y: number } {
    return { x: 32 + i * 46, y: this.H - 64 };
  }

  /** タップした位置にいちばん近いスロット（半径 26 以内）。隣と重なるところでも近いほうを選ぶ。 */
  private slotAt(x: number, y: number): number {
    let best = -1;
    let bd = 26 * 26;
    for (let i = 0; i < this.s.loadout.length; i++) {
      const c = this.slotPos(i);
      const d2 = (x - c.x) ** 2 + (y - c.y) ** 2;
      if (d2 <= bd) {
        bd = d2;
        best = i;
      }
    }
    return best;
  }

  private pickSlot(i: number): void {
    if (selectBall(this.s, i)) {
      sfx.click();
      haptic('tick');
    }
  }

  // ---------- 入力 ----------
  private bindInput(cv: HTMLCanvasElement): void {
    const toLocal = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return { x: (e.clientX - r.left - this.offX) / this.scale, y: (e.clientY - r.top - this.offY) / this.scale };
    };
    let pid = -1;
    const down = (e: PointerEvent) => {
      if (this.paused || this.s.done) return;
      const p = toLocal(e);
      const slot = this.slotAt(p.x, p.y);
      if (this.pulling) {
        // 引いている間に、別の指でスロットをタップしたら切りかえ
        if (slot >= 0) this.pickSlot(slot);
        return;
      }
      // 画面のどこからでも引ける（引きはじめた点からの動きでねらう）
      cv.setPointerCapture(e.pointerId);
      pid = e.pointerId;
      this.slotTap = slot;
      this.pulling = true;
      this.atMax = false;
      this.startX = p.x;
      this.startY = p.y;
      this.pull = { x: 0, y: 0 };
      haptic('tick');
    };
    const move = (e: PointerEvent) => {
      if (!this.pulling || e.pointerId !== pid) return;
      const p = toLocal(e);
      let dx = p.x - this.startX;
      let dy = p.y - this.startY;
      const len = Math.hypot(dx, dy);
      if (len > MAX_PULL) {
        dx = (dx / len) * MAX_PULL;
        dy = (dy / len) * MAX_PULL;
      }
      this.pull = { x: dx, y: dy };
    };
    const up = (e: PointerEvent) => {
      if (!this.pulling || e.pointerId !== pid) return;
      this.pulling = false;
      sfx.pullStop();
      const len = Math.hypot(this.pull.x, this.pull.y);
      const valid = len >= 14 && this.pull.y > len * 0.2;
      const tapped = this.slotTap;
      this.slotTap = -1;
      if (!valid && len < TAP_SLOP && tapped >= 0) {
        // スロットをタップした（ほとんど動かしていない）→ 玉を切りかえ
        this.pickSlot(tapped);
        this.pouch.x = this.pull.x;
        this.pouch.y = this.pull.y;
        this.pouch.vx = this.pouch.vy = 0;
        this.pull = { x: 0, y: 0 };
        return;
      }
      if (!valid) {
        if (len >= 6) sfx.cancel();
        // 袋が戻る（ゆるむ）
        this.pouch.x = this.pull.x;
        this.pouch.y = this.pull.y;
        this.pouch.vx = this.pouch.vy = 0;
        this.pull = { x: 0, y: 0 };
        return;
      }
      const p01 = len / MAX_PULL;
      const dx = -this.pull.x / len;
      const dy = -this.pull.y / len;
      this.pouch.x = this.pull.x;
      this.pouch.y = this.pull.y;
      this.pouch.vx = this.pouch.vy = 0;
      this.pull = { x: 0, y: 0 };
      if (!canFire(this.s)) {
        // 装てんがもうすぐ終わるなら、その向き・強さで撃つ予約をする（離すのが少し早くても無駄にしない）
        if (this.s.done) return; // 戦闘が終わったあとに離しても、撃てない音は鳴らさない
        if (this.s.reloadT <= FIRE_BUFFER) this.queued = { dx, dy, p01 };
        else sfx.denied();
        return;
      }
      this.shoot(dx, dy, p01);
    };
    // 着信や通知・ジェスチャーで指が取り上げられたときは撃たずに、引くのをやめる
    const cancel = (e: PointerEvent) => {
      if (!this.pulling || e.pointerId !== pid) return;
      this.dropPull();
    };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', cancel);
    if (testMode) this.installQaKeys();
    this.cleanup.push(() => {
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', cancel);
    });
  }

  private shoot(dx: number, dy: number, p01: number): void {
    if (!fire(this.s, dx, dy, p01)) return;
    if (this.guide) {
      this.guide.destroy();
      this.guide = null;
    }
    sfx.release(p01);
    haptic(p01 > 0.9 ? 'medium' : 'light');
    if (prefs.shake) this.shake = Math.max(this.shake, 2 + p01 * 2);
  }

  // ---------- 毎フレーム ----------
  private frame(dtIn: number): void {
    if (this.destroyed) return;
    // テスト用モードのコマ送り・スロー・早送り（docs/quality-bar.md の「動きの点検」で使う）
    let dt = dtIn;
    let runs = 1;
    if (this.qaFreeze) {
      dt = this.qaStep > 0 ? 1 / 60 : 0;
      if (this.qaStep > 0) this.qaStep--;
    } else if (this.qaSpeed < 1) dt *= this.qaSpeed;
    else runs = this.qaSpeed;
    if (!this.paused && dt > 0) {
      for (let r = 0; r < runs; r++) {
        if (this.stopT > 0) this.stopT -= dt;
        else {
          step(this.s, dt);
          this.handleEvents(this.s.events);
          if (this.queued && canFire(this.s)) {
            const q = this.queued;
            this.queued = null;
            if (!this.pulling) this.shoot(q.dx, q.dy, q.p01);
          }
        }
      }
    }
    this.syncViews(dt);
    this.drawSling(dt);
    this.updateFx(dt);
    // 画面の揺れ
    if (REDUCED_MOTION) this.shake = 0;
    this.shake *= 0.86;
    if (this.shake < 0.05) this.shake = 0;
    // 揺れは背景より上の層だけを動かす。全体を動かすと、画面の端に背景の外側（白い帯）が見えるため
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    for (const l of [this.layerE, this.layerB, this.layerFx, this.layerTop]) l.position.set(sx, sy);
    // 猫の表情
    if (this.cat) {
      this.catT -= dt;
      if (this.catT <= 0) this.cat.texture = this.catTex.normal;
    }
    this.hudT += dt;
    if (this.hudT > 0.1) {
      this.hudT = 0;
      this.pushHud(false);
    }
    // 一時停止のあいだは結果画面へ進まない（勝った瞬間に止めても、つづけるを押すまで待つ）
    if (this.s.done && !this.ended && !this.paused) {
      this.endT += dt;
      if (this.endT > (this.s.done === 'win' ? 1.6 : 1.3) && this.coins.length === 0) this.finish();
      else if (this.endT > 3) this.finish();
    }
  }

  private pushHud(force: boolean): void {
    const s = this.s;
    void force;
    const b = s.enemies.find((e) => e.kind === 'boss');
    this.o.onHud({ kills: s.kills, total: s.total, cleared: s.cleared, waves: s.stage.spawns.length, baseHp: s.baseHp, baseMax: s.baseMax, boss: b ? { hp: b.hp, max: b.maxHp } : null });
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    const s = this.s;
    this.o.onEnd({ win: s.done === 'win', gold: s.gold, kills: s.kills, total: s.total, hpRatio: s.baseHp / s.baseMax, leaked: s.leaked });
  }

  private handleEvents(evs: Ev[]): void {
    let hits = 0;
    for (const e of evs) {
      switch (e.t) {
        case 'hit': {
          hits++;
          const v = this.findView(e.enemy);
          if (v) v.sq = 1;
          this.impact(e.x, e.y, e.dmg >= this.o.stats.power * 1.5);
          const big = e.dmg >= this.o.stats.power * 1.5;
          // 壁で跳ねてから当てた数字はオレンジ（倍率が高いほど少し大きい）
          const col = e.front ? 0xdfe7ee : e.mul > 1 ? bounceColor(e.mul) : big ? 0xffd166 : 0xffffff;
          this.floatText(e.x, e.y - 8, String(e.dmg), col, 15 + Math.min(12, Math.log2(e.dmg + 1) * 1.5) + (e.mul > 1 ? (e.mul - 1) * 6 : 0));
          if (e.front) sfx.shield();
          else sfx.hit(e.combo);
          haptic('light');
          if (e.combo >= 3) {
            this.comboN = e.combo;
            this.comboT = 1.1;
            this.comboText.text = `×${e.combo}`;
          }
          break;
        }
        case 'kill': {
          this.puff(e.x, e.y, e.big ? 1.6 : 1);
          this.burst(e.x, e.y, e.big ? 18 : 9, parseInt(ENEMY_COLOR[e.kind].slice(1), 16), 190, 0.6, this.starTex);
          this.spawnCoins(e.x, e.y, e.gold);
          sfx.kill(e.big);
          haptic(e.big ? 'heavy' : 'medium');
          if (prefs.shake) this.shake = Math.max(this.shake, e.big ? 7 : 2.5);
          if (e.big) this.stopT = 0.06; // ヒットストップは撃破か大ダメージだけ
          if (this.cat && this.catT <= 0) {
            this.cat.texture = this.catTex.happy ?? this.catTex.normal;
            this.catT = 0.8;
          }
          break;
        }
        case 'wall': {
          sfx.wall(e.walls);
          // 壁に当たったところで、その場で「×1.3」とはじける（上から流れない）
          const lx = Math.min(W - 24, Math.max(24, e.x));
          const ly = Math.min(this.H - 120, Math.max(16, e.y));
          this.popText(lx, ly, `×${e.mul.toFixed(1)}`, bounceColor(e.mul), 15 + Math.min(6, e.walls * 1.2));
          break;
        }
        case 'burst':
          sfx.burst();
          break;
        case 'leak':
          this.hurtT = 0.6;
          this.burst(e.x, e.y, 14, 0xe0525e, 160, 0.5);
          sfx.leak();
          haptic('heavy');
          if (prefs.shake) this.shake = Math.max(this.shake, 9);
          if (this.cat) {
            this.cat.texture = this.catTex.sad ?? this.catTex.normal;
            this.catT = 1.2;
          }
          break;
        case 'chain':
          this.bolt(e.x1, e.y1, e.x2, e.y2);
          break;
        case 'boom':
          this.shockwave(e.x, e.y, e.r);
          sfx.boom();
          haptic('heavy');
          if (prefs.shake) this.shake = Math.max(this.shake, 8);
          break;
        case 'end':
          if (e.win) {
            sfx.win();
            haptic('success');
            for (let i = 0; i < 4; i++) this.burst(40 + i * 90, this.H * 0.45, 22, [0xf6c94c, 0xf59aae, 0xa8dcf0, 0x8cc46a][i], 260, 1.4, this.starTex);
            if (this.cat) {
              this.cat.texture = this.catTex.happy ?? this.catTex.normal;
              this.catT = 3;
            }
          } else {
            sfx.lose();
          }
          break;
        default:
          break;
      }
    }
    void hits;
  }

  private findView(id: number): EView | undefined {
    return this.views.get(id);
  }

  private syncViews(dt: number): void {
    const s = this.s;
    const seen = new Set<number>();
    for (const e of s.enemies) {
      seen.add(e.id);
      let v = this.views.get(e.id);
      if (!v) {
        v = makeEnemyView(e);
        this.views.set(e.id, v);
        this.layerE.addChild(v.c);
        if (e.kind === 'boss' && !this.bossSeen) {
          this.bossSeen = true;
          this.banner.text = 'ボスがきた！';
          this.bannerT = 1.8;
          haptic('heavy');
        }
      }
      v.c.position.set(e.x, e.y);
      const near = s.baseY - (e.y + e.r) < DANGER_DIST;
      v.warn.visible = near && Math.sin(performance.now() / 110) > -0.3;
      v.sq = Math.max(0, v.sq - dt * 6);
      const breathe = Math.sin(performance.now() / 260 + v.ph) * 0.03;
      v.c.scale.set(1 + 0.16 * v.sq - breathe, 1 - 0.16 * v.sq + breathe);
      // 当たった瞬間は赤みを帯びさせる（加算合成はスマホの WebGL で画面全体が白くなるので使わない）
      v.body.tint = e.flash > 0 ? 0xff9a8a : e.slow > 0 ? 0xa8d8ff : 0xffffff;
      if (v.hp !== e.hp) {
        v.hp = e.hp;
        v.bar.clear();
        if (e.hp < e.maxHp) {
          const w = e.r * 1.6;
          const y = e.r + 8;
          v.bar.roundRect(-w / 2, y, w, 6, 3).fill(0xfff8e7).stroke({ width: 1.4, color: INK });
          v.bar.roundRect(-w / 2 + 1, y + 1, Math.max(1, ((w - 2) * e.hp) / e.maxHp), 4, 2).fill(e.hp / e.maxHp > 0.35 ? 0x8cc46a : 0xe8806a);
        }
      }
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        v.c.destroy({ children: true });
        this.views.delete(id);
      }
    }
    // 玉
    const bseen = new Set<number>();
    this.trails.clear();
    for (const b of s.balls) {
      bseen.add(b.id);
      let g = this.bviews.get(b.id);
      if (!g) {
        g = artSprite(b.kind, BALL_R * 2.2);
        this.bviews.set(b.id, g);
        this.layerB.addChild(g);
        this.trailPts.set(b.id, []);
      }
      g.position.set(b.x, b.y);
      g.rotation += 0.2;
      const tp = this.trailPts.get(b.id)!;
      tp.push({ x: b.x, y: b.y });
      if (tp.length > 9) tp.shift();
      if (tp.length > 1) {
        this.trails.moveTo(tp[0].x, tp[0].y);
        for (let i = 1; i < tp.length; i++) this.trails.lineTo(tp[i].x, tp[i].y);
        // 壁で跳ねるほど、軌跡が太く・オレンジになる（いま何倍かが見てわかる）
        if (b.walls > 0) this.trails.stroke({ width: 6 + Math.min(5, b.walls * 1.2), color: bounceColor(bounceMul(b.walls)), alpha: 0.55, cap: 'round', join: 'round' });
        else this.trails.stroke({ width: 6, color: BALL_ART[b.kind].fill, alpha: 0.4, cap: 'round', join: 'round' });
      }
    }
    for (const [id, g] of this.bviews) {
      if (!bseen.has(id)) {
        g.destroy();
        this.bviews.delete(id);
        this.trailPts.delete(id);
      }
    }
  }

  private drawSling(dt: number): void {
    const s = this.s;
    const sl = s.sling;
    // 袋の位置（引いている間は指に付き、離したらバネで戻る）
    const pm = this.pouch;
    if (this.pulling) {
      pm.x = this.pull.x;
      pm.y = this.pull.y;
      pm.vx = pm.vy = 0;
    } else {
      const k = 1500;
      const c = 17;
      pm.vx += (-k * pm.x - c * pm.vx) * dt;
      pm.vy += (-k * pm.y - c * pm.vy) * dt;
      pm.x += pm.vx * dt;
      pm.y += pm.vy * dt;
    }
    const len = Math.hypot(pm.x, pm.y);
    const p01 = this.pulling ? Math.min(1, len / MAX_PULL) : 0;
    if (this.pulling) {
      sfx.pull(p01);
      const mx = p01 >= 0.98;
      if (mx && !this.atMax) {
        this.atMax = true;
        sfx.max();
        haptic('medium');
      }
      if (!mx) this.atMax = false;
    }
    const { lx, rx, ty } = this.slingTips;
    const px = sl.x + pm.x;
    const py = sl.y + pm.y;
    // ゴム（引くほど細く。画像を 2 点のあいだに伸ばす）
    const bw = Math.max(4, 8.5 - p01 * 4);
    this.placeBand(this.bandBack, lx, ty, px - 6, py, bw);
    this.placeBand(this.bandFront, rx, ty, px + 6, py, bw);
    const g = this.sling;
    g.clear();
    // 袋と玉
    const ready = canFire(s);
    this.pouchSpr.position.set(px, py + 2);
    if (!s.done) {
      const kind = nextBallKind(s);
      // 装てん中は玉が小さく、だんだん大きくなる
      const t = ready ? 1 : 1 - s.reloadT / Math.max(0.05, s.stats.reload);
      const r = BALL_R * (ready ? 1 : 0.35 + 0.5 * t);
      const bt = art(kind);
      if (bt) this.pouchBall.texture = bt;
      this.pouchBall.scale.set((r * 2.2) / Math.max(bt?.width ?? 1, bt?.height ?? 1));
      this.pouchBall.position.set(px, py - 3);
      this.pouchBall.alpha = ready ? 1 : 0.55;
      this.pouchBall.visible = true;
    } else this.pouchBall.visible = false;
    // 引く強さの輪（袋のまわり）
    if (this.pulling && len >= TAP_SLOP) {
      g.circle(px, py, 24).stroke({ width: 5, color: INK, alpha: 0.25 });
      const col = p01 >= 0.98 ? 0xf6c94c : 0xfff8e7;
      // arc の前に moveTo が要る（無いと画面の左上 (0,0) から線が引かれる）
      g.moveTo(px, py - 24).arc(px, py, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p01).stroke({ width: 3.5, color: col, cap: 'round' });
      if (this.atMax) {
        const pulse = 1 + Math.sin(performance.now() / 70) * 0.1;
        g.circle(px, py, 30 * pulse).stroke({ width: 2.5, color: 0xf6c94c, alpha: 0.9 });
      }
    }
    // 再装填の輪（パチンコの根もと）
    if (!ready && !s.done) {
      const t = 1 - s.reloadT / Math.max(0.05, s.stats.reload);
      g.moveTo(sl.x, sl.y + 6 - 31).arc(sl.x, sl.y + 6, 31, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t).stroke({ width: 3, color: 0xfff8e7, alpha: 0.9, cap: 'round' });
    }

    // 指の位置の目じるし（どこから引いても分かるように: 押した点 → 今の指）
    const tg = this.touch;
    tg.clear();
    if (this.pulling && !s.done) {
      const fx = this.startX + this.pull.x;
      const fy = this.startY + this.pull.y;
      tg.circle(this.startX, this.startY, 12).fill({ color: 0xfff8e7, alpha: 0.35 }).stroke({ width: 2, color: INK, alpha: 0.45 });
      if (len >= TAP_SLOP) {
        const n = Math.floor(len / 9);
        for (let i = 1; i < n; i++) {
          const k = i / n;
          tg.circle(this.startX + this.pull.x * k, this.startY + this.pull.y * k, 1.8).fill({ color: INK, alpha: 0.35 });
        }
        tg.circle(fx, fy, 9).fill({ color: 0xfff8e7, alpha: 0.55 }).stroke({ width: 2, color: INK, alpha: 0.55 });
      }
    }

    // 狙い線（インクの点。暗い背景でも見えるように白いふち）
    const a = this.aim;
    a.clear();
    if (this.pulling && len >= 14 && this.pull.y > len * 0.2 && !s.done) {
      const l01 = Math.min(1, len / MAX_PULL);
      const sp = MIN_SPEED + (s.stats.speed - MIN_SPEED) * l01;
      const vx = (-this.pull.x / len) * sp;
      const vy = (-this.pull.y / len) * sp;
      const aimLv = s.stats.aim;
      const r = preview(s, vx, vy, aimLv === 0 ? 0 : aimLv, aimLv === 0 ? 0.6 : 1.9);
      const n = r.pts.length;
      const step = 2;
      for (let i = 0; i < n; i += step) {
        const k = i / Math.max(1, n);
        const rad = 3.6 - k * 1.6;
        const al = 0.95 - k * 0.6;
        a.circle(r.pts[i].x, r.pts[i].y, rad + 1.3).fill({ color: 0xfff8e7, alpha: al * 0.9 });
        a.circle(r.pts[i].x, r.pts[i].y, rad).fill({ color: INK, alpha: al });
      }
      // 壁で跳ねるところに丸と倍率（どの角度なら何倍で当たるかを考えられるように）
      let li = 0;
      for (const w of r.walls) {
        if (li >= 6) break;
        const col = bounceColor(w.mul);
        a.circle(w.x, w.y, 6.5).fill({ color: 0xfff8e7, alpha: 0.9 }).stroke({ width: 2.5, color: col });
        const t = this.aimLabel(li++);
        t.text = `×${w.mul.toFixed(1)}`;
        t.style.fill = col;
        t.position.set(Math.min(W - 20, Math.max(20, w.x + (w.x < W / 2 ? 16 : w.x > W / 2 + 1 ? -16 : 0))), Math.max(12, w.y + (w.y < 20 ? 14 : -12)));
        t.visible = true;
      }
      for (let i = li; i < this.aimLabels.length; i++) this.aimLabels[i].visible = false;
      for (const [id, v] of this.views) v.ring.visible = id === r.firstHit;
    } else {
      for (const v of this.views.values()) v.ring.visible = false;
      for (const t of this.aimLabels) t.visible = false;
    }
    // ねらいの輪はゆっくり回す
    for (const v of this.views.values()) if (v.ring.visible) v.ring.rotation += dt * 1.6;
    // 上や横に引いている（＝離すと発射しない）ときの案内
    const cancelling = this.pulling && len >= 14 && this.pull.y <= len * 0.2 && !s.done;
    this.hintText.visible = cancelling;
    if (cancelling) this.hintText.position.set(Math.min(W - 50, Math.max(50, px)), Math.min(this.H - 18, py + 18));

    // HUD（おうちの耐久・玉のスロット）
    const h = this.hud;
    h.clear();
    const hy = this.H - 26;
    const x0 = 40; // 左端のハートの右から、右下の猫の手前まで
    const wBar = 222;
    const ratio = Math.max(0, s.baseHp / s.baseMax);
    // 紙のラベル
    h.roundRect(x0, hy, wBar, 14, 7).fill(0xfff8e7).stroke({ width: 2, color: INK });
    const fillCol = ratio > 0.5 ? 0x8cc46a : ratio > 0.25 ? 0xf6c94c : 0xe0525e;
    if (ratio > 0) h.roundRect(x0 + 2, hy + 2, Math.max(4, (wBar - 4) * ratio), 10, 5).fill(fillCol);
    h.roundRect(x0 + 4, hy + 3, Math.max(0, (wBar - 8) * ratio), 3, 1.5).fill({ color: 0xffffff, alpha: 0.45 });
    // 傷ついた直後・残りわずかのときは光らせる
    this.hurtT = Math.max(0, this.hurtT - dt);
    const low = ratio <= 0.25 && !s.done;
    if (this.hurtT > 0 || low) {
      const al = this.hurtT > 0 ? this.hurtT / 0.6 : 0.35 + 0.35 * Math.sin(performance.now() / 160);
      h.roundRect(x0 - 3, hy - 3, wBar + 6, 20, 10).stroke({ width: 3, color: 0xe0525e, alpha: Math.max(0, al) });
    }
    // ハート
    const hcy = hy + 7;
    const beat = this.hurtT > 0 ? 1 + this.hurtT * 0.4 : 1;
    if (!this.heartSpr) {
      this.heartSpr = artSprite('heart', 26);
      this.layerTop.addChild(this.heartSpr);
    }
    const ht = this.heartSpr.texture;
    this.heartSpr.scale.set(((26 * beat) / Math.max(ht.width, ht.height)) || 0);
    this.heartSpr.position.set(x0 - 14, hcy);
    const hpStr = `${s.baseHp}/${s.baseMax}`;
    if (this.hpText.text !== hpStr) this.hpText.text = hpStr;
    this.hpText.position.set(x0 + wBar / 2, hy + 7);
    // 敵がおうちの線に近いときはリボンを赤く光らせる
    let danger = false;
    for (const e of s.enemies) if (s.baseY - (e.y + e.r) < DANGER_DIST) danger = true;
    if (danger && !s.done) {
      const al = 0.4 + 0.3 * Math.sin(performance.now() / 110);
      h.rect(0, s.baseY - 5, W, 10).fill({ color: 0xe0525e, alpha: al });
    }
    // 玉のスロット（木のボタン。えらんでいる玉は大きく、金色のふち）
    for (let i = 0; i < s.loadout.length; i++) {
      const on = s.sel === i;
      const c = this.slotPos(i);
      h.circle(c.x + 1.5, c.y + 3, 21).fill({ color: INK, alpha: 0.25 });
      h.circle(c.x, c.y, 21).fill(on ? 0xfff8e7 : 0xe9d6b8).stroke({ width: on ? 3 : 2, color: INK });
      if (on) h.circle(c.x, c.y, 24.5).stroke({ width: 3, color: 0xf6c94c });
      this.slotBalls[i].visible = true;
      this.slotBalls[i].position.set(c.x, c.y);
      const sbt = this.slotBalls[i].texture;
      this.slotBalls[i].scale.set(((on ? 36 : 28) / Math.max(sbt.width, sbt.height)) || 0);
      this.slotBalls[i].alpha = on ? 1 : 0.8;
    }
    const last = this.slotPos(0);
    const name = BALL_INFO[nextBallKind(s)].name;
    if (this.ballName.text !== name) this.ballName.text = name;
    this.ballName.position.set(8, last.y - 27);
    // ボス登場の文字
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      this.banner.alpha = Math.min(1, this.bannerT * 2.5);
      this.banner.scale.set(1 + Math.max(0, this.bannerT - 1.5) * 1.5);
      this.banner.rotation = Math.sin(this.bannerT * 9) * 0.03;
    } else this.banner.alpha = 0;
    // 連続ヒットの表示
    if (this.comboT > 0) {
      this.comboT -= dt;
      this.comboText.alpha = Math.min(1, this.comboT * 3);
      this.comboText.scale.set(1 + Math.max(0, this.comboT - 0.9) * 2.5 + Math.min(0.5, this.comboN * 0.03));
      this.comboText.rotation = -0.08;
    } else this.comboText.alpha = 0;
  }

  // ---------- 演出 ----------
  private burst(x: number, y: number, n: number, color: number, speed: number, life: number, tex: Texture = this.dot): void {
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 300) return;
      const sp = this.partFree.pop() ?? new Sprite(tex);
      sp.texture = tex;
      sp.rotation = Math.random() * 6.28;
      sp.anchor.set(0.5);
      // 絵の星（256px の生成画像）は色をかけると濁るので、そのままの色で出す。
      // 大きさも元の 20px の星に合わせる（そのまま出すと敵の何倍もの大きさになる）。
      const isArt = tex !== this.dot && tex.width > 32;
      sp.tint = isArt ? 0xffffff : color;
      sp.alpha = 1;
      sp.visible = true;
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const unit = isArt ? 20 / Math.max(tex.width, tex.height) : 1;
      const sc = (0.25 + Math.random() * 0.45) * unit;
      sp.scale.set(sc);
      sp.position.set(x, y);
      this.layerFx.addChild(sp);
      this.parts.push({ s: sp, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: life * (0.6 + Math.random() * 0.6), max: life, g: 260, shrink: true });
    }
  }

  /** 当たったときの「パン！」の線（マンガの効果線）。 */
  private impact(x: number, y: number, big: boolean): void {
    const g = new Graphics();
    const n = big ? 8 : 6;
    const r0 = big ? 10 : 8;
    const r1 = big ? 22 : 16;
    const off = Math.random() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2;
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0).lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    }
    g.stroke({ width: big ? 3 : 2.4, color: INK, cap: 'round' });
    g.position.set(x, y);
    this.layerFx.addChild(g);
    this.tween(0.18, (k) => {
      g.scale.set(0.7 + k * 0.6);
      g.alpha = 1 - k;
    }, () => g.destroy());
  }

  /** たおしたときのけむり（ぽふっ）。 */
  private puff(x: number, y: number, sc: number): void {
    const g = new Graphics();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.circle(Math.cos(a) * 12, Math.sin(a) * 12, 9).fill(0xfff8e7).stroke({ width: 1.6, color: INK, alpha: 0.6 });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.circle(Math.cos(a) * 12, Math.sin(a) * 12, 7.6).fill(0xfff8e7);
    }
    g.circle(0, 0, 12).fill(0xfff8e7);
    g.position.set(x, y);
    g.scale.set(0.4 * sc);
    this.layerFx.addChild(g);
    this.tween(0.38, (k) => {
      g.scale.set((0.4 + k * 0.9) * sc);
      g.alpha = 1 - k * k;
      g.rotation = k * 0.5;
    }, () => g.destroy());
  }

  /** 短い動き（k は 0→1）。終わったら done。 */
  private tween(dur: number, fn: (k: number) => void, done: () => void): void {
    let t = 0;
    const tick = (tk: { deltaMS: number }) => {
      t += tk.deltaMS / 1000;
      if (this.destroyed) {
        this.app?.ticker.remove(tick);
        return;
      }
      fn(Math.min(1, t / dur));
      if (t >= dur) {
        this.app.ticker.remove(tick);
        done();
      }
    };
    this.app.ticker.add(tick);
  }

  private shockwave(x: number, y: number, r: number): void {
    const g = new Graphics().circle(0, 0, r).stroke({ width: 8, color: INK, alpha: 0.5 }).circle(0, 0, r).stroke({ width: 5, color: 0xf6c94c });
    g.position.set(x, y);
    g.scale.set(0.2);
    this.layerFx.addChild(g);
    let t = 0;
    const tick = (tk: { deltaMS: number }) => {
      t += tk.deltaMS / 1000;
      g.scale.set(0.2 + t * 4);
      g.alpha = Math.max(0, 1 - t * 3.2);
      if (t > 0.32 || this.destroyed) {
        this.app?.ticker.remove(tick);
        g.destroy();
      }
    };
    this.app.ticker.add(tick);
    this.burst(x, y, 16, 0xff9f1c, 240, 0.5);
  }

  private bolt(x1: number, y1: number, x2: number, y2: number): void {
    const g = new Graphics();
    const pts = [x1, y1];
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      pts.push(x1 + (x2 - x1) * t + (Math.random() - 0.5) * 14, y1 + (y2 - y1) * t + (Math.random() - 0.5) * 14);
    }
    pts.push(x2, y2);
    for (const [w, c, al] of [
      [5, INK, 0.6],
      [2.5, 0xf6c94c, 1],
    ] as const) {
      g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.stroke({ width: w, color: c, alpha: al, join: 'round', cap: 'round' });
    }
    this.layerFx.addChild(g);
    let t = 0;
    const tick = (tk: { deltaMS: number }) => {
      t += tk.deltaMS / 1000;
      g.alpha = Math.max(0, 1 - t * 5);
      if (t > 0.2 || this.destroyed) {
        this.app?.ticker.remove(tick);
        g.destroy();
      }
    };
    this.app.ticker.add(tick);
  }

  private aimLabel(i: number): Text {
    while (this.aimLabels.length <= i) {
      const t = new Text({ text: '', style: { fontFamily: FONT, fontWeight: '900', fontSize: 13, fill: CREAM, stroke: { color: INK, width: 4 } } });
      t.anchor.set(0.5);
      t.visible = false;
      this.layerTop.addChild(t);
      this.aimLabels.push(t);
    }
    return this.aimLabels[i];
  }

  /** その場ではじけて消える文字（動かない）。壁の倍率に使う */
  private popText(x: number, y: number, str: string, color: number, size: number): void {
    this.floatText(x, y, str, color, size);
    const e = this.texts[this.texts.length - 1];
    e.vy = 0;
    e.pop = 0.6;
    e.max = 0.6;
    e.life = 0.6;
    e.t.position.set(x, y);
  }

  private floatText(x: number, y: number, str: string, color: number, size: number): void {
    if (this.texts.length > 26) {
      const old = this.texts.shift()!;
      old.t.visible = false;
      this.textFree.push(old.t);
    }
    const t =
      this.textFree.pop() ??
      new Text({ text: '', style: { fontFamily: FONT, fontWeight: '900', fontSize: 18, fill: CREAM, stroke: { color: INK, width: 4 } } });
    t.text = str;
    t.style.fill = color;
    t.style.fontSize = Math.round(size);
    t.anchor.set(0.5);
    t.position.set(x + (Math.random() - 0.5) * 10, y);
    t.alpha = 1;
    t.visible = true;
    this.layerTop.addChild(t);
    this.texts.push({ t, life: 0.8, vy: -48 });
  }

  private spawnCoins(x: number, y: number, amount: number): void {
    const n = Math.min(6, Math.max(1, Math.ceil(amount / 6)));
    const per = Math.floor(amount / n);
    for (let i = 0; i < n; i++) {
      const s = new Sprite(this.coinTex);
      s.anchor.set(0.5);
      // 画像は 256px。玉（直径 約18）より少し小さく見せる
      s.scale.set(COIN_SIZE / Math.max(1, this.coinTex.width, this.coinTex.height));
      s.position.set(x, y);
      this.layerFx.addChild(s);
      this.coins.push({ s, x0: x + (Math.random() - 0.5) * 30, y0: y + (Math.random() - 0.5) * 20, delay: 0.12 + i * 0.05, t: 0, amount: i === n - 1 ? amount - per * (n - 1) : per });
    }
  }

  private goldTarget(): { x: number; y: number } {
    const el = this.o.goldEl;
    if (!el) return { x: W - 50, y: 30 };
    const cr = this.app.canvas.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - cr.left - this.offX) / this.scale, y: (r.top + r.height / 2 - cr.top - this.offY) / this.scale };
  }

  private updateFx(dt: number): void {
    if (this.guide) {
      this.guideT += dt;
      const bob = REDUCED_MOTION ? 0 : Math.sin(this.guideT * 3) * 4;
      this.guide.position.set(this.s.sling.x, this.s.sling.y - 64 + bob);
      this.guide.visible = !this.pulling; // 引いている間は狙いの点と重なるので消す
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.s.visible = false;
        this.layerFx.removeChild(p.s);
        this.partFree.push(p.s);
        this.parts.splice(i, 1);
        continue;
      }
      p.vy += p.g * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      const k = p.life / p.max;
      p.s.alpha = Math.min(1, k * 1.6);
      if (p.shrink) p.s.scale.set(Math.max(0.002, p.s.scale.x * (1 - dt * 1.2)));
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      t.t.y += t.vy * dt;
      t.vy *= 0.94;
      t.t.alpha = Math.min(1, t.life * 3);
      if (t.pop !== undefined && t.max) {
        // はじめにぽんと大きく出て、すぐ元の大きさにもどる
        const k = 1 - t.life / t.max;
        t.t.scale.set(k < 0.15 ? 0.6 + (k / 0.15) * 0.75 : Math.max(1, 1.35 - (k - 0.15) * 2));
      } else t.t.scale.set(1);
      if (t.life <= 0) {
        t.t.visible = false;
        this.textFree.push(t.t);
        this.texts.splice(i, 1);
      }
    }
    if (this.coins.length) {
      const tg = this.goldTarget();
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i];
        c.delay -= dt;
        if (c.delay > 0) continue;
        c.t += dt / 0.7;
        const k = Math.min(1, c.t);
        const e = k * k * (3 - 2 * k);
        const cx = (c.x0 + tg.x) / 2 + 40;
        const cy = Math.min(c.y0, tg.y) - 60;
        const u = 1 - e;
        c.s.x = u * u * c.x0 + 2 * u * e * cx + e * e * tg.x;
        c.s.y = u * u * c.y0 + 2 * u * e * cy + e * e * tg.y;
        c.s.rotation += 0.3;
        if (k >= 1) {
          this.shownGold += c.amount;
          if (this.o.goldEl) this.o.goldEl.textContent = String(this.shownGold);
          this.pending++;
          sfx.coin(this.pending % 8);
          c.s.destroy();
          this.coins.splice(i, 1);
          if (this.coins.length === 0) this.pending = 0;
        }
      }
    }
  }

  /**
   * テスト用モード（?test）だけのキー操作。動いている途中の画面を止めて見るためのもの。
   * h: パチンコを引いたまま止める／もう一度で撃つ　f: 止める／動かす　.: 1コマ進める
   * s: ふつう → 1/4 のスロー → 4倍速 → ふつう　k: 敵をぜんぶ残り体力1にする
   * e: 残りの出現をとばして敵を1匹だけ残す（ボスがいればボス）。h は一番おうちに近い敵をねらう
   */
  private installQaKeys(): void {
    const key = (e: KeyboardEvent) => {
      const s = this.s;
      if (e.key === 'h' || e.key === 'b') {
        if (!this.pulling) {
          this.pulling = true;
          this.startX = s.sling.x;
          this.startY = s.sling.y;
          // h: いちばんおうちに近い敵をねらう（いなければ少し右上）。b: 右の壁へ斜めにねらう（壁で跳ねる倍率の点検用）
          const t = e.key === 'h' ? s.enemies.reduce<(typeof s.enemies)[number] | null>((a, en) => (!a || en.y > a.y ? en : a), null) : null;
          const ax = t ? t.x - s.sling.x : e.key === 'b' ? 100 : 26;
          const ay = t ? t.y - s.sling.y : e.key === 'b' ? -70 : -112;
          const al = Math.hypot(ax, ay) || 1;
          this.pull = { x: (-ax / al) * 112, y: (-ay / al) * 112 };
        } else {
          const len = Math.hypot(this.pull.x, this.pull.y);
          const dx = -this.pull.x / len;
          const dy = -this.pull.y / len;
          this.pulling = false;
          this.pouch.x = this.pull.x;
          this.pouch.y = this.pull.y;
          this.pull = { x: 0, y: 0 };
          sfx.pullStop();
          if (canFire(s)) this.shoot(dx, dy, Math.min(1, len / MAX_PULL));
        }
      } else if (e.key === 'f') this.qaFreeze = !this.qaFreeze;
      else if (e.key === '.') this.qaStep++;
      else if (e.key === 's') this.qaSpeed = this.qaSpeed === 1 ? 0.25 : this.qaSpeed < 1 ? 4 : 1;
      else if (e.key === 'k') for (const en of s.enemies) en.hp = Math.min(en.hp, 1);
      else if (e.key === 'e') {
        // 残りの出現をとばし、敵を 1 匹だけ残す（ボスがいればボス、いなければいちばん下の敵）。
        // ボスのステージでボスがまだ出ていなければ、ボスだけを今すぐ出す。
        const bossLeft = s.stage.spawns.slice(s.spawnIdx).find((d) => d.kind === 'boss');
        s.spawnIdx = s.stage.spawns.length;
        const keep = s.enemies.find((en) => en.kind === 'boss') ?? s.enemies.reduce<(typeof s.enemies)[number] | null>((a, en) => (!a || en.y > a.y ? en : a), null);
        if (bossLeft && keep?.kind !== 'boss') {
          s.enemies = [];
          addEnemy(s, 'boss', bossLeft.x, 60);
        } else s.enemies = keep ? [keep] : [];
      }
    };
    window.addEventListener('keydown', key);
    this.cleanup.push(() => window.removeEventListener('keydown', key));
  }

  /** 引いている途中をなかったことにする（袋はゆるんで戻る）。 */
  private dropPull(): void {
    this.pulling = false;
    this.slotTap = -1;
    sfx.pullStop();
    this.pouch.x = this.pull.x;
    this.pouch.y = this.pull.y;
    this.pouch.vx = this.pouch.vy = 0;
    this.pull = { x: 0, y: 0 };
  }

  setPaused(p: boolean): void {
    this.paused = p;
    if (p) {
      if (this.pulling) this.dropPull();
      this.queued = null;
    }
  }

  destroy(): void {
    this.destroyed = true;
    sfx.pullStop();
    for (const f of this.cleanup) f();
    try {
      // 画像のテクスチャは次の戦闘でも使い回す（Assets のキャッシュ）ので壊さない。この戦闘で作った分だけ壊す
      this.app?.destroy(true, { children: true });
      for (const t of this.ownTex) t.destroy(true);
    } catch {
      /* 無視 */
    }
  }
}
