import { notFound } from "../lib/errors";
import {
  deleteNoteByIdForOwner,
  findNoteByIdForOwner,
  insertNote,
  listNotesByOwner,
  updateNoteByIdForOwner,
  type Note,
} from "../repositories/notes-repo";

export interface CreateNoteInput {
  title: string;
  content: string;
}

export interface UpdateNoteInput {
  title?: string | undefined;
  content?: string | undefined;
}

function noteNotFound() {
  return notFound("NOTE_NOT_FOUND", "笔记不存在或无权访问");
}

export async function listOwnNotes(db: D1Database, ownerId: string): Promise<Note[]> {
  return listNotesByOwner(db, ownerId);
}

export async function createNote(
  db: D1Database,
  ownerId: string,
  input: CreateNoteInput,
): Promise<Note> {
  const now = new Date().toISOString();
  const row = {
    id: crypto.randomUUID(),
    owner_id: ownerId,
    title: input.title,
    content: input.content,
    created_at: now,
    updated_at: now,
  };
  await insertNote(db, row);
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    createdAt: now,
    updatedAt: now,
  };
}

export async function getOwnNote(
  db: D1Database,
  ownerId: string,
  noteId: string,
): Promise<Note> {
  const note = await findNoteByIdForOwner(db, noteId, ownerId);
  if (!note) {
    throw noteNotFound();
  }
  return note;
}

export async function updateOwnNote(
  db: D1Database,
  ownerId: string,
  noteId: string,
  input: UpdateNoteInput,
): Promise<Note> {
  const existing = await findNoteByIdForOwner(db, noteId, ownerId);
  if (!existing) {
    throw noteNotFound();
  }

  const title = input.title ?? existing.title;
  const content = input.content ?? existing.content;
  const updatedAt = new Date().toISOString();
  const changed = await updateNoteByIdForOwner(
    db,
    noteId,
    ownerId,
    title,
    content,
    updatedAt,
  );
  if (!changed) {
    throw noteNotFound();
  }
  return {
    id: existing.id,
    title,
    content,
    createdAt: existing.createdAt,
    updatedAt,
  };
}

export async function deleteOwnNote(
  db: D1Database,
  ownerId: string,
  noteId: string,
): Promise<void> {
  const deleted = await deleteNoteByIdForOwner(db, noteId, ownerId);
  if (!deleted) {
    throw noteNotFound();
  }
}
