import { defineConfig } from "@mizchi/mutator";

export default defineConfig({
  $schema: "./node_modules/@mizchi/mutator/schema/mutator.config.schema.json",
  include: ["src/lib/**/*.js"],
  exclude: ["src/lib/index.js", "src/lib/constants.js"],
  runner: "vitest",
  vitestConfig: "vitest.mutator.config.js",
  typecheck: false,
  skipHangs: true,
  skipSubsumed: true,
  minimalRelational: true,
  mutantsPerLine: 1,
  reporters: ["text", "json", "html"],
  concurrency: 1,
  maxWorkers: 1,
});
