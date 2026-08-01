import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { getCreatorAnalytics } from "../lib/analytics/analytics-service.ts";
import { countDistribution, fillMetrics, percentage } from "../lib/analytics/analytics-metrics.ts";

class Statement { constructor(owner,sql){this.owner=owner;this.sql=sql;this.values=[]} bind(...values){this.values=values;return this} async first(){return this.owner.database.prepare(this.sql).get(...this.values)??null} async all(){return{results:this.owner.database.prepare(this.sql).all(...this.values)}} }
class AnalyticsDb {
  constructor(){this.database=new DatabaseSync(":memory:");this.queries=[];for(const name of readdirSync(new URL("../drizzle/",import.meta.url)).filter(n=>n.endsWith(".sql")).sort())this.database.exec(readFileSync(new URL(`../drizzle/${name}`,import.meta.url),"utf8").replaceAll("--> statement-breakpoint",""));this.database.exec("PRAGMA foreign_keys=ON")}
  prepare(sql){this.queries.push(sql);if(/email_messages/i.test(sql))throw new Error("Analytics must not read email_messages");return new Statement(this,sql)}
  seed(){this.database.exec(`
    INSERT INTO creator_profiles(id,name,platform,creator_type,source,created_at,updated_at) VALUES
      ('c1','A','Instagram','UGC','instagram',1,1),
      ('c2','B','YouTube','DENTAL','youtube-data-api-v3',1,1),
      ('c3','C','Instagram','UGC','manual',1,1);
    INSERT INTO creator_project_status(creator_id,project,current_status,updated_at) VALUES
      ('c1','Electric Toothbrush','Completed',1),
      ('c2','Electric Toothbrush','Draft Received / Review',1);
    INSERT INTO creator_followup_tasks(creator_id,project,task_type,priority,status,title,description,due_at,created_at) VALUES
      ('c1','Electric Toothbrush','REVIEW_DRAFT','HIGH','COMPLETED','a','a',1,1),
      ('c2','Electric Toothbrush','REVIEW_DRAFT','HIGH','PENDING','b','b',1,1);
    INSERT INTO creator_email_drafts(creator_id,project,source_task_id,feishu_thread_id,subject,body,status,ai_reason,created_at) VALUES
      ('c1','Electric Toothbrush',1,'t1','s','b','APPROVED','r',1),
      ('c2','Electric Toothbrush',2,'t2','s','b','REJECTED','r',1);
    INSERT INTO feishu_mail_send_queue(draft_id,creator_id,feishu_thread_id,recipient_email,subject,body,status,created_at) VALUES
      (1,'c1','t1','a@example.com','s','b','SENT',1),
      (2,'c2','t2','b@example.com','s','b','FAILED',1);
  `)}
}

test("analytics combines existing CRM, project, draft, and send data",async()=>{const db=new AnalyticsDb();db.seed();const result=await getCreatorAnalytics(db);assert.deepEqual(result.creatorTypePerformance,[{type:"UGC",totalCreators:2,activeProjects:1,completedProjects:1,completionRate:100},{type:"DENTAL",totalCreators:1,activeProjects:1,completedProjects:0,completionRate:0}]);assert.deepEqual(result.platformPerformance,[{platform:"Instagram",creatorCount:2,percentage:66.7},{platform:"YouTube",creatorCount:1,percentage:33.3}]);assert.deepEqual(result.collaborationFunnel.map(({status,count})=>[status,count]),[["Completed",1],["Draft Received / Review",1]]);assert.equal(result.discoverySourcePerformance.length,3);assert.deepEqual(result.creatorPerformance,{sentCount:1,replyCount:null,cooperationCount:2,completedCount:1,replyRate:null,note:"Reply metrics are unavailable because Analytics does not read email_messages and no standalone reply-event field exists."});});

test("email performance exposes only requested aggregate statuses",async()=>{const db=new AnalyticsDb();db.seed();const result=await getCreatorAnalytics(db);assert.deepEqual(result.emailPerformance.map(({metric,count})=>[metric,count]),[["DRAFT:DRAFT",0],["DRAFT:APPROVED",1],["DRAFT:REJECTED",1],["SEND:SENT",1],["SEND:FAILED",1]]);});

test("analytics never queries email_messages",async()=>{const db=new AnalyticsDb();db.seed();await getCreatorAnalytics(db);assert.equal(db.queries.some(query=>/email_messages/i.test(query)),false);});

test("metrics calculate zero-safe distributions and rates",()=>{assert.equal(percentage(1,3),33.3);assert.equal(percentage(1,0),0);assert.deepEqual(countDistribution([{label:null,count:2}]),[{label:"UNSPECIFIED",count:2,percentage:100}]);assert.deepEqual(fillMetrics([], ["A"]),[{metric:"A",count:0,percentage:0}]);});
