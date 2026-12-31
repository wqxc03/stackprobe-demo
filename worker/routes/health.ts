import { Hono } from "hono";
import type { AppEnv } from "../types";
import { getRequestId } from "../lib/logger";
import { getStorageMode } from "../lib/storage";
import { getUploadLimits } from "../lib/upload-policy";

export const healthRoutes = new Hono<AppEnv>();

healthRoutes.get("/health", async (c) => {
  const env = c.env;
  const storageMode = getStorageMode(env);
  let databaseOk = false;
  let storageOk = false;

  try {
    const row = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    databaseOk = row?.ok === 1;
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "health_database_error",
        requestId: getRequestId(c),
        errorName: error instanceof Error ? error.name : "UnknownError",
      }),
    );
  }

  if (storageMode === "full") {
    if (env.FILES) {
      try {
        // A read-only probe confirms the binding is reachable without writing an object.
        await env.FILES.head("system/health-probe");
        storageOk = true;
      } catch (error) {
        console.error(
          JSON.stringify({
            level: "error",
            event: "health_storage_error",
            requestId: getRequestId(c),
            errorName: error instanceof Error ? error.name : "UnknownError",
          }),
        );
      }
    }
  }

  const storageDisabled = storageMode === "degraded";
  const storageHealthy = storageDisabled || storageOk;
  const coreHealthy = databaseOk && storageHealthy;
  const status = !coreHealthy ? "degraded" : storageDisabled ? "degraded" : "ok";
  const storageCheck = storageDisabled ? "disabled" : storageOk ? "ok" : "error";
  const runtimeNavigator = (
    globalThis as typeof globalThis & { navigator?: { userAgent?: string } }
  ).navigator;
  const userAgent = runtimeNavigator?.userAgent ?? "unknown";
  const runtime = userAgent.includes("Cloudflare-Workers")
    ? "Cloudflare-Workers"
    : userAgent;

  return c.json(
    {
      status,
      mode: storageMode,
      service: "stackprobe-api",
      runtime,
      environment: env.ENVIRONMENT ?? "development",
      timestamp: new Date().toISOString(),
      requestId: getRequestId(c),
      checks: {
        database: databaseOk ? "ok" : "error",
        storage: storageCheck,
      },
      limits: getUploadLimits(env),
    },
    coreHealthy ? 200 : 503,
  );
});
