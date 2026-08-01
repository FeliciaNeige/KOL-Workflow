"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DashboardData, DashboardDistribution } from "../../lib/dashboard/dashboard-types";
import styles from "./dashboard.module.css";

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/dashboard", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json() as DashboardData & { error?: string };
        if (!response.ok) throw new Error(body.error || "Dashboard 数据读取失败。");
        setData(body);
      })
      .catch((reason) => { if (reason.name !== "AbortError") setError(reason.message); });
    return () => controller.abort();
  }, []);

  if (error) return <main className={styles.state}><strong>无法载入 Dashboard</strong><p>{error}</p><Link href="/">返回工作台</Link></main>;
  if (!data) return <main className={styles.state}>正在汇总 Creator Operations 数据…</main>;

  const cards = [
    ["Total Creators", data.overview.totalCreators, "CRM 中的 Creator"],
    ["Active Collaborations", data.overview.activeCollaborations, "已有项目状态记录"],
    ["Pending Tasks", data.overview.pendingTasks, `${data.tasks.today} 项今日到期`],
    ["Pending Approvals", data.overview.pendingApprovals, "AI 建议待审核"],
    ["Pending Sync", data.overview.pendingSync, "飞书同步待审核"],
  ] as const;

  return <main className={styles.page}>
    <header className={styles.header}><div><Link href="/">← Creator Ops</Link><p>OPERATIONS · READ ONLY</p><h1>Creator Operations Dashboard</h1><span>统一查看合作阶段、跟进任务、审核与同步状态。</span></div><time>更新于 {formatTime(data.generatedAt)}</time></header>
    <section className={styles.cards}>{cards.map(([label,value,note])=><article key={label}><span>{label}</span><strong>{value}</strong><small>{note}</small></article>)}</section>
    <section className={styles.grid}>
      <Panel title="Follow-up Tasks" subtitle={`${data.tasks.today} due today`}><PriorityGrid rows={data.tasks.byPriority}/></Panel>
      <Panel title="Collaboration Stages" subtitle="creator_project_status"><Bars rows={data.collaborationStages}/></Panel>
      <Panel title="Creator Types" subtitle="creator_profiles"><Bars rows={data.creatorTypes}/></Panel>
      <Panel title="Destinations" subtitle="final business ownership"><Bars rows={data.destinations}/></Panel>
      <Panel title="Platforms" subtitle="creator_profiles"><Bars rows={data.platforms}/></Panel>
      <Panel title="Email Pipeline" subtitle="draft review → send queue"><div className={styles.split}><div><h3>Drafts</h3><Bars rows={data.emailPerformance.drafts}/></div><div><h3>Send Queue</h3><Bars rows={data.emailPerformance.sends}/></div></div></Panel>
      <Panel title="AI Approval Queue" subtitle={`${data.approvals.pending} pending`}><Bars rows={data.approvals.byType}/></Panel>
      <Panel title="Feishu Sync Status" subtitle="Bitable queue"><Bars rows={data.syncStatus}/></Panel>
    </section>
    <footer>Read-only view · No email analysis, approval, status update, sync, or send action is performed here.</footer>
  </main>;
}

function Panel({title,subtitle,children}:{title:string;subtitle:string;children:React.ReactNode}) { return <article className={styles.panel}><header><div><h2>{title}</h2><p>{subtitle}</p></div></header>{children}</article>; }
function Bars({rows}:{rows:DashboardDistribution[]}) { if(!rows.length)return <p className={styles.empty}>暂无数据</p>;return <div className={styles.bars}>{rows.map((row)=><div key={row.label}><span><b>{pretty(row.label)}</b><em>{row.count} · {row.percentage}%</em></span><i><u style={{width:`${row.percentage}%`}}/></i></div>)}</div>; }
function PriorityGrid({rows}:{rows:DashboardDistribution[]}) { const keys=["BLOCKING","HIGH","MEDIUM","LOW"];return <div className={styles.priorities}>{keys.map(key=>{const row=rows.find(item=>item.label===key);return <div key={key} data-level={key}><span>{pretty(key)}</span><strong>{row?.count??0}</strong><small>{row?.percentage??0}%</small></div>})}</div>; }
function pretty(value:string){return value.toLowerCase().replaceAll("_"," ").replace(/\b\w/g,(letter)=>letter.toUpperCase());}
function formatTime(value:number){return new Intl.DateTimeFormat("zh-CN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Shanghai"}).format(new Date(value));}
