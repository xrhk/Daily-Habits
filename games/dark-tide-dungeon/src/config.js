// 全局可调参数。所有数值设计都集中在这里，公式说明见 docs/DESIGN.md。

export const CONFIG = {
  saveKey: 'dungeon_tide_v1',

  // 视图：逻辑宽度 300（手机上画面放大约 20%，角色和怪物看得更清楚），高度按屏幕比例
  view: { baseW: 300, minH: 470, wideBreak: 760 },

  run: {
    seconds: 720, // 一局 12 分钟，最后出最终 Boss
    miniBossAt: [240, 480],
    finalBossAt: 720,
    bossEnrageAfter: 150, // 最终 Boss 出现后多少秒开始狂暴
  },

  // 难度指数 d：常态下怪物战力 = 玩家战力 × (1 + d)
  difficulties: [
    // d 是“怪物比站着不动的玩家强多少”。走位、聚怪、躲弹幕能抵消的部分就是操作空间。
    // 模拟器（tools/sim.mjs，kite 机器人）实测通关率见 docs/DESIGN.md
    { id: 'easy', name: '休闲', d: 0.2, gold: 0.7 },
    { id: 'normal', name: '普通', d: 0.32, gold: 1.0 },
    { id: 'hard', name: '困难', d: 0.72, gold: 1.4 },
    { id: 'nightmare', name: '噩梦', d: 1.6, gold: 1.9 },
    { id: 'hell', name: '地狱', d: 2.2, gold: 2.6 },
  ],

  player: {
    maxHp: 100,
    speed: 98,
    radius: 9,
    pickup: 62,
    iframes: 0.3,
  },

  rating: {
    rho: 0.0003, // 标准怪物密度（只/像素²），约每 58x58 一只
    // 评分用的标准密度随时间爬升（开局怪少）：rho × clamp(rhoStart + (1-rhoStart) × t / rhoRamp)
    rhoStart: 0.3,
    rhoRamp: 240,
    enemyR: 11, // 标准怪物半径
    tRef: 10, // 防御折算参考时间（秒）：K = EHP / tRef + 回复。含义：站桩被围约 tRef/(1+d) 秒阵亡
    lsCapBase: 2, // 吸血每秒上限 = (lsCapBase + maxHp * lsCapPct) × lsCapMul
    lsCapPct: 0.035,
    speedExp: 0.6, // 生存里的移速项：(玩家移速 / 怪物移速)^speedExp
    activeUsage: 0.8, // 主动技能按 80% 使用率计入评分
    correction: {
      // 实际均伤校正占比（对数空间权重）。0.85 = 实测比理论高 4 倍时，评分跟着抬高 3.25 倍。
      // 状态反应连锁、多重叠加这类理论没算全的构筑，主要靠这一项拉回来
      weight: 0.85,
      minRatio: 0.5,
      maxRatio: 6,
      tau: 15, // 有效采样桶的指数平均时间常数
      minBuckets: 5,
      engagedMin: 3, // 射程内至少 3 只怪的秒才计入
    },
    // 单体实测校正：打精英 / Boss 时的实际伤害 ÷ 理论单体均伤。Boss 战里子弹常被小怪挡住，理论值偏高
    correctionS: { weight: 0.8, minRatio: 0.25, maxRatio: 1.6, tau: 20, minBuckets: 3, prior: 0.55 },
  },

  director: {
    tauFollow: 4, // 怪物战力追随玩家估计战力的时间常数（秒）
    beta: 1, // 怪物攻防比例镜像玩家攻防比例的程度（1=完全镜像：怪物血量流对标玩家 O，怪物伤害对标玩家 K）
    countExp: 0.5, // HP 流增长中分给“数量”的指数
    r0: 3, // 基准每秒刷怪数（以基准怪为单位）
    rMin: 1.2,
    rMax: 14,
    aliveCap: 260,
    contactRate: 2.2, // 被怪围住不躲时每秒挨打次数（受无敌帧 0.3 秒限制，上限 3.3）。单次伤害 a = A / contactRate
    // 波动：振幅随时间放大（后期方差更大，小失误更致命）
    wave: [
      { amp: 0.12, period: 45 },
      { amp: 0.06, period: 17 },
    ],
    waveGrow: 1.3, // 第 12 分钟时振幅 ×(1+1.3)
    // 怪潮突袭：后期随机出现的短时强度尖峰
    surge: { from: 200, every: [22, 55], amp: [0.18, 0.42], dur: [4, 9] },
    creepPerMin: 0.06, // 固定增长：每分钟增加 0.06 × 开局战力（绝对量）
    // 怪物移速：随时间变快，计入玩家生存折算（玩家移速 / 怪物移速）
    speedGrow: 0.3, // 第 12 分钟时怪物移速 ×1.3
    eventEvery: [45, 75], // 特殊波次间隔
    // 异变体：融合怪物，随时间更常见
    mutant: { from: 140, chance0: 0.03, chance1: 0.16, at1: 660 },
  },

  // 爽感窗口：拿到奖励后怪物战力临时下调（与“追赶延迟”叠加）
  relief: {
    levelUp: { depth: [0.02, 0.08], dur: [2, 8] },
    chest: { depth: [0.06, 0.16], dur: [4, 12] },
    weapon: { depth: [0.15, 0.22], dur: [10, 12] },
    small: { depth: [0.04, 0.1], dur: [2, 5] },
    comeback: { depth: [0.32, 0.45], dur: [9, 15] },
    event: { depth: [0.1, 0.2], dur: [6, 14] },
  },

  // 追赶延迟：拿到奖励后，导演先按“奖励前的玩家战力”出怪，过一段随机时间才慢慢追上。
  // 提升越大，等待越久：hold = 随机(hold) + perGain × 提升幅度，再用随机(ramp) 秒线性追上。
  lag: {
    levelUp: { hold: [3, 9], perGain: 110, ramp: [5, 14], maxHold: 45 },
    chest: { hold: [5, 12], perGain: 110, ramp: [6, 16], maxHold: 50 },
    shop: { hold: [4, 10], perGain: 100, ramp: [6, 14], maxHold: 45 },
    pact: { hold: [25, 40], perGain: 60, ramp: [20, 35], maxHold: 70 },
    boon: { hold: [60, 90], perGain: 40, ramp: [40, 60], maxHold: 120 },
    legend: { hold: [70, 100], perGain: 40, ramp: [45, 70], maxHold: 130 },
    floor: 0.4, // 同时生效的所有延迟最多把怪物压到 40%（恩赐 / 传说武器可以压到 30%）
    floorBig: 0.3,
  },

  // 绝境逢生：血量低 + 压力大时随机触发，给“快输了又翻盘”的过山车体验
  comeback: {
    hpFrac: 0.28, // 生命低于 28%
    window: 4, // 统计最近 4 秒受到的伤害
    pressureDmg: 0.35, // 最近 4 秒受到 ≥35% 最大生命的伤害
    crowd: 6, // 或者身边 70 像素内有 ≥6 个敌人
    crowdR: 70,
    // 触发概率：第 1 次 100%，第 2 次 10%，第 3 次 1%，第 4 次 0.1%……（每次 ×0.1）
    // 每次陷入濒危只掷一次骰子；失败后要等血量回到 50% 以上、或者 25 秒后才会再掷
    firstChance: 1,
    decay: 0.1,
    retryAfter: 25,
    firstAfter: 40, // 开局 40 秒后才可能触发
    cooldown: [80, 140], // 两次之间的随机冷却（秒）
    heal: 0.3, // 回复 30% 最大生命（至少回到 50%）
    inv: 2.2, // 无敌时间
    shockR: 170,
    shockForce: 460,
    gemFrac: 0.6, // 散落相当于当前升级所需 60% 的经验
  },

  // 濒危时的救命卡：升级卡池里出现回血、护盾类卡牌
  rescue: { hpFrac: 0.45, recentDmg: 0.3, weight: 6 },

  // 吃力判定：血量偏低或最近 60 秒战力增长缓慢（幽影镜等“雪中送炭”遗物据此提高出现率）
  struggle: { window: 60, slowGrowth: 0.1, hpFrac: 0.55 },

  // 奖励节奏（可变间隔 + 上限保底）
  rewards: {
    smallBase: 0.012, // 每次击杀的基础小奖励概率
    smallRampStart: 6, // 距上次奖励多少秒后概率开始上升
    smallGuarantee: 14, // 超过该秒数必掉
    bigGuarantee: 32, // 超过该秒数没有升级/宝箱，就刷一只带宝箱的精英
    eliteEvery: [38, 70],
    luckyLevel: 0.07, // 幸运升级概率：卡牌整体升一档稀有度
    epicPity: 12, // 连续多少张卡没有史诗以上则保底
    weaponPity: 16, // 连续多少次升级没见到武器卡则保底一张
    coinDrop: 0.07, // 小怪掉金币的概率（商人要用）
    chestRolls: [
      { n: 1, w: 70 },
      { n: 3, w: 25 },
      { n: 5, w: 5 },
    ],
    // 后期“大奖”：升级时有概率出现双倍效果卡，概率随时间上升（后期成长斜率方差更大）
    jackpot: { from: 240, p0: 0.04, p1: 0.16, at1: 660 },
  },

  // 稀有奇物（data/rares.js）与赤红神兵（data/artifacts.js）的出现概率。
  // 神话（红色）全部来源加起来约 2% 的局会出现一次（约 50 局一次），用 tools/rares.mjs 核对
  rares: {
    exalted: 0.012, // 每个升级界面出现一张绝品的概率
    exaltedHounds: 0.05, // 驯犬哨更高
    mythic: 0.00012, // 每个升级界面出现一张神话（神话奇物或赤红神兵）的概率
    chaosMythic: 0.0015, // 每次混沌商人出现神话契约的概率
    meteorRed: 0.006, // 每个陨星宝箱里出现赤红神兵的概率
    eventGodsend: 0.0005, // 每个随机事件变成“天降神兵”的概率
    bossHpExp: 2, // 有压制时，Boss / 精英血量 ÷ dom^bossHpExp（几秒就能击杀）
  },

  // 随机事件（见 game/events.js）
  events: { first: 50, every: [34, 58], maxActive: 2 },

  xp: {
    // 升到 L+1 级所需经验
    need: (L) => Math.floor(6 + 2 * L + 0.012 * L * L),
  },

  // 行囊（遗物槽位）不设上限：反正数值再高也会被怪物强度拉回来。
  // 除了卡池里的“行囊扩容”和商店，从 grantFrom 级开始每 grantEvery 级自动送一格
  bag: { start: 4, max: Infinity, grantFrom: 20, grantEvery: 8 },
  offers: { count: 4, rerolls: 2, discardGold: 12 },

  actives: { beta: 0.18 }, // 主动道具长期平均贡献 = 18% 对应通道；冷却 = burst / beta

  trialSeconds: 10,

  perf: { maxBullets: 600, maxParticles: 900, maxNumbers: 80, maxGems: 260 },
};

export const RARITY = [
  { id: 0, name: '普通', color: '#c8d0dc', w: 1 },
  { id: 1, name: '稀有', color: '#4fa3ff', w: 0.45 },
  { id: 2, name: '史诗', color: '#c46bff', w: 0.16 },
  { id: 3, name: '传说', color: '#ffb02e', w: 0.05 },
  { id: 4, name: '神话', color: '#ff3a46', w: 0 },
];
