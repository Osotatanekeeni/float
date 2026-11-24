import { describe, expect, it } from "vitest";
import { changeReservationSchema, createCommitmentSchema } from "./commitments";

const accountId = "7d1e5f5a-3c1b-4a7e-9a40-2b1e0c9d8f11";

describe("commitment inputs (FLT-COM-01, 03)", () => {
  it("accepts a commitment with initial reservations and an optional link", () => {
    expect(createCommitmentSchema.parse({ name: " Rent ", target: "600,000", reserve: [{ accountId, amount: "250,000" }] })).toEqual({
      name: "Rent",
      target: "600,000",
      reserve: [{ accountId, amount: "250,000" }],
    });
    expect(createCommitmentSchema.safeParse({ name: "Rent", target: "1", targetDate: "2027-01-07", linkedExpenseRuleId: accountId }).success).toBe(true);
  });

  it("rejects a missing name or target, bad dates and two reservations from one account", () => {
    for (const body of [
      { target: "1" },
      { name: "x" },
      { name: "x", target: "1", targetDate: "2027-02-30" },
      { name: "x", target: "1", reserve: [{ accountId, amount: "1" }, { accountId, amount: "2" }] },
    ]) {
      expect(createCommitmentSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });

  it("a reservation change is a top-up or a reduction", () => {
    expect(changeReservationSchema.parse({ accountId, amount: "50,000", direction: "top-up" })).toMatchObject({ direction: "top-up" });
    expect(changeReservationSchema.safeParse({ accountId, amount: "50,000", direction: "spend" }).success).toBe(false);
  });
});
