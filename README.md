# LifeOS

[在线体验](https://lifeos-topaz-chi.vercel.app) · [贡献指南](CONTRIBUTING.md) · [安全策略](SECURITY.md) · [MIT License](LICENSE)

LifeOS 是一个把 PARA、GTD、OKR、复盘、个人资产与游戏化成长结合起来的个人操作系统。仓库包含两个独立部署的 Next.js 应用，以及一个供 ChatGPT/Agent 使用的 OAuth MCP 服务。

本项目采用 [MIT License](LICENSE) 开源，欢迎提交 Issue 和 Pull Request。`package.json` 中保留 `"private": true` 仅用于防止误发布到 npm，不代表 GitHub 仓库是私有软件。

## 正式环境（唯一准确信息源）

| 服务 | Vercel 项目 | Root Directory | 正式地址 |
| --- | --- | --- | --- |
| Web / OAuth | `lifeos` | 仓库根目录 `.` | <https://lifeos-topaz-chi.vercel.app> |
| Business API / MCP | `lifeos-api` | `apps/api` | <https://lifeos-api-nine.vercel.app> |

固定端点：

- 网站：<https://lifeos-topaz-chi.vercel.app>
- 登录：<https://lifeos-topaz-chi.vercel.app/login>
- API 健康检查：<https://lifeos-api-nine.vercel.app/health>
- MCP：<https://lifeos-api-nine.vercel.app/mcp>
- MCP Protected Resource Metadata：<https://lifeos-api-nine.vercel.app/.well-known/oauth-protected-resource>
- OAuth Authorization Server Metadata：<https://lifeos-topaz-chi.vercel.app/.well-known/oauth-authorization-server>
- Google OAuth 回调（Google Cloud 必须逐字一致）：`https://lifeos-topaz-chi.vercel.app/api/auth/callback/google`

不要再使用旧的猜测地址 `lifeos-kunkun1234-1s-projects.vercel.app`。Google 的 `redirect_uri_mismatch` 表示 Google Cloud 中登记的 Authorized redirect URI 与上面的正式回调不完全一致（协议、域名、路径、尾部斜杠都必须一致）。

## 架构

```text
ChatGPT / MCP client
        │  OAuth 2.1 + PKCE
        ▼
Web（根目录，端口 3000） ── 登录、授权、令牌签发
        │
        ▼
API（apps/api，端口 4000） ── /mcp + 全部业务 Route Handlers
        │
        ▼
PostgreSQL / Prisma
```

- Web：页面、Auth.js Google 登录、MCP OAuth 授权服务器。
- API：全部业务 API、MCP 工具、鉴权、审计和幂等执行。
- `packages/contracts`：任务、目标等共享请求契约。
- `packages/domain`：可复用领域逻辑。
- `prisma`：PostgreSQL schema、迁移和种子数据。
- 进一步资料：[后端迁移说明](docs/Backend_Migration.md)、[数据库设计](docs/Database_Design.md)。

## 完整 MCP

MCP 是 tool-only 服务，不需要额外 Widget。Agent 登录 LifeOS 后只能访问当前用户自己的数据。工具层使用明确的白名单调用现有业务 API，不提供任意 URL、任意 SQL 或任意数据库工具。

当前的外部 MCP 目录包含 111 个工具。具体可用范围取决于账号授权。

- 查询：Dashboard、Analytics、Areas、Tasks、Habits、Routines、Goals/KR、Projects、Notes/Tree、Principles、Decisions、Reviews、Reward Store、Inventory、Achievements、Events、Battle Pass、Gacha、Wallet/Transactions、Equipment、Titles、Commissions、Profile、Resin、Freeze。
- 计划与执行：创建、修改、完成、归档或删除任务、习惯、例行事项、目标、关键结果和项目。
- 知识与复盘：创建、修改、移动或删除笔记；维护原则、决策记录与周期复盘。
- 资产与奖励：钱包初始化和设置，收入/支出/转账、修改、退款、删除、月结；奖励商品、兑换和库存处理。
- 游戏化：成就、活动、通行证、每日委托、称号、装备、冻结道具和祈愿。
- AI：决策教练、日程教练、周/月/季度教练；服务端会执行限流和树脂扣除/失败退款。
- 媒体：上传图片或音频到 Vercel Blob（未配置 Blob 时仅本地磁盘回退）。

核心实现位于：

- MCP endpoint：[apps/api/src/app/mcp/route.ts](apps/api/src/app/mcp/route.ts)
- 工具目录：[apps/api/src/mcp/tools.ts](apps/api/src/mcp/tools.ts)
- 内部 API 白名单桥：[apps/api/src/mcp/api-client.ts](apps/api/src/mcp/api-client.ts)
- OAuth token 验证：[apps/api/src/mcp/auth.ts](apps/api/src/mcp/auth.ts)
- 审计与幂等：[apps/api/src/mcp/audit.ts](apps/api/src/mcp/audit.ts)
- OAuth server：[src/lib/mcp-auth.ts](src/lib/mcp-auth.ts)

### MCP 权限

| Scope | 能力 |
| --- | --- |
| `lifeos:read` | 查看当前用户的全部 LifeOS 状态 |
| `lifeos:write` | 创建、修改、归档和删除普通内容 |
| `lifeos:economy` | 钱包、兑换、祈愿、领取等经济副作用操作 |
| `lifeos:ai` | 调用外部 AI 教练并消耗树脂 |
| `tasks:write` / `goals:write` | 兼容早期已授权客户端的旧 scope |

所有非只读工具都要求 `idempotencyKey`，执行记录写入 `AgentAction`。同一个 key 重试同一操作会返回上次结果；同 key 换参数会被拒绝。删除、消费、祈愿、月结、AI 消耗等工具还带有 destructive/open-world 标注，供客户端显示确认。

### 在 ChatGPT 中连接

1. 确认下面的生产环境变量均已配置并重新部署两个项目。
2. 在 ChatGPT 开启 Developer mode，创建远程 MCP app/connector。
3. MCP Server URL 填写 `https://lifeos-api-nine.vercel.app/mcp`。
4. ChatGPT 会自动读取 Protected Resource Metadata，跳转到 LifeOS Web 登录并显示权限同意页。
5. 如果之前连接过 7 工具旧版 MCP，断开后重新连接一次，以授予新增 scope 并刷新工具目录。

Vercel 的 API Production Deployment Protection 必须允许 ChatGPT 公网访问，否则远程 MCP 无法读取 metadata 或连接 `/mcp`。

## 环境变量

先复制本地模板：

```bash
cp .env.example .env.local
```

机密值不要提交 Git。`API_JWT_SECRET`、`MCP_OAUTH_SECRET` 和 `AUTH_SECRET` 都应是至少 32 字符的随机值。两个 Vercel 项目中，共享 secret 必须保持相同。

### Web 项目 `lifeos`

| 变量 | 正式值/说明 |
| --- | --- |
| `DATABASE_URL` | 生产 PostgreSQL 连接串 |
| `AUTH_SECRET` | 32+ 字符随机 secret |
| `AUTH_URL` | `https://lifeos-topaz-chi.vercel.app` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `API_JWT_SECRET` | 与 API 项目相同 |
| `NEXT_PUBLIC_API_URL` | `https://lifeos-api-nine.vercel.app` |
| `MCP_OAUTH_SECRET` | 与 API 项目相同 |
| `MCP_AUTH_ISSUER` | `https://lifeos-topaz-chi.vercel.app` |
| `MCP_RESOURCE_URL` | `https://lifeos-api-nine.vercel.app/mcp` |

### API 项目 `lifeos-api`

| 变量 | 正式值/说明 |
| --- | --- |
| `DATABASE_URL` | 与 Web 指向同一生产数据库 |
| `API_JWT_SECRET` | 与 Web 项目相同 |
| `AUTH_SECRET` | 可选 fallback；建议与 Web 对齐 |
| `WEB_ORIGIN` | `https://lifeos-topaz-chi.vercel.app` |
| `MCP_OAUTH_SECRET` | 与 Web 项目相同 |
| `MCP_AUTH_ISSUER` | `https://lifeos-topaz-chi.vercel.app` |
| `MCP_RESOURCE_URL` | `https://lifeos-api-nine.vercel.app/mcp` |
| `DEEPSEEK_API_KEY` | 可选，未设置个人连接时使用的服务端默认密钥 |
| `DEEPSEEK_BASE_URL` | 默认 `https://api.deepseek.com` |
| `DEEPSEEK_MODEL` | 默认 `deepseek-flash` |
| `LLM_ENCRYPTION_KEY` | 可选，至少 32 字符。省略时使用 `API_JWT_SECRET` 或 `AUTH_SECRET`，轮换后需重填个人密钥 |
| `LLM_ALLOWED_BASE_URLS` | 可选，额外可信的 OpenAI 兼容接口地址，用逗号分隔。仅允许 HTTPS 或回环 HTTP |
| `BLOB_READ_WRITE_TOKEN` | 生产媒体上传必需，由 Vercel Blob 注入 |

#### 猫猫问答和应用操作

更新应用时先在目标环境运行 `npm run db:deploy`，确保模型设置、对话和操作审计表均为最新版本。登录后点击猫猫，或在知识库工具栏点击「问猫猫」，开启「结合应用数据」。点击「示例」可浏览模块入口，点示例会将问题填入输入框，编辑后再发送。

| 想做的事 | 可以这样问 |
| --- | --- |
| 打开知识库、搜索和阅读 | “知识库里有什么”“在知识库里搜索「读书」”“阅读第二篇”“继续阅读” |
| 管理笔记 | “给当前笔记追加「周末再读」”“查看知识库垃圾桶”“恢复第一篇笔记” |
| 安排任务和日程 | “新建两个任务「阅读」和「散步」”“明天上午9点到10点安排日程「读书会」” |
| 查看并处理记录 | “今天有哪些习惯还没打卡”“给第一个习惯打卡”“查看未完成的任务”“完成第一项任务” |
| 结合模型处理多步请求 | “总结当前笔记并拆成三个任务”“根据当前精力推荐一个任务” |

每个模块都提供不依赖模型的示例。常用的查询和明确的操作请求由应用直接处理。知识库默认检索当前账号的未归档页面，支持按标题、正文、标签、来源或作者搜索。结果上方的搜索框可切换知识库、文件夹、归档和垃圾桶，留空搜索会列出所选范围的全部结果。每页显示 8 项，序号以当前页为准，同名记录先核对目标。笔记页会先保存当前编辑再读取正文。长文可分段阅读。

在新版桌宠的问答气泡或菜单中点「知识库与应用操作」，可以直接打开主窗口的猫猫问答。气泡里已经输入的问题可作为草稿带入，需要手动发送。桌宠普通问答、划词翻译和主窗口的聊天记录各自独立。

在「设置 → AI 模型」选择服务，填写模型名和密钥，测试连接后保存。测试会检查 Chat Completions 能否返回可解析的 JSON 回答。猫猫问答、精力分析、决策和复盘共用当前账号的连接。

「结合应用数据」默认开启，选择按账号保存在当前设备。需要模型时，助手刷新今日精力、最多 6 个任务和 5 个日程，附上最近 8 轮可用的模型对话。按问题查询的记录可能包括笔记正文、反思或账本数据。直接查询的本地结果不作为后续模型聊天历史，但追问指定记录时会重新读取。关闭开关后只发送当前问题和最近 8 轮普通对话，其他 AI 功能仍遵循全局设置。

「设置 → AI 模型 → 长期记忆」按账号管理最多 30 条习惯和偏好，每条最多 120 字。默认开启。个性化聊天用本地规则识别用户本人明确说出的固定偏好，也可直接说「记住，我喜欢上午写作」。开新对话时按问题挑选最多 6 条发给当前模型，在「查看今日概览」中可预览。普通聊天不读写记忆。暂停会保留已存条目，关闭期间不自动学习或引用。

旧对话不会自动导入。「从旧对话挑选」只扫描最近 20 段对话中符合规则的个性化提问，选中并保存后才加入。记忆与聊天记录独立保存，删除一方不会清除另一方。同一对话的近期原文仍可能包含已删除的偏好。

猫猫覆盖 29 个模块，可调用 40 项查询和 71 项需确认的操作。它在当前请求内调用已登记的业务接口，使用登录账号和原有业务校验。与外部 MCP 相比，猫猫多了笔记追加、反向链接、任务移动、每日任务周视图和家园等工具，排除了上传和调用其他 AI 的工具。外部 MCP 连接仍需正确配置 `MCP_RESOURCE_URL`。

修改业务记录先展示草案，可以取消、修改要求或确认。确认后服务端核对对话版本，按唯一操作号执行并保留审计记录。单次最多确认 6 项独立操作，按顺序执行，遇到失败时停止，之前成功的操作保留。删除对话不会撤销操作或删除审计记录。钱包只处理应用内账本。密码、密钥、上传、重置账本和设备本地设置不开放给猫猫。

运行 `npm run test:cat-chat` 和 `npm run test:cat-memory` 检查工具注册、权限、对话和记忆。运行 `npm run build:api` 后，将 `CAT_SMOKE_DATABASE_URL` 设为已迁移的本机测试数据库（主机为 `127.0.0.1`），执行 `npm run smoke:cat-chat`。测试启动临时 API 和模拟模型，验证知识库检索、跨账号隔离、并发确认、恢复回执及版本冲突，并清理自己创建的测试账号。

部署后用下面命令检查配置是否生效：

```bash
curl https://lifeos-api-nine.vercel.app/health
curl https://lifeos-api-nine.vercel.app/.well-known/oauth-protected-resource
curl https://lifeos-topaz-chi.vercel.app/.well-known/oauth-authorization-server
```

Protected Resource Metadata 中的 `resource` 必须是 `https://lifeos-api-nine.vercel.app/mcp`，不能是 `127.0.0.1`。
代码在未设置显式 MCP 变量时会依次回退到 `NEXT_PUBLIC_API_URL` 和 Vercel 的
`VERCEL_PROJECT_PRODUCTION_URL`，但生产环境仍建议显式填写上表的稳定地址，便于以后更换域名。

## 本地开发

要求 Node.js 20+、npm 和可访问的 PostgreSQL。

```bash
npm install
npm run db:generate
npm run db:deploy
```

分别启动两个进程：

```bash
npm run dev
npm run dev:api
```

- Web：<http://localhost:3000>
- API：<http://127.0.0.1:4000>
- MCP：<http://127.0.0.1:4000/mcp>

本地 MCP 环境值：

```dotenv
AUTH_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://127.0.0.1:4000
WEB_ORIGIN=http://localhost:3000,http://127.0.0.1:3000
MCP_AUTH_ISSUER=http://localhost:3000
MCP_RESOURCE_URL=http://127.0.0.1:4000/mcp
```

## 验证与测试

```bash
npm run lint
npm run typecheck
npm run typecheck:api
npm run build
npm run build:api
npm run smoke:api
npm run smoke:notes
npm run smoke:wallet
npm run smoke:mcp
```

`smoke:mcp` 会启动临时 Web/API 服务，实际验证 OAuth Dynamic Client Registration、Authorization Code + PKCE、refresh token rotation、工具发现、鉴权读写和幂等重放。

## 参与贡献

提交代码前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。发现安全问题时不要创建公开 Issue，请按照 [SECURITY.md](SECURITY.md) 中的方式私下报告。

## 数据库变更

修改 [prisma/schema.prisma](prisma/schema.prisma) 后：

```bash
npm run db:migrate
npm run db:generate
```

生产部署前或部署阶段应用已提交的迁移：

```bash
npm run db:deploy
```

MCP 依赖 `OAuthClient`、`OAuthAuthorizationCode`、`OAuthRefreshToken` 和 `AgentAction` 数据表；首次部署 MCP 前必须先应用迁移。

### 知识库垃圾桶

页面和文件夹的删除操作会把整个子树移入垃圾桶。入口位于知识库文件树底部，也可以直接打开 `/notes/trash`；支持搜索、恢复和经过确认的彻底删除。恢复会保留正文、层级、关联和归档状态；父页面仍在垃圾桶时恢复到根目录，此前单独删除的子页面不会被连带恢复。

上线此功能前需应用 `20261007120000_note_trash` 迁移，再发布前后端。已被旧版彻底删除的数据无法通过本次功能找回。

验证命令：`npm run test:note-trash`；`npm run smoke:notes` 会在已配置的测试数据库中验证删除、恢复、账号隔离和永久删除，运行前请确认测试环境地址。

## Vercel 自动部署

两个 Vercel 项目都连接此 Git 仓库的 `main` 分支。向 `main` push 后会分别构建 Web 与 API，无需手动上传文件。

发布顺序：

1. 本地运行类型检查、构建和 smoke tests。
2. commit 并 push `main`。
3. API 正式构建会先自动执行 `prisma migrate deploy`，成功后才构建并发布 API；本地手动发布也可执行 `npm run db:deploy`。
4. 等待 `lifeos` 与 `lifeos-api` 两个 Vercel Production Deployment 成功。两个项目并行构建，迁移保证先于 API 发布，Web 可能先完成；本次迁移均为兼容旧数据的增量变更。
5. 检查 `/health`、两个 OAuth metadata 和 `/login`。
6. 重新连接 ChatGPT MCP，确认能发现完整的授权工具目录。

## 常见故障

- Google `Error 400: redirect_uri_mismatch`：Google Cloud Authorized redirect URI 没有逐字配置为 `https://lifeos-topaz-chi.vercel.app/api/auth/callback/google`。
- Metadata 仍显示 `http://127.0.0.1:4000/mcp`：API 项目缺少 `MCP_RESOURCE_URL` 或环境变量修改后未重新部署。
- MCP 401：访问令牌过期、issuer/resource 不一致，或两个项目的 `MCP_OAUTH_SECRET` 不同。
- 反复登录/同意权限：访问令牌有效期为 1 小时，客户端应使用 30 天有效的 refresh token 自动续期。续期兼容省略 `resource` 的客户端，但只使用原授权绑定的 MCP 地址；令牌轮换在同一事务中完成，失败不会提前作废旧令牌。同一登录账号、同一客户端及相同或更少权限，在原授权仍有效时会直接返回连接；新客户端、新权限、已撤销/过期授权或 `prompt=consent` 仍需确认。客户端未保存 refresh token、每次重新注册或浏览器未保留登录 cookie 时，仍可能要求登录。
- Agent 重复确认普通操作：MCP 指令将用户明确提出的操作视为该操作的授权，不再要求每次写入重复询问。客户端自身的工具审批规则，以及未经明确授权的永久删除、消费和外发数据，仍须遵守。
- MCP 能读不能写：旧连接没有 `lifeos:write` / `lifeos:economy` / `lifeos:ai`，断开并重新授权。
- MCP 内部 API 401/503：两个项目的 `API_JWT_SECRET` 不同，或 secret 少于 32 字符。
- AI 工具返回 503 时，请在「设置 → AI 模型」检查连接是否启用，或为 API 服务配置默认密钥。
- 上传在 Vercel 失败：未连接 Vercel Blob 或缺少 `BLOB_READ_WRITE_TOKEN`。
- ChatGPT 无法发现 MCP：API Deployment Protection 阻止公网访问，或 MCP URL 不是精确的 HTTPS `/mcp` 地址。

本地 Web/API 启动后，可运行 `node --env-file=.env scripts/smoke-oauth.mjs` 验证授权复用、跨账号/客户端隔离、PKCE、令牌轮换、并发重放与过期行为；如使用 `.env.local`，替换对应文件名。测试只允许本机服务和数据库，并会清理测试账号和授权记录。
`node --env-file=.env --import tsx scripts/test-oauth-rotation.ts` 另外模拟签名失败，验证旧 refresh token 和授权码可以在事务回滚后继续重试。

完整 MCP 连接的首次授权会一次请求 `lifeos:read lifeos:write lifeos:economy lifeos:ai` 四类权限；旧版 `tasks:write` / `goals:write` 仍兼容，但不再重复出现在默认申请中。明确申请只读权限的客户端仍只获得只读令牌，刷新不会扩大权限。旧只读连接调用写入工具时会收到带 `insufficient_scope` 的 `mcp/www_authenticate` 结果，客户端应引导补充授权；若客户端缓存了旧目录或未处理此提示，需要刷新 MCP 工具目录并重新授权，确认同意页显示四类权限。

工具逐项声明 OAuth scopes。`tools/list` 导出顶层对象参数，保留 `idempotencyKey`、实体 ID 和业务字段。原始组合校验仍在服务端执行。`smoke:mcp` 和 CI 会验证权限发现、提交同意表单、授权令牌、工具参数和临时笔记增改删，并验证钱包参数、只读权限隔离及补充授权。测试使用独立本地账号，不调用外部 AI。对已运行的本地服务可单独执行 `node --env-file=.env scripts/smoke-mcp-connection.mjs`。

### 四层任务规划与思维导图

目标列表采用整张可点击的卡片，进入 `/goals/[id]` 后直接显示全屏规划地图；项目卡片进入 `/projects/[id]` 采用同样的画布。React Flow + Dagre 展示“目标 → 项目 → 里程碑 → 任务”，点击节点打开详情，节点上的添加和删除按钮管理分支；分支按钮控制展开。目标、项目和任务的编辑及 KR 更新在详情抽屉完成。手机也默认进入地图，可手动切换到同数据的层级列表；任务计划页仍可以选择所属里程碑。

里程碑以验收条件描述阶段成果，由用户显式标记完成。任务完成沿用原奖励接口，不会自动完成里程碑、项目或目标。旧任务保留在“待归类任务”中；删除里程碑保留任务并解除里程碑关联。

发布前需应用 `20261007150000_milestone_hierarchy` 迁移，再发布前后端。API/MCP 新增里程碑 CRUD、目标树和项目树读取；所有归属变更验证当前账号及项目一致性。

验证：`npm run test:planning`；`npm run smoke:planning` 要求显式传入本机临时 PostgreSQL 的 `DATABASE_URL`，脚本拒绝远程数据库。可使用 `PLANNING_SMOKE_BASE_URL` 与 `API_JWT_SECRET` 复用已经启动的本机测试 API；否则脚本自行启动测试服务并清理随机测试账号。

`npm run smoke:planning-mcp` 在显式指定的本机数据库与 MCP 测试服务上验证里程碑工具、树读取、相同请求重放和不同参数冲突。运行时需提供测试服务对应的 `MCP_OAUTH_SECRET`，不会读取现有 `.env` 凭据。

### 周期任务打卡

`/events` 现在提供每日、每周、每月任务，左侧切换周期、右侧打卡。每个任务每周期完成一次；周期按账号时区计算，周一开始新周、每月一号开始新月份。历史周期可查看，当前周期可撤销打卡；撤销按打卡时保存的奖励数额回退。归档任务保留已有记录。原活动页面保留在 `/events/archive`，习惯和日程不迁移。

发布前先应用 `20261007170000_periodic_tasks` 数据库迁移，再发布前后端。新接口位于 `/api/periodic-tasks`，提供模板管理、周期列表和显式完成状态的 `/[id]/check-in`。写操作使用事务与唯一约束防止重复奖励，所有归属验证当前账号。

`npm run test:periodic-tasks` 验证周期日期规则；`npm run smoke:periodic-tasks` 仅在显式指定的本地测试数据库和服务上验证账号隔离、打卡并发、奖励回退与历史保存。

每日任务支持“日视图 / 周视图”切换。周视图将同一批每日任务按周一至周日展开，今天可以直接打卡或撤销，其他日期仅查看；上一周、下一周和回到本周用于回顾。`GET /api/periodic-tasks/week` 一次读取该周记录，无需新增迁移。

API 的 Vercel 构建入口为 `scripts/vercel-build-api.mjs`：仅 `VERCEL_ENV=production` 自动应用已提交的数据库迁移；迁移失败立即停止构建。预览与本地构建不会触发线上迁移。

### 桌面陪伴模式

透明悬浮桌宠已接入顶栏、3D 家园工具栏、系统设置与全部功能。支持拖动、置顶、工作/休息倒计时与本机配置保存。运行 `npm run desktop:dev`，构建 macOS 应用运行 `npm run desktop:package`。详细使用与打包说明见 [桌宠文档](apps/desktop/README.md)。
