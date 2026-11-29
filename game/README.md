# NEON TETRIS ✦

日系动漫 × 赛博朋克风格的霓虹俄罗斯方块。纯 HTML / CSS / JavaScript，无依赖、无需构建。

## 启动
直接用浏览器打开 `index.html` 即可。

## 操作
- ← / →：左右移动
- ↑ 或 X：旋转
- ↓：软降
- Space：硬降
- C：暂存方块
- P：暂停
- 移动端：使用棋盘下方的触屏按钮

## 功能
- 七种标准方块、Ghost 落点预览、Next / Hold
- 分数、等级、消除行数、Combo
- 随等级提升的下落速度
- 消行粒子效果、霓虹视觉、合成音效
- 本地最高分记录（localStorage）
- 桌面键盘与 iPhone Safari 触屏适配

## 部署到 GitHub Pages
仓库 Settings → Pages → Build and deployment → Deploy from a branch，选择 `main` 和 `/ (root)`。
当前游戏位于 `ganme/` 子目录。若要独立访问，可在 Pages 配置支持的情况下设置该目录为发布源；更通用的做法是把 `ganme/index.html` 复制到仓库根目录，或添加 GitHub Actions 将该目录发布到 Pages。

项目目录：`ganme/`
