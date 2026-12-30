import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: { DATABASE_URL: "", CURSOR_APP_ID: "", VERCEL: "", TZ: "America/Los_Angeles" },
    hookTimeout: 30000,
    testTimeout: 30000,
    projects: [
      { extends: true, test: { name: "server", environment: "node", include: ["tests/**/*.test.ts"] } },
      { extends: true, test: { name: "ui", environment: "jsdom", include: ["tests/**/*.test.tsx"] } },
    ],
  },
});
