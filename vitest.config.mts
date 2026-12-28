import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    clearMocks: true,
    exclude: ["node_modules", "dist", ".next", "features/kairo-ai/ui", "runtime", "src-tauri"],
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./"),
    },
  },
});

