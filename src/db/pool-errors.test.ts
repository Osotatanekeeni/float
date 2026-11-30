import { describe, expect, it } from "vitest";
import { createDb } from "./client";

// Neon closes idle connections. pg emits that as an 'error' event on the pool, and an event with no listener
// is an uncaught exception that takes down the request (seen in the e2e run as "uncaughtException: read ETIMEDOUT").
describe("createDb pool", () => {
  it("handles errors from idle connections instead of letting them crash the process", async () => {
    const { pool, close } = createDb("postgres://user:pass@localhost:1/db");
    expect(pool.listenerCount("error")).toBeGreaterThan(0);
    expect(() => pool.emit("error", Object.assign(new Error("read ETIMEDOUT"), { code: "ETIMEDOUT" }))).not.toThrow();
    await close();
  });

  it("keeps TCP alive so an idle socket is noticed sooner", async () => {
    const { pool, close } = createDb("postgres://user:pass@localhost:1/db");
    expect((pool.options as { keepAlive?: boolean }).keepAlive).toBe(true);
    await close();
  });

  it("closes idle connections after a few seconds, before Neon can drop them under a request", async () => {
    const { pool, close } = createDb("postgres://user:pass@localhost:1/db");
    const idle = (pool.options as { idleTimeoutMillis?: number }).idleTimeoutMillis;
    expect(idle).toBeGreaterThan(0);
    expect(idle).toBeLessThanOrEqual(5_000);
    await close();
  });
});
