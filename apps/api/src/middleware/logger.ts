import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";

export const loggerMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const start = Date.now();
  const method = c.req.method;
  const path = new URL(c.req.url).pathname;

  await next();

  const status = c.res.status;
  const duration = Date.now() - start;

  // Use structured logging compatible with Cloudflare Workers
  // eslint-disable-next-line no-console
  console.log(
    JSON.stringify({ method, path, status, duration_ms: duration })
  );
};
