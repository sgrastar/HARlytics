# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

HARlytics is a HAR (HTTP Archive) file analysis tool built as a SvelteKit application that can be deployed both as a Chrome/Edge browser extension and as a standalone web application. All processing is done locally in the browser for privacy.

## Essential Commands

```bash
# Development
pnpm dev          # Start development server on port 5173

# Build
pnpm build        # Build for production (updates version numbers, then builds)

# Testing
pnpm test         # Run Vitest tests
pnpm test:coverage # Run tests with coverage report

# Preview
pnpm preview      # Preview production build
```

## Architecture Overview

### Component Structure
- `/src/lib/components/` - Reusable Svelte 5 (Runes) components
  - Table & Virtualization: `EntryDetailTable.svelte`, `EntryCacheTable.svelte`, `VirtualEntryList.svelte`
  - Row & Detail components: `EntryRowGeneral.svelte`, `EntryRowCache.svelte`, `EntryDetailPanel.svelte`, `WaterfallBar.svelte`
  - Filter components: `FilterBar.svelte`, `FilterDropdown.svelte`
  - Tab & Chart components: `SequenceTab.svelte`, `CookieTab.svelte`, `StatisticsTab.svelte`, `PieChart.svelte`, `SequenceExport.svelte`

### Core Utilities
- `/src/lib/harProcessor.js` - Unified HAR entry normalization, single-pass aggregation, filtering, and waterfall bounds calculation
- `/src/lib/utils.js` - Shared formatting, parsing, header/postData normalization, and CSV export helpers
- `/src/lib/harValidator.js` - HAR file validation and JSON parsing
- `/src/lib/cdnAnalyzer.js` - CDN detection and cache status analysis
- `/src/lib/chartUtils.js` - Chart data transformation utilities
- `/src/lib/sequenceDiagramGenerator.js` - Mermaid/PlantUML diagram generation

### Routing
- `/src/routes/+page.svelte` - Main application page
- `/src/routes/+layout.svelte` - App layout with theme support

### Testing
Tests use Vitest with JSDOM environment. Component tests are in `/tests/unit/components/` and utility tests in `/tests/unit/utils/`.

## Build System

The build process has two key steps:
1. `build.js` - Syncs version number from `package.json` to `static/manifest.json`
2. Vite build with Chrome extension adapter (`svelte.config.js`), injecting `__APP_VERSION__` and `__BUILD_TIMESTAMP__` via `vite.config.js`

## Key Features to Consider

- **Multiple View Modes**: Detail, Sequence, Cookie, Cache views
- **Filtering System**: Complex filtering with saved filter functionality
- **Export Capabilities**: CSV, Mermaid, PlantUML formats
- **Browser Extension**: Manifest v3 configuration in `static/manifest.json`
- **Dark Mode**: Theme switching support throughout components
- **Performance**: Large HAR file handling with virtualization considerations

## UI Framework

Uses Flowbite-Svelte components with Tailwind CSS. When adding UI elements, prefer using existing Flowbite components for consistency.