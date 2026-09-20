import { describe, it, expect } from "vitest";
import app from "../index.js";

describe("v1 me mount", () => {
  it("registers GET /v1/me behind auth (401 without a token)", async () => {
    const res = await app.request("/v1/me");
    expect(res.status).toBe(401);
  });

  it("registers GET /v1/me/export behind auth", async () => {
    const res = await app.request("/v1/me/export");
    expect(res.status).toBe(401);
  });
});
