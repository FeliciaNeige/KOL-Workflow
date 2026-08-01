import {
  getSyncReviewDb,
  requireSyncReviewer,
  syncReviewErrorResponse,
} from "../_shared";
import { listPendingFeishuSync } from "../../../../lib/feishu-sync-queue";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    await requireSyncReviewer();
    const items = await listPendingFeishuSync(getSyncReviewDb());
    return Response.json(
      { items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return syncReviewErrorResponse(error);
  }
}
