import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./src/test-stubs/server-only.ts", import.meta.url),
      ),
    },
  },
  css: {
    postcss: { plugins: [] },
  },
  test: {
    environment: "jsdom",
    css: false,
    setupFiles: ["./src/test-setup.ts"],
    environmentOptions: {
      jsdom: {
        url: "http://localhost:3000",
      },
    },
  },
});
