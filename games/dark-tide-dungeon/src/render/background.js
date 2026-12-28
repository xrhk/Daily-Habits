// 地面与场景：按世界坐标分块，用坐标哈希确定每块里的装饰，同一位置永远长一样，玩家能靠地标判断自己走到了哪。
//   地砖：代码绘制的暗色石板（256×256 图案平铺），每 512 像素一块区域色调略有不同
//   装饰：裂缝、碎石、苔藓、水洼、骨头（代码绘制）；墓碑、木桶、木箱、石像等（Kenney 图集）
//   地标：符文法阵、火盆、石柱环（少量，带光照），远处就能看到
const T = 16;
const COLS = 12;
const CHUNK = 320;
const TAU = Math.PI * 2;

function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function rngOf(x, y) {
  let s = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663)) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 图集里可用作场景装饰的格子
const PROPS = [
  { id: 64, s: 26, w: 3 }, // 十字墓碑
  { id: 65, s: 26, w: 3 }, // 墓碑
  { id: 82, s: 24, w: 2 }, // 木桶
  { id: 63, s: 26, w: 1.5 }, // 木箱
  { id: 75, s: 26, w: 1 },
  { id: 72, s: 28, w: 1 }, // 桌子
  { id: 74, s: 24, w: 1 }, // 铁砧
  { id: 66, s: 24, w: 1 }, // 木盾
];

export class Background {
  constructor(img) {
    this.img = img;
    this.tile = this.makeFloor();
    this.cache = new Map();
  }

  makeFloor() {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const r = rngOf(11, 7);
    g.fillStyle = '#120f18';
    g.fillRect(0, 0, S, S);
    // 不规则石板：大块 64，偶尔拆成 4 个 32
    for (let y = 0; y < S; y += 64)
      for (let x = 0; x < S; x += 64) {
        const split = r() < 0.35;
        const cells = split ? [[0, 0, 32], [32, 0, 32], [0, 32, 32], [32, 32, 32]] : [[0, 0, 64]];
        for (const [ox, oy, sz] of cells) {
          const v = 26 + Math.floor(r() * 9);
          const px = x + ox + 1.5;
          const py = y + oy + 1.5;
          const w = sz - 3;
          g.fillStyle = `rgb(${v},${v - 5},${v + 9})`;
          g.fillRect(px, py, w, w);
          // 斜面高光 / 阴影
          g.fillStyle = 'rgba(255,255,255,0.045)';
          g.fillRect(px, py, w, 2);
          g.fillRect(px, py, 2, w);
          g.fillStyle = 'rgba(0,0,0,0.22)';
          g.fillRect(px, py + w - 2, w, 2);
          g.fillRect(px + w - 2, py, 2, w);
          // 斑驳
          for (let k = 0; k < 6; k++) {
            g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)';
            g.fillRect(px + r() * (w - 6), py + r() * (w - 6), 2 + r() * 5, 1 + r() * 3);
          }
          // 裂纹
          if (r() < 0.22) {
            g.strokeStyle = 'rgba(0,0,0,0.35)';
            g.lineWidth = 1;
            g.beginPath();
            let cx = px + r() * w;
            let cy = py + r() * w;
            g.moveTo(cx, cy);
            for (let k = 0; k < 4; k++) {
              cx += (r() - 0.5) * 16;
              cy += (r() - 0.5) * 16;
              g.lineTo(cx, cy);
            }
            g.stroke();
          }
        }
      }
    return c;
  }

  chunk(cx, cy) {
    const key = cx + ',' + cy;
    let c = this.cache.get(key);
    if (c) return c;
    const r = rngOf(cx * 7 + 3, cy * 13 + 5);
    const ox = cx * CHUNK;
    const oy = cy * CHUNK;
    c = { decals: [], props: [], lights: [], marks: [], tint: null };
    // 区域色调：每 2×2 块共用一种
    const tr = hash(cx >> 1, cy >> 1, 9);
    if (tr < 0.22) c.tint = 'rgba(60,20,90,0.10)';
    else if (tr < 0.4) c.tint = 'rgba(10,50,70,0.10)';
    else if (tr < 0.5) c.tint = 'rgba(80,40,10,0.08)';
    // 地面装饰
    const nd = 3 + Math.floor(r() * 4);
    for (let i = 0; i < nd; i++) {
      const k = r();
      c.decals.push({ x: ox + r() * CHUNK, y: oy + r() * CHUNK, k: k < 0.3 ? 'rubble' : k < 0.55 ? 'moss' : k < 0.75 ? 'crack' : k < 0.9 ? 'puddle' : 'bones', s: r(), a: r() * TAU });
    }
    // 图集装饰
    if (r() < 0.55) {
      const n = 1 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (const p of PROPS) sum += p.w;
        let x = r() * sum;
        let pick = PROPS[0];
        for (const p of PROPS) {
          x -= p.w;
          if (x <= 0) {
            pick = p;
            break;
          }
        }
        c.props.push({ x: ox + 30 + r() * (CHUNK - 60), y: oy + 30 + r() * (CHUNK - 60), id: pick.id, s: pick.s, flip: r() < 0.5 });
      }
    }
    // 地标（约 1/6 的区块）
    const lm = r();
    const mx = ox + CHUNK / 2 + (r() - 0.5) * 80;
    const my = oy + CHUNK / 2 + (r() - 0.5) * 80;
    if (lm < 0.07) {
      // 符文法阵 + 四根石柱 + 火盆
      const color = ['#8a5cff', '#4fd8ff', '#ff5a8a'][Math.floor(r() * 3)];
      c.marks.push({ k: 'rune', x: mx, y: my, r: 56 + r() * 20, color, seed: r() * 100 });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + Math.PI / 4;
        c.marks.push({ k: 'pillar', x: mx + Math.cos(a) * 92, y: my + Math.sin(a) * 92 });
      }
      c.lights.push({ x: mx, y: my, r: 150, color, flick: 0.15 });
    } else if (lm < 0.15) {
      // 一对火盆
      const d = 40 + r() * 30;
      for (const s of [-1, 1]) {
        c.marks.push({ k: 'brazier', x: mx + s * d, y: my, seed: r() * 10 });
        c.lights.push({ x: mx + s * d, y: my - 6, r: 110, color: '#ff9a3a', flick: 0.35, seed: r() * 10 });
      }
    } else if (lm < 0.19) {
      // 断柱环
      const n = 5 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        if (r() < 0.25) continue;
        const a = (i / n) * TAU;
        c.marks.push({ k: r() < 0.4 ? 'stump' : 'pillar', x: mx + Math.cos(a) * 70, y: my + Math.sin(a) * 70 });
      }
      c.marks.push({ k: 'brazier', x: mx, y: my, seed: r() * 10 });
      c.lights.push({ x: mx, y: my - 6, r: 130, color: '#ffb35a', flick: 0.3, seed: r() * 10 });
    } else if (lm < 0.24) {
      // 孤立的水晶
      const color = r() < 0.5 ? '#6fe0ff' : '#c07cff';
      c.marks.push({ k: 'crystal', x: mx, y: my, color, seed: r() * 10 });
      c.lights.push({ x: mx, y: my, r: 90, color, flick: 0.1, seed: r() * 10 });
    }
    if (this.cache.size > 300) this.cache.clear();
    this.cache.set(key, c);
    return c;
  }

  // 画地面 + 地面装饰 + 低矮场景物（在实体之下）
  draw(g, cx, cy, vw, vh, t, glow) {
    // 地砖
    const S = this.tile.width;
    const sx = Math.floor(cx / S) * S;
    const sy = Math.floor(cy / S) * S;
    for (let y = sy; y < cy + vh; y += S) for (let x = sx; x < cx + vw; x += S) g.drawImage(this.tile, x, y);
    const c0x = Math.floor((cx - 60) / CHUNK);
    const c0y = Math.floor((cy - 60) / CHUNK);
    const c1x = Math.floor((cx + vw + 60) / CHUNK);
    const c1y = Math.floor((cy + vh + 60) / CHUNK);
    const chunks = [];
    for (let y = c0y; y <= c1y; y++) for (let x = c0x; x <= c1x; x++) chunks.push([x, y, this.chunk(x, y)]);
    // 区域色调
    for (const [x, y, c] of chunks) {
      if (!c.tint) continue;
      g.fillStyle = c.tint;
      g.fillRect(x * CHUNK, y * CHUNK, CHUNK, CHUNK);
    }
    for (const [, , c] of chunks) for (const d of c.decals) this.decal(g, d);
    for (const [, , c] of chunks) for (const m of c.marks) if (m.k === 'rune') this.rune(g, m, t);
    // 光照（叠加）
    if (glow) {
      g.globalCompositeOperation = 'lighter';
      for (const [, , c] of chunks)
        for (const l of c.lights) {
          const f = 1 + Math.sin(t * 9 + (l.seed || 0)) * l.flick * 0.5 + Math.sin(t * 23 + (l.seed || 0) * 3) * l.flick * 0.3;
          const img = glow(l.color, l.r);
          g.globalAlpha = 0.22 * f;
          g.drawImage(img, l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
        }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    this.visible = chunks;
  }

  // 高出地面的场景物（石柱、火盆、墓碑），按 y 排序与实体一起画会更立体，这里简化为统一在实体前一层之下
  drawProps(g, t, glow) {
    const chunks = this.visible || [];
    const img = this.img;
    for (const [, , c] of chunks) {
      for (const p of c.props) {
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.beginPath();
        g.ellipse(p.x, p.y + p.s * 0.38, p.s * 0.4, p.s * 0.14, 0, 0, TAU);
        g.fill();
        const sx = (p.id % COLS) * T;
        const sy = Math.floor(p.id / COLS) * T;
        g.globalAlpha = 0.78;
        if (p.flip) {
          g.save();
          g.translate(p.x, p.y);
          g.scale(-1, 1);
          g.drawImage(img, sx, sy, T, T, -p.s / 2, -p.s / 2, p.s, p.s);
          g.restore();
        } else g.drawImage(img, sx, sy, T, T, p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
        g.globalAlpha = 1;
      }
      for (const m of c.marks) {
        if (m.k === 'pillar') this.pillar(g, m.x, m.y, 1);
        else if (m.k === 'stump') this.pillar(g, m.x, m.y, 0.45);
        else if (m.k === 'brazier') this.brazier(g, m, t, glow);
        else if (m.k === 'crystal') this.crystal(g, m, t, glow);
      }
    }
  }

  decal(g, d) {
    switch (d.k) {
      case 'rubble':
        g.fillStyle = 'rgba(70,62,84,0.9)';
        for (let i = 0; i < 5; i++) {
          const a = d.a + i * 1.7;
          const r = 4 + i * 2.5 * d.s;
          g.fillRect(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r, 2 + ((i * 7) % 3), 2 + ((i * 5) % 2));
        }
        break;
      case 'moss':
        g.fillStyle = 'rgba(60,110,60,0.16)';
        g.beginPath();
        g.ellipse(d.x, d.y, 14 + d.s * 16, 8 + d.s * 8, d.a, 0, TAU);
        g.fill();
        break;
      case 'crack':
        g.strokeStyle = 'rgba(0,0,0,0.45)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(d.x, d.y);
        for (let i = 1; i <= 4; i++) g.lineTo(d.x + Math.cos(d.a + i * 0.6) * i * 7, d.y + Math.sin(d.a - i * 0.4) * i * 7);
        g.stroke();
        break;
      case 'puddle':
        g.fillStyle = 'rgba(20,30,50,0.55)';
        g.beginPath();
        g.ellipse(d.x, d.y, 12 + d.s * 14, 5 + d.s * 5, 0, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(140,170,220,0.12)';
        g.fillRect(d.x - 6, d.y - 2, 8, 1.5);
        break;
      case 'bones':
        g.strokeStyle = 'rgba(200,190,170,0.35)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(d.x - 6, d.y - 3);
        g.lineTo(d.x + 6, d.y + 3);
        g.moveTo(d.x - 5, d.y + 4);
        g.lineTo(d.x + 5, d.y - 2);
        g.stroke();
        break;
    }
  }

  rune(g, m, t) {
    const pulse = 0.55 + 0.25 * Math.sin(t * 1.6 + m.seed);
    g.save();
    g.translate(m.x, m.y);
    g.globalAlpha = 0.55 * pulse;
    g.strokeStyle = m.color;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, m.r, 0, TAU);
    g.stroke();
    g.lineWidth = 1;
    g.beginPath();
    g.arc(0, 0, m.r * 0.78, 0, TAU);
    g.stroke();
    // 六芒星
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * TAU * 2 + t * 0.1;
      const x = Math.cos(a) * m.r * 0.78;
      const y = Math.sin(a) * m.r * 0.78;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    // 符文刻度
    g.rotate(-t * 0.15);
    for (let i = 0; i < 16; i++) {
      g.rotate(TAU / 16);
      g.fillStyle = m.color;
      g.fillRect(m.r * 0.84, -1.5, i % 2 ? 6 : 3, 3);
    }
    g.restore();
    g.globalAlpha = 1;
  }

  pillar(g, x, y, h) {
    const H = 34 * h;
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.beginPath();
    g.ellipse(x, y + 4, 12, 5, 0, 0, TAU);
    g.fill();
    const grd = g.createLinearGradient(x - 9, 0, x + 9, 0);
    grd.addColorStop(0, '#4a4558');
    grd.addColorStop(0.45, '#7a7590');
    grd.addColorStop(1, '#3a3548');
    g.fillStyle = grd;
    g.fillRect(x - 8, y - H, 16, H + 2);
    g.fillStyle = '#5a5568';
    g.fillRect(x - 10, y - 2, 20, 5);
    if (h > 0.6) {
      g.fillStyle = '#6a6580';
      g.fillRect(x - 11, y - H - 4, 22, 5);
    } else {
      g.fillStyle = '#3a3548';
      g.beginPath();
      g.moveTo(x - 8, y - H);
      g.lineTo(x - 2, y - H - 5);
      g.lineTo(x + 3, y - H - 1);
      g.lineTo(x + 8, y - H - 4);
      g.lineTo(x + 8, y - H);
      g.fill();
    }
  }

  brazier(g, m, t, glow) {
    const { x, y } = m;
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.beginPath();
    g.ellipse(x, y + 6, 10, 4, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#3a3040';
    g.fillRect(x - 2, y - 4, 4, 10);
    g.fillStyle = '#5a4a50';
    g.beginPath();
    g.moveTo(x - 9, y - 8);
    g.lineTo(x + 9, y - 8);
    g.lineTo(x + 6, y - 2);
    g.lineTo(x - 6, y - 2);
    g.fill();
    if (glow) {
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const f = Math.sin(t * (8 + i * 3) + m.seed + i) * 0.5 + 0.5;
        const r = 7 + f * 4 - i * 1.5;
        g.globalAlpha = 0.8 - i * 0.2;
        g.drawImage(glow(i === 0 ? '#ff7a2a' : '#ffd36b', r), x - r + (i - 1) * 2, y - 12 - f * 4 - i * 3, r * 2, r * 2);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }

  crystal(g, m, t, glow) {
    const { x, y } = m;
    const bob = Math.sin(t * 2 + m.seed) * 2;
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.ellipse(x, y + 10, 10, 4, 0, 0, TAU);
    g.fill();
    g.fillStyle = m.color;
    g.globalAlpha = 0.85;
    g.beginPath();
    g.moveTo(x, y - 22 + bob);
    g.lineTo(x + 8, y - 6 + bob);
    g.lineTo(x, y + 4 + bob);
    g.lineTo(x - 8, y - 6 + bob);
    g.fill();
    g.fillStyle = '#ffffff';
    g.globalAlpha = 0.5;
    g.beginPath();
    g.moveTo(x, y - 22 + bob);
    g.lineTo(x + 3, y - 8 + bob);
    g.lineTo(x, y + 2 + bob);
    g.fill();
    g.globalAlpha = 1;
    if (glow) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.5 + 0.2 * Math.sin(t * 3 + m.seed);
      g.drawImage(glow(m.color, 18), x - 18, y - 26 + bob, 36, 36);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }
}
