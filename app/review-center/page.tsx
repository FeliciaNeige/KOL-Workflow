"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./review-center.module.css";

type ApprovalType = "STATUS_UPDATE" | "NEW_CREATOR" | "CREATOR_EDIT";

type Approval = {
  id: number;
  type: ApprovalType;
  action: string | null;
  target_id: string;
  project: string;
  before_value: string | null;
  after_value: string | null;
  ai_reason: string | null;
  confidence: string | null;
  status: "pending";
  created_at: number;
  creator_name: string | null;
  creator_email: string | null;
  candidate_name: string | null;
  candidate_email: string | null;
  candidate_country: string | null;
  candidate_platform: string | null;
  candidate_creator_type: string | null;
  candidate_destination: string | null;
  candidate_profile_url: string | null;
  candidate_source: string | null;
  candidate_ai_score: number | null;
  candidate_ai_reason: string | null;
  candidate_discovery_task_id: number | null;
};

const typeLabels: Record<ApprovalType, string> = {
  STATUS_UPDATE: "状态更新",
  NEW_CREATOR: "Creator Discovery",
  CREATOR_EDIT: "Creator 编辑",
};

export default function ReviewCenterPage() {
  const [items, setItems] = useState<Approval[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [filter, setFilter] = useState<"ALL" | ApprovalType>("ALL");
  const [reviewNote, setReviewNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/review/pending", {
        cache: "no-store",
      });
      const body = (await response.json()) as {
        items?: Approval[];
        error?: string;
      };
      if (!response.ok) throw new Error(body.error || "审批列表读取失败。");
      const nextItems = body.items ?? [];
      setItems(nextItems);
      setSelectedId((current) =>
        current && nextItems.some((item) => item.id === current)
          ? current
          : nextItems[0]?.id ?? null,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "审批列表读取失败。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  const visible = useMemo(
    () =>
      filter === "ALL" ? items : items.filter((item) => item.type === filter),
    [filter, items],
  );
  const selected =
    items.find((item) => item.id === selectedId) ?? visible[0] ?? null;

  async function review(action: "approve" | "reject") {
    if (!selected || submitting) return;
    setSubmitting(true);
    setNotice("");
    try {
      const response = await fetch(`/api/review/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvalId: selected.id,
          reviewNote: reviewNote.trim() || null,
        }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || "审核操作失败。");
      setItems((current) => current.filter((item) => item.id !== selected.id));
      setSelectedId(null);
      setReviewNote("");
      setNotice(action === "approve" ? "审批已通过。" : "审批已拒绝。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "审核操作失败。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <a href="/" className={styles.back}>← 返回 Creator Ops</a>
          <p className={styles.eyebrow}>HUMAN APPROVAL CENTER</p>
          <h1>人工审核中心</h1>
          <p>所有 AI 建议在这里由人工确认后，才会写入 Creator CRM。</p>
        </div>
        <div className={styles.pendingCount}>
          <strong>{items.length}</strong>
          <span>待审核</span>
        </div>
      </header>

      {notice && <div className={styles.notice} role="status">{notice}</div>}

      <nav className={styles.filters} aria-label="审批类型筛选">
        {[
          ["ALL", "全部"],
          ["STATUS_UPDATE", "状态更新"],
          ["NEW_CREATOR", "Creator Discovery"],
          ["CREATOR_EDIT", "Creator 编辑"],
        ].map(([value, label]) => (
          <button
            key={value}
            className={filter === value ? styles.activeFilter : ""}
            onClick={() => setFilter(value as "ALL" | ApprovalType)}
          >
            {label}
          </button>
        ))}
      </nav>

      <section className={styles.workspace}>
        <div className={styles.queue}>
          {loading && <div className={styles.empty}>正在读取待审核事项…</div>}
          {!loading && visible.length === 0 && (
            <div className={styles.empty}>
              <strong>当前没有待审核事项</strong>
              <span>新的 AI 建议会自动进入这里。</span>
            </div>
          )}
          {visible.map((item) => (
            <button
              key={item.id}
              className={`${styles.card} ${selected?.id === item.id ? styles.selected : ""}`}
              onClick={() => {
                setSelectedId(item.id);
                setReviewNote("");
              }}
            >
              <span className={styles.type}>{typeLabels[item.type] ?? item.type}</span>
              <strong>{displayName(item)}</strong>
              <small>{item.project}</small>
              <time>{formatDate(item.created_at)}</time>
            </button>
          ))}
        </div>

        <article className={styles.detail}>
          {!selected ? (
            <div className={styles.empty}>选择一条审批查看详情。</div>
          ) : (
            <>
              <div className={styles.detailHead}>
                <div>
                  <span className={styles.type}>{typeLabels[selected.type]}</span>
                  <h2>{displayName(selected)}</h2>
                  <p>{selected.candidate_email || selected.creator_email || selected.target_id}</p>
                </div>
                <span className={styles.confidence}>置信度 {selected.confidence || "未提供"}</span>
              </div>

              <dl className={styles.meta}>
                <div><dt>项目</dt><dd>{selected.project}</dd></div>
                <div><dt>操作</dt><dd>{selected.action || "未指定"}</dd></div>
                <div><dt>审批编号</dt><dd>#{selected.id}</dd></div>
              </dl>

              {isDiscoveryApproval(selected) && (
                <section className={styles.discoveryBlock}>
                  <h3>Creator Discovery 候选信息</h3>
                  <dl className={styles.discoveryGrid}>
                    <div><dt>姓名</dt><dd>{selected.candidate_name || "—"}</dd></div>
                    <div><dt>国家</dt><dd>{selected.candidate_country || "—"}</dd></div>
                    <div><dt>平台</dt><dd>{selected.candidate_platform || "—"}</dd></div>
                    <div><dt>Creator 类型</dt><dd>{selected.candidate_creator_type || "—"}</dd></div>
                    <div><dt>业务归属</dt><dd>{selected.candidate_destination || "—"}</dd></div>
                    <div><dt>邮箱</dt><dd>{selected.candidate_email || "未找到"}</dd></div>
                    <div><dt>AI Score</dt><dd>{selected.candidate_ai_score ?? "—"}</dd></div>
                    <div className={styles.wideField}><dt>Profile URL</dt><dd>{selected.candidate_profile_url || "—"}</dd></div>
                    <div><dt>来源</dt><dd>{selected.candidate_source || "—"}</dd></div>
                    <div><dt>Discovery Task</dt><dd>#{selected.candidate_discovery_task_id ?? "—"}</dd></div>
                  </dl>
                </section>
              )}

              <section className={styles.changeBlock}>
                <h3>变更内容</h3>
                <div className={styles.comparison}>
                  <div><span>变更前</span><pre>{prettyValue(selected.before_value)}</pre></div>
                  <div><span>变更后</span><pre>{prettyValue(selected.after_value)}</pre></div>
                </div>
              </section>

              <section className={styles.reason}>
                <h3>AI 判断依据</h3>
                <p>{selected.candidate_ai_reason || selected.ai_reason || "未提供判断依据。"}</p>
              </section>

              <label className={styles.note}>
                审核备注
                <textarea
                  value={reviewNote}
                  onChange={(event) => setReviewNote(event.target.value)}
                  placeholder="可填写通过说明或拒绝原因"
                />
              </label>

              <div className={styles.actions}>
                <button
                  className={styles.reject}
                  disabled={submitting}
                  onClick={() => void review("reject")}
                >
                  拒绝
                </button>
                <button
                  className={styles.approve}
                  disabled={submitting}
                  onClick={() => void review("approve")}
                >
                  {submitting ? "处理中…" : "批准并写入 CRM"}
                </button>
              </div>
              <p className={styles.safety}>审核操作不会发送邮件，也不会更新飞书。</p>
            </>
          )}
        </article>
      </section>
    </main>
  );
}

function prettyValue(value: string | null): string {
  if (!value) return "—";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function creatorNameFromValue(item: Approval): string | null {
  if (item.type !== "NEW_CREATOR" || !item.after_value) return null;
  try {
    const value = JSON.parse(item.after_value) as { name?: unknown };
    return typeof value.name === "string" ? value.name : null;
  } catch {
    return null;
  }
}

function isDiscoveryApproval(item: Approval): boolean {
  return item.type === "NEW_CREATOR" && item.action === "ADD_CREATOR";
}

function displayName(item: Approval): string {
  return (
    item.candidate_name ||
    item.creator_name ||
    creatorNameFromValue(item) ||
    item.target_id
  );
}

function formatDate(value: number): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
