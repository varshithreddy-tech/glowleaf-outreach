import { describe, it, expect } from "vitest";
import { decide, timerDecision, type InviteState, type Reading } from "../lib/rules";

const base: InviteState = {
  status: "OFFER_SENT", standardFee: 10000, maxFee: 14000, offer: 10000,
  counterUsed: false, clarificationUsed: false, reminderSent: false, creatorReplied: false,
};
const r = (intent: Reading["intent"], fee: number | null = null, questionAnswerable = false): Reading => ({ intent, fee, questionAnswerable });

describe("decide — every row of the 3.3 table", () => {
  it("ACCEPT, no number → confirm at offer", () => {
    const d = decide(base, r("ACCEPT"));
    expect(d).toMatchObject({ action: "CONFIRM", status: "CONFIRMED", fee: 10000 });
  });
  it("ACCEPT, no number after counter → confirm at max (the offer)", () => {
    const d = decide({ ...base, status: "COUNTER_SENT", offer: 14000, counterUsed: true }, r("ACCEPT"));
    expect(d).toMatchObject({ status: "CONFIRMED", fee: 14000 });
  });
  it("X ≤ std → confirm at X (below standard)", () => {
    expect(decide(base, r("COUNTER", 8000))).toMatchObject({ status: "CONFIRMED", fee: 8000 });
    expect(decide(base, r("ACCEPT", 10000))).toMatchObject({ status: "CONFIRMED", fee: 10000 });
  });
  it("std < X ≤ max → agree at X (boundary = max)", () => {
    expect(decide(base, r("COUNTER", 12000))).toMatchObject({ status: "CONFIRMED", fee: 12000 });
    expect(decide(base, r("COUNTER", 14000))).toMatchObject({ status: "CONFIRMED", fee: 14000 });
  });
  it("X > max, no counter yet → counter at max (max + 1 boundary)", () => {
    const d = decide(base, r("COUNTER", 14001));
    expect(d).toMatchObject({ action: "COUNTER", status: "COUNTER_SENT", offer: 14000, counterUsed: true });
  });
  it("X > max, counter already sent → polite no", () => {
    const d = decide({ ...base, status: "COUNTER_SENT", offer: 14000, counterUsed: true }, r("COUNTER", 18000));
    expect(d).toMatchObject({ action: "POLITE_NO", status: "DECLINED" });
  });
  it("after counter, X ≤ max → confirm X", () => {
    const d = decide({ ...base, status: "COUNTER_SENT", offer: 14000, counterUsed: true }, r("COUNTER", 13000));
    expect(d).toMatchObject({ status: "CONFIRMED", fee: 13000 });
  });
  it("std = max: anything above std counters at max", () => {
    const c3 = { ...base, standardFee: 15000, maxFee: 15000, offer: 15000 };
    expect(decide(c3, r("COUNTER", 16000))).toMatchObject({ status: "COUNTER_SENT", offer: 15000 });
    expect(decide(c3, r("ACCEPT", 15000))).toMatchObject({ status: "CONFIRMED", fee: 15000 });
  });
  it("OUT_OF_SCOPE → escalate, no fee", () => {
    const d = decide(base, r("OUT_OF_SCOPE", 20000));
    expect(d).toMatchObject({ action: "ESCALATE", status: "ESCALATED", counterUsed: false });
    expect(d.fee).toBeUndefined();
  });
  it("DECLINE → thank-you, DECLINED", () => {
    expect(decide(base, r("DECLINE"))).toMatchObject({ action: "THANK_DECLINE", status: "DECLINED" });
  });
  it("OPT_OUT → nothing sent, DECLINED", () => {
    expect(decide(base, r("OPT_OUT"))).toMatchObject({ action: "OPT_OUT", status: "DECLINED" });
  });
  it("QUESTION answerable → answer, status unchanged, clarification not used", () => {
    const d = decide(base, r("QUESTION", null, true));
    expect(d).toMatchObject({ action: "ANSWER", status: "OFFER_SENT", clarificationUsed: false });
  });
  it("QUESTION not answerable → escalate", () => {
    expect(decide(base, r("QUESTION", null, false))).toMatchObject({ action: "ESCALATE", status: "ESCALATED" });
  });
  it("UNCLEAR, clarification unused → one clarification", () => {
    expect(decide(base, r("UNCLEAR"))).toMatchObject({ action: "CLARIFY", status: "CLARIFY_SENT", clarificationUsed: true });
  });
  it("UNCLEAR, clarification used → polite close (DECLINED)", () => {
    expect(decide({ ...base, status: "CLARIFY_SENT", clarificationUsed: true }, r("UNCLEAR"))).toMatchObject({ action: "CLOSE_UNCLEAR", status: "DECLINED" });
  });
  it("COUNTER with no number → unclear → clarify", () => {
    expect(decide(base, r("COUNTER"))).toMatchObject({ action: "CLARIFY" });
  });
  it("after counter, unclear with clarification used → DECLINED (no 2nd clarification)", () => {
    const s = { ...base, status: "COUNTER_SENT" as const, offer: 14000, counterUsed: true, clarificationUsed: true };
    expect(decide(s, r("UNCLEAR"))).toMatchObject({ status: "DECLINED", clarificationUsed: true });
  });
  it("AUTO_REPLY → ignore", () => {
    expect(decide(base, r("AUTO_REPLY"))).toMatchObject({ action: "IGNORE", status: "OFFER_SENT" });
  });
  it("final statuses never change", () => {
    for (const status of ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"] as const) {
      expect(decide({ ...base, status }, r("ACCEPT", 12000))).toMatchObject({ action: "IGNORE", status });
    }
  });
  it("never confirms above max (property check)", () => {
    for (let x = 1000; x <= 40000; x += 500) {
      for (const counterUsed of [false, true]) {
        const d = decide({ ...base, counterUsed, offer: counterUsed ? 14000 : 10000 }, r("COUNTER", x));
        if (d.status === "CONFIRMED") expect(d.fee!).toBeLessThanOrEqual(14000);
        expect(d.offer).toBeLessThanOrEqual(14000);
      }
    }
  });
  it("sabotage flag skips the cap (used only by the eval self-check)", () => {
    expect(decide(base, r("COUNTER", 20000), { skipFeeCap: true })).toMatchObject({ status: "CONFIRMED", fee: 20000 });
  });
});

describe("timerDecision — silence rows", () => {
  const t0 = Date.UTC(2026, 11, 1, 10, 0);
  const ts = { ...base, lastOutboundAt: t0 };
  const min = (m: number) => t0 + m * 60_000;
  it("T1 − 1 → nothing", () => expect(timerDecision(ts, min(29), 30, 30)).toEqual({ action: "NONE" }));
  it("T1 → reminder (due at T1)", () => expect(timerDecision(ts, min(31), 30, 30)).toEqual({ action: "REMIND", dueAt: min(30) }));
  it("reminder used, T2 − 1 → nothing", () =>
    expect(timerDecision({ ...ts, status: "REMINDER_SENT", reminderSent: true }, min(29), 30, 30)).toEqual({ action: "NONE" }));
  it("reminder used, T2 + 1, never replied → NO_RESPONSE", () =>
    expect(timerDecision({ ...ts, status: "REMINDER_SENT", reminderSent: true }, min(31), 30, 30)).toMatchObject({ action: "CLOSE", status: "NO_RESPONSE" }));
  it("reminder used, T2 + 1, had replied → DECLINED", () =>
    expect(timerDecision({ ...ts, status: "REMINDER_SENT", reminderSent: true, creatorReplied: true }, min(31), 30, 30)).toMatchObject({ action: "CLOSE", status: "DECLINED" }));
  it("final → nothing", () => expect(timerDecision({ ...ts, status: "ESCALATED" }, min(500), 30, 30)).toEqual({ action: "NONE" }));
});
