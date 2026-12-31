import { exports } from "cloudflare:workers";

// The generated `Exports` type only knows named entrypoints unless the test imports
// the worker entry module. At runtime `exports.default` is the Worker handler.
export const worker = (exports as unknown as { default: Fetcher }).default;

export const baseUrl = "https://example.test";

export function apiRequest(
  path: string,
  init?: RequestInit,
  cookie?: string,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (cookie) {
    headers.set("cookie", cookie);
  }
  return worker.fetch(new Request(`${baseUrl}${path}`, { ...init, headers }));
}

export function getCookiePair(response: Response, name: string): string | null {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const values = headers.getSetCookie?.() ?? [response.headers.get("set-cookie") ?? ""];
  for (const value of values) {
    const first = value.split(";", 1)[0]?.trim() ?? "";
    if (first.startsWith(`${name}=`)) {
      return first;
    }
  }
  return null;
}
