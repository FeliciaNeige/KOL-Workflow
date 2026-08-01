import { completeFollowupTask } from "../../../../lib/followup-task/task-service";
import {
  followupTaskErrorResponse,
  getFollowupTaskDb,
  requireTaskUser,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    await requireTaskUser();
    const body = (await request.json().catch(() => ({}))) as { taskId?: number };
    const taskId = Number(body.taskId);
    await completeFollowupTask(getFollowupTaskDb(), taskId);
    return Response.json(
      { id: taskId, status: "COMPLETED" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return followupTaskErrorResponse(error);
  }
}
