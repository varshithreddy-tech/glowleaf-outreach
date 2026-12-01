// Every email the system can send. Code fills every ₹ value; the LLM never writes email text.
import { formatINR } from "./fees";

export type EmailKind =
  | "offer"
  | "confirm"
  | "counter"
  | "polite_no"
  | "clarify"
  | "reminder"
  | "answer"
  | "thanks_decline"
  | "close_unclear"
  | "escalation"
  | "late_reply"
  | "summary"
  | "file_error";

/** Kinds that go to the creator (all others go to the manager). */
export const CREATOR_KINDS: EmailKind[] = [
  "offer", "confirm", "counter", "polite_no", "clarify", "reminder", "answer", "thanks_decline", "close_unclear",
];

export interface Ctx {
  invite_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  name: string;
}

export interface Email {
  kind: EmailKind;
  subject: string;
  body: string;
  /** The fee this email states (for the mailer's max-fee guard). */
  fee?: number;
}

const SIGN = "\n\nWarm regards,\nGlowleaf Partnerships";

function firstName(name: string) {
  const f = name.trim().split(/\s+/)[0];
  return f || "there";
}

function briefLines(c: Ctx) {
  return [
    `Campaign: ${c.campaign || "(see invitation)"}`,
    `Deliverables: ${c.deliverables || "(see invitation)"}`,
    `Posting deadline: ${c.post_deadline || "(to be confirmed)"}`,
  ].join("\n");
}

export function offerEmail(c: Ctx, fee: number): Email {
  return {
    kind: "offer",
    fee,
    subject: `[${c.invite_id}] Glowleaf × ${c.name}: ${c.campaign}`,
    body:
      `Hi ${firstName(c.name)},\n\n` +
      `Glowleaf, the Mumbai skincare brand, would love to work with you on our ${c.campaign} campaign.\n\n` +
      `${briefLines(c)}\nFee: ${formatINR(fee)}\n\n` +
      `Reply yes to confirm, or tell us your rate.` +
      SIGN,
  };
}

export function confirmEmail(c: Ctx, fee: number): Email {
  return {
    kind: "confirm",
    fee,
    subject: `[${c.invite_id}] Confirmed: ${formatINR(fee)}`,
    body:
      `Hi ${firstName(c.name)},\n\n` +
      `Thank you — we're confirmed at ${formatINR(fee)} for ${c.campaign}.\n\n` +
      `${briefLines(c)}\nAgreed fee: ${formatINR(fee)}\n\n` +
      `Our brand manager will follow up with the next steps.` +
      SIGN,
  };
}

export function counterEmail(c: Ctx, max: number): Email {
  return {
    kind: "counter",
    fee: max,
    subject: `[${c.invite_id}] Our best offer: ${formatINR(max)}`,
    body:
      `Hi ${firstName(c.name)},\n\n` +
      `Thank you for coming back to us. For ${c.campaign}, the best we can offer is ${formatINR(max)}, ` +
      `and this is our final offer for this campaign.\n\n` +
      `${briefLines(c)}\n\n` +
      `Could you reply yes if ${formatINR(max)} works for you, or no if it doesn't?` +
      SIGN,
  };
}

export function politeNoEmail(c: Ctx, max: number): Email {
  return {
    kind: "polite_no",
    fee: max,
    subject: `[${c.invite_id}] Thank you`,
    body:
      `Hi ${firstName(c.name)},\n\n` +
      `Thank you for considering ${c.campaign}. Unfortunately we can't go above ${formatINR(max)} for this campaign, ` +
      `so we won't be able to work together on this one. We really appreciate your time.` +
      SIGN,
  };
}

export function clarifyEmail(c: Ctx, offer: number): Email {
  return {
    kind: "clarify",
    fee: offer,
    subject: `[${c.invite_id}] Quick check`,
    body:
      `Hi ${firstName(c.name)},\n\n` +
      `Thanks for your reply. Just to be sure: are you happy at ${formatINR(offer)}, or what fee would work for you instead?` +
      SIGN,
  };
}

export function reminderEmail(c: Ctx, offer: number): Email {
  return {
    kind: "reminder",
    fee: offer,
    subject: `[${c.invite_id}] Reminder: ${c.campaign}`,
    body:
      `Hi ${firstName(c.name)},\n\n` +
      `A gentle reminder about ${c.campaign}. Our offer is ${formatINR(offer)} for ${c.deliverables || "the deliverables"}` +
      `${c.post_deadline ? `, posting by ${c.post_deadline}` : ""}.\n\n` +
      `Reply yes to confirm, or tell us your rate.` +
      SIGN,
  };
}

export type QuestionTopic = "deliverables" | "deadline" | "campaign" | "fee" | "other";

export function answerEmail(c: Ctx, offer: number, topics: QuestionTopic[]): Email {
  const parts: string[] = [];
  const t = new Set(topics);
  if (t.has("deadline")) parts.push(`The posting deadline is ${c.post_deadline || "to be confirmed by our brand manager"}.`);
  if (t.has("deliverables")) parts.push(`The deliverables are: ${c.deliverables || "as described in the invitation"}.`);
  if (t.has("campaign")) parts.push(`The campaign is ${c.campaign}.`);
  if (t.has("fee")) parts.push(`The fee we're offering for this campaign is ${formatINR(offer)}.`);
  if (parts.length === 0) parts.push(`Here are the details of the invitation:`);
  return {
    kind: "answer",
    fee: offer,
    subject: `[${c.invite_id}] Re: your question`,
    body:
      `Hi ${firstName(c.name)},\n\n` +
      `${parts.join(" ")}\n\n${briefLines(c)}\nFee: ${formatINR(offer)}\n\n` +
      `Reply yes to confirm at ${formatINR(offer)}, or tell us your rate.` +
      SIGN,
  };
}

export function thanksDeclineEmail(c: Ctx): Email {
  return {
    kind: "thanks_decline",
    subject: `[${c.invite_id}] Thanks for letting us know`,
    body: `Hi ${firstName(c.name)},\n\nThanks for letting us know, and for considering ${c.campaign}.` + SIGN,
  };
}

export function closeUnclearEmail(c: Ctx): Email {
  return {
    kind: "close_unclear",
    subject: `[${c.invite_id}] Thank you`,
    body:
      `Hi ${firstName(c.name)},\n\n` +
      `Thanks for getting back to us. As we couldn't confirm the collaboration, we'll close this invitation for ${c.campaign}. ` +
      `Thank you for your time.` +
      SIGN,
  };
}

export interface EscalationInfo {
  creatorName: string;
  creatorId: string;
  creatorEmail: string;
  asks: string[];
  exactWords: string;
  offer: number;
  standardFee: number;
  counterUsed: boolean;
  askedFee: number | null;
}

export function escalationEmail(c: Ctx, e: EscalationInfo): Email {
  const position = e.counterUsed
    ? `Our final counter of ${formatINR(e.offer)} is on the table (standard fee ${formatINR(e.standardFee)}).`
    : `Our offer on the table is ${formatINR(e.offer)} (their standard fee).`;
  return {
    kind: "escalation",
    subject: `ESCALATION [${c.invite_id}]`,
    body:
      `An invitation needs your decision.\n\n` +
      `Invite: ${c.invite_id}\n` +
      `Creator: ${e.creatorName} (${e.creatorId}, ${e.creatorEmail})\n` +
      `Campaign: ${c.campaign}\n` +
      `Deliverables in the brief: ${c.deliverables || "-"}\n` +
      `Posting deadline: ${c.post_deadline || "-"}\n\n` +
      `What they asked for (not covered by the brief): ${e.asks.length ? e.asks.join(", ") : "a request outside the brief"}\n` +
      `Their exact words:\n"${e.exactWords}"\n\n` +
      `Current fee position: ${position} Nothing has been agreed or refused, and the creator has not been told anything further.\n\n` +
      `Your call: reply to the creator directly in the [${c.invite_id}] thread.`,
  };
}

export function lateReplyEmail(c: Ctx, status: string, creatorName: string, from: string, text: string): Email {
  return {
    kind: "late_reply",
    subject: `[${c.invite_id}] Reply received after final status`,
    body:
      `${creatorName} (${from}) replied after ${c.invite_id} was already final (${status}). ` +
      `No status was changed and nothing was sent to the creator.\n\nTheir message:\n"${text}"`,
  };
}

export function summaryEmail(lines: string[]): Email {
  return { kind: "summary", subject: "Creator outreach summary", body: lines.join("\n") };
}

export function fileErrorEmail(errors: string[]): Email {
  return {
    kind: "file_error",
    subject: "Roster upload failed: no emails sent",
    body:
      `The roster you uploaded could not be used. Problems found:\n\n` +
      errors.map((e) => `- ${e}`).join("\n") +
      `\n\nNo creators were contacted. Please fix the file and upload it again.`,
  };
}
