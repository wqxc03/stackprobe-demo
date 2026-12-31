import type { MiddlewareHandler } from "hono";
import type { AppEnv, PublicUser } from "../types";
import { forbidden, serviceUnavailable, unauthorized } from "../lib/errors";
import { readSessionToken } from "../lib/session-cookie";
import { getStorageMode } from "../lib/storage";
import { authenticateToken } from "../services/auth-service";

export const optionalAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = readSessionToken(c);
  c.set("user", await authenticateToken(c.env, token));
  await next();
};

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = readSessionToken(c);
  const user = await authenticateToken(c.env, token);
  if (!user) {
    throw unauthorized();
  }
  c.set("user", user);
  await next();
};

export const adminOnly: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get("user");
  if (!user) {
    throw unauthorized();
  }
  if (user.role !== "admin") {
    throw forbidden("此接口仅管理员可访问");
  }
  await next();
};

export const requireStorage: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (getStorageMode(c.env) !== "full" || !c.env.FILES) {
    throw serviceUnavailable(
      "STORAGE_UNAVAILABLE",
      "当前部署未启用 R2 文件存储，文件上传与下载不可用。",
    );
  }
  await next();
};

export function toPublicUser(user: PublicUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt,
  };
}
