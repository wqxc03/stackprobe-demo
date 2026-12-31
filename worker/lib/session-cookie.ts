import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../types";

export const SESSION_COOKIE_NAME = "stackprobe_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function isSecureRequest(c: Context<AppEnv>): boolean {
  return new URL(c.req.url).protocol === "https:";
}

export function setSessionCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: isSecureRequest(c),
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE_NAME, {
    path: "/",
    secure: isSecureRequest(c),
  });
}

export function readSessionToken(c: Context<AppEnv>): string | null {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token || token.length < 20 || token.length > 200) {
    return null;
  }
  return token;
}
