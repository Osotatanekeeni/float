import { describe, expect, it } from "vitest";
import { respond } from "./http";

const request = new Request("https://float.test/api/x", { headers: { "x-request-id": "req-1" } });

describe("respond()", () => {
  it("sends JSON for success, with no caching", async () => {
    const res = respond({ status: 201, body: { id: "a" } }, request);
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ id: "a" });
  });

  it("sends 204 with no body", async () => {
    const res = respond({ status: 204, body: null }, request);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });

  it("sends the shared error shape with the request id", async () => {
    const res = respond({ status: 404, body: { code: "not_found", message: "Not found" } }, request);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: "not_found", message: "Not found", requestId: "req-1" });
  });
});
