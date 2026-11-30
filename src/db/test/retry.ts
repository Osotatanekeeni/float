const TRANSIENT = new Set(["ECONNRESET", "ETIMEDOUT", "EPIPE", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

/** A dropped or timed-out connection, as pg reports it, directly or as the cause of a wrapped error. */
export function isTransientNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as Error & { code?: unknown }).code;
  if (typeof code === "string" && TRANSIENT.has(code)) return true;
  return error.cause !== undefined && isTransientNetworkError(error.cause);
}

/** For idempotent test-setup steps only: the link to Neon from a laptop drops connections now and then. */
export async function withRetries<T>(fn: () => Promise<T>, { attempts = 3, delayMs = 1500 } = {}): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= attempts || !isTransientNetworkError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
