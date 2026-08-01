import { getFeishuMailSendClient } from "../../../../lib/feishu-mail-send/send-client";
import { executeMailSendQueue } from "../../../../lib/feishu-mail-send/send-executor";
import { getMailSendDb, mailSendErrorResponse, numericBodyId, requireMailSendReviewer } from "../_shared";
export async function POST(request: Request) {
  try {
    await requireMailSendReviewer();
    const queueId = await numericBodyId(request, "queueId");
    const authenticated = await getFeishuMailSendClient(request);
    const result = await executeMailSendQueue(getMailSendDb(), queueId, authenticated.client);
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (authenticated.setCookie) headers.append("Set-Cookie", authenticated.setCookie);
    return Response.json(result, { headers });
  } catch (error) { return mailSendErrorResponse(error); }
}
