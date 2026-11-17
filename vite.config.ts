/// <reference types="vitest/config" />
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  server: { port: 5173 },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    css: false,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      // Core business logic: cost math, validation, filtering, stats, notifications, i18n and the backend rules.
      include: [
        "src/lib/share-math.ts",
        "src/lib/validation.ts",
        "src/lib/filters.ts",
        "src/lib/stats.ts",
        "src/lib/notifications.ts",
        "src/lib/notification-groups.ts",
        "src/i18n/**/*.ts",
        "src/api/mock/demoApi.ts",
      ],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
});
