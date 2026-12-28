// 遗物：装在行囊槽位里，对角色和当前手持的任意武器生效。
// 重复获得同一遗物 = 升一级，不额外占槽，等级不设上限。
//   per: 每级修正（同词条格式）
//   tag: 共鸣标签（见 data/sets.js），同标签凑够件数激活套装加成
//   late: 第几秒之后才会出现（后期狂野遗物）
//   rescue: 救命遗物，玩家濒危时出现权重大幅提高
//   tradeoff: 有正有负，即使战力收益 <= 0 也允许出现在卡池
//   utility: 不影响战力评分（成长、拾取等），按固定权重出现
//   hard: 只在玩家打得吃力时（血量走低或战力增长放缓）才大概率出现

export const RELICS = [
  { id: 'split', name: '分裂之核', badge: '裂', tag: '星', per: [{ s: 'proj', add: 1 }], desc: '所有武器 +1 弹道' },
  { id: 'mirror', name: '镜像棱镜', badge: '棱', tag: '影', per: [{ s: 'proj', add: 2 }, { s: 'dmg', mul: 0.88 }], desc: '弹道 +2，但每颗伤害 -12%' },
  { id: 'fang', name: '吸血獠牙', badge: '牙', tag: '血', per: [{ s: 'ls', add: 0.02 }] },
  { id: 'heart', name: '巨人之心', badge: '心', tag: '钢', rescue: true, per: [{ s: 'maxHp', add: 30 }] },
  { id: 'shell', name: '龟甲', badge: '甲', tag: '钢', rescue: true, per: [{ s: 'dmgTaken', mul: 0.9 }] },
  { id: 'moss', name: '再生苔藓', badge: '苔', tag: '钢', rescue: true, per: [{ s: 'regen', add: 0.9 }] },
  { id: 'boots', name: '疾风之靴', badge: '靴', tag: '影', per: [{ s: 'speed', pct: 0.1 }] },
  { id: 'apround', name: '穿甲弹头', badge: '穿', tag: '钢', per: [{ s: 'pierce', add: 1 }] },
  { id: 'lens', name: '鹰眼透镜', badge: '镜', tag: '影', per: [{ s: 'cc', add: 0.08 }] },
  { id: 'drum', name: '战鼓', badge: '鼓', tag: '火', per: [{ s: 'rate', pct: 0.12 }] },
  { id: 'amulet', name: '力量护符', badge: '力', tag: '血', per: [{ s: 'dmg', pct: 0.15 }] },
  { id: 'glass', name: '玻璃大炮', badge: '玻', tag: '星', tradeoff: true, per: [{ s: 'dmg', mul: 1.4 }, { s: 'maxHp', mul: 0.7 }] },
  { id: 'collar', name: '猎犬项圈', badge: '犬', tag: '血', per: [{ s: 'dogs', add: 1 }], desc: '召唤 1 只伙伴犬，伤害随当前武器成长' },
  { id: 'keg', name: '火药桶', badge: '药', tag: '火', per: [{ s: 'explode', add: 0.12 }] },
  { id: 'ricochet', name: '跳弹护符', badge: '跳', tag: '雷', per: [{ s: 'bounce', add: 1 }] },
  { id: 'berserk', name: '狂战之血', badge: '狂', tag: '血', per: [{ s: 'berserk', add: 0.6 }], desc: '每损失 1% 生命，伤害 +0.6%（每级）' },
  { id: 'barrier', name: '护盾发生器', badge: '盾', tag: '钢', rescue: true, per: [{ s: 'barrier', add: 1 }], desc: '每 12/等级 秒生成护盾，吸收 15% 最大生命的伤害' },
  { id: 'ember', name: '余烬', badge: '烬', tag: '火', per: [{ s: 'burn', add: 0.25 }] },
  { id: 'reaper', name: '死神镰刀', badge: '镰', tag: '影', per: [{ s: 'execute', add: 0.06 }] },
  { id: 'hourglass', name: '沙漏', badge: '漏', tag: '霜', per: [{ s: 'cdr', add: 0.1 }] },
  { id: 'catalyst', name: '猩红催化剂', badge: '催', tag: '血', per: [{ s: 'procMul', pct: 0.3 }], desc: '所有异常状态的触发效果更强' },
  { id: 'thorn', name: '荆棘王冠', badge: '棘', tag: '血', per: [{ s: 'bleed', add: 14 }], desc: '所有武器附带裂伤积累' },
  { id: 'rime', name: '霜之心', badge: '霜', tag: '霜', per: [{ s: 'frost', add: 14 }], desc: '所有武器附带冻伤积累' },
  { id: 'venom', name: '蛇牙', badge: '蛇', tag: '影', per: [{ s: 'poison', add: 14 }], desc: '所有武器附带中毒积累' },
  { id: 'shardcore', name: '碎晶核心', badge: '晶', tag: '星', per: [{ s: 'split', add: 1 }], desc: '子弹命中后迸发碎片' },
  { id: 'stormcoil', name: '风暴线圈', badge: '线', tag: '雷', per: [{ s: 'arc', add: 1 }], desc: '飞行中的子弹之间连上闪电' },
  { id: 'spite', name: '报复之刺', badge: '刺', tag: '雷', per: [{ s: 'retal', add: 1 }], desc: '受到伤害时（包括护盾挡下的）向周围射出 6 枚追踪飞弹，每级 +3 枚' },
  { id: 'phantom', name: '幽影镜', badge: '影', tag: '影', hard: true, per: [{ s: 'shadow', add: 1 }], desc: '每 9 秒召唤一个持续 3.5 秒的影子，以你的武器全力开火（影子不计入怪物强度）' },
  { id: 'aegisheart', name: '守护之心', badge: '护', tag: '钢', rescue: true, per: [{ s: 'guard', add: 1 }], desc: '生命低于 30% 时立刻获得一个吸收 40% 最大生命的护盾（冷却 30/等级 秒）' },
  // ---- 后期狂野遗物
  { id: 'deathbloom', name: '亡者之花', badge: '花', tag: '星', late: 360, per: [{ s: 'deathPool', add: 1 }], desc: '敌人死亡时留下 3 秒的腐蚀之地：只对敌人有效，减速 50%，每秒造成 1 倍武器伤害' },
  { id: 'lavaboots', name: '熔岩足迹', badge: '熔', tag: '火', late: 360, per: [{ s: 'lava', add: 1 }], desc: '移动时沿路留下持续 3 秒的岩浆，每秒造成 1.2 倍武器伤害' },
  { id: 'chainboom', name: '连环引信', badge: '引', tag: '星', late: 420, per: [{ s: 'chainBoom', add: 1 }], desc: '被异常状态击杀的敌人会爆炸，把同样的状态积累溅到周围' },
  { id: 'smite', name: '天罚', badge: '罚', tag: '雷', late: 420, per: [{ s: 'smite', add: 1 }], desc: '每 4 秒向随机 3 个敌人降下雷击（每级 +2 个），每道 3 倍武器伤害' },
  { id: 'magnet', name: '磁石', badge: '磁', utility: true, per: [{ s: 'pickup', pct: 0.4 }] },
  { id: 'tome', name: '学者之书', badge: '书', utility: true, per: [{ s: 'xp', pct: 0.15 }] },
  { id: 'clover', name: '四叶草', badge: '运', utility: true, per: [{ s: 'luck', add: 1 }], desc: '高品质卡牌更常出现' },
  { id: 'purse', name: '招财猫', badge: '财', utility: true, per: [{ s: 'gold', pct: 0.3 }], desc: '局内金币 +30%（商人会用到）' },
];

export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r]));
