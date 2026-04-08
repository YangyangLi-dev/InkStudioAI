import { Hono } from "hono";
import type { AppEnv } from "../types";

const billing = new Hono<AppEnv>();

billing.get("/", (c) => {
  return c.json({ error: "Not Implemented", code: "NOT_IMPLEMENTED" }, 501);
});

export default billing;
