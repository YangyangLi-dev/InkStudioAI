import { Hono } from "hono";
import type { AppEnv } from "../types";

const generations = new Hono<AppEnv>();

generations.get("/", (c) => {
  return c.json({ error: "Not Implemented", code: "NOT_IMPLEMENTED" }, 501);
});

export default generations;
