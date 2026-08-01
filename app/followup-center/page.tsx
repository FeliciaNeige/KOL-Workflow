"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./followup-center.module.css";

type FollowupTask = {
  id: number;
  creator_id: string;
  creator_name: string | null;
  creator_email: string | null;
  project: string;
  task_type: string;
  priority: "BLOCKING" | "HIGH" | "MEDIUM" | "LOW";
  status: "PENDING";
  title: string;
  description: string;
  source_email_id: string | null;
  due_at: number;
  created_at: number;
};

const priorityLabels = {
  BLOCKING: "阻塞",
  HIGH: "高",
  MEDIUM: "中",
  LOW: "低",
} as const;

export default function FollowupCenterPage() {
  const [tasks, setTasks] = useState<FollowupTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [completingId, setCompletingId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/followup-tasks", { cache: "no-store" });
      const body = (await response.json()) as {
        items?: FollowupTask[];
        error?: string;
      };
      if (!response.ok) throw new Error(body.error || "跟进任务读取失败。");
      setTasks(body.items ?? []);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "跟进任务读取失败。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  async function complete(taskId: number) {
    if (completingId !== null) return;
    setCompletingId(taskId);
    setNotice("");
    try {
      const response = await fetch("/api/followup-tasks/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || "任务完成失败。");
      setTasks((current) => current.filter((task) => task.id !== taskId));
      setNotice("跟进任务已完成。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "任务完成失败。");
    } finally {
      setCompletingId(null);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <a href="/" className={styles.back}>← 返回 Creator Ops</a>
          <p className={styles.eyebrow}>CREATOR FOLLOW-UP CENTER</p>
          <h1>达人合作跟进中心</h1>
          <p>根据邮件分析结果整理待办，由运营人员逐项完成。</p>
        </div>
        <div className={styles.count}>
          <strong>{tasks.length}</strong>
          <span>待处理任务</span>
        </div>
      </header>

      {notice && <div className={styles.notice} role="status">{notice}</div>}

      <section className={styles.taskList} aria-label="待处理跟进任务">
        {loading && <div className={styles.empty}>正在读取跟进任务…</div>}
        {!loading && tasks.length === 0 && (
          <div className={styles.empty}>
            <strong>当前没有待处理任务</strong>
            <span>Email Agent 发现需要行动的合作后，会自动生成任务。</span>
          </div>
        )}
        {tasks.map((task) => (
          <article key={task.id} className={styles.task}>
            <div className={styles.taskTop}>
              <span className={`${styles.priority} ${styles[task.priority.toLowerCase()]}`}>
                {priorityLabels[task.priority]}
              </span>
              <span className={styles.status}>{task.status}</span>
            </div>
            <h2>{task.title}</h2>
            <p className={styles.creator}>
              {task.creator_name || task.creator_id}
              {task.creator_email ? ` · ${task.creator_email}` : ""}
            </p>
            <dl className={styles.meta}>
              <div><dt>Project</dt><dd>{task.project}</dd></div>
              <div><dt>Task Type</dt><dd>{task.task_type}</dd></div>
              <div><dt>Due Date</dt><dd>{formatDate(task.due_at)}</dd></div>
            </dl>
            <p className={styles.description}>{task.description}</p>
            <button
              disabled={completingId !== null}
              onClick={() => void complete(task.id)}
            >
              {completingId === task.id ? "处理中…" : "完成任务"}
            </button>
          </article>
        ))}
      </section>
      <p className={styles.safety}>完成任务不会发送邮件，也不会更新飞书或 Creator 合作状态。</p>
    </main>
  );
}

function formatDate(value: number): string {
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
  }).format(new Date(value));
}
