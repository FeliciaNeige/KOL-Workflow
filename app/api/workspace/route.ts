import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { getWorkspaceData } from "../../../lib/workspace/workspace-service";
export const dynamic="force-dynamic";
export async function GET(){const user=await getChatGPTUser();if(!user?.email)return Response.json({error:"请登录后查看 Creator Operations Workspace。"},{status:401});if(!env.DB)return Response.json({error:"Workspace 数据库尚未配置。"},{status:503});try{return Response.json(await getWorkspaceData(env.DB),{headers:{"Cache-Control":"no-store"}});}catch{return Response.json({error:"Workspace 数据读取失败。"},{status:500});}}
