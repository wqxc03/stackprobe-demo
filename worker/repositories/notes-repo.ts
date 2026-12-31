export interface NoteRow {
  id: string;
  owner_id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export function toNote(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listNotesByOwner(
  db: D1Database,
  ownerId: string,
  limit = 100,
): Promise<Note[]> {
  const result = await db
    .prepare(
      `SELECT id, owner_id, title, content, created_at, updated_at
       FROM notes
       WHERE owner_id = ?
       ORDER BY updated_at DESC, id DESC
       LIMIT ?`,
    )
    .bind(ownerId, limit)
    .all<NoteRow>();
  return result.results.map(toNote);
}

export async function findNoteByIdForOwner(
  db: D1Database,
  id: string,
  ownerId: string,
): Promise<Note | null> {
  const row = await db
    .prepare(
      `SELECT id, owner_id, title, content, created_at, updated_at
       FROM notes
       WHERE id = ? AND owner_id = ?
       LIMIT 1`,
    )
    .bind(id, ownerId)
    .first<NoteRow>();
  return row ? toNote(row) : null;
}

export async function insertNote(db: D1Database, row: NoteRow): Promise<void> {
  await db
    .prepare(
      "INSERT INTO notes (id, owner_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(row.id, row.owner_id, row.title, row.content, row.created_at, row.updated_at)
    .run();
}

export async function updateNoteByIdForOwner(
  db: D1Database,
  id: string,
  ownerId: string,
  title: string,
  content: string,
  updatedAt: string,
): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE notes SET title = ?, content = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
    )
    .bind(title, content, updatedAt, id, ownerId)
    .run();
  return result.meta.changes > 0;
}

export async function deleteNoteByIdForOwner(
  db: D1Database,
  id: string,
  ownerId: string,
): Promise<boolean> {
  const result = await db
    .prepare("DELETE FROM notes WHERE id = ? AND owner_id = ?")
    .bind(id, ownerId)
    .run();
  return result.meta.changes > 0;
}
