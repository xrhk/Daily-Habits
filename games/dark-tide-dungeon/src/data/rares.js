// 稀有奇物：以极低概率出现在升级卡池里的夸张效果，每局每种只能拿一次。不占行囊格子。
//
// 两个档次：
//   exalted（绝品，金色）：数值照常计入评分，怪物会按“追赶延迟”慢慢追上来
//   mythic （神话，红色）：带 dom（压制系数），拿到之后怪物强度永久 ÷ dom，并且无视难度指数。
//          这就是“后台给玩家的隐藏优势”：玩家看到的只是卡面效果，实际上整局都比怪强 dom 倍。
//          dom 越大越罕见（权重 ∝ 1/dom^2.5），全部神话来源加起来约 50 局出现 1 次（见 config.rares）。
//
// 字段：
//   per      属性修正（格式同词条）。{ s: 'proj', mul: 2 } 就是弹道 ×2
//   w        同档次里的相对权重；wHounds 为驯犬哨的权重（加倍弹道对猎犬更常见）
//   dom      仅神话：压制系数
//   needs    卡面效果对当前武器有用才会出现（例如穿透只给子弹类武器）
//   desc     卡面说明（不写时按 per 自动生成）

export const RARES = [
  // ---------------- 绝品
  { id: 'x_proj2', grade: 'exalted', name: '分光棱晶', badge: '棱', per: [{ s: 'proj', mul: 2 }], w: 1, wHounds: 3 },
  { id: 'x_proj3', grade: 'exalted', name: '万象棱晶', badge: '象', per: [{ s: 'proj', mul: 3 }], w: 0.25, wHounds: 1.2 },
  { id: 'x_proj4', grade: 'exalted', name: '群星棱晶', badge: '群', per: [{ s: 'proj', mul: 4 }], w: 0.05, wHounds: 0.45 },
  { id: 'x_rate2', grade: 'exalted', name: '时之砂', badge: '砂', per: [{ s: 'rate', mul: 2 }], w: 0.8, wHounds: 0.6 },
  { id: 'x_crit', grade: 'exalted', name: '天命之眼', badge: '眼', per: [{ s: 'cc', add: 0.35 }, { s: 'cm', add: 1.2 }], w: 0.6, wHounds: 0.4 },
  { id: 'x_status', grade: 'exalted', name: '万蚀之核', badge: '蚀', per: [{ s: 'bleed', add: 20 }, { s: 'frost', add: 20 }, { s: 'poison', add: 20 }, { s: 'rot', add: 20 }, { s: 'madness', add: 14 }, { s: 'procMul', pct: 0.5 }], w: 0.5, wHounds: 0.4 },
  { id: 'x_pierce', grade: 'exalted', name: '贯星之钉', badge: '钉', per: [{ s: 'pierce', add: 5 }], w: 0.4, needs: 'pierce' },
  { id: 'x_area', grade: 'exalted', name: '浩瀚之心', badge: '瀚', per: [{ s: 'area', mul: 1.8 }], w: 0.4, wHounds: 0.3 },
  { id: 'x_life', grade: 'exalted', name: '不朽之血', badge: '朽', per: [{ s: 'maxHp', mul: 2 }, { s: 'regen', add: 3 }], w: 0.4, wHounds: 0.4 },
  // ---------------- 神话（带隐藏压制系数）
  { id: 'm_storm', grade: 'mythic', name: '永恒弹幕', badge: '永', per: [{ s: 'proj', mul: 3 }, { s: 'rate', mul: 1.5 }], dom: 1.8, desc: '弹道 ×3，攻速 ×1.5' },
  { id: 'm_bloodmoon', grade: 'mythic', name: '血月', badge: '月', per: [{ s: 'dmg', mul: 2 }, { s: 'ls', add: 0.06 }, { s: 'lsCapMul', mul: 4 }], dom: 1.6, desc: '伤害 ×2，吸血 +6%，吸血上限 ×4' },
  { id: 'm_godhand', grade: 'mythic', name: '神罚之手', badge: '神', per: [{ s: 'dmg', mul: 5 }, { s: 'hpFix', add: 15 }], dom: 3.5, desc: '伤害 ×5，但最大生命固定为 15' },
  { id: 'm_zenith', grade: 'mythic', name: '天穹王冠', badge: '冠', per: [{ s: 'dmg', mul: 3 }, { s: 'proj', mul: 2 }, { s: 'rate', mul: 1.5 }, { s: 'maxHp', mul: 2 }], dom: 5, desc: '伤害 ×3，弹道 ×2，攻速 ×1.5，最大生命 ×2' },
];

export const RARE_BY_ID = Object.fromEntries(RARES.map((r) => [r.id, r]));
