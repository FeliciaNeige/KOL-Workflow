import { createMailSendQueue } from "../../../../lib/feishu-mail-send/send-executor";
import { getMailSendDb, mailSendErrorResponse, numericBodyId, requireMailSendReviewer } from "../_shared";
export async function POST(request: Request) {
  try {
    await requireMailSendReviewer();
    const result = await createMailSendQueue(getMailSendDb(), await numericBodyId(request, "draftId"));
    return Response.json(result, { status: 201 });
  } catch (error) { return mailSendErrorResponse(error); }
}
