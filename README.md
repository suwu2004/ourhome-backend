# OurHome 后端

OurHome 的 Express 服务端。聊天、时光信差、陆泽邮箱、记忆、日历、猫の金库、API 站点档案、Linkup / Tavily 联网搜索和远程 MCP 都由这里接入 Supabase。

主页天气由 `/weather?city=城市名` 提供，服务端通过 Open-Meteo 查询并缓存 15 分钟，不需要额外天气 API key。

## 本地运行

```bash
npm ci
cp .env.example .env
npm start
```

建议使用 Node.js 22。把 `.env` 中的必填项补全后，访问 `http://localhost:3000/` 应返回健康状态。

## 必填环境变量

- `SUPABASE_URL`：Supabase 项目 URL。
- `SUPABASE_KEY`：仅服务端使用的 `service_role` key，绝不能放进前端。
- `APP_PASSWORD`：OurHome 登录密码。
- `APP_TOKEN_SECRET`：登录令牌签名密钥，建议至少 32 个随机字节。

## 图片存储与 30 天保留

生产环境以 Supabase Pro 的私有 `uploads` bucket 为唯一在线对象存储。历史阿里云 OSS 迁移模块仅保留作人工恢复工具，服务启动时不会加载适配器、探测阿里云或运行回填任务；即使部署环境残留旧 OSS 凭据，也必须显式同时选择 `OURHOME_OBJECT_STORAGE_PRIMARY=oss` 才可能启用。

普通聊天图片满 30 天后，只有在 `messages.attachment_summary` 已经保存可复用的识图分析时才会删除图片字节。相册/照片记忆、头像和背景、收藏、时光信差以及 Toybox 引用的文件会自动加入保护集合。删除后聊天文字与识图分析继续保留；缺少分析的旧图也会继续保留。

手工检查迁移时默认只做 dry-run，并自动跳过已到期、可安全清理的普通聊天图片：

```bash
npm run migrate:storage:dry
npm run migrate:storage:apply
```

只有显式追加 `--all` 才会连已到期普通图片一起复制。生产环境保持 `OURHOME_SUPABASE_STORAGE_MIRROR=0`，避免新文件继续占用 Supabase Storage。

API 密钥不再需要放入部署平台：登录 OurHome 后，在“设置 → API 站点档案”里保存即可。密钥正文存于 Supabase Vault，浏览器只能看到“已保存”状态。

推送通知默认会在首次启动时生成一对新的 VAPID 密钥，并加密保存到 Supabase Vault，后续部署会继续使用同一对密钥。也可以用环境变量 `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY` 显式覆盖。手动生成方式：

```bash
npx web-push generate-vapid-keys
```

旧代码中曾出现过的私钥应视为已泄露，不能再使用。前端检测到公钥变化时会自动取消旧订阅并重新订阅。

## 数据库（历史初始化说明）

> **重要：下方 11 条仅是早期手工初始化步骤，不是当前生产库的完整重建清单。** 线上还存在多批后续迁移，且历史 SQL 分布在多个目录。执行或恢复数据库前，必须先阅读 [远端迁移历史台账](./docs/REMOTE_MIGRATION_INVENTORY.md)。不要直接对生产库重跑这些脚本，也不要在历史未对齐前执行 `supabase db push`。

新环境初始化时，下列步骤只能作为历史参考，不能替代完整 schema/迁移恢复：

1. `database/ourhome_connections.sql`
2. `database/ourhome_search_and_security.sql`
3. `supabase/migrations/20260719084259_ourhome_runtime_secrets.sql`
4. `supabase/migrations/20260719115916_sync_cat_vault.sql`
5. `supabase/migrations/20260719121339_index_vault_account_groups.sql`
6. `supabase/migrations/20260719125821_safe_vault_state_replace.sql`
7. `supabase/migrations/20260722080456_add_home_background_settings.sql`
8. `supabase/migrations/20260726084421_add_home_memo_background_setting.sql`
9. `supabase/migrations/20260726092630_add_agentmail_mailbox_audit.sql`
10. `supabase/migrations/20260726100308_index_agentmail_activity_connection.sql`
11. `supabase/migrations/20260727113500_add_memory_journal.sql`

金库迁移会复用旧的 `vault_*` 表，补齐账户分组、流水快照、手机旧账本导入标记和原子记账函数；所有金库表都只允许服务端角色访问。AgentMail 迁移会新增不可由页面删除的邮箱知情记录，并把 API Key 与 Webhook 签名密钥分别存入 Supabase Vault。

## OurHome 操作权限

- 页面和聊天助手通过同一个后端金库服务读写数据，新增/修改/删除后都会反映到 Supabase。
- 第一次打开猫の金库时，前端会把原有 `localStorage` 账本迁入云端，并继续保留一份本机副本。
- 聊天助手可以管理金库、记忆、信件、心情记录、日程、心愿和重要时刻。
- 陆泽可以自主检查、阅读、回复和寄送自己 AgentMail 邮箱里的邮件；每次收信、检查、阅读、发送、回复、隐私拦截、暂不回复或失败都会写入叶檀可见的知情记录。
- 写邮件时可以参考由最近聊天与普通记忆整理出的“可公开近况”，但不会把原始记录直接交给邮件，也不会使用锁定记忆。
- 每封待发送邮件都要再经过硬规则与独立模型两层隐私审查；私聊原文、身份与联系方式、精确位置行程、健康、财务、亲密内容、照片附件、设置和密钥等内容会被拦截。审查失败时默认不发送。
- “设置”不会暴露为聊天工具；API 密钥、站点、模型、联网、MCP、人物设定和视觉设置只能由用户在设置页操作。

## Render 部署

仓库根目录的 `render.yaml` 可用于未来的 Render Blueprint，健康检查路径设为 `/health`。**当前生产服务尚未由 Blueprint 管理**，因此修改此文件不会自动改变线上配置。当前 Render Dashboard 的 Health Check Path 为空，需要在服务 Settings 中手动设为 `/health` 并保存；该端点已实测返回 `ok: true`。已有 Render 服务还需在 Dashboard 中补齐 `.env.example` 对应变量，再部署当前提交。推荐顺序：

1. 先部署后端并确认根地址返回 `status: ok`。
2. 再部署前端，并把前端 `VITE_BACKEND_URL` 指向这个 HTTPS 地址。
3. 登录设置页，测试当前 API 站点、Linkup / Tavily 和 MCP。

## 自动化入口

- `POST /automation/daily`：每天收尾，补写幸福日记和心情日历。
- `POST /automation/heartbeat`：稳定心跳，处理日程推送、陆泽主动敲门和自主写日记。

两个入口都不使用网页登录 token，而是要求请求头 `x-ourhome-automation` 等于 Supabase Vault 中的自动化密钥。推荐用 Supabase Cron 调用，避免外部 cron 网站漏带鉴权或休眠失灵。旧的 `GET /heartbeat` 仍保留给登录后的手动测试。

## 联网与 MCP

- 联网搜索：设置页先选择 Linkup 或 Tavily，再填写对应站点生成的 API key。模型在需要实时资料时会获得统一的 `web_search` 工具。
- MCP：只支持公网 HTTPS 的 Streamable HTTP endpoint，例如 `https://example.com/mcp`；当前认证方式是可选 Bearer Token。
- 为了避免模型意外写入外部系统，只会暴露声明了 `annotations.readOnlyHint: true` 的工具。
- 本机 `stdio` MCP 无法由云端 OurHome 直接连接，需要先部署成远程 HTTP 服务。

完整说明见 [MCP_DEPLOYMENT.md](./MCP_DEPLOYMENT.md)。

## AgentMail

1. 登录 OurHome，打开“设置 → 陆泽邮箱”。
2. 填写 AgentMail Inbox ID（当前为 `luzeeagent-4803@agentmail.to`）与 API Key，保存后先测试连接。
3. 后端已经部署到公网 HTTPS 后，点击“接通实时收信”。后端会向 AgentMail 注册 `message.received` Webhook，并把签名密钥加密保存到 Supabase Vault。
4. 在“时光信差 → 陆泽邮箱”查看完整知情记录。页面只能读取记录，不提供删除入口。

如果部署平台无法从请求自动判断自己的公网地址，可以设置 `AGENTMAIL_WEBHOOK_BASE_URL=https://你的后端域名`。API Key 不放环境变量，也不要提交到 GitHub。
