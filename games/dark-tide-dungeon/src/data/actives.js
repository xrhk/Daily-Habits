// 主动道具（最多 2 个，按钮释放，可在设置里改成自动释放）。
// 设计规则：每个主动道具有一个“爆发量” burst（单位：秒，表示一次释放相当于多少秒的均伤或生存），
//   冷却 cd = burst / beta / (1 + cdr)，beta = CONFIG.actives.beta + 0.48 × (1 − e^(−(等级−1)/6))（等级不封顶，收益递减）。
//   所以越强力（burst 越大）冷却越长，长期平均贡献 = beta × 对应通道，评分可精确计算。
//   ch: 'O' 计入均伤，'K' 计入生存。
// effect 的实现见 game/world.js 的 castActive()。

export const ACTIVES = [
  { id: 'storm', name: '雷暴', badge: '雷', ch: 'O', burst: 4, desc: '1.5 秒内落下 10 道雷，每道伤害周围敌人' },
  { id: 'meteor', name: '陨石', badge: '陨', ch: 'O', burst: 7, desc: '向敌人最密集处砸下 3 颗陨石' },
  { id: 'frenzy', name: '狂热', badge: '热', ch: 'O', burst: 5, desc: '5 秒内攻击速度 +100%' },
  { id: 'blackhole', name: '黑洞', badge: '洞', ch: 'O', burst: 6, desc: '吸住附近敌人 2.5 秒后坍缩爆炸' },
  { id: 'nova', name: '冰霜新星', badge: '冰', ch: 'K', burst: 4, desc: '冻结周围敌人 3 秒' },
  { id: 'aegis', name: '圣盾', badge: '圣', ch: 'K', burst: 3, desc: '3 秒无敌' },
  { id: 'heal', name: '治疗药剂', badge: '疗', ch: 'K', burst: 7, desc: '立即回复 35% 最大生命' },
  { id: 'blink', name: '闪现', badge: '闪', ch: 'K', burst: 1.2, desc: '向移动方向瞬移，0.4 秒无敌' },
];

export const ACTIVE_BY_ID = Object.fromEntries(ACTIVES.map((a) => [a.id, a]));
