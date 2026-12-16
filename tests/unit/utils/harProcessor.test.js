import { describe, it, expect } from "vitest";
import {
  normalizeHarEntry,
  processHarData,
  computeEntryStats,
  filterHarEntries,
  computeWaterfallBounds,
  buildExportHar,
} from "$lib/harProcessor";
import {
  statusRanges,
  communicationTypes,
  httpMethods,
  messageElements,
} from "$lib/constants";

const createRawEntry = (overrides = {}) => ({
  startedDateTime: "2025-03-11T12:00:00.000Z",
  time: 150,
  pageref: "page_1",
  _priority: "High",
  _resourceType: "xhr",
  request: {
    method: "POST",
    url: "https://api.example.com/v1/items?limit=10",
    httpVersion: "h2",
    headers: [
      { name: "Authorization", value: "Bearer secret" },
      { name: "Referer", value: "https://example.com/" },
    ],
    queryString: [{ name: "limit", value: "10" }],
    cookies: [{ name: "sid", value: "req_123" }],
    bodySize: 24,
    postData: {
      mimeType: "application/json",
      text: '{"key":"val:1"}',
    },
    ...(overrides.request || {}),
  },
  response: {
    status: 200,
    statusText: "OK",
    httpVersion: "h2",
    headers: [
      { name: "content-length", value: "512" },
      { name: "cache-control", value: "public, max-age=3600" },
      { name: "age", value: "120" },
      { name: "cf-ray", value: "89abcdef-NRT" },
      { name: "cf-cache-status", value: "HIT" },
      { name: "set-cookie", value: "sid=res_456; Path=/; HttpOnly" },
    ],
    cookies: [{ name: "sid", value: "res_456" }],
    content: {
      size: 512,
      mimeType: "application/json; charset=utf-8",
    },
    headersSize: 120,
    bodySize: 512,
    ...(overrides.response || {}),
  },
  timings: {
    blocked: 5,
    dns: 10,
    connect: 20,
    ssl: 15,
    send: 2,
    wait: 80,
    receive: 18,
    ...(overrides.timings || {}),
  },
  ...Object.fromEntries(
    Object.entries(overrides).filter(
      ([k]) => k !== "request" && k !== "response" && k !== "timings"
    )
  ),
});

describe("harProcessor", () => {
  describe("normalizeHarEntry", () => {
    it("produces a flat normalized entry without nested pages array or duplicate aliases", () => {
      const normalized = normalizeHarEntry(createRawEntry(), 0, true);

      expect(normalized.pages).toBeUndefined();
      expect(normalized.uniqueEntryId).toBe("0");
      expect(normalized.sequenceNumber).toBe(1);
      expect(normalized.pageref).toBe("page_1");
      expect(normalized.domain).toBe("api.example.com");
      expect(normalized.topDomain).toBe("example.com");
      expect(normalized.path).toBe("/v1/items");
      expect(normalized.httpVersion).toBe("HTTP/2");
      expect(normalized.hasHeaderAuthData).toBe(true);
      expect(normalized.setCookieCount).toBe(1);
      expect(normalized.age).toBe(120);
      expect(normalized.cacheStorage).toBe("Public");
      expect(normalized.cacheTTL).toBe("1h");
      expect(normalized.cdnProvider).toBe("Cloudflare");
      expect(normalized.cdnDataSource).toBe("CDN");
      expect(normalized.cdnEdgeLocation).toBe("NRT");
      expect(normalized.requestCookieMap.sid).toBe("req_123");
      expect(normalized.responseCookieMap.sid).toBe("res_456");
      expect(normalized.requestHeaderAll).toHaveLength(2);
    });

    it("does not pollute parsed POST data with Mermaid escape entities", () => {
      const normalized = normalizeHarEntry(createRawEntry(), 0, false);
      expect(normalized.requestPostData.params).toEqual([
        { name: "key", value: "val:1" },
      ]);
    });

    it("handles malformed URLs and missing optional HAR fields without throwing", () => {
      const minimalEntry = {
        startedDateTime: "invalid-date",
        request: { url: "data:text/plain;base64,SGVsbG8=" },
        response: {},
      };
      const normalized = normalizeHarEntry(minimalEntry, 4, false);
      expect(normalized.uniqueEntryId).toBe("4");
      expect(normalized.domain).toBe("data");
      expect(normalized.httpVersion).toBe("");
      expect(normalized.status).toBe(0);
      expect(normalized.statusRangeLabel).toBe("Other");
    });
  });

  describe("processHarData & computeEntryStats", () => {
    it("detects _initiator across any entry (not only entries[0]) and aggregates status ranges", () => {
      const har = {
        log: {
          version: "1.2",
          creator: { name: "Chrome", version: "130.0" },
          pages: [{ id: "page_1", title: "Home", pageTimings: { onLoad: 420 } }],
          entries: [
            createRawEntry({ _initiator: undefined }),
            createRawEntry({
              _initiator: { type: "script" },
              response: {
                status: 404,
                headers: [],
                cookies: [],
                content: { size: 0, mimeType: "text/plain" },
              },
            }),
          ],
        },
      };

      const { pages, entries, metadata, stats } = processHarData(har);
      expect(pages).toHaveLength(1);
      expect(entries).toHaveLength(2);
      expect(metadata.logCreator).toBe("Chrome (130.0)");
      expect(stats.hasInitiatorInfo).toBe(true);
      expect(stats.statusCounts["2xx"]).toBe(1);
      expect(stats.statusCounts["4xx"]).toBe(1);
    });
  });

  describe("filterHarEntries", () => {
    const entries = [
      normalizeHarEntry(
        createRawEntry({
          request: {
            method: "GET",
            url: "https://cdn.example.com/assets/app.js",
            headers: [],
            queryString: [],
            cookies: [],
            postData: undefined,
          },
          response: {
            status: 200,
            headers: [],
            cookies: [],
            content: { size: 100, mimeType: "application/javascript" },
          },
        }),
        0,
        false
      ),
      normalizeHarEntry(createRawEntry(), 1, false),
    ];

    const baseFilters = {
      urlFilter: "",
      selectedDomains: [],
      selectedMethods: [...httpMethods],
      selectedStatusRanges: [...statusRanges],
      selectedTypes: [...communicationTypes],
      selectedMessageElements: [...messageElements],
    };

    it("filters by include and exclude URL tokens", () => {
      expect(
        filterHarEntries(entries, { ...baseFilters, urlFilter: "assets" })
      ).toHaveLength(1);
      expect(
        filterHarEntries(entries, { ...baseFilters, urlFilter: "example.com, -assets" })
      ).toHaveLength(1);
    });

    it("filters by message elements (Plain vs Authorization)", () => {
      const plainOnly = filterHarEntries(entries, {
        ...baseFilters,
        selectedMessageElements: ["Plain"],
      });
      expect(plainOnly).toHaveLength(1);
      expect(plainOnly[0].method).toBe("GET");
    });
  });

  describe("computeWaterfallBounds", () => {
    it("handles 100,000 entries without call stack overflow", () => {
      const largeList = Array.from({ length: 100000 }, (_, i) => ({
        startTimeMs: 1000000 + i * 5,
        time: 50,
        pageref: "page_1",
      }));

      const bounds = computeWaterfallBounds(largeList);
      expect(bounds.global.baseTime).toBe(1000000);
      expect(bounds.global.totalDuration).toBe(99999 * 5 + 50);
      expect(bounds.byPage.get("page_1").totalDuration).toBe(99999 * 5 + 50);
    });
  });

  describe("buildExportHar", () => {
    it("exports normalized entries back into valid HAR 1.2 format", () => {
      const normalized = [normalizeHarEntry(createRawEntry(), 0, false)];
      const exported = buildExportHar(normalized, "0.6.0");
      expect(exported.log.version).toBe("1.2");
      expect(exported.log.entries).toHaveLength(1);
      expect(exported.log.entries[0].request.headers).toHaveLength(2);
    });
  });
});
