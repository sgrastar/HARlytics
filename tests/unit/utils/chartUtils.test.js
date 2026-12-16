import { describe, it, expect } from "vitest";
import {
  getStatusCodeData,
  getMimeTypeData,
  getEntryEffectiveBytes,
  computeStatisticsSummary,
} from "$lib/chartUtils";
import { processHarData } from "$lib/harProcessor";

describe("chartUtils", () => {
  describe("getStatusCodeData", () => {
    it("should return empty array for null or empty input", () => {
      expect(getStatusCodeData(null)).toEqual([]);
      expect(getStatusCodeData([])).toEqual([]);
    });

    it("should correctly group status codes into ranges", () => {
      const mockEntries = [
        { status: 200 },
        { status: 200 },
        { status: 404 },
        { status: 500 },
        { status: 301 },
      ];

      const expected = [
        { name: "200", value: 2 },
        { name: "300", value: 1 },
        { name: "400", value: 1 },
        { name: "500", value: 1 },
      ];

      expect(getStatusCodeData(mockEntries)).toEqual(expected);
    });

    it("should handle edge case status codes", () => {
      const mockEntries = [
        { status: 99 }, // Less than 100
        { status: 600 }, // More than 599
        { status: 200 }, // Normal case
      ];

      const expected = [
        { name: "200", value: 1 },
        { name: "Other", value: 2 },
      ];

      expect(getStatusCodeData(mockEntries)).toEqual(expected);
    });

    it("should handle all status code ranges", () => {
      const mockEntries = [
        { status: 101 },
        { status: 201 },
        { status: 301 },
        { status: 401 },
        { status: 501 },
      ];

      const expected = [
        { name: "100", value: 1 },
        { name: "200", value: 1 },
        { name: "300", value: 1 },
        { name: "400", value: 1 },
        { name: "500", value: 1 },
      ];

      expect(getStatusCodeData(mockEntries)).toEqual(expected);
    });
  });

  describe("getMimeTypeData", () => {
    it("should return empty array for null or empty input", () => {
      expect(getMimeTypeData(null)).toEqual([]);
      expect(getMimeTypeData([])).toEqual([]);
    });

    it("should correctly count entries by MIME type", () => {
      const mockEntries = [
        { type: "JS" },
        { type: "JS" },
        { type: "CSS" },
        { type: "Img" },
        { type: "Doc" },
      ];

      const expected = [
        { name: "Fetch/XHR", value: 0 },
        { name: "Doc", value: 1 },
        { name: "CSS", value: 1 },
        { name: "JS", value: 2 },
        { name: "Font", value: 0 },
        { name: "Img", value: 1 },
        { name: "Media", value: 0 },
        { name: "Manifest", value: 0 },
        { name: "WS", value: 0 },
        { name: "Wasm", value: 0 },
        { name: "Other", value: 0 },
      ];

      expect(getMimeTypeData(mockEntries)).toEqual(expected);
    });

    it("should maintain consistent order of MIME types", () => {
      const mockEntries = [
        { type: "Other" },
        { type: "JS" },
        { type: "Fetch/XHR" },
      ];

      const result = getMimeTypeData(mockEntries);
      expect(result[0].name).toBe("Fetch/XHR");
      expect(result[2].name).toBe("CSS");
      expect(result[3].name).toBe("JS");
      expect(result[result.length - 1].name).toBe("Other");
    });

    it("should handle all MIME types", () => {
      const mockEntries = [
        { type: "Fetch/XHR" },
        { type: "Doc" },
        { type: "CSS" },
        { type: "JS" },
        { type: "Font" },
        { type: "Img" },
        { type: "Media" },
        { type: "Manifest" },
        { type: "WS" },
        { type: "Wasm" },
        { type: "Other" },
      ];

      const result = getMimeTypeData(mockEntries);
      expect(result.length).toBe(11); // 全11種類のMIMEタイプ
      result.forEach((item) => {
        expect(item.value).toBe(1); // 各タイプが1つずつ
      });
    });
  });

  describe("getEntryEffectiveBytes & computeStatisticsSummary", () => {
    it("prioritizes responseContentLength, then transferSize, then responseBodySize", () => {
      expect(getEntryEffectiveBytes(null)).toBe(0);
      expect(
        getEntryEffectiveBytes({
          responseContentLength: 500,
          transferSize: 300,
          responseBodySize: 200,
        })
      ).toBe(500);
      expect(
        getEntryEffectiveBytes({
          responseContentLength: 0,
          transferSize: 300,
          responseBodySize: 200,
        })
      ).toBe(300);
      expect(
        getEntryEffectiveBytes({
          responseContentLength: -1,
          transferSize: 0,
          responseBodySize: 200,
        })
      ).toBe(200);
      expect(getEntryEffectiveBytes({ responseContentLength: 0 })).toBe(0);
    });

    it("computes KPIs, percentiles, delivery/protocol breakdown, domain phases, and timeline bins", () => {
      expect(computeStatisticsSummary(null)).toBeNull();
      expect(computeStatisticsSummary([])).toBeNull();

      const { entries } = processHarData({
        log: {
          version: "1.2",
          creator: { name: "Test", version: "1.0" },
          pages: [],
          entries: [
            {
              startedDateTime: "2026-12-16T06:00:00.000Z",
              time: 120,
              request: {
                method: "GET",
                url: "https://app.example.com/index.html",
                httpVersion: "h3",
                headers: [],
                queryString: [],
                cookies: [],
              },
              response: {
                status: 200,
                httpVersion: "h3",
                headers: [{ name: "Cache-Control", value: "no-store" }],
                cookies: [],
                content: { size: 15000, mimeType: "text/html" },
              },
              timings: { dns: 10, connect: 25, ssl: 15, send: 2, wait: 68, receive: 15 },
            },
            {
              startedDateTime: "2026-12-16T06:00:00.200Z",
              time: 35,
              request: {
                method: "GET",
                url: "https://cdn.example.com/bundle.js",
                httpVersion: "HTTP/2.0",
                headers: [],
                queryString: [],
                cookies: [],
              },
              response: {
                status: 200,
                httpVersion: "HTTP/2.0",
                headers: [
                  { name: "Cache-Control", value: "public, max-age=86400" },
                  { name: "Age", value: "1200" },
                  { name: "X-Amz-Cf-Id", value: "cf-1" },
                  { name: "X-Cache", value: "Hit from cloudfront" },
                ],
                cookies: [],
                content: { size: 95000, mimeType: "application/javascript" },
              },
              timings: { dns: 2, connect: 6, ssl: 4, send: 1, wait: 10, receive: 16 },
            },
            {
              startedDateTime: "2026-12-16T06:00:00.500Z",
              time: 220,
              request: {
                method: "GET",
                url: "https://cdn.example.com/miss.css",
                httpVersion: "HTTP/2.0",
                headers: [],
                queryString: [],
                cookies: [],
              },
              response: {
                status: 404,
                httpVersion: "HTTP/2.0",
                headers: [
                  { name: "X-Amz-Cf-Id", value: "cf-2" },
                  { name: "X-Cache", value: "Miss from cloudfront" },
                ],
                cookies: [],
                content: { size: 400, mimeType: "text/css" },
              },
              timings: { dns: 1, connect: 5, ssl: 2, send: 1, wait: 200, receive: 13 },
            },
            {
              startedDateTime: "2026-12-16T06:00:01.000Z",
              time: 850,
              request: {
                method: "POST",
                url: "https://api.example.com/v1/report",
                httpVersion: "HTTP/1.1",
                headers: [],
                queryString: [],
                cookies: [],
              },
              response: {
                status: 500,
                httpVersion: "HTTP/1.1",
                headers: [],
                cookies: [],
                content: { size: 512, mimeType: "application/json" },
              },
              timings: { dns: 5, connect: 15, ssl: 10, send: 5, wait: 815, receive: 10 },
            },
          ],
        },
      });

      const summary = computeStatisticsSummary(entries);
      expect(summary.kpis.totalRequests).toBe(4);
      expect(summary.kpis.errorCount).toBe(2);
      expect(summary.kpis.status4xxCount).toBe(1);
      expect(summary.kpis.status5xxCount).toBe(1);
      expect(summary.kpis.cacheHitCount).toBe(1);
      expect(summary.kpis.cdnCount).toBe(1);
      expect(summary.kpis.modernHttpCount).toBe(3);
      expect(summary.kpis.totalBytes).toBe(110912);
      expect(summary.kpis.maxTime).toBe(850);
      expect(summary.domains).toHaveLength(3);
      expect(summary.slowestEntries[0].path).toBe("/v1/report");
      expect(summary.largestEntries[0].path).toBe("/bundle.js");
      expect(summary.timelineBins.length).toBeGreaterThanOrEqual(8);
    });
  });
});
