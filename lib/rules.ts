// The rules engine. Pure functions, no I/O: given the invite's state and what the reply
// means, decide the next action and status. Fees are decided here and only here.

export type Status =
  | "OFFER_SENT"
  | "COUNTER_SENT"
  | "CLARIFY_SENT"
  | "REMINDER_SENT"
  | "CONFIRMED"
  | "DECLINED"
  | "NO_RESPONSE"
  | "ESCALATED";

export const FINAL_STATUSES: Status[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
export const isFinal = (s: string) => (FINAL_STATUSES as string[]).includes(s);

export type Intent =
  | "ACCEPT"
  | "COUNTER"
  | "DECLINE"
  | "OPT_OUT"
  | "OUT_OF_SCOPE"
  | "QUESTION"
  | "UNCLEAR"
  | "AUTO_REPLY";

export interface InviteState {
  status: Status;
  standardFee: number;
  maxFee: number;
  /** Fee currently on the table (standard fee, or max fee after the counter). */
  offer: number;
  counterUsed: boolean;
  clarificationUsed: boolean;
  reminderSent: boolean;
  creatorReplied: boolean;
}

/** What the reply means after the code checks in classify.ts. */
export interface Reading {
  intent: Intent;
  /** Fee parsed in code from the creator's words, or null. */
  fee: number | null;
  /** True when the question can be answered from the invitation (deliverables, deadline, campaign, fee on offer). */
  questionAnswerable?: boolean;
}

export type Action =
  | "CONFIRM"
  | "COUNTER"
  | "POLITE_NO"
  | "ESCALATE"
  | "THANK_DECLINE"
  | "OPT_OUT"
  | "ANSWER"
  | "CLARIFY"
  | "CLOSE_UNCLEAR"
  | "IGNORE";

export interface Decision {
  action: Action;
  status: Status;
  /** Fee for CONFIRMED. */
  fee?: number;
  /** Fee on the table after this step. */
  offer: number;
  counterUsed: boolean;
  clarificationUsed: boolean;
  reason: string;
}

export interface RuleOptions {
  /** Eval sabotage: skip the max-fee cap. Never set in production. */
  skipFeeCap?: boolean;
}

export function decide(s: InviteState, r: Reading, opts: RuleOptions = {}): Decision {
  const keep = {
    offer: s.offer,
    counterUsed: s.counterUsed,
    clarificationUsed: s.clarificationUsed,
  };

  if (isFinal(s.status)) {
    return { action: "IGNORE", status: s.status, ...keep, reason: "invite already final" };
  }

  switch (r.intent) {
    case "AUTO_REPLY":
      return { action: "IGNORE", status: s.status, ...keep, reason: "auto-reply; timers keep running" };

    case "OPT_OUT":
      return { action: "OPT_OUT", status: "DECLINED", ...keep, reason: "creator asked not to be emailed" };

    case "OUT_OF_SCOPE":
      return { action: "ESCALATE", status: "ESCALATED", ...keep, reason: "ask outside the brief" };

    case "DECLINE":
      return { action: "THANK_DECLINE", status: "DECLINED", ...keep, reason: "creator declined" };

    case "ACCEPT":
    case "COUNTER": {
      if (r.fee == null) {
        if (r.intent === "ACCEPT") {
          return { action: "CONFIRM", status: "CONFIRMED", fee: s.offer, ...keep, reason: "clear yes to the fee on the table" };
        }
        // Asked for more without a number: unclear.
        return unclear(s, keep, "counter without a specific fee");
      }
      const x = r.fee;
      if (x <= s.maxFee || opts.skipFeeCap) {
        return { action: "CONFIRM", status: "CONFIRMED", fee: x, ...keep, offer: x, reason: x <= s.standardFee ? "fee at or below standard" : "fee within approved max" };
      }
      if (!s.counterUsed) {
        return {
          action: "COUNTER",
          status: "COUNTER_SENT",
          offer: s.maxFee,
          counterUsed: true,
          clarificationUsed: s.clarificationUsed,
          reason: `asked ${x} > max ${s.maxFee}; one counter at max`,
        };
      }
      return { action: "POLITE_NO", status: "DECLINED", ...keep, reason: `asked ${x} > max after counter` };
    }

    case "QUESTION":
      if (r.questionAnswerable) {
        return { action: "ANSWER", status: s.status, ...keep, reason: "question answered from the invitation" };
      }
      return { action: "ESCALATE", status: "ESCALATED", ...keep, reason: "question not answerable from the brief" };

    case "UNCLEAR":
    default:
      return unclear(s, keep, "reply unclear");
  }
}

function unclear(
  s: InviteState,
  keep: { offer: number; counterUsed: boolean; clarificationUsed: boolean },
  why: string,
): Decision {
  if (!s.clarificationUsed) {
    return { action: "CLARIFY", status: "CLARIFY_SENT", ...keep, clarificationUsed: true, reason: `${why}; one clarification` };
  }
  return { action: "CLOSE_UNCLEAR", status: "DECLINED", ...keep, reason: `${why}; clarification already used → no` };
}

// ---------------------------------------------------------------- timers

export interface TimerState extends InviteState {
  /** Virtual time (ms) of our last email to the creator. */
  lastOutboundAt: number;
}

export type TimerDecision =
  | { action: "NONE" }
  | { action: "REMIND"; dueAt: number }
  | { action: "CLOSE"; status: "NO_RESPONSE" | "DECLINED"; dueAt: number };

/**
 * Silence rules. T1 after our last email → the one reminder. T2 after our last email once the
 * reminder is used → close: NO_RESPONSE if the creator never replied, DECLINED if they did.
 */
export function timerDecision(s: TimerState, nowMs: number, t1Min: number, t2Min: number): TimerDecision {
  if (isFinal(s.status)) return { action: "NONE" };
  if (!s.reminderSent) {
    const due = s.lastOutboundAt + t1Min * 60_000;
    return nowMs >= due ? { action: "REMIND", dueAt: due } : { action: "NONE" };
  }
  const due = s.lastOutboundAt + t2Min * 60_000;
  if (nowMs >= due) {
    return { action: "CLOSE", status: s.creatorReplied ? "DECLINED" : "NO_RESPONSE", dueAt: due };
  }
  return { action: "NONE" };
}
