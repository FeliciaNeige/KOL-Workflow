export type DraftRuleInput = {
  taskType: string;
  creatorName: string | null;
  latestDirection: string;
};

export type DraftRuleResult = {
  opening: string;
  action: string;
  ruleReason: string;
};

export function draftRuleForTask(input: DraftRuleInput): DraftRuleResult {
  const opening =
    input.latestDirection === "inbound"
      ? "Thank you for your latest message."
      : "I wanted to follow up on my last email.";
  switch (input.taskType) {
    case "REVIEW_DRAFT":
      return {
        opening,
        action:
          "Thank you for sharing your draft. Our team is reviewing it and will follow up once the review is complete.",
        ruleReason: "Draft review acknowledgement without promising a review date.",
      };
    case "CONFIRM_ADDRESS":
      return {
        opening,
        action:
          "To help us proceed, could you confirm the best shipping address?",
        ruleReason: "Requests missing delivery details without claiming shipment status.",
      };
    case "FOLLOW_UP_SHIPMENT":
      return {
        opening,
        action:
          "Could you let us know the current status of the shipment discussed in this thread?",
        ruleReason: "Requests a logistics update without inventing tracking information.",
      };
    case "FOLLOW_UP_PAYMENT":
      return {
        opening,
        action:
          "I’m following up on the payment discussion in this thread. Could you confirm whether any information is still needed from our side?",
        ruleReason: "Requests a payment update without stating an amount or payment promise.",
      };
    case "CONFIRM_POSTING":
      return {
        opening,
        action:
          "Could you confirm the posting status discussed in this thread when you have a moment?",
        ruleReason: "Requests status without inventing a publication date.",
      };
    case "FOLLOW_UP_CREATOR_REPLY":
    default:
      return {
        opening,
        action:
          "When you have a moment, could you let me know whether you would like to continue the conversation? I’m happy to clarify any open questions.",
        ruleReason: "Low-pressure follow-up that adds an easy response path.",
      };
  }
}

export function assertDraftHasNoUnsupportedClaims(
  subject: string,
  body: string,
): void {
  const content = `${subject}\n${body}`;
  const forbidden = [
    /[$€£]\s*\d/i,
    /\b\d+(?:\.\d+)?\s*(?:usd|eur|gbp)\b/i,
    /\btracking\s*(?:number|#)/i,
    /\bdiscount\s*code\b/i,
    /\bpromo\s*code\b/i,
    /\bguarantee(?:d|s)?\b/i,
    /\bclinically proven\b/i,
    /\bwill arrive\b/i,
    /\bwill be paid\b/i,
    /\bcontract (?:is|has been) (?:signed|approved)\b/i,
  ];
  if (forbidden.some((pattern) => pattern.test(content))) {
    throw new Error("Draft contains an unsupported commercial or logistics claim.");
  }
}
