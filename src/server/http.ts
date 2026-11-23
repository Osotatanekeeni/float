import { apiError } from "@/lib/api-error";
import type { ApiResult } from "@/server/api-helpers";

/** Maps a service result to a response using the shared error shape ({ code, message, fields?, requestId }). */
export function respond(result: ApiResult, request: Request): Response {
  if (result.status === 204) return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  if (result.status < 400) {
    return Response.json(result.body, { status: result.status, headers: { "cache-control": "no-store" } });
  }
  const { code, message, fields } = result.body as { code: string; message: string; fields?: Record<string, string> };
  return apiError(result.status, code, message, { fields, requestId: request.headers.get("x-request-id") ?? undefined });
}

/** The JSON body, or undefined when it is missing or not valid JSON. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export const badJson = () => apiError(400, "invalid_json", "The request body must be valid JSON");
