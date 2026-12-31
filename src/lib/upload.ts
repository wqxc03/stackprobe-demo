import type { UploadLimits } from "../types/api";

export const DEFAULT_UPLOAD_LIMITS: UploadLimits = {
  maxUploadBytes: 2 * 1024 * 1024,
  maxFilesPerUser: 20,
  maxStoragePerUserBytes: 25 * 1024 * 1024,
};

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
] as const;

export function validateUploadCandidate(
  file: { name: string; type: string; size: number },
  limits: Pick<UploadLimits, "maxUploadBytes">,
): string | null {
  if (file.size <= 0) {
    return "不能上传空文件，请重新选择。";
  }
  if (file.size > limits.maxUploadBytes) {
    const mebibytes = limits.maxUploadBytes / (1024 * 1024);
    return `单个文件不能超过 ${mebibytes} MiB，当前文件为 ${(file.size / (1024 * 1024)).toFixed(1)} MiB。`;
  }
  const mime = (file.type.split(";", 1)[0] ?? "").trim().toLowerCase();
  if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(mime)) {
    return "仅支持 PNG、JPEG、WebP 图片或 PDF 文档；SVG、HTML 和其他格式不会上传。";
  }
  return null;
}
