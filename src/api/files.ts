import type { FileRecord } from "../types/api";
import { api } from "./http";

function filePath(id: string): string {
  return `/api/files/${encodeURIComponent(id)}`;
}

export function listFiles(): Promise<{ files: FileRecord[] }> {
  return api.get("/api/files");
}

export function uploadFile(file: File): Promise<{ file: FileRecord }> {
  const form = new FormData();
  form.append("file", file);
  return api.upload("/api/files", form);
}

export function deleteFile(id: string): Promise<void> {
  return api.delete(filePath(id));
}

export function fileInlineUrl(id: string): string {
  return filePath(id);
}

export function fileDownloadUrl(id: string): string {
  return `${filePath(id)}?download=1`;
}
