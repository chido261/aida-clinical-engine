import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Pruebas de AIDA v1: solo el código nuevo en app/lib/v1.
export default defineConfig({
  resolve: {
    alias: {
      // Igual que "paths" en tsconfig.json: "@/..." apunta a la raíz del proyecto.
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["app/lib/v1/**/*.test.ts"],
  },
});
