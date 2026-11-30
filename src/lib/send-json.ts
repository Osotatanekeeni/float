/** Sends JSON and turns the shared error shape into one message for the user. */
export async function sendJson(url: string, method: string, body: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => null)) as { message?: string; fields?: Record<string, string> } | null;
    return { ok: false, message: Object.values(data?.fields ?? {})[0] ?? data?.message ?? "Something went wrong" };
  } catch {
    return { ok: false, message: "We could not reach the server. Check your connection and try again." };
  }
}
