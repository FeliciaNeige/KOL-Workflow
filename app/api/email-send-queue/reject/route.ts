import { reviewMailSendQueue } from "../../../../lib/feishu-mail-send/send-executor";
import { getMailSendDb, mailSendErrorResponse, numericBodyId, requireMailSendReviewer } from "../_shared";
export async function POST(request: Request) {
  try {
    const reviewer = await requireMailSendReviewer();
    const id = await numericBodyId(request, "queueId");
    await reviewMailSendQueue(getMailSendDb(), id, "REJECTED", reviewer);
    return Response.json({ id, status: "REJECTED" });
  } catch (error) { return mailSendErrorResponse(error); }
}
