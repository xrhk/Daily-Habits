// Canvas 2D 渲染。精灵来自 Kenney Tiny Dungeon（CC0，16x16 图集），子弹、光效、粒子全部代码绘制。
// 发光效果用预渲染的径向渐变贴图 + 'lighter' 叠加混合，移动端也能扛住几百个光点。
import { TAU } from '../core/util.js';
import { STATUS } from '../data/status.js';
import { statusCap } from '../data/status.js';
import { Background } from './background.js';
import { drawWeapon, TIP } from './weaponArt.js';
import { drawTitleScene } from './title.js';
import { CONFIG } from '../config.js';

const T = 16;
const COLS = 12;
const PLAYER_TILE = 85;
const PLAYER_SIZE = 34;
const ENEMY_K = 2.85; // 怪物精灵尺寸 = 碰撞半径 × ENEMY_K
const DOG_TILE = 123;
const AXE_TILE = 118;
const PICKUP_TILE = { potion: 115, chest: 89, frenzy: 114 };
const NUM_FONT = '"Arial Black","Helvetica Neue",Arial,system-ui,sans-serif';
const UI_FONT = 'GameFont,"PingFang SC","Microsoft YaHei",sans-serif';

function tint(img, color) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

export class Renderer {
  constructor(canvas, img) {
    this.cv = canvas;
    this.g = canvas.getContext('2d', { alpha: false });
    if (!this.g) throw new Error('Canvas 2D 不可用');
    this.img = img;
    this.magePortrait = new Image();
    this.magePortraitLoaded = false;
    this.magePortrait.onload = () => { this.magePortraitLoaded = true; };
    this.magePortrait.src = './assets/42EE7758-D271-4B6B-9EE0-2F2BA159F799.png';
    this.swordsmanPortrait = new Image();
    this.swordsmanPortraitLoaded = false;
    this.swordsmanPortrait.onload = () => { this.swordsmanPortraitLoaded = true; };
    this.swordsmanPortrait.src = './assets/0D820CFF-F8E6-4C72-AC86-736F4A628BDC.png';
    this.staffkingPortrait = new Image();
    this.staffkingPortraitLoaded = false;
    this.staffkingPortrait.onload = () => { this.staffkingPortraitLoaded = true; };
    this.staffkingPortrait.src = './assets/9C1A582E-4594-4B4C-9294-49B5DB8FD4D2.png';
    this.nezhaPortrait = new Image();
    this.nezhaPortraitLoaded = false;
    this.nezhaPortrait.onload = () => { this.nezhaPortraitLoaded = true; };
    this.nezhaPortrait.src = './assets/C8E717F0-DB17-46C1-9CF6-6C7752065AB7.png';
    this.princessPortrait = new Image();
    this.princessPortraitLoaded = false;
    this.princessPortrait.onload = () => { this.princessPortraitLoaded = true; };
    this.princessPortrait.src = './assets/309D3744-FCBF-4516-92AD-C1FB6AB30E99.png?v=20270102';
    this.princessPortrait.onerror = () => { this.princessPortraitLoaded = false; console.error('魔法公主立绘加载失败：', this.princessPortrait.src); };
    this.white = tint(img, '#ffffff');
    this.ice = tint(img, 'rgba(120,200,255,0.55)');
    this.fire = tint(img, 'rgba(255,120,40,0.45)');
    this.toxic = tint(img, 'rgba(120,230,80,0.4)');
    this.gold = tint(img, 'rgba(255,215,100,0.5)');
    this.shadeTex = tint(img, 'rgba(110,80,255,0.75)');
    this.tintCache = new Map();
    this.bg = new Background(img);
    this.glowCache = new Map();
    this.glow = (c, r) => this.glowTex(c, r);
    this.scale = 1;
    this.viewW = 360;
    this.viewH = 640;
    this.dpr = 1;
    this.showNumbers = true;
    this.hiFx = true;
    this.quality = 2;
    this.ambient = [];
    for (let i = 0; i < 26; i++) this.ambient.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, s: Math.random() * 10 });
    this.vignette = null;
  }

  // 发光贴图缓存：半径按 2 的幂分档
  glowTex(color, r) {
    let b = 8;
    while (b < r && b < 256) b *= 2;
    const key = color + b;
    let c = this.glowCache.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = b * 2;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(b, b, 0, b, b, b);
    grd.addColorStop(0, color);
    grd.addColorStop(0.25, color);
    grd.addColorStop(0.55, hexA(color, 0.35));
    grd.addColorStop(1, hexA(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, b * 2, b * 2);
    this.glowCache.set(key, c);
    return c;
  }

  dot(x, y, r, color, a = 1) {
    const g = this.g;
    g.globalAlpha = a;
    g.drawImage(this.glowTex(color, r), x - r, y - r, r * 2, r * 2);
  }

  resize(cssW, cssH) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = Math.round(cssW * this.dpr);
    this.cv.height = Math.round(cssH * this.dpr);
    this.cv.style.width = cssW + 'px';
    this.cv.style.height = cssH + 'px';
    // 逻辑宽度固定在 CONFIG.view.baseW 左右，高度按比例
    this.scale = Math.max(0.5, cssW / CONFIG.view.baseW);
    if (cssH / this.scale < CONFIG.view.minH) this.scale = cssH / CONFIG.view.minH;
    this.viewW = cssW / this.scale;
    this.viewH = cssH / this.scale;
    this.cssW = cssW;
    this.cssH = cssH;
    this.vignette = null;
  }

  makeVignette() {
    const w = Math.ceil(this.viewW);
    const h = Math.ceil(this.viewH);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) * 0.55);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(4,2,10,0.78)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    this.vignette = c;
  }

  sprite(src, id, x, y, size, flip = false, rot = 0) {
    const g = this.g;
    const sx = (id % COLS) * T;
    const sy = Math.floor(id / COLS) * T;
    if (!flip && !rot) {
      g.drawImage(src, sx, sy, T, T, x - size / 2, y - size / 2, size, size);
      return;
    }
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    if (flip) g.scale(-1, 1);
    g.drawImage(src, sx, sy, T, T, -size / 2, -size / 2, size, size);
    g.restore();
  }

  // 怪物剪影用的纯黑贴图
  shadowTex() {
    if (!this._shadow) this._shadow = tint(this.img, 'rgba(6,2,10,0.96)');
    return this._shadow;
  }

  // 标题画面：祭坛、火盆、黑暗中的怪物剪影、手持当前武器的主角
  drawTitle(t, weapon, color) {
    drawTitleScene(this, t, weapon, color);
  }

  // 主菜单背景：缓慢漂移的地面
  drawIdle(t) {
    const g = this.g;
    const k = this.scale * this.dpr;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.imageSmoothingEnabled = false;
    const cx = t * 14 - this.viewW / 2;
    const cy = t * 8 - this.viewH / 2;
    g.save();
    g.translate(-cx, -cy);
    this.bg.draw(g, cx, cy, this.viewW, this.viewH, t, this.glow);
    this.bg.drawProps(g, t, this.glow);
    g.restore();
    this.screenFx(t, null);
    g.fillStyle = 'rgba(6,4,14,0.35)';
    g.fillRect(0, 0, this.viewW, this.viewH);
  }

  draw(run, ui) {
    const g = this.g;
    const w = run.world;
    const p = w.player;
    const k = this.scale * this.dpr;
    const vw = this.viewW;
    const vh = this.viewH;
    const t = w.time;
    let sx = 0;
    let sy = 0;
    if (w.shake > 0) {
      sx = (Math.random() - 0.5) * w.shake;
      sy = (Math.random() - 0.5) * w.shake;
    }
    const cx = p.x - vw / 2 + sx;
    const cy = p.y - vh / 2 + sy;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.imageSmoothingEnabled = false;
    g.save();
    g.translate(-cx, -cy);

    this.bg.draw(g, cx, cy, vw, vh, t, this.glow);

    const x0 = cx - 40;
    const y0 = cy - 40;
    const x1 = cx + vw + 40;
    const y1 = cy + vh + 40;
    const inView = (o) => o.x > x0 && o.x < x1 && o.y > y0 && o.y < y1;

    this.drawCraters(w, t);
    this.drawZones(w, t, inView);
    this.drawMarks(w, t);
    this.drawVortex(w);
    this.drawPickups(w, t, inView);
    this.bg.drawProps(g, t, this.glow);
    this.drawNpcs(run, w, t);
    this.drawEnemies(w, t, inView, p);
    this.drawCompanions(w, t);
    this.drawShooters(w, t);
    this.drawPlayer(w, p, t, run.loadout.weapon);
    this.drawHeld(w, p, t, p.x, p.y, 1);

    // ---- 叠加发光层
    g.globalCompositeOperation = 'lighter';
    this.drawHalo(w, p, t);
    this.drawWeaponFx(w, p, t);
    this.drawSwipes(w, t);
    this.drawWaves(w);
    this.drawBullets(w, t, inView);
    this.drawArcs(w, t);
    this.drawBolts(w);
    this.drawBooms(w);
    this.drawParticles(w, true);
    this.drawEnemyBullets(w, inView);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    this.drawParticles(w, false);
    this.drawRings(w);
    if (this.showNumbers) this.drawNumbers(w);

    g.restore();
    this.offscreenArrows(run, cx, cy);
    this.screenFx(t, w, run);

    // 固定摇杆：始终显示底座，按住时亮起
    if (ui && ui.stick && !run.modal && !ui.paused && !run.over) {
      const s = ui.stick;
      const on = s.active;
      g.globalAlpha = on ? 0.6 : 0.28;
      g.strokeStyle = '#d9b26a';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(s.ox, s.oy, s.R, 0, TAU);
      g.stroke();
      g.globalAlpha = on ? 0.2 : 0.08;
      g.fillStyle = '#d9b26a';
      g.fill();
      // 四个方向刻度
      g.globalAlpha = on ? 0.6 : 0.3;
      g.fillStyle = '#f4e2b8';
      for (let i = 0; i < 4; i++) {
        const a = (i * TAU) / 4;
        g.save();
        g.translate(s.ox + Math.cos(a) * (s.R - 7), s.oy + Math.sin(a) * (s.R - 7));
        g.rotate(a);
        g.beginPath();
        g.moveTo(3, 0);
        g.lineTo(-2, -3);
        g.lineTo(-2, 3);
        g.fill();
        g.restore();
      }
      g.globalAlpha = on ? 0.9 : 0.45;
      g.fillStyle = '#f4e2b8';
      g.beginPath();
      g.arc(s.ox + s.dx * s.R * 0.75, s.oy + s.dy * s.R * 0.75, s.R * 0.36, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ 新元素
  drawCraters(w, t) {
    if (!w.craters) return;
    const g = this.g;
    for (const c of w.craters) {
      const a = c.fade < 0 ? 1 : Math.max(0, 1 - c.fade / 8);
      const grd = g.createRadialGradient(c.x, c.y, c.R * 0.15, c.x, c.y, c.R);
      grd.addColorStop(0, `rgba(10,4,6,${0.92 * a})`);
      grd.addColorStop(0.65, `rgba(40,18,14,${0.7 * a})`);
      grd.addColorStop(1, 'rgba(40,18,14,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.ellipse(c.x, c.y, c.R, c.R * 0.8, 0, 0, TAU);
      g.fill();
      // 熔岩裂纹
      g.globalAlpha = a * (0.6 + 0.3 * Math.sin(t * 3));
      g.strokeStyle = '#ff7a2a';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const an = (i / 7) * TAU + 0.3;
        g.moveTo(c.x + Math.cos(an) * c.R * 0.2, c.y + Math.sin(an) * c.R * 0.16);
        g.lineTo(c.x + Math.cos(an + 0.2) * c.R * 0.95, c.y + Math.sin(an + 0.2) * c.R * 0.76);
      }
      g.stroke();
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'lighter';
      this.dot(c.x, c.y, c.R * 0.9, '#ff5a1a', 0.22 * a);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
  }

  drawZones(w, t, inView) {
    if (!w.zones.length) return;
    const g = this.g;
    g.globalCompositeOperation = 'lighter';
    for (const z of w.zones) {
      if (!inView(z)) continue;
      const k = z.t / z.dur;
      const a = k < 0.1 ? k / 0.1 : k > 0.75 ? (1 - k) / 0.25 : 1;
      if (z.kind === 'lava') {
        this.dot(z.x, z.y, z.R * 1.6, '#ff5a1a', 0.5 * a);
        this.dot(z.x, z.y, z.R * 0.8, '#ffc04a', 0.55 * a * (0.7 + 0.3 * Math.sin(t * 12 + z.seed)));
      } else {
        this.dot(z.x, z.y, z.R * 1.3, '#8a3aff', 0.35 * a);
        this.dot(z.x, z.y, z.R * 0.6, '#c08aff', 0.3 * a);
      }
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  drawNpcs(run, w, t) {
    const g = this.g;
    for (const n of w.npcs) {
      const a = n.gone ? Math.max(0, 1 - n.fade / 0.8) : Math.min(1, n.t * 3);
      if (a <= 0) continue;
      const bob = Math.sin(t * 3 + n.x) * 2;
      // 底座光圈
      g.globalCompositeOperation = 'lighter';
      this.dot(n.x, n.y + 8, 36, n.color, 0.3 * a * (n.near ? 1.6 : 1));
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = a * 0.8;
      g.strokeStyle = n.color;
      g.lineWidth = 1.5;
      g.beginPath();
      g.ellipse(n.x, n.y + 10, 18, 6, 0, 0, TAU);
      g.stroke();
      g.globalAlpha = a;
      if (n.kind === 'altar') {
        this.bg.pillar(g, n.x, n.y + 8, 0.6);
        const f = n.charge / 2;
        g.globalCompositeOperation = 'lighter';
        this.dot(n.x, n.y - 14, 12 + f * 14, '#ff9a3a', 0.6 + f * 0.4);
        g.globalCompositeOperation = 'source-over';
        if (f > 0) {
          g.strokeStyle = '#ffd36b';
          g.lineWidth = 3;
          g.beginPath();
          g.arc(n.x, n.y, 26, -Math.PI / 2, -Math.PI / 2 + f * TAU);
          g.stroke();
        }
      } else if (n.kind === 'chest') {
        if (!n.locked) {
          g.globalCompositeOperation = 'lighter';
          this.dot(n.x, n.y, 44, '#ffe08a', 0.45 + 0.2 * Math.sin(t * 5));
          g.globalAlpha = 0.25;
          const grd = g.createLinearGradient(0, n.y - 140, 0, n.y);
          grd.addColorStop(0, 'rgba(255,220,120,0)');
          grd.addColorStop(1, 'rgba(255,220,120,1)');
          g.fillStyle = grd;
          g.fillRect(n.x - 12, n.y - 140, 24, 140);
          g.globalCompositeOperation = 'source-over';
          g.globalAlpha = a;
        }
        this.sprite(this.img, n.tile, n.x, n.y + bob * 0.5, 30);
        if (n.locked) {
          g.strokeStyle = '#ff5a3a';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(n.x, n.y, 20 + Math.sin(t * 6) * 2, 0, TAU);
          g.stroke();
        }
      } else {
        this.sprite(this.img, n.tile, n.x, n.y + bob, 26, false);
        if (n.tint) {
          g.globalAlpha = a * 0.5;
          this.sprite(this.fire, n.tile, n.x, n.y + bob, 26);
          g.globalAlpha = a;
        }
      }
      // 头顶标记
      g.font = `11px ${UI_FONT}`;
      g.textAlign = 'center';
      g.lineWidth = 2.6;
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      const label = n.trial ? '试炼中' : n.locked ? '守卫中' : n.name || '';
      g.strokeText(label, n.x, n.y - 24 + bob);
      g.fillStyle = n.color;
      g.fillText(label, n.x, n.y - 24 + bob);
      g.globalAlpha = 1;
    }
    // 秘法试炼的法阵
    const T = run.ev && run.ev.trial;
    if (T) {
      g.globalAlpha = 0.6;
      g.strokeStyle = '#7fd4ff';
      g.lineWidth = 2;
      g.setLineDash([8, 6]);
      g.lineDashOffset = -t * 30;
      g.beginPath();
      g.arc(T.x, T.y, T.R, 0, TAU);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
  }

  // 幻身 / 影子：玩家精灵的半透明着色版本，手里拿着同样的武器
  drawShooters(w, t) {
    if (!w.shooters.length) return;
    const g = this.g;
    for (const s of w.shooters) {
      const a = s.kind === 'shadow' ? Math.min(1, s.life / 0.4, (s.life0 - s.life) / 0.2 + 0.2) : 0.75;
      g.globalCompositeOperation = 'lighter';
      this.dot(s.x, s.y, 20, s.kind === 'shadow' ? '#6a4aff' : '#b58cff', 0.35 * a);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = a * 0.85;
      this.sprite(this.shadeTex, PLAYER_TILE, s.x, s.y - 2, PLAYER_SIZE, w.player.face < 0);
      g.globalAlpha = a;
      this.drawHeld(w, s, t, s.x, s.y, a);
      g.globalAlpha = 1;
    }
  }

  // 手持武器：朝最近的瞄准方向
  drawHeld(w, who, t, x, y, alpha) {
    const ang = w.aimAng ?? (w.player.face < 0 ? Math.PI : 0);
    const art = w.weapon.art;
    if (!art || w.weapon.behavior === 'sweep') return;
    const kick = w.muzzle ? 1 - w.muzzle.t / 0.06 : 0;
    const swing = w.ws && w.ws.swing > 0 ? w.ws.swing / 0.12 : 0;
    const col = w.st.color;
    this.g.globalAlpha = alpha;
    if (w.weapon.legend) {
      this.g.globalCompositeOperation = 'lighter';
      this.dot(x + Math.cos(ang) * 10, y + 2 + Math.sin(ang) * 10, 14, col, 0.4 + 0.2 * Math.sin(t * 6));
      this.g.globalCompositeOperation = 'source-over';
      this.g.globalAlpha = alpha;
    }
    drawWeapon(this.g, art, x + Math.cos(ang) * 5, y + 4 + Math.sin(ang) * 3, ang, col, t, { kick, swing });
    // 双持：另一只手
    if (w.st.dual > 0 && who === w.player) drawWeapon(this.g, art, x - Math.cos(ang) * 2 + Math.sin(ang) * 5, y + 4 - Math.cos(ang) * 3, ang + 0.18, col, t, { kick: kick * 0.7 });
    // 尖端发光（法杖、电枪等）
    const tip = (TIP[art] || 12) * 0.85;
    if (art === 'staff' || art === 'tesla' || art === 'laser' || art === 'horn') {
      this.g.globalCompositeOperation = 'lighter';
      this.dot(x + Math.cos(ang) * (tip + 4), y + 3 + Math.sin(ang) * (tip + 4), 6 + Math.sin(t * 10) * 1.5, col, 0.8 * alpha);
      this.g.globalCompositeOperation = 'source-over';
    }
    this.g.globalAlpha = 1;
  }

  drawHalo(w, p) {
    const h = w.halo;
    if (!h) return;
    const g = this.g;
    const k = h.t / h.dur;
    const r = h.R * k;
    g.globalAlpha = 1 - k * 0.8;
    g.strokeStyle = '#fff2c8';
    g.lineWidth = 10 * (1 - k) + 2;
    g.beginPath();
    g.arc(p.x, p.y, r, 0, TAU);
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = '#ffd76a';
    g.beginPath();
    g.arc(p.x, p.y, r * 0.92, 0, TAU);
    g.stroke();
    g.globalAlpha = 1;
  }

  drawSwipes(w) {
    const g = this.g;
    for (const s of w.swipes) {
      const k = s.t / s.dur;
      const a = 1 - k;
      const R = s.R * (0.7 + 0.4 * k);
      g.globalAlpha = a * 0.75;
      g.strokeStyle = s.heavy ? '#ffb36b' : '#ffe4c8';
      g.lineWidth = s.heavy ? 12 : 6;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(s.x, s.y, R, s.ang - s.arc * (1 - k * 0.3), s.ang + s.arc * (1 - k * 0.3));
      g.stroke();
      g.globalAlpha = a;
      g.strokeStyle = '#ffffff';
      g.lineWidth = s.heavy ? 4 : 2;
      g.beginPath();
      g.arc(s.x, s.y, R, s.ang - s.arc * 0.6, s.ang + s.arc * 0.6);
      g.stroke();
      g.lineCap = 'butt';
      this.dot(s.x + Math.cos(s.ang) * R, s.y + Math.sin(s.ang) * R, s.heavy ? 22 : 12, '#ffc890', a * 0.8);
    }
    g.globalAlpha = 1;
  }

  drawWaves(w) {
    const g = this.g;
    for (const v of w.waves) {
      const k = v.t / v.life;
      const a = 1 - k;
      g.save();
      g.translate(v.x, v.y);
      g.rotate(v.ang);
      g.globalAlpha = a * 0.75;
      g.strokeStyle = '#ffb36b';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(-v.w * 0.4, 0, v.w * 0.55, -1, 1);
      g.stroke();
      g.globalAlpha = a;
      g.strokeStyle = '#fff0dc';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(-v.w * 0.4, 0, v.w * 0.55, -0.7, 0.7);
      g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------ 图层
  drawMarks(w, t) {
    const g = this.g;
    for (const m of w.marks) {
      const a = 0.25 + 0.2 * Math.sin(m.t * 22);
      g.globalAlpha = a;
      g.fillStyle = m.color;
      if (m.line) {
        g.save();
        g.translate(m.x, m.y);
        g.rotate(m.ang);
        g.fillRect(0, -16, m.len, 32);
        g.globalAlpha = 0.8;
        g.strokeStyle = m.color;
        g.lineWidth = 1.5;
        g.strokeRect(0, -16, m.len * Math.min(1, m.t / m.dur), 32);
        g.restore();
      } else {
        g.beginPath();
        g.arc(m.x, m.y, m.r, 0, TAU);
        g.fill();
        g.globalAlpha = 0.9;
        g.strokeStyle = m.color;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(m.x, m.y, m.r * Math.min(1, m.t / m.dur), 0, TAU);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }

  drawVortex(w) {
    const g = this.g;
    for (const v of w.vortex) {
      const r = v.R * (1 - v.t / v.dur) * 0.6 + 14;
      const grd = g.createRadialGradient(v.x, v.y, 2, v.x, v.y, r);
      grd.addColorStop(0, 'rgba(0,0,0,0.95)');
      grd.addColorStop(0.6, 'rgba(90,30,160,0.55)');
      grd.addColorStop(1, 'rgba(90,30,160,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(v.x, v.y, r, 0, TAU);
      g.fill();
    }
  }

  drawPickups(w, t, inView) {
    const g = this.g;
    for (const it of w.pickups) {
      if (it.dead || !inView(it)) continue;
      const bob = Math.sin(t * 5 + it.x) * 1.5;
      if (it.kind === 'gem') {
        const big = it.v >= 10 ? 2 : it.v > 1 ? 1 : 0;
        const s = [3.5, 5, 6.5][big];
        const col = ['#58d8ff', '#7affb0', '#ff6bd6'][big];
        g.globalCompositeOperation = 'lighter';
        this.dot(it.x, it.y + bob, s * 3, col, 0.35);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(it.x, it.y - s + bob);
        g.lineTo(it.x + s * 0.7, it.y + bob);
        g.lineTo(it.x, it.y + s + bob);
        g.lineTo(it.x - s * 0.7, it.y + bob);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.fillRect(it.x - 1, it.y - s * 0.6 + bob, 1.5, s * 0.6);
      } else if (it.kind === 'coin') {
        g.globalCompositeOperation = 'lighter';
        this.dot(it.x, it.y + bob, 9, '#ffcc40', 0.35);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
        const sq = Math.abs(Math.cos(t * 4 + it.x));
        g.fillStyle = '#ffd23f';
        g.beginPath();
        g.ellipse(it.x, it.y + bob, 3.8 * (0.3 + 0.7 * sq), 3.8, 0, 0, TAU);
        g.fill();
        g.fillStyle = '#fff3a0';
        g.fillRect(it.x - 0.8, it.y - 2 + bob, 1.6, 3);
      } else if (it.kind === 'magnet') {
        g.strokeStyle = '#ff4a4a';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(it.x, it.y + bob, 5, Math.PI, 0, true);
        g.stroke();
        g.fillStyle = '#ddd';
        g.fillRect(it.x - 6.5, it.y + bob - 1, 3, 3);
        g.fillRect(it.x + 3.5, it.y + bob - 1, 3, 3);
      } else if (it.kind === 'bomb') {
        g.fillStyle = '#2a2a2a';
        g.beginPath();
        g.arc(it.x, it.y + bob, 5.5, 0, TAU);
        g.fill();
        g.globalCompositeOperation = 'lighter';
        this.dot(it.x + 3, it.y - 7 + bob, 5, Math.sin(t * 18) > 0 ? '#ffb030' : '#ff4020', 0.9);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      } else {
        if (it.kind === 'chest') {
          g.globalCompositeOperation = 'lighter';
          this.dot(it.x, it.y + bob, 26, '#ffc850', 0.35 + 0.15 * Math.sin(t * 6));
          // 光柱
          g.globalAlpha = 0.18;
          const grd = g.createLinearGradient(0, it.y - 70, 0, it.y);
          grd.addColorStop(0, 'rgba(255,210,100,0)');
          grd.addColorStop(1, 'rgba(255,210,100,1)');
          g.fillStyle = grd;
          g.fillRect(it.x - 7, it.y - 70, 14, 70);
          g.globalCompositeOperation = 'source-over';
          g.globalAlpha = 1;
        }
        this.sprite(this.img, PICKUP_TILE[it.kind] || 115, it.x, it.y + bob, it.kind === 'chest' ? 22 : 18);
      }
    }
    g.globalAlpha = 1;
  }

  drawEnemies(w, t, inView, p) {
    const g = this.g;
    // 阴影
    g.fillStyle = 'rgba(0,0,0,0.38)';
    for (const e of w.enemies) {
      if (!e.alive || !inView(e)) continue;
      g.beginPath();
      g.ellipse(e.x, e.y + e.r * 0.85, e.r * 0.85, e.r * 0.3, 0, 0, TAU);
      g.fill();
    }
    for (const e of w.enemies) {
      if (!e.alive || !inView(e)) continue;
      const size = e.r * ENEMY_K;
      const flip = p.x < e.x;
      let yy = e.y;
      if (e.def.flutter) yy += Math.sin(t * 12 + e.seed) * 2;
      const age = t - e.spawnT;
      if (e.elite || e.boss) {
        g.globalCompositeOperation = 'lighter';
        this.dot(e.x, e.y, e.r * 2.4, e.boss ? '#ff3040' : '#ffb830', 0.35 + 0.1 * Math.sin(t * 5));
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      }
      if (e.madT > 0) {
        g.globalCompositeOperation = 'lighter';
        this.dot(e.x, e.y, e.r * 2, '#ffd84a', 0.4 + 0.3 * Math.sin(t * 20));
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      }
      g.globalAlpha = (e.def.phase ? 0.75 : 1) * Math.min(1, age * 4);
      // 异变体：第二张图缩小叠在背后，形成“两只怪长在一起”的样子
      if (e.tile2 != null) this.sprite(this.tinted(e.tint), e.tile2, e.x + (flip ? 5 : -5), yy - 5, size * 0.8, !flip);
      this.sprite(this.img, e.tile, e.x, yy, size, flip);
      if (e.tint) this.sprite(this.tinted(e.tint), e.tile, e.x, yy, size, flip);
      // 受击闪白：半透明叠一层，不把整只怪刷成纯白（一群怪同时被打时不会糊成一片）
      if (e.flash > 0) {
        const fa = g.globalAlpha;
        g.globalAlpha = fa * 0.55;
        this.sprite(this.white, e.tile, e.x, yy, size, flip);
        g.globalAlpha = fa;
      }
      if (e.goblin) this.highlight(e.x, e.y, e.r * 1.9, '#ffd76a', t, '宝箱怪');
      if (e.frz > 0 || e.frostT > 0) this.sprite(this.ice, e.tile, e.x, yy, size, flip);
      else if (e.rotT > 0 || e.burnT > 0) {
        if ((t * 10 + e.seed) % 2 < 1) this.sprite(this.fire, e.tile, e.x, yy, size, flip);
      } else if (e.poisonT > 0 && (t * 6 + e.seed) % 2 < 1) this.sprite(this.toxic, e.tile, e.x, yy, size, flip);
      g.globalAlpha = 1;
      // 精英血条
      if (e.elite && !e.boss) {
        const f = Math.max(0, e.hp / e.maxHp);
        const bw = 30;
        g.fillStyle = 'rgba(0,0,0,0.75)';
        g.fillRect(e.x - bw / 2 - 1, e.y - e.r - 9, bw + 2, 5);
        g.fillStyle = '#ffcc33';
        g.fillRect(e.x - bw / 2, e.y - e.r - 8, bw * f, 3);
      }
      // 异常积累条
      if (e.sb) this.statusBars(e);
      // 中毒 / 腐蚀的冒泡
      if (this.hiFx && (e.poisonT > 0 || e.rotT > 0) && Math.random() < 0.08 && w.parts.length < 650) {
        w.parts.push({ x: e.x + (Math.random() - 0.5) * e.r, y: e.y - e.r * 0.3, vx: 0, vy: -26, t: 0, dur: 0.5, color: e.rotT > 0 ? '#ff8a3d' : '#8be04e', size: 2.5, kind: 'glow', drag: 1 });
      }
    }
  }

  statusBars(e) {
    const g = this.g;
    const bw = e.boss ? 46 : Math.max(18, e.r * 2);
    let yy = e.y + e.r + (e.boss ? 10 : 4);
    for (const s of STATUS) {
      const v = e.sb[s.id];
      if (!(v > 0.5)) continue;
      const f = Math.min(1, v / statusCap(e, s.id));
      g.fillStyle = 'rgba(0,0,0,0.75)';
      g.fillRect(e.x - bw / 2 - 1, yy - 1, bw + 2, 4);
      g.fillStyle = s.color;
      g.fillRect(e.x - bw / 2, yy, bw * f, 2);
      if (f > 0.75) {
        g.globalCompositeOperation = 'lighter';
        this.dot(e.x - bw / 2 + bw * f, yy + 1, 5, s.color, 0.8);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      }
      yy += 4;
    }
  }

  // 特殊目标高亮：脉动光晕 + 旋转虚线圈 + 头顶标签
  highlight(x, y, r, color, t, label) {
    const g = this.g;
    g.globalCompositeOperation = 'lighter';
    this.dot(x, y, r * 2.2, color, 0.45 + 0.2 * Math.sin(t * 7));
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.95;
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.setLineDash([6, 5]);
    g.lineDashOffset = -t * 40;
    g.beginPath();
    g.arc(x, y, r + 4 + Math.sin(t * 6) * 2, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    if (label) {
      g.font = `11px ${UI_FONT}`;
      g.textAlign = 'center';
      g.lineWidth = 2.6;
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.strokeText(label, x, y - r - 10);
      g.fillStyle = color;
      g.fillText(label, x, y - r - 10);
    }
    g.globalAlpha = 1;
  }

  tinted(color) {
    let c = this.tintCache.get(color);
    if (!c) {
      c = tint(this.img, color);
      this.tintCache.set(color, c);
    }
    return c;
  }

  // 当前所有武器实例：主手 + 副手 + 幻身 + 影子（world.inst 每帧更新）
  instances(w) {
    return w.inst && w.inst.length ? w.inst : [{ ws: w.ws, st: w.st, alpha: 1, kind: 'main' }];
  }

  drawCompanions(w, t) {
    const g = this.g;
    const dogs = w.companions.map((d) => [d, 1]);
    for (const it of this.instances(w)) {
      const ws = it.ws;
      if (!ws) continue;
      if (w.weapon.behavior === 'sweep' && ws.blades && ws.blades.length) {
        const ox = ws.ox ?? w.player.x;
        const oy = ws.oy ?? w.player.y;
        const shade = it.kind === 'shadow';
        const col = shade ? '#9a7aff' : it.st.color || '#d7e6ff';
        const rate = it.st.rate || 1;
        for (const a of ws.blades) this.drawAxe(ox, oy, a, ws.L, ws.head, col, rate, it.alpha, shade, t);
      }
      if (ws.dogs) for (const d of ws.dogs) dogs.push([d, it.alpha, it.kind === 'shadow']);
    }
    for (const [d, alpha, shade] of dogs) {
      this.g.globalAlpha = alpha;
      const s = d.bite > 0 ? 22 : 18;
      this.g.fillStyle = 'rgba(0,0,0,0.35)';
      this.g.beginPath();
      this.g.ellipse(d.x, d.y + 7, 7, 2.5, 0, 0, TAU);
      this.g.fill();
      this.sprite(shade ? this.shadeTex : this.img, DOG_TILE, d.x, d.y + (d.moving ? Math.sin(t * 20 + d.seed) * 1.2 : 0), s, d.face < 0);
      this.g.globalAlpha = 1;
    }
  }

  // 长柄战斧：斧柄从角色身上伸出去，斧刃在末端，后面拖一道扫过的光弧
  drawAxe(ox, oy, a, L, head, col, rate, alpha, shade, t) {
    const g = this.g;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // 扫过的光弧（转得越快越长）
    // 只在斧刃经过的外圈留一道细光弧（不填满整个扇形，避免糊成一片白）
    const trail = Math.min(1.1, 0.3 + rate * 0.25);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      g.globalAlpha = (0.16 - k * 0.04) * alpha;
      g.strokeStyle = col;
      g.lineWidth = head * (1.6 - k * 0.4);
      g.beginPath();
      g.arc(ox, oy, L - head * 0.2, a - trail * (1 - k * 0.25), a);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = alpha;
    // 斧柄
    const x0 = ox + ca * 9;
    const y0 = oy + sa * 9;
    const x1 = ox + ca * (L - head * 0.6);
    const y1 = oy + sa * (L - head * 0.6);
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(10,6,4,0.85)';
    g.lineWidth = 5.5;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = shade ? '#6a52b0' : '#8a5a34';
    g.lineWidth = 3.2;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = shade ? '#9a82e0' : '#c08a5a';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0 - sa * 0.8, y0 + ca * 0.8);
    g.lineTo(x1 - sa * 0.8, y1 + ca * 0.8);
    g.stroke();
    // 斧刃：在末端，刃口朝挥动方向（切线方向）
    const hx = ox + ca * L;
    const hy = oy + sa * L;
    g.save();
    g.translate(hx, hy);
    g.rotate(a);
    const H = head * 1.45;
    g.fillStyle = 'rgba(10,6,4,0.85)';
    g.beginPath();
    g.moveTo(-H * 0.9, -H * 0.35);
    g.quadraticCurveTo(-H * 0.2, H * 1.55, H * 0.9, H * 1.25);
    g.lineTo(H * 0.75, -H * 0.15);
    g.quadraticCurveTo(0, -H * 0.55, -H * 0.9, -H * 0.35);
    g.fill();
    const blade = g.createLinearGradient(0, -H * 0.4, 0, H * 1.3);
    blade.addColorStop(0, shade ? '#8a7ad0' : '#6a7080');
    blade.addColorStop(0.55, shade ? '#c8b8ff' : '#d8dde8');
    blade.addColorStop(1, '#ffffff');
    g.fillStyle = blade;
    g.beginPath();
    g.moveTo(-H * 0.7, -H * 0.2);
    g.quadraticCurveTo(-H * 0.1, H * 1.35, H * 0.75, H * 1.05);
    g.lineTo(H * 0.6, -H * 0.05);
    g.quadraticCurveTo(0, -H * 0.4, -H * 0.7, -H * 0.2);
    g.fill();
    // 刃口高光
    g.strokeStyle = col;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(-H * 0.55, H * 0.35);
    g.quadraticCurveTo(-H * 0.05, H * 1.25, H * 0.7, H * 0.98);
    g.stroke();
    g.restore();
    g.lineCap = 'butt';
    g.globalAlpha = 1;
    if (!shade) {
      g.globalCompositeOperation = 'lighter';
      this.dot(hx + -sa * head * 0.8, hy + ca * head * 0.8, head * 2, col, 0.2 * alpha);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
  }

  drawPlayer(w, p, t, weapon) {
    const g = this.g;
    // 脚下光环
    g.globalCompositeOperation = 'lighter';
    this.dot(p.x, p.y + 4, 26, '#d9b26a', 0.16);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.55;
    g.strokeStyle = '#d9b26a';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(p.x, p.y + 12, 15, 5, 0, 0, TAU);
    g.stroke();
    g.globalAlpha = 1;
    if (p.inv > 0) {
      g.strokeStyle = `rgba(255,236,160,${0.55 + 0.3 * Math.sin(t * 20)})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p.x, p.y, 16, 0, TAU);
      g.stroke();
    }
    if (p.shield > 0) {
      g.strokeStyle = 'rgba(120,210,255,0.8)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(p.x, p.y, 13, 0, TAU);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.beginPath();
    g.ellipse(p.x, p.y + 12, 10, 3.5, 0, 0, TAU);
    g.fill();
    const blink = p.iframes > 0 && Math.floor(t * 30) % 2 === 0;
    if (!blink) {
      if (weapon?.id === 'mage') this.drawMage(p, t);
      else if (weapon?.id === 'swordsman') this.drawSwordsman(p, t);
      else if (weapon?.id === 'staffking') this.drawStaffKing(p, t);
      else if (weapon?.id === 'nezha') this.drawNezha(p, t);
      else if (weapon?.id === 'princess') this.drawPrincess(p, t);
      else this.sprite(p.hurt > 0 ? this.white : this.img, PLAYER_TILE, p.x, p.y + (p.moving ? Math.sin(t * 16) * 1.2 : 0) - 2, PLAYER_SIZE, p.face < 0);
    }
  }

  // 第四职业哪吒：保留少年短发与黑框眼镜，红金护甲、混天绫、火尖枪与风火轮。
  drawNezha(p, t) {
    const g = this.g;
    const bob = p.moving ? Math.sin(t * 18) * 1.25 : Math.sin(t * 3) * 0.35;
    g.save();
    g.translate(p.x, p.y - 2 + bob);
    if (p.face < 0) g.scale(-1, 1);
    // 火尖枪与火焰枪尖
    g.save();
    g.translate(11, -7);
    g.rotate(p.moving ? Math.sin(t * 18) * 0.18 : -0.22);
    g.fillStyle = '#9d2b18'; g.fillRect(8, -27, 3, 49);
    g.fillStyle = '#ef5530'; g.fillRect(9, -26, 1, 47);
    g.fillStyle = '#f4c65d'; g.fillRect(6, -29, 7, 3); g.fillRect(6, 19, 7, 3);
    g.fillStyle = '#ff8a28'; g.beginPath(); g.moveTo(7, -29); g.lineTo(10, -39); g.lineTo(13, -29); g.fill();
    g.fillStyle = '#fff0a0'; g.fillRect(9, -37, 2, 7);
    g.restore();
    // 混天绫飘带
    g.strokeStyle = '#ef3328'; g.lineWidth = 3.2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-8, -7); g.quadraticCurveTo(-22, -17 + Math.sin(t * 5) * 3, -19, -9); g.quadraticCurveTo(-27, 1, -18, 4); g.stroke();
    g.beginPath(); g.moveTo(7, -5); g.quadraticCurveTo(22, -18 + Math.sin(t * 4) * 3, 19, -5); g.quadraticCurveTo(28, 6, 17, 8); g.stroke();
    // 黑金内衬与白黑毛领外袍
    g.fillStyle = '#211d2a'; g.fillRect(-10, -3, 20, 18); g.fillRect(-13, 3, 26, 10);
    g.fillStyle = '#eee7d9'; g.fillRect(-10, -5, 20, 5); g.fillRect(-8, -7, 5, 3); g.fillRect(4, -7, 5, 3);
    g.fillStyle = '#29212a'; for (const [x,y] of [[-8,-3],[-3,-1],[4,-3],[8,3],[-7,7],[2,10]]) g.fillRect(x,y,3,2);
    // 金色护肩、护腕、红腰封与胸前金饰
    g.fillStyle = '#9d6b2e'; g.fillRect(-13,-5,9,5); g.fillRect(4,-5,9,5);
    g.fillStyle = '#f3c65e'; g.fillRect(-12,-5,7,1); g.fillRect(5,-5,7,1);
    g.fillStyle = '#a52a22'; g.fillRect(-11,7,22,3);
    g.fillStyle = '#edbd4e'; g.fillRect(-2,5,5,5);
    g.fillStyle = '#d9a344'; g.fillRect(-13,1,3,7); g.fillRect(10,1,3,7);
    // 火焰裤装与金边靴
    g.fillStyle = '#2a2029'; g.fillRect(-9,13,7,6); g.fillRect(2,13,7,6);
    g.fillStyle = '#d68b32'; g.fillRect(-9,16,7,2); g.fillRect(2,16,7,2);
    // 风火轮光环与火焰拖尾
    for (const x of [-7,7]) {
      g.strokeStyle = '#ff7a24'; g.lineWidth = 2;
      g.beginPath(); g.arc(x,20,4.2,0,Math.PI*2); g.stroke();
      g.fillStyle = '#ffd45b'; g.fillRect(x-1,17,2,6);
      g.fillStyle = '#ff6b20'; g.fillRect(x-2,23,2,3);
    }
    // 脸、短发和圆框眼镜
    g.fillStyle = '#efbd91'; g.fillRect(-8,-16,16,13); g.fillRect(-10,-12,2,5); g.fillRect(8,-12,2,5);
    g.fillStyle = '#17151d'; g.fillRect(-10,-20,20,6); g.fillRect(-8,-23,16,5); g.fillRect(-5,-25,10,3);
    g.fillRect(-11,-16,3,5); g.fillRect(8,-17,3,5);
    g.strokeStyle = '#17151d'; g.lineWidth = 1.6; g.beginPath(); g.arc(-4.2,-11,3.5,0,Math.PI*2); g.arc(4.2,-11,3.5,0,Math.PI*2); g.stroke();
    g.fillStyle = '#263b52'; g.fillRect(-5,-12,2,2); g.fillRect(3,-12,2,2);
    g.fillStyle = '#7b493e'; g.fillRect(-1,-6,2,1);
    if (p.hurt > 0) { g.globalAlpha = 0.28; g.fillStyle = '#fff'; g.fillRect(-14,-25,29,50); }
    g.restore();
  }

  // 第五职业魔法公主：双丸子粉结、心形皇冠、粉白礼裙、星纱披风与魔法棒。
  drawPrincess(p, t) {
    const g = this.g;
    const bob = p.moving ? Math.sin(t * 17) * 1.1 : Math.sin(t * 2.8) * 0.35;
    g.save();
    g.translate(p.x, p.y - 2 + bob);
    if (p.face < 0) g.scale(-1, 1);
    // 星心魔法棒
    g.save();
    g.translate(10, -8);
    g.rotate(p.moving ? Math.sin(t * 17) * 0.2 : -0.24);
    g.strokeStyle = '#f4c4ff'; g.lineWidth = 2.1; g.beginPath(); g.moveTo(7, 12); g.lineTo(7, -23); g.stroke();
    g.fillStyle = '#e7a9ff'; g.fillRect(5, -24, 4, 5);
    g.fillStyle = '#ff6bd6'; g.beginPath(); g.moveTo(7,-34); g.lineTo(10,-28); g.lineTo(7,-23); g.lineTo(4,-28); g.closePath(); g.fill();
    g.fillStyle = '#fff0fb'; g.fillRect(6,-30,2,4);
    g.restore();
    // 星纱披风与粉色飘带
    g.strokeStyle = 'rgba(220,160,255,0.9)'; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(-8,-5); g.quadraticCurveTo(-22,-15+Math.sin(t*4)*3,-20,4); g.stroke();
    g.beginPath(); g.moveTo(7,-5); g.quadraticCurveTo(22,-14+Math.sin(t*4+1)*3,19,5); g.stroke();
    // 粉白蓬蓬裙
    g.fillStyle = '#a94eae'; g.beginPath(); g.moveTo(-7,2); g.lineTo(7,2); g.lineTo(13,17); g.lineTo(-13,17); g.closePath(); g.fill();
    g.fillStyle = '#ff72c9'; g.beginPath(); g.moveTo(-7,1); g.lineTo(7,1); g.lineTo(15,15); g.lineTo(-15,15); g.closePath(); g.fill();
    g.fillStyle = '#ffe4f5'; g.fillRect(-12,12,24,3);
    g.fillStyle = '#fff0fa'; g.fillRect(-8,-5,16,7);
    g.fillStyle = '#ff9cda'; g.fillRect(-12,-4,7,8); g.fillRect(5,-4,7,8);
    // 金色腰带与心形胸饰
    g.fillStyle = '#e6b84f'; g.fillRect(-9,5,18,2);
    g.fillStyle = '#ff4fb8'; g.fillRect(-2,3,5,5);
    g.fillStyle = '#fff1a8'; g.fillRect(-1,4,3,2);
    // 白色长袜与粉色靴子
    g.fillStyle = '#fff0fb'; g.fillRect(-7,16,5,5); g.fillRect(2,16,5,5);
    g.fillStyle = '#ff82d0'; g.fillRect(-8,20,7,3); g.fillRect(1,20,7,3);
    g.fillStyle = '#f7c4ed'; g.fillRect(-7,20,5,1); g.fillRect(2,20,5,1);
    // 脸、双丸子发髻与眼睛
    g.fillStyle = '#f3c39e'; g.fillRect(-7,-18,14,13); g.fillRect(-9,-14,2,4); g.fillRect(7,-14,2,4);
    g.fillStyle = '#342033'; g.fillRect(-8,-23,16,7); g.fillRect(-11,-23,5,5); g.fillRect(6,-23,5,5);
    g.fillStyle = '#f28acb'; g.fillRect(-12,-22,3,4); g.fillRect(9,-22,3,4);
    g.fillStyle = '#f4c64f'; g.fillRect(-5,-26,10,2);
    g.fillStyle = '#ff4db8'; g.fillRect(-2,-28,4,3);
    g.strokeStyle = '#342033'; g.lineWidth = 1.2; g.beginPath(); g.arc(-3.5,-13,1.5,0,Math.PI*2); g.arc(3.5,-13,1.5,0,Math.PI*2); g.stroke();
    g.fillStyle = '#7d3b55'; g.fillRect(-1,-8,2,1);
    if (p.hurt > 0) { g.globalAlpha = 0.25; g.fillStyle = '#fff'; g.fillRect(-15,-29,30,53); }
    g.restore();
  }

  // 第三职业专属棍圣：短发圆框眼镜、蓝色绒衣、金饰腰带与红金金箍棒。
  drawStaffKing(p, t) {
    const g = this.g;
    const bob = p.moving ? Math.sin(t * 16) * 1.15 : Math.sin(t * 2.5) * 0.35;
    g.save();
    g.translate(p.x, p.y - 2 + bob);
    if (p.face < 0) g.scale(-1, 1);
    // 红金金箍棒，随移动轻微摆动
    g.save();
    g.translate(10, -5);
    g.rotate(p.moving ? Math.sin(t * 16) * 0.12 : -0.18);
    g.fillStyle = '#8e2d19'; g.fillRect(7, -18, 3, 37);
    g.fillStyle = '#d84b25'; g.fillRect(7, -17, 1, 35);
    g.fillStyle = '#f6c653'; g.fillRect(5, -19, 7, 3); g.fillRect(5, 17, 7, 3);
    g.fillStyle = '#fff0a0'; g.fillRect(7, -21, 3, 2); g.fillRect(7, 20, 3, 2);
    g.restore();
    // 深蓝绒衣与白色毛领
    g.fillStyle = '#142d57'; g.fillRect(-11, -3, 22, 18); g.fillRect(-14, 3, 28, 10);
    g.fillStyle = '#2d5687'; g.fillRect(-10, -1, 20, 14);
    g.fillStyle = '#e9e4d8'; g.fillRect(-10, -5, 20, 4); g.fillRect(-8, -7, 5, 3); g.fillRect(4, -7, 5, 3);
    // 金色肩饰、腰带、徽章与红色垂带
    g.fillStyle = '#a87935'; g.fillRect(-13, -5, 9, 5); g.fillRect(4, -5, 9, 5);
    g.fillStyle = '#f4ca62'; g.fillRect(-12, -5, 7, 1); g.fillRect(5, -5, 7, 1);
    g.fillStyle = '#563b2a'; g.fillRect(-11, 7, 22, 3);
    g.fillStyle = '#e9b84b'; g.fillRect(-2, 6, 5, 5);
    g.fillStyle = '#a83226'; g.fillRect(-3, 10, 2, 7); g.fillRect(1, 10, 2, 7);
    // 黑褐长裤与金纹靴
    g.fillStyle = '#332b31'; g.fillRect(-9, 13, 7, 6); g.fillRect(2, 13, 7, 6);
    g.fillStyle = '#c18a3d'; g.fillRect(-9, 17, 7, 2); g.fillRect(2, 17, 7, 2);
    // 脸、耳朵、短发
    g.fillStyle = '#efbd91'; g.fillRect(-8, -16, 16, 13); g.fillRect(-10, -12, 2, 5); g.fillRect(8, -12, 2, 5);
    g.fillStyle = '#17151d'; g.fillRect(-10, -20, 20, 6); g.fillRect(-8, -23, 16, 5); g.fillRect(-5, -25, 10, 3);
    g.fillRect(-11, -16, 3, 5); g.fillRect(8, -17, 3, 5);
    g.fillStyle = '#38313c'; g.fillRect(-6, -21, 4, 2); g.fillRect(2, -22, 4, 2);
    // 黑框眼镜与眼睛
    g.strokeStyle = '#17151d'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(-4.2, -11, 3.5, 0, Math.PI * 2); g.arc(4.2, -11, 3.5, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#263b52'; g.fillRect(-5, -12, 2, 2); g.fillRect(3, -12, 2, 2);
    g.fillStyle = '#7b493e'; g.fillRect(-1, -6, 2, 1);
    if (p.hurt > 0) { g.globalAlpha = 0.28; g.fillStyle = '#fff'; g.fillRect(-13, -25, 27, 44); }
    g.restore();
  }

  // 暗潮地牢专属主角：圆框眼镜少年法师，蓝金长袍。像素块绘制，避免额外素材依赖。
  drawMage(p, t) {
    const g = this.g;
    const bob = p.moving ? Math.sin(t * 16) * 1.1 : Math.sin(t * 2.5) * 0.35;
    g.save();
    g.translate(p.x, p.y - 2 + bob);
    if (p.face < 0) g.scale(-1, 1);
    // 法杖与蓝色晶石
    g.fillStyle = '#6b4329'; g.fillRect(10, -17, 2, 29);
    g.fillStyle = '#d5a64c'; g.fillRect(9, -19, 4, 4);
    g.fillStyle = '#1477ed'; g.fillRect(8, -24, 6, 6);
    g.fillStyle = '#75dcff'; g.fillRect(10, -23, 2, 2);
    // 披风轮廓与蓝金长袍
    g.fillStyle = '#17285d'; g.fillRect(-10, -2, 20, 17); g.fillRect(-13, 3, 26, 10);
    g.fillStyle = '#254b9b'; g.fillRect(-10, 0, 20, 13); g.fillRect(-12, 4, 24, 7);
    g.fillStyle = '#e6b94f'; g.fillRect(-10, 1, 20, 2); g.fillRect(-12, 10, 24, 2);
    g.fillStyle = '#f4d47a'; g.fillRect(-2, 1, 4, 10); g.fillRect(-5, 6, 10, 2);
    // 靴子
    g.fillStyle = '#493126'; g.fillRect(-8, 14, 6, 5); g.fillRect(3, 14, 6, 5);
    g.fillStyle = '#a87948'; g.fillRect(-8, 17, 7, 2); g.fillRect(3, 17, 7, 2);
    // 脸与耳朵
    g.fillStyle = '#efbd91'; g.fillRect(-8, -15, 16, 13); g.fillRect(-10, -11, 2, 5); g.fillRect(8, -11, 2, 5);
    // 黑色蓬松短发
    g.fillStyle = '#17151d'; g.fillRect(-10, -19, 20, 6); g.fillRect(-8, -22, 16, 5); g.fillRect(-5, -24, 10, 3);
    g.fillRect(-11, -16, 3, 5); g.fillRect(8, -17, 3, 5);
    g.fillStyle = '#38313c'; g.fillRect(-6, -21, 4, 2); g.fillRect(2, -22, 4, 2);
    // 圆框眼镜（角色识别标志）
    g.strokeStyle = '#17151d'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(-4.2, -10, 3.5, 0, Math.PI * 2); g.arc(4.2, -10, 3.5, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#263b52'; g.fillRect(-5, -11, 2, 2); g.fillRect(3, -11, 2, 2);
    g.fillStyle = '#7b493e'; g.fillRect(-1, -5, 2, 1);
    if (p.hurt > 0) { g.globalAlpha = 0.28; g.fillStyle = '#fff'; g.fillRect(-12, -24, 26, 44); }
    g.restore();
  }

  // 专属剑客：保留短发与圆框眼镜，穿白色刺绣汉服、金色护肩与深蓝披风。
  drawSwordsman(p, t) {
    const g = this.g;
    const bob = p.moving ? Math.sin(t * 16) * 1.1 : Math.sin(t * 2.5) * 0.35;
    g.save();
    g.translate(p.x, p.y - 2 + bob);
    if (p.face < 0) g.scale(-1, 1);
    // 飘动的深蓝披风与金边
    g.fillStyle = '#17264a'; g.fillRect(-13, -3, 7, 17); g.fillRect(7, -1, 7, 15);
    g.fillStyle = '#c99a45'; g.fillRect(-13, 10, 7, 2); g.fillRect(8, 10, 6, 2);
    // 白色汉服外袍与黑白斑纹内衬
    g.fillStyle = '#f2eee2'; g.fillRect(-10, -2, 20, 17); g.fillRect(-13, 3, 26, 9);
    g.fillStyle = '#29252a';
    for (const [x,y] of [[-8,2],[-3,5],[5,1],[8,8],[-7,10],[1,12]]) g.fillRect(x,y,3,2);
    // 金色护肩、腰封与刺绣纹样
    g.fillStyle = '#9b7137'; g.fillRect(-12, -4, 9, 5); g.fillRect(4, -4, 9, 5);
    g.fillStyle = '#e8c36c'; g.fillRect(-11, -4, 7, 1); g.fillRect(5, -4, 7, 1);
    g.fillStyle = '#b78b43'; g.fillRect(-10, 7, 20, 2); g.fillRect(-1, 1, 2, 11);
    g.fillStyle = '#f7dda0'; g.fillRect(-2, 4, 4, 3);
    // 黑色靴子与金属护腕
    g.fillStyle = '#28232b'; g.fillRect(-8, 14, 6, 5); g.fillRect(3, 14, 6, 5);
    g.fillStyle = '#c99a45'; g.fillRect(-8, 17, 7, 2); g.fillRect(3, 17, 7, 2);
    g.fillStyle = '#b78b43'; g.fillRect(-13, 1, 3, 6); g.fillRect(10, 1, 3, 6);
    // 脸、短发与标志性黑框圆眼镜
    g.fillStyle = '#efbd91'; g.fillRect(-8, -16, 16, 13); g.fillRect(-10, -12, 2, 5); g.fillRect(8, -12, 2, 5);
    g.fillStyle = '#17151d'; g.fillRect(-10, -20, 20, 6); g.fillRect(-8, -23, 16, 5); g.fillRect(-5, -25, 10, 3);
    g.fillRect(-11, -17, 3, 5); g.fillRect(8, -18, 3, 5);
    g.fillStyle = '#38313c'; g.fillRect(-6, -21, 4, 2); g.fillRect(2, -22, 4, 2);
    g.strokeStyle = '#17151d'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(-4.2, -11, 3.5, 0, Math.PI * 2); g.arc(4.2, -11, 3.5, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#263b52'; g.fillRect(-5, -12, 2, 2); g.fillRect(3, -12, 2, 2);
    g.fillStyle = '#7b493e'; g.fillRect(-1, -6, 2, 1);
    if (p.hurt > 0) { g.globalAlpha = 0.28; g.fillStyle = '#fff'; g.fillRect(-13, -25, 27, 44); }
    g.restore();
  }

  drawWeaponFx(w, p, t) {
    const g = this.g;
    // 枪口火光
    if (w.muzzle) {
      const m = w.muzzle;
      const a = 1 - m.t / 0.06;
      this.dot(p.x + Math.cos(m.a) * 12, p.y + Math.sin(m.a) * 12, 12, m.color, 0.7 * a);
      this.dot(p.x + Math.cos(m.a) * 12, p.y + Math.sin(m.a) * 12, 5, '#ffffff', 0.9 * a);
    }
    for (const it of this.instances(w)) {
      const ws = it.ws;
      if (!ws || !ws.on) continue;
      const ox = ws.ox ?? p.x;
      const oy = ws.oy ?? p.y;
      const col = it.kind === 'shadow' ? '#9a7aff' : it.st.color;
      const k = it.alpha;
      // 激光
      if (w.weapon.behavior === 'beam' && ws.dirs) {
        for (const a of ws.dirs) {
          const ex = ox + Math.cos(a) * ws.len;
          const ey = oy + Math.sin(a) * ws.len;
          g.lineCap = 'round';
          g.globalAlpha = 0.3 * k;
          g.strokeStyle = col;
          g.lineWidth = ws.width + 10 + Math.sin(t * 50) * 2;
          g.beginPath();
          g.moveTo(ox, oy);
          g.lineTo(ex, ey);
          g.stroke();
          g.globalAlpha = 0.75 * k;
          g.lineWidth = ws.width * 0.9;
          g.beginPath();
          g.moveTo(ox, oy);
          g.lineTo(ex, ey);
          g.stroke();
          g.globalAlpha = k;
          g.strokeStyle = '#ffffff';
          g.lineWidth = Math.max(2, ws.width * 0.35);
          g.beginPath();
          g.moveTo(ox, oy);
          g.lineTo(ex, ey);
          g.stroke();
          this.dot(ex, ey, 14 + Math.sin(t * 40) * 3, col, 0.8 * k);
          this.dot(ox + Math.cos(a) * 10, oy + Math.sin(a) * 10, 12, '#ffffff', 0.6 * k);
        }
        g.lineCap = 'butt';
      }
      // 喷火：底层的扇形热浪
      if (w.weapon.behavior === 'cone' && ws.dirs) {
        this.dot(ox + Math.cos(ws.aim) * 12, oy + Math.sin(ws.aim) * 12, 16 + Math.sin(t * 60) * 3, '#fff0c0', 0.8 * k);
        for (const a of ws.dirs) {
          g.globalAlpha = 0.2 * k;
          const grd = g.createRadialGradient(ox, oy, 4, ox, oy, ws.len);
          grd.addColorStop(0, it.kind === 'shadow' ? '#d8c8ff' : '#ffe0a0');
          grd.addColorStop(0.5, it.kind === 'shadow' ? '#8a5aff' : '#ff7a20');
          grd.addColorStop(1, 'rgba(255,60,0,0)');
          g.fillStyle = grd;
          g.beginPath();
          g.moveTo(ox, oy);
          g.arc(ox, oy, ws.len, a - ws.half * 1.1, a + ws.half * 1.1);
          g.closePath();
          g.fill();
        }
      }
    }
    g.globalAlpha = 1;
  }

  drawBullets(w, t, inView) {
    const g = this.g;
    for (const b of w.bullets) {
      if (!b.alive || !inView(b)) continue;
      const sp = b.spd || 1;
      const ux = b.vx / sp;
      const uy = b.vy / sp;
      const col = b.color;
      switch (b.kind) {
        case 'needle': {
          g.strokeStyle = col;
          g.globalAlpha = 0.55;
          g.lineWidth = 3.5;
          g.beginPath();
          g.moveTo(b.x - ux * 20, b.y - uy * 20);
          g.lineTo(b.x, b.y);
          g.stroke();
          g.globalAlpha = 1;
          g.strokeStyle = '#ffffff';
          g.lineWidth = 1.3;
          g.beginPath();
          g.moveTo(b.x - ux * 12, b.y - uy * 12);
          g.lineTo(b.x, b.y);
          g.stroke();
          this.dot(b.x, b.y, 6, col, 0.6);
          break;
        }
        case 'pellet': {
          this.dot(b.x, b.y, 9, col, 0.65);
          g.globalAlpha = 0.6;
          g.strokeStyle = col;
          g.lineWidth = 2.5;
          g.beginPath();
          g.moveTo(b.x - ux * 9, b.y - uy * 9);
          g.lineTo(b.x, b.y);
          g.stroke();
          this.dot(b.x, b.y, 3, '#ffffff', 1);
          break;
        }
        case 'rail': {
          // 从枪口拉到弹头的长光轨，随时间淡出
          const fade = Math.max(0, b.life / b.life0);
          g.globalAlpha = 0.25 + 0.3 * fade;
          g.strokeStyle = '#c8b8ff';
          g.lineWidth = 6;
          g.beginPath();
          g.moveTo(b.ox, b.oy);
          g.lineTo(b.x, b.y);
          g.stroke();
          g.globalAlpha = 0.9;
          g.strokeStyle = '#ffffff';
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(b.x - ux * 60, b.y - uy * 60);
          g.lineTo(b.x, b.y);
          g.stroke();
          this.dot(b.x, b.y, 14, '#d8ccff', 0.9);
          break;
        }
        case 'fireball': {
          const r = b.r * 3.2 + Math.sin(t * 30 + b.seed) * 1.5;
          this.dot(b.x, b.y, r * 1.8, '#ff5a1a', 0.55);
          this.dot(b.x, b.y, r, '#ffb040', 0.9);
          this.dot(b.x, b.y, r * 0.45, '#fff2c0', 1);
          if (this.hiFx && w.parts.length < 650 && Math.random() < 0.7) {
            w.parts.push({ x: b.x, y: b.y, vx: -ux * 30 + (Math.random() - 0.5) * 30, vy: -uy * 30 + (Math.random() - 0.5) * 30, t: 0, dur: 0.35, color: '#ff8a2a', size: 3 + Math.random() * 2, kind: 'flame', drag: 2 });
          }
          break;
        }
        case 'orb': {
          const r = b.r * 2.6;
          this.dot(b.x, b.y, r * 2.2, col, 0.45);
          this.dot(b.x, b.y, r, '#bff4ff', 0.9);
          this.dot(b.x, b.y, r * 0.4, '#ffffff', 1);
          // 电球表面的小电花
          g.strokeStyle = '#dffaff';
          g.lineWidth = 1;
          g.globalAlpha = 0.8;
          let s = Math.floor(t * 30) + b.seed;
          g.beginPath();
          for (let i = 0; i < 3; i++) {
            const a = ((s * 9301 + 49297 * i) % 233280) / 233280 * TAU;
            s++;
            g.moveTo(b.x + Math.cos(a) * r * 0.5, b.y + Math.sin(a) * r * 0.5);
            g.lineTo(b.x + Math.cos(a + 0.4) * r * 1.5, b.y + Math.sin(a + 0.4) * r * 1.5);
          }
          g.stroke();
          break;
        }
        case 'missile': {
          g.strokeStyle = col;
          g.globalAlpha = 0.7;
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(b.x - ux * 14, b.y - uy * 14);
          g.lineTo(b.x, b.y);
          g.stroke();
          this.dot(b.x, b.y, 8, col, 0.85);
          this.dot(b.x, b.y, 3, '#ffffff', 1);
          break;
        }
        case 'shard': {
          g.strokeStyle = col;
          g.globalAlpha = 0.85;
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(b.x - ux * 7, b.y - uy * 7);
          g.lineTo(b.x, b.y);
          g.stroke();
          this.dot(b.x, b.y, 4, '#ffffff', 0.8);
          break;
        }
        default: {
          // tracer：发光弹头 + 拖尾
          this.dot(b.x, b.y, b.r * 3.8, col, 0.7);
          g.globalAlpha = 0.7;
          g.strokeStyle = col;
          g.lineWidth = b.r * 1.5;
          g.beginPath();
          g.moveTo(b.x - ux * 16, b.y - uy * 16);
          g.lineTo(b.x, b.y);
          g.stroke();
          this.dot(b.x, b.y, b.r * 1.3, '#ffffff', 1);
        }
      }
    }
    g.globalAlpha = 1;
  }

  // 电弧：每帧重新随机折线，看起来在跳动
  drawArcs(w, t) {
    const arr = w.arcs;
    if (!arr.length) return;
    const g = this.g;
    let s = Math.floor(t * 40);
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280 - 0.5);
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? '#ffffff' : '#5fd8ff';
      g.lineWidth = pass ? 1.2 : 3.5;
      g.globalAlpha = pass ? 0.95 : 0.5;
      g.beginPath();
      for (let i = 0; i < arr.length; i += 4) {
        const ax = arr[i];
        const ay = arr[i + 1];
        const bx = arr[i + 2];
        const by = arr[i + 3];
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const n = Math.max(3, Math.min(7, Math.round(len / 14)));
        g.moveTo(ax, ay);
        for (let j = 1; j < n; j++) {
          const f = j / n;
          const off = rnd() * 14;
          g.lineTo(ax + dx * f + nx * off, ay + dy * f + ny * off);
        }
        g.lineTo(bx, by);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  drawBolts(w) {
    const g = this.g;
    for (const bo of w.bolts) {
      const a = 1 - bo.t / bo.dur;
      g.globalAlpha = a * 0.6;
      g.strokeStyle = bo.color;
      g.lineWidth = (bo.width || 3) * 1.8;
      this.jagged(bo.pts, bo.seed);
      g.globalAlpha = a;
      g.strokeStyle = '#ffffff';
      g.lineWidth = (bo.width || 3) * 0.5;
      this.jagged(bo.pts, bo.seed);
      const n = bo.pts.length;
      this.dot(bo.pts[n - 2], bo.pts[n - 1], 16, bo.color, a);
    }
    g.globalAlpha = 1;
  }

  drawBooms(w) {
    for (const b of w.booms) {
      const k = b.t / b.dur;
      const r = b.r * (0.5 + 0.8 * k);
      this.dot(b.x, b.y, r * 1.3, b.color, (1 - k) * 0.8);
      if (k < 0.35) this.dot(b.x, b.y, r * 0.6, '#ffffff', (0.35 - k) * 2.5);
    }
    this.g.globalAlpha = 1;
  }

  drawParticles(w, additive) {
    const g = this.g;
    for (const q of w.parts) {
      const k = q.t / q.dur;
      const isAdd = q.kind !== 'sq';
      if (isAdd !== additive) continue;
      const a = 1 - k;
      switch (q.kind) {
        case 'streak': {
          g.globalAlpha = a;
          g.strokeStyle = q.color;
          g.lineWidth = q.size;
          g.beginPath();
          g.moveTo(q.x, q.y);
          g.lineTo(q.x - q.vx * 0.04, q.y - q.vy * 0.04);
          g.stroke();
          break;
        }
        case 'flame': {
          // 白黄 → 橙 → 暗红，越往后越大越淡
          const col = k < 0.2 ? '#fff6d0' : k < 0.45 ? '#ffc04a' : k < 0.75 ? '#ff7a26' : '#b8301a';
          this.dot(q.x, q.y, q.size * (1 + k * 2.4), col, a * 0.9);
          break;
        }
        case 'soul': {
          this.dot(q.x, q.y, q.size * (1 + k), q.color, a * 0.5);
          break;
        }
        case 'glow': {
          this.dot(q.x, q.y, q.size * 2.2, q.color, a * 0.9);
          break;
        }
        default: {
          g.globalAlpha = a;
          g.fillStyle = q.color;
          g.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
        }
      }
    }
    g.globalAlpha = 1;
  }

  drawEnemyBullets(w, inView) {
    // 爆浆怪的爆炸预警
    for (const b of w.bombs) {
      const k = b.t / b.fuse;
      this.dot(b.x, b.y, b.r * (0.6 + 0.6 * k), '#ff3a1a', 0.25 + 0.4 * k);
    }
    for (const b of w.ebullets) {
      if (!b.alive || !inView(b)) continue;
      this.dot(b.x, b.y, b.r * 3, b.color, 0.75);
      this.dot(b.x, b.y, b.r * 0.9, '#ffffff', 1);
    }
    this.g.globalAlpha = 1;
  }

  drawRings(w) {
    const g = this.g;
    for (const r of w.rings) {
      const k = r.t / r.dur;
      const e = 1 - (1 - k) * (1 - k);
      g.globalAlpha = 1 - k;
      g.strokeStyle = r.color;
      g.lineWidth = (r.width || 2.5) * (1 - k * 0.5);
      g.beginPath();
      g.arc(r.x, r.y, r.r * (0.35 + 0.65 * e), 0, TAU);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  // 伤害数字：按伤害量级放大；暴击金色加感叹号；异常触发带名称
  drawNumbers(w) {
    const g = this.g;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const n of w.nums) {
      const life = n.label || n.s ? 1 : 0.75;
      const a = n.t < life - 0.25 ? 1 : Math.max(0, (life - n.t) / 0.25);
      const pop = n.t < 0.08 ? 1.35 - n.t * 3 : n.t < 0.16 ? 1.11 - (n.t - 0.08) * 1.4 : 1;
      g.globalAlpha = a;
      if (n.s) {
        const size = Math.round(10 * (n.size || 1) * pop);
        g.font = `${size}px ${UI_FONT}`;
        g.lineWidth = 3.5;
        g.strokeStyle = 'rgba(0,0,0,0.85)';
        g.strokeText(n.s, n.x, n.y);
        g.fillStyle = n.color;
        g.fillText(n.s, n.x, n.y);
        continue;
      }
      const mag = Math.log10(n.v + 1);
      // 字号随伤害量级缓慢增大，但有上限：百万级伤害也不会糊满屏
      let size = 7.5 + Math.min(mag, 4) * 1.6;
      if (n.crit) size *= 1.2;
      if (n.label) size *= 1.1;
      size = Math.round(Math.min(17, size) * pop);
      const txt = fmt(n.v) + (n.crit && !n.label ? '!' : '');
      g.font = `900 ${size}px ${NUM_FONT}`;
      g.lineWidth = Math.max(2.4, size * 0.26);
      g.strokeStyle = 'rgba(10,4,16,0.9)';
      if (n.label) {
        g.font = `${Math.round(size * 0.62)}px ${UI_FONT}`;
        g.lineWidth = 3;
        g.strokeText(n.label, n.x, n.y - size * 0.85);
        g.fillStyle = n.color;
        g.fillText(n.label, n.x, n.y - size * 0.85);
        g.font = `900 ${size}px ${NUM_FONT}`;
        g.lineWidth = Math.max(3, size * 0.28);
      }
      g.strokeText(txt, n.x, n.y);
      if (n.crit || n.label) {
        const grd = g.createLinearGradient(0, n.y - size / 2, 0, n.y + size / 2);
        if (n.label) {
          grd.addColorStop(0, '#ffffff');
          grd.addColorStop(1, n.color);
        } else {
          grd.addColorStop(0, '#fff6b0');
          grd.addColorStop(0.55, '#ffc23a');
          grd.addColorStop(1, '#ff7a1a');
        }
        g.fillStyle = grd;
      } else g.fillStyle = mag > 2.5 ? '#ffe6c8' : '#ffffff';
      g.fillText(txt, n.x, n.y);
    }
    g.globalAlpha = 1;
    g.textBaseline = 'alphabetic';
  }

  // ------------------------------------------------------------ 屏幕空间
  screenFx(t, w, run) {
    const g = this.g;
    const vw = this.viewW;
    const vh = this.viewH;
    // 漂浮的尘埃 / 余烬（视差）
    if (this.hiFx) {
      g.globalCompositeOperation = 'lighter';
      const px = w ? w.player.x : t * 14;
      const py = w ? w.player.y : t * 8;
      for (const a of this.ambient) {
        const x = (((a.x * vw * 1.4 - px * a.z * 0.6 + t * 6 * a.z) % (vw * 1.4)) + vw * 1.4) % (vw * 1.4) - vw * 0.2;
        const y = (((a.y * vh * 1.4 - py * a.z * 0.6 - t * 10 * a.z) % (vh * 1.4)) + vh * 1.4) % (vh * 1.4) - vh * 0.2;
        this.dot(x, y, 2 + a.z * 2.5, a.s < 3 ? '#ffb070' : '#a8b8ff', 0.25 + 0.15 * Math.sin(t * 2 + a.s));
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
    if (!this.vignette) this.makeVignette();
    g.drawImage(this.vignette, 0, 0, vw, vh);
    if (!w) return;
    const p = w.player;
    // 双生契约：视野被暗潮吞没
    if (w.st && w.st.dark > 0) {
      const grd = g.createRadialGradient(vw / 2, vh / 2, 70, vw / 2, vh / 2, 190);
      grd.addColorStop(0, 'rgba(4,2,10,0)');
      grd.addColorStop(1, 'rgba(4,2,10,0.86)');
      g.fillStyle = grd;
      g.fillRect(0, 0, vw, vh);
    }
    // 怪潮突袭：屏幕边缘泛紫
    const sg = run && run.director ? run.director.out.surge : 0;
    if (sg > 0.02) {
      const grd = g.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.hypot(vw, vh) / 2);
      grd.addColorStop(0, 'rgba(90,20,140,0)');
      grd.addColorStop(1, `rgba(110,30,170,${Math.min(0.5, sg * 1.1) * (0.75 + 0.25 * Math.sin(t * 5))})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, vw, vh);
    }
    // 受伤红边 / 低血量脉动
    if (p.hurt > 0) {
      const grd = g.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.hypot(vw, vh) / 2);
      grd.addColorStop(0, 'rgba(255,0,0,0)');
      grd.addColorStop(1, `rgba(255,20,30,${p.hurt * 1.6})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, vw, vh);
    }
    const hpF = p.hp / p.maxHp;
    if (hpF < 0.3 && run && !run.over) {
      const grd = g.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.3, vw / 2, vh / 2, Math.hypot(vw, vh) / 2);
      grd.addColorStop(0, 'rgba(120,0,0,0)');
      grd.addColorStop(1, `rgba(160,0,10,${(0.3 - hpF) * 1.8 * (0.6 + 0.4 * Math.sin(t * 6))})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, vw, vh);
    }
    if (w.flash) {
      const k = w.flash.t / w.flash.dur;
      if (w.flash.radial) {
        // 从角色向外扩散的光晕，中心亮、边缘透明，不遮住画面
        g.globalCompositeOperation = 'lighter';
        const R = Math.hypot(vw, vh) * (0.25 + 0.5 * k);
        const grd = g.createRadialGradient(vw / 2, vh / 2, 0, vw / 2, vh / 2, R);
        grd.addColorStop(0, hexA(w.flash.color, 0.5 * (1 - k)));
        grd.addColorStop(0.6, hexA(w.flash.color, 0.18 * (1 - k)));
        grd.addColorStop(1, hexA(w.flash.color, 0));
        g.fillStyle = grd;
        g.fillRect(0, 0, vw, vh);
        g.globalCompositeOperation = 'source-over';
      } else {
        g.globalAlpha = (1 - k) * 0.3;
        g.fillStyle = w.flash.color;
        g.fillRect(0, 0, vw, vh);
        g.globalAlpha = 1;
      }
    }
  }

  jagged(pts, seed) {
    const g = this.g;
    let s = seed;
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280 - 0.5);
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2];
      const ay = pts[i - 1];
      const bx = pts[i];
      const by = pts[i + 1];
      const n = 5;
      for (let j = 1; j <= n; j++) {
        const f = j / n;
        const jx = j < n ? r() * 16 : 0;
        const jy = j < n ? r() * 16 : 0;
        g.lineTo(ax + (bx - ax) * f + jx, ay + (by - ay) * f + jy);
      }
    }
    g.stroke();
  }

  offscreenArrows(run, cx, cy) {
    const g = this.g;
    const w = run.world;
    const p = w.player;
    const vw = this.viewW;
    const vh = this.viewH;
    const list = [];
    for (const e of w.enemies) if (e.alive && (e.boss || e.elite)) list.push([e.x, e.y, e.goblin ? '#ffe08a' : e.boss ? '#ff4050' : '#ffcc33', e.goblin ? '宝' : e.boss ? '首' : '']);
    for (const k of w.pickups) if (!k.dead && k.kind === 'chest') list.push([k.x, k.y, '#ffd23f', '箱']);
    for (const n of w.npcs) if (!n.gone && !n.used) list.push([n.x, n.y, n.color, n.tag || '']);
    for (const [x, y, col, tag] of list) {
      const sx = x - cx;
      const sy = y - cy;
      if (sx > 0 && sx < vw && sy > 0 && sy < vh) continue;
      const a = Math.atan2(y - p.y, x - p.x);
      const m = 22;
      const hx = vw / 2 - m;
      const hy = vh / 2 - m;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const k = Math.min(Math.abs(hx / (c || 1e-6)), Math.abs(hy / (s || 1e-6)));
      const ax = vw / 2 + c * k;
      const ay = vh / 2 + s * k;
      g.globalCompositeOperation = 'lighter';
      this.dot(ax, ay, 14, col, 0.5);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.save();
      g.translate(ax, ay);
      g.rotate(a);
      g.fillStyle = col;
      g.strokeStyle = 'rgba(0,0,0,0.7)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(10, 0);
      g.lineTo(-6, -7);
      g.lineTo(-2, 0);
      g.lineTo(-6, 7);
      g.closePath();
      g.stroke();
      g.fill();
      g.restore();
      if (tag) {
        // 字放在箭头内侧一点，避免贴边被裁
        const tx = ax - c * 16;
        const ty = ay - s * 16;
        g.font = `11px ${UI_FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = 2.6;
        g.strokeStyle = 'rgba(0,0,0,0.85)';
        g.strokeText(tag, tx, ty);
        g.fillStyle = col;
        g.fillText(tag, tx, ty);
        g.textBaseline = 'alphabetic';
      }
    }
  }
}

function fmt(v) {
  if (v >= 1e6) return (v / 1e6).toFixed(1) + 'M';
  if (v >= 1e4) return (v / 1e3).toFixed(1) + 'K';
  return String(v);
}

// '#rrggbb' → 'rgba(r,g,b,a)'
function hexA(hex, a) {
  if (hex[0] !== '#') return hex;
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
