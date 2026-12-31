import type { AppBindings } from "../types";
import { AppError, badRequest, conflict, notFound } from "../lib/errors";
import { logEvent } from "../lib/logger";
import {
  getUploadLimits,
  normalizeContentType,
  sanitizeFilename,
  validateUploadType,
} from "../lib/upload-policy";
import {
  deleteUploadByIdForOwner,
  findUploadByIdForOwner,
  getUploadUsage,
  insertUpload,
  listUploadsByOwner,
  toFileRecord,
  type FileRecord,
  type UploadRow,
} from "../repositories/uploads-repo";

function fileNotFound(): AppError {
  return notFound("FILE_NOT_FOUND", "文件不存在或无权访问");
}

function storageUnavailable(): AppError {
  return new AppError(503, "STORAGE_UNAVAILABLE", "对象存储暂时不可用，请稍后重试");
}

function logStorageFailure(operation: string, ownerId: string, error: unknown): void {
  logEvent("error", "storage_operation_failed", {
    operation,
    ownerId,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
}

export async function listOwnFiles(
  env: AppBindings,
  ownerId: string,
): Promise<FileRecord[]> {
  return listUploadsByOwner(env.DB, ownerId);
}

export async function uploadOwnFile(
  env: AppBindings,
  ownerId: string,
  file: File,
): Promise<FileRecord> {
  if (file.size === 0) {
    throw badRequest("EMPTY_FILE", "不能上传空文件");
  }

  const limits = getUploadLimits(env);
  if (file.size > limits.maxUploadBytes) {
    throw new AppError(
      413,
      "FILE_TOO_LARGE",
      `单个文件不能超过 ${Math.round(limits.maxUploadBytes / (1024 * 1024))} MiB`,
    );
  }

  const declaredType = normalizeContentType(file.type);
  const payload = await file.arrayBuffer();
  if (payload.byteLength === 0) {
    throw badRequest("EMPTY_FILE", "不能上传空文件");
  }
  if (payload.byteLength > limits.maxUploadBytes) {
    throw new AppError(
      413,
      "FILE_TOO_LARGE",
      `单个文件不能超过 ${Math.round(limits.maxUploadBytes / (1024 * 1024))} MiB`,
    );
  }

  // Throws 415 UNSUPPORTED_FILE_TYPE or FILE_SIGNATURE_MISMATCH before any write.
  const spec = validateUploadType(declaredType, new Uint8Array(payload));

  const usage = await getUploadUsage(env.DB, ownerId);
  if (usage.count >= limits.maxFilesPerUser) {
    throw conflict(
      "FILE_COUNT_LIMIT",
      `每个账号最多保留 ${limits.maxFilesPerUser} 个文件，请先删除不需要的文件`,
    );
  }
  if (usage.bytes + payload.byteLength > limits.maxStoragePerUserBytes) {
    throw payloadTooLargeWithCode(
      "STORAGE_QUOTA_EXCEEDED",
      `账号文件存储空间不足：上限 ${Math.round(limits.maxStoragePerUserBytes / (1024 * 1024))} MiB，已用 ${(usage.bytes / (1024 * 1024)).toFixed(1)} MiB`,
    );
  }

  const id = crypto.randomUUID();
  const objectKey = `uploads/${ownerId}/${id}.${spec.ext}`;
  const filename = sanitizeFilename(file.name, spec.ext);
  const createdAt = new Date().toISOString();
  const row: UploadRow = {
    id,
    owner_id: ownerId,
    object_key: objectKey,
    original_name: filename,
    content_type: spec.contentType,
    size: payload.byteLength,
    created_at: createdAt,
  };

  try {
    await env.FILES.put(objectKey, payload, {
      httpMetadata: {
        contentType: spec.contentType,
        cacheControl: "private, no-store",
      },
      customMetadata: {
        ownerId,
        uploadId: id,
      },
    });
  } catch (error) {
    logStorageFailure("upload", ownerId, error);
    throw storageUnavailable();
  }

  try {
    await insertUpload(env.DB, row);
  } catch (error) {
    // Compensating action: never leave an orphan object when metadata persistence fails.
    try {
      await env.FILES.delete(objectKey);
    } catch (cleanupError) {
      logEvent("error", "upload_rollback_failed", {
        ownerId,
        uploadId: id,
        errorName: cleanupError instanceof Error ? cleanupError.name : "UnknownError",
      });
    }
    throw error;
  }

  return toFileRecord(row);
}

function payloadTooLargeWithCode(code: string, message: string): AppError {
  return new AppError(413, code, message);
}

export interface FileDownload {
  record: FileRecord;
  row: UploadRow;
  object: R2ObjectBody;
  disposition: "inline" | "attachment";
}

export async function openOwnFile(
  env: AppBindings,
  ownerId: string,
  fileId: string,
  forceDownload: boolean,
): Promise<FileDownload> {
  const row = await findUploadByIdForOwner(env.DB, fileId, ownerId);
  if (!row) {
    throw fileNotFound();
  }
  let object: R2ObjectBody | null;
  try {
    object = await env.FILES.get(row.object_key);
  } catch (error) {
    logStorageFailure("download", ownerId, error);
    throw storageUnavailable();
  }
  if (!object) {
    throw fileNotFound();
  }
  return {
    record: toFileRecord(row),
    row,
    object,
    disposition: forceDownload || row.content_type === "application/pdf" ? "attachment" : "inline",
  };
}

export async function deleteOwnFile(
  env: AppBindings,
  ownerId: string,
  fileId: string,
): Promise<void> {
  const row = await findUploadByIdForOwner(env.DB, fileId, ownerId);
  if (!row) {
    throw fileNotFound();
  }

  // Delete the object first. If storage is unavailable, keep the metadata row for a retry.
  try {
    await env.FILES.delete(row.object_key);
  } catch (error) {
    logStorageFailure("delete", ownerId, error);
    throw storageUnavailable();
  }
  const deleted = await deleteUploadByIdForOwner(env.DB, fileId, ownerId);
  if (!deleted) {
    throw fileNotFound();
  }
}
