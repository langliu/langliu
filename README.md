# langliu

个人站点，单体项目。TanStack Start + Cloudflare Workers + D1 + better-auth，部署用 [Void](https://void.cloud)（`void deploy` 到自己的 Cloudflare 账号），UI 用 shadcn/ui（Base UI）+ Tailwind CSS 4。

| 路由           | 说明                                                                                                                                                                                                                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`            | 登录后跳转到首页：默认是工作台，在工作台「自定义」里勾选「将个人导航设为首页」后改为 `/nav`                                                                                                                                                                                                                                                                    |
| `/dashboard`   | 个人工作台：今日到期及逾期任务、继续阅读、未读订阅、常用站点和最近创作。布局和首页偏好保存在当前浏览器。常用站点按账号跨设备同步，最多置顶 6 个；点击按 UTC 日汇总到 D1，近 7 天、8～30 天、31～90 天权重分别为 1、0.5、0.2，更早的记录不计分并在下次点击时清理。                                                                                              |
| `/nav`         | 个人导航：需登录。分类 / 小分类 / 站点的增删改；旧的 `/?cat=…` 链接会自动跳到这里                                                                                                                                                                                                                                                                              |
| `/novels`      | 小说后台：需登录。管理小说、分卷和章节；支持导入 TXT / EPUB（TXT 自动识别「第X章」目录和分卷，GB18030/UTF-8/UTF-16 自动解码；EPUB 读出书名、作者、简介、封面和目录；导入前可预览勾选）；封面可上传到 R2 或填图片地址                                                                                                                                           |
| `/read`        | 阅读页：需登录。目录、上下章、字号、记住阅读进度                                                                                                                                                                                                                                                                                                               |
| `/plan`        | 项目管理：需登录；个人项目、分组任务列表和看板，支持优先级与截止日期                                                                                                                                                                                                                                                                                           |
| `/rss`         | RSS 阅读器：需登录。订阅 RSS / Atom 源，站内聚合标题和摘要，支持站内阅读全文（源未提供全文时跳原文）；打开文章自动记为已读，可收藏、改回未读和全部标记已读，列表按全部 / 未读 / 收藏切换并游标分页；每日北京时间 06:00 自动定时同步                                                                                                                            |
| `/images`      | AI 生图：需登录。接入 APIMart（Muse Image 2.0 Ext）、OpenRouter（Muse Image 2、Grok Imagine Image 2.0、MAI-Image-2.7）、火山方舟 Seedream 5.5 与阿里百炼（千问图像 3.0 Pro、万相 2.7），根据模型和参考图动态显示比例、分辨率、输出格式、背景和水印等参数，可附参考图做图生图；生成结果在右侧大图查看，历史任务在 `/images/history` 以瀑布流浏览；结果存入 R2 并按账号保留历史 |
| `/video`       | 影视导航：公开的静态资源目录                                                                                                                                                                                                                                                                                                                                   |
| `/mcp`         | 个人导航、项目管理、小说和 AI 生图的 MCP 工具，Bearer Token 鉴权                                                                                                                                                                                                                                                                                               |
| `/covers/$key` | 上传封面图片的读取出口（R2）                                                                                                                                                                                                                                                                                                                                   |
| `/images/$key` | 生成图片的读取出口（R2）                                                                                                                                                                                                                                                                                                                                       |

个人导航、小说、项目管理、RSS 和 AI 生图共用登录后的侧栏。影视导航独立加载可选统计脚本，与其他应用之间使用整页跳转。项目和任务按账号隔离，删除项目会同时删除其中的任务。

项目工作台支持任务编号、可分享的详情链接、标签、一级子任务和同项目的关联。在看板中拖动卡片手柄到另一列可改状态，触屏或键盘可用状态下拉。任务可指定同项目的前置任务；前置任务未全部完成时标记为「受阻」，不限制手动调整状态。任务描述支持富文本排版。在工作台按 `C` 新建任务，打开详情后按 `E` 编辑。

## 代码结构

```text
src/
  routes/        TanStack 文件路由、页面加载和 HTTP 入口（_auth.tsx 保护需登录的页面）
    _auth/_app/  登录后带侧栏的页面；侧栏外壳只在 _app.tsx 组装一次
  app/           跨业务组合：侧栏、状态页、公共数据加载、私有图片响应、MCP 工具注册
  features/
    nav/         个人导航：分类、站点、收藏
    novels/      小说：书架、编辑、阅读、导入（import/）
    plan/        项目管理：工作台、任务、关联和依赖
    rss/         订阅阅读：抓取、解析、清洗、增量同步，已读与收藏状态，游标分页
    image/       AI 生图：提示词、参考图、Seedream 调用和图库
    video/       公开影视导航：资源目录、频道、图标和可选统计
  auth/          登录表单、better-auth、会话与鉴权中间件
  components/    通用组件（ui/ 为 shadcn/ui）
  hooks/         共用 React hooks
  lib/           D1、R2、图片格式等通用能力
  env.ts         环境变量声明
db/              Drizzle 表定义（schema/）与 D1 迁移（migrations/）
crons/           Void 定时任务入口
void.config.ts   Worker 名、D1 和 R2 绑定
```

业务代码放到对应的 `src/features/<业务>/`，模块内用相对路径。需要同时使用多个业务时，由 `app/` 或 `routes/` 组合，不让业务模块互相导入。通用层不依赖业务或页面。`pnpm lint` 检查静态导入边界和循环依赖。

- `components/` 放业务界面，`model.ts` 放类型、常量和纯函数。数据库表定义用到的枚举也从这里导入，不引入 UI 或服务端依赖。
- `functions.ts` 是网页调用的 TanStack Server Functions。私有接口挂 `authMiddleware`，在 handler 内按需导入 `*.server.ts`，不要只靠页面守卫。
- `store.server.ts` 负责数据读写与业务校验。网页和 `mcp.server.ts` 中的工具共用这些操作，分别处理会话或 Token 鉴权。
- 带侧栏的页面放在 `routes/_auth/_app/`，不再各自渲染侧栏。页面在加载器里返回 `menu`（自己的侧栏分组和计数）；阅读过程中变化的计数用 `usePublishShellMenu` 同步给侧栏。
- 404 和加载失败提示显示在页面原来的位置（`app/status-pages.tsx`），加载失败可以重试；地址完全对不上任何页面时整屏显示。
- RSS 手动刷新和 `crons/rss-sync.ts` 共用 `features/rss/sync.server.ts`。Void 单独打包定时任务，这条依赖链使用相对路径，不依赖 `~/` 或 `@schema` 别名。

## 本地

```bash
# Node.js 26.13+，pnpm 版本见 package.json。只在没有 .env 时生成本地密钥。
if [ ! -e .env ]; then
  (umask 077; printf 'BETTER_AUTH_URL=http://localhost:3000\nBETTER_AUTH_SECRET=%s\nMCP_TOKEN=%s\n' \
    "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env)
fi
pnpm install
pnpm db:migrate:local
pnpm dev
```

Void 只读取根目录的 `.env`，可选配置见 `src/env.ts`。打开 http://localhost:3000 ，默认仅监听本机。本地 D1/R2 状态存放在 `.void/`（不进 Git）。

仅空库允许注册首个账号。新环境应先限制外部访问，完成初始化后再开放站点。已有账号不受影响。升级时请应用 D1 迁移，数据库触发器会阻止并发创建第二个账号。

运行 `pnpm test` 执行离线回归测试，使用内存数据库，不读取本地或线上数据。

`.env` 里的 `BETTER_AUTH_URL` 写 `http://localhost:3000` 即可；3000 被占用时 Vite 会自动换端口（终端里会打印实际地址），本地登录按请求地址放行，不受影响。

其余脚本：`pnpm typecheck`、`pnpm lint`、`pnpm check`、`pnpm build`、`pnpm cf-typegen`（= `void prepare`，改了 `void.config.ts` 或 `src/env.ts` 后重跑）。

## 远程资源与部署

D1 库和 R2 桶沿用已开通的资源（`void.config.ts` 里声明了 ID / 名称，`void.lock.json` 记录状态）：

```bash
pnpm db:migrate:remote  # 应用待执行的 D1 迁移
pnpm deploy             # = void deploy --platform cloudflare
```

部署前 Void 会检查 `db/migrations/` 是否有未应用的迁移（就是 wrangler 的 `d1_migrations` 日志，两边通用），`void deploy` 需要每个必填 env 键在远端已有 secret：

```bash
pnpm exec void secret put BETTER_AUTH_SECRET
pnpm exec void secret put MCP_TOKEN
# 可选：AI 生图（推荐在网页「设置」页配置；仅方舟和百炼可用环境变量兜底）
pnpm exec void secret put ARK_API_KEY
pnpm exec void secret put BAILIAN_API_KEY
```

回滚：`pnpm exec void project rollback`（或 `wrangler rollback --name nav`）。

## MCP

`/mcp` 提供无状态 Streamable HTTP 的 MCP 服务，用 Bearer Token 鉴权（对应 secret `MCP_TOKEN`）。

支持导航分类和收藏、项目与任务管理、小说与章节管理、AI 生图（`generate_image`，返回图片内容）。项目管理和生图工具操作首个注册账号的工作台，不读取浏览器会话。完整工具列表可通过 `tools/list` 查看。

MCP 客户端配置（例如 Claude Code / Cursor）：

```json
{
  "mcpServers": {
    "nav": {
      "type": "http",
      "url": "https://console.liulang.si/mcp",
      "headers": { "Authorization": "Bearer <MCP_TOKEN>" }
    }
  }
}
```

本地开发时 Token 读根目录 `.env` 里的 `MCP_TOKEN`。

## AI 生图（可选）

- **[APIMart Muse Image 2.0 Ext](https://docs.apimart.ai/cn/api-reference/images/muse-image-ext/generation)**：在设置页单独配置 APIMart API Key（仅数据库）。MCP 模型 ID 为 `muse-image-2-ext`，支持文生图和最多 10 张参考图（`@Image1` 等），每次 1 张 WebP。支持 1K / 2K 和自定义尺寸，宽高比 1:4–4:1，至少 262144 像素，宽高分别向上对齐到 16 的倍数后最多 4608000 像素。异步任务超时不代表取消，请先核对任务状态再重新生成。
- **OpenRouter Grok Imagine Image 2.0**：MCP 模型 ID 为 `x-ai/grok-imagine-image-2.0`，与 Muse 共用数据库中的 OpenRouter Key。支持自动及 15 种固定比例、1K/2K、画质 `quality`（auto/low/medium），最多 5 张参考图；输出格式由模型决定。
- **OpenRouter Muse Image 2**：MCP 模型 ID 为 `meta/muse-image-2`，支持文生图、最多 10 张参考图、25 种固定比例及自动比例、512 至 4K 共 8 档分辨率和 PNG/JPG/WebP；不支持背景和水印设置。API Key 仅从数据库读取。
- **OpenRouter MAI-Image-2.7**：MCP 模型 ID 为 `microsoft/mai-image-2.7`，支持文生图、最多 5 张参考图、7 种固定比例及自动比例、透明/不透明背景，每次 1 张，分辨率由模型按比例决定；不支持画质、输出格式和水印设置。
- **火山方舟 Seedream 5.5**：支持分辨率 / 输出格式 / 背景等完整选项。
- **千问图像 3.0 Pro**：最多 3 张参考图，固定 PNG。自动比例由模型决定尺寸，指定比例后可选 1K、1.5K、2K。
- **万相 2.7 / Pro**：最多 9 张参考图，固定 PNG，支持 1K、2K。Pro 在无参考图且未开启组图时额外支持 4K。

网页「高级参数」和 MCP 的 `generate_image` 共用模型限制：

- `count` 默认为 1。OpenRouter Muse / Grok 最多 10 张，千问 6 张，万相 4 张；万相开启 `group` 后最多 12 张关联图片，实际张数由模型决定。Seedream 仅支持单张。MCP 内联第一张，多图同时返回全部已保存结果的路径。
- 千问和万相支持随机种子 `seed`（0–2147483647），千问另支持负面提示词 `negativePrompt` 和智能改写 `promptExtend`（默认开启）。
- Seedream、千问、万相可同时指定 `width`、`height` 覆盖比例和分辨率。按像素总面积与长宽比校验，万相 Pro 在编辑或组图时上限为 2048² 像素。
- 浏览器只记住常用偏好。应用 D1 迁移后，新图片按账号保存提示词和生成参数，可从历史任务复用；不保存参考图，需要重新添加。旧记录仅能恢复已有字段。

Key 在登录后右上角「设置」页配置（存数据库，立即生效，无需重新部署）；仅方舟和百炼可用环境变量兜底：

结果存入 R2 的 `images/` 目录，通过 `/images/$key` 按账号私有读取。都不设置时页面提示未配置，不影响其他功能。

```bash
pnpm exec void secret put ARK_API_KEY
```

本地开发时写进根目录 `.env`。

## 影视导航的统计（可选）

设置 `GOOGLE_ANALYTICS_ID` / `GOOGLE_TAG_MANAGER_ID` 后，`/video` 会注入 gtag.js 与 GTM，卡片点击会上报 `link_click` 事件。不设置就不加载任何第三方脚本；个人导航页始终不加载。

```bash
pnpm exec void secret put GOOGLE_ANALYTICS_ID
pnpm exec void secret put GOOGLE_TAG_MANAGER_ID
```

本地开发时写进根目录 `.env`。

## 新增 shadcn 组件

```bash
pnpm dlx shadcn@latest add dialog
```
