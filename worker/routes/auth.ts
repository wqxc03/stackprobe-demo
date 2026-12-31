import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { readJson } from "../lib/validation";
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
} from "../lib/session-cookie";
import {
  loginUser,
  registerUser,
  revokeSession,
} from "../services/auth-service";
import { optionalAuth, toPublicUser } from "../middleware/auth";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "邮箱地址过长")
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "邮箱格式不正确");

const registerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "昵称至少 2 个字符")
    .max(32, "昵称不能超过 32 个字符"),
  email: emailSchema,
  password: z
    .string()
    .min(8, "密码至少 8 位")
    .max(128, "密码不能超过 128 位")
    .regex(/[A-Za-z]/, "密码必须包含字母")
    .regex(/\d/, "密码必须包含数字"),
  adminInviteCode: z.string().trim().max(256, "邀请码过长").optional(),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "请输入密码").max(128, "密码不能超过 128 位"),
});

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/register", async (c) => {
  const input = await readJson(c.req.raw, registerSchema);
  const inviteCode =
    input.adminInviteCode && input.adminInviteCode.length > 0
      ? input.adminInviteCode
      : undefined;
  const { user, token } = await registerUser(c.env, { ...input, adminInviteCode: inviteCode });
  setSessionCookie(c, token);
  return c.json({ user }, 201);
});

authRoutes.post("/login", async (c) => {
  const input = await readJson(c.req.raw, loginSchema);
  const { user, token } = await loginUser(c.env, input);
  setSessionCookie(c, token);
  return c.json({ user });
});

authRoutes.get("/me", optionalAuth, (c) => {
  const user = c.get("user");
  return c.json({ user: user ? toPublicUser(user) : null });
});

authRoutes.post("/logout", optionalAuth, async (c) => {
  const token = readSessionToken(c);
  await revokeSession(c.env, token);
  clearSessionCookie(c);
  return c.body(null, 204);
});
