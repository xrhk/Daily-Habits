// 以玩家为中心的固定尺寸空间网格（链表实现，无每帧分配）。网格外的实体不参与碰撞查询。
export class Grid {
  constructor(cell = 40, n = 64) {
    this.cs = cell;
    this.n = n;
    this.head = new Int32Array(n * n);
    this.next = new Int32Array(1024);
    this.ox = 0;
    this.oy = 0;
    this.list = null;
  }
  build(list, cx, cy) {
    const { cs, n } = this;
    this.ox = cx - (cs * n) / 2;
    this.oy = cy - (cs * n) / 2;
    this.head.fill(-1);
    if (this.next.length < list.length) this.next = new Int32Array(list.length * 2);
    this.list = list;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const gx = Math.floor((e.x - this.ox) / cs);
      const gy = Math.floor((e.y - this.oy) / cs);
      if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue;
      const c = gy * n + gx;
      this.next[i] = this.head[c];
      this.head[c] = i;
    }
  }
  // 遍历包围盒内格子里的实体（调用方自己做精确距离判断）
  box(x0, y0, x1, y1, fn) {
    const { cs, n, list } = this;
    const gx0 = Math.max(0, Math.floor((x0 - this.ox) / cs));
    const gy0 = Math.max(0, Math.floor((y0 - this.oy) / cs));
    const gx1 = Math.min(n - 1, Math.floor((x1 - this.ox) / cs));
    const gy1 = Math.min(n - 1, Math.floor((y1 - this.oy) / cs));
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let i = this.head[gy * n + gx]; i !== -1; i = this.next[i]) {
          const e = list[i];
          if (e.alive) fn(e);
        }
      }
    }
  }
  radius(x, y, r, fn) {
    this.box(x - r, y - r, x + r, y + r, fn);
  }
}
