import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../../chatgpt-auth";
import { runFollowupScheduler } from "../../../../lib/followup-scheduler/scheduler-service";

export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
  const user = await getChatGPTUser();
  if (!user?.email) return Response.json({ error: "请登录后执行 Follow-up Scheduler。" }, { status: 401 });
  if (!env.DB) return Response.json({ error: "Scheduler 数据库尚未配置。" }, { status: 503 });
  try {
    return Response.json(await runFollowupScheduler(env.DB), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Follow-up Scheduler 执行失败。" }, { status: 500 });
  }
}
