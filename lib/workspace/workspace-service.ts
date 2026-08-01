export type WorkspaceTask = { id:number; creatorName:string|null; project:string; priority:"BLOCKING"|"HIGH"; title:string; dueAt:number };
export type WorkspaceData = {
  overview: { pendingFollowupTasks:number; pendingCreatorApprovals:number; pendingDraftReviews:number; pendingEmailSends:number; pendingFeishuSync:number };
  priorityTasks: WorkspaceTask[];
  systemStatus: { emailSync: { status:string; lastSyncedAt:number|null }; scheduler: { status:"Unavailable" } };
  generatedAt:number;
};
export type WorkspaceDatabase = { prepare(sql:string):{bind(...values:unknown[]):{first<T>():Promise<T|null>;all<T>():Promise<{results?:T[]}>}} };

async function count(db:WorkspaceDatabase,sql:string){return Number((await db.prepare(sql).bind().first<{count:number}>())?.count??0);}
export async function getWorkspaceData(db:WorkspaceDatabase,now=Date.now()):Promise<WorkspaceData>{
  const [pendingFollowupTasks,pendingCreatorApprovals,pendingDraftReviews,pendingEmailSends,pendingFeishuSync,tasks,emailSync]=await Promise.all([
    count(db,"SELECT COUNT(*) AS count FROM creator_followup_tasks WHERE status IN ('PENDING','IN_PROGRESS')"),
    count(db,"SELECT COUNT(*) AS count FROM approval_queue WHERE LOWER(status)='pending'"),
    count(db,"SELECT COUNT(*) AS count FROM creator_email_drafts WHERE status='DRAFT'"),
    count(db,"SELECT COUNT(*) AS count FROM feishu_mail_send_queue WHERE status='PENDING'"),
    count(db,"SELECT COUNT(*) AS count FROM feishu_sync_queue WHERE status='PENDING'"),
    db.prepare(`SELECT task.id,profile.name AS creator_name,task.project,task.priority,task.title,task.due_at FROM creator_followup_tasks task JOIN creator_profiles profile ON profile.id=task.creator_id WHERE task.status IN ('PENDING','IN_PROGRESS') AND task.priority IN ('BLOCKING','HIGH') ORDER BY CASE task.priority WHEN 'BLOCKING' THEN 0 ELSE 1 END,task.due_at ASC,task.id ASC LIMIT 8`).bind().all<{id:number;creator_name:string|null;project:string;priority:"BLOCKING"|"HIGH";title:string;due_at:number}>(),
    db.prepare("SELECT status,last_synced_at FROM mail_sync_state ORDER BY COALESCE(last_synced_at,0) DESC LIMIT 1").bind().first<{status:string;last_synced_at:number|null}>(),
  ]);
  return {overview:{pendingFollowupTasks,pendingCreatorApprovals,pendingDraftReviews,pendingEmailSends,pendingFeishuSync},priorityTasks:(tasks.results??[]).map(task=>({id:task.id,creatorName:task.creator_name,project:task.project,priority:task.priority,title:task.title,dueAt:task.due_at})),systemStatus:{emailSync:{status:emailSync?.status??"Unavailable",lastSyncedAt:emailSync?.last_synced_at??null},scheduler:{status:"Unavailable"}},generatedAt:now};
}
