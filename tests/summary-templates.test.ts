import { describe, it, expect } from "vitest";
import { summaryLines, SUMMARY_LINE_RE } from "../lib/summary";
import * as T from "../lib/templates";
import { subjectAllowed } from "../lib/mailer";
import { cleanReply, appearsIn } from "../lib/reply-clean";

describe("summary", () => {
  const lines = summaryLines([
    { invite_id: "INV-002", status: "DECLINED", fee: null, position: 1 },
    { invite_id: "INV-001", status: "CONFIRMED", fee: 12000, position: 0 },
    { invite_id: "INV-003", status: "NO_RESPONSE", fee: null, position: 2 },
    { invite_id: "INV-004", status: "ESCALATED", fee: null, position: 3 },
  ]);
  it("exact brief format, file order", () => {
    expect(lines).toEqual(["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"]);
    for (const l of lines) expect(l).toMatch(SUMMARY_LINE_RE);
  });
  it("summary email subject and body", () => {
    const e = T.summaryEmail(lines);
    expect(e.subject).toBe("Creator outreach summary");
    expect(e.body).toBe(lines.join("\n"));
  });
});

describe("templates", () => {
  const c: T.Ctx = { invite_id: "INV-001", campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15", name: "Riya Kapoor" };
  const all = [
    T.offerEmail(c, 10000), T.confirmEmail(c, 12000), T.counterEmail(c, 14000), T.politeNoEmail(c, 14000),
    T.clarifyEmail(c, 10000), T.reminderEmail(c, 10000), T.answerEmail(c, 10000, ["deadline"]), T.thanksDeclineEmail(c),
    T.closeUnclearEmail(c), T.lateReplyEmail(c, "CONFIRMED", "Riya", "r@x.com", "hi"),
  ];
  it("every invite email subject starts with [INV-001]", () => {
    for (const e of all) {
      expect(e.subject.startsWith("[INV-001]")).toBe(true);
      expect(subjectAllowed(e.subject)).toBe(true);
    }
  });
  it("subjects match the 3.5 table", () => {
    expect(T.offerEmail(c, 10000).subject).toBe("[INV-001] Glowleaf × Riya Kapoor: Glow Serum Launch");
    expect(T.confirmEmail(c, 12000).subject).toBe("[INV-001] Confirmed: ₹12,000");
    expect(T.counterEmail(c, 14000).subject).toBe("[INV-001] Our best offer: ₹14,000");
    expect(T.politeNoEmail(c, 14000).subject).toBe("[INV-001] Thank you");
    expect(T.clarifyEmail(c, 10000).subject).toBe("[INV-001] Quick check");
    expect(T.reminderEmail(c, 10000).subject).toBe("[INV-001] Reminder: Glow Serum Launch");
    expect(T.answerEmail(c, 10000, ["fee"]).subject).toBe("[INV-001] Re: your question");
    expect(T.thanksDeclineEmail(c).subject).toBe("[INV-001] Thanks for letting us know");
    expect(T.fileErrorEmail(["x"]).subject).toBe("Roster upload failed: no emails sent");
  });
  it("escalation subject is exact", () => {
    const e = T.escalationEmail(c, { creatorName: "Riya", creatorId: "C001", creatorEmail: "r@x.com", asks: ["exclusivity"], exactWords: "need exclusivity", offer: 10000, standardFee: 10000, counterUsed: false, askedFee: null });
    expect(e.subject).toBe("ESCALATION [INV-001]");
    expect(e.body).toContain("Your call: reply to the creator directly in the [INV-001] thread.");
    expect(subjectAllowed(e.subject)).toBe(true);
  });
  it("offer states the standard fee, campaign, deliverables, deadline and the ask", () => {
    const b = T.offerEmail(c, 10000).body;
    for (const s of ["₹10,000", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "Reply yes to confirm."]) expect(b).toContain(s);
    expect(b).not.toContain("tell us your rate");
  });
  it("file error ends with 'No creators were contacted.'", () => {
    expect(T.fileErrorEmail(["Missing sheet"]).body).toContain("No creators were contacted.");
  });
  it("bad subjects are refused by the guard", () => {
    expect(subjectAllowed("Hello")).toBe(false);
    expect(subjectAllowed("Re: [INV-001]")).toBe(false);
  });
});

describe("reply cleaning", () => {
  it("drops quoted history and our signature", () => {
    const raw = "Yes\n\nOn Tue, 1 Dec 2026 at 17:00, Glowleaf Partnerships <g@x.com> wrote:\n> Fee: ₹10,000\n> Warm regards,\n> Glowleaf Partnerships";
    expect(cleanReply(raw)).toBe("Yes");
  });
  it("evidence matching normalises case/space/quotes", () => {
    expect(appearsIn("CAN YOU  do 12k", "can you do 12k?")).toBe(true);
    expect(appearsIn("50000", "Can you do 12k?")).toBe(false);
  });
});
