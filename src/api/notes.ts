import type { CreateNotePayload, Note, UpdateNotePayload } from "../types/api";
import { api } from "./http";

function notePath(id: string): string {
  return `/api/notes/${encodeURIComponent(id)}`;
}

export function listNotes(): Promise<{ notes: Note[] }> {
  return api.get("/api/notes");
}

export function createNote(payload: CreateNotePayload): Promise<{ note: Note }> {
  return api.post("/api/notes", payload);
}

export function updateNote(id: string, payload: UpdateNotePayload): Promise<{ note: Note }> {
  return api.patch(notePath(id), payload);
}

export function deleteNote(id: string): Promise<void> {
  return api.delete(notePath(id));
}
