import { describe, expect, it, vi } from "vitest";
import { isTransientNetworkError, withRetries } from "./retry";

describe("isTransientNetworkError", () => {
  it("recognises dropped and timed-out connections, also when wrapped as a cause", () => {
    expect(isTransientNetworkError(Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }))).toBe(true);
    expect(isTransientNetworkError(Object.assign(new Error("x"), { code: "ETIMEDOUT" }))).toBe(true);
    expect(isTransientNetworkError(new Error("Failed query", { cause: Object.assign(new Error("r"), { code: "ECONNRESET" }) }))).toBe(true);
  });

  it("does not treat real failures as transient", () => {
    expect(isTransientNetworkError(new Error("syntax error"))).toBe(false);
    expect(isTransientNetworkError(Object.assign(new Error("denied"), { code: "42501" }))).toBe(false);
    expect(isTransientNetworkError("ECONNRESET")).toBe(false);
  });
});

describe("withRetries", () => {
  const reset = () => Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });

  it("retries a transient failure and returns the eventual result", async () => {
    const fn = vi.fn().mockRejectedValueOnce(reset()).mockRejectedValueOnce(reset()).mockResolvedValue("ok");
    await expect(withRetries(fn, { attempts: 3, delayMs: 0 })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("gives up after the last attempt and throws the real error", async () => {
    const fn = vi.fn().mockRejectedValue(reset());
    await expect(withRetries(fn, { attempts: 2, delayMs: 0 })).rejects.toThrow("ECONNRESET");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("never retries a non-transient error", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("syntax error"));
    await expect(withRetries(fn, { attempts: 3, delayMs: 0 })).rejects.toThrow("syntax error");
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
