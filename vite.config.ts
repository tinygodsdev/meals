import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Домашнее меню",
        short_name: "Меню",
        description: "Личное домашнее меню для быстрого выбора блюд на каждый день",
        lang: "ru",
        theme_color: "#fff9e8",
        background_color: "#fff9e8",
        display: "standalone",
        orientation: "portrait",
        id: "/",
        start_url: "/",
        scope: "/",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{js,css,html,png,svg,webp,woff2}"],
        globIgnores: ["**/icon-192.png", "**/icon-512.png", "**/web-preview.png"],
        navigateFallback: "/index.html",
      },
    }),
  ],
  test: {
    environment: "jsdom",
    globals: true,
  },
});
