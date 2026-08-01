"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./draft-review.module.css";

type EmailDraft = {
  id: number;
  creator_id: string;
  creator_name: string | null;
  creator_email: string | null;
  project: string;
  source_task_id: number;
  task_type: string;
  feishu_thread_id: string;
  subject: string;
  body: string;
  status: "DRAFT";
  ai_reason: string;
  created_at: number;
};

export default function DraftReviewPage() {
  const [drafts, setDrafts] = useState<EmailDraft[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");

  const loadDrafts = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/email-drafts", { cache: "no-store" });
      const body = (await response.json()) as { items?: EmailDraft[]; error?: string };
      if (!response.ok) throw new Error(body.error || "邮件草稿读取失败。");
      const next = body.items ?? [];
      setDrafts(next);
      setSelectedId((current) =>
        current && next.some((draft) => draft.id === current)
          ? current
          : next[0]?.id ?? null,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "邮件草稿读取失败。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  const selected = drafts.find((draft) => draft.id === selectedId) ?? drafts[0] ?? null;

  async function review(action: "approve" | "reject") {
    if (!selected || submitting) return;
    setSubmitting(true);
    setNotice("");
    try {
      const response = await fetch(`/api/email-drafts/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId: selected.id }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || "草稿审核失败。");
      setDrafts((current) => current.filter((draft) => draft.id !== selected.id));
      setSelectedId(null);
      setNotice(action === "approve" ? "草稿已批准，但尚未发送。" : "草稿已拒绝。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "草稿审核失败。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <a href="/" className={styles.back}>← 返回 Creator Ops</a>
          <p className={styles.eyebrow}>FEISHU MAIL DRAFT REVIEW</p>
          <h1>飞书邮件草稿审核</h1>
          <p>审核基于 Feishu Mail thread 生成的英文合作邮件草稿。</p>
        </div>
        <div className={styles.count}><strong>{drafts.length}</strong><span>待审核草稿</span></div>
      </header>

      {notice && <div className={styles.notice} role="status">{notice}</div>}

      <section className={styles.workspace}>
        <div className={styles.queue}>
          {loading && <div className={styles.empty}>正在读取邮件草稿…</div>}
          {!loading && drafts.length === 0 && (
            <div className={styles.empty}><strong>当前没有待审核草稿</strong></div>
          )}
          {drafts.map((draft) => (
            <button
              key={draft.id}
              className={`${styles.card} ${selected?.id === draft.id ? styles.selected : ""}`}
              onClick={() => setSelectedId(draft.id)}
            >
              <span>DRAFT</span>
              <strong>{draft.creator_name || draft.creator_id}</strong>
              <small>{draft.subject}</small>
            </button>
          ))}
        </div>

        <article className={styles.detail}>
          {!selected ? (
            <div className={styles.empty}>选择一封草稿查看内容。</div>
          ) : (
            <>
              <div className={styles.meta}>
                <div><span>Creator</span><strong>{selected.creator_name || selected.creator_id}</strong></div>
                <div><span>Project</span><strong>{selected.project}</strong></div>
                <div><span>Task Type</span><strong>{selected.task_type}</strong></div>
                <div><span>Feishu Thread</span><strong>{selected.feishu_thread_id}</strong></div>
              </div>
              <section className={styles.mail}>
                <p className={styles.subject}><span>Subject</span>{selected.subject}</p>
                <pre>{selected.body}</pre>
              </section>
              <section className={styles.reason}>
                <h2>生成依据</h2>
                <p>{selected.ai_reason}</p>
              </section>
              <div className={styles.actions}>
                <button className={styles.reject} disabled={submitting} onClick={() => void review("reject")}>Reject</button>
                <button className={styles.approve} disabled={submitting} onClick={() => void review("approve")}>
                  {submitting ? "处理中…" : "Approve Draft"}
                </button>
              </div>
              <p className={styles.safety}>Approve 只更新审核状态，不会发送飞书邮件。</p>
            </>
          )}
        </article>
      </section>
    </main>
  );
}
