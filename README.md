# JONGEE RESOURCE VAULT (`resource.jongee.top`)

个人数字资源与独立网页小游戏仓库，支持按分类目录浏览、桌面/暗黑双主题切换、`⌘K` 快速检索、表格与卡片双视图、内嵌实时运行预览以及直链分发。

## 目录结构

```text
resources/
├── games/          # 网页小游戏 -> 访问路径 /games/<slug>/
├── tools/          # 效率工具   -> 访问路径 /tools/<slug>/
├── docs/           # 文档资料   -> 访问路径 /docs/<slug>/
├── assets/         # 设计素材   -> 访问路径 /assets/<slug>/
└── files/          # 归档文件   -> 访问路径 /files/<slug>/
```

## 如何添加新游戏或新资源

1. 在对应分类目录下新建资源文件夹（例如 `resources/games/my-new-game/`）。
2. 放入静态入口文件（如 `index.html` 或任意文档/压缩包）和封面图（如 `cover.svg` / `cover.png`）。
3. 创建 `resource.json` 元数据清单：

```json
{
  "id": "my-new-game",
  "title": "游戏名称",
  "subtitle": "一句话简介",
  "description": "完整介绍与玩法说明",
  "version": "v1.0.0",
  "tags": ["Three.js", "街机"],
  "runtime": "HTML5 / WebGL",
  "embeddable": true,
  "aspect": "9:16",
  "controls": ["鼠标/触屏滑动", "A/D 键盘"],
  "highlights": ["单文件部署", "支持手机端"],
  "updatedAt": "2026-11-26",
  "featured": true,
  "entry": "index.html",
  "cover": "cover.svg"
}
```

4. 本地推送到 GitHub：
   ```bash
   git add . && git commit -m "feat: add my-new-game" && git push
   ```
5. 服务器一键同步构建（或通过 Xterminal 执行）：
   ```bash
   bash /www/wwwroot/resource/scripts/deploy.sh
   ```
