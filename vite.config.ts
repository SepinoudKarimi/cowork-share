/// <reference types="vitest/config" />
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    // Must come before the React plugin: generates src/routeTree.gen.ts and splits route components into lazy chunks.
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: "./src/routes",
      generatedRouteTree: "./src/routeTree.gen.ts",
    }),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "ShareBite — share purchases with your people",
        short_name: "ShareBite",
        description: "Create a Space, invite people, and split everyday purchases.",
        lang: "en",
        theme_color: "#10b981",
        background_color: "#f7faf8",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "/pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { navigateFallback: "/index.html", globPatterns: ["**/*.{js,css,html,svg,png,woff2}"] },
    }),
  ],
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
      // Core business logic: cost math, permissions, invites, matching, notification policy, validation, i18n and backend rules.
      include: [
        "src/lib/share-math.ts",
        "src/lib/validation.ts",
        "src/lib/filters.ts",
        "src/lib/stats.ts",
        "src/lib/notifications.ts",
        "src/lib/notification-groups.ts",
        "src/lib/notification-policy.ts",
        "src/lib/permissions.ts",
        "src/lib/invites.ts",
        "src/lib/matching.ts",
        "src/lib/schemas.ts",
        "src/i18n/**/*.ts",
        "src/api/mock/demoApi.ts",
      ],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
});
