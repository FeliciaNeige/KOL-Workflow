# Creator Operations Agent V1.0 生产部署

本文用于将 Creator Operations Agent 从 GitHub 私有仓库部署到 Cloudflare 环境。部署人员需要拥有 GitHub 私有仓库、Cloudflare 项目、D1 数据库和飞书企业自建应用的管理权限。

## 1. GitHub 准备

1. 确认仓库可见性为 **Private**。
2. 确认项目只保留 `pnpm-lock.yaml`，没有 `package-lock.json`。
3. 执行 `git status --ignored`，确认以下内容未进入待提交列表：
   - `node_modules/`
   - `dist/`
   - `.next/`
   - `.vinext/`
   - `.wrangler/`
   - `.env`、`.env.local`、`.dev.vars`
   - `*.db`、`*.sqlite`、`*.sqlite3`
4. 检查 staged files 中没有 API Key、飞书 Token、Cookie、私人邮件正文或 Creator 数据导出。
5. 在 CI 中使用：

```bash
pnpm install --frozen-lockfile
pnpm test
```

## 2. Cloudflare 配置

项目需要：

- Cloudflare Workers 运行环境
- D1 数据库绑定 `DB`
- Node.js compatibility
- 私密环境变量

`.openai/hosting.json` 声明逻辑 D1 绑定名称为 `DB`。使用托管 Sites 部署时，由部署平台创建并绑定真实资源；不要把生产数据库 ID、账户 Token 或 API Token 写进源码。

如果使用 Cloudflare CLI，先登录：

```bash
pnpm exec wrangler login
```

CI 部署应使用 Cloudflare API Token Secret，不要使用交互式登录，也不要把 Token 写入 workflow 文件。

## 3. 创建 D1

如果部署平台没有自动创建 D1，手动创建生产数据库：

```bash
pnpm exec wrangler d1 create creator-operations-production
```

将得到的数据库绑定配置放在 Cloudflare 部署设置中，并确保应用运行时绑定名称为：

```text
DB
```

不要把真实数据库 ID写入公开文档、测试夹具或环境变量示例。

## 4. 执行 Migration

Migration 位于 `drizzle/`，必须按数字顺序执行。

首次创建空数据库时，依次执行 `0000` 到最新 migration：

```bash
pnpm exec wrangler d1 execute creator-operations-production --remote --file=drizzle/0000_slippery_sabretooth.sql
pnpm exec wrangler d1 execute creator-operations-production --remote --file=drizzle/0001_mixed_the_watchers.sql
# 按编号继续执行，直到最新 migration
```

部署升级时只执行生产库尚未应用的新 migration。执行前建议创建备份，并记录：

- migration 文件名
- 执行时间
- 执行人员
- Cloudflare 返回结果

禁止修改已经应用的 migration。不要跳号执行，也不要在生产数据库上运行测试数据。

## 5. 配置环境变量

在 Cloudflare 项目 Secrets / Variables 中配置：

```text
FEISHU_APP_ID
FEISHU_APP_SECRET
FEISHU_REDIRECT_URI
FEISHU_SESSION_SECRET
FEISHU_BASE_APP_TOKEN 或 FEISHU_BASE_WIKI_TOKEN
YOUTUBE_API_KEY
GOOGLE_SEARCH_API_KEY
GOOGLE_SEARCH_ENGINE_ID
```

要求：

- `FEISHU_SESSION_SECRET` 使用高强度随机值。
- `FEISHU_BASE_APP_TOKEN` 与 `FEISHU_BASE_WIKI_TOKEN` 至少配置一个。
- 不使用 YouTube Discovery 时可不配置 `YOUTUBE_API_KEY`。
- 不使用 Google Contact Enrichment 时可不配置对应 Google 变量。
- 不要把生产值写入 `.env.example`。
- 本地值只放在被忽略的 `.env.local` 或 `.dev.vars`。

## 6. 配置飞书 OAuth

1. 在飞书开放平台创建或选择企业自建应用。
2. 配置生产回调地址：

```text
https://<生产域名>/api/auth/feishu/callback
```

3. 将完全相同的地址配置为 `FEISHU_REDIRECT_URI`。
4. 开通系统实际使用的 Feishu Mail、Wiki 和 Bitable 权限。
5. 确认应用可访问目标邮箱、知识库节点和多维表。
6. 发布或启用应用版本，使目标运营账号可以授权。

不要将 App Secret、Access Token、Refresh Token 或 Session Cookie 放入 GitHub。

## 7. 部署命令

部署前执行：

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

使用当前托管 Sites 流程时，将 GitHub 私有仓库连接到对应项目，并由平台使用 `.openai/hosting.json` 中的逻辑绑定完成发布。

如果团队使用直接 Wrangler 发布流程，应先确认生成的 Worker 配置已经绑定真实生产 D1，然后执行：

```bash
pnpm exec wrangler deploy --config dist/server/wrangler.json
```

不要直接使用包含占位数据库 ID 的本地配置部署生产环境。

## 8. 首次测试流程

按以下顺序验证，避免首次测试产生未经审核的外部动作：

1. 打开 `/`，确认首页可以加载，空数据状态正常。
2. 打开 `/dashboard` 和 `/analytics`，确认只读统计可以访问。
3. 连接测试用飞书账号，确认 Feishu Connection 为 Connected。
4. 使用测试邮箱执行一次邮件同步，确认邮件进入系统且没有重复导入。
5. 使用测试 Creator 验证 Email Agent 建议会进入人工审核，不会直接更新飞书。
6. 创建一个 Discovery Candidate，确认它先进入 Review Center。
7. 批准测试 Creator，确认只生成待审核的 Feishu Sync Queue。
8. 生成测试邮件草稿，确认 Approve Draft 不会发送邮件。
9. 创建 Send Queue，确认未经 Approve Send 无法执行。
10. 使用明确的测试收件邮箱执行一次发送，确认状态为 SENT、存在 message ID 和审计日志。
11. 使用测试多维表执行一次同步，确认状态为 SUCCESS 且只写入 Name、Email、Country。
12. 检查 Follow-up Center、Dashboard 和 Analytics 是否反映已有数据。

测试结束后删除或归档测试数据时，应使用团队批准的维护流程，不要直接修改生产 migration 或绕过审计记录。

## 上线验收清单

- GitHub 仓库为 Private
- CI 使用 pnpm 和冻结锁文件
- D1 绑定名为 `DB`
- 全部 migration 已按顺序执行
- 所有 Secret 均配置在部署平台
- 飞书 OAuth 回调地址完全一致
- 邮件发送和飞书同步都经过人工审核
- 首次测试使用专用测试 Creator、邮箱和多维表
- `pnpm test` 全部通过
