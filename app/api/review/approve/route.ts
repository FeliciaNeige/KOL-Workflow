import { approveApproval } from "../../../../lib/review-approvals";
import {
  getReviewDb,
  requireReviewer,
  reviewErrorResponse,
  reviewRequest,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    const [reviewer, input] = await Promise.all([
      requireReviewer(),
      reviewRequest(request),
    ]);
    const result = await approveApproval(
      getReviewDb(),
      input.approvalId,
      reviewer,
      input.reviewNote,
    );
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return reviewErrorResponse(error);
  }
}
