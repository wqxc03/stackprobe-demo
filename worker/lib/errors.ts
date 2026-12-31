import type { ErrorStatus } from "../types";

export class AppError extends Error {
  readonly status: ErrorStatus;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    status: ErrorStatus,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(
  code: string,
  message: string,
  details?: unknown,
): AppError {
  return new AppError(400, code, message, details);
}

export function unauthorized(message = "请先登录后再操作"): AppError {
  return new AppError(401, "UNAUTHORIZED", message);
}

export function forbidden(message = "当前账号没有执行该操作的权限"): AppError {
  return new AppError(403, "FORBIDDEN", message);
}

export function notFound(code = "NOT_FOUND", message = "请求的资源不存在"): AppError {
  return new AppError(404, code, message);
}

export function conflict(code: string, message: string): AppError {
  return new AppError(409, code, message);
}

export function payloadTooLarge(message: string): AppError {
  return new AppError(413, "PAYLOAD_TOO_LARGE", message);
}

export function unsupportedMediaType(code: string, message: string): AppError {
  return new AppError(415, code, message);
}

export function serviceUnavailable(code: string, message: string): AppError {
  return new AppError(503, code, message);
}
