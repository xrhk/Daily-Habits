// 浏览器入口：加载素材、创建渲染器与界面、输入、主循环、页面可见性处理。
import { Run } from './game/run.js';
import { Renderer } from './render/renderer.js';
import { UI } from './ui/ui.js';
import { Sfx } from './core/audio.js';
import { loadSave, writeSave, loadRunSnap, writeRunSnap, clearRunSnap } from './core/save.js';
import { WEAPON_BY_ID } from './data/weapons.js';
import { RELIC_BY_ID } from './data/relics.js';
import { ACTIVE_BY_ID } from './data/actives.js';

const app = document.getElementById('app');
const canvas = document.getElementById('cv');

function fail(msg) {
  const f = document.getElementById('fail');
  const boot = document.getElementById('boot');
  if (boot) boot.remove();
  if (f) {
    f.querySelector('p').textContent = msg || '游戏出现问题';
    f.hidden = false;
  }
  game.dead = true;
}

const game = {
  save: loadSave(),
  sfx: new Sfx(),
  run: null,
  renderer: null,
  ui: null,
  dead: false,
  last: 0,
  acc: 0,
  idleT: 0,
  // 数值面板只给开发者看：地址栏加 ?debug 才显示
  debug: /[?&]debug\b/.test(location.search),

  applySettings() {
    const s = this.save.settings;
    this.sfx.on = !!s.sound;
    if (this.renderer) {
      this.renderer.showNumbers = !!s.numbers;
      this.renderer.hiFx = s.fx !== 'low';
    }
    if (this.run) this.run.autoCast = !!s.autoCast;
  },

  resetClock() {
    this.last = performance.now();
    this.acc = 0;
  },

  // 中途存档：每 4 秒、切后台、关闭页面时写一次；一局结束就删掉
  saveRunNow() {
    const run = this.run;
    if (!run || run.over || run.t < 5) return;
    try {
      writeRunSnap(run.snapshot());
    } catch (e) {
      /* 存档失败不影响游戏 */
    }
  },

  runSnap() {
    return loadRunSnap();
  },

  dropRunSnap() {
    clearRunSnap();
  },

  runOpts() {
    const s = this.save;
    const r = this.renderer;
    return {
      meta: s.meta,
      unlocked: s.unlocked,
      fx: true,
      sound: (n) => this.sfx.play(n),
      viewW: r.viewW,
      viewH: r.viewH,
      autoCast: s.settings.autoCast,
      host: { show: (m) => this.ui.show(m), banner: (t, kind) => this.ui.banner(t, kind), loot: (info) => this.ui.loot(info) },
    };
  },

  resumeRun(snap) {
    this.sfx.unlock();
    this.ui.titleWeapon = null;
    this.ui.close();
    this.ui.paused = false;
    try {
      this.run = Run.restore(snap, this.runOpts());
    } catch (e) {
      console.error(e);
      clearRunSnap();
      this.ui.toast('存档已损坏，无法继续');
      this.ui.showMenu();
      return;
    }
    this.saveT = 0;
    this.ui.hud.classList.remove('hidden');
    this.ui.updateHud(0, true);
    this.ui.banner('继续上一局', 'event');
    this.resetClock();
  },

  startRun() {
    this.sfx.unlock();
    clearRunSnap();
    this.ui.titleWeapon = null;
    const s = this.save;
    const r = this.renderer;
    this.ui.close();
    this.ui.paused = false;
    this.saveT = 0;
    this.run = new Run({
      weapon: s.settings.weapon,
      diff: s.settings.diff,
      meta: s.meta,
      unlocked: s.unlocked,
      fx: true,
      sound: (n) => this.sfx.play(n),
      viewW: r.viewW,
      viewH: r.viewH,
      autoCast: s.settings.autoCast,
      host: { show: (m) => this.ui.show(m), banner: (t, kind) => this.ui.banner(t, kind), loot: (info) => this.ui.loot(info) },
    });
    this.ui.hud.classList.remove('hidden');
    this.ui.updateHud(0, true);
    this.resetClock();
  },

  endRun() {
    this.run = null;
  },

  onOver(sum) {
    if (sum.saved) return; // 防止重复结算
    sum.saved = true;
    clearRunSnap();
    const s = this.save;
    s.gold += sum.gold;
    s.runs++;
    const b = s.best[sum.diff];
    let isNew = false;
    if (!b || (sum.won && !b.won) || (sum.won === !!b.won && sum.time > b.time)) {
      s.best[sum.diff] = { time: Math.round(sum.time), kills: sum.kills, won: sum.won, weapon: sum.weapon };
      isNew = true;
    }
    if (!writeSave(s)) this.ui.toast('存档写入失败，本次进度可能不会保存');
    // 留 1.2 秒看清最后一刻再弹结算
    setTimeout(() => this.ui.showOver(sum, isNew), 1200);
  },
};

// ------------------------------------------------------------ 布局
function layout() {
  const w = app.clientWidth;
  const h = app.clientHeight;
  if (!w || !h || !game.renderer) return;
  game.renderer.resize(w, h);
  if (game.run) game.run.world.setView(game.renderer.viewW, game.renderer.viewH);
  placeStick();
}

// 固定摇杆：底座在左下角略靠中间的位置（避开底部手势条），不随手指移动
function placeStick() {
  const r = game.renderer;
  if (!r || !game.ui) return;
  const st = game.ui.stick;
  const probe = document.getElementById('sab');
  const safeB = probe ? parseFloat(getComputedStyle(probe).paddingBottom) || 0 : 0;
  // 摇杆按屏幕像素定尺寸（约 56px 半径），不跟着画面缩放变大
  st.R = 56 / r.scale;
  st.ox = Math.max(st.R + 26 / r.scale, r.viewW * 0.3);
  st.oy = r.viewH - (140 + safeB) / r.scale;
}

// ------------------------------------------------------------ 输入
const keys = new Set();
const input = { x: 0, y: 0 };

function readInput() {
  const st = game.ui.stick;
  let x = 0;
  let y = 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) y -= 1;
  if (keys.has('s') || keys.has('arrowdown')) y += 1;
  if (st.active) {
    x += st.dx;
    y += st.dy;
  }
  const m = Math.hypot(x, y);
  input.x = m > 1 ? x / m : x;
  input.y = m > 1 ? y / m : y;
  return input;
}

function toView(ev) {
  const rect = canvas.getBoundingClientRect();
  const k = game.renderer.scale;
  return { x: (ev.clientX - rect.left) / k, y: (ev.clientY - rect.top) / k };
}

function bindInput() {
  const st = game.ui.stick;
  const steer = (p) => {
    let dx = (p.x - st.ox) / st.R;
    let dy = (p.y - st.oy) / st.R;
    const m = Math.hypot(dx, dy);
    if (m > 1) {
      dx /= m;
      dy /= m;
    }
    st.dx = m < 0.15 ? 0 : dx;
    st.dy = m < 0.15 ? 0 : dy;
  };
  canvas.addEventListener('pointerdown', (ev) => {
    game.sfx.unlock();
    if (!game.run || game.run.modal || game.ui.paused || st.active) return;
    const p = toView(ev);
    // 只有屏幕下半部分的触摸控制移动（上半部分留给观察和点按 HUD）
    if (p.y < game.renderer.viewH * 0.42) return;
    st.active = true;
    st.id = ev.pointerId;
    steer(p);
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch (e) {
      /* 部分 WebView 不支持 */
    }
    ev.preventDefault();
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (!st.active || ev.pointerId !== st.id) return;
    steer(toView(ev));
    ev.preventDefault();
  });
  const end = (ev) => {
    if (ev.pointerId !== st.id) return;
    st.active = false;
    st.dx = st.dy = 0;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    const run = game.run;
    if (!run) return;
    if (k === 'escape' || k === 'p') {
      if (game.ui.paused) game.ui.resume();
      else if (!run.modal) game.ui.showPause();
    } else if (k === 'e' || k === ' ' || k === 'enter') {
      if (!run.modal && !game.ui.paused) run.openLevelUp();
    } else if (k === '1' || k === 'j') run.useActive(0);
    else if (k === '2' || k === 'k') run.useActive(1);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
}

// ------------------------------------------------------------ 自动画质：连续掉帧时降低特效档位，帧率恢复后再升回去
// 档位 2：全部特效；1：关闭环境粒子、减少粒子上限；0：最少粒子、不画发光拖尾
const QUALITY = { cap: [260, 520, 900] };
let qT = 0;
let qSlow = 0;
let qFast = 0;
function autoQuality(dt, drawMs) {
  const r = game.renderer;
  if (!r || game.save.settings.fx === 'low') return;
  qT += dt;
  if (dt > 1 / 40 || drawMs > 14) qSlow += dt;
  else qFast += dt;
  if (qT < 2) return;
  if (qSlow > 1.2 && r.quality > 0) r.quality--;
  else if (qFast > 1.9 && r.quality < 2) r.quality++;
  r.hiFx = r.quality >= 2;
  if (game.run) game.run.world.partCap = QUALITY.cap[r.quality];
  qT = qSlow = qFast = 0;
}

// ------------------------------------------------------------ 主循环
const STEP = 1 / 60;

function frame(now) {
  if (game.dead) return;
  requestAnimationFrame(frame);
  let dt = (now - game.last) / 1000;
  game.last = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  const run = game.run;
  const ui = game.ui;
  try {
    if (run) {
      if (!ui.paused && !run.modal && !run.over) {
        // 子弹时间：按真实时间倒计时，期间游戏时间放慢
        const w = run.world;
        let scale = 1;
        if (w.slowT > 0) {
          w.slowT -= dt;
          // 最后 0.25 秒线性恢复到正常速度
          const ramp = Math.min(1, Math.max(0, w.slowT / 0.25));
          scale = 1 - (1 - w.slowScale) * ramp;
          if (w.slowT <= 0) w.slowScale = 1;
        }
        game.acc += dt * scale;
        let n = 0;
        const inp = readInput();
        while (game.acc >= STEP && n < 4) {
          run.update(STEP, inp);
          game.acc -= STEP;
          n++;
          if (run.modal || run.over) break;
        }
        if (game.acc > STEP) game.acc = 0;
      }
      if (!run.over && !ui.paused) {
        game.saveT = (game.saveT || 0) + dt;
        if (game.saveT > 4) {
          game.saveT = 0;
          game.saveRunNow();
        }
      }
      const t0 = performance.now();
      game.renderer.draw(run, ui);
      ui.updateHud(dt);
      autoQuality(dt, performance.now() - t0);
    } else {
      game.idleT += dt;
      const tw = game.ui && game.ui.titleWeapon;
      if (tw) game.renderer.drawTitle(game.idleT, tw.weapon, tw.color);
      else game.renderer.drawIdle(game.idleT);
    }
  } catch (e) {
    console.error(e);
    fail('游戏出现问题：' + (e && e.message ? e.message : '未知错误'));
  }
}

// ------------------------------------------------------------ 可见性：切后台暂停、恢复时不补帧
// 关闭标签页、切走 App、系统杀进程前尽量存一次
window.addEventListener('pagehide', () => game.saveRunNow());
window.addEventListener('beforeunload', () => game.saveRunNow());

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    game.saveRunNow();
    game.sfx.suspend();
    keys.clear();
    if (game.run && !game.run.over && !game.run.modal && !game.ui.paused) game.ui.showPause();
  } else {
    game.resetClock();
    if (!game.ui || !game.ui.paused) game.sfx.resume();
  }
});

window.addEventListener('error', (e) => {
  if (e && e.target && e.target !== window && e.target.tagName) return; // 资源错误单独处理
  fail('游戏出现问题：' + (e && e.message ? e.message : '脚本错误'));
});
window.addEventListener('unhandledrejection', (e) => fail('游戏出现问题：' + (e && e.reason && e.reason.message ? e.reason.message : '异步错误')));

// ------------------------------------------------------------ 启动
function boot() {
  const img = new Image();
  // 内嵌字体（站酷小薇，OFL）：等它就绪再显示菜单，最多等 1.5 秒，失败就用系统字体
  const fontReady =
    document.fonts && document.fonts.load
      ? Promise.race([document.fonts.load('20px GameFont'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {})
      : Promise.resolve();
  img.onload = () => fontReady.then(start);
  const start = () => {
    try {
      game.renderer = new Renderer(canvas, img);
      game.ui = new UI(app, game);
      game.applySettings();
      layout();
      bindInput();
      placeStick();
      window.addEventListener('resize', layout);
      window.addEventListener('orientationchange', () => setTimeout(layout, 200));
      const b = document.getElementById('boot');
      if (b) b.remove();
      game.ui.showMenu();
      game.resetClock();
      requestAnimationFrame(frame);
    } catch (e) {
      console.error(e);
      fail('游戏出现问题：' + e.message);
    }
  };
  img.onerror = () => fail('素材加载失败，请检查网络后重试');
  img.src = __TILES__; // 构建时内嵌的图集（data URI），双击 index.html 也能加载
}

if (!canvas.getContext) fail('当前浏览器不支持 Canvas');
else boot();

// 仅测试构建（node tools/build.mjs --dev）暴露调试入口，正式包里这段会被删掉
if (__DEV__) window.__dbg = { game, WEAPON_BY_ID, RELIC_BY_ID, ACTIVE_BY_ID };

