import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatDate,
  formatDateTime,
  initials,
  relativeTime,
} from "../../src/lib/format";

describe("format helpers", () => {
  it("formats byte counts with binary units used by the upload policy", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-10)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.0 KiB");
    expect(formatBytes(1536)).toBe("1.5 KiB");
    expect(formatBytes(1048576)).toBe("1.0 MiB");
    expect(formatBytes(26214400)).toBe("25.0 MiB");
    expect(formatBytes(1073741824)).toBe("1.0 GiB");
    expect(formatBytes(Number.NaN)).toBe("0 B");
  });

  it("formats ISO timestamps deterministically and tolerates invalid input", () => {
    expect(formatDateTime("2026-12-31T07:05:09.000Z")).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/,
    );
    expect(formatDate("2026-12-31T07:05:09.000Z")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(formatDateTime("not-a-date")).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
  });

  it("describes recent timestamps relative to a supplied clock", () => {
    const now = Date.parse("2026-12-31T12:00:00.000Z");
    expect(relativeTime("2026-12-31T11:59:30.000Z", now)).toBe("刚刚");
    expect(relativeTime("2026-12-31T11:55:00.000Z", now)).toBe("5 分钟前");
    expect(relativeTime("2026-12-31T10:00:00.000Z", now)).toBe("2 小时前");
    expect(relativeTime("2026-12-29T12:00:00.000Z", now)).toBe("2 天前");
    expect(relativeTime("2026-12-01T12:00:00.000Z", now)).toBe(
      formatDate("2026-12-01T12:00:00.000Z"),
    );
    expect(relativeTime("bad-date", now)).toBe("—");
  });

  it("derives compact avatar initials for Chinese and Latin names", () => {
    expect(initials("林舟")).toBe("林");
    expect(initials("alice")).toBe("A");
    expect(initials("   ")).toBe("栈");
  });
});
