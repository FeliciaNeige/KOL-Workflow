export type ApprovedMailPayload = {
  recipient_email: string;
  subject: string;
  body: string;
};

export class MailSendValidationError extends Error {}

export function buildApprovedMailPayload(input: {
  recipientEmail: string;
  subject: string;
  body: string;
}): ApprovedMailPayload {
  const recipient = input.recipientEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    throw new MailSendValidationError("Recipient email is invalid.");
  }
  if (!input.subject.trim() || !input.body.trim()) {
    throw new MailSendValidationError("Subject and body are required.");
  }
  return { recipient_email: recipient, subject: input.subject, body: input.body };
}

export function validateApprovedSnapshot(input: {
  queue: ApprovedMailPayload;
  draftStatus: string;
  draftSubject: string;
  draftBody: string;
  currentRecipientEmail: string | null;
}): ApprovedMailPayload {
  if (input.draftStatus !== "APPROVED") {
    throw new MailSendValidationError("Draft is no longer APPROVED.");
  }
  const current = buildApprovedMailPayload({
    recipientEmail: input.currentRecipientEmail ?? "",
    subject: input.draftSubject,
    body: input.draftBody,
  });
  if (
    current.recipient_email !== input.queue.recipient_email.trim().toLowerCase() ||
    current.subject !== input.queue.subject ||
    current.body !== input.queue.body
  ) {
    throw new MailSendValidationError("Approved mail snapshot has changed.");
  }
  return current;
}
