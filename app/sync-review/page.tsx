"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./sync-review.module.css";

type SyncItem = {
  id: number;
  entity_type: string;
  entity_id: string;
  destination: string | null;
  operation: string;
  status: "PENDING";
  created_at: number;
  creator_name: string | null;
  payload: {
    name: string | null;
    email: string | null;
    country: string | null;
  };
};

export default function SyncReviewPage() {
  const [items, setItems] = useState<SyncItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/sync-review/pending", {
        cache: "no-store",
      });
      const body = (await response.json()) as {
        items?: SyncItem[];
        error?: string;
      };
      if (!response.ok) throw new Error(body.error || "同步队列读取失败。");
      const nextItems = body.items ?? [];
      setItems(nextItems);
      setSelectedId((current) =>
        current && nextItems.some((item) => item.id === current)
          ? current
          : nextItems[0]?.id ?? null,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "同步队列读取失败。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const selected =
    items.find((item) => item.id === selectedId) ?? items[0] ?? null;

  async function review(action: "approve" | "reject") {
    if (!selected || submitting) return;
    setSubmitting(true);
    setNotice("");
    try {
      const response = await fetch(`/api/sync-review/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queueId: selected.id }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || "同步审核失败。");
      setItems((current) => current.filter((item) => item.id !== selected.id));
      setSelectedId(null);
      setNotice(
        action === "approve"
          ? "同步申请已批准，等待后续执行。"
          : "同步申请已拒绝。",
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "同步审核失败。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <a href="/" className={styles.back}>← 返回 Creator Ops</a>
          <p className={styles.eyebrow}>FEISHU SYNC REVIEW</p>
          <h1>飞书同步审核中心</h1>
          <p>逐条确认即将进入同步执行阶段的 Creator 数据。</p>
        </div>
        <div className={styles.pendingCount}>
          <strong>{items.length}</strong>
          <span>待审核同步</span>
        </div>
      </header>

      {notice && <div className={styles.notice} role="status">{notice}</div>}

      <section className={styles.workspace}>
        <div className={styles.queue} aria-label="待审核同步队列">
          {loading && <div className={styles.empty}>正在读取同步队列…</div>}
          {!loading && items.length === 0 && (
            <div className={styles.empty}>
              <strong>当前没有待审核同步</strong>
              <span>新建 Creator 后会自动进入这里。</span>
            </div>
          )}
          {items.map((item) => (
            <button
              key={item.id}
              className={`${styles.card} ${selected?.id === item.id ? styles.selected : ""}`}
              onClick={() => setSelectedId(item.id)}
            >
              <span className={styles.type}>{item.operation}</span>
              <strong>{item.creator_name || "未命名 Creator"}</strong>
              <small>{item.destination || "未指定归属"}</small>
              <time>{formatDate(item.created_at)}</time>
            </button>
          ))}
        </div>

        <article className={styles.detail}>
          {!selected ? (
            <div className={styles.empty}>选择一条同步申请查看详情。</div>
          ) : (
            <>
              <div className={styles.detailHead}>
                <div>
                  <span className={styles.type}>PENDING</span>
                  <h2>{selected.creator_name || "未命名 Creator"}</h2>
                  <p>{selected.entity_type} · {selected.entity_id}</p>
                </div>
                <span className={styles.destination}>
                  {selected.destination || "未指定归属"}
                </span>
              </div>

              <dl className={styles.meta}>
                <div><dt>操作</dt><dd>{selected.operation}</dd></div>
                <div><dt>队列编号</dt><dd>#{selected.id}</dd></div>
                <div><dt>创建时间</dt><dd>{formatDate(selected.created_at)}</dd></div>
              </dl>

              <section className={styles.payload}>
                <h3>允许同步的 Payload</h3>
                <dl>
                  <div><dt>Name</dt><dd>{selected.payload.name || "—"}</dd></div>
                  <div><dt>Email</dt><dd>{selected.payload.email || "—"}</dd></div>
                  <div><dt>Country</dt><dd>{selected.payload.country || "—"}</dd></div>
                </dl>
              </section>

              <div className={styles.actions}>
                <button
                  className={styles.reject}
                  disabled={submitting}
                  onClick={() => void review("reject")}
                >
                  Reject Sync
                </button>
                <button
                  className={styles.approve}
                  disabled={submitting}
                  onClick={() => void review("approve")}
                >
                  {submitting ? "处理中…" : "Approve Sync"}
                </button>
              </div>
              <p className={styles.safety}>
                批准仅将状态更新为 APPROVED，不会调用飞书 API。
              </p>
            </>
          )}
        </article>
      </section>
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
