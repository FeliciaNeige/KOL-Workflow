import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const emailMessages = sqliteTable("email_messages", {
  messageId: text("message_id").primaryKey(),
  threadId: text("thread_id"),
  folderId: text("folder_id"),
  folderName: text("folder_name"),
  subject: text("subject").notNull().default("（无主题）"),
  senderName: text("sender_name"),
  senderEmail: text("sender_email"),
  recipientsJson: text("recipients_json").notNull().default("[]"),
  sentAt: integer("sent_at"),
  snippet: text("snippet"),
  bodyText: text("body_text"),
  bodyHtml: text("body_html"),
  labelsJson: text("labels_json").notNull().default("[]"),
  direction: text("direction").notNull().default("unknown"),
  rawJson: text("raw_json"),
  importedAt: integer("imported_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const mailSyncState = sqliteTable("mail_sync_state", {
  mailboxId: text("mailbox_id").primaryKey(),
  pageToken: text("page_token"),
  folderIndex: integer("folder_index").notNull().default(0),
  folderId: text("folder_id"),
  folderName: text("folder_name"),
  foldersTotal: integer("folders_total").notNull().default(0),
  foldersCompleted: integer("folders_completed").notNull().default(0),
  totalImported: integer("total_imported").notNull().default(0),
  lastSyncedAt: integer("last_synced_at"),
  status: text("status").notNull().default("idle"),
  lastError: text("last_error"),
});

export const creatorProfiles = sqliteTable(
  "creator_profiles",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    email: text("email"),
    country: text("country"),
    platform: text("platform"),
    creatorType: text("creator_type"),
    destination: text("destination"),
    profileUrl: text("profile_url"),
    source: text("source"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [index("creator_profiles_email_idx").on(table.email)],
);

export const creatorCandidates = sqliteTable("creator_candidates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  discoveryTaskId: integer("discovery_task_id").references(
    () => creatorDiscoveryTasks.id,
  ),
  name: text("name"),
  email: text("email"),
  country: text("country"),
  platform: text("platform"),
  creatorType: text("creator_type"),
  destination: text("destination"),
  profileUrl: text("profile_url"),
  source: text("source"),
  aiScore: integer("ai_score"),
  aiReason: text("ai_reason"),
  reviewStatus: text("review_status").notNull().default("pending"),
  createdAt: integer("created_at").notNull(),
});

export const creatorProjectStatus = sqliteTable(
  "creator_project_status",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creatorProfiles.id),
    project: text("project").notNull(),
    currentStatus: text("current_status").notNull(),
    lastEmailId: text("last_email_id"),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("creator_project_status_creator_project_unique").on(
      table.creatorId,
      table.project,
    ),
  ],
);

export const creatorStatusHistory = sqliteTable("creator_status_history", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  creatorId: text("creator_id")
    .notNull()
    .references(() => creatorProfiles.id),
  project: text("project").notNull(),
  oldStatus: text("old_status"),
  newStatus: text("new_status").notNull(),
  reason: text("reason"),
  emailId: text("email_id"),
  createdAt: integer("created_at").notNull(),
});

export const approvalQueue = sqliteTable("approval_queue", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  type: text("type").notNull(),
  action: text("action"),
  targetId: text("target_id").notNull(),
  project: text("project").notNull(),
  beforeValue: text("before_value"),
  afterValue: text("after_value"),
  aiReason: text("ai_reason"),
  confidence: text("confidence"),
  status: text("status").notNull().default("pending"),
  reviewNote: text("review_note"),
  reviewedAt: integer("reviewed_at"),
  reviewedBy: text("reviewed_by"),
  createdAt: integer("created_at").notNull(),
});

export const creatorDiscoveryTasks = sqliteTable("creator_discovery_tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  project: text("project").notNull(),
  creatorType: text("creator_type").notNull(),
  countries: text("countries").notNull(),
  platform: text("platform").notNull(),
  targetCount: integer("target_count").notNull(),
  status: text("status").notNull().default("pending"),
  createdAt: integer("created_at").notNull(),
});

export const feishuSyncQueue = sqliteTable(
  "feishu_sync_queue",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    destination: text("destination"),
    operation: text("operation").notNull(),
    payloadJson: text("payload_json").notNull(),
    status: text("status").notNull().default("PENDING"),
    createdAt: integer("created_at").notNull(),
    approvedAt: integer("approved_at"),
    approvedBy: text("approved_by"),
    executedAt: integer("executed_at"),
    errorMessage: text("error_message"),
  },
  (table) => [
    check(
      "feishu_sync_queue_status_check",
      sql`${table.status} IN ('PENDING', 'APPROVED', 'REJECTED', 'SYNCING', 'SUCCESS', 'FAILED')`,
    ),
    index("feishu_sync_queue_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);

export const feishuSyncExecutionLogs = sqliteTable(
  "feishu_sync_execution_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    queueId: integer("queue_id")
      .notNull()
      .references(() => feishuSyncQueue.id),
    operation: text("operation").notNull(),
    request: text("request").notNull(),
    response: text("response"),
    status: text("status").notNull(),
    error: text("error"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("feishu_sync_execution_logs_queue_created_idx").on(
      table.queueId,
      table.createdAt,
    ),
  ],
);

export const creatorFollowupTasks = sqliteTable(
  "creator_followup_tasks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creatorProfiles.id),
    project: text("project").notNull(),
    taskType: text("task_type").notNull(),
    priority: text("priority").notNull(),
    status: text("status").notNull().default("PENDING"),
    title: text("title").notNull(),
    description: text("description").notNull(),
    sourceEmailId: text("source_email_id"),
    dueAt: integer("due_at").notNull(),
    createdAt: integer("created_at").notNull(),
    completedAt: integer("completed_at"),
  },
  (table) => [
    check(
      "creator_followup_tasks_status_check",
      sql`${table.status} IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')`,
    ),
    check(
      "creator_followup_tasks_priority_check",
      sql`${table.priority} IN ('BLOCKING', 'HIGH', 'MEDIUM', 'LOW')`,
    ),
    uniqueIndex("creator_followup_tasks_open_unique")
      .on(table.creatorId, table.project, table.taskType)
      .where(sql`${table.status} IN ('PENDING', 'IN_PROGRESS')`),
    index("creator_followup_tasks_status_due_idx").on(
      table.status,
      table.dueAt,
    ),
  ],
);

export const creatorEmailDrafts = sqliteTable(
  "creator_email_drafts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creatorProfiles.id),
    project: text("project").notNull(),
    sourceTaskId: integer("source_task_id")
      .notNull()
      .references(() => creatorFollowupTasks.id),
    feishuThreadId: text("feishu_thread_id").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull().default("DRAFT"),
    aiReason: text("ai_reason").notNull(),
    createdAt: integer("created_at").notNull(),
    reviewedAt: integer("reviewed_at"),
    reviewedBy: text("reviewed_by"),
    sentAt: integer("sent_at"),
  },
  (table) => [
    check(
      "creator_email_drafts_status_check",
      sql`${table.status} IN ('DRAFT', 'APPROVED', 'REJECTED', 'SENT', 'FAILED')`,
    ),
    uniqueIndex("creator_email_drafts_active_task_unique")
      .on(table.sourceTaskId)
      .where(sql`${table.status} IN ('DRAFT', 'APPROVED')`),
    index("creator_email_drafts_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);

export const feishuMailSendQueue = sqliteTable(
  "feishu_mail_send_queue",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    draftId: integer("draft_id").notNull().references(() => creatorEmailDrafts.id),
    creatorId: text("creator_id").notNull().references(() => creatorProfiles.id),
    feishuThreadId: text("feishu_thread_id").notNull(),
    recipientEmail: text("recipient_email").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull().default("PENDING"),
    approvedAt: integer("approved_at"),
    approvedBy: text("approved_by"),
    sentAt: integer("sent_at"),
    messageId: text("message_id"),
    errorMessage: text("error_message"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    check("feishu_mail_send_queue_status_check", sql`${table.status} IN ('PENDING', 'APPROVED', 'SENDING', 'SENT', 'FAILED', 'REJECTED')`),
    uniqueIndex("feishu_mail_send_queue_active_draft_unique")
      .on(table.draftId)
      .where(sql`${table.status} IN ('PENDING', 'APPROVED', 'SENDING')`),
    index("feishu_mail_send_queue_status_created_idx").on(table.status, table.createdAt),
  ],
);

export const feishuMailSendLogs = sqliteTable(
  "feishu_mail_send_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    queueId: integer("queue_id").notNull().references(() => feishuMailSendQueue.id),
    requestSnapshot: text("request_snapshot").notNull(),
    responseSnapshot: text("response_snapshot"),
    status: text("status").notNull(),
    messageId: text("message_id"),
    error: text("error"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("feishu_mail_send_logs_queue_created_idx").on(table.queueId, table.createdAt)],
);
