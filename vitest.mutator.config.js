import { defineConfig } from "vite";
import path from "path";

const rootDir = import.meta.dirname;

export default defineConfig({
  resolve: {
    alias: {
      $lib: path.resolve(rootDir, "./src/lib"),
    },
  },
  test: {
    globals: true,
    environment: "node",
    isolate: false,
    fileParallelism: false,
    maxWorkers: 1,
    include: ["tests/unit/utils/**/*.{test,spec}.{js,ts}"],
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "tests/unit/utils/mermaidSamplesCheck.test.js",
    ],
    setupFiles: ["./tests/setup.mutator.js"],
  },
});
