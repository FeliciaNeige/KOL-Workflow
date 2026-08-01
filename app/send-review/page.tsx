"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import styles from "./send-review.module.css";

type Item = { id:number; draft_id:number; creator_name:string|null; feishu_thread_id:string; recipient_email:string; subject:string; body:string; status:"PENDING"|"APPROVED"|"SENDING"; created_at:number };

export default function SendReviewPage() {
  const [items,setItems]=useState<Item[]>([]); const [selected,setSelected]=useState<number|null>(null); const [notice,setNotice]=useState(""); const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{ const response=await fetch("/api/email-send-queue",{cache:"no-store"}); const data=await response.json() as {items?:Item[];error?:string}; if(!response.ok) throw new Error(data.error); setItems(data.items??[]); setSelected((value)=>(data.items??[]).some((item)=>item.id===value)?value:(data.items?.[0]?.id??null)); },[]);
  useEffect(()=>{ const timer=setTimeout(()=>void load().catch((error)=>setNotice(error.message)),0); return()=>clearTimeout(timer); },[load]);
  const item=items.find((entry)=>entry.id===selected)??null;
  async function action(name:"approve"|"reject"|"execute") { if(!item||busy)return; setBusy(true);setNotice(""); try { const response=await fetch(`/api/email-send-queue/${name}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({queueId:item.id})}); const data=await response.json() as {error?:string;warning?:string}; if(!response.ok)throw new Error(data.error); setNotice(name==="approve"?"发送已获人工批准，尚未执行。":name==="reject"?"发送已拒绝。":`飞书邮件发送成功。${data.warning?` Warning: ${data.warning}`:""}`); await load(); } catch(error){setNotice(error instanceof Error?error.message:"操作失败");} finally{setBusy(false);} }
  return <main className={styles.page}>
    <header><Link href="/">← 返回 Creator Ops</Link><p className={styles.eyebrow}>FEISHU MAIL SEND REVIEW</p><h1>邮件发送审核中心</h1><p className={styles.warning}>Approve Send will allow sending through Feishu Mail.</p></header>
    {notice&&<div className={styles.notice}>{notice}</div>}
    <section className={styles.layout}><aside>{items.length===0?<p>当前没有待处理发送任务。</p>:items.map((entry)=><button key={entry.id} className={entry.id===item?.id?styles.active:""} onClick={()=>setSelected(entry.id)}><strong>{entry.creator_name||"未命名 Creator"}</strong><span>{entry.recipient_email}</span><small>{entry.status} · #{entry.id}</small></button>)}</aside>
      <article>{!item?<p>选择一条发送任务查看内容。</p>:<><div className={styles.status}>{item.status}</div><h2>{item.creator_name||"未命名 Creator"}</h2><dl><div><dt>Recipient Email</dt><dd>{item.recipient_email}</dd></div><div><dt>Draft ID</dt><dd>#{item.draft_id}</dd></div><div><dt>Thread ID</dt><dd>{item.feishu_thread_id}</dd></div><div><dt>Created Time</dt><dd>{new Date(item.created_at).toLocaleString("zh-CN")}</dd></div></dl><section><h3>{item.subject}</h3><pre>{item.body}</pre></section><div className={styles.actions}>{item.status==="PENDING"&&<><button onClick={()=>void action("reject")} disabled={busy}>Reject Send</button><button onClick={()=>void action("approve")} disabled={busy}>Approve Send</button></>}{item.status==="APPROVED"&&<button className={styles.execute} onClick={()=>void action("execute")} disabled={busy}>Execute Send</button>}{item.status==="SENDING"&&<button disabled>Sending…</button>}</div></>}
      </article></section>
  </main>;
}
