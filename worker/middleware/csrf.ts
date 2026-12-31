import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";
import { AppError } from "../lib/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const csrfProtection: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (SAFE_METHODS.has(c.req.method)) {
    await next();
    return;
  }

  const origin = c.req.header("origin");
  if (origin) {
    let requestOrigin = "";
    try {
      requestOrigin = new URL(c.req.url).origin;
    } catch {
      requestOrigin = "";
    }
    if (origin !== requestOrigin) {
      throw new AppError(403, "CSRF_ORIGIN_MISMATCH", "跨站请求已被拒绝");
    }
  }

  await next();
};
