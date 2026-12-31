import { Hono } from "hono";
import type { AppEnv } from "../types";
import { adminOnly, requireAuth } from "../middleware/auth";
import { getAdminOverview } from "../services/admin-service";

export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use("*", requireAuth, adminOnly);

adminRoutes.get("/overview", async (c) => {
  const overview = await getAdminOverview(c.env.DB);
  return c.json(overview);
});
