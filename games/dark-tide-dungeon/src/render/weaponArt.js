// 手持武器：全部用代码画（像素风矩形拼接），朝向瞄准方向。颜色由武器命名系统给出（随词条变化）。
// drawWeapon(g, art, x, y, ang, color, t, opts)：opts = { kick 后坐力 0~1, legend 传说光环, swing 拳套出拳进度 }
// 新武器：在 ART 里加一个同名函数即可（坐标系：枪口朝 +x，握把在原点）。

const METAL = '#9aa3b5';
const DARK = '#3a3f4c';
const WOOD = '#8a5a34';

function r(g, x, y, w, h, c) {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}

const ART = {
  pistol(g, c) {
    r(g, -2, 0, 4, 6, DARK); // 握把
    r(g, -2, -3, 12, 4, METAL); // 枪身
    r(g, 2, -3, 8, 1.5, c); // 饰条
    r(g, 10, -2.5, 2, 3, DARK);
  },
  rifle(g, c) {
    r(g, -9, -2, 7, 4, WOOD); // 枪托
    r(g, -2, -3, 14, 5, METAL);
    r(g, 12, -2, 7, 2.5, DARK); // 枪管
    r(g, 2, 2, 3, 5, DARK); // 弹匣
    r(g, -1, -4, 10, 1.5, c);
  },
  shotgun(g, c) {
    r(g, -8, -2, 7, 5, WOOD);
    r(g, -1, -3, 9, 6, METAL);
    r(g, 8, -3, 9, 2.5, DARK);
    r(g, 8, 0, 9, 2.5, DARK);
    r(g, 2, -4, 5, 1.5, c);
  },
  sniper(g, c) {
    r(g, -10, -2, 8, 4, DARK);
    r(g, -2, -2.5, 12, 4.5, METAL);
    r(g, 10, -1.5, 14, 2, DARK);
    r(g, 0, -6, 9, 3, '#222833'); // 瞄准镜
    r(g, 8, -5.5, 1.5, 2, c);
    r(g, 22, -2, 2, 3, METAL);
  },
  staff(g, c) {
    r(g, -8, -1, 22, 2.5, WOOD);
    r(g, 12, -3, 3, 6, '#5a3a20');
  },
  flamer(g, c) {
    r(g, -8, -4, 7, 8, '#7a4030'); // 燃料罐
    r(g, -8, -4, 7, 2, '#a85a40');
    r(g, -1, -2, 11, 4, METAL);
    r(g, 10, -3, 4, 6, DARK);
  },
  hammer(g, c) {
    r(g, -6, -1, 16, 2.5, WOOD);
    r(g, 9, -6, 7, 12, METAL);
    r(g, 10, -5, 5, 10, '#c8d0dc');
  },
  tesla(g, c) {
    r(g, -4, -3, 10, 6, DARK);
    r(g, 6, -2, 9, 4, METAL);
    r(g, 4, -4, 2, 8, c);
    r(g, 8, -4, 2, 8, c);
    r(g, 12, -4, 2, 8, c);
  },
  laser(g, c) {
    r(g, -4, -2.5, 6, 5, DARK);
    r(g, 2, -2, 12, 4, '#e8e8f4');
    r(g, 2, -2, 12, 1.2, c);
    r(g, 14, -3, 2, 6, c);
  },
  axe(g, c) {
    r(g, -4, -1, 13, 2, WOOD);
    r(g, 7, -5, 5, 6, METAL);
  },
  horn(g, c) {
    r(g, -3, -2, 8, 4, '#d8c090');
    r(g, 5, -3.5, 5, 7, '#e8d8b0');
    r(g, -3, -2, 3, 4, c);
  },
  wand(g, c) {
    // 公主星心魔法棒：金色细杖与粉紫心形宝石
    r(g, -7, -1, 27, 2.5, '#d6a64c');
    r(g, -6, -0.2, 25, 1, '#fff0a8');
    r(g, 18, -3, 3, 6, '#f5cf67');
    r(g, 21, -5, 7, 10, '#ff65c8');
    r(g, 23, -3, 3, 5, '#fff0fb');
    r(g, 25, -8, 3, 3, '#fff0fb');
  },
  fireSpear(g, c) {
    // 火尖枪：红色枪杆、金色枪箍与火焰枪尖
    r(g, -8, -1.8, 39, 3.6, '#9d2b18');
    r(g, -7, -0.8, 36, 1.5, '#e34a28');
    r(g, -8, -3, 3, 6, '#f4c65d');
    r(g, 24, -3, 4, 6, '#f4c65d');
    r(g, 28, -2.2, 3, 4.4, '#fff0a0');
    r(g, 31, -1.2, 8, 2.4, '#f2c45b');
    r(g, 37, -5, 3, 10, '#f2c45b');
    r(g, 40, -1.3, 7, 2.6, '#ff7b2b');
    r(g, 44, -3, 4, 6, '#fff0a0');
  },
  goldenStaff(g, c) {
    // 金箍棒：赤金棍身、双端金箍与发光如意纹
    r(g, -8, -2.2, 37, 4.4, '#a83218');
    r(g, -7, -3.2, 3, 6.4, '#ffd45e');
    r(g, 24, -3.2, 4, 6.4, '#ffd45e');
    r(g, 28, -2.6, 3, 5.2, '#fff0a0');
    r(g, -4, -1.1, 27, 2.2, '#ef5830');
    r(g, 4, -3.2, 3, 6.4, '#ffcf52');
    r(g, 15, -3.2, 3, 6.4, '#ffcf52');
    r(g, 29, -1.4, 4, 2.8, '#fff7c4');
  },
  sword(g, c) {
    // 蓝金长剑：握柄、护手与发光剑刃
    r(g, -5, -1.5, 9, 3, '#7a4a25');
    r(g, -4, -2.5, 3, 5, '#d6b46a');
    r(g, 2, -5, 3, 10, '#d6b46a');
    r(g, 5, -2, 23, 4, '#dceeff');
    r(g, 7, -1, 20, 2, '#65baff');
    r(g, 25, -2, 4, 4, '#ffffff');
    r(g, -7, -1, 3, 3, '#3b2418');
  },
  fist(g, c) {
    r(g, -2, -4, 8, 8, '#5a4a40');
    r(g, 4, -4.5, 4, 9, c);
    r(g, 7, -4, 2, 2, '#ffffff');
    r(g, 7, 2, 2, 2, '#ffffff');
  },
};

// 枪口 / 尖端位置（相对握把），发光和枪口火焰用
export const TIP = { sword: 29, goldenStaff: 33, fireSpear: 48, wand: 28, pistol: 12, rifle: 19, shotgun: 17, sniper: 24, staff: 15, flamer: 14, hammer: 15, tesla: 15, laser: 16, axe: 12, horn: 10, fist: 9 };

export function drawWeapon(g, art, x, y, ang, color, t, opts = {}) {
  const fn = ART[art] || ART.pistol;
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  // 朝左时上下翻转，保证握把始终在下面
  if (Math.cos(ang) < 0) g.scale(1, -1);
  const kick = opts.kick || 0;
  const swing = opts.swing || 0;
  g.translate(-kick * 3 + swing * 8, 0);
  const sc = opts.scale || 1.05;
  g.scale(sc, sc);
  // 描边：画两遍，先黑后彩
  g.globalAlpha = 0.85;
  g.translate(0.8, 0.8);
  g.fillStyle = 'rgba(0,0,0,0.6)';
  g.save();
  g.filter = 'none';
  fn({ fillRect: (a, b, w, h) => g.fillRect(a - 0.6, b - 0.6, w + 1.2, h + 1.2), set fillStyle(v) {} }, color);
  g.restore();
  g.translate(-0.8, -0.8);
  g.globalAlpha = 1;
  fn(g, color);
  g.restore();
}
