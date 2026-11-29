# Daily Habits｜每日习惯

一个轻量、无需后端的每日习惯打卡网页。适合部署到 GitHub Pages，也可以直接在浏览器本地运行。

## 当前功能
- 添加习惯：名称与 Emoji 可自定义
- 每日打卡：记录当天完成情况
- 今日进度：显示完成数量与进度条
- 最近记录：查看最近 7 个有记录的日期
- JSON 导出：备份全部习惯与打卡记录

## 使用
打开 [GitHub Pages](https://docs.github.com/pages) 部署本仓库，或在本地打开 `index.html`。

## 数据说明
数据保存在当前浏览器的 `localStorage` 中，不会自动同步到其他设备或浏览器。请使用页面右上角「导出数据」定期备份。

## 技术
纯 HTML、CSS、JavaScript，无依赖、无构建步骤。