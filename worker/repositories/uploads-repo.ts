export interface UploadRow {
  id: string;
  owner_id: string;
  object_key: string;
  original_name: string;
  content_type: string;
  size: number;
  created_at: string;
}

export interface FileRecord {
  id: string;
  name: string;
  contentType: string;
  size: number;
  createdAt: string;
}

export interface UploadUsage {
  count: number;
  bytes: number;
}

export function toFileRecord(row: UploadRow): FileRecord {
  return {
    id: row.id,
    name: row.original_name,
    contentType: row.content_type,
    size: row.size,
    createdAt: row.created_at,
  };
}

export async function listUploadsByOwner(
  db: D1Database,
  ownerId: string,
  limit = 100,
): Promise<FileRecord[]> {
  const result = await db
    .prepare(
      `SELECT id, owner_id, object_key, original_name, content_type, size, created_at
       FROM uploads
       WHERE owner_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
    )
    .bind(ownerId, limit)
    .all<UploadRow>();
  return result.results.map(toFileRecord);
}

export async function findUploadByIdForOwner(
  db: D1Database,
  id: string,
  ownerId: string,
): Promise<UploadRow | null> {
  return db
    .prepare(
      `SELECT id, owner_id, object_key, original_name, content_type, size, created_at
       FROM uploads
       WHERE id = ? AND owner_id = ?
       LIMIT 1`,
    )
    .bind(id, ownerId)
    .first<UploadRow>();
}

export async function getUploadUsage(
  db: D1Database,
  ownerId: string,
): Promise<UploadUsage> {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM uploads WHERE owner_id = ?",
    )
    .bind(ownerId)
    .first<{ count: number; bytes: number }>();
  return {
    count: Number(row?.count ?? 0),
    bytes: Number(row?.bytes ?? 0),
  };
}

export async function insertUpload(db: D1Database, row: UploadRow): Promise<void> {
  await db
    .prepare(
      `INSERT INTO uploads (id, owner_id, object_key, original_name, content_type, size, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      row.id,
      row.owner_id,
      row.object_key,
      row.original_name,
      row.content_type,
      row.size,
      row.created_at,
    )
    .run();
}

export async function deleteUploadByIdForOwner(
  db: D1Database,
  id: string,
  ownerId: string,
): Promise<boolean> {
  const result = await db
    .prepare("DELETE FROM uploads WHERE id = ? AND owner_id = ?")
    .bind(id, ownerId)
    .run();
  return result.meta.changes > 0;
}
