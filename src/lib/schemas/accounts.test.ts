import { describe, expect, it } from "vitest";
import { createAccountSchema, correctionSchema, patchAccountSchema, transferSchema } from "./accounts";

describe("createAccountSchema", () => {
  it("accepts a valid account and defaults the opening balance to zero", () => {
    const parsed = createAccountSchema.parse({ name: "  Current  ", type: "bank", currency: "NGN" });
    expect(parsed).toEqual({ name: "Current", type: "bank", currency: "NGN", openingBalance: "0" });
  });

  it("treats a blank opening balance as zero", () => {
    expect(createAccountSchema.parse({ name: "a", type: "bank", currency: "NGN", openingBalance: "  " }).openingBalance).toBe("0");
  });

  it("enforces name 1-60 characters and ISO 4217 currency", () => {
    expect(createAccountSchema.safeParse({ name: "", type: "bank", currency: "NGN" }).success).toBe(false);
    expect(createAccountSchema.safeParse({ name: "x".repeat(61), type: "bank", currency: "NGN" }).success).toBe(false);
    expect(createAccountSchema.safeParse({ name: "a", type: "bank", currency: "XYZ" }).success).toBe(false);
    expect(createAccountSchema.safeParse({ name: "a", type: "crypto", currency: "NGN" }).success).toBe(false);
  });

  it("rejects dates that do not exist", () => {
    expect(createAccountSchema.safeParse({ name: "a", type: "bank", currency: "NGN", date: "2026-02-31" }).success).toBe(false);
  });
});

describe("other inputs", () => {
  it("requires a balance for a correction", () => {
    expect(correctionSchema.safeParse({}).success).toBe(false);
    expect(correctionSchema.parse({ balance: "412,300" })).toEqual({ balance: "412,300" });
  });

  it("requires uuids and a positive amount for a transfer", () => {
    const id = "6f9619ff-8b86-4011-b42d-00c04fc964ff";
    const other = "7a9619ff-8b86-4011-b42d-00c04fc964aa";
    expect(transferSchema.safeParse({ fromAccountId: id, toAccountId: other, amount: "10" }).success).toBe(true);
    expect(transferSchema.safeParse({ fromAccountId: "nope", toAccountId: id, amount: "10" }).success).toBe(false);
    expect(transferSchema.safeParse({ fromAccountId: id, toAccountId: other, amount: "" }).success).toBe(false);
  });

  it("rejects a transfer to the same account", () => {
    const id = "6f9619ff-8b86-4011-b42d-00c04fc964ff";
    const parsed = transferSchema.safeParse({ fromAccountId: id, toAccountId: id, amount: "10" });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]).toMatchObject({ path: ["toAccountId"], message: "Choose two different accounts" });
  });

  it("only allows the forecast flag to be patched", () => {
    expect(patchAccountSchema.parse({ includeInForecast: false })).toEqual({ includeInForecast: false });
    expect(patchAccountSchema.safeParse({}).success).toBe(false);
    expect(patchAccountSchema.safeParse({ includeInForecast: "no" }).success).toBe(false);
  });
});
