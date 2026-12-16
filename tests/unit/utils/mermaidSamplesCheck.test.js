import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import { processHarData } from "$lib/harProcessor";
import { buildMermaidSequence } from "$lib/sequenceDiagramGenerator";
import { formatTime, formatBytes } from "$lib/utils";

describe("Mermaid Full Render & SequenceTab Check", () => {
  it("renders SVG via real mermaid.render for buildMermaidSequence on all sample HARs", async () => {
    const { default: mermaid } = await vi.importActual("mermaid");
    globalThis.CSS = globalThis.CSS || { escape: (s) => s };
    if (!globalThis.CSSStyleSheet || !globalThis.CSSStyleSheet.prototype.insertRule) {
      globalThis.CSSStyleSheet = class {
        constructor() {
          this.cssRules = [];
        }
        insertRule(r) {
          this.cssRules.push({ cssText: r });
        }
        replaceSync() {}
      };
    }
    for (const proto of [SVGElement.prototype, HTMLElement.prototype]) {
      if (!proto.getBBox) {
        proto.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 });
      }
      if (!proto.getComputedTextLength) {
        proto.getComputedTextLength = () => 80;
      }
    }

    mermaid.initialize({
      startOnLoad: false,
      theme: "dark",
      sequence: { noteAlign: "left" },
      maxTextSize: 200000,
    });

    const files = [
      "samples/sample-cookies-flow.har",
      "static/samples/sample-full-showcase.har",
      "static/samples/sample-cookie-heavy.har",
      "static/samples/sample-cdn-origin-mix.har",
      "static/samples/sample-auth-lifecycle.har",
    ];

    let id = 0;
    for (const file of files) {
      if (!fs.existsSync(file)) continue;
      const har = JSON.parse(fs.readFileSync(file, "utf-8"));
      const { entries } = processHarData(har);

      const defaultSettings = {
        addTitle: true,
        sequenceTitle: `Sequence: ${file}`,
        addAutoNumber: false,
        addLifeline: true,
        reqShowMethod: true,
        reqShowPath: true,
        reqShowScheme: false,
        reqShowSecFetchMode: false,
        resShowStatus: true,
        resShowMimeType: true,
        resShowPriority: false,
        resShowTimeFormatted: false,
        resShowTimeMs: false,
        resShowSizeFormatted: false,
        resShowSizeBytes: false,
        addRequestQueryString: false,
        truncateQueryStrings: true,
        truncateQueryStringsLength: 25,
        addRequestPostData: false,
        truncatePostData: true,
        truncatePostDataLength: 25,
        addRequestCookies: false,
        truncateReqCookie: true,
        truncateReqCookieLength: 25,
        addResponseCookies: false,
        truncateResCookie: true,
        truncateResCookieLength: 25,
      };

      const code1 = buildMermaidSequence(entries, defaultSettings, formatTime, formatBytes);
      const res1 = await mermaid.render(`m_def_${++id}`, code1);
      expect(res1.svg).toContain("<svg");

      const notesSettings = {
        ...defaultSettings,
        addAutoNumber: true,
        reqShowScheme: true,
        reqShowSecFetchMode: true,
        resShowPriority: true,
        resShowTimeFormatted: true,
        resShowTimeMs: true,
        resShowSizeFormatted: true,
        resShowSizeBytes: true,
        addRequestQueryString: true,
        truncateQueryStrings: false,
        addRequestPostData: true,
        truncatePostData: false,
        addRequestCookies: true,
        truncateReqCookie: false,
        addResponseCookies: true,
        truncateResCookie: false,
      };
      const code2 = buildMermaidSequence(entries, notesSettings, formatTime, formatBytes);
      const res2 = await mermaid.render(`m_notes_${++id}`, code2);
      expect(res2.svg).toContain("<svg");
    }
  });
});
