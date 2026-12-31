import { Hono } from "hono";
import type { AppEnv } from "./types";
import {
  errorResponse,
  handleError,
  requestContext,
} from "./middleware/request-context";
import { csrfProtection } from "./middleware/csrf";
import { healthRoutes } from "./routes/health";
import { authRoutes } from "./routes/auth";
import { notesRoutes } from "./routes/notes";
import { adminRoutes } from "./routes/admin";
import { filesRoutes } from "./routes/files";

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use("*", requestContext);
  app.use("/api/*", csrfProtection);

  app.route("/api", healthRoutes);
  app.route("/api/auth", authRoutes);
  app.route("/api/notes", notesRoutes);
  app.route("/api/admin", adminRoutes);
  app.route("/api/files", filesRoutes);

  app.notFound((c) => {
    if (new URL(c.req.url).pathname.startsWith("/api/")) {
      return errorResponse(c, 404, "NOT_FOUND", "接口不存在");
    }
    return c.text("Not found", 404);
  });

  app.onError((error, c) => handleError(error, c));

  return app;
}

export const app = createApp();
