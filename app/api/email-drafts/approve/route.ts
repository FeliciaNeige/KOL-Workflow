import { approveEmailDraft } from "../../../../lib/feishu-mail-draft/draft-agent";
import {
  draftIdRequest,
  emailDraftErrorResponse,
  getEmailDraftDb,
  requireDraftReviewer,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    const [reviewer, draftId] = await Promise.all([
      requireDraftReviewer(),
      draftIdRequest(request),
    ]);
    await approveEmailDraft(getEmailDraftDb(), draftId, reviewer);
    return Response.json(
      { id: draftId, status: "APPROVED" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return emailDraftErrorResponse(error);
  }
}
