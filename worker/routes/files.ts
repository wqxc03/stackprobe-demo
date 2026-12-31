import { Hono } from "hono";
import type { AppEnv } from "../types";
import { AppError, badRequest } from "../lib/errors";
import { requireAuth, requireStorage } from "../middleware/auth";
import {
  assertMultipart,
  buildContentDisposition,
  extensionForContentType,
  getUploadLimits,
  invalidMultipart,
} from "../lib/upload-policy";
import {
  deleteOwnFile,
  listOwnFiles,
  openOwnFile,
  uploadOwnFile,
} from "../services/file-service";

const MULTIPART_OVERHEAD_ALLOWANCE = 64 * 1024;

export const filesRoutes = new Hono<AppEnv>();
filesRoutes.use("*", requireAuth, requireStorage);

filesRoutes.get("/", async (c) => {
  const user = c.get("user")!;
  const files = await listOwnFiles(c.env, user.id);
  return c.json({ files });
});

filesRoutes.post("/", async (c) => {
  const user = c.get("user")!;
  assertMultipart(c.req.header("content-type"));

  const limits = getUploadLimits(c.env);
  const declaredLength = Number(c.req.header("content-length"));
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > limits.maxUploadBytes + MULTIPART_OVERHEAD_ALLOWANCE
  ) {
    throw new AppError(
      413,
      "FILE_TOO_LARGE",
      `单个文件不能超过 ${Math.round(limits.maxUploadBytes / (1024 * 1024))} MiB`,
    );
  }

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    throw invalidMultipart();
  }

  const value = form.get("file");
  if (!(value instanceof File)) {
    throw badRequest("FILE_REQUIRED", "请在 file 字段选择一个文件");
  }

  const file = await uploadOwnFile(c.env, user.id, value);
  return c.json({ file }, 201);
});

filesRoutes.get("/:id", async (c) => {
  const user = c.get("user")!;
  const forceDownload = new URL(c.req.url).searchParams.get("download") === "1";
  const { row, object, disposition } = await openOwnFile(c.env, user.id, c.req.param("id"), forceDownload);
  const headers = new Headers({
    "Content-Type": row.content_type,
    "Content-Length": String(object.size),
    "Content-Disposition": buildContentDisposition(
      disposition,
      row.original_name,
      extensionForContentType(row.content_type),
    ),
    ETag: object.httpEtag,
    "Cache-Control": "private, no-store",
  });
  return new Response(object.body, { status: 200, headers });
});

filesRoutes.delete("/:id", async (c) => {
  const user = c.get("user")!;
  await deleteOwnFile(c.env, user.id, c.req.param("id"));
  return c.body(null, 204);
});
