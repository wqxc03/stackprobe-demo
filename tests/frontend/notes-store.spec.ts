import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "../../src/types/api";

vi.mock("../../src/api/notes", () => ({
  listNotes: vi.fn(),
  createNote: vi.fn(),
  updateNote: vi.fn(),
  deleteNote: vi.fn(),
}));

import * as notesApi from "../../src/api/notes";
import { useNotesStore } from "../../src/stores/notes";

const older: Note = {
  id: "n-old",
  title: "旧笔记",
  content: "旧内容",
  createdAt: "2026-12-31T07:00:00.000Z",
  updatedAt: "2026-12-31T07:00:00.000Z",
};
const newer: Note = {
  id: "n-new",
  title: "新笔记",
  content: "新内容",
  createdAt: "2026-12-31T07:05:00.000Z",
  updatedAt: "2026-12-31T07:05:00.000Z",
};

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
});

describe("notes store", () => {
  it("loads notes in newest-updated-first order", async () => {
    vi.mocked(notesApi.listNotes).mockResolvedValue({ notes: [older, newer] });
    const store = useNotesStore();
    await store.fetchNotes();
    expect(store.notes.map((note) => note.id)).toEqual(["n-new", "n-old"]);
    expect(store.loading).toBe(false);
    expect(store.error).toBeNull();
  });

  it("creates, updates and removes notes while keeping the local list sorted", async () => {
    vi.mocked(notesApi.listNotes).mockResolvedValue({ notes: [older] });
    vi.mocked(notesApi.createNote).mockResolvedValue({ note: newer });
    const edited: Note = { ...older, title: "改过的旧笔记", updatedAt: "2026-12-31T07:10:00.000Z" };
    vi.mocked(notesApi.updateNote).mockResolvedValue({ note: edited });
    vi.mocked(notesApi.deleteNote).mockResolvedValue(undefined);
    const store = useNotesStore();
    await store.fetchNotes();

    const created = await store.createNote({ title: newer.title, content: newer.content });
    expect(created).toEqual(newer);
    expect(store.notes.map((note) => note.id)).toEqual(["n-new", "n-old"]);

    const updated = await store.updateNote(older.id, { title: edited.title, content: edited.content });
    expect(updated).toEqual(edited);
    expect(store.notes.map((note) => note.id)).toEqual(["n-old", "n-new"]);
    expect(store.notes[0]!.title).toBe("改过的旧笔记");

    await store.deleteNote(newer.id);
    expect(notesApi.deleteNote).toHaveBeenCalledWith("n-new");
    expect(store.notes.map((note) => note.id)).toEqual(["n-old"]);
  });

  it("captures a readable error message and rethrows so the page can react", async () => {
    vi.mocked(notesApi.listNotes).mockRejectedValue(new Error("D1 unavailable"));
    const store = useNotesStore();
    await expect(store.fetchNotes()).rejects.toThrow("D1 unavailable");
    expect(store.error).toBe("D1 unavailable");
    expect(store.loading).toBe(false);
  });
});
