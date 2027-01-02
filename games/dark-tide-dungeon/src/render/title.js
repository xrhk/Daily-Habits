// 标题画面：艺术字 Logo（离屏 Canvas 生成）+ 标题场景（祭坛、火盆、黑暗中的怪物剪影、飘升的余烬）。
import { drawWeapon } from './weaponArt.js';

const TAU = Math.PI * 2;

// ------------------------------------------------------------ 艺术字 Logo
// 做法：同一行字画很多遍 —— 底部发光、多层下移的青铜色做出厚度、深色描边、金色渐变字面、
// 字面上叠斑驳和裂纹纹理、顶部高光斜面。最后加上带缺角的副标题飘带。
export function makeLogo(font) {
  const W = 760;
  const H = 360;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const text = '暗潮地牢';
  const size = 150;
  const cx = W / 2;
  const cy = 150;
  const F = `${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = F;

  // 背后的符文圈
  g.save();
  g.translate(cx, cy);
  g.globalAlpha = 0.55;
  g.strokeStyle = '#7a4a1a';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, 160, 0, TAU);
  g.stroke();
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(0, 0, 146, 0, TAU);
  g.stroke();
  for (let i = 0; i < 24; i++) {
    g.rotate(TAU / 24);
    g.fillStyle = '#a0662a';
    g.fillRect(150, -2, i % 2 ? 10 : 5, 4);
  }
  g.restore();

  // 1. 外发光
  g.save();
  g.shadowColor = 'rgba(255,110,30,0.85)';
  g.shadowBlur = 46;
  g.fillStyle = '#3a1406';
  g.fillText(text, cx, cy + 14);
  g.restore();
  // 2. 厚度：从下往上叠很多层
  for (let i = 18; i >= 1; i--) {
    const k = i / 18;
    g.fillStyle = `rgb(${Math.round(70 - 40 * k)},${Math.round(34 - 22 * k)},${Math.round(14 - 10 * k)})`;
    g.fillText(text, cx, cy + i);
  }
  // 3. 描边
  g.lineJoin = 'round';
  g.lineWidth = 12;
  g.strokeStyle = '#140804';
  g.strokeText(text, cx, cy);
  // 4. 字面：单独画在一张图上，叠纹理后再合成回来
  const f = document.createElement('canvas');
  f.width = W;
  f.height = H;
  const fg = f.getContext('2d');
  fg.textAlign = 'center';
  fg.textBaseline = 'middle';
  fg.font = F;
  const grd = fg.createLinearGradient(0, cy - size / 2, 0, cy + size / 2);
  grd.addColorStop(0, '#fffbe6');
  grd.addColorStop(0.28, '#ffd98a');
  grd.addColorStop(0.5, '#e0a040');
  grd.addColorStop(0.52, '#8a4e14');
  grd.addColorStop(0.7, '#c8802a');
  grd.addColorStop(1, '#ffd070');
  fg.fillStyle = grd;
  fg.fillText(text, cx, cy);
  fg.globalCompositeOperation = 'source-atop';
  // 斑驳
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    fg.fillStyle = rnd() < 0.5 ? 'rgba(60,24,6,0.35)' : 'rgba(255,250,220,0.25)';
    fg.fillRect(cx - 320 + rnd() * 640, cy - 80 + rnd() * 160, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  // 裂纹（发着暗红色的光）
  fg.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    let x = cx - 290 + rnd() * 580;
    let y = cy - 60 + rnd() * 120;
    fg.strokeStyle = 'rgba(120,20,0,0.9)';
    fg.beginPath();
    fg.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rnd() - 0.5) * 34;
      y += (rnd() - 0.2) * 22;
      fg.lineTo(x, y);
    }
    fg.stroke();
  }
  // 顶部斜面高光：把字向下错开一点抠掉，只留下上沿
  fg.globalCompositeOperation = 'source-over';
  const hl = document.createElement('canvas');
  hl.width = W;
  hl.height = H;
  const hg = hl.getContext('2d');
  hg.textAlign = 'center';
  hg.textBaseline = 'middle';
  hg.font = F;
  hg.fillStyle = 'rgba(255,255,240,0.9)';
  hg.fillText(text, cx, cy);
  hg.globalCompositeOperation = 'destination-out';
  hg.fillText(text, cx, cy + 4);
  fg.drawImage(hl, 0, 0);
  g.drawImage(f, 0, 0);
  // 5. 副标题飘带
  const ry = 268;
  const rw = 360;
  g.save();
  g.translate(cx, ry);
  g.fillStyle = '#1a0c06';
  g.strokeStyle = '#c8902e';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-rw / 2 - 34, -20);
  g.lineTo(rw / 2 + 34, -20);
  g.lineTo(rw / 2 + 14, 0);
  g.lineTo(rw / 2 + 34, 20);
  g.lineTo(-rw / 2 - 34, 20);
  g.lineTo(-rw / 2 - 14, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#f0c870';
  g.font = `600 22px "Times New Roman",Georgia,serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const sub = 'D A R K   T I D E   ·   D U N G E O N';
  g.fillText(sub, 0, 1);
  // 两侧的菱形饰钉
  for (const s of [-1, 1]) {
    g.fillStyle = '#ffd98a';
    g.beginPath();
    g.moveTo(s * (rw / 2 + 52), -7);
    g.lineTo(s * (rw / 2 + 59), 0);
    g.lineTo(s * (rw / 2 + 52), 7);
    g.lineTo(s * (rw / 2 + 45), 0);
    g.fill();
  }
  g.restore();
  return c;
}

// ------------------------------------------------------------ 标题场景
// r 为 Renderer 实例，借用它的贴图、发光、背景
export function drawTitleScene(r, t, weapon, color) {
  const g = r.g;
  const k = r.scale * r.dpr;
  const vw = r.viewW;
  const vh = r.viewH;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.imageSmoothingEnabled = false;
  const ox = Math.sin(t * 0.08) * 30;
  const cx = -vw / 2 + ox;
  const cy = -vh / 2;
  g.save();
  g.translate(-cx, -cy);
  r.bg.draw(g, cx, cy, vw, vh, t, r.glow);
  g.restore();
  // 整体压暗，留出中间的祭坛光
  g.fillStyle = 'rgba(4,2,10,0.62)';
  g.fillRect(0, 0, vw, vh);
  const px = vw / 2;
  const py = vh * 0.5;
  // 顶部的光柱（打在 Logo 上）
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const x = vw * (0.35 + i * 0.15) + Math.sin(t * 0.4 + i) * 10;
    const grd = g.createLinearGradient(0, 0, 0, vh * 0.42);
    grd.addColorStop(0, 'rgba(255,190,110,0.10)');
    grd.addColorStop(1, 'rgba(255,190,110,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(x - 14, 0);
    g.lineTo(x + 14, 0);
    g.lineTo(x + 50, vh * 0.42);
    g.lineTo(x - 50, vh * 0.42);
    g.fill();
  }
  // 祭坛光
  r.dot(px, py + 18, 150, '#ff8a3a', 0.22);
  r.dot(px, py + 18, 70, '#ffc070', 0.25);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  // 祭坛符文圈
  g.save();
  g.translate(px, py + 24);
  g.scale(1, 0.42);
  g.strokeStyle = '#ffb35a';
  g.globalAlpha = 0.75;
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(0, 0, 64, 0, TAU);
  g.stroke();
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(0, 0, 52, 0, TAU);
  g.stroke();
  g.rotate(t * 0.3);
  for (let i = 0; i < 12; i++) {
    g.rotate(TAU / 12);
    g.fillStyle = '#ffd98a';
    g.fillRect(56, -2, i % 2 ? 7 : 4, 4);
  }
  g.restore();
  g.globalAlpha = 1;
  // 黑暗中的怪物剪影：围在祭坛外，缓慢靠近又退回，眼睛发红光
  // 怪物站在祭坛后面一圈（上半圈），避开两侧的火盆
  const mobs = [
    [108, -2.0, 1.0],
    [109, -1.55, 1.25],
    [121, -1.15, 0.95],
    [110, -2.45, 1.0],
    [122, -0.8, 0.9],
    [112, -2.8, 1.1],
    [120, -0.35, 0.8],
  ];
  mobs.forEach(([tile, a, s], i) => {
    const d = 96 + Math.sin(t * 0.6 + i * 1.7) * 8;
    const x = px + Math.cos(a) * d * 1.05;
    const y = py - 6 + Math.sin(a) * d * 0.55;
    const size = 34 * s;
    g.globalAlpha = 0.85;
    r.sprite(r.shadowTex(), tile, x, y + Math.sin(t * 2 + i) * 1.5, size, Math.cos(a) > 0);
    g.globalCompositeOperation = 'lighter';
    const ey = y - size * 0.12;
    const blink = Math.sin(t * 1.3 + i * 2.1) > 0.96 ? 0 : 1;
    r.dot(x - size * 0.1, ey, 3.5, '#ff3a2a', 0.9 * blink);
    r.dot(x + size * 0.1, ey, 3.5, '#ff3a2a', 0.9 * blink);
    g.globalCompositeOperation = 'source-over';
  });
  g.globalAlpha = 1;
  // 两侧火盆
  for (const sx of [0.13, 0.87]) {
    g.save();
    g.translate(vw * sx, py + 6);
    g.scale(1.8, 1.8);
    r.bg.brazier(g, { x: 0, y: 0, seed: sx * 10 }, t, r.glow);
    g.restore();
    g.globalCompositeOperation = 'lighter';
    r.dot(vw * sx, py - 20, 70, '#ff8a3a', 0.18 + 0.05 * Math.sin(t * 9 + sx * 30));
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }
  // 主角：站在祭坛中央，手持当前选择的武器
  const bob = Math.sin(t * 2.2) * 1.5;
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.beginPath();
  g.ellipse(px, py + 26, 22, 6, 0, 0, TAU);
  g.fill();
  if (weapon?.id === 'mage' && r.magePortraitLoaded) {
    const portraitH = Math.min(vh * 0.46, 300);
    const portraitW = portraitH * 2 / 3;
    g.save();
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.shadowColor = 'rgba(55,130,255,0.48)';
    g.shadowBlur = 24;
    g.drawImage(r.magePortrait, px - portraitW / 2, py - portraitH * 0.68 + bob, portraitW, portraitH);
    g.restore();
    g.imageSmoothingEnabled = false;
  } else if (weapon?.id === 'mage') {
    r.drawMage({ x: px, y: py + bob, face: 1, moving: false, hurt: 0 }, t);
  } else if (weapon?.id === 'swordsman' && r.swordsmanPortraitLoaded) {
    const portraitH = Math.min(vh * 0.46, 300);
    const portraitW = portraitH * 2 / 3;
    g.save();
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.shadowColor = 'rgba(55,130,255,0.48)';
    g.shadowBlur = 24;
    g.drawImage(r.swordsmanPortrait, px - portraitW / 2, py - portraitH * 0.68 + bob, portraitW, portraitH);
    g.restore();
    g.imageSmoothingEnabled = false;
  } else if (weapon?.id === 'swordsman') {
    r.drawSwordsman({ x: px, y: py + bob, face: 1, moving: false, hurt: 0 }, t);
  } else if (weapon?.id === 'staffking' && r.staffkingPortraitLoaded) {
    const portraitH = Math.min(vh * 0.48, 320);
    const portraitW = portraitH * 2 / 3;
    g.save();
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.shadowColor = 'rgba(255,174,48,0.5)';
    g.shadowBlur = 26;
    g.drawImage(r.staffkingPortrait, px - portraitW / 2, py - portraitH * 0.68 + bob, portraitW, portraitH);
    g.restore();
    g.imageSmoothingEnabled = false;
  } else if (weapon?.id === 'staffking') {
    r.drawStaffKing({ x: px, y: py + bob, face: 1, moving: false, hurt: 0 }, t);
  } else if (weapon?.id === 'nezha' && r.nezhaPortraitLoaded) {
    const portraitH = Math.min(vh * 0.48, 320);
    const portraitW = portraitH * 2 / 3;
    g.save();
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.shadowColor = 'rgba(255,91,34,0.55)';
    g.shadowBlur = 28;
    g.drawImage(r.nezhaPortrait, px - portraitW / 2, py - portraitH * 0.68 + bob, portraitW, portraitH);
    g.restore();
    g.imageSmoothingEnabled = false;
  } else if (weapon?.id === 'nezha') {
    r.drawNezha({ x: px, y: py + bob, face: 1, moving: false, hurt: 0 }, t);
  } else if (weapon?.id === 'princess' && r.princessPortraitLoaded) {
    const portraitH = Math.min(vh * 0.48, 320);
    const portraitW = portraitH * 2 / 3;
    g.save();
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.shadowColor = 'rgba(255,95,210,0.55)';
    g.shadowBlur = 28;
    g.drawImage(r.princessPortrait, px - portraitW / 2, py - portraitH * 0.68 + bob, portraitW, portraitH);
    g.restore();
    g.imageSmoothingEnabled = false;
  } else if (weapon?.id === 'princess') {
    r.drawPrincess({ x: px, y: py + bob, face: 1, moving: false, hurt: 0 }, t);
  } else {
    r.sprite(r.img, 85, px, py + bob - 4, 66, false);
  }
  if (weapon && weapon.art && weapon.id !== 'mage') {
    const ang = -0.35 + Math.sin(t * 1.1) * 0.06;
    if (weapon.behavior === 'sweep') drawWeapon(g, 'axe', px + 10, py + 6 + bob, -1.1, color, t, { scale: 2.6 });
    else drawWeapon(g, weapon.art, px + 9, py + 7 + bob, ang, color, t, { scale: 2.4 });
    g.globalCompositeOperation = 'lighter';
    r.dot(px + 26, py - 4 + bob, 22, color, 0.25 + 0.08 * Math.sin(t * 4));
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }
  // 飘升的余烬
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const s = (i * 97.13) % 1;
    const life = (t * (0.08 + s * 0.06) + s * 7) % 1;
    const x = ((s * 997) % vw) + Math.sin(t * 0.8 + i) * 12;
    const y = vh * (1.05 - life * 1.1);
    r.dot(x, y, 2 + s * 2.5, i % 3 ? '#ff9a4a' : '#ffd98a', 0.55 * Math.sin(life * Math.PI));
  }
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  // 底部压暗（操作区）、四角暗角
  const bot = g.createLinearGradient(0, vh * 0.55, 0, vh);
  bot.addColorStop(0, 'rgba(4,2,8,0)');
  bot.addColorStop(1, 'rgba(4,2,8,0.92)');
  g.fillStyle = bot;
  g.fillRect(0, vh * 0.55, vw, vh * 0.45);
  r.screenFx(t, null);
}
