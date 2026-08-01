import { approveFeishuSync } from "../../../../lib/feishu-sync-queue";
import {
  getSyncReviewDb,
  requireSyncReviewer,
  syncReviewErrorResponse,
  syncReviewRequest,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    const [reviewer, queueId] = await Promise.all([
      requireSyncReviewer(),
      syncReviewRequest(request),
    ]);
    await approveFeishuSync(getSyncReviewDb(), queueId, reviewer);
    return Response.json(
      { id: queueId, status: "APPROVED" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return syncReviewErrorResponse(error);
  }
}
