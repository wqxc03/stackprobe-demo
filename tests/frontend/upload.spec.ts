import { describe, expect, it } from "vitest";
import { validateUploadCandidate } from "../../src/lib/upload";

const limits = {
  maxUploadBytes: 2 * 1024 * 1024,
  maxFilesPerUser: 20,
  maxStoragePerUserBytes: 25 * 1024 * 1024,
};

function candidate(name: string, type: string, size: number) {
  return { name, type, size };
}

describe("validateUploadCandidate", () => {
  it("accepts each of the four server-supported formats within the size limit", () => {
    expect(validateUploadCandidate(candidate("a.png", "image/png", 1024), limits)).toBeNull();
    expect(validateUploadCandidate(candidate("a.jpeg", "image/jpeg", 1024), limits)).toBeNull();
    expect(validateUploadCandidate(candidate("a.webp", "image/webp", 1024), limits)).toBeNull();
    expect(validateUploadCandidate(candidate("a.pdf", "application/pdf", 1024), limits)).toBeNull();
    expect(validateUploadCandidate(candidate("edge.png", "image/png", limits.maxUploadBytes), limits)).toBeNull();
  });

  it("rejects empty, oversized and disallowed file types with human-readable messages", () => {
    expect(validateUploadCandidate(candidate("empty.png", "image/png", 0), limits)).toContain("空文件");
    expect(validateUploadCandidate(candidate("big.png", "image/png", limits.maxUploadBytes + 1), limits)).toContain("2 MiB");
    expect(validateUploadCandidate(candidate("xss.svg", "image/svg+xml", 10), limits)).toContain("PNG");
    expect(validateUploadCandidate(candidate("page.html", "text/html", 10), limits)).toContain("PNG");
    expect(validateUploadCandidate(candidate("script.exe", "application/x-msdownload", 10), limits)).toContain("PNG");
    expect(validateUploadCandidate(candidate("unknown.bin", "", 10), limits)).toContain("PNG");
  });
});
