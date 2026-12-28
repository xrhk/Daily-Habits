# 暗潮地牢

2D 俯视角割草生存游戏。纯 H5 Canvas，不依赖引擎，按 H5 互动应用作品包规范交付。

- 角色始终在屏幕中央，敌人从四周涌来；武器自动攻击，玩家负责走位。
- 一局 12 分钟：4:00 和 8:00 各一个小 Boss，12:00 出最终 Boss，击败即通关。
- 12 把武器（含近战拳套）、30 种词条、37 种遗物（7 套共鸣）、9 种角色强化、9 种混沌契约、5 种秘法恩赐、12 把传说武器、8 种主动道具、5 种异常状态 + 5 种状态反应、13 种怪物 + 异变体、7 种随机事件。
- 均伤评分器加实测校正，怪物强度跟随玩家战力、按难度指数浮动，拿到奖励后有随机时长的“爽感窗口”。
- 血量见底时可能触发“绝境逢生”：推开敌人、回血，再给一次针对短板的双倍选卡。
- 拿到奖励后怪物不会立刻追上：提升越大，追赶延迟越长（恩赐、传说武器可达 1~2 分钟）。

- 完整的设计思路与数值教程：[docs/TUTORIAL.md](docs/TUTORIAL.md)
- 实现层面的公式速查与扩展方法：[docs/DESIGN.md](docs/DESIGN.md)

## 直接玩

双击项目根目录的 `index.html` 就能运行，不需要装任何东西，也不需要起服务器。这是一个约 420KB 的单文件，代码、图集和字体子集都内嵌在里面，可以单独拷走。

## 开发

```bash
npm install          # 开发依赖：esbuild（打包）、subset-font（字体子集）
npm run build        # 构建单文件 dist/index.html 并复制到根目录 index.html，然后自检
npm run serve        # http://127.0.0.1:8000/index.html
npm run pack         # 打包 release/dark-tide-dungeon.zip
npm run report       # 武器 / 词条 / 遗物理论收益表
npm run sim          # 无渲染整局模拟（调平衡用）
```

操作：手机按住屏幕任意位置拖动移动；电脑可以用 WASD 或方向键，1 / 2 键释放主动道具，Esc 暂停。

开发时打开 `index.html?debug` 可以看到评分器数值面板，正常游玩不显示。

## 目录

```text
index.html            构建生成的单文件游戏（双击即玩，不要手改）
src/index.html        页面模板（样式写在这里）
src/config.js         所有可调参数
src/data/             武器、词条、遗物、主动道具、怪物、局外成长表
src/game/             评分器、导演、世界、奖励、单局流程、模拟机器人（不依赖 DOM）
src/render/ src/ui/   Canvas 渲染与 DOM 界面
tools/                构建、打包自检、数值报告、模拟器
assets/tiles.png      Kenney Tiny Dungeon 图集（CC0）
assets/fonts/         站酷小薇字体原文件（OFL，构建时只取用到的字）
licenses/             素材许可
```

## 素材与许可

- 图像：[Kenney Tiny Dungeon](https://kenney.nl/assets/tiny-dungeon)，CC0 1.0，许可原文在 `licenses/`。
- 音效：WebAudio 运行时合成，没有音频文件。
- 字体：[站酷小薇 ZCOOL XiaoWei](https://github.com/googlefonts/zcool-xiaowei)，SIL Open Font License 1.1，许可原文在 `licenses/`。正文用系统字体栈。
