import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createMailSendQueue, executeMailSendQueue, reviewMailSendQueue } from "../lib/feishu-mail-send/send-executor.ts";

class Statement { constructor(db,sql){this.db=db;this.sql=sql;this.values=[]} bind(...values){this.values=values;return this} async first(){return this.db.prepare(this.sql).get(...this.values)??null} async all(){return{results:this.db.prepare(this.sql).all(...this.values)}} async run(){const r=this.db.prepare(this.sql).run(...this.values);return{meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}}} }
class TestDb {
  constructor(){this.database=new DatabaseSync(":memory:");for(const name of readdirSync(new URL("../drizzle/",import.meta.url)).filter(n=>n.endsWith(".sql")).sort())this.database.exec(readFileSync(new URL(`../drizzle/${name}`,import.meta.url),"utf8").replaceAll("--> statement-breakpoint",""));this.database.exec("PRAGMA foreign_keys=ON");this.database.exec("INSERT INTO creator_profiles(id,name,email,created_at,updated_at) VALUES('c1','Maya','maya@example.com',1,1)")}
  prepare(sql){return new Statement(this.database,sql)} row(sql,...args){return this.database.prepare(sql).get(...args)}
  seed(taskType="FOLLOW_UP_CREATOR_REPLY", taskStatus="PENDING") {const task=this.database.prepare("INSERT INTO creator_followup_tasks(creator_id,project,task_type,priority,status,title,description,due_at,created_at) VALUES('c1','Electric Toothbrush',?,'HIGH',?,'t','d',1,1)").run(taskType,taskStatus);const draft=this.database.prepare("INSERT INTO creator_email_drafts(creator_id,project,source_task_id,feishu_thread_id,subject,body,status,ai_reason,created_at) VALUES('c1','Electric Toothbrush',?,'thread-1','Hello','Body','APPROVED','internal reason',1)").run(task.lastInsertRowid);return{taskId:Number(task.lastInsertRowid),draftId:Number(draft.lastInsertRowid)}}
}
function client(fail=false){const calls=[];return{calls,value:{async sendMail(payload,threadId){calls.push({payload,threadId});if(fail)throw new Error("Feishu unavailable");return{messageId:"msg-1",response:{secret:"not logged"}}}}}}
async function ready(db,draftId){const q=await createMailSendQueue(db,draftId,10);await reviewMailSendQueue(db,q.id,"APPROVED","reviewer@ranvoo.com",20);return q.id}

for (const [taskType, expected] of [["FOLLOW_UP_CREATOR_REPLY","COMPLETED"],["REVIEW_DRAFT","PENDING"],["FOLLOW_UP_PAYMENT","PENDING"]]) {
  test(`${taskType} linkage after successful send`,async()=>{const db=new TestDb();const seeded=db.seed(taskType);const queueId=await ready(db,seeded.draftId);const mock=client();await executeMailSendQueue(db,queueId,mock.value,30);assert.equal(db.row("SELECT status FROM creator_followup_tasks WHERE id=?",seeded.taskId).status,expected);assert.equal(db.row("SELECT status FROM creator_email_drafts WHERE id=?",seeded.draftId).status,"SENT");assert.equal(db.row("SELECT status,message_id FROM feishu_mail_send_queue WHERE id=?",queueId).status,"SENT");assert.deepEqual(Object.keys(mock.calls[0].payload).sort(),["body","recipient_email","subject"]);});
}

test("failed send preserves approved draft and task",async()=>{const db=new TestDb();const seeded=db.seed();const queueId=await ready(db,seeded.draftId);await assert.rejects(executeMailSendQueue(db,queueId,client(true).value,30));assert.equal(db.row("SELECT status FROM creator_followup_tasks WHERE id=?",seeded.taskId).status,"PENDING");assert.equal(db.row("SELECT status FROM creator_email_drafts WHERE id=?",seeded.draftId).status,"APPROVED");assert.equal(db.row("SELECT status FROM feishu_mail_send_queue WHERE id=?",queueId).status,"FAILED");});

test("missing source task warns but does not block send",async()=>{const db=new TestDb();const seeded=db.seed();const queueId=await ready(db,seeded.draftId);db.database.exec("PRAGMA foreign_keys=OFF");db.database.prepare("DELETE FROM creator_followup_tasks WHERE id=?").run(seeded.taskId);const result=await executeMailSendQueue(db,queueId,client().value,30);assert.equal(result.warning,"source task not found");assert.match(db.row("SELECT response_snapshot FROM feishu_mail_send_logs WHERE queue_id=?",queueId).response_snapshot,/source task not found/);});

test("same queue cannot execute twice",async()=>{const db=new TestDb();const seeded=db.seed();const queueId=await ready(db,seeded.draftId);const mock=client();await executeMailSendQueue(db,queueId,mock.value,30);await assert.rejects(executeMailSendQueue(db,queueId,mock.value,40),/Only APPROVED/);assert.equal(mock.calls.length,1);});

test("queue creation requires approved draft and active queue is unique",async()=>{const db=new TestDb();const seeded=db.seed();await createMailSendQueue(db,seeded.draftId,10);await assert.rejects(createMailSendQueue(db,seeded.draftId,11),/active send queue/);assert.equal(db.row("SELECT COUNT(*) count FROM feishu_mail_send_queue").count,1);});
