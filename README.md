# Creator Operations Agent V1.0

Creator Operations Agent 是一套面向海外 Creator 合作的运营系统，将 Creator 发现、CRM、飞书邮件分析、人工审核、跟进任务、邮件发送、飞书多维表同步和运营分析整合为一套安全工作流。

所有会影响外部系统的动作都必须经过人工审核。AI 只提供分析、建议和草稿，不会绕过审核创建正式 Creator、发送邮件或写入飞书。

## 系统架构

```text
Discovery
    ↓
Creator CRM
    ↓
Email Agent
    ↓
Follow-up
    ↓
Draft Review
    ↓
Send Review
    ↓
Feishu Sync
    ↓
Analytics
```

Email Agent 是合作类别、合作阶段和优先级的唯一判断来源。Dashboard、Analytics 和 Follow-up Scheduler 只消费已有业务数据，不重新分析邮件或创建新的分类规则。

## 功能模块

- **Creator Discovery**：YouTube、Instagram Creator 搜索和公开联系方式补充；结果先进入候选池。
- **Creator CRM**：管理 Creator 资料、类型、destination、项目状态和状态历史。
- **Email Agent**：聚合飞书邮件线程，判断合作类别、阶段、优先级并给出依据。
- **Follow-up Center**：展示和完成 Creator 回复、草稿、地址、付款等运营任务。
- **Draft Review**：审核基于飞书邮件上下文生成的英文草稿。Approve Draft 不会发送邮件。
- **Send Review**：独立审核和执行 Feishu Mail 发送，只允许发送已批准内容。
- **Feishu Sync Review**：审核 Creator 的 Name、Email、Country 后再同步至飞书多维表。
- **Dashboard**：只读展示 Creator、合作阶段、任务、审批、草稿、发送和同步状态。
- **Analytics**：统计 Creator 类型、平台、合作漏斗、Discovery 来源和邮件运营结果。

## 技术环境

- Node.js `>= 22.13.0`
- pnpm `11.9.0`
- Cloudflare Workers / D1
- Feishu OAuth、Feishu Mail、Feishu Bitable

本项目只使用 pnpm。不要提交或生成 `package-lock.json`。

## 本地启动

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

构建和测试：

```bash
pnpm build
pnpm test
```

## 环境变量

将 `.env.example` 复制为 `.env.local` 或 `.dev.vars`，并在本地或部署平台中填写真实值。不要提交真实凭证。

| 变量 | 必需 | 用途 |
| --- | --- | --- |
| `FEISHU_APP_ID` | 是 | 飞书自建应用 ID |
| `FEISHU_APP_SECRET` | 是 | 飞书自建应用密钥 |
| `FEISHU_REDIRECT_URI` | 是 | OAuth 回调地址 |
| `FEISHU_SESSION_SECRET` | 是 | 加密 OAuth Session Cookie |
| `FEISHU_BASE_APP_TOKEN` | 二选一 | 直接指定目标 Bitable App Token |
| `FEISHU_BASE_WIKI_TOKEN` | 二选一 | 从飞书 Wiki 节点解析 Bitable App Token |
| `YOUTUBE_API_KEY` | Discovery 使用时 | YouTube Data API v3 |
| `GOOGLE_SEARCH_API_KEY` | Contact Enrichment 使用时 | Google Programmable Search API |
| `GOOGLE_SEARCH_ENGINE_ID` | Contact Enrichment 使用时 | Google Programmable Search Engine ID |

`FEISHU_BASE_APP_TOKEN` 和 `FEISHU_BASE_WIKI_TOKEN` 至少配置一个。项目不包含 fallback token；缺失时会返回明确配置错误。

## Cloudflare D1

应用使用逻辑绑定 `DB`。数据库结构由 [db/schema.ts](db/schema.ts) 定义，SQL migration 位于 [drizzle/](drizzle/)。

首次部署必须按文件编号顺序执行全部 migration。后续部署只执行尚未应用的新 migration。不要修改或重排已经应用的 migration。

完整生产部署步骤见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

## 飞书 OAuth

在飞书开放平台创建企业自建应用，并配置：

1. OAuth Redirect URI：`https://<你的域名>/api/auth/feishu/callback`
2. 邮件读取和发送所需权限
3. Wiki/Bitable 读取和写入所需权限
4. 对目标邮箱、Wiki 和多维表的访问权限

开发环境中的 `FEISHU_REDIRECT_URI` 必须与飞书后台登记值完全一致。Access Token 和 Refresh Token 保存在加密 Session Cookie 中，不应写入代码或提交到 Git。

## 页面

| 路径 | 用途 |
| --- | --- |
| `/` | 每日运营工作台 |
| `/dashboard` | Creator Operations 总览 |
| `/followup-center` | 跟进任务中心 |
| `/review-center` | Creator 和状态审核中心 |
| `/draft-review` | 邮件草稿审核 |
| `/send-review` | 邮件发送审核与执行 |
| `/sync-review` | 飞书同步审核 |
| `/analytics` | Creator Performance Analytics |

## 人工审核与安全边界

- Discovery Candidate 必须审核后才能创建正式 Creator。
- Email Agent 建议的状态更新必须审核后才能写入 CRM。
- Approve Draft 不会发送邮件。
- Approve Send 不会自动执行发送；发送执行只接受 APPROVED 队列。
- Approve Sync 不会自动写飞书；同步执行只接受 APPROVED 队列。
- 邮件发送和飞书同步均保留审计日志。
- 系统不使用 Gmail API，不猜测邮箱，不自动发送未经批准邮件。
- 不要把凭证、完整私人邮件、AI 原因或内部审核备注写入外部同步字段。

## 文档

- [用户使用手册](docs/USER_GUIDE.md)
- [生产部署说明](docs/DEPLOYMENT.md)
- [运营工作流](docs/workflow.md)
- [Codex Skill](skills/ranvoo-creator-operations/SKILL.md)

## 仓库安全

- 仓库应设置为 Private。
- `.env`、`.dev.vars`、本地数据库、构建产物和 Wrangler 状态不会提交。
- 提交前检查 `git status`，并确认没有凭证、真实邮件内容或导出的 Creator 数据。
- 不要把生产 D1 数据库、飞书 Token 或 API Key 放入 issue、日志或测试数据。
