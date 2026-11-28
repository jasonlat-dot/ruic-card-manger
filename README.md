# 流光卡馆

只读 3D 镭射卡库。项目内置「心月狐」，同一个服务可以预览多张 RuiC 卡片。运行环境为 Node.js 20 或更高版本。

[GitHub 仓库](https://github.com/jasonlat-dot/ruic-card-manger)

## 启动

Windows 上双击 `start.cmd`，或在本项目目录运行 `node server.mjs`。打开 [流光卡馆](http://127.0.0.1:4175/)。

## 发布新卡

1. 本地用 RuiC 做好卡片并导出 `web/`。
2. 把 `web/card-config.json` 和 `web/assets/` 复制到 `cards/<分类名>/<卡片名>/`。例如 `cards/鸣潮/长离/` 会自动出现在「鸣潮」分类下。直接放在 `cards/<卡片名>/` 的旧卡可以在配置中填 `category`，加入分类的同时保留原来的预览地址。修改现有卡时，用新版配置和贴图替换相应文件。
3. 本地点击 **刷新** 检查新卡。把改动提交并推送到 `main`，已连接仓库的 Cloudflare Pages 会自动构建并发布。下架时移出对应文件夹并推送。

卡库读取 `card-config.json` 中的素材路径。`model`、`subject`、`background` 和 `text` 必填，线稿、特效、背图和封面可选。可以把渲染好的封面放在 `assets/cover.webp` 或 `assets/cover.png`，卡库也会识别完整工程里的 `renders/front.png`。缺少独立封面时会用现有图层合成缩略图。

首页自动加载第一张卡，快捷列表展示全部卡片，卡面下方显示卡名和分类。点击「全部卡片」可多选分类，按卡名、副标题、分类、编号和材质搜索，从网格选中后回到同一页预览。画面比例、景深和光泽可通过滑条调节。可用 `/?card=鸣潮%2F长离` 直达指定卡片，链接可直接从选中后的地址栏复制。网页交互只影响当前预览，服务只接受 `GET` 和 `HEAD`。

## 部署到 Cloudflare Pages

在 Cloudflare 控制台打开 **Workers & Pages**，选择创建 **Pages** 项目，再导入 GitHub 仓库 `jasonlat-dot/ruic-card-manger`。

| 设置 | 值 |
| --- | --- |
| 生产分支 | `main` |
| 框架预设 | `None` |
| 根目录 | 留空，使用仓库根目录 |
| 构建命令 | `npm run build` |
| 构建输出目录 | `dist` |

保存并首次部署后，Cloudflare 会分配一个 `pages.dev` 地址。以后推送到 `main` 即可自动发布。本地也可运行 `npm run build` 检查产物，用 `npx wrangler pages dev dist` 预览与 Pages 一致的静态路由。线上由 Pages 直接提供网页、卡库 JSON 和卡片素材，本地仍可通过 `npm start` 预览原始卡库。[Cloudflare Pages 的 GitHub 接入说明](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/)

Blender 源工程留在本地。构建只导出卡片所用的配置、GLB、贴图和可选封面，以及站点页面和二维码。浏览器会下载这些网页素材，请按可公开分发的素材处理。`.gitignore` 已排除未跟踪的 `.blend`、Blender 备份和 `dist/`。

## 支持我，加入我的 QQ 群

如果你喜欢我做的闪卡，欢迎用微信扫码请我喝杯咖啡。也欢迎加入我的 QQ 群「柒夏AI交流群」，一起交流 AI 创作、分享作品。

| 微信打赏 | 加入我的 QQ 群 |
| :---: | :---: |
| <a href="public/community/wechat.jpg"><img src="public/community/wechat.jpg" width="248" alt="我的微信打赏二维码"></a> | <a href="public/community/qq.jpg"><img src="public/community/qq.jpg" width="190" alt="我的 QQ 群二维码"></a> |
| 用微信扫一扫 | 用手机 QQ 扫一扫，群号 `1138069220` |

## 开发

首页在 `public/`，共享的 Three.js 查看器在 `viewer/`。服务可直接使用提交的 viewer bundle。编辑 `viewer/app.js` 后，运行 `npm install` 和 `npm run build:viewer` 重新打包。

排序菜单、工具提示和操作反馈复用 Atelier 的 Select、Tooltip 和 Toast，运行文件位于 `public/components/`。

查看器改编自 [HRuiCcc/RuiC-card-skill](https://github.com/HRuiCcc/RuiC-card-skill)，许可见 `viewer/LICENSE`。
