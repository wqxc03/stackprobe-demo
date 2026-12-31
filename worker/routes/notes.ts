import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { readJson } from "../lib/validation";
import { requireAuth } from "../middleware/auth";
import {
  createNote,
  deleteOwnNote,
  getOwnNote,
  listOwnNotes,
  updateOwnNote,
} from "../services/note-service";

const titleSchema = z
  .string()
  .trim()
  .min(1, "请输入笔记标题")
  .max(100, "标题不能超过 100 个字符");

const contentSchema = z
  .string()
  .trim()
  .min(1, "请输入笔记内容")
  .max(5000, "笔记内容不能超过 5000 个字符");

const createNoteSchema = z.object({
  title: titleSchema,
  content: contentSchema,
});

const updateNoteSchema = z
  .object({
    title: titleSchema.optional(),
    content: contentSchema.optional(),
  })
  .refine((value) => value.title !== undefined || value.content !== undefined, {
    message: "至少提供标题或正文中的一项",
  });

export const notesRoutes = new Hono<AppEnv>();
notesRoutes.use("*", requireAuth);

notesRoutes.get("/", async (c) => {
  const user = c.get("user")!;
  const notes = await listOwnNotes(c.env.DB, user.id);
  return c.json({ notes });
});

notesRoutes.post("/", async (c) => {
  const user = c.get("user")!;
  const input = await readJson(c.req.raw, createNoteSchema);
  const note = await createNote(c.env.DB, user.id, input);
  return c.json({ note }, 201);
});

notesRoutes.get("/:id", async (c) => {
  const user = c.get("user")!;
  const note = await getOwnNote(c.env.DB, user.id, c.req.param("id"));
  return c.json({ note });
});

notesRoutes.patch("/:id", async (c) => {
  const user = c.get("user")!;
  const input = await readJson(c.req.raw, updateNoteSchema);
  const note = await updateOwnNote(c.env.DB, user.id, c.req.param("id"), input);
  return c.json({ note });
});

notesRoutes.delete("/:id", async (c) => {
  const user = c.get("user")!;
  await deleteOwnNote(c.env.DB, user.id, c.req.param("id"));
  return c.body(null, 204);
});
