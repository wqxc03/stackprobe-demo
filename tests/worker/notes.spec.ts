import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { apiRequest } from "./helpers";
import { authedRequest, createTestAccount, jsonRequest } from "./fixtures";

interface NotePayload {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

describe("private notes API", () => {
  it("requires authentication for every notes endpoint", async () => {
    const attempts = [
      apiRequest("/api/notes"),
      apiRequest("/api/notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "匿名", content: "不应创建" }),
      }),
      apiRequest("/api/notes/not-a-real-id"),
      apiRequest("/api/notes/not-a-real-id", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "篡改" }),
      }),
      apiRequest("/api/notes/not-a-real-id", { method: "DELETE" }),
    ];

    for (const response of await Promise.all(attempts)) {
      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe("UNAUTHORIZED");
    }
  });

  it("creates, lists, reads, updates and deletes a note owned by the caller", async () => {
    const alice = await createTestAccount("user", "notes-alice");

    const created = await jsonRequest(
      "/api/notes",
      "POST",
      {
        title: "  第一条验证笔记  ",
        content: "D1 持久化的内容\n第二行",
        ownerId: "forged-owner",
      },
      alice.cookie,
    );
    expect(created.status).toBe(201);
    const note = ((await created.json()) as { note: NotePayload }).note;
    expect(note.title).toBe("第一条验证笔记");
    expect(note.content).toBe("D1 持久化的内容\n第二行");
    expect(note.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(Number.isNaN(Date.parse(note.createdAt))).toBe(false);
    expect(note.updatedAt).toBe(note.createdAt);

    const row = await env.DB.prepare("SELECT owner_id, title FROM notes WHERE id = ?")
      .bind(note.id)
      .first<{ owner_id: string; title: string }>();
    expect(row).toEqual({ owner_id: alice.id, title: "第一条验证笔记" });

    const listed = await authedRequest("/api/notes", alice.cookie);
    expect(listed.status).toBe(200);
    const listBody = (await listed.json()) as { notes: NotePayload[] };
    expect(listBody.notes.map((item) => item.id)).toContain(note.id);
    expect(listBody.notes[0]).toEqual(note);

    const read = await authedRequest(`/api/notes/${note.id}`, alice.cookie);
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual({ note });

    const updated = await jsonRequest(
      `/api/notes/${note.id}`,
      "PATCH",
      { title: "更新后的标题", content: "更新后的正文" },
      alice.cookie,
    );
    expect(updated.status).toBe(200);
    const updatedNote = ((await updated.json()) as { note: NotePayload }).note;
    expect(updatedNote).toMatchObject({
      id: note.id,
      title: "更新后的标题",
      content: "更新后的正文",
      createdAt: note.createdAt,
    });
    expect(Number.isNaN(Date.parse(updatedNote.updatedAt))).toBe(false);

    const deleted = await authedRequest(`/api/notes/${note.id}`, alice.cookie, {
      method: "DELETE",
    });
    expect(deleted.status).toBe(204);

    const gone = await authedRequest(`/api/notes/${note.id}`, alice.cookie);
    expect(gone.status).toBe(404);
    expect(((await gone.json()) as { error: { code: string } }).error.code).toBe("NOTE_NOT_FOUND");

    const again = await authedRequest(`/api/notes/${note.id}`, alice.cookie, {
      method: "DELETE",
    });
    expect(again.status).toBe(404);
  });

  it("isolates notes between users: another user gets 404 for read, update and delete", async () => {
    const alice = await createTestAccount("user", "iso-alice");
    const bob = await createTestAccount("user", "iso-bob");
    const admin = await createTestAccount("admin", "iso-admin");

    const created = await jsonRequest(
      "/api/notes",
      "POST",
      { title: "Alice 的私密笔记", content: "只有 Alice 可以读写" },
      alice.cookie,
    );
    const note = ((await created.json()) as { note: NotePayload }).note;

    for (const outsider of [bob, admin]) {
      const read = await authedRequest(`/api/notes/${note.id}`, outsider.cookie);
      expect(read.status).toBe(404);
      const patch = await jsonRequest(
        `/api/notes/${note.id}`,
        "PATCH",
        { title: "被越权修改" },
        outsider.cookie,
      );
      expect(patch.status).toBe(404);
      const remove = await authedRequest(`/api/notes/${note.id}`, outsider.cookie, {
        method: "DELETE",
      });
      expect(remove.status).toBe(404);
    }

    const stillThere = await authedRequest(`/api/notes/${note.id}`, alice.cookie);
    expect(stillThere.status).toBe(200);
    expect(((await stillThere.json()) as { note: NotePayload }).note.title).toBe("Alice 的私密笔记");
    const bobList = (await (await authedRequest("/api/notes", bob.cookie)).json()) as {
      notes: NotePayload[];
    };
    expect(bobList.notes).toEqual([]);
  });

  it("validates title/content bounds and partial updates", async () => {
    const account = await createTestAccount("user", "notes-validation");

    const empty = await jsonRequest("/api/notes", "POST", { title: "   ", content: "" }, account.cookie);
    expect(empty.status).toBe(400);
    const emptyError = (await empty.json()) as {
      error: { code: string; details: { fields: Record<string, string> } };
    };
    expect(emptyError.error.code).toBe("VALIDATION_ERROR");
    expect(emptyError.error.details.fields.title).toBeTypeOf("string");
    expect(emptyError.error.details.fields.content).toBeTypeOf("string");

    const tooLongTitle = await jsonRequest(
      "/api/notes",
      "POST",
      { title: "x".repeat(101), content: "合法正文" },
      account.cookie,
    );
    expect(tooLongTitle.status).toBe(400);

    const tooLongContent = await jsonRequest(
      "/api/notes",
      "POST",
      { title: "合法标题", content: "文".repeat(5001) },
      account.cookie,
    );
    expect(tooLongContent.status).toBe(400);

    const created = await jsonRequest(
      "/api/notes",
      "POST",
      { title: "用于 PATCH 校验", content: "原始正文" },
      account.cookie,
    );
    const note = ((await created.json()) as { note: NotePayload }).note;

    const emptyPatch = await jsonRequest(`/api/notes/${note.id}`, "PATCH", {}, account.cookie);
    expect(emptyPatch.status).toBe(400);

    const blankPatch = await jsonRequest(`/api/notes/${note.id}`, "PATCH", { title: " " }, account.cookie);
    expect(blankPatch.status).toBe(400);

    const patchContentOnly = await jsonRequest(
      `/api/notes/${note.id}`,
      "PATCH",
      { content: "只修改正文" },
      account.cookie,
    );
    expect(patchContentOnly.status).toBe(200);
    const patched = ((await patchContentOnly.json()) as { note: NotePayload }).note;
    expect(patched.title).toBe("用于 PATCH 校验");
    expect(patched.content).toBe("只修改正文");
  });
});
