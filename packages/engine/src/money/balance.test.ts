import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { add, balanceCorrection, money, parseMajor, sum } from "./index";

const ngn = (minor: number) => money(minor, "NGN");

describe("balanceCorrection (FLT-ACC-03)", () => {
  it("records entering 412,300 when Float shows 415,000 as a -2,700 adjustment", () => {
    const adjustment = balanceCorrection(parseMajor("415,000", "NGN"), parseMajor("412,300", "NGN"));
    expect(adjustment).toEqual(parseMajor("-2,700", "NGN"));
  });

  it("is zero when the entered balance already matches", () => {
    expect(balanceCorrection(ngn(500), ngn(500))).toEqual(ngn(0));
  });

  it("refuses to mix currencies", () => {
    expect(() => balanceCorrection(ngn(1), money(1, "USD"))).toThrow(/mismatch/i);
  });

  it("applying the adjustment always lands exactly on the entered balance", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e12, max: 1e12 }), fc.integer({ min: -1e12, max: 1e12 }), (current, entered) => {
        const adjustment = balanceCorrection(ngn(current), ngn(entered));
        expect(add(ngn(current), adjustment)).toEqual(ngn(entered));
        expect(sum([ngn(current), adjustment], "NGN")).toEqual(ngn(entered));
      }),
    );
  });
});
