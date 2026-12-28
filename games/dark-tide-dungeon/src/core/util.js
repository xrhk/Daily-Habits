export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

// mulberry32：可复现的随机数，模拟器和对局都用它
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.int = (a, b) => Math.floor(a + (b - a + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.chance = (p) => r() < p;
  // items: 数组；wf: 取权重的函数
  r.weighted = (items, wf) => {
    let sum = 0;
    for (const it of items) sum += Math.max(0, wf(it));
    if (sum <= 0) return null;
    let x = r() * sum;
    for (const it of items) {
      x -= Math.max(0, wf(it));
      if (x <= 0) return it;
    }
    return items[items.length - 1];
  };
  return r;
}

// E[min(N, k)]，N ~ Poisson(lam)。用于“穿透次数有限时的期望额外命中”
export function eMinPoisson(lam, k) {
  if (k <= 0 || lam <= 0) return 0;
  if (k > 60) return lam;
  // E[min(N,k)] = Σ_{j=1..k} P(N >= j)
  let p = Math.exp(-lam); // P(N=0)
  let cdf = p;
  let sum = 0;
  for (let j = 1; j <= k; j++) {
    sum += 1 - cdf; // P(N >= j)
    p *= lam / j;
    cdf += p;
  }
  return sum;
}

// Σ_{j=1..k} P(N >= j) · f^j，N ~ Poisson(lam)。穿透时第 j 个被穿透的敌人吃 f^j 倍伤害
export function ePierce(lam, k, f) {
  if (k <= 0 || lam <= 0) return 0;
  let p = Math.exp(-lam);
  let cdf = p;
  let sum = 0;
  let fj = 1;
  for (let j = 1; j <= Math.min(k, 60); j++) {
    fj *= f;
    sum += (1 - cdf) * fj;
    p *= lam / j;
    cdf += p;
  }
  return sum;
}

export function fmtNum(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(1) + 'k';
  return String(Math.round(n));
}

export function fmtTime(s) {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
