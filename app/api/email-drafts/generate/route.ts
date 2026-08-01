import { generateDraftForTask } from "../../../../lib/feishu-mail-draft/draft-agent";
import {
  draftIdRequest,
  emailDraftErrorResponse,
  getEmailDraftDb,
  requireDraftReviewer,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    await requireDraftReviewer();
    const taskId = await draftIdRequest(request, "taskId");
    const draft = await generateDraftForTask(getEmailDraftDb(), taskId);
    return Response.json(
      { draft },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return emailDraftErrorResponse(error);
  }
}
