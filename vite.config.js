import adapter from "sveltekit-adapter-chrome-extension";
import { sveltekit } from "@sveltejs/kit/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import fs from "fs";
import path from "path";

const rootDir = import.meta.dirname;
const pkg = JSON.parse(
  fs.readFileSync(path.resolve(rootDir, "./package.json"), "utf-8")
);
const now = new Date();
const buildTimestamp = `${now.getUTCFullYear()}-${String(
  now.getUTCMonth() + 1
).padStart(2, "0")}-${String(now.getUTCDate()).padStart(2, "0")} ${String(
  now.getUTCHours()
).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}:${String(
  now.getUTCSeconds()
).padStart(2, "0")} UTC`;

const rawChromeAdapter = adapter({
  pages: "build",
  assets: "build",
  fallback: null,
  precompress: false,
  manifest: "manifest.json",
});

const chromeExtensionAdapter = {
  ...rawChromeAdapter,
  async adapt(builder) {
    const compatConfig = Object.create(builder.config, {
      kit: { value: builder.config, enumerable: false },
    });
    return rawChromeAdapter.adapt({
      ...builder,
      config: compatConfig,
    });
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [
    sveltekit({
      adapter: chromeExtensionAdapter,
      appDir: "app",
      preprocess: vitePreprocess(),
      prerender: {
        entries: ["*"],
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIMESTAMP__: JSON.stringify(buildTimestamp),
  },
  optimizeDeps: {
    include: ["mermaid"],
  },
  envPrefix: "MERMAID_",
  resolve: {
    ...(process.env.VITEST || mode === "test"
      ? { conditions: ["browser"] }
      : {}),
    alias: {
      $lib: path.resolve(rootDir, "./src/lib"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    include: ["tests/**/*.{test,spec}.{js,ts}"],
    deps: {
      optimizer: {
        client: {
          include: ["mermaid"],
        },
      },
    },
    coverage: {
      include: ["src/**/*"],
      exclude: [
        "**/build/**",
        "**/.svelte-kit/**",
        "**/tests/**",
        "**.config.js",
        "chromePackage.js",
        "src/routes/+layout.js",
        "src/routes/+page.js",
        "src/app.html",
        "src/app.css",
        "build.js",
        "static/background.js",
        "src/lib/index.js",
      ],
      reporter: ["text", "json-summary", "json"],
    },
    setupFiles: ["./tests/setup.js"],
  },
}));
