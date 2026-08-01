import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { runFollowupScheduler } from "../lib/followup-scheduler/scheduler-service.ts";
import { isSchedulerRuleDue, schedulerRuleForStatus } from "../lib/followup-scheduler/scheduler-rules.ts";

const DAY = 24 * 60 * 60 * 1000;
class Statement { constructor(db,sql){this.db=db;this.sql=sql;this.values=[]} bind(...values){this.values=values;return this} async first(){return this.db.prepare(this.sql).get(...this.values)??null} async all(){return{results:this.db.prepare(this.sql).all(...this.values)}} async run(){const r=this.db.prepare(this.sql).run(...this.values);return{meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}}} }
class SchedulerDb {
  constructor(){this.database=new DatabaseSync(":memory:");for(const name of readdirSync(new URL("../drizzle/",import.meta.url)).filter(n=>n.endsWith(".sql")).sort())this.database.exec(readFileSync(new URL(`../drizzle/${name}`,import.meta.url),"utf8").replaceAll("--> statement-breakpoint",""));this.database.exec("PRAGMA foreign_keys=ON")}
  prepare(sql){return new Statement(this.database,sql)}
  addStatus(id,status,updatedAt){this.database.prepare("INSERT INTO creator_profiles(id,name,created_at,updated_at) VALUES(?,?,1,1)").run(id,id);this.database.prepare("INSERT INTO creator_project_status(creator_id,project,current_status,updated_at) VALUES(?,'Electric Toothbrush',?,?)").run(id,status,updatedAt)}
  tasks(){return this.database.prepare("SELECT creator_id,task_type,priority,status,title,source_email_id FROM creator_followup_tasks ORDER BY creator_id").all().map(row=>({...row}))}
}

test("scheduler creates all four task types from existing project statuses",async()=>{const db=new SchedulerDb();const now=20*DAY;db.addStatus("c1","Awaiting Creator Reply",now-3*DAY);db.addStatus("c2","Draft Received / Review",now-DAY);db.addStatus("c3","Payment Pending",now-4*DAY);db.addStatus("c4","Address Pending",now-2*DAY);const result=await runFollowupScheduler(db,now);assert.deepEqual(result,{created:4,skipped:0,errors:0});assert.deepEqual(db.tasks().map(row=>[row.creator_id,row.task_type,row.priority]),[["c1","FOLLOW_UP_CREATOR_REPLY","MEDIUM"],["c2","REVIEW_DRAFT","HIGH"],["c3","FOLLOW_UP_PAYMENT","HIGH"],["c4","CONFIRM_ADDRESS","MEDIUM"]]);assert.equal(db.tasks().every(row=>row.source_email_id===null),true);});

test("scheduler skips statuses before their time threshold",async()=>{const db=new SchedulerDb();const now=20*DAY;db.addStatus("c1","Awaiting Creator Reply",now-3*DAY+1);db.addStatus("c2","Address Pending",now-2*DAY+1);assert.deepEqual(await runFollowupScheduler(db,now),{created:0,skipped:2,errors:0});});

test("existing open task is reused by database uniqueness protection",async()=>{const db=new SchedulerDb();const now=20*DAY;db.addStatus("c1","Payment Pending",now-4*DAY);await runFollowupScheduler(db,now);assert.deepEqual(await runFollowupScheduler(db,now+1),{created:0,skipped:1,errors:0});assert.equal(db.tasks().length,1);});

test("completed draft review after current status suppresses reminder",async()=>{const db=new SchedulerDb();const now=20*DAY;db.addStatus("c1","Draft Received / Review",now-2*DAY);db.database.prepare("INSERT INTO creator_followup_tasks(creator_id,project,task_type,priority,status,title,description,due_at,created_at,completed_at) VALUES('c1','Electric Toothbrush','REVIEW_DRAFT','HIGH','COMPLETED','old','old',1,1,?)").run(now-DAY);assert.deepEqual(await runFollowupScheduler(db,now),{created:0,skipped:1,errors:0});});

test("scheduler rules use existing status timestamps only",()=>{const rule=schedulerRuleForStatus("Awaiting Creator Reply");assert.ok(rule);assert.equal(isSchedulerRuleDue(rule,10*DAY,null,13*DAY),true);assert.equal(schedulerRuleForStatus("Published"),null);});

test("scheduler does not modify project status or status history",async()=>{const db=new SchedulerDb();const now=20*DAY;db.addStatus("c1","Address Pending",now-3*DAY);const before=db.database.prepare("SELECT * FROM creator_project_status").get();await runFollowupScheduler(db,now);assert.deepEqual({...db.database.prepare("SELECT * FROM creator_project_status").get()},{...before});assert.equal(db.database.prepare("SELECT COUNT(*) count FROM creator_status_history").get().count,0);});
