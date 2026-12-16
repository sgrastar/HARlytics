import { describe, it, expect } from "vitest";
import {
  formatTime,
  formatBytes,
  parseCacheControl,
  parseCacheControlSummary,
  calculateFreshness,
  getHttpStatusDescription,
  getCommunicationType,
  getTopDomain,
  aggregateData,
  formatGMTtoUTC,
  formatToLocalTime,
  formatPostDataValue,
  normalizePostData,
  parsePostData,
  getEntryId,
  normalizeHeaders,
  calculateTimingBarWidth,
  calculateTimingBarLeft,
} from "$lib/utils";
import {
  parseSetCookieHeader,
  resolveEntryCookies,
  inspectStructuredCookieValue,
  aggregateCookieCatalog,
} from "$lib/cookieUtils";
import {
  getStatusCodeData,
  getEntryEffectiveBytes,
  computeStatisticsSummary,
} from "$lib/chartUtils";

describe("Mutation 70%+ Target — Batch 1 (utils, cookieUtils, chartUtils)", () => {
  describe("utils.js comprehensive coverage & boundary assertions", () => {
    it("covers HTTP status table descriptions and exact error message", () => {
      const expectedStatuses = [
        [101, "Switching Protocols"],
        [102, "Processing"],
        [202, "Accepted"],
        [203, "Non-Authoritative Information"],
        [205, "Reset Content"],
        [206, "Partial Content"],
        [207, "Multi-Status"],
        [208, "Already Reported"],
        [300, "Multiple Choices"],
        [303, "See Other"],
        [305, "Use Proxy"],
        [402, "Payment Required"],
        [406, "Not Acceptable"],
        [407, "Proxy Authentication Required"],
        [408, "Request Timeout"],
        [409, "Conflict"],
        [410, "Gone"],
        [411, "Length Required"],
        [412, "Precondition Failed"],
        [413, "Payload Too Large"],
        [414, "URI Too Long"],
        [415, "Unsupported Media Type"],
        [416, "Range Not Satisfiable"],
        [417, "Expectation Failed"],
        [421, "Misdirected Request"],
        [422, "Unprocessable Entity"],
        [423, "Locked"],
        [424, "Failed Dependency"],
        [426, "Upgrade Required"],
        [428, "Precondition Required"],
        [431, "Request Header Fields Too Large"],
        [501, "Not Implemented"],
        [505, "HTTP Version Not Supported"],
        [506, "Variant Also Negotiates"],
        [507, "Insufficient Storage"],
        [508, "Loop Detected"],
        [510, "Not Extended"],
      ];
      for (const [code, desc] of expectedStatuses) {
        expect(getHttpStatusDescription(code), `status ${code}`).toBe(
          `${code} ${desc}`
        );
      }
      expect(() => getHttpStatusDescription(999)).toThrow(
        "Invalid HTTP status code: 999"
      );
    });

    it("covers aggregateData, formatGMTtoUTC, formatToLocalTime, and getTopDomain", () => {
      expect(getTopDomain("")).toBe("");
      expect(getTopDomain(null)).toBe("");
      expect(getTopDomain("example.com")).toBe("example.com");
      expect(getTopDomain("sub.api.example.com")).toBe("example.com");

      const agg = aggregateData(
        [{ method: "GET" }, { method: "POST" }, { method: "GET" }, {}],
        "method"
      );
      expect(agg).toEqual([
        { name: "GET", value: 2 },
        { name: "POST", value: 1 },
        { name: "", value: 1 },
      ]);

      expect(formatGMTtoUTC("")).toBe("");
      expect(formatGMTtoUTC("not-a-valid-date")).toBe("");
      expect(formatGMTtoUTC("Wed, 16 Dec 2026 06:07:08 GMT")).toContain(
        "2026-12-16 06:07:08"
      );

      expect(formatToLocalTime("")).toBe("");
      expect(formatToLocalTime("not-a-valid-date")).toBe("");
      const localFormatted = formatToLocalTime("Wed, 16 Dec 2026 06:07:08 GMT");
      expect(localFormatted).toMatch(/\(.*, UTC[+-]\d{4}\)$/);
    });

    it("covers normalizePostData, formatPostDataValue, and all parsePostData binary magic headers", () => {
      expect(normalizePostData(null)).toEqual([]);
      expect(
        normalizePostData({
          mimeType: "application/x-www-form-urlencoded",
          params: [{ name: "user", value: "alice" }, { value: "orphan" }],
        })
      ).toEqual([
        { name: "Content-Type", value: "application/x-www-form-urlencoded" },
        { name: "user", value: "alice" },
        { name: "", value: "orphan" },
      ]);

      expect(
        normalizePostData({
          mimeType: "application/x-www-form-urlencoded; charset=UTF-8",
          text: "foo=bar&baz=123",
        })
      ).toEqual([
        {
          name: "Content-Type",
          value: "application/x-www-form-urlencoded; charset=UTF-8",
        },
        { name: "foo", value: "bar" },
        { name: "baz", value: "123" },
      ]);

      expect(
        normalizePostData({
          mimeType: "text/plain",
          text: "hello raw",
        })
      ).toEqual([
        { name: "Content-Type", value: "text/plain" },
        { name: "Raw Data", value: "hello raw" },
      ]);

      expect(normalizePostData({ params: [] })).toEqual([]);

      const long500 = "a".repeat(500);
      const long501 = "a".repeat(501);
      expect(formatPostDataValue(long500, "text/plain")).toBe(long500);
      expect(formatPostDataValue(long501, "text/plain")).toBe(
        `${long500}... [Text Truncated]`
      );
      expect(formatPostDataValue({ big: "x".repeat(1005) }, "application/json")).toBe(
        "[Complex Object]"
      );

      // Binary format magic bytes
      const magicCases = [
        ["\x1F\x8B\x08\x00payload", "gzip"],
        ["PK\x03\x04archive", "zip"],
        ["%PDF-1.7\n...", "pdf"],
        ["\xFF\xD8\xFF\xE0jpeg", "jpeg"],
        ["GIF89a...", "gif"],
        ["\xCE\xB2\xCF\x81brotli", "brotli"],
        ["\x28\xB5\x2F\xFDzstd", "zstd"],
        ["\x5D\x00\x00\x80lzma", "lzma"],
        ["\x08\x01\x12\x03", "protobuf"],
      ];
      for (const [raw, expectedFmt] of magicCases) {
        const parsed = parsePostData({
          mimeType: "application/octet-stream",
          text: raw,
        });
        expect(parsed.format, expectedFmt).toBe(expectedFmt);
        expect(parsed.text).toBe(`[${expectedFmt.toUpperCase()} Data]`);
      }

      // Form-urlencoded without text (params only) and without params (text only)
      const formParamsOnly = parsePostData({
        mimeType: "application/x-www-form-urlencoded",
        params: [{ name: "a%20b", value: "1%2B2" }],
      });
      expect(formParamsOnly.text).toBe("");
      expect(formParamsOnly.params).toEqual([{ name: "a b", value: "1+2" }]);

      const formTextOnly = parsePostData({
        mimeType: "application/x-www-form-urlencoded",
        text: "k=v%201",
      });
      expect(formTextOnly.text).toBe("k=v 1");
      expect(formTextOnly.params).toBeUndefined();
    });

    it("covers calculateFreshness Cloudflare/CloudFront variants, getCommunicationType extensions, and timing bar math", () => {
      for (const cfStatus of ["EXPIRED", "REVALIDATED", "UPDATING"]) {
        const res = calculateFreshness({
          response: {
            headers: [
              { name: "CF-RAY", value: "ray-1" },
              { name: "CF-Cache-Status", value: cfStatus },
            ],
          },
        });
        expect(res.cdn.status).toBe("Fresh");
      }
      for (const cfStatus of ["NONE", "UNKNOWN"]) {
        const res = calculateFreshness({
          response: {
            headers: [
              { name: "CF-RAY", value: "ray-1" },
              { name: "CF-Cache-Status", value: cfStatus },
            ],
          },
        });
        expect(res.cdn.status).toBe("Not Cacheable");
      }
      const cfErr = calculateFreshness({
        response: {
          headers: [
            { name: "X-Amz-Cf-Id", value: "cf-1" },
            { name: "X-Cache", value: "Error from cloudfront" },
          ],
        },
      });
      expect(cfErr.cdn.status).toBe("Unknown");

      // Uppercase extension URLs to verify lowerUrl & endsWith
      expect(
        getCommunicationType({
          request: { url: "https://cdn.example.com/ICON.SVG" },
          response: { content: { mimeType: "application/octet-stream" } },
        })
      ).toBe("Img");
      expect(
        getCommunicationType({
          request: { url: "https://cdn.example.com/APP.MJS" },
          response: { content: { mimeType: "text/plain" } },
        })
      ).toBe("JS");
      expect(
        getCommunicationType({
          request: { url: "https://cdn.example.com/not.svg.bak" },
          response: { content: { mimeType: "application/octet-stream" } },
        })
      ).toBe("Other");

      expect(getEntryId({})).toBe("no-page|||");
      expect(normalizeHeaders(null)).toEqual([]);

      // Timing bar boundaries
      expect(calculateTimingBarWidth(10, 0)).toBe(0);
      expect(calculateTimingBarWidth(10, -5)).toBe(0);
      const timings = { blocked: 0, dns: 10, connect: 20, ssl: -1, send: 5, wait: 15, receive: 50 };
      expect(calculateTimingBarLeft(timings, "blocked", 100)).toBe(0);
      expect(calculateTimingBarLeft(timings, "dns", 100)).toBe(0);
      expect(calculateTimingBarLeft(timings, "connect", 100)).toBe(10);
      expect(calculateTimingBarLeft(timings, "receive", 100)).toBe(50);
      expect(calculateTimingBarLeft(timings, "receive", 0)).toBe(0);
    });
  });

  describe("cookieUtils.js Node Buffer fallback, exact catalog fields, and length boundaries", () => {
    it("decodes base64url JWTs both with atob and via Buffer fallback", () => {
      // Payload {"u":"a-b_c"} -> eyJ1IjoiYS1iX2MifQ (length 18, base64url chars)
      const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
        "base64url"
      );
      const payload = Buffer.from(JSON.stringify({ sub: "user_1~>?-", ok: true })).toString(
        "base64url"
      );
      const jwt = `  ${header}.${payload}.sig  `;

      const withAtob = inspectStructuredCookieValue(jwt);
      expect(withAtob.kind).toBe("jwt");
      expect(JSON.parse(withAtob.formatted).payload.sub).toBe("user_1~>?-");

      const origAtob = globalThis.atob;
      try {
        globalThis.atob = undefined;
        const withBuffer = inspectStructuredCookieValue(jwt);
        expect(withBuffer.kind).toBe("jwt");
        expect(JSON.parse(withBuffer.formatted).payload.sub).toBe("user_1~>?-");
      } finally {
        globalThis.atob = origAtob;
      }

      // Non-JSON strings starting with { or [
      expect(inspectStructuredCookieValue("{plain-string")).toEqual({
        kind: null,
        formatted: "",
      });
      expect(inspectStructuredCookieValue("plain-end}")).toEqual({
        kind: null,
        formatted: "",
      });
    });

    it("verifies exact length boundaries (30 vs 31, 10 vs 11, 20 vs 21) and detailed variant/event fields", () => {
      // Exact boundary where all hasLong* flags stay FALSE
      const exactBound = aggregateCookieCatalog([
        {
          sequenceNumber: 1,
          timestamp: "1234567890", // length 10 -> false
          method: "GET",
          status: 200,
          domain: "d".repeat(30), // length 30 -> false
          path: "/" + "p".repeat(29), // length 30 -> false
          url: "https://example.com",
          requestCookies: [{ name: "n".repeat(20), value: "" }], // length 20, empty val
          responseCookies: [],
        },
        {
          sequenceNumber: 2,
          timestamp: "12:00",
          method: "GET",
          status: 200,
          domain: "a.com",
          path: "/",
          url: "https://a.com/",
          // No cookies on entry 2
        },
      ]);
      expect(exactBound.hasLongPath).toBe(false);
      expect(exactBound.hasLongDomain).toBe(false);
      expect(exactBound.hasLongTimestamp).toBe(false);
      expect(exactBound.entriesWithCookiesCount).toBe(1);
      expect(exactBound.cookieNames).toEqual(["n".repeat(20)]);
      expect(exactBound.hasLongValue["n".repeat(20)]).toBeUndefined();

      const c0 = exactBound.cookies[0];
      expect(c0.wasDeleted).toBe(false);
      expect(c0.latestValue).toBe("");
      expect(c0.domains).toEqual(["d".repeat(30)]);
      expect(c0.events[0]).toMatchObject({
        id: `0-${"n".repeat(20)}`,
        action: "sent",
        hasReq: true,
        reqValue: "",
        hasRes: false,
        resValue: "",
      });
      expect(c0.valueVariants[0]).toMatchObject({
        label: "V1",
        value: "",
        reqSeqs: [1],
        setSeqs: [],
        firstEventId: `0-${"n".repeat(20)}`,
      });

      // Set-Cookie lifecycle: set-new -> set-changed with minimal attributes
      const lifecycle = aggregateCookieCatalog([
        {
          uniqueEntryId: "e1",
          sequenceNumber: 10,
          timestamp: "12345678901", // length 11 -> true
          method: "POST",
          status: 200,
          domain: "auth.example.com",
          path: "/login",
          url: "https://auth.example.com/login",
          requestCookies: [],
          responseCookies: [{ name: "k".repeat(21), value: "val1" }, {}],
        },
        {
          uniqueEntryId: "e2",
          sequenceNumber: 20,
          timestamp: "12:01",
          method: "POST",
          status: 200,
          domain: "api.example.com",
          path: "/refresh",
          url: "https://api.example.com/refresh",
          requestCookies: [],
          responseCookies: [
            {
              name: "k".repeat(21),
              value: "val2",
              domain: ".example.com",
              path: "/api",
              expires: "Wed, 21 Oct 2030 07:28:00 GMT",
              maxAge: "900",
              sameSite: "Strict",
              httpOnly: true,
              secure: true,
            },
          ],
        },
      ]);
      expect(lifecycle.hasLongTimestamp).toBe(true);
      expect(lifecycle.hasLongValue["k".repeat(21)]).toBe(true);
      expect(lifecycle.entriesWithCookiesCount).toBe(2);
      const kc = lifecycle.cookies[0];
      expect(kc.domains).toEqual(["auth.example.com", "api.example.com"]);
      expect(kc.distinctValues).toEqual(["val1", "val2"]);
      expect(kc.hasValueChanged).toBe(true);
      expect(kc.latestAttributes).toEqual({
        domain: ".example.com",
        hostDomain: "api.example.com",
        path: "/api",
        expires: "Wed, 21 Oct 2030 07:28:00 GMT",
        maxAge: "900",
        httpOnly: true,
        secure: true,
        sameSite: "Strict",
      });
      expect(kc.events[0]).toMatchObject({
        id: `e1-${"k".repeat(21)}`,
        action: "set-new",
        hasReq: false,
        reqValue: "",
        hasRes: true,
        resValue: "val1",
      });
      expect(kc.events[1].action).toBe("set-changed");
      expect(kc.valueVariants[0]).toMatchObject({
        setSeqs: [10],
        reqSeqs: [],
        firstEventId: `e1-${"k".repeat(21)}`,
      });
      expect(kc.valueVariants[1]).toMatchObject({
        setSeqs: [20],
        reqSeqs: [],
        firstEventId: `e2-${"k".repeat(21)}`,
      });
    });
  });

  describe("chartUtils.js exact numeric KPIs, domain timing averages, timeline bins, and top-N sorting", () => {
    it("verifies exact arithmetic for KPIs, domain phases, timeline bin clamping, and slowest/largest lists", () => {
      const entries = [
        {
          status: 200,
          type: "JS",
          httpVersion: "HTTP/3",
          domain: "a.example.com",
          path: "/slow.js",
          method: "GET",
          time: 400,
          responseBodySize: 2000,
          startedDateTime: "2026-12-16T00:00:01.000Z", // 1000ms after first
          isFromCDN: true,
          cdnProvider: "Cloudflare",
          cdnCacheStatus: "HIT",
          timings: { dns: 20, connect: 50, ssl: 30, wait: 200, receive: 100 },
        },
        {
          status: 502,
          type: "", // fallback to "Other"
          httpVersion: "UNKNOWN/1", // fallback to "Other"
          domain: "a.example.com",
          path: "/fast-err",
          method: "POST",
          time: 100,
          responseBodySize: 500,
          startedDateTime: "2026-12-16T00:00:00.000Z", // earliest start
          cdnProvider: "None",
          isCached: true, // Disk / Browser Cache via isCached
          timings: { dns: 10, connect: 10, ssl: 20, wait: 40, receive: 20 },
        },
        {
          status: 404,
          type: "JS",
          httpVersion: "HTTP/1.1",
          domain: "", // fallback to "unknown"
          path: "/mid-miss",
          method: "GET",
          time: 0, // zero time handling
          responseBodySize: 8000,
          startedDateTime: "2026-12-16T00:00:01.400Z", // exact maxEndMs (1000 + 400 = 1400ms) -> idx === binCount clamp!
          cdnProvider: "Fastly",
          isFromCDN: false,
          cdnCacheStatus: "", // empty status on CDN edge -> CDN Miss
        },
      ];

      expect(getStatusCodeData([{ status: 600 }, { status: NaN }])).toEqual([
        { name: "Other", value: 2 },
      ]);

      const s = computeStatisticsSummary(entries);
      // KPIs exact math: n = 3, times = [0, 100, 400] -> sum=500, avg=500/3, median=100, max=400
      expect(s.kpis.totalRequests).toBe(3);
      expect(s.kpis.avgTime).toBeCloseTo(500 / 3, 5);
      expect(s.kpis.medianTime).toBe(100);
      expect(s.kpis.maxTime).toBe(400);
      // Bytes: 2000 + 500 + 8000 = 10500, avg = 3500, max = 8000
      expect(s.kpis.totalBytes).toBe(10500);
      expect(s.kpis.avgBytes).toBe(3500);
      expect(s.kpis.maxBytes).toBe(8000);
      // Rates: errors = 2 (502, 404) -> 200/3 %, cacheHit = 2 (HIT, isCached) -> 200/3 %, cdn = 1 -> 100/3 %, modernHttp = 1 -> 100/3 %
      expect(s.kpis.errorRate).toBeCloseTo((2 / 3) * 100, 5);
      expect(s.kpis.cacheHitRate).toBeCloseTo((2 / 3) * 100, 5);
      expect(s.kpis.cdnRate).toBeCloseTo((1 / 3) * 100, 5);
      expect(s.kpis.modernHttpRate).toBeCloseTo((1 / 3) * 100, 5);
      expect(s.kpis.totalSpanMs).toBe(1400);

      // Distributions exact counts & bytes
      expect(s.distributions.type).toEqual([
        { name: "JS", count: 2, bytes: 10000, color: "#2dd4bf" },
        { name: "Other", count: 1, bytes: 500, color: "#64748b" },
      ]);
      expect(s.distributions.protocol.map((p) => [p.name, p.count, p.bytes])).toEqual([
        ["HTTP/3", 1, 2000],
        ["HTTP/1.1", 1, 8000],
        ["Other", 1, 500],
      ]);
      expect(s.distributions.delivery.map((d) => [d.name, d.count])).toEqual([
        ["CDN Hit", 1],
        ["Disk / Browser Cache", 1],
        ["CDN Miss", 1],
      ]);

      // Latency buckets percent & bytes: 0ms & 100ms & 400ms -> bucket0=1 (8000B), bucket1=1 (500B), bucket3=1 (2000B)
      expect(s.latencyBuckets[0].percent).toBeCloseTo(100 / 3, 5);
      expect(s.latencyBuckets[0].bytes).toBe(8000);
      expect(s.latencyBuckets[1].bytes).toBe(500);
      expect(s.latencyBuckets[3].bytes).toBe(2000);
      expect(s.maxBucketCount).toBe(1);

      // Domain breakdown exact averages for a.example.com (2 requests)
      const domA = s.domains.find((d) => d.domain === "a.example.com");
      expect(domA.count).toBe(2);
      expect(domA.bytes).toBe(2500);
      expect(domA.errorCount).toBe(1);
      expect(domA.maxTime).toBe(400);
      expect(domA.avgTime).toBe(250); // (400 + 100) / 2
      expect(domA.avgDns).toBe(15); // (20 + 10) / 2
      // Entry 1: connect=50 >= ssl=30 -> connectOnly=20, connectPlusSsl=50
      // Entry 2: connect=10 < ssl=20 -> connectOnly=10, connectPlusSsl=30 -> sum=80, avg=40
      expect(domA.avgConnect).toBe(40);
      expect(domA.avgWait).toBe(120); // (200 + 40) / 2
      expect(domA.avgReceive).toBe(60); // (100 + 20) / 2

      const domUnknown = s.domains.find((d) => d.domain === "unknown");
      expect(domUnknown.count).toBe(1);

      // Timeline bins exact offsets, requests sum, bytes sum
      expect(s.timelineBins.length).toBe(8);
      expect(s.timelineBins[0].startOffsetMs).toBe(0);
      expect(s.timelineBins[0].endOffsetMs).toBe(1400 / 8);
      expect(s.timelineBins[0].requests).toBe(1);
      expect(s.timelineBins[0].bytes).toBe(500);
      expect(s.timelineBins[7].requests).toBe(1); // clamped idx === 8 -> 7
      expect(s.timelineBins[7].bytes).toBe(8000);

      // Slowest & Largest ordering and phase percentages
      expect(s.slowestEntries.map((e) => e.path)).toEqual([
        "/slow.js",
        "/fast-err",
        "/mid-miss",
      ]);
      expect(s.slowestEntries[0].wait).toBe(200);
      expect(s.slowestEntries[0].receive).toBe(100);
      expect(s.slowestEntries[0].setup).toBe(100);
      expect(s.slowestEntries[2].time).toBe(0);

      expect(s.largestEntries.map((e) => e.path)).toEqual([
        "/mid-miss",
        "/slow.js",
        "/fast-err",
      ]);
      expect(s.largestEntries[2].type).toBe("Other");
      expect(s.largestEntries[2].isCached).toBe(true);
    });
  });
});
