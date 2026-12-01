import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    exclude: [
      "**/node_modules/**",
      "**/.git/**",
      "**/.next/**",
      "**/.next-ci/**",
      "tests/browser/**",
      "tests/live/**",
      "**/dist/**",
      "**/build/**",
      "Temp_prototype_parts/**",
      "mockup_integration_project/**",
    ],
  },
});
