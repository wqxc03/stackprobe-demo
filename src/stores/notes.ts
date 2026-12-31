import { ref } from "vue";
import { defineStore } from "pinia";
import type { CreateNotePayload, Note, UpdateNotePayload } from "../types/api";
import { errorMessage } from "../lib/format";
import * as notesApi from "../api/notes";

function sortNotes(list: Note[]): Note[] {
  return [...list].sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id),
  );
}

export const useNotesStore = defineStore("notes", () => {
  const notes = ref<Note[]>([]);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);

  async function fetchNotes(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      const payload = await notesApi.listNotes();
      notes.value = sortNotes(payload.notes);
    } catch (cause) {
      error.value = errorMessage(cause, "加载笔记失败");
      throw cause;
    } finally {
      loading.value = false;
    }
  }

  async function createNote(payload: CreateNotePayload): Promise<Note> {
    saving.value = true;
    error.value = null;
    try {
      const { note } = await notesApi.createNote(payload);
      notes.value = sortNotes([note, ...notes.value.filter((item) => item.id !== note.id)]);
      return note;
    } catch (cause) {
      error.value = errorMessage(cause, "创建笔记失败");
      throw cause;
    } finally {
      saving.value = false;
    }
  }

  async function updateNote(id: string, payload: UpdateNotePayload): Promise<Note> {
    saving.value = true;
    error.value = null;
    try {
      const { note } = await notesApi.updateNote(id, payload);
      notes.value = sortNotes(notes.value.map((item) => (item.id === id ? note : item)));
      return note;
    } catch (cause) {
      error.value = errorMessage(cause, "保存笔记失败");
      throw cause;
    } finally {
      saving.value = false;
    }
  }

  async function deleteNote(id: string): Promise<void> {
    saving.value = true;
    error.value = null;
    try {
      await notesApi.deleteNote(id);
      notes.value = notes.value.filter((item) => item.id !== id);
    } catch (cause) {
      error.value = errorMessage(cause, "删除笔记失败");
      throw cause;
    } finally {
      saving.value = false;
    }
  }

  return { notes, loading, saving, error, fetchNotes, createNote, updateNote, deleteNote };
});
