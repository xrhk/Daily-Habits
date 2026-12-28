// 异常状态：命中时往敌人身上的积累条里加值，条满触发一次效果，然后清零（机制参考魂系游戏的状态积累）。
// 每次命中的积累量 = st[<id>] × st.buildF × (本次伤害 / 武器伤害)。buildF 由武器基础伤害决定：
//   单发伤害高的武器每下积累多，高射速武器每下积累少，保证不同武器积满的速度接近。
// 新增状态：在数组里加一项，再在词条 / 遗物里用 { s: '<id>', add: n } 提供积累值即可，评分自动计入。
//
// 字段：
//   id / name / color   属性名 / 显示名 / 主色
//   single(st, c)       对 Boss 每次触发的期望伤害（理论）。c.pps = 每秒触发次数。返回 { dmg, amp }，amp 为易伤比例
//   swarm(st, c)        对小怪每次触发的期望有效伤害（理论）。c = { h 小怪血量, rem 触发时的剩余血量, rho 密度 }
//   proc(world, e, st)  实际触发效果
//
// 显示名：平台内容规范禁止血腥和政治相关内容，“出血”显示为“裂伤”（猩红碎片特效，不画血液），
// “腐败”显示为“腐蚀”（避开“腐败”的政治含义）。机制不变，改 name 即可换回。

export const STATUS_T = {
  normal: 60, // 普通怪积累上限
  elite: 180,
  boss: 300,
  grow: 0.2, // 精英 / Boss 每触发一次，上限 +20%
  cap: 2, // 最多涨到 2 倍
  avg: 1.5, // 理论计算用的 Boss 平均上限倍率
  decayDelay: 2, // 停止积累 2 秒后开始衰减
  decay: 14, // 每秒衰减量
  minGap: 1.2, // 同一敌人同一状态两次触发的最短间隔（秒）
  poisonMax: 5, // 中毒最多叠 5 层
  // 癫狂时长：0.5 + 2.5 × 0.8^(全局疲劳) × 0.6^(该敌人已癫狂次数)。
  // 每触发一次癫狂，全局疲劳 +1（每 4 秒恢复 1 点），所以连续触发时会越来越短，逐步逼近 0.5 秒
  madMin: 0.5,
  madMax: 3,
  madFatigue: 0.8,
  madRepeat: 0.6,
  madRecover: 4,
  madImmune: 6, // 癫狂结束后 6 秒内这个敌人不会再陷入癫狂（只吃触发伤害）
  madCap: 4, // 场上最多同时 4 个敌人处于癫狂（多出来的只吃触发伤害）
  madBoomR: 38,
  reactR: 75, // 状态反应的波及半径
};

// 持续伤害：重复触发只刷新时长，不叠加。每次触发的有效伤害 = dps × min(持续时间, 两次触发的间隔)
const dot = (dps, dur, pps) => dps * Math.min(dur, 1 / Math.max(1e-6, pps));
// 理论里 Boss 的每秒触发次数也受最短间隔限制
export const capPps = (pps) => Math.min(pps, 1 / STATUS_T.minGap);

// 给敌人叠中毒：层数 +n，每层每秒 1.2 倍武器伤害，刷新 8 秒
export function addPoison(e, st, n = 1) {
  e.poisonN = Math.min(STATUS_T.poisonMax, (e.poisonT > 0 ? e.poisonN || 0 : 0) + n);
  e.poisonDps = 1.2 * st.dmg * st.procMul * e.poisonN;
  e.poisonT = 8;
}

export const STATUS = [
  {
    id: 'bleed',
    name: '裂伤',
    color: '#ff3b5c',
    desc: '积满时爆发 6 倍武器伤害，普通敌人额外损失 15% 生命（最多再加 3 倍武器伤害）',
    // 百分比生命伤害有上限：否则怪物血量再高也挡不住，难度导演按血量追赶会失效
    single: (st) => ({ dmg: 6 * st.dmg * st.procMul }),
    swarm: (st, c) => ({ dmg: Math.min(6 * st.dmg * st.procMul + Math.min(0.15 * c.h, 3 * st.dmg * st.procMul), c.rem) }),
    proc(w, e, st) {
      const pct = e.boss || e.elite ? 0 : Math.min(0.15 * e.maxHp, 3 * st.dmg * st.procMul);
      w.statusHit(e, 6 * st.dmg * st.procMul + pct, this);
    },
  },
  {
    id: 'frost',
    name: '冻伤',
    color: '#7fd4ff',
    desc: '积满时造成 3 倍武器伤害，目标 5 秒内受到的伤害 +25%、移速 -40%',
    single: (st, c) => ({ dmg: 3 * st.dmg * st.procMul, amp: 0.25 * Math.min(1, 5 * c.pps) }),
    swarm: (st, c) => {
      const d = 3 * st.dmg * st.procMul;
      return { dmg: Math.min(d, c.rem) + 0.25 * Math.max(0, c.rem - d) * 0.5 };
    },
    proc(w, e, st) {
      w.statusHit(e, 3 * st.dmg * st.procMul, this);
      e.frostT = 5;
    },
  },
  {
    id: 'poison',
    name: '中毒',
    color: '#8be04e',
    desc: '积满后叠一层中毒（最多 5 层）：8 秒内每层每秒受到 1.2 倍武器伤害',
    // Boss 身上会叠层：平均层数 ≈ min(5, 触发频率 × 8 秒) 的一半左右
    single: (st, c) => {
      const stacks = Math.max(1, Math.min(STATUS_T.poisonMax, c.pps * 8) * 0.6);
      return { dmg: dot(1.2 * st.dmg * st.procMul * stacks, 8, c.pps) };
    },
    swarm: (st, c) => ({ dmg: Math.min(9.6 * st.dmg * st.procMul, c.rem) * 0.5 }),
    proc(w, e, st) {
      addPoison(e, st, 1);
      w.fxProc(e, this);
    },
  },
  {
    id: 'rot',
    name: '腐蚀',
    color: '#ff8a3d',
    desc: '积满后 6 秒内每秒受到 2 倍武器伤害，被腐蚀的敌人死亡时传染给附近 2 个敌人',
    single: (st, c) => ({ dmg: dot(2 * st.dmg * st.procMul, 6, c.pps) }),
    swarm: (st, c) => {
      const pn = 1 - Math.exp(-c.rho * Math.PI * 70 * 70);
      return { dmg: Math.min(12 * st.dmg * st.procMul, c.rem) * 0.5 * (1 + 2 * pn * 0.5) };
    },
    proc(w, e, st) {
      const v = 2 * st.dmg * st.procMul;
      e.rotDps = e.rotT > 0 ? Math.max(e.rotDps, v) : v;
      e.rotT = 6;
      w.fxProc(e, this);
    },
  },
  {
    id: 'madness',
    name: '癫狂',
    color: '#ffd84a',
    desc: '积满时造成 3 倍武器伤害；普通敌人陷入癫狂，转而攻击同伴，结束时爆炸（同时最多 4 个；癫狂越频繁，持续越短，最短 0.5 秒）；精英和 Boss 被震慑 1 秒',
    single: (st) => ({ dmg: 3 * st.dmg * st.procMul }),
    // 频繁触发时平均时长约 1 秒：攻击同伴的收益按 1/3 计
    swarm: (st, c) => {
      const d = 3 * st.dmg * st.procMul;
      const boom = Math.min(0.8 * st.dmg * st.procMul, c.h) * c.rho * Math.PI * 38 * 38;
      return { dmg: Math.min(d, c.rem) + boom * 0.5 + Math.min(2 * st.dmg * st.procMul, c.h) * 0.3 };
    },
    proc(w, e, st) {
      w.statusHit(e, 3 * st.dmg * st.procMul, this);
      if (!e.alive) return;
      if (e.boss || e.elite) e.frz = Math.max(e.frz, 1);
      else if (e.madT <= 0 && w.time >= (e.madImmuneUntil || 0) && w.madCount() < STATUS_T.madCap) {
        const T = STATUS_T;
        e.madT = T.madMin + (T.madMax - T.madMin) * Math.pow(T.madFatigue, w.madFatigue) * Math.pow(T.madRepeat, e.madN || 0);
        e.madT0 = e.madT;
        e.madN = (e.madN || 0) + 1;
        w.madFatigue += 1;
        e.madDmg = 1.5 * st.dmg * st.procMul;
        // 结束时的爆炸伤害随这次癫狂的时长缩放：3 秒满额，0.5 秒只有约 40%
        e.madBoom = 1.5 * st.dmg * st.procMul * Math.sqrt(e.madT / T.madMax);
        e.madCd = 0.3;
      }
    },
  },
];

export const STATUS_BY_ID = Object.fromEntries(STATUS.map((s) => [s.id, s]));

// 状态反应：某个状态（trigger）爆发时，如果目标身上正挂着另一个状态（on），触发额外效果。
// 只要构筑里同时有这两种积累就能成型，评分按“组合倍率”计入（rating.statusSwarmMul）。
//   value: 理论估算用，等效于把对应状态的触发收益再放大多少（0.5 = +50%）
//   apply(world, e, st, near): near 为波及半径内的其他敌人
export const REACTIONS = [
  {
    id: 'toxicburst',
    name: '毒爆',
    trigger: 'bleed',
    on: 'poison',
    color: '#8be04e',
    desc: '中毒的敌人裂伤爆发时：目标中毒 +2 层，周围敌人各中毒 1 层',
    value: 0.7,
    test: (e) => e.poisonT > 0,
    apply(w, e, st, near) {
      addPoison(e, st, 2);
      for (const o of near) addPoison(o, st, 1);
    },
  },
  {
    id: 'shatter',
    name: '霜裂',
    trigger: 'bleed',
    on: 'frost',
    color: '#9fe8ff',
    desc: '冻伤的敌人裂伤爆发时：周围敌人冻伤积累 +45%',
    value: 0.5,
    test: (e) => e.frostT > 0,
    apply(w, e, st, near) {
      for (const o of near) w.addBuild(o, 'frost', 0.45);
    },
  },
  {
    id: 'bloodrain',
    name: '血雨',
    trigger: 'bleed',
    on: 'madness',
    color: '#ff5a7a',
    desc: '癫狂的敌人裂伤爆发时：向周围喷洒，周围敌人裂伤积累 +45%',
    value: 0.6,
    test: (e) => e.madT > 0,
    apply(w, e, st, near) {
      for (const o of near) w.addBuild(o, 'bleed', 0.45);
    },
  },
  {
    id: 'plague',
    name: '疫潮',
    trigger: 'poison',
    on: 'rot',
    color: '#c8a040',
    desc: '腐蚀的敌人中毒爆发时：周围敌人一起被腐蚀',
    value: 0.5,
    test: (e) => e.rotT > 0,
    apply(w, e, st, near) {
      for (const o of near) {
        o.rotT = 6;
        o.rotDps = Math.max(o.rotDps || 0, 2 * st.dmg * st.procMul);
      }
    },
  },
  {
    id: 'brainfreeze',
    name: '冰狂',
    trigger: 'frost',
    on: 'madness',
    color: '#c0e8ff',
    desc: '癫狂的敌人冻伤爆发时：冻结周围敌人 1.5 秒并造成 2 倍武器伤害',
    value: 0.45,
    test: (e) => e.madT > 0,
    apply(w, e, st, near) {
      for (const o of near) {
        if (!o.boss) o.frz = Math.max(o.frz, o.elite ? 0.6 : 1.5);
        w.hit(o, 2 * st.dmg * st.procMul, { crit: false, explode: false, burn: false, noBuild: true, quiet: true });
      }
    },
  },
];

// 敌人当前的积累上限
export function statusCap(e, id) {
  const base = e.boss ? STATUS_T.boss : e.elite ? STATUS_T.elite : STATUS_T.normal;
  return base * ((e.sbMul && e.sbMul[id]) || 1);
}
