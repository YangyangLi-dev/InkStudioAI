import { Hono } from "hono";
import type { AppEnv } from "../types";

const VERSION = "0.1.0";

const health = new Hono<AppEnv>();

health.get("/", (c) => {
  return c.json({ status: "ok", version: VERSION });
});

export default health;
