import { Hono } from "hono";
import type { AppEnv } from "../types";

const photos = new Hono<AppEnv>();

photos.get("/", (c) => {
  return c.json({ error: "Not Implemented", code: "NOT_IMPLEMENTED" }, 501);
});

export default photos;
