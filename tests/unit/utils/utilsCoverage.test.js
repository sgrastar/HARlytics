import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  formatTTL,
  exportToCSV,
  splitByLength,
  parseCacheControl,
  parseCacheControlSummary,
  isResponseCached,
  calculateFreshness,
  getHttpStatusDescription,
  safeGetHttpStatusDescription,
  getCommunicationType,
  copyTextarea,
  parsePostData,
  getEntryId,
  isDisplayableValue,
  formatHeaderValue,
  normalizeHeaders,
  calculateTimingBarWidth,
  calculateTimingBarLeft,
} from "$lib/utils";
import {
  truncateAndEscapeMarmaid,
  generateMermaidHeaderAndTitle,
  generateMermaidPostData,
  generateMermaidRequestCookies,
  generateMermaidResponseCookies,
  buildMermaidSequence,
  buildPlantUMLSequence,
} from "$lib/sequenceDiagramGenerator";
import {
  getStatusCodeData,
  getMimeTypeData,
  computeStatisticsSummary,
} from "$lib/chartUtils";

describe("Extended Utils Coverage & Boundary Tests", () => {
  describe("formatTTL & splitByLength & parseCacheControl", () => {
    it("formats TTL boundaries accurately", () => {
      expect(formatTTL(null)).toBe("");
      expect(formatTTL(undefined)).toBe("");
      expect(formatTTL(NaN)).toBe("");
      expect(formatTTL(0)).toBe("0s (No caching)");
      expect(formatTTL(59)).toBe("59s");
      expect(formatTTL(60)).toBe("1m");
      expect(formatTTL(3599)).toBe("59m");
      expect(formatTTL(3600)).toBe("1h");
      expect(formatTTL(86399)).toBe("23h");
      expect(formatTTL(86400)).toBe("1d");
      expect(formatTTL(172800)).toBe("2d");
    });

    it("splits strings by positive chunk length", () => {
      expect(splitByLength("", 5)).toEqual([]);
      expect(splitByLength("abcdef", 0)).toEqual([]);
      expect(splitByLength("abcdef", -2)).toEqual([]);
      expect(splitByLength("abcdefg", 3)).toEqual(["abc", "def", "g"]);
    });

    it("parses Cache-Control directives into key/value pairs", () => {
      expect(parseCacheControl("")).toEqual({});
      expect(parseCacheControl("public, max-age=3600, , must-revalidate")).toEqual({
        public: true,
        "max-age": 3600,
        "must-revalidate": true,
      });
    });
  });

  describe("parseCacheControlSummary & isResponseCached", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-16T00:00:00.000Z"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("summarizes storage, max-age, s-maxage, Expires, and policy directives", () => {
      expect(
        parseCacheControlSummary([
          {
            name: "Cache-Control",
            value: "public, max-age=3600, s-maxage=86400, immutable",
          },
        ])
      ).toEqual({
        storage: "Public",
        ttl: "1h, s-maxage: 1d",
        policy: "immutable",
      });

      expect(
        parseCacheControlSummary([
          { name: "Cache-Control", value: "private, s-maxage=120" },
        ])
      ).toEqual({
        storage: "Private",
        ttl: "s-maxage: 2m",
        policy: "None",
      });

      expect(
        parseCacheControlSummary([
          { name: "Cache-Control", value: "no-store, no-cache" },
        ])
      ).toEqual({
        storage: "No-Store",
        ttl: "",
        policy: "no-cache",
      });

      // Future Expires fallback when max-age/s-maxage absent
      expect(
        parseCacheControlSummary([
          { name: "Expires", value: "2026-12-16T01:00:00.000Z" },
        ])
      ).toEqual({
        storage: "",
        ttl: "Expires: 1h",
        policy: "None",
      });

      // Past Expires fallback
      expect(
        parseCacheControlSummary([
          { name: "Expires", value: "2026-12-15T23:00:00.000Z" },
        ])
      ).toEqual({
        storage: "",
        ttl: "Expired",
        policy: "None",
      });
    });

    it("determines whether a response is cached", () => {
      expect(isResponseCached(10, { "no-store": true })).toBe(true);
      expect(isResponseCached(0, {})).toBe(true);
      expect(isResponseCached(null, { "no-cache": true, "max-age": 60 })).toBe(false);
      expect(isResponseCached(null, { "no-store": true })).toBe(false);
      expect(isResponseCached(null, { "max-age": 60 })).toBe(true);
      expect(isResponseCached(null, { "s-maxage": 60 })).toBe(true);
      expect(isResponseCached(null, {})).toBe(false);
    });
  });

  describe("calculateFreshness across Browser and CDN providers", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-16T00:10:00.000Z"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("evaluates Cloudflare cache status variants", () => {
      const hit = calculateFreshness({
        response: {
          headers: [
            { name: "Date", value: "2026-12-16T00:09:00.000Z" },
            { name: "Cache-Control", value: "public, max-age=3600" },
            { name: "CF-Cache-Status", value: "HIT" },
          ],
        },
      });
      expect(hit.browser.status).toBe("Fresh");
      expect(hit.cdn.provider).toBe("Cloudflare");
      expect(hit.cdn.status).toBe("Fresh");

      const stale = calculateFreshness({
        startedDateTime: "2026-12-16T00:00:00.000Z",
        response: {
          headers: [
            { name: "Cache-Control", value: "public, max-age=60" },
            { name: "CF-Cache-Status", value: "STALE" },
          ],
        },
      });
      expect(stale.browser.status).toBe("Stale");
      expect(stale.cdn.status).toBe("Stale");

      const dynamic = calculateFreshness({
        response: {
          headers: [
            { name: "Cache-Control", value: "no-store" },
            { name: "CF-Cache-Status", value: "DYNAMIC" },
          ],
        },
      });
      expect(dynamic.browser.status).toBe("Not Cacheable");
      expect(dynamic.cdn.status).toBe("Not Cacheable");

      const customCf = calculateFreshness({
        response: {
          headers: [{ name: "CF-Cache-Status", value: "CUSTOM_STATE" }],
        },
      });
      expect(customCf.cdn.status).toBe("Unknown");
    });

    it("evaluates CloudFront, Fastly, and Origin s-maxage / Expires fallbacks", () => {
      const cfHit = calculateFreshness({
        response: {
          headers: [{ name: "X-Cache", value: "Hit from cloudfront" }],
        },
      });
      expect(cfHit.cdn.provider).toBe("CloudFront");
      expect(cfHit.cdn.status).toBe("Fresh");

      const cfErr = calculateFreshness({
        response: {
          headers: [{ name: "X-Cache", value: "Error from cloudfront" }],
        },
      });
      expect(cfErr.cdn.status).toBe("Unknown");

      const fastlyHit = calculateFreshness({
        response: {
          headers: [{ name: "X-Cache", value: "Hit" }],
        },
      });
      expect(fastlyHit.cdn.provider).toBe("Fastly/Other");
      expect(fastlyHit.cdn.status).toBe("Fresh");

      const originSMax = calculateFreshness({
        startedDateTime: "2026-12-16T00:09:30.000Z",
        response: {
          headers: [{ name: "Cache-Control", value: "public, s-maxage=120" }],
        },
      });
      expect(originSMax.cdn.status).toBe("Fresh");

      const originExpires = calculateFreshness({
        response: {
          headers: [{ name: "Expires", value: "2026-12-16T01:00:00.000Z" }],
        },
      });
      expect(originExpires.browser.status).toBe("Fresh");
      expect(originExpires.cdn.status).toBe("Fresh");

      const originNoStore = calculateFreshness({
        response: {
          headers: [{ name: "Cache-Control", value: "no-store" }],
        },
      });
      expect(originNoStore.cdn.status).toBe("Not Cacheable");
    });
  });

  describe("exportToCSV, copyTextarea, HTTP status & communication types", () => {
    it("creates and revokes a CSV Blob download link with escaped quotes", () => {
      const createUrlSpy = vi
        .spyOn(URL, "createObjectURL")
        .mockReturnValue("blob:csv-test");
      const revokeUrlSpy = vi
        .spyOn(URL, "revokeObjectURL")
        .mockImplementation(() => {});
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {});

      exportToCSV(
        [[1, 'hello "world"', null, undefined]],
        ["id", "message", "empty1", "empty2"],
        "",
        "_test"
      );

      expect(createUrlSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeUrlSpy).toHaveBeenCalledWith("blob:csv-test");

      createUrlSpy.mockRestore();
      revokeUrlSpy.mockRestore();
      clickSpy.mockRestore();
    });

    it("copies textarea value when element exists and is non-empty", () => {
      const writeText = vi.fn();
      Object.assign(navigator, { clipboard: { writeText } });

      const ta = document.createElement("textarea");
      ta.id = "testCopyArea";
      ta.value = "sequenceDiagram\n";
      document.body.appendChild(ta);

      copyTextarea("testCopyArea");
      expect(writeText).toHaveBeenCalledWith("sequenceDiagram\n");

      copyTextarea("nonExistentId");
      expect(writeText).toHaveBeenCalledTimes(1);

      document.body.removeChild(ta);
    });

    it("handles generic HTTP status range fallbacks and safe wrapper", () => {
      expect(getHttpStatusDescription(null)).toBe("0 No Status Code Provided");
      expect(getHttpStatusDescription(0)).toBe("0 No Response");
      expect(getHttpStatusDescription(199)).toBe("199 Informational");
      expect(getHttpStatusDescription(299)).toBe("299 Success");
      expect(getHttpStatusDescription(399)).toBe("399 Redirection");
      expect(getHttpStatusDescription(499)).toBe("499 Client Error");
      expect(getHttpStatusDescription(599)).toBe("599 Server Error");
      expect(() => getHttpStatusDescription(99)).toThrow();
      expect(() => getHttpStatusDescription(600)).toThrow();
      expect(safeGetHttpStatusDescription(-1)).toBe("-1 Non-standard Status");
      expect(safeGetHttpStatusDescription(200)).toBe("200 OK");
    });

    it("classifies WebSocket, favicon, SVG, Manifest, Wasm, Media, Font, CSS, JS, Doc, and Other", () => {
      expect(getCommunicationType({ _webSocketMessages: [] })).toBe("WS");
      expect(
        getCommunicationType({
          request: { url: "https://example.com/favicon.ico" },
          response: { content: { mimeType: "image/x-icon" } },
        })
      ).toBe("Other");
      expect(
        getCommunicationType({
          request: { url: "https://example.com/icon.svg" },
          response: { content: { mimeType: "image/svg+xml" } },
        })
      ).toBe("Img");
      expect(
        getCommunicationType({
          request: { url: "https://example.com/app.webmanifest" },
          response: { content: { mimeType: "application/manifest+json" } },
        })
      ).toBe("Manifest");
      expect(
        getCommunicationType({
          request: { url: "https://example.com/mod.wasm" },
          response: { content: { mimeType: "application/wasm" } },
        })
      ).toBe("Wasm");
      expect(
        getCommunicationType({
          request: { url: "https://example.com/clip.mp4" },
          response: { content: { mimeType: "video/mp4" } },
        })
      ).toBe("Media");
      expect(
        getCommunicationType({
          request: { url: "https://example.com/f.woff2" },
          response: { content: { mimeType: "font/woff2" } },
        })
      ).toBe("Font");
      expect(
        getCommunicationType({
          request: { url: "https://example.com/raw" },
          response: { content: { mimeType: "application/octet-stream" } },
        })
      ).toBe("Other");
    });
  });

  describe("parsePostData, header helpers, and timing bar math", () => {
    it("parses binary formats, form-urlencoded, text/plain, JSON, and fallback postData", () => {
      expect(parsePostData(null)).toBeNull();

      expect(
        parsePostData({ mimeType: "application/octet-stream", text: "\x89PNG..." })
      ).toMatchObject({ isBinary: true, format: "png", text: "[PNG Data]" });

      expect(
        parsePostData({ mimeType: "image/png" })
      ).toMatchObject({ isBinary: true, format: "unknown", text: "[Binary Data]" });

      expect(
        parsePostData({
          mimeType: "application/x-www-form-urlencoded; charset=UTF-8",
          text: "a=hello%20world",
          params: [{ name: "a", value: "hello%20world" }],
        })
      ).toEqual({
        mimeType: "application/x-www-form-urlencoded",
        text: "a=hello world",
        params: [{ name: "a", value: "hello world" }],
      });

      expect(
        parsePostData({ mimeType: "text/plain", text: "plain%20body" })
      ).toEqual({ mimeType: "text/plain", text: "plain body" });

      // JSON object vs JSON array vs malformed JSON
      const jsonObj = parsePostData({
        mimeType: "application/json",
        text: '{"user":"alice","meta":{"id":1}}',
      });
      expect(jsonObj.params).toEqual([
        { name: "user", value: "alice" },
        { name: "meta", value: '{"id":1}' },
      ]);

      const jsonArr = parsePostData({
        mimeType: "application/json",
        text: "[1,2,3]",
      });
      expect(jsonArr).toEqual({ mimeType: "application/json", text: "[1,2,3]" });

      const badJson = parsePostData({
        mimeType: "application/json",
        text: "{bad",
      });
      expect(badJson.error).toBe(true);

      expect(
        parsePostData({
          mimeType: "multipart/form-data",
          params: [{ name: "file", value: "doc.txt" }],
        })
      ).toEqual({
        mimeType: "multipart/form-data",
        params: [{ name: "file", value: "doc.txt" }],
      });

      expect(parsePostData({ mimeType: "", text: "raw" })).toEqual({
        mimeType: "",
        text: "raw",
      });
      expect(parsePostData({ mimeType: "" })).toBeNull();
      expect(parsePostData({ mimeType: "application/custom" })).toEqual({
        mimeType: "application/custom",
        text: "[Unsupported Data Type]",
        isUnsupported: true,
      });
    });

    it("handles getEntryId, header formatting, normalization, and timing bar math", () => {
      expect(getEntryId(null)).toBe("");
      expect(getEntryId({ uniqueEntryId: 0 })).toBe("0");
      expect(
        getEntryId({ url: "https://a.test", timestamp: "t1", startedDateTime: "s1" })
      ).toBe("no-page|https://a.test|t1|s1");

      expect(isDisplayableValue("abc")).toBe(true);
      expect(isDisplayableValue(123)).toBe(true);
      expect(isDisplayableValue(null)).toBe(false);
      expect(isDisplayableValue(new Uint8Array([1, 2]))).toBe(false);

      expect(formatHeaderValue(new Uint8Array([1]))).toBe("[Binary Data]");
      expect(formatHeaderValue(new ArrayBuffer(4))).toBe("[Binary Data]");
      expect(formatHeaderValue({ a: 1 })).toBe('{"a":1}');
      const circular = {};
      circular.self = circular;
      expect(formatHeaderValue(circular)).toBe("[Complex Object]");
      expect(formatHeaderValue(undefined)).toBe("[Unknown Data Type]");

      expect(normalizeHeaders(null)).toEqual([]);
      expect(
        normalizeHeaders([
          { name: "Accept", value: "*/*" },
          { name: "Cookie", value: "a=1" },
          { name: "Set-Cookie", value: "b=2" },
        ])
      ).toEqual([{ name: "Accept", value: "*/*" }]);

      expect(
        normalizeHeaders({
          Authorization: "Bearer x",
          cookie: "a=1",
          "set-cookie": "b=2",
        })
      ).toEqual([{ name: "Authorization", value: "Bearer x" }]);

      expect(calculateTimingBarWidth(-1, 100)).toBe(0);
      expect(calculateTimingBarWidth(50, 0)).toBe(0);
      expect(calculateTimingBarWidth(150, 100)).toBe(100);
      expect(calculateTimingBarWidth(25, 100)).toBe(25);

      const timings = {
        blocked: 10,
        dns: -1,
        connect: 20,
        ssl: 10,
        send: 5,
        wait: 40,
        receive: 15,
      };
      expect(calculateTimingBarLeft(null, "wait", 100)).toBe(0);
      expect(calculateTimingBarLeft(timings, "blocked", 100)).toBe(0);
      expect(calculateTimingBarLeft(timings, "unknown", 100)).toBe(0);
      expect(calculateTimingBarLeft(timings, "wait", 100)).toBe(45);
    });
  });

  describe("Sequence Diagram Generator (Mermaid & PlantUML full pipelines)", () => {
    const sampleEntries = [
      {
        domain: "api.example.com",
        method: "POST",
        path: "/v1/login;v=2#frag",
        url: "https://api.example.com/v1/login?redirect=%2Fhome",
        status: 200,
        responseMimeType: "application/json",
        priority: "High",
        time: 120,
        responseContentLength: 512,
        requestHeaderAll: [{ name: "sec-fetch-mode", value: "cors" }],
        requestQueryString: [{ name: "redirect", value: "/home" }],
        requestPostData: {
          mimeType: "application/json; charset=utf-8",
          params: [
            { name: "user", value: "alice" },
            { name: "token", value: "a=1&b=2" },
          ],
        },
        requestCookies: [
          {
            name: "long_req_cookie",
            value: "01234567890123456789012345678901234567890123456789_end",
          },
        ],
        responseCookies: [
          {
            name: "long_res_cookie",
            value: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_end",
          },
        ],
      },
    ];

    const fullSettings = {
      addTitle: true,
      sequenceTitle: "Test;Title#1",
      addAutoNumber: true,
      addLifeline: true,
      reqShowMethod: true,
      reqShowPath: true,
      reqShowScheme: true,
      reqShowSecFetchMode: true,
      resShowStatus: true,
      resShowMimeType: true,
      resShowPriority: true,
      resShowTimeFormatted: true,
      resShowTimeMs: true,
      resShowSizeFormatted: true,
      resShowSizeBytes: true,
      addRequestQueryString: true,
      truncateQueryStrings: false,
      truncateQueryStringsLength: 25,
      addRequestPostData: true,
      truncatePostData: false,
      truncatePostDataLength: 25,
      addRequestCookies: true,
      truncateReqCookie: false,
      truncateReqCookieLength: 25,
      addResponseCookies: true,
      truncateResCookie: false,
      truncateResCookieLength: 25,
    };

    it("escapes titles, postData MIME semicolons, and non-truncated multi-line cookies in Mermaid", () => {
      expect(truncateAndEscapeMarmaid("", 10)).toBe("");
      expect(generateMermaidHeaderAndTitle(true, "A;B#C", true)).toBe(
        "sequenceDiagram\ntitle: A#59;B#35;C\nautonumber\n"
      );

      const mermaidOut = buildMermaidSequence(
        sampleEntries,
        fullSettings,
        (t) => `${t}ms`,
        (b) => `${b} B`
      );
      expect(mermaidOut).toContain("title: Test#59;Title#35;1");
      expect(mermaidOut).toContain("[postData] application/json#59; charset=utf-8");
      expect(mermaidOut).toContain("token: [URL-encoded value]");
      expect(mermaidOut).toContain("<br>");
      expect(mermaidOut).not.toContain("&lt;br&gt;");

      expect(buildMermaidSequence([], fullSettings, String, String)).toBe("");
    });

    it("builds complete PlantUML sequence diagrams with all notes enabled", () => {
      expect(buildPlantUMLSequence([], fullSettings, String, String)).toBe("");

      const puml = buildPlantUMLSequence(
        sampleEntries,
        fullSettings,
        (t) => `${t}ms`,
        (b) => `${b} B`
      );
      expect(puml).toContain("@startuml");
      expect(puml).toContain("title Sequence: Test;Title#1".replace("Sequence: ", ""));
      expect(puml).toContain("autonumber");
      expect(puml).toContain("Browser -> \"api.example.com\"") ||
        expect(puml).toContain("api.example.com");
      expect(puml).toContain("@enduml");
    });

    it("covers text-only postData branches in generateMermaidPostData and cookie notes", () => {
      const jsonTextNote = generateMermaidPostData(
        {
          domain: "api.test",
          requestPostData: { mimeType: "application/json", text: '{"a":1}' },
        },
        true,
        true,
        20
      );
      expect(jsonTextNote).toContain("[Complex JSON Data]");

      const encodedPlainNote = generateMermaidPostData(
        {
          domain: "api.test",
          requestPostData: { mimeType: "text/plain", text: "k=1&v=2" },
        },
        true,
        true,
        20
      );
      expect(encodedPlainNote).toContain("[URL-encoded data]");

      const simplePlainNote = generateMermaidPostData(
        {
          domain: "api.test",
          requestPostData: { mimeType: "text/plain", text: "hello world" },
        },
        true,
        true,
        20
      );
      expect(simplePlainNote).toContain("hello world");

      const customTextNote = generateMermaidPostData(
        {
          domain: "api.test",
          requestPostData: { mimeType: "text/xml", text: "<root>value</root>" },
        },
        true,
        true,
        10
      );
      expect(customTextNote).toContain("[postData] text/xml");

      expect(generateMermaidRequestCookies({ requestCookies: [] }, true, true, 20)).toBe("");
      expect(generateMermaidResponseCookies({ responseCookies: [] }, true, true, 20)).toBe("");
    });
  });

  describe("chartUtils legacy helpers and edge cases", () => {
    it("computes legacy pie chart helpers and empty/boundary statistics summaries", () => {
      expect(computeStatisticsSummary([])).toBeNull();
      expect(computeStatisticsSummary(null)).toBeNull();

      const entries = [
        {
          status: 101,
          type: "WS",
          httpVersion: "HTTP/1.1",
          domain: "ws.example.com",
          path: "/socket",
          url: "wss://ws.example.com/socket",
          method: "GET",
          time: 15,
          responseContentLength: 0,
          responseBodySize: 120,
          startTimeMs: 1000,
          timings: { dns: 1, connect: 2, ssl: 1, send: 1, wait: 8, receive: 2 },
        },
        {
          status: 0,
          type: "",
          httpVersion: "CUSTOM/1.0",
          domain: "err.example.com",
          path: "/fail",
          url: "https://err.example.com/fail",
          method: "GET",
          time: 1800,
          responseContentLength: -1,
          transferSize: 350,
          startTimeMs: 1000,
          isFromDiskCache: true,
          timings: {},
        },
      ];

      expect(getStatusCodeData(entries)).toHaveLength(2);
      const mimeData = getMimeTypeData(entries);
      expect(mimeData).toHaveLength(11);
      expect(mimeData.filter((d) => d.value > 0)).toEqual([
        { name: "WS", value: 1 },
      ]);

      const summary = computeStatisticsSummary(entries);
      expect(summary.kpis.totalRequests).toBe(2);
      expect(summary.kpis.errorCount).toBe(1);
      expect(summary.kpis.cacheHitCount).toBe(1);
      expect(summary.latencyBuckets[0].count).toBe(1);
      expect(summary.latencyBuckets[5].count).toBe(1);
    });
  });
});
