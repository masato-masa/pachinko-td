// 戦闘画面（PixiJS v8）。ゲームロジックは core/sim.ts。ここは「描く・入力を受ける・演出を出す」だけ。
// 絵は今は図形の仮絵（あとで ChatGPT で作った絵に差し替える。差し替え口は makeEnemyView / drawBall / 猫の画像）。
import { Application, Assets, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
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
  MIN_SPEED,
  type BallKind,
  type Enemy,
  type EnemyKind,
  type Ev,
  type State,
  type Stats,
  type StageDef,
} from '../core/sim';
import { BALL_INFO } from '../core/stages';
import { haptic, prefs, sfx } from './audio';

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
  baseHp: number;
  baseMax: number;
  boss: { hp: number; max: number } | null; // ボスが出ている間だけ
}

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

const THEME = [
  ['#cfeeff', '#d9f0b4', '#8fcf7a'], // にわ
  ['#fff1c9', '#ffe0a8', '#e8b86d'], // キッチン
  ['#d5f1f5', '#bfe3ee', '#7fc4d6'], // おふろ
  ['#e6e2f5', '#d5cdea', '#a99bd3'], // そうじ
  ['#2c2a4a', '#3b3763', '#5a5190'], // かみなり（夜）
];

const ENEMY_COLOR: Record<EnemyKind, string> = {
  normal: '#7bc96f',
  fast: '#ffd23f',
  tough: '#9b8ac4',
  shield: '#6ec6ca',
  split: '#ff9f68',
  healer: '#ff8fb1',
  boss: '#e63946',
  mini: '#b5e48c',
};

const hex = (c: string) => parseInt(c.slice(1), 16);

function mix(a: string, b: string, t: number): number {
  const ar = hex(a);
  const br = hex(b);
  const r = Math.round(((ar >> 16) & 255) * (1 - t) + ((br >> 16) & 255) * t);
  const g = Math.round(((ar >> 8) & 255) * (1 - t) + ((br >> 8) & 255) * t);
  const bl = Math.round((ar & 255) * (1 - t) + (br & 255) * t);
  return (r << 16) | (g << 8) | bl;
}

interface EView {
  c: Container;
  body: Graphics;
  bar: Graphics;
  ring: Graphics;
  warn: Graphics;
  flash: Graphics;
  sq: number;
  hp: number;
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
  const body = new Graphics();
  const col = ENEMY_COLOR[e.kind];
  const r = e.r;
  body.circle(0, 2, r).fill({ color: 0x000000, alpha: 0.18 });
  body.circle(0, 0, r).fill(hex(col)).stroke({ width: 2.5, color: mix(col, '#000000', 0.45) });
  body.circle(-r * 0.3, -r * 0.35, r * 0.28).fill({ color: 0xffffff, alpha: 0.35 });
  // 目（怒り顔）
  const ey = -r * 0.05;
  for (const sx of [-1, 1]) {
    body.circle(sx * r * 0.36, ey, r * 0.2).fill(0xffffff);
    body.circle(sx * r * 0.36, ey + r * 0.04, r * 0.1).fill(0x222222);
    body
      .moveTo(sx * r * 0.62, ey - r * 0.3 + (sx < 0 ? 0 : 0))
      .lineTo(sx * r * 0.12, ey - r * 0.12)
      .stroke({ width: 2.2, color: 0x222222 });
  }
  body.roundRect(-r * 0.25, r * 0.32, r * 0.5, r * 0.1, 3).fill(0x222222);
  if (e.kind === 'shield') {
    body.arc(0, 0, r + 4, Math.PI * 0.15, Math.PI * 0.85).stroke({ width: 6, color: 0xdfe7ee });
  }
  if (e.kind === 'healer') {
    body.rect(-2, -r - 9, 4, 12).fill(0xffffff);
    body.rect(-6, -r - 5, 12, 4).fill(0xffffff);
  }
  if (e.kind === 'fast') {
    body.moveTo(-3, -r - 8).lineTo(3, -r - 2).lineTo(-1, -r - 2).lineTo(4, -r + 5).stroke({ width: 2, color: 0xffa200 });
  }
  if (e.kind === 'boss') {
    body.poly([-r * 0.6, -r * 0.85, -r * 0.35, -r * 1.25, -r * 0.1, -r * 0.9, r * 0.15, -r * 1.3, r * 0.4, -r * 0.9, r * 0.65, -r * 1.2, r * 0.7, -r * 0.8]).fill(0xffd166).stroke({ width: 2, color: 0xb8860b });
  }
  const flash = new Graphics().circle(0, 0, r + 1).fill(0xffffff);
  flash.alpha = 0;
  const ring = new Graphics().circle(0, 0, r + 5).stroke({ width: 3, color: 0xffffff, alpha: 0.9 });
  ring.visible = false;
  // おうちの線に近づいた敵の赤い輪（あぶない）
  const warn = new Graphics().circle(0, 0, r + 4).stroke({ width: 3, color: 0xe63946, alpha: 0.95 });
  warn.visible = false;
  const bar = new Graphics();
  c.addChild(warn, body, flash, ring, bar);
  return { c, body, bar, ring, warn, flash, sq: 0, hp: e.hp };
}

function drawBall(g: Graphics, kind: BallKind, r: number): void {
  const col = BALL_INFO[kind].color;
  g.circle(0, 0, r).fill(hex(col)).stroke({ width: 2, color: mix(col, '#000000', 0.4) });
  if (kind === 'yarn') {
    g.arc(0, 0, r * 0.6, 0.3, 2.6).stroke({ width: 1.5, color: mix(col, '#000000', 0.35) });
    g.arc(0, 0, r * 0.35, 3.4, 5.6).stroke({ width: 1.5, color: mix(col, '#000000', 0.35) });
  }
  if (kind === 'bell') g.circle(0, r * 0.25, r * 0.2).fill(0x7a5c00);
  if (kind === 'iron') g.circle(0, 0, r * 0.45).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });
  if (kind === 'ice') {
    g.moveTo(-r * 0.5, 0).lineTo(r * 0.5, 0).moveTo(0, -r * 0.5).lineTo(0, r * 0.5).stroke({ width: 1.5, color: 0xffffff });
  }
  if (kind === 'bomb') g.moveTo(r * 0.3, -r * 0.8).lineTo(r * 0.7, -r * 1.2).stroke({ width: 2, color: 0xffd166 });
  g.circle(-r * 0.3, -r * 0.35, r * 0.28).fill({ color: 0xffffff, alpha: 0.55 });
}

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
  sling = new Graphics();
  aim = new Graphics();
  hud = new Graphics();
  views = new Map<number, EView>();
  bviews = new Map<number, Graphics>();
  trailPts = new Map<number, { x: number; y: number }[]>();
  parts: Particle[] = [];
  partFree: Sprite[] = [];
  coins: Coin[] = [];
  texts: { t: Text; life: number; vy: number }[] = [];
  textFree: Text[] = [];
  dot!: Texture;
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

    this.scale = w / W;
    this.H = Math.min(780, Math.max(560, hh / this.scale));
    this.offX = 0;
    this.offY = Math.max(0, (hh - this.H * this.scale) / 2);
    this.s = create(this.o.stage, this.o.stats, this.o.loadout, this.H);
    this.world.scale.set(this.scale);
    this.world.position.set(this.offX, this.offY);
    app.stage.addChild(this.world);
    this.world.addChild(this.layerBg, this.layerE, this.layerB, this.layerFx, this.layerTop);

    // 共通テクスチャ
    const dg = new Graphics().circle(8, 8, 8).fill(0xffffff);
    this.dot = app.renderer.generateTexture(dg);
    const cg = new Graphics().circle(7, 7, 7).fill(0xffd23f).stroke({ width: 2, color: 0xc98a00 });
    cg.circle(7, 7, 3).stroke({ width: 1.5, color: 0xc98a00 });
    this.coinTex = app.renderer.generateTexture(cg);

    this.drawBg();
    try {
      const base = import.meta.env.BASE_URL;
      for (const k of ['normal', 'happy', 'sad', 'blink']) this.catTex[k] = await Assets.load(`${base}cats/${k}.png`);
      const cat = new Sprite(this.catTex.normal);
      cat.anchor.set(0.5, 1);
      cat.width = 72;
      cat.scale.y = cat.scale.x;
      cat.position.set(52, this.H - 24);
      this.cat = cat;
      this.layerBg.addChild(cat);
    } catch {
      /* 猫の画像が読めなくても遊べる */
    }
    this.layerB.addChild(this.trails);
    this.layerTop.addChild(this.aim, this.sling, this.hud);
    this.comboText = new Text({
      text: '',
      style: { fontSize: 44, fontWeight: '900', fill: 0xffffff, stroke: { color: 0xe76f51, width: 7 }, fontFamily: 'system-ui, sans-serif' },
    });
    this.comboText.anchor.set(0.5);
    this.comboText.position.set(W / 2, this.H * 0.3);
    this.comboText.alpha = 0;
    this.layerTop.addChild(this.comboText);
    this.ballName = new Text({
      text: '',
      style: { fontSize: 13, fontWeight: '900', fill: 0xffffff, stroke: { color: 0x3a2a20, width: 4 }, fontFamily: 'system-ui, sans-serif' },
    });
    this.ballName.anchor.set(1, 1);
    this.layerTop.addChild(this.ballName);
    this.hpText = new Text({
      text: '',
      style: { fontSize: 13, fontWeight: '900', fill: 0xffffff, stroke: { color: 0x3a2a20, width: 4 }, fontFamily: 'system-ui, sans-serif' },
    });
    this.hpText.anchor.set(1, 0.5);
    this.layerTop.addChild(this.hpText);
    this.hintText = new Text({
      text: 'はなすと やめる',
      style: { fontSize: 12, fontWeight: '900', fill: 0xffffff, stroke: { color: 0x3a2a20, width: 4 }, fontFamily: 'system-ui, sans-serif' },
    });
    this.hintText.anchor.set(0.5, 0);
    this.hintText.visible = false;
    this.layerTop.addChild(this.hintText);
    this.banner = new Text({
      text: '',
      style: { fontSize: 34, fontWeight: '900', fill: 0xffffff, stroke: { color: 0xe63946, width: 7 }, fontFamily: 'system-ui, sans-serif' },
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

  private resize(): void {
    if (!this.app || this.destroyed) return;
    const { host } = this.o;
    const w = host.clientWidth;
    const hh = host.clientHeight;
    this.app.renderer.resize(w, hh);
    this.scale = w / W;
    this.offY = Math.max(0, (hh - this.H * this.scale) / 2);
    this.world.scale.set(this.scale);
    this.world.position.set(this.offX, this.offY);
  }

  private drawBg(): void {
    const th = THEME[this.o.stage.world];
    const g = new Graphics();
    const H = this.H;
    const bands = 28;
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1);
      g.rect(0, (H / bands) * i, W, H / bands + 1).fill(mix(th[0], th[1], t));
    }
    const baseY = this.s.baseY;
    g.rect(0, baseY, W, H - baseY).fill(mix(th[2], '#ffffff', 0.15));
    g.rect(0, baseY, W, 4).fill({ color: 0xffffff, alpha: 0.55 });
    for (let x = 0; x < W; x += 18) g.rect(x, baseY - 1, 9, 2).fill({ color: 0xe76f51, alpha: 0.7 });
    // 模様
    const dark = this.o.stage.world === 4;
    for (let i = 0; i < 26; i++) {
      const px = ((i * 97) % 340) + 10;
      const py = ((i * 61) % Math.max(100, Math.floor(baseY - 20))) + 6;
      g.circle(px, py, 2 + (i % 3)).fill({ color: dark ? 0xffffff : 0xffffff, alpha: dark ? 0.35 : 0.3 });
    }
    this.layerBg.addChild(g);
  }

  // ---------- 玉のスロット（右下。タップで切りかえ） ----------
  private slotPos(i: number): { x: number; y: number } {
    const n = this.s.loadout.length;
    return { x: W - 30 - (n - 1 - i) * 42, y: this.H - 52 };
  }

  /** タップした位置にいちばん近いスロット（半径 24 以内）。隣と重なるところでも近いほうを選ぶ。 */
  private slotAt(x: number, y: number): number {
    let best = -1;
    let bd = 24 * 24;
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
      return { x: (e.clientX - r.left) / this.scale, y: (e.clientY - r.top - this.offY) / this.scale };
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
      if (p.y < this.H * 0.52) return; // 引けるのは下のほう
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
      if (!valid && len < 10 && tapped >= 0) {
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
        if (!this.s.done && this.s.reloadT <= FIRE_BUFFER) this.queued = { dx, dy, p01 };
        else sfx.denied();
        return;
      }
      this.shoot(dx, dy, p01);
    };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    this.cleanup.push(() => {
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
    });
  }

  private shoot(dx: number, dy: number, p01: number): void {
    if (!fire(this.s, dx, dy, p01)) return;
    sfx.release(p01);
    haptic(p01 > 0.9 ? 'medium' : 'light');
    if (prefs.shake) this.shake = Math.max(this.shake, 2 + p01 * 2);
  }

  // ---------- 毎フレーム ----------
  private frame(dt: number): void {
    if (this.destroyed) return;
    if (!this.paused) {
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
    this.syncViews(dt);
    this.drawSling(dt);
    this.updateFx(dt);
    // 画面の揺れ
    this.shake *= 0.86;
    if (this.shake < 0.05) this.shake = 0;
    this.world.position.set(this.offX + (Math.random() - 0.5) * this.shake * this.scale, this.offY + (Math.random() - 0.5) * this.shake * this.scale);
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
    if (this.s.done && !this.ended) {
      this.endT += dt;
      if (this.endT > (this.s.done === 'win' ? 1.6 : 1.3) && this.coins.length === 0) this.finish();
      else if (this.endT > 3) this.finish();
    }
  }

  private pushHud(force: boolean): void {
    const s = this.s;
    void force;
    const b = s.enemies.find((e) => e.kind === 'boss');
    this.o.onHud({ kills: s.kills, total: s.total, baseHp: s.baseHp, baseMax: s.baseMax, boss: b ? { hp: b.hp, max: b.maxHp } : null });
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
          this.burst(e.x, e.y, 5, 0xffffff, 120, 0.3);
          const big = e.dmg >= this.o.stats.power * 1.5;
          this.floatText(e.x, e.y - 8, String(e.dmg), e.front ? 0xdfe7ee : big ? 0xffd166 : 0xffffff, 15 + Math.min(12, Math.log2(e.dmg + 1) * 1.5));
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
          this.burst(e.x, e.y, e.big ? 22 : 12, hex(ENEMY_COLOR[e.kind]), 190, 0.6);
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
        case 'wall':
          sfx.wall();
          break;
        case 'leak':
          this.hurtT = 0.6;
          this.burst(e.x, e.y, 14, 0xe63946, 160, 0.5);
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
            for (let i = 0; i < 4; i++) this.burst(40 + i * 90, this.H * 0.45, 26, [0xffd166, 0xff8fa3, 0x8ecae6, 0xb5e48c][i], 260, 1.4);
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
      v.c.scale.set(1 + 0.16 * v.sq, 1 - 0.16 * v.sq);
      v.flash.alpha = Math.max(0, e.flash / 0.12) * 0.7;
      v.body.tint = e.slow > 0 ? 0xa8d8ff : 0xffffff;
      if (v.hp !== e.hp) {
        v.hp = e.hp;
        v.bar.clear();
        if (e.hp < e.maxHp) {
          const w = e.r * 1.6;
          v.bar.roundRect(-w / 2, -e.r - 12, w, 5, 2).fill({ color: 0x000000, alpha: 0.5 });
          v.bar.roundRect(-w / 2, -e.r - 12, Math.max(1, (w * e.hp) / e.maxHp), 5, 2).fill(0x7be08a);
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
        g = new Graphics();
        drawBall(g, b.kind, BALL_R);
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
        this.trails.stroke({ width: 7, color: hex(BALL_INFO[b.kind].color), alpha: 0.35, cap: 'round', join: 'round' });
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
    const g = this.sling;
    g.clear();
    const px = sl.x + pm.x;
    const py = sl.y + pm.y;
    const lx = sl.x - 24;
    const rx = sl.x + 24;
    const ty = sl.y - 14;
    // 後ろのゴム
    const bandCol = mix('#fff2cc', '#ffffff', p01);
    const bw = Math.max(2.5, 6 - p01 * 3.2);
    g.moveTo(lx, ty).lineTo(px - 6, py).stroke({ width: bw, color: bandCol, cap: 'round' });
    // 木のY字
    g.moveTo(sl.x, sl.y + 34).lineTo(sl.x, sl.y + 4).stroke({ width: 11, color: 0x8b5a2b, cap: 'round' });
    g.moveTo(sl.x, sl.y + 6).lineTo(lx, ty).stroke({ width: 9, color: 0x9a6a38, cap: 'round' });
    g.moveTo(sl.x, sl.y + 6).lineTo(rx, ty).stroke({ width: 9, color: 0x9a6a38, cap: 'round' });
    g.circle(lx, ty, 5.5).fill(0x6f4520);
    g.circle(rx, ty, 5.5).fill(0x6f4520);
    // 袋と玉
    const ready = canFire(s);
    g.ellipse(px, py + 2, 13, 9).fill(0x7a4b2a).stroke({ width: 2, color: 0x4a2c14 });
    if (ready && !s.done) {
      const kind = nextBallKind(s);
      g.circle(px, py - 3, BALL_R).fill(hex(BALL_INFO[kind].color)).stroke({ width: 2, color: mix(BALL_INFO[kind].color, '#000000', 0.4) });
      g.circle(px - 2.5, py - 6, 2.4).fill({ color: 0xffffff, alpha: 0.6 });
    }
    // 前のゴム
    g.moveTo(rx, ty).lineTo(px + 6, py).stroke({ width: bw, color: bandCol, cap: 'round' });
    // 上限の光の輪
    if (this.pulling && this.atMax) {
      const pulse = 1 + Math.sin(performance.now() / 70) * 0.12;
      g.circle(px, py, 22 * pulse).stroke({ width: 3, color: 0xffd166, alpha: 0.9 });
    }
    // 再装填のゲージ
    if (!ready && !s.done) {
      const t = 1 - s.reloadT / Math.max(0.05, s.stats.reload);
      g.arc(sl.x, sl.y + 6, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t).stroke({ width: 3, color: 0xffffff, alpha: 0.8 });
    }

    // 狙い線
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
      for (let i = 0; i < n; i++) {
        const al = 0.95 * (1 - i / Math.max(1, n)) + 0.1;
        a.circle(r.pts[i].x, r.pts[i].y, 3.2 - (i / Math.max(1, n)) * 1.4).fill({ color: 0xffffff, alpha: al });
      }
      for (const [id, v] of this.views) v.ring.visible = id === r.firstHit;
    } else {
      for (const v of this.views.values()) v.ring.visible = false;
    }
    // 上や横に引いている（＝離すと発射しない）ときの案内
    const cancelling = this.pulling && len >= 14 && this.pull.y <= len * 0.2 && !s.done;
    this.hintText.visible = cancelling;
    if (cancelling) this.hintText.position.set(Math.min(W - 50, Math.max(50, px)), Math.min(this.H - 18, py + 16));

    // HUD（おうちの耐久・つぎの玉）
    const h = this.hud;
    h.clear();
    const hy = this.H - 22;
    const wBar = 120;
    const x0 = W - wBar - 16;
    h.roundRect(x0, hy, wBar, 11, 5).fill({ color: 0x000000, alpha: 0.35 });
    const ratio = Math.max(0, s.baseHp / s.baseMax);
    h.roundRect(x0, hy, Math.max(0, wBar * ratio), 11, 5).fill(ratio > 0.5 ? 0x7be08a : ratio > 0.25 ? 0xffd166 : 0xe63946);
    // 傷ついた直後・残りわずかのときは光らせる
    this.hurtT = Math.max(0, this.hurtT - dt);
    const low = ratio <= 0.25 && !s.done;
    if (this.hurtT > 0 || low) {
      const a = this.hurtT > 0 ? this.hurtT / 0.6 : 0.35 + 0.35 * Math.sin(performance.now() / 160);
      h.roundRect(x0 - 2, hy - 2, wBar + 4, 15, 7).stroke({ width: 2.5, color: 0xe63946, alpha: Math.max(0, a) });
    }
    const hpStr = `♥ ${s.baseHp}/${s.baseMax}`;
    if (this.hpText.text !== hpStr) this.hpText.text = hpStr;
    this.hpText.position.set(x0 - 6, hy + 5.5);
    // 敵がおうちの線に近いときは線を赤く
    let danger = false;
    for (const e of s.enemies) if (s.baseY - (e.y + e.r) < DANGER_DIST) danger = true;
    if (danger && !s.done) {
      const a = 0.35 + 0.3 * Math.sin(performance.now() / 110);
      h.rect(0, s.baseY - 2, W, 5).fill({ color: 0xe63946, alpha: a });
    }
    // 玉のスロット（えらんでいる玉は大きく、白いふち）
    for (let i = 0; i < s.loadout.length; i++) {
      const on = s.sel === i;
      const c = this.slotPos(i);
      const col = BALL_INFO[s.loadout[i]].color;
      h.circle(c.x, c.y, 19).fill({ color: 0x000000, alpha: on ? 0.32 : 0.18 });
      h.circle(c.x, c.y, on ? 14 : 10).fill(hex(col)).stroke({ width: on ? 3 : 1.5, color: on ? 0xffffff : mix(col, '#000000', 0.4) });
      h.circle(c.x - (on ? 4 : 3), c.y - (on ? 5 : 3.5), on ? 3.5 : 2.5).fill({ color: 0xffffff, alpha: 0.55 });
    }
    const last = this.slotPos(s.loadout.length - 1);
    const name = BALL_INFO[nextBallKind(s)].name;
    if (this.ballName.text !== name) this.ballName.text = name;
    this.ballName.position.set(last.x + 18, last.y - 22);
    // ボス登場の文字
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      this.banner.alpha = Math.min(1, this.bannerT * 2.5);
      this.banner.scale.set(1 + Math.max(0, this.bannerT - 1.5) * 1.5);
    } else this.banner.alpha = 0;
    // 連続ヒットの表示
    if (this.comboT > 0) {
      this.comboT -= dt;
      this.comboText.alpha = Math.min(1, this.comboT * 3);
      this.comboText.scale.set(1 + Math.max(0, this.comboT - 0.9) * 2.5 + Math.min(0.5, this.comboN * 0.03));
    } else this.comboText.alpha = 0;
  }

  // ---------- 演出 ----------
  private burst(x: number, y: number, n: number, color: number, speed: number, life: number): void {
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 300) return;
      const sp = this.partFree.pop() ?? new Sprite(this.dot);
      sp.anchor.set(0.5);
      sp.tint = color;
      sp.alpha = 1;
      sp.visible = true;
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const sc = 0.25 + Math.random() * 0.45;
      sp.scale.set(sc);
      sp.position.set(x, y);
      this.layerFx.addChild(sp);
      this.parts.push({ s: sp, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: life * (0.6 + Math.random() * 0.6), max: life, g: 260, shrink: true });
    }
  }

  private shockwave(x: number, y: number, r: number): void {
    const g = new Graphics().circle(0, 0, r).stroke({ width: 5, color: 0xffd166 });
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
    g.moveTo(x1, y1);
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      g.lineTo(x1 + (x2 - x1) * t + (Math.random() - 0.5) * 14, y1 + (y2 - y1) * t + (Math.random() - 0.5) * 14);
    }
    g.lineTo(x2, y2).stroke({ width: 3, color: 0xffd166 });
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

  private floatText(x: number, y: number, str: string, color: number, size: number): void {
    if (this.texts.length > 26) {
      const old = this.texts.shift()!;
      old.t.visible = false;
      this.textFree.push(old.t);
    }
    const t =
      this.textFree.pop() ??
      new Text({ text: '', style: { fontFamily: 'system-ui, sans-serif', fontWeight: '900', fontSize: 18, fill: 0xffffff, stroke: { color: 0x3a2a20, width: 4 } } });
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
    return { x: (r.left + r.width / 2 - cr.left) / this.scale, y: (r.top + r.height / 2 - cr.top - this.offY) / this.scale };
  }

  private updateFx(dt: number): void {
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
      if (p.shrink) p.s.scale.set(Math.max(0.04, p.s.scale.x * (1 - dt * 1.2)));
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      t.t.y += t.vy * dt;
      t.vy *= 0.94;
      t.t.alpha = Math.min(1, t.life * 3);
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

  setPaused(p: boolean): void {
    this.paused = p;
    if (p) {
      this.pulling = false;
      this.queued = null;
      sfx.pullStop();
    }
  }

  destroy(): void {
    this.destroyed = true;
    sfx.pullStop();
    for (const f of this.cleanup) f();
    try {
      this.app?.destroy(true, { children: true, texture: true });
    } catch {
      /* 無視 */
    }
  }
}
