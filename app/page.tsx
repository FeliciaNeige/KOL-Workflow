"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceNav } from "../components/workspace-nav";
import type { WorkspaceData } from "../lib/workspace/workspace-service";
import styles from "./workspace.module.css";

type FeishuStatus = { configured: boolean; connected: boolean };

const actions = [
  ["Go Follow-up Center", "/followup-center", "Work the most urgent operational tasks"],
  ["Go Review Center", "/review-center", "Review AI status and Creator proposals"],
  ["Go Draft Review", "/draft-review", "Approve or reject prepared mail drafts"],
  ["Go Send Review", "/send-review", "Apply the independent send approval gate"],
  ["Go Sync Review", "/sync-review", "Review pending Bitable synchronization"],
] as const;

export default function WorkspaceHome() {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [feishu, setFeishu] = useState<FeishuStatus | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      fetch("/api/workspace", { cache: "no-store", signal: controller.signal }),
      fetch("/api/auth/feishu/status", { cache: "no-store", signal: controller.signal }),
    ]).then(async ([workspaceResponse, feishuResponse]) => {
      const workspace = await workspaceResponse.json() as WorkspaceData & { error?: string };
      if (!workspaceResponse.ok) throw new Error(workspace.error || "Workspace 数据读取失败。");
      setData(workspace);
      if (feishuResponse.ok) setFeishu(await feishuResponse.json() as FeishuStatus);
    }).catch((reason) => { if (reason.name !== "AbortError") setError(reason.message); });
    return () => controller.abort();
  }, []);

  return <main className={styles.page}>
    <WorkspaceNav current="Home" />
    <header className={styles.hero}><div><p>RANVOO · DAILY OPERATIONS</p><h1>Creator Operations Workspace</h1><span>Start with what needs attention today. Every action remains inside its dedicated review center.</span></div><div className={styles.readOnly}>READ-ONLY OVERVIEW</div></header>
    {error && <div className={styles.error}>{error}</div>}
    <section aria-labelledby="today-title"><div className={styles.sectionTitle}><div><p>TODAY</p><h2 id="today-title">Today Overview</h2></div><span>{data ? formatTime(data.generatedAt) : "Loading…"}</span></div>
      <div className={styles.metrics}>{[
        ["Pending Follow-up Tasks", data?.overview.pendingFollowupTasks],
        ["Pending Creator Approvals", data?.overview.pendingCreatorApprovals],
        ["Pending Draft Reviews", data?.overview.pendingDraftReviews],
        ["Pending Email Sends", data?.overview.pendingEmailSends],
        ["Pending Feishu Sync", data?.overview.pendingFeishuSync],
      ].map(([label,value])=><article key={String(label)}><span>{label}</span><strong>{value ?? "—"}</strong></article>)}</div>
    </section>
    <div className={styles.columns}>
      <section><div className={styles.sectionTitle}><div><p>NEXT STEP</p><h2>Quick Actions</h2></div></div><div className={styles.actions}>{actions.map(([label,href,note],index)=><Link key={href} href={href}><i>{String(index+1).padStart(2,"0")}</i><span><strong>{label}</strong><small>{note}</small></span><b>→</b></Link>)}</div></section>
      <section><div className={styles.sectionTitle}><div><p>ATTENTION</p><h2>Priority Tasks</h2></div><Link href="/followup-center">View all</Link></div><div className={styles.tasks}>{!data?<p>Loading priority tasks…</p>:data.priorityTasks.length===0?<div className={styles.empty}><strong>All clear</strong><span>No BLOCKING or HIGH tasks are waiting.</span></div>:data.priorityTasks.map((task)=><article key={task.id}><span data-priority={task.priority}>{task.priority}</span><div><strong>{task.creatorName || "Unnamed Creator"}</strong><p>{task.title}</p><small>{task.project} · Due {formatTime(task.dueAt)}</small></div></article>)}</div></section>
    </div>
    <section className={styles.status}><div className={styles.sectionTitle}><div><p>HEALTH</p><h2>System Status</h2></div></div><div><Status label="Email Sync Status" value={data?.systemStatus.emailSync.status ?? "Unavailable"} detail={data?.systemStatus.emailSync.lastSyncedAt ? `Last sync ${formatTime(data.systemStatus.emailSync.lastSyncedAt)}` : "No verified sync timestamp"}/><Status label="Feishu Connection Status" value={feishu ? (feishu.connected ? "Connected" : feishu.configured ? "Disconnected" : "Unavailable") : "Unavailable"} detail="Read from the existing OAuth session status"/><Status label="Scheduler Status" value="Unavailable" detail="No scheduler run status is currently persisted"/></div></section>
    <footer>This workspace only reads existing operational data. It does not analyze mail, approve changes, sync records, or send messages.</footer>
  </main>;
}

function Status({label,value,detail}:{label:string;value:string;detail:string}) { const healthy=["Connected","idle","success"].includes(value.toLowerCase())||value==="Connected";return <article><i className={healthy?styles.online:""}/><div><strong>{label}</strong><span>{detail}</span></div><b>{value}</b></article>; }
function formatTime(value:number){return new Intl.DateTimeFormat("zh-CN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Shanghai"}).format(new Date(value));}
