// 组合构筑实测：固定血量、固定密度的木桩场，不受难度导演影响，比较不同构筑的真实秒伤。
//   node tools/combos.mjs            全部测试
//   node tools/combos.mjs --hp=200   改木桩血量
// 输出：每个构筑的实测秒伤，以及相对“同武器、同等级数全点锋利（纯伤害）”的倍数。
// 用来验证：赤红神兵的招牌连携确实远强于普通构筑；状态反应（毒爆、霜裂……）确实有加成。
import { CONFIG } from '../src/config.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const HP = +(args.hp || 120); // 每只木桩的血量
const N = +(args.n || 26); // 场上保持的木桩数量
const DUR = +(args.t || 40); // 测量时长（秒）
CONFIG.events.first = 1e9;
CONFIG.comeback.firstAfter = 1e9;

const { Run } = await import('../src/game/run.js');
const { WEAPON_BY_ID } = await import('../src/data/weapons.js');
const { RED_WEAPONS, redOf } = await import('../src/data/artifacts.js');

const DUMMY = { id: 'dummy', name: '木桩', tile: 108, hp: 1, dmg: 0, spd: 26, r: 10 };

function arena(weapon, affixes, extra = {}) {
  const run = new Run({ weapon: weapon.id, diff: 'normal', seed: 7, host: { show() {}, banner() {} }, meta: {} });
  const L = run.loadout;
  L.weapon = weapon;
  L.affixes = { ...affixes };
  L.relics = extra.relics || [];
  L.rares = extra.rares || [];
  run.refresh();
  run.world.equip(L.weapon, run.st);
  // 关掉导演、事件、精英、Boss、奖励弹窗，玩家无敌
  run.director.spawnTick = () => {};
  run.director.update = () => {};
  run.ev.update = () => {};
  run.bossIdx = 99;
  run.nextElite = 1e9;
  run.lastBig = 1e9;
  run.lastReward = 1e9;
  run.addXp = () => {};
  const w = run.world;
  w.onPickupSkip = true;
  const p = w.player;
  const keep = () => {
    let n = 0;
    for (const e of w.enemies) if (e.alive) n++;
    while (n < N) {
      const a = Math.random() * Math.PI * 2;
      const r = 50 + Math.random() * 130;
      w.spawnEnemy(DUMMY, { hp: HP, dmg: 0 }, { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
      n++;
    }
  };
  const dt = 1 / 30;
  let dealt = 0;
  let kills = 0;
  let t = 0;
  const od = run.onDealt.bind(run);
  run.onDealt = (d, src, e) => {
    if (t > 4) dealt += d;
    od(d, src, e);
  };
  const ok = run.onKill.bind(run);
  run.onKill = (e) => {
    if (t > 4) kills++;
  };
  const input = { x: 0, y: 0 };
  while (t < DUR + 4) {
    keep();
    p.inv = 9;
    run.modal = null;
    run.update(dt, input);
    w.pickups.length = 0;
    t += dt;
  }
  return { dps: dealt / DUR, kps: kills / DUR, procs: run.procs, reacts: run.reactions };
}

const lv = (aff) => Object.values(aff).reduce((s, v) => s + v, 0);
const rows = [];
function test(label, weapon, affixes, extra) {
  const r = arena(weapon, affixes, extra);
  const base = arena(WEAPON_BY_ID[weapon.id], { sharp: lv(affixes) + (extra && extra.bonusLv ? extra.bonusLv : 0) });
  rows.push({ 构筑: label, 武器: weapon.baseName || weapon.name, 秒伤: Math.round(r.dps), 每秒击杀: +r.kps.toFixed(1), 反应次数: r.reacts, '倍数(对比纯伤害)': +(r.dps / base.dps).toFixed(2) });
}

// 1. 赤红神兵（神兵本体 + 初始词条）
for (const def of RED_WEAPONS) test(`赤红·${def.name}（${def.combo}）`, redOf(def, WEAPON_BY_ID), def.affixes, { bonusLv: 6 });

// 2. 状态反应对照：同样 8 级词条，两种状态（能触发反应）vs 单一状态
const P = WEAPON_BY_ID.pistol;
const R = WEAPON_BY_ID.rifle;
const H = WEAPON_BY_ID.hammer;
test('裂伤4 + 冻伤4（霜裂）', P, { a_bleed: 4, a_frost: 4 });
test('裂伤8（无反应）', P, { a_bleed: 8 });
test('冻伤8（无反应）', P, { a_frost: 8 });
test('裂伤4 + 中毒4（毒爆）', R, { a_bleed: 4, a_poison: 4 });
test('中毒8（无反应）', R, { a_poison: 8 });
test('癫狂4 + 冻伤4（冰狂）', H, { a_mad: 4, a_frost: 4 });
test('癫狂8（无反应）', H, { a_mad: 8 });
test('腐蚀4 + 中毒4（疫潮）', WEAPON_BY_ID.flamer, { a_rot: 4, a_poison: 4 });
test('腐蚀8（无反应）', WEAPON_BY_ID.flamer, { a_rot: 8 });

console.log(`木桩血量 ${HP}，场上 ${N} 只，测量 ${DUR} 秒`);
console.table(rows);
