import type { AppBindings } from "../types";
import { badRequest, unsupportedMediaType } from "./errors";

export interface UploadLimits {
  maxUploadBytes: number;
  maxFilesPerUser: number;
  maxStoragePerUserBytes: number;
}

export const DEFAULT_LIMITS: UploadLimits = {
  maxUploadBytes: 2 * 1024 * 1024,
  maxFilesPerUser: 20,
  maxStoragePerUserBytes: 25 * 1024 * 1024,
};

function positiveInteger(value: string | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function getUploadLimits(
  env: Pick<AppBindings, "MAX_UPLOAD_BYTES" | "MAX_FILES_PER_USER" | "MAX_STORAGE_PER_USER_BYTES">,
): UploadLimits {
  return {
    maxUploadBytes: positiveInteger(env.MAX_UPLOAD_BYTES, DEFAULT_LIMITS.maxUploadBytes),
    maxFilesPerUser: positiveInteger(env.MAX_FILES_PER_USER, DEFAULT_LIMITS.maxFilesPerUser),
    maxStoragePerUserBytes: positiveInteger(
      env.MAX_STORAGE_PER_USER_BYTES,
      DEFAULT_LIMITS.maxStoragePerUserBytes,
    ),
  };
}

export interface AllowedFileSpec {
  ext: "png" | "jpg" | "webp" | "pdf";
  kind: "image" | "pdf";
  contentType: string;
}

function startsWithBytes(bytes: Uint8Array, expected: number[], offset = 0): boolean {
  if (bytes.length < offset + expected.length) {
    return false;
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (bytes[offset + index] !== expected[index]) {
      return false;
    }
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.length < offset + text.length) {
    return false;
  }
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) {
      return false;
    }
  }
  return true;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function normalizeContentType(value: string): string {
  return (value.split(";", 1)[0] ?? "").trim().toLowerCase();
}

/**
 * Accepts only four deliberately chosen formats and verifies the file signature
 * (magic bytes) as well as the browser-declared MIME type. SVG and HTML are never allowed.
 */
export function validateUploadType(declaredType: string, bytes: Uint8Array): AllowedFileSpec {
  const contentType = normalizeContentType(declaredType);

  if (contentType === "image/png") {
    if (!startsWithBytes(bytes, PNG_SIGNATURE)) {
      throw unsupportedMediaType("FILE_SIGNATURE_MISMATCH", "文件内容与声明的 PNG 格式不一致");
    }
    return { ext: "png", kind: "image", contentType };
  }
  if (contentType === "image/jpeg") {
    if (!startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
      throw unsupportedMediaType("FILE_SIGNATURE_MISMATCH", "文件内容与声明的 JPEG 格式不一致");
    }
    return { ext: "jpg", kind: "image", contentType };
  }
  if (contentType === "image/webp") {
    if (!asciiAt(bytes, 0, "RIFF") || !asciiAt(bytes, 8, "WEBP")) {
      throw unsupportedMediaType("FILE_SIGNATURE_MISMATCH", "文件内容与声明的 WebP 格式不一致");
    }
    return { ext: "webp", kind: "image", contentType };
  }
  if (contentType === "application/pdf") {
    if (!asciiAt(bytes, 0, "%PDF-")) {
      throw unsupportedMediaType("FILE_SIGNATURE_MISMATCH", "文件内容与声明的 PDF 格式不一致");
    }
    return { ext: "pdf", kind: "pdf", contentType };
  }

  throw unsupportedMediaType(
    "UNSUPPORTED_FILE_TYPE",
    "仅支持 PNG、JPEG、WebP 图片或 PDF 文档",
  );
}

export function sanitizeFilename(input: string, fallbackExtension: string): string {
  const base = input.replace(/\\/g, "/").split("/").pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .replace(/[. ]+$/g, "");
  const shortened = [...cleaned].slice(0, 120).join("");
  return shortened || `file.${fallbackExtension}`;
}

function encodeRFC5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function buildContentDisposition(
  disposition: "inline" | "attachment",
  filename: string,
  fallbackExtension: string,
): string {
  return `${disposition}; filename="upload.${fallbackExtension}"; filename*=UTF-8''${encodeRFC5987(filename)}`;
}

export function extensionForContentType(contentType: string): string {
  switch (contentType) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "application/pdf":
      return "pdf";
    default:
      return "bin";
  }
}

export function assertMultipart(contentType: string | undefined): void {
  const normalized = (contentType ?? "").toLowerCase();
  if (!normalized.startsWith("multipart/form-data")) {
    throw unsupportedMediaType("UNSUPPORTED_MEDIA_TYPE", "上传接口只接受 multipart/form-data");
  }
}

export function invalidMultipart(): Error {
  return badRequest("INVALID_MULTIPART", "无法解析上传表单");
}
