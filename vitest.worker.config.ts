import {
  cloudflareTest,
  readD1Migrations,
} from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      const migrations = await readD1Migrations("./migrations");

      return {
        remoteBindings: false,
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            ADMIN_INVITE_CODE: "local-test-admin-code",
            ENVIRONMENT: "test",
            MAX_UPLOAD_BYTES: "2097152",
            MAX_FILES_PER_USER: "20",
            MAX_STORAGE_PER_USER_BYTES: "26214400",
          },
        },
      };
    }),
  ],
  test: {
    include: ["tests/worker/**/*.spec.ts"],
    setupFiles: ["./tests/worker/setup.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
