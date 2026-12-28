// 怪物表。hp / dmg 是相对“基准怪”的倍率，基准怪的绝对数值由 game/director.js 实时给出。
// 刷怪时每只怪消耗 hp 倍率那么多的“刷怪预算”，所以不管怪物种类怎么混合，
// 每秒刷出的总血量都等于导演算出的目标值 H。
//   tile: Kenney Tiny Dungeon 图集中的格子编号；tint: 叠加色（同一张图做出不同的怪）
//   from: 第几秒开始出现，随后 60 秒内权重从 0 线性升满
//   w: 出现权重；spd: 基础移速（像素/秒），实际移速再乘导演的 speedMul（随时间变快）
//   flutter 蛇形走位 | phase 穿过同伴 | ranged 远程 | split 死亡分裂 | bomber 死亡爆炸（伤害玩家） | armor 正面减伤 | dash 冲刺

export const ENEMIES = [
  { id: 'slime', name: '史莱姆', tile: 108, hp: 1, dmg: 1, spd: 52, r: 10, from: 0, w: 10 },
  { id: 'bat', name: '蝙蝠', tile: 120, hp: 0.55, dmg: 0.7, spd: 86, r: 9, from: 0, w: 5, flutter: true },
  { id: 'rat', name: '灰鼠', tile: 124, hp: 0.45, dmg: 0.6, spd: 78, r: 8, from: 50, w: 4 },
  { id: 'spider', name: '蜘蛛', tile: 122, hp: 0.8, dmg: 1.0, spd: 68, r: 10, from: 90, w: 6 },
  { id: 'ghost', name: '幽灵', tile: 121, hp: 1.1, dmg: 1.2, spd: 48, r: 10, from: 150, w: 5, phase: true },
  { id: 'bomber', name: '爆浆怪', tile: 108, tint: 'rgba(255,80,40,0.55)', hp: 0.7, dmg: 0.8, spd: 58, r: 10, from: 170, w: 2.5, bomber: { r: 34, mul: 0.8, fuse: 0.7 } },
  { id: 'crab', name: '铁钳蟹', tile: 110, hp: 2.2, dmg: 1.5, spd: 40, r: 12, from: 210, w: 3 },
  { id: 'mage', name: '兜帽术士', tile: 111, hp: 1.4, dmg: 1.3, spd: 42, r: 10, from: 240, w: 1.2, ranged: { cd: 4.5, spd: 85, range: 190, keep: 130, maxAlive: 5 } },
  { id: 'spore', name: '虚空孢子', tile: 108, tint: 'rgba(170,90,255,0.6)', hp: 1.2, dmg: 1.0, spd: 50, r: 11, from: 270, w: 3, split: { n: 2, frac: 0.35 } },
  { id: 'cyclops', name: '独眼巨人', tile: 109, hp: 3.5, dmg: 2.0, spd: 36, r: 13, from: 300, w: 2 },
  { id: 'knight', name: '亡骸骑士', tile: 96, tint: 'rgba(120,140,170,0.35)', hp: 3, dmg: 1.8, spd: 42, r: 12, from: 360, w: 2, armor: 0.5 },
  { id: 'wraith', name: '怨灵', tile: 121, tint: 'rgba(160,60,255,0.55)', hp: 0.9, dmg: 1.4, spd: 74, r: 10, from: 420, w: 3, phase: true, dash: { cd: 3.5, spd: 3.2, dur: 0.35 } },
  { id: 'warden', name: '铁卫', tile: 97, tint: 'rgba(255,200,120,0.25)', hp: 4.5, dmg: 2.2, spd: 38, r: 13, from: 480, w: 1.5, armor: 0.6 },
];

// 精英与 Boss：hp 以“若干秒的玩家单体均伤 S”计（与玩家评分同一套体系），dmg 以基准怪伤害倍率计
export const ELITES = [
  { id: 'brute', name: '强盗精英', tile: 112, hpSec: 4, dmg: 1.8, spd: 54, r: 14, scale: 1.5 },
  { id: 'viking', name: '狂战精英', tile: 87, hpSec: 4, dmg: 1.8, spd: 56, r: 14, scale: 1.5 },
  { id: 'paladin', name: '堕落圣骑', tile: 97, hpSec: 4.5, dmg: 2, spd: 50, r: 14, scale: 1.5, tint: 'rgba(255,60,80,0.3)' },
];

// 事件专用：宝箱怪（会逃跑）、试炼守卫、陨星守卫
export const SPECIALS = {
  goblin: { id: 'goblin', name: '宝箱怪', tile: 92, hp: 1, dmg: 0.5, spd: 70, r: 12 },
  trial: { id: 'trial', name: '试炼守卫', tile: 84, tint: 'rgba(120,200,255,0.4)', hpSec: 6, dmg: 1.8, spd: 50, r: 14, scale: 1.6 },
  meteorBoss: { id: 'meteorBoss', name: '陨星守护者', tile: 109, tint: 'rgba(255,120,40,0.45)', hpSec: 14, dmg: 2.4, spd: 44, r: 20, scale: 2.2 },
};

export const BOSSES = {
  mini1: { id: 'mini1', name: '强盗头目', tile: 112, hpSec: 22, dmg: 2.5, spd: 46, r: 22, scale: 2.4, skills: ['charge', 'ring'] },
  mini2: { id: 'mini2', name: '狂战之王', tile: 87, hpSec: 25, dmg: 2.7, spd: 50, r: 22, scale: 2.4, skills: ['charge', 'ring', 'summon'] },
  final: { id: 'final', name: '暗影术士', tile: 84, hpSec: 38, dmg: 2.6, spd: 44, r: 24, scale: 2.8, skills: ['ring', 'spiral', 'summon', 'charge'] },
};

export const ENEMY_BY_ID = Object.fromEntries(ENEMIES.map((e) => [e.id, e]));

// 异变体：两种怪融合成一只，血量、伤害、速度、特性取两者组合，外形是两张图叠在一起。
// 随时间越来越常见（director 的 mutant 配置）。融合规则写在这里，新怪会自动参与融合。
const MUTANT_TINTS = ['rgba(255,60,120,0.35)', 'rgba(80,255,180,0.3)', 'rgba(255,200,60,0.35)', 'rgba(120,120,255,0.4)'];
export function makeMutant(a, b, rng) {
  if (a === b) return a;
  const name = a.name.slice(0, 1) + b.name.slice(-1);
  return {
    id: `mut_${a.id}_${b.id}`,
    name: '异·' + name,
    tile: a.tile,
    tile2: b.tile,
    tint: MUTANT_TINTS[Math.floor(rng() * MUTANT_TINTS.length)],
    hp: (a.hp + b.hp) * 0.9,
    dmg: Math.max(a.dmg, b.dmg) * 1.1,
    spd: Math.max(a.spd, b.spd) * 0.95,
    r: Math.max(a.r, b.r) + 2,
    // 远程和自爆只从“主体” a 继承，避免一只怪身上叠满恶心的特性
    flutter: a.flutter || b.flutter,
    phase: a.phase || b.phase,
    ranged: a.ranged,
    split: a.split || b.split,
    bomber: a.bomber,
    armor: Math.max(a.armor || 0, b.armor || 0) || undefined,
    dash: a.dash || b.dash,
    mutant: true,
  };
}
