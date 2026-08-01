import {
  assertDraftHasNoUnsupportedClaims,
  draftRuleForTask,
} from "./draft-rules.ts";

export type DraftThreadMessage = {
  messageId: string;
  subject: string;
  direction: string;
};

export type DraftBuildInput = {
  creatorName: string | null;
  taskType: string;
  threadId: string;
  messages: DraftThreadMessage[];
};

export type BuiltEmailDraft = {
  feishuThreadId: string;
  subject: string;
  body: string;
  aiReason: string;
};

export function buildEmailDraft(input: DraftBuildInput): BuiltEmailDraft {
  if (input.messages.length === 0) throw new Error("Feishu Mail thread is empty.");
  const latest = input.messages[input.messages.length - 1];
  const rule = draftRuleForTask({
    taskType: input.taskType,
    creatorName: input.creatorName,
    latestDirection: latest.direction,
  });
  const name = safeFirstName(input.creatorName);
  const subject = replySubject(latest.subject);
  const body = [
    `Hi ${name},`,
    "",
    rule.opening,
    "",
    rule.action,
    "",
    "Best,",
    "Felicia",
  ].join("\n");
  assertDraftHasNoUnsupportedClaims(subject, body);
  return {
    feishuThreadId: input.threadId,
    subject,
    body,
    aiReason: `Used ${input.messages.length} Feishu Mail thread message(s); latest message ${latest.messageId} was ${latest.direction}. ${rule.ruleReason}`,
  };
}

function replySubject(subject: string): string {
  const value = subject.trim() || "RANVOO collaboration";
  return /^re:/i.test(value) ? value : `Re: ${value}`;
}

function safeFirstName(name: string | null): string {
  const first = name?.trim().split(/\s+/)[0];
  return first || "there";
}
