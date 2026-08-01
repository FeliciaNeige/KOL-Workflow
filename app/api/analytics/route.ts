import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { getCreatorAnalytics } from "../../../lib/analytics/analytics-service";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const user = await getChatGPTUser();
  if (!user?.email) return Response.json({ error: "请登录后查看 Creator Analytics。" }, { status: 401 });
  if (!env.DB) return Response.json({ error: "Analytics 数据库尚未配置。" }, { status: 503 });
  try {
    return Response.json(await getCreatorAnalytics(env.DB), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Creator Analytics 数据读取失败。" }, { status: 500 });
  }
}
