# Creator Operations Agent V1.0 用户使用手册

> 适用对象：负责海外 Creator 寻找、合作跟进、邮件审核和飞书资料维护的运营人员。
>
> 使用原则：系统负责汇总信息、生成建议和准备待审核动作；运营人员负责核对并批准所有外部动作。

# 1. Creator Operations Agent 简介

Creator Operations Agent 是一套海外 Creator 合作运营系统，用于把 Creator 寻找、资料管理、邮件分析、跟进任务、草稿审核、邮件发送、飞书同步和运营分析串联成一个有人工审核门槛的工作流。

核心流程：

```text
Discovery
    ↓
Creator CRM
    ↓
Email Agent
    ↓
Follow-up
    ↓
Draft
    ↓
Review
    ↓
Send
    ↓
Analytics
```

## 最重要的系统原则

Email Agent 是合作类别、合作阶段和邮件优先级的唯一判断来源。

运营人员应当审核 Email Agent 提供的结果和依据，但不要在其他模块中重新建立一套阶段或分类规则。如果判断明显不符合邮件事实，应暂停后续动作并反馈问题，不要为了推进流程而直接猜测或绕过审核。

系统中的“建议”“草稿”“待发送”“待同步”都不代表外部动作已经完成。只有相应执行成功，并且页面显示成功状态后，才能视为已发送或已同步。

# 2. 系统模块介绍

## Creator Discovery

Creator Discovery 用于寻找新的潜在 Creator，包括：

- YouTube Discovery
- Instagram Discovery
- Contact Enrichment

Discovery 会根据指定的 Creator 类型、国家、平台和关键词寻找候选人。Contact Enrichment 会尝试从公开资料中补充真实联系方式；找不到邮箱时保持为空，不会猜测或生成虚假邮箱。

Discovery 结果不会直接成为正式 Creator，也不会直接进入飞书。标准流程为：

```text
creator_candidates
        ↓
人工审核
        ↓
creator_profiles
```

运营人员需要在 Review Center 核对候选人的姓名、国家、平台、类型、主页、来源、邮箱和 AI 说明，再决定是否批准。

## Creator CRM

Creator CRM 保存已经通过审核的 Creator 资料和合作状态，包括：

- Creator 姓名和邮箱
- 国家和平台
- Creator 类型
- destination，即最终业务归属
- 主页链接和来源
- 所属项目和当前合作状态
- 状态变更历史

常见 Creator 类型包括 UGC、DENTAL、MOM_CREATOR 和 MATERNAL_EXPERT。destination 用于明确 Creator 最终进入 UGC Creator、Toothbrush Creator 或 Professional 业务线。

Creator CRM 是后续邮件匹配、任务生成、草稿生成、同步和统计的基础。发现重复邮箱或重复主页时，不应重复创建 Creator。

## Email Agent

Email Agent 负责：

- 读取已经同步的飞书邮件
- 按 Creator 邮箱聚合邮件上下文
- 判断合作类别
- 判断当前合作阶段
- 判断优先级
- 给出判断依据和建议动作

Email Agent 的分析结果不会直接更新飞书。涉及状态变化时，会先进入 Review Center 等待人工审核。

运营人员不要在 Dashboard、Scheduler、Analytics 或其他页面中手动重新判断系统状态。若邮件内容与系统状态存在明显冲突，应先核对最新邮件和审核建议，再决定是否批准。

## Follow-up Scheduler

Follow-up Scheduler 只根据已有 Creator 项目状态和时间条件自动创建下一步运营任务，不会重新分析邮件。

目前包括：

- Creator 回复跟进
- Draft Review
- Payment Follow-up
- Address Confirmation

同一个 Creator、项目和任务类型如果已有 PENDING 或 IN_PROGRESS 任务，Scheduler 不会重复创建。

Scheduler 只创建内部任务，不会自动生成并发送邮件，也不会修改 Creator 项目状态。

## Draft Review

Draft Review 用于审核系统根据跟进任务和飞书邮件线程上下文生成的英文合作邮件草稿。

审核时重点检查：

- 收件对象是否正确
- 主题是否延续正确线程
- 正文是否回应 Creator 最新信息
- 是否包含未经确认的价格、合同、物流、发布日期、优惠码或产品承诺
- 是否遗漏当前真正需要推进的问题

重要：Approve Draft 只代表“草稿内容可以进入发送准备流程”，不会发送邮件。

如果内容需要实质修改，应先拒绝当前草稿并重新生成或反馈问题，不要把不准确内容批准到下一阶段。

## Send Review

Send Review 是邮件发送前的最终人工门槛。

系统会再次核对：

- 草稿仍为 APPROVED
- 收件邮箱没有变化
- Subject 和 Body 没有变化
- 飞书 OAuth Session 有效
- 当前发送队列已经由人工批准

标准流程：

```text
Draft Approved
      ↓
Send Queue Pending
      ↓
Approve Send
      ↓
Execute Send
      ↓
Sent / Failed
```

Approve Send 与 Execute Send 是两个不同动作。只有执行成功并显示 SENT、message ID 和发送时间后，才能确认邮件已经发出。

## Feishu Sync Review

Feishu Sync Review 用于审核即将同步到飞书多维表的 Creator 信息。

允许同步的资料仅包括：

- Name
- Email
- Country

AI 分数、AI 原因、Discovery 来源、邮件内容和内部备注不会进入同步 Payload。

批准同步只会把队列状态变成 APPROVED，不等于已经写入飞书。只有同步执行成功并完成结果验证后，才视为同步完成。

## Dashboard

Dashboard 是 Creator Operations 的运营总览，主要展示：

- Creator 总量
- 当前项目状态数量
- 待处理任务和今日任务
- 待审核 AI 建议
- 待审核飞书同步
- 合作阶段、Creator 类型、destination 和平台分布
- 草稿、邮件发送和同步状态

Dashboard 只读取已有业务数据，不会发送邮件、同步飞书、审批或修改状态。

## Analytics

Analytics 用于查看已有业务数据的统计结果，包括：

- Creator 类型表现
- 平台分布
- 当前合作漏斗
- Discovery 来源分析
- 草稿和邮件发送状态
- 已发送、已有合作项目和已完成项目数量

Analytics 不读取邮件正文，也不会重新判断合作阶段。目前系统没有独立的 Creator 回复事件，因此不会展示虚构的回复数量或回复率。

# 3. 每日运营流程

以下 SOP 建议每天至少执行一次；业务高峰期可在上午和下午各执行一次。

## 上午：清理待办和审核队列

1. 打开首页 `/`。
2. 查看 Today Overview，确认 Follow-up、Creator Approval、Draft、Send 和 Feishu Sync 的待处理数量。
3. 查看 Priority Tasks，优先处理 BLOCKING，再处理 HIGH。
4. 进入 Follow-up Center，逐条确认 Creator、项目、任务类型、截止时间和描述。
5. 进入 Review Center，审核新的 Creator 和合作状态建议。
6. 进入 Draft Review，核对准备好的英文邮件草稿。
7. 进入 Send Review，再次核对收件人、主题、正文、Draft ID 和 Thread ID。
8. 只有确认内容可以正式发出时，才执行 Approve Send 和 Execute Send。
9. 进入 Sync Review，核对待同步 Creator 的 Name、Email、Country 和 destination。
10. 返回首页，确认待处理数量已经按预期减少。

## 下午：检查结果和异常

1. 再次打开首页，检查是否出现新的 BLOCKING 或 HIGH 任务。
2. 在 Send Review 确认当天邮件是 SENT 还是 FAILED。
3. 在 Sync Review 或 Dashboard 检查飞书同步状态。
4. 检查 Draft Review 是否有新草稿等待审核。
5. 打开 Dashboard 查看合作阶段和任务分布。
6. 打开 Analytics 查看 Creator 类型、平台、来源和合作漏斗变化。
7. 对 FAILED、Unavailable 或长时间停留在中间状态的项目，按第 8 章排查。

## 推荐处理顺序

```text
BLOCKING Tasks
    ↓
HIGH Tasks
    ↓
Creator / Status Approvals
    ↓
Draft Review
    ↓
Send Review
    ↓
Feishu Sync Review
    ↓
Dashboard / Analytics 检查
```

## 每日结束前检查

- 需要当天回复的任务是否已处理
- 已批准草稿是否仍停留在待发送队列
- 已批准发送是否真正显示 SENT
- FAILED 的发送是否已记录并安排处理
- 待同步资料是否已审核
- 同步结果是否为 SUCCESS
- 是否仍有无法解释的 Creator 状态或重复记录

# 4. 页面说明

## `/` 首页工作台

每日运营入口。显示 Today Overview、Quick Actions、BLOCKING/HIGH Priority Tasks 和 System Status。

首页只读。它不会启动 Scheduler、同步邮件、发送邮件或修改数据。

System Status 中出现 Unavailable 表示系统当前没有可验证信息，不表示操作已经成功。Scheduler 当前没有持久化的运行状态，因此首页会显示 Unavailable。

## `/dashboard` 运营 Dashboard

查看 Creator、合作项目、任务、审核、草稿、发送和同步的整体数量及分布。

适合每日开始时判断工作量，以及每日结束时确认积压是否减少。

## `/followup-center` 跟进任务

查看待处理 Follow-up Tasks，包括 Creator、项目、任务类型、优先级、截止时间、描述和状态。

完成任务前应确认对应运营动作确实已经完成。标记任务完成不会自动发送邮件。

## `/review-center` Creator 审核

用于审核：

- Email Agent 建议的状态更新
- Discovery 发现的新 Creator
- Creator 信息编辑

批准新的 Creator 后，候选记录仍会保留用于审计。拒绝候选不会删除候选记录。

状态审核时应核对当前值、建议值、AI 原因和置信度。存在信息冲突时应拒绝或暂停，不要猜测。

## `/draft-review` 邮件草稿审核

查看并审核系统生成的英文 Creator 合作邮件。

Approve Draft 不会发送邮件。批准后还必须进入 Send Review 完成独立发送审核。

## `/send-review` 邮件发送审核

查看 Creator、Recipient Email、Subject、Body、Draft ID、Thread ID、创建时间和状态。

操作顺序：

1. 核对全部内容。
2. 点击 Approve Send。
3. 确认状态变为 APPROVED。
4. 点击 Execute Send。
5. 等待状态变为 SENT。
6. 如显示 FAILED，记录错误并按故障排查流程处理。

## `/sync-review` 飞书同步审核

查看待同步 Creator、destination、operation 以及允许同步的 Name、Email、Country。

Approve Sync 不会立即调用飞书 API。同步成功应以最终 SUCCESS 状态和已验证结果为准。

## `/analytics` 数据分析

查看 Creator 类型、平台、合作漏斗、Discovery 来源以及邮件草稿和发送状态统计。

Analytics 只展示已有数据，不用于改变 Creator 状态，也不用于代替 Email Agent 判断。

# 5. 人工审核原则

AI 只提供建议。所有外部动作必须经过人工审核。

必须人工审核的动作包括：

- 将 Discovery Candidate 创建为正式 Creator
- 修改 Creator 合作状态
- 修改 Creator 资料
- 将 Creator 信息同步至飞书多维表
- 批准邮件草稿
- 批准并执行邮件发送

## 审核时必须核对

- Creator 身份、邮箱和主页是否匹配
- 项目和 Creator 类型是否正确
- 当前状态与建议状态是否存在冲突
- AI 原因是否有足够依据
- 邮件是否发送给正确的人和正确线程
- 邮件是否包含未经确认的商业或履约承诺
- 同步字段是否只包含允许内容
- 页面显示的是“已批准”还是“已执行成功”

## 必须停止并人工处理的情况

- 同一邮箱匹配多个 Creator 或飞书记录
- 收件邮箱、主题或正文在批准后发生变化
- 邮件内容与 CRM 状态冲突
- 价格、合同、物流、发布时间或优惠码没有明确依据
- 页面显示 FAILED、Unavailable 或长时间停留在执行中
- 无法确认当前审批对应哪个 Creator、线程或记录

# 6. 常见问题

## Q：为什么 Creator 没有自动创建？

A：Discovery 结果先进入候选列表，必须在 Review Center 批准后才会创建正式 Creator。系统不会从未匹配邮件自动创建 Creator。

## Q：为什么邮件没有发送？

A：邮件需要两层审核。先在 Draft Review 批准内容，再在 Send Review 批准发送，最后执行发送。Approve Draft 和 Approve Send 本身都不等于已经发送；最终应确认状态为 SENT。

## Q：为什么 Dashboard 数据为空？

A：先检查系统是否已有 Creator、项目状态、Follow-up Task、Approval、Draft 或 Sync Queue 数据。如果是刚启用的环境，还需要先完成邮件同步、Creator 审核或业务数据导入。不要为了填充 Dashboard 手动制造状态。

## Q：为什么 Scheduler 没生成任务？

A：检查 Creator 是否已有项目状态、状态是否属于 Scheduler 支持范围、状态持续时间是否满足条件，以及同类型任务是否已经处于 PENDING 或 IN_PROGRESS。Scheduler 不会重复创建未完成任务。

## Q：为什么找到了 Creator 但没有邮箱？

A：系统只保存真实发现并通过校验的邮箱。如果公开资料、频道链接、网站和搜索结果都没有可靠邮箱，会保持为空，不会猜测邮箱。

## Q：为什么新 Creator 没有出现在飞书？

A：创建正式 Creator 与同步飞书是两个独立流程。Creator 创建后还需要在 Sync Review 审核同步申请，并由同步执行器成功写入和验证。

## Q：为什么批准了同步但飞书没有变化？

A：Approve Sync 只把同步任务变为 APPROVED，不代表已经执行。需要确认后续执行结果为 SUCCESS；如为 FAILED，请查看错误并按故障排查处理。

## Q：为什么 Analytics 没有回复率？

A：Analytics 被禁止读取邮件正文和重新分析邮件，当前业务数据也没有独立回复事件，因此系统不会推测或伪造回复数量与回复率。

## Q：为什么首页 Scheduler Status 显示 Unavailable？

A：当前系统没有保存 Scheduler 最近运行状态。Unavailable 表示没有可验证数据，不代表运行成功或失败。可由有权限的人员手动执行 Scheduler，并检查是否产生了符合条件的新任务。

# 7. 数据安全原则

系统不会：

- 使用 Gmail API、Gmail Draft 或 Google Workspace Mail
- 绕过人工审核创建 Creator、同步飞书或发送邮件
- 自动发送未经批准的邮件
- 因 Draft 获批而自动发送邮件
- 猜测或生成虚假邮箱
- 将 AI 分数、AI 原因、邮件正文或内部审核备注写入飞书同步 Payload
- 在 Dashboard、Analytics 或 Scheduler 中重新判断邮件阶段
- 修改 Email Agent 的合作类别、阶段和优先级判断规则
- 自动终止 Creator 合作

运营人员也应遵守：

- 不在页面备注中粘贴凭证、完整私人邮件或不必要的个人信息
- 不把内部 AI 理由复制到对外邮件
- 不在缺少证据时承诺价格、合同、物流、发布日期、优惠码或产品效果
- 不把 APPROVED 误报为 SENT 或 SUCCESS
- 不在多个记录匹配时强行同步或更新

# 8. 故障排查

## 飞书连接失败

现象：

- 首页显示 Disconnected 或 Unavailable
- 发送或同步时提示 OAuth Session 无效

处理：

1. 确认当前账号已经完成飞书授权。
2. 重新连接飞书账号。
3. 确认授权没有被撤销或过期。
4. 刷新页面并重新检查连接状态。
5. 如果仍失败，记录发生时间和错误提示，交给系统维护人员检查应用配置。

不要在连接状态不明确时重复点击执行。

## 邮件同步失败

现象：

- 首页 Email Sync Status 显示错误或 Unavailable
- 新邮件长时间没有进入系统
- Dashboard 或任务列表没有预期变化

处理：

1. 先检查飞书连接状态。
2. 确认邮箱账号有权访问相应邮件文件夹。
3. 记录最后成功同步时间。
4. 重新执行正常的邮件同步流程。
5. 同步完成后再检查 Email Agent、Review Center 和 Follow-up Center。
6. 如持续失败，将错误提示和时间交给维护人员。

不要通过手动修改 CRM 状态来掩盖邮件同步问题。

## 邮件发送失败

现象：

- Send Queue 显示 FAILED
- 出现 error message
- 没有 message ID 或 sent time

处理：

1. 确认 Draft 仍为 APPROVED。
2. 核对收件邮箱、Subject 和 Body 是否与批准时一致。
3. 检查飞书连接是否有效。
4. 记录 queue ID、draft ID、错误信息和发生时间。
5. 确认没有显示 SENT，避免重复发送。
6. 由维护人员确认失败原因后，再决定是否创建新的发送任务。

发送失败不会把 Draft 自动改成 SENT，也不会完成原 Follow-up Task。

## 飞书同步失败

现象：

- Sync Queue 显示 FAILED
- 提示重复邮箱记录
- 飞书 API 返回错误
- 写入后的验证不一致

处理：

1. 核对 destination 是否正确。
2. 核对 Name、Email、Country。
3. 如果提示多个邮箱匹配，先在飞书确认正确记录，不要强行创建。
4. 记录 queue ID 和错误信息。
5. 确认队列没有显示 SUCCESS 前，不要对外宣称同步完成。
6. 由维护人员处理配置、权限或数据重复问题。

## Scheduler 异常

现象：

- 应该出现的任务没有生成
- 运行结果 errors 大于 0
- 同一个业务动作看起来重复

处理：

1. 检查 Creator 是否存在正式 CRM Profile。
2. 检查是否存在项目状态及更新时间。
3. 检查状态是否为 Awaiting Creator Reply、Draft Received / Review、Payment Pending 或 Address Pending。
4. 检查状态持续时间是否达到对应条件。
5. 检查是否已有相同 Creator、项目、任务类型的 PENDING 或 IN_PROGRESS 任务。
6. 检查 Draft Review Reminder 是否已有状态更新后完成的同类型任务。
7. 如 errors 不为 0，记录执行结果和时间并交给维护人员。

Scheduler 只创建任务，不会修改 Creator 项目状态、发送邮件或调用飞书。

## 数据看起来不一致

处理顺序：

1. 确认查看的是同一个 Creator、项目、邮箱和线程。
2. 确认页面状态是 PENDING、APPROVED、SENT、SUCCESS、FAILED 还是 REJECTED。
3. 检查是否存在多个 Creator 或飞书记录使用同一邮箱。
4. 检查最新审核是否已经执行，而不只是批准。
5. 保留错误提示、queue ID、draft ID、Creator ID 和发生时间。
6. 暂停外部动作，交给维护人员处理。

不要通过重复发送、重复同步或手动制造新 Creator 来解决不一致。

---

## 快速记忆

```text
先看首页
→ 先处理 BLOCKING / HIGH
→ Creator 和状态先审核
→ Draft Approved ≠ Sent
→ Send Approved ≠ Sent
→ Sync Approved ≠ Success
→ 只相信已验证的 SENT / SUCCESS
```
