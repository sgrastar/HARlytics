import { describe, it, expect } from "vitest";
import {
  detectCDN,
  detectCacheStatus,
  extractCDNDetails,
  analyzeCDN,
} from "$lib/cdnAnalyzer";
import {
  DATA_TONE_PALETTE,
  STATUS_COLORS,
  TYPE_COLORS,
  DELIVERY_COLORS,
  PROTOCOL_COLORS,
  getStatusCodeData,
  getEntryEffectiveBytes,
  computeStatisticsSummary,
} from "$lib/chartUtils";
import {
  parseRequestCookieHeaders,
  parseSetCookieHeader,
  parseResponseSetCookieHeaders,
  resolveEntryCookies,
  isCookieDeletion,
  tryUrlDecodeCookie,
  inspectStructuredCookieValue,
  aggregateCookieCatalog,
} from "$lib/cookieUtils";
import {
  AUTH_HEADER_NAMES,
  getStatusRangeLabel,
  hasAnyMessageElement,
  normalizeHarEntry,
  computeEntryStats,
  processHarData,
  filterHarEntries,
  computeWaterfallBounds,
  buildExportHar,
} from "$lib/harProcessor";
import { validateHar } from "$lib/harValidator";
import {
  truncateAndEscapeMarmaid,
  generateMermaidHeaderAndTitle,
  generateMermaidRequest,
  generateMermaidQueryString,
  generateMermaidPostData,
  generateMermaidResponse,
  escapeForMermaid as escapeMermaidDiagram,
} from "$lib/sequenceDiagramGenerator";
import {
  formatTimestamp,
  truncateText,
  escapeForMermaid as escapeMermaidUtil,
  truncateAndEscape,
  httpStatusCSSClass,
  priorityCSSClass,
  formatTime,
  formatBytes,
  getTopDomain,
  aggregateData,
  formatGMTtoUTC,
  formatToLocalTime,
  formatPostDataValue,
  normalizePostData,
  exportToCSV,
  parseCacheControl,
  parseCacheControlSummary,
} from "$lib/utils";

describe("Mutation Hardening Suite", () => {
  describe("cdnAnalyzer case-insensitivity, Via, domain fallbacks, and multi-CDN details", () => {
    it("detects CDN providers across mixed-case headers, x-tw-cdn, Via fallbacks, and domain names", () => {
      expect(detectCDN(null)).toBe("None");
      expect(detectCDN({})).toBe("None");
      expect(detectCDN({ response: { headers: [] } })).toBe("None");

      // Mixed-case Server & X-Cache headers
      expect(
        detectCDN({
          response: { headers: [{ name: "Server", value: "AkamaiGHost" }] },
        })
      ).toBe("Akamai");
      expect(
        detectCDN({
          response: { headers: [{ name: "X-Cache", value: "TCP_HIT from edge" }] },
        })
      ).toBe("Akamai");
      expect(
        detectCDN({
          response: { headers: [{ name: "Server", value: "Fastly-Edge" }] },
        })
      ).toBe("Fastly");
      expect(
        detectCDN({
          response: { headers: [{ name: "X-TW-CDN", value: "FT-Tokyo" }] },
        })
      ).toBe("Fastly");
      expect(
        detectCDN({
          response: { headers: [{ name: "X-TW-CDN", value: "OTHER" }] },
        })
      ).toBe("None");
      expect(
        detectCDN({
          response: { headers: [{ name: "Server", value: "Varnish" }] },
        })
      ).toBe("Varnish");
      expect(
        detectCDN({
          response: { headers: [{ name: "Server", value: "KeyCDN-Engine" }] },
        })
      ).toBe("KeyCDN");
      expect(
        detectCDN({
          response: { headers: [{ name: "Server", value: "NetDNA-cache/2.2" }] },
        })
      ).toBe("MaxCDN/StackPath");
      expect(
        detectCDN({
          response: { headers: [{ name: "X-LLNW-Request-Id", value: "ll-1" }] },
        })
      ).toBe("Limelight");
      expect(
        detectCDN({
          response: { headers: [{ name: "X-CDN", value: "Incapsula" }] },
        })
      ).toBe("Incapsula");
      expect(
        detectCDN({
          response: { headers: [{ name: "X-Cache", value: "AZ_HIT" }] },
        })
      ).toBe("Azure CDN");
      expect(
        detectCDN({
          response: { headers: [{ name: "Via", value: "1.1 GSE" }] },
        })
      ).toBe("Google Cloud CDN");
      expect(
        detectCDN({
          response: { headers: [{ name: "Server", value: "Google Frontend" }] },
        })
      ).toBe("Google Cloud CDN");

      // Via header fallbacks (mixed-case)
      const viaCases = [
        ["1.1 Cloudflare-Proxy", "Cloudflare"],
        ["1.1 Akamai.net", "Akamai"],
        ["1.1 Fastly- Varnish", "Fastly"],
        ["1.1 CloudFront.net", "CloudFront"],
        ["1.1 Incapsula-Edge", "Incapsula"],
        ["1.1 Redbox-Proxy", "REDBOX"],
        ["1.1 CDN77-Edge", "CDN77"],
        ["1.1 CustomProxy", "None"],
      ];
      for (const [viaVal, expected] of viaCases) {
        expect(
          detectCDN({
            response: { headers: [{ name: "Via", value: viaVal }] },
          })
        ).toBe(expected);
      }

      // Domain-based fallbacks & invalid URL safety
      const domainCases = [
        ["https://static.akamaiedge.net/a.js", "Akamai"],
        ["https://cdn.cloudflare.com/a.js", "Cloudflare"],
        ["https://global.fastly.net/a.js", "Fastly"],
        ["https://d111.cloudfront.net/a.js", "CloudFront"],
        ["https://app.azureedge.net/a.js", "Azure CDN"],
        ["https://fonts.gstatic.com/a.woff2", "Google Cloud CDN"],
        ["https://1234.rsc.cdn77.org/a.js", "CDN77"],
        ["https://stream.cdnvideo.ru/v.mp4", "CDNvideo"],
        ["https://assets.cachefly.net/a.png", "CacheFly"],
        ["not a valid url", "None"],
      ];
      for (const [url, expected] of domainCases) {
        expect(
          detectCDN({
            request: { url },
            response: { headers: [] },
          })
        ).toBe(expected);
      }
    });

    it("detects Varnish single vs multi-ID X-Varnish cache status and Google Via status", () => {
      const varnishMiss = analyzeCDN({
        response: {
          headers: [{ name: "X-Varnish", value: "10001" }],
        },
      });
      expect(varnishMiss.provider).toBe("Varnish");
      expect(varnishMiss.cacheStatus).toBe("MISS");
      expect(varnishMiss.isFromCDN).toBe(false);
      expect(varnishMiss.isFromOrigin).toBe(true);

      const varnishHit = analyzeCDN({
        response: {
          headers: [{ name: "X-Varnish", value: "10002 10001" }],
        },
      });
      expect(varnishHit.provider).toBe("Varnish");
      expect(varnishHit.cacheStatus).toBe("HIT");
      expect(varnishHit.isFromCDN).toBe(true);
      expect(varnishHit.details.cacheHitId).toBe("10002");
      expect(varnishHit.details.lookupId).toBe("10001");

      const googleVia = detectCacheStatus(
        { response: { headers: [{ name: "Via", value: "1.1 Google" }] } },
        "Google Cloud CDN"
      );
      expect(googleVia.status).toBe("Served via Google CDN");

      const stackPathHit = detectCacheStatus(
        { response: { headers: [{ name: "X-HW", value: "123.c" }] } },
        "MaxCDN/StackPath"
      );
      expect(stackPathHit.status).toBe("HIT");
      expect(stackPathHit.isFromCDN).toBe(true);

      const stackPathMiss = detectCacheStatus(
        { response: { headers: [{ name: "X-HW", value: "123.p" }] } },
        "MaxCDN/StackPath"
      );
      expect(stackPathMiss.status).toBe("MISS");
      expect(stackPathMiss.isFromOrigin).toBe(true);

      expect(extractCDNDetails({ response: {} }, "None")).toEqual({
        allCdnHeaders: {},
      });
    });
  });

  describe("cookieUtils parsing, attribute defaults, deletion rules, decoding, and lifecycle variants", () => {
    it("parses Cookie and Set-Cookie headers with whitespace, defaults, multi-line values, and merging", () => {
      expect(parseRequestCookieHeaders(null)).toEqual([]);
      expect(parseRequestCookieHeaders([])).toEqual([]);
      expect(
        parseRequestCookieHeaders([
          { name: "Accept", value: "*/*" },
          { name: "Cookie", value: "" },
          { name: "Cookie", value: " a = 1 ; ; flagOnly ; =emptyName ; b = two " },
        ])
      ).toEqual([
        { name: "a", value: "1" },
        { name: "flagOnly", value: "" },
        { name: "b", value: "two" },
      ]);

      expect(parseSetCookieHeader("")).toBeNull();
      expect(parseSetCookieHeader(null)).toBeNull();
      expect(parseSetCookieHeader("   ; Secure")).toBeNull();
      expect(parseSetCookieHeader("=val; Secure")).toBeNull();

      const plainCookie = parseSetCookieHeader("sid=abc123");
      expect(plainCookie).toEqual({
        name: "sid",
        value: "abc123",
        path: "",
        domain: "",
        expires: "",
        _maxAge: "",
        httpOnly: false,
        secure: false,
        sameSite: "",
      });

      const flagCookie = parseSetCookieHeader(
        "sid=xyz; Path=/app; ; Domain=.example.com; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Max-Age=3600; HttpOnly; Secure; SameSite=Strict"
      );
      expect(flagCookie).toEqual({
        name: "sid",
        value: "xyz",
        path: "/app",
        domain: ".example.com",
        expires: "Wed, 21 Oct 2026 07:28:00 GMT",
        _maxAge: "3600",
        httpOnly: true,
        secure: true,
        sameSite: "Strict",
      });

      expect(parseResponseSetCookieHeaders(null)).toEqual([]);
      const multiLine = parseResponseSetCookieHeaders([
        { name: "Content-Type", value: "text/html" },
        { name: "Set-Cookie", value: "a=1; Path=/\nb=2; Secure\r\nc=3; HttpOnly" },
      ]);
      expect(multiLine.map((c) => c.name)).toEqual(["a", "b", "c"]);
      expect(multiLine[1].secure).toBe(true);
      expect(multiLine[2].httpOnly).toBe(true);

      // resolveEntryCookies attribute enrichment vs fallback
      const merged = resolveEntryCookies(
        [],
        [{ name: "sid", value: "v1" }, { name: "unmatched", value: "u1" }],
        [{ name: "Cookie", value: "req_c=99" }],
        [
          {
            name: "Set-Cookie",
            value:
              "sid=v1; Path=/dashboard; Domain=.example.com; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Max-Age=600; SameSite=Lax",
          },
        ]
      );
      expect(merged.requestCookies).toEqual([{ name: "req_c", value: "99" }]);
      expect(merged.responseCookies[0]).toMatchObject({
        name: "sid",
        value: "v1",
        path: "/dashboard",
        domain: ".example.com",
        expires: "Wed, 21 Oct 2026 07:28:00 GMT",
        _maxAge: "600",
        sameSite: "Lax",
      });
      expect(merged.responseCookies[1]).toEqual({ name: "unmatched", value: "u1" });

      const rawOnly = resolveEntryCookies(
        [{ name: "r", value: "1" }],
        [{ name: "s", value: "2" }],
        [],
        []
      );
      expect(rawOnly.requestCookies).toEqual([{ name: "r", value: "1" }]);
      expect(rawOnly.responseCookies).toEqual([{ name: "s", value: "2" }]);
    });

    it("evaluates cookie deletion conditions, URL decoding, JWT/JSON decoding, and catalog variants", () => {
      expect(isCookieDeletion(null)).toBe(false);
      expect(isCookieDeletion({ name: "a", value: "" })).toBe(true);
      expect(isCookieDeletion({ name: "a", value: "deleted" })).toBe(true);
      expect(isCookieDeletion({ name: "a", value: "ok", _maxAge: "0" })).toBe(true);
      expect(isCookieDeletion({ name: "a", value: "ok", _maxAge: "-10" })).toBe(true);
      expect(isCookieDeletion({ name: "a", value: "ok", _maxAge: "3600" })).toBe(false);
      expect(isCookieDeletion({ name: "a", value: "ok", _maxAge: "not-a-num" })).toBe(false);
      expect(
        isCookieDeletion({
          name: "a",
          value: "ok",
          expires: "Thu, 01 Jan 1970 00:00:00 GMT",
        })
      ).toBe(true);
      expect(
        isCookieDeletion({
          name: "a",
          value: "ok",
          expires: "Wed, 21 Oct 2030 07:28:00 GMT",
        })
      ).toBe(false);

      expect(tryUrlDecodeCookie("")).toEqual({ decoded: "", changed: false });
      expect(tryUrlDecodeCookie("plain")).toEqual({ decoded: "plain", changed: false });
      expect(tryUrlDecodeCookie("hello%20world")).toEqual({
        decoded: "hello world",
        changed: true,
      });
      expect(tryUrlDecodeCookie("%E0%A4%A")).toEqual({
        decoded: "%E0%A4%A",
        changed: false,
      });

      expect(inspectStructuredCookieValue(null)).toEqual({ kind: null, formatted: "" });
      expect(inspectStructuredCookieValue("[1,2,3]")).toEqual({
        kind: "json",
        formatted: "[\n  1,\n  2,\n  3\n]",
      });
      expect(inspectStructuredCookieValue("{invalid-json}")).toEqual({
        kind: null,
        formatted: "",
      });

      expect(aggregateCookieCatalog([])).toMatchObject({
        cookies: [],
        cookieNames: [],
        hasLongPath: false,
        hasLongDomain: false,
        hasLongTimestamp: false,
        entriesWithCookiesCount: 0,
      });

      const catalog = aggregateCookieCatalog([
        {
          uniqueEntryId: "0",
          sequenceNumber: 1,
          timestamp: "2026-12-16 06:00:00.000",
          method: "GET",
          status: 200,
          domain: "very-long-subdomain-name.portal.example.com",
          path: "/very/long/application/route/path/for/testing",
          url: "https://very-long-subdomain-name.portal.example.com/very/long",
          requestCookies: [{ name: "req_rot", value: "v1" }],
          responseCookies: [{ name: "sid", value: "init_very_long_cookie_value_12345" }],
        },
        {
          uniqueEntryId: "1",
          sequenceNumber: 2,
          timestamp: "06:00:01",
          method: "GET",
          status: 200,
          domain: "app.example.com",
          path: "/same",
          url: "https://app.example.com/same",
          requestCookies: [{ name: "req_rot", value: "v2" }],
          responseCookies: [{ name: "sid", value: "init_very_long_cookie_value_12345" }],
        },
      ]);
      expect(catalog.hasLongPath).toBe(true);
      expect(catalog.hasLongDomain).toBe(true);
      expect(catalog.hasLongTimestamp).toBe(true);
      expect(catalog.hasLongValue["sid"]).toBe(true);
      const reqRot = catalog.cookies.find((c) => c.name === "req_rot");
      expect(reqRot.hasValueChanged).toBe(true);
      expect(reqRot.valueVariants.map((v) => v.label)).toEqual(["V1", "V2"]);
      const sid = catalog.cookies.find((c) => c.name === "sid");
      expect(sid.hasValueChanged).toBe(false);
      expect(sid.events.map((e) => e.action)).toEqual(["set-new", "set-same"]);
    });
  });

  describe("harProcessor auth headers, status boundaries, URL fallbacks, filtering, waterfall, and export", () => {
    it("recognizes every configured AUTH_HEADER_NAMES header and HTTP version/status normalization", () => {
      expect(AUTH_HEADER_NAMES.size).toBe(26);
      for (const headerName of AUTH_HEADER_NAMES) {
        const entry = normalizeHarEntry(
          {
            request: {
              method: "GET",
              url: "https://api.example.com/test",
              httpVersion: "h2",
              headers: [{ name: headerName.toUpperCase(), value: "secret" }],
            },
            response: { status: 200, httpVersion: "h2", headers: [], content: { size: 0 } },
          },
          0
        );
        expect(entry.hasHeaderAuthData, `auth header ${headerName}`).toBe(true);
        expect(entry.httpVersion).toBe("HTTP/2");
        expect(hasAnyMessageElement(entry)).toBe(true);
      }

      expect(getStatusRangeLabel(99)).toBe("Other");
      expect(getStatusRangeLabel(100)).toBe("1xx");
      expect(getStatusRangeLabel(199)).toBe("1xx");
      expect(getStatusRangeLabel(200)).toBe("2xx");
      expect(getStatusRangeLabel(299)).toBe("2xx");
      expect(getStatusRangeLabel(300)).toBe("3xx");
      expect(getStatusRangeLabel(399)).toBe("3xx");
      expect(getStatusRangeLabel(400)).toBe("4xx");
      expect(getStatusRangeLabel(499)).toBe("4xx");
      expect(getStatusRangeLabel(500)).toBe("5xx");
      expect(getStatusRangeLabel(599)).toBe("5xx");
      expect(getStatusRangeLabel(600)).toBe("Other");
      expect(getStatusRangeLabel(NaN)).toBe("Other");
    });

    it("handles URL fallback parsing, Content-Length & size calculations, Waterfall bounds, and HAR export", () => {
      const customProto = normalizeHarEntry(
        {
          request: {
            url: `custom-app://[invalid-ipv6/${"x".repeat(90)}`,
            httpVersion: "http/1.1",
            headers: [{ name: "Referer", value: "https://ref.example.com" }],
          },
          response: {
            status: 200,
            httpVersion: "http/1.1",
            headersSize: -1,
            bodySize: 250,
            headers: [
              { name: "Content-Length", value: "250" },
              { name: "Last-Modified", value: "Wed, 16 Dec 2026 06:00:00 GMT" },
              { name: "ETag", value: '"v1"' },
              { name: "Vary", value: "Accept-Encoding" },
              { name: "Content-Encoding", value: "br" },
            ],
            content: { size: 999, mimeType: "text/plain; charset=utf-8" },
          },
        },
        4,
        false
      );
      expect(customProto.domain).toBe("custom-app");
      expect(customProto.path.endsWith("...")).toBe(true);
      expect(customProto.httpVersion).toBe("HTTP/1.1");
      expect(customProto.responseTotalSize).toBe(250);
      expect(customProto.responseContentLength).toBe(250);
      expect(customProto.lastModified).toBe("2026-12-16 06:00:00");
      expect(customProto.responseMimeType).toBe("text/plain");
      expect(customProto.referer).toBe("https://ref.example.com");

      const dataUrlEntry = normalizeHarEntry(
        {
          request: { url: "data:text/plain;base64,SGVsbG8=" },
          response: { headersSize: -1, bodySize: -1, content: { size: -1 } },
        },
        0
      );
      expect(dataUrlEntry.domain).toBe("data");
      expect(dataUrlEntry.responseTotalSize).toBe("undefined");
      expect(dataUrlEntry.responseContentLength).toBe(0);

      // processHarData creator variants
      expect(processHarData({}).metadata.logCreator).toBe("Unknown");
      expect(
        processHarData({ log: { creator: { name: "ToolOnly" } } }).metadata.logCreator
      ).toBe("ToolOnly");
      expect(
        processHarData({ log: { creator: { name: "Tool", version: "2.0" } } }).metadata
          .logCreator
      ).toBe("Tool (2.0)");

      // filterHarEntries negative token & message filters
      const allFilters = {
        urlFilter: "example.com, -admin",
        selectedDomains: ["api.example.com"],
        selectedMethods: ["GET"],
        selectedStatusRanges: [{ label: "2xx" }],
        selectedTypes: ["Other"],
        selectedMessageElements: ["Plain"],
      };
      const e1 = normalizeHarEntry(
        {
          request: { method: "GET", url: "https://api.example.com/items" },
          response: { status: 200, content: { mimeType: "application/octet-stream" } },
        },
        0
      );
      const e2 = normalizeHarEntry(
        {
          request: { method: "GET", url: "https://api.example.com/admin" },
          response: { status: 200, content: { mimeType: "application/octet-stream" } },
        },
        1
      );
      expect(filterHarEntries([], allFilters)).toEqual([]);
      expect(filterHarEntries([e1, e2], { ...allFilters, selectedMethods: [] })).toEqual([]);
      expect(filterHarEntries([e1, e2], allFilters)).toEqual([e1]);

      // computeWaterfallBounds edge cases
      expect(computeWaterfallBounds([])).toEqual({
        global: { baseTime: 0, totalDuration: 1 },
        byPage: new Map(),
      });
      expect(
        computeWaterfallBounds([{ startedDateTime: "invalid", startTimeMs: 0, time: 10 }])
      ).toEqual({
        global: { baseTime: 0, totalDuration: 1 },
        byPage: new Map(),
      });
      const bounds = computeWaterfallBounds([
        { startTimeMs: 2000, time: 100, pageref: "p1" },
        { startTimeMs: 1000, time: 500, pageref: "p1" },
        { startTimeMs: 1500, time: 1200, pageref: "p1" },
      ]);
      expect(bounds.global).toEqual({ baseTime: 1000, totalDuration: 1700 });
      expect(bounds.byPage.get("p1")).toEqual({ baseTime: 1000, totalDuration: 1700 });

      // buildExportHar round-trip
      const exported = buildExportHar([e1], "0.6.0");
      expect(exported.log.version).toBe("1.2");
      expect(exported.log.creator).toEqual({ name: "HARlytics", version: "0.6.0" });
      expect(exported.log.entries[0].request.url).toBe("https://api.example.com/items");
    });
  });

  describe("chartUtils palettes, boundaries, and timeline bins", () => {
    it("exports valid non-empty hex palettes and classifies exact status & latency boundaries", () => {
      for (const hex of DATA_TONE_PALETTE) {
        expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
      }
      for (const map of [STATUS_COLORS, TYPE_COLORS, DELIVERY_COLORS, PROTOCOL_COLORS]) {
        for (const val of Object.values(map)) {
          expect(val).toMatch(/^#[0-9a-f]{6}$/i);
        }
      }

      // Exact status boundaries: 99, 100, 199, 300, 399, 400, 499, 500, 599, 600
      const boundaryEntries = [99, 100, 199, 200, 300, 399, 400, 499, 500, 599, 600].map(
        (st, idx) => ({
          status: st,
          type: "Fetch/XHR",
          httpVersion: "HTTP/2",
          domain: `d${idx % 10}.example.com`,
          path: `/p${idx}`,
          method: "GET",
          time: [10, 50, 150, 300, 600, 1000, 1500][idx % 7],
          responseContentLength: 100,
          startTimeMs: 1000 + idx * 100,
          timings: { dns: 1, connect: 1, ssl: 1, send: 1, wait: 5, receive: 1 },
        })
      );
      const summary = computeStatisticsSummary(boundaryEntries);
      expect(summary.kpis.status4xxCount).toBe(2); // 400 and 499
      expect(summary.kpis.status5xxCount).toBe(2); // 500 and 599
      expect(summary.kpis.errorCount).toBe(6); // 99, 400, 499, 500, 599, 600
      expect(summary.domains.length).toBe(10);
      const binErrors = summary.timelineBins.reduce((acc, b) => acc + b.errors, 0);
      expect(binErrors).toBe(6); // 99, 400, 499, 500, 599, 600
    });
  });

  describe("harValidator error messages, sequenceDiagramGenerator options, and utils helpers", () => {
    it("produces descriptive non-empty validation messages for each HAR error path", () => {
      const res = validateHar({
        log: {
          version: 123,
          creator: null,
          pages: [null, { id: "", title: 999 }],
          entries: [
            null,
            {
              startedDateTime: 12345,
              pageref: 99,
              request: {
                method: " ",
                url: "",
                httpVersion: null,
                headers: "bad",
                postData: "not-an-object",
              },
              response: {
                status: "200",
                httpVersion: null,
                headers: null,
                content: { size: "10" },
              },
              timings: null,
            },
          ],
        },
      });
      expect(res.isValid).toBe(false);
      for (const err of res.errors) {
        expect(err.path.length).toBeGreaterThan(0);
        expect(err.message.length).toBeGreaterThan(5);
      }
      expect(res.errors.map((e) => e.path)).toEqual(
        expect.arrayContaining([
          "log.entries[0]",
          "log.entries[1].request.method",
          "log.entries[1].request.postData",
          "log.entries[1].response.httpVersion",
          "log.entries[1].timings",
          "log.entries[1].pageref",
          "log.pages[0]",
          "log.pages[1].title",
        ])
      );
    });

    it("covers Mermaid title newlines, scheme/sec-fetch-mode flags, path semicolons, and complex query strings", () => {
      expect(truncateAndEscapeMarmaid("", 10)).toBe("");
      expect(
        generateMermaidHeaderAndTitle(true, "Line1\nLine2#Hash;Semi", true)
      ).toBe("sequenceDiagram\ntitle: Line1 Line2#35;Hash#59;Semi\nautonumber\n");

      const reqArrow = generateMermaidRequest(
        {
          domain: "api.example.com",
          method: "POST",
          path: "/items;jsessionid=123;plain#frag",
          url: "https://api.example.com/items",
          requestHeaderAll: [{ name: "Sec-Fetch-Mode", value: "cors" }],
        },
        true,
        false,
        true,
        true,
        true
      );
      expect(reqArrow).not.toContain("[POST]");
      expect(reqArrow).toContain("scheme:https");
      expect(reqArrow).toContain("fetch-mode:cors");
      expect(reqArrow).toContain("#35;frag");

      const fallbackReqArrow = generateMermaidRequest(
        {
          domain: "ws.example.com",
          method: "GET",
          path: "/chat",
          url: "wss:[invalid-url",
          requestHeaderAll: [],
        },
        false,
        true,
        true,
        true,
        true
      );
      expect(fallbackReqArrow).toContain("scheme:wss");
      expect(fallbackReqArrow).toContain("fetch-mode:n/a");

      const complexQs = generateMermaidQueryString(
        {
          domain: "api.example.com",
          requestQueryString: [
            { name: "filter", value: "{a|b}" },
            { name: "ok", value: "1" },
          ],
        },
        true,
        false,
        20
      );
      expect(complexQs).toContain("[Query String]");
      expect(complexQs).toContain("ok: 1");

      expect(escapeMermaidDiagram("")).toBe("");
      expect(escapeMermaidDiagram("already &amp; escaped")).toBe("already &amp; escaped");
    });

    it("covers utils.js timestamp exclusion, Mermaid escaping, CSS class helpers, and time/byte formatters", () => {
      expect(formatTimestamp("not-a-date")).toBe("");
      expect(formatTimestamp(new Date("invalid"))).toBe("");
      const d = new Date("2026-12-16T06:07:08.090Z");
      expect(formatTimestamp(d, true)).toBe("2026-12-16 06:07:08");
      expect(formatTimestamp(d, false)).toBe("2026-12-16 06:07:08.090");

      expect(escapeMermaidUtil("")).toBe("");
      expect(escapeMermaidUtil("a\\b:c;d@e&f")).toBe("a\\\\b&#58;c&#59;d&#64;e&amp;f");

      expect(truncateAndEscape("", 10)).toBe("");
      expect(truncateAndEscape("user@host;param=1", 20)).toBe("[Complex Value]");
      expect(truncateAndEscape("hello:world", 5)).toBe("hello...");

      expect(httpStatusCSSClass(0)).toBe("other");
      expect(httpStatusCSSClass(101)).toContain("info");
      expect(httpStatusCSSClass(204)).toContain("success");
      expect(httpStatusCSSClass(302)).toContain("redirect");
      expect(httpStatusCSSClass(404)).toContain("cliError");
      expect(httpStatusCSSClass(503)).toContain("srvError");
      expect(httpStatusCSSClass(700)).toContain("other ");

      expect(priorityCSSClass("VeryLow")).toContain("verylow");
      expect(priorityCSSClass("Low")).toContain("low ");
      expect(priorityCSSClass("low")).toContain("low ");
      expect(priorityCSSClass("Medium")).toContain("medium");
      expect(priorityCSSClass("medium")).toContain("medium");
      expect(priorityCSSClass("High")).toContain("high ");
      expect(priorityCSSClass("high")).toContain("high ");
      expect(priorityCSSClass("VeryHigh")).toContain("veryhigh");
      expect(priorityCSSClass("veryhigh")).toContain("veryhigh");
      expect(priorityCSSClass("Unknown")).toContain("other ");
    });
  });

  describe("Targeted Round-2 Survivor Killers", () => {
    it("verifies explicit list of all 26 auth headers and non-auth negative case", () => {
      const expectedAuthHeaders = [
        "authorization",
        "x-api-key",
        "api-key",
        "x-custom-auth",
        "x-session-token",
        "session-token",
        "x-csrf-token",
        "x-xsrf-token",
        "x-application-key",
        "x-client-id",
        "x-device-token",
        "x-access-token",
        "x-refresh-token",
        "x-tenant-id",
        "x-auth-token",
        "x-tracking-id",
        "x-user-id",
        "ocp-apim-subscription-key",
        "x-organization-id",
        "x-account-id",
        "x-otp",
        "x-workspace-id",
        "x-signature",
        "x-project-id",
        "x-partner-id",
        "x-instance-id",
      ];
      for (const h of expectedAuthHeaders) {
        const entry = normalizeHarEntry(
          {
            request: { headers: [{ name: h, value: "token" }] },
            response: { status: 200, headers: [], content: { size: 0 } },
          },
          0
        );
        expect(entry.hasHeaderAuthData, h).toBe(true);
      }

      const plainEntry = normalizeHarEntry(
        {
          request: { headers: [{ name: "accept-language", value: "en-US" }] },
          response: { status: 200, headers: [], content: { size: 0 } },
        },
        0
      );
      expect(plainEntry.hasHeaderAuthData).toBe(false);
      expect(hasAnyMessageElement(plainEntry)).toBe(false);
    });

    it("verifies CDN HIT/MISS cache status across Akamai, Fastly, CloudFront, KeyCDN, and Azure CDN", () => {
      const akamaiHit = analyzeCDN({
        response: {
          headers: [
            { name: "X-Akamai-Transformed", value: "9 -" },
            { name: "X-Cache", value: "TCP_HIT from a23.deploy.akamaitechnologies.com" },
          ],
        },
      });
      expect(akamaiHit.provider).toBe("Akamai");
      expect(akamaiHit.isFromCDN).toBe(true);
      expect(akamaiHit.isFromOrigin).toBe(false);

      const akamaiMiss = analyzeCDN({
        response: {
          headers: [
            { name: "X-Akamai-Transformed", value: "9 -" },
            { name: "X-Cache", value: "TCP_MISS from edge" },
          ],
        },
      });
      expect(akamaiMiss.isFromCDN).toBe(false);
      expect(akamaiMiss.isFromOrigin).toBe(true);

      const fastlyHit = analyzeCDN({
        response: {
          headers: [
            { name: "X-Fastly-Request-Id", value: "f-1" },
            { name: "X-Served-By", value: "cache-nrt" },
            { name: "X-Cache", value: "HIT" },
          ],
        },
      });
      expect(fastlyHit.provider).toBe("Fastly");
      expect(fastlyHit.cacheStatus).toBe("HIT");
      expect(fastlyHit.isFromCDN).toBe(true);
      expect(fastlyHit.isFromOrigin).toBe(false);

      const fastlyMiss = analyzeCDN({
        response: {
          headers: [
            { name: "X-Fastly-Request-Id", value: "f-2" },
            { name: "X-Served-By", value: "cache-nrt" },
            { name: "X-Cache", value: "MISS" },
          ],
        },
      });
      expect(fastlyMiss.cacheStatus).toBe("MISS");
      expect(fastlyMiss.isFromCDN).toBe(false);
      expect(fastlyMiss.isFromOrigin).toBe(true);

      const cfHit = analyzeCDN({
        response: {
          headers: [
            { name: "X-Amz-Cf-Id", value: "cf-1" },
            { name: "X-Cache", value: "Hit from cloudfront" },
          ],
        },
      });
      expect(cfHit.provider).toBe("CloudFront");
      expect(cfHit.cacheStatus).toBe("Hit from cloudfront");
      expect(cfHit.isFromCDN).toBe(true);
      expect(cfHit.isFromOrigin).toBe(false);

      const cfMiss = analyzeCDN({
        response: {
          headers: [
            { name: "X-Amz-Cf-Id", value: "cf-2" },
            { name: "X-Cache", value: "Miss from cloudfront" },
          ],
        },
      });
      expect(cfMiss.isFromCDN).toBe(false);
      expect(cfMiss.isFromOrigin).toBe(true);

      const keyHit = analyzeCDN({
        response: {
          headers: [
            { name: "X-CDN", value: "KeyCDN" },
            { name: "X-Cache", value: "HIT" },
          ],
        },
      });
      expect(keyHit.provider).toBe("KeyCDN");
      expect(keyHit.isFromCDN).toBe(true);

      const azureHit = analyzeCDN({
        response: {
          headers: [
            { name: "X-MSEdge-Ref", value: "Ref A" },
            { name: "X-Cache", value: "AZ_HIT" },
          ],
        },
      });
      expect(azureHit.provider).toBe("Azure CDN");
      expect(azureHit.isFromCDN).toBe(true);
    });

    it("verifies chartUtils single-entry percentiles, linear interpolation, bucket labels, and delivery breakdown", () => {
      const single = computeStatisticsSummary([
        {
          status: 200,
          type: "Doc",
          httpVersion: "HTTP/2",
          domain: "app.example.com",
          path: "/",
          method: "GET",
          time: 42,
          responseContentLength: 1000,
          startTimeMs: 5000,
          isFromDiskCache: true,
          timings: {},
        },
      ]);
      expect(single.kpis.medianTime).toBe(42);
      expect(single.kpis.p95Time).toBe(42);
      expect(single.latencyBuckets.map((b) => b.label)).toEqual([
        "< 50ms",
        "50–150ms",
        "150–300ms",
        "300–600ms",
        "600ms–1s",
        "> 1s",
      ]);
      expect(single.latencyBuckets.every((b) => /^#[0-9a-f]{6}$/i.test(b.color))).toBe(
        true
      );
      expect(single.distributions.delivery[0].name).toBe("Disk / Browser Cache");

      // 3 entries: [10, 110, 210] -> p50 = 110 (lo === hi === 1), p95 = idx 1.9 -> 110*0.1 + 210*0.9 = 200
      const interp = computeStatisticsSummary([
        {
          status: 200,
          type: "JS",
          domain: "cdn.example.com",
          path: "/1",
          time: 10,
          isFromCDN: true,
          cdnCacheStatus: "STALE",
          startTimeMs: 1000,
        },
        {
          status: 200,
          type: "JS",
          domain: "cdn.example.com",
          path: "/2",
          time: 110,
          cdnProvider: "CloudFront",
          isFromCDN: false,
          cdnCacheStatus: "MISS",
          startTimeMs: 1100,
        },
        {
          status: 200,
          type: "JS",
          domain: "origin.example.com",
          path: "/3",
          time: 210,
          cdnProvider: "None",
          isFromCDN: false,
          startTimeMs: 1200,
        },
      ]);
      expect(interp.kpis.medianTime).toBe(110);
      expect(interp.kpis.p95Time).toBeCloseTo(200, 5);
      expect(interp.distributions.delivery.map((d) => d.name)).toEqual([
        "CDN Hit",
        "CDN Miss",
        "Origin Direct",
      ]);
    });

    it("verifies exportToCSV exact CSV payload, DOM lifecycle, and formatTime/formatBytes/cache edge cases", async () => {
      let capturedBlob = null;
      const origCreateObj = URL.createObjectURL;
      const origRevokeObj = URL.revokeObjectURL;
      URL.createObjectURL = (blob) => {
        capturedBlob = blob;
        return "blob:test-csv";
      };
      let revoked = "";
      URL.revokeObjectURL = (u) => {
        revoked = u;
      };
      let appendedEl = null;
      let removedEl = null;
      const origAppend = document.body.appendChild.bind(document.body);
      const origRemove = document.body.removeChild.bind(document.body);
      document.body.appendChild = (el) => {
        appendedEl = el;
        el.click = () => {};
        return origAppend(el);
      };
      document.body.removeChild = (el) => {
        removedEl = el;
        return origRemove(el);
      };

      try {
        exportToCSV(
          [
            ['val "A"', null, undefined, 42],
            ["row2", "ok", "", 0],
          ],
          ["H1", "H2", "H3", "H4"],
          "",
          "_report"
        );
        expect(capturedBlob).toBeTruthy();
        expect(capturedBlob.type).toBe("text/csv;charset=utf-8;");
        const csvText =
          typeof capturedBlob.text === "function"
            ? await capturedBlob.text()
            : await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(reader.error);
                reader.readAsText(capturedBlob);
              });
        expect(csvText).toBe(
          'H1,H2,H3,H4\n"val ""A""","","","42"\n"row2","ok","","0"'
        );
        expect(appendedEl.tagName).toBe("A");
        expect(appendedEl.getAttribute("href")).toBe("blob:test-csv");
        expect(appendedEl.getAttribute("download")).toBe("export_report.csv");
        expect(appendedEl.style.visibility).toBe("hidden");
        expect(removedEl).toBe(appendedEl);
        expect(revoked).toBe("blob:test-csv");
      } finally {
        URL.createObjectURL = origCreateObj;
        URL.revokeObjectURL = origRevokeObj;
        document.body.appendChild = origAppend;
        document.body.removeChild = origRemove;
      }

      expect(escapeMermaidUtil(null)).toBe("");
      expect(truncateAndEscape(null, 10)).toBe("");
      expect(formatTime(null)).toBe("-");
      expect(formatTime(undefined)).toBe("-");
      expect(formatTime(NaN)).toBe("-");
      expect(formatTime(65000)).toBe("1min 05s");
      expect(formatTime(3665000)).toBe("1h 01min 05s");

      expect(formatBytes(null)).toBe("-");
      expect(formatBytes(undefined)).toBe("-");
      expect(formatBytes(-1)).toBe("-");
      expect(formatBytes(0)).toBe("0 B");
      expect(formatBytes(1024 ** 2)).toBe("1.0 MB");
      expect(formatBytes(1024 ** 3)).toBe("1.0 GB");
      expect(formatBytes(1024 ** 4)).toBe("1.0 TB");

      expect(parseCacheControl("")).toEqual({});
      expect(parseCacheControl(" public , max-age = 120 , must-revalidate ")).toEqual({
        public: true,
        "max-age": 120,
        "must-revalidate": true,
      });
      expect(parseCacheControlSummary()).toMatchObject({
        storage: "",
        ttl: "",
        policy: "None",
      });
    });
  });
});
