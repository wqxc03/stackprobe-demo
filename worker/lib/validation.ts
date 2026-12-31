import type { ZodType } from "zod";
import { badRequest, payloadTooLarge } from "./errors";

export async function readJson<T>(
  request: Request,
  schema: ZodType<T>,
  maxBytes = 32 * 1024,
): Promise<T> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw badRequest("UNSUPPORTED_CONTENT_TYPE", "请求体必须是 application/json");
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw payloadTooLarge("JSON 请求体过大");
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    throw badRequest("INVALID_BODY", "无法读取请求体");
  }

  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw payloadTooLarge("JSON 请求体过大");
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw badRequest("INVALID_JSON", "JSON 格式不正确");
  }

  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_";
      if (!(key in fields)) {
        fields[key] = issue.message;
      }
    }
    throw badRequest("VALIDATION_ERROR", "提交的数据未通过校验", { fields });
  }

  return parsed.data;
}
