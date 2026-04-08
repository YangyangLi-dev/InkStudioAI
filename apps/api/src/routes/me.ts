import { Hono } from "hono";
import type { AppEnv } from "../types";

const me = new Hono<AppEnv>();

me.get("/", (c) => {
  return c.json({ error: "Not Implemented", code: "NOT_IMPLEMENTED" }, 501);
});

export default me;
