import { listDraftsForReview } from "../../../lib/feishu-mail-draft/draft-agent";
import {
  emailDraftErrorResponse,
  getEmailDraftDb,
  requireDraftReviewer,
} from "./_shared";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    await requireDraftReviewer();
    const items = await listDraftsForReview(getEmailDraftDb());
    return Response.json(
      { items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return emailDraftErrorResponse(error);
  }
}
