import { describe, expect, it } from "vitest";
import { formatMoney } from "./format-money";

describe("formatMoney (whole units, never minor units)", () => {
  it("shows naira without kobo", () => {
    expect(formatMoney(41_500_000, "NGN")).toBe("₦415,000");
    expect(formatMoney(-270_000, "NGN")).toBe("-₦2,700");
  });

  it("rounds half to even and never goes through floats", () => {
    expect(formatMoney(150, "NGN")).toBe("₦2"); // 1.50 -> 2
    expect(formatMoney(250, "NGN")).toBe("₦2"); // 2.50 -> 2
    expect(formatMoney(49, "NGN")).toBe("₦0");
    expect(formatMoney(9_007_199_254_740_991, "NGN")).toBe("₦90,071,992,547,410");
  });

  it("formats other currencies and zero-decimal ones", () => {
    expect(formatMoney(1_000, "USD")).toBe("$10");
    expect(formatMoney(5_000, "JPY")).toBe("¥5,000");
  });

  it("never prints a negative zero", () => {
    expect(formatMoney(-20, "NGN")).toBe("₦0");
  });
});

describe("formatSignedMoney", () => {
  it("uses a plus for money in and a true minus sign for money out", async () => {
    const { formatSignedMoney } = await import("./format-money");
    expect(formatSignedMoney(15_000_000, "NGN")).toBe("+₦150,000");
    expect(formatSignedMoney(-3_000_000, "NGN")).toBe("−₦30,000");
    expect(formatSignedMoney(0, "NGN")).toBe("₦0");
  });
});
