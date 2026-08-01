import { rejectFeishuSync } from "../../../../lib/feishu-sync-queue";
import {
  getSyncReviewDb,
  requireSyncReviewer,
  syncReviewErrorResponse,
  syncReviewRequest,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    const [, queueId] = await Promise.all([
      requireSyncReviewer(),
      syncReviewRequest(request),
    ]);
    await rejectFeishuSync(getSyncReviewDb(), queueId);
    return Response.json(
      { id: queueId, status: "REJECTED" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return syncReviewErrorResponse(error);
  }
}
