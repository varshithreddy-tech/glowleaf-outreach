import { describe, it, expect } from "vitest";
import { parseFee, parseRosterFee, formatINR, rupeeAmountsIn } from "../lib/fees";

describe("parseFee", () => {
  const ok: [string, number][] = [
    ["12k", 12000], ["12K", 12000], ["12,000", 12000], ["12 thousand", 12000], ["₹12000", 12000], ["₹12,000", 12000],
    ["Rs. 12000", 12000], ["Rs 12,000", 12000], ["INR 12000", 12000], ["1.5 lakh", 150000], ["1.5 lakhs", 150000],
    ["2 lac", 200000], ["14,001", 14001], ["₹20,000", 20000], ["12.5k", 12500], ["12000/-", 12000], ["1,50,000", 150000],
    ["12k mein", 12000],
  ];
  for (const [t, v] of ok) it(`"${t}" → ${v}`, () => expect(parseFee(t)).toEqual({ ok: true, value: v }));

  it("ranges are refused", () => {
    expect(parseFee("12–15k")).toEqual({ ok: false, reason: "range" });
    expect(parseFee("12-15k")).toEqual({ ok: false, reason: "range" });
    expect(parseFee("12 to 15k")).toEqual({ ok: false, reason: "range" });
    expect(parseFee("between 12 and 15k")).toEqual({ ok: false, reason: "range" });
  });
  it("non-₹ currency is refused", () => {
    expect(parseFee("$200")).toEqual({ ok: false, reason: "currency" });
    expect(parseFee("200 USD")).toEqual({ ok: false, reason: "currency" });
    expect(parseFee("€150")).toEqual({ ok: false, reason: "currency" });
  });
  it("no number / empty", () => {
    expect(parseFee("a bit more")).toEqual({ ok: false, reason: "none" });
    expect(parseFee("")).toEqual({ ok: false, reason: "none" });
    expect(parseFee(null)).toEqual({ ok: false, reason: "none" });
  });
});

describe("roster fees and formatting", () => {
  it("parses roster cells", () => {
    expect(parseRosterFee("₹10,000")).toBe(10000);
    expect(parseRosterFee("10000")).toBe(10000);
    expect(parseRosterFee("Rs. 8,000")).toBe(8000);
    expect(parseRosterFee("ten thousand")).toBeNull();
    expect(parseRosterFee("")).toBeNull();
  });
  it("formats ₹12,000", () => {
    expect(formatINR(12000)).toBe("₹12,000");
    expect(formatINR(150000)).toBe("₹1,50,000");
  });
  it("finds ₹ amounts in text", () => {
    expect(rupeeAmountsIn("Fee: ₹12,000 and Rs. 500")).toEqual([12000, 500]);
  });
});
