import { listPendingFollowupTasks } from "../../../lib/followup-task/task-service";
import {
  followupTaskErrorResponse,
  getFollowupTaskDb,
  requireTaskUser,
} from "./_shared";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    await requireTaskUser();
    const items = await listPendingFollowupTasks(getFollowupTaskDb());
    return Response.json(
      { items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return followupTaskErrorResponse(error);
  }
}
