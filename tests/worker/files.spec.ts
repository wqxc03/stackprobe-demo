import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { apiRequest } from "./helpers";
import { authedRequest, createTestAccount, type TestAccount } from "./fixtures";

const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_UPLOAD = 2 * 1024 * 1024;
const MAX_FILES = 20;
const MAX_STORAGE = 25 * 1024 * 1024;

interface FilePayload {
  id: string;
  name: string;
  contentType: string;
  size: number;
  createdAt: string;
}

function pngBytes(size = 64): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  bytes.fill(0x2a);
  bytes.set(PNG_HEADER.slice(0, Math.min(size, PNG_HEADER.length)));
  return bytes;
}

function jpegBytes(size = 32): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return bytes;
}

function webpBytes(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(32);
  bytes.set(new TextEncoder().encode("RIFF"));
  bytes.set([0x18, 0x00, 0x00, 0x00], 4);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  return bytes;
}

function pdfBytes(): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
}

function fileFrom(bytes: Uint8Array<ArrayBuffer>, name: string, type: string): File {
  return new File([bytes], name, { type });
}

function uploadForm(file: File | string, field = "file"): FormData {
  const form = new FormData();
  form.append(field, file as Blob | string);
  return form;
}

function upload(
  account: TestAccount,
  form: FormData,
): Promise<Response> {
  return authedRequest("/api/files", account.cookie, { method: "POST", body: form });
}

async function uploadOk(
  account: TestAccount,
  name = "测试图片.png",
  bytes = pngBytes(),
  type = "image/png",
): Promise<FilePayload> {
  const response = await upload(account, uploadForm(fileFrom(bytes, name, type)));
  expect(response.status).toBe(201);
  return ((await response.json()) as { file: FilePayload }).file;
}

async function storedObjects(account: TestAccount): Promise<R2Objects> {
  return env.FILES.list({ prefix: `uploads/${account.id}/`, limit: 100 });
}

async function uploadRowCount(account: TestAccount): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM uploads WHERE owner_id = ?")
    .bind(account.id)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

function expectErrorCode(body: unknown, code: string): void {
  expect((body as { error: { code: string } }).error.code).toBe(code);
}

describe("private files API", () => {
  it("requires authentication for list, upload, download and delete", async () => {
    const attempts = [
      apiRequest("/api/files"),
      apiRequest("/api/files", { method: "POST", body: uploadForm(fileFrom(pngBytes(), "a.png", "image/png")) }),
      apiRequest("/api/files/not-a-real-file"),
      apiRequest("/api/files/not-a-real-file", { method: "DELETE" }),
    ];

    for (const response of await Promise.all(attempts)) {
      expect(response.status).toBe(401);
      expectErrorCode(await response.json(), "UNAUTHORIZED");
    }
  });

  it("uploads to R2, lists, streams back with safe headers and deletes both object and metadata", async () => {
    const account = await createTestAccount("user", "files-lifecycle");
    const original = pngBytes(96);

    const uploaded = await upload(
      account,
      uploadForm(fileFrom(original, "测试图片.png", "image/png")),
    );
    expect(uploaded.status).toBe(201);
    const file = ((await uploaded.json()) as { file: FilePayload }).file;
    expect(file).toMatchObject({
      name: "测试图片.png",
      contentType: "image/png",
      size: original.byteLength,
    });
    expect(file.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(Number.isNaN(Date.parse(file.createdAt))).toBe(false);

    const row = await env.DB.prepare(
      "SELECT owner_id, object_key, original_name, content_type, size FROM uploads WHERE id = ?",
    )
      .bind(file.id)
      .first<{
        owner_id: string;
        object_key: string;
        original_name: string;
        content_type: string;
        size: number;
      }>();
    expect(row).toEqual({
      owner_id: account.id,
      object_key: `uploads/${account.id}/${file.id}.png`,
      original_name: "测试图片.png",
      content_type: "image/png",
      size: original.byteLength,
    });

    const object = await env.FILES.get(row!.object_key);
    expect(object).not.toBeNull();
    expect(object!.httpMetadata?.contentType).toBe("image/png");
    expect(new Uint8Array(await object!.arrayBuffer())).toEqual(original);

    const list = await authedRequest("/api/files", account.cookie);
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ files: [file] });

    const download = await authedRequest(`/api/files/${file.id}`, account.cookie);
    expect(download.status).toBe(200);
    expect(download.headers.get("content-type")).toBe("image/png");
    expect(download.headers.get("content-length")).toBe(String(original.byteLength));
    expect(download.headers.get("content-disposition")).toMatch(/^inline;/);
    expect(download.headers.get("content-disposition")).toContain(
      `filename*=UTF-8''${encodeURIComponent("测试图片.png")}`,
    );
    expect(download.headers.get("cache-control")).toBe("no-store");
    expect(download.headers.get("x-content-type-options")).toBe("nosniff");
    expect(download.headers.get("x-request-id")).toBeTruthy();
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(original);

    const attachment = await authedRequest(`/api/files/${file.id}?download=1`, account.cookie);
    expect(attachment.status).toBe(200);
    expect(attachment.headers.get("content-disposition")).toMatch(/^attachment;/);
    await attachment.arrayBuffer();

    const pdf = await upload(
      account,
      uploadForm(fileFrom(pdfBytes(), "验证文档.pdf", "application/pdf")),
    );
    expect(pdf.status).toBe(201);
    const pdfFile = ((await pdf.json()) as { file: FilePayload }).file;
    const pdfDownload = await authedRequest(`/api/files/${pdfFile.id}`, account.cookie);
    expect(pdfDownload.status).toBe(200);
    expect(pdfDownload.headers.get("content-type")).toBe("application/pdf");
    expect(pdfDownload.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(new Uint8Array(await pdfDownload.arrayBuffer())).toEqual(pdfBytes());

    const deleted = await authedRequest(`/api/files/${file.id}`, account.cookie, {
      method: "DELETE",
    });
    expect(deleted.status).toBe(204);
    expect(await env.FILES.get(row!.object_key)).toBeNull();
    const afterDelete = await env.DB.prepare("SELECT id FROM uploads WHERE id = ?")
      .bind(file.id)
      .first();
    expect(afterDelete).toBeNull();

    const gone = await authedRequest(`/api/files/${file.id}`, account.cookie);
    expect(gone.status).toBe(404);
    expectErrorCode(await gone.json(), "FILE_NOT_FOUND");
    const secondDelete = await authedRequest(`/api/files/${file.id}`, account.cookie, {
      method: "DELETE",
    });
    expect(secondDelete.status).toBe(404);
  });

  it("isolates files: another user or an admin gets 404 for read and delete", async () => {
    const alice = await createTestAccount("user", "files-alice");
    const bob = await createTestAccount("user", "files-bob");
    const admin = await createTestAccount("admin", "files-admin");
    const file = await uploadOk(alice, "只属于 Alice.png");

    for (const outsider of [bob, admin]) {
      const read = await authedRequest(`/api/files/${file.id}`, outsider.cookie);
      expect(read.status).toBe(404);
      expectErrorCode(await read.json(), "FILE_NOT_FOUND");
      const remove = await authedRequest(`/api/files/${file.id}`, outsider.cookie, {
        method: "DELETE",
      });
      expect(remove.status).toBe(404);
      const list = (await (await authedRequest("/api/files", outsider.cookie)).json()) as {
        files: FilePayload[];
      };
      expect(list.files).toEqual([]);
    }

    const stillReadable = await authedRequest(`/api/files/${file.id}`, alice.cookie);
    expect(stillReadable.status).toBe(200);
    await stillReadable.arrayBuffer();
    expect(await uploadRowCount(alice)).toBe(1);
    expect((await storedObjects(alice)).objects).toHaveLength(1);
  });

  it("rejects wrong media types, missing files, empty files, unsupported formats and magic mismatches", async () => {
    const account = await createTestAccount("user", "files-validation");
    const cases: Array<{ label: string; run: () => Promise<Response>; status: number; code: string }> = [
      {
        label: "non-multipart JSON",
        run: () =>
          authedRequest("/api/files", account.cookie, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          }),
        status: 415,
        code: "UNSUPPORTED_MEDIA_TYPE",
      },
      {
        label: "missing file field",
        run: () => upload(account, new FormData()),
        status: 400,
        code: "FILE_REQUIRED",
      },
      {
        label: "text value instead of a file",
        run: () => upload(account, uploadForm("just text")),
        status: 400,
        code: "FILE_REQUIRED",
      },
      {
        label: "empty file",
        run: () => upload(account, uploadForm(fileFrom(new Uint8Array(0), "empty.png", "image/png"))),
        status: 400,
        code: "EMPTY_FILE",
      },
      {
        label: "SVG",
        run: () =>
          upload(
            account,
            uploadForm(fileFrom(new TextEncoder().encode("<svg onload=alert(1)>"), "xss.svg", "image/svg+xml")),
          ),
        status: 415,
        code: "UNSUPPORTED_FILE_TYPE",
      },
      {
        label: "HTML",
        run: () =>
          upload(account, uploadForm(fileFrom(new TextEncoder().encode("<script>alert(1)</script>"), "xss.html", "text/html"))),
        status: 415,
        code: "UNSUPPORTED_FILE_TYPE",
      },
      {
        label: "executable MIME",
        run: () =>
          upload(account, uploadForm(fileFrom(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), "tool.exe", "application/x-msdownload"))),
        status: 415,
        code: "UNSUPPORTED_FILE_TYPE",
      },
      {
        label: "text renamed as PNG",
        run: () =>
          upload(account, uploadForm(fileFrom(new TextEncoder().encode("<svg></svg>"), "fake.png", "image/png"))),
        status: 415,
        code: "FILE_SIGNATURE_MISMATCH",
      },
      {
        label: "PNG bytes declared as JPEG",
        run: () => upload(account, uploadForm(fileFrom(pngBytes(), "mismatch.jpg", "image/jpeg"))),
        status: 415,
        code: "FILE_SIGNATURE_MISMATCH",
      },
      {
        label: "oversized by one byte",
        run: () => upload(account, uploadForm(fileFrom(pngBytes(MAX_UPLOAD + 1), "too-big.png", "image/png"))),
        status: 413,
        code: "FILE_TOO_LARGE",
      },
    ];

    for (const testCase of cases) {
      const response = await testCase.run();
      const body = await response.json();
      expect(response.status, testCase.label).toBe(testCase.status);
      expect((body as { error: { code: string } }).error.code, testCase.label).toBe(testCase.code);
    }

    expect(await uploadRowCount(account)).toBe(0);
    expect((await storedObjects(account)).objects).toHaveLength(0);

    const edge = await upload(
      account,
      uploadForm(fileFrom(pngBytes(MAX_UPLOAD), "exactly-2mib.png", "image/png")),
    );
    expect(edge.status).toBe(201);
    const edgeFile = ((await edge.json()) as { file: FilePayload }).file;
    expect(edgeFile.size).toBe(MAX_UPLOAD);

    const jpeg = await uploadOk(account, "照片.jpg", jpegBytes(), "image/jpeg");
    expect(jpeg.contentType).toBe("image/jpeg");
    const webp = await uploadOk(account, "插画.webp", webpBytes(), "image/webp");
    expect(webp.contentType).toBe("image/webp");
  });

  it("cleans up the R2 object if the D1 metadata insert fails", async () => {
    const account = await createTestAccount("user", "files-rollback");
    await env.DB.prepare(
      `CREATE TRIGGER force_upload_failure
       BEFORE INSERT ON uploads
       BEGIN
         SELECT RAISE(ABORT, 'forced metadata failure');
       END;`,
    ).run();

    try {
      const response = await upload(
        account,
        uploadForm(fileFrom(pngBytes(), "rollback.png", "image/png")),
      );
      expect(response.status).toBe(500);
      const body = (await response.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("INTERNAL_ERROR");
      expect(body.error.message).not.toContain("forced");
      expect(await uploadRowCount(account)).toBe(0);
      expect((await storedObjects(account)).objects).toHaveLength(0);
    } finally {
      await env.DB.prepare("DROP TRIGGER IF EXISTS force_upload_failure").run();
    }
  });

  it("enforces the per-user file count limit and frees capacity after deletion", async () => {
    const account = await createTestAccount("user", "files-count-quota");
    for (let index = 0; index < MAX_FILES; index += 1) {
      await uploadOk(account, `quota-${index}.png`);
    }

    const rejected = await upload(
      account,
      uploadForm(fileFrom(pngBytes(), "one-too-many.png", "image/png")),
    );
    expect(rejected.status).toBe(409);
    expectErrorCode(await rejected.json(), "FILE_COUNT_LIMIT");
    expect(await uploadRowCount(account)).toBe(MAX_FILES);

    const list = (await (await authedRequest("/api/files", account.cookie)).json()) as {
      files: FilePayload[];
    };
    expect(list.files).toHaveLength(MAX_FILES);
    const deleted = await authedRequest(`/api/files/${list.files[0]!.id}`, account.cookie, {
      method: "DELETE",
    });
    expect(deleted.status).toBe(204);
    await uploadOk(account, "after-delete.png");
    expect(await uploadRowCount(account)).toBe(MAX_FILES);
  });

  it("enforces the per-user storage quota at the exact 25 MiB boundary", async () => {
    const account = await createTestAccount("user", "files-storage-quota");
    const twoMiB = pngBytes(MAX_UPLOAD);

    for (let index = 0; index < 12; index += 1) {
      await uploadOk(account, `chunk-${index}.png`, twoMiB);
    }

    const over = await upload(
      account,
      uploadForm(fileFrom(twoMiB, "would-exceed.png", "image/png")),
    );
    expect(over.status).toBe(413);
    expectErrorCode(await over.json(), "STORAGE_QUOTA_EXCEEDED");
    expect(await uploadRowCount(account)).toBe(12);

    const oneMiB = pngBytes(1024 * 1024);
    await uploadOk(account, "fills-exactly-25mib.png", oneMiB);
    const total = await env.DB.prepare("SELECT COALESCE(SUM(size), 0) AS bytes FROM uploads WHERE owner_id = ?")
      .bind(account.id)
      .first<{ bytes: number }>();
    expect(total?.bytes).toBe(MAX_STORAGE);

    const evenOneMore = await upload(
      account,
      uploadForm(fileFrom(pngBytes(1024), "one-kib-too-much.png", "image/png")),
    );
    expect(evenOneMore.status).toBe(413);
    expectErrorCode(await evenOneMore.json(), "STORAGE_QUOTA_EXCEEDED");
    expect(await uploadRowCount(account)).toBe(13);
  });
});
