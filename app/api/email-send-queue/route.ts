import { listMailSendQueue } from "../../../lib/feishu-mail-send/send-executor";
import { getMailSendDb, mailSendErrorResponse, requireMailSendReviewer } from "./_shared";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await requireMailSendReviewer();
    return Response.json({ items: await listMailSendQueue(getMailSendDb()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return mailSendErrorResponse(error); }
}
