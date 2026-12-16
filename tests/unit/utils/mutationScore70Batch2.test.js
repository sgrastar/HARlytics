import { describe, it, expect } from "vitest";
import { formatTime, formatBytes } from "$lib/utils";
import {
  truncateAndEscapeMarmaid,
  escapeForMermaid,
  generateMermaidRequest,
  generateMermaidQueryString,
  generateMermaidPostData,
  generateMermaidRequestCookies,
  generateMermaidResponse,
  generateMermaidResponseCookies,
  generatePlantUMLRequest,
  generatePlantUMLQueryString,
  generatePlantUMLPostData,
  generatePlantUMLRequestCookies,
  generatePlantUMLResponse,
  generatePlantUMLResponseCookies,
  buildMermaidSequence,
  buildPlantUMLSequence,
} from "$lib/sequenceDiagramGenerator";
import {
  normalizeHarEntry,
  computeEntryStats,
  processHarData,
  filterHarEntries,
  computeWaterfallBounds,
  buildExportHar,
} from "$lib/harProcessor";

describe("Mutation 70%+ Target — Batch 2 (sequenceDiagramGenerator, harProcessor)", () => {
  describe("sequenceDiagramGenerator.js Mermaid & PlantUML exact output assertions", () => {
    it("verifies Mermaid escaping, request path semicolon rules, scheme fallbacks, and query/postData/cookie notes", () => {
      expect(truncateAndEscapeMarmaid(null, 10)).toBe("");
      expect(escapeForMermaid("a\\b<c>{d}|e")).toBe(
        "ab&lt;c&gt;&#123;d&#125;&#124;e"
      );

      // Path with ;key=val (escaped to #59;) vs ;plain (preserved), plus unknown scheme & missing headers
      const reqNoScheme = generateMermaidRequest(
        {
          domain: "api.example.com",
          method: "GET",
          path: "/matrix;k=1;plain",
          url: "noscheme-path",
        },
        false,
        true,
        true,
        true,
        true
      );
      expect(reqNoScheme).toBe(
        "Browser->>api.example.com: [GET] /matrix#59;k=1#59;plain scheme:unknown fetch-mode:n/a\n"
      );

      // Complex query string mixed with normal query string
      expect(generateMermaidQueryString(null, true, false, 20)).toBe("");
      const qsOut = generateMermaidQueryString(
        {
          domain: "api.example.com",
          requestQueryString: [
            { name: "q1", value: "normal" },
            { name: "q2", value: "a|b" },
            { name: "q3", value: "{json}" },
          ],
        },
        true,
        false,
        20
      );
      expect(qsOut).toBe(
        "note over api.example.com: [Query String]<br>q1: normal<br>q2: [Complex Value]<br>q3: [Complex Value]\n"
      );

      // PostData: params truncated vs non-truncated, custom text truncated vs non-truncated, empty text, # in mimeType
      const postParamsTrunc = generateMermaidPostData(
        {
          domain: "api.example.com",
          requestPostData: {
            mimeType: "application/x-www-form-urlencoded#v1",
            params: [
              { name: "username", value: "alice_wonderland" },
              { name: "role", value: "administrator" },
            ],
          },
        },
        true,
        true,
        5
      );
      expect(postParamsTrunc).toBe(
        "note over api.example.com: [postData] application/x-www-form-urlencoded#35;v1<br>usern...: alice...<br>role: admin...\n"
      );

      const postParamsFull = generateMermaidPostData(
        {
          domain: "api.example.com",
          requestPostData: {
            mimeType: "application/x-www-form-urlencoded",
            params: [
              { name: "k1", value: "v1" },
              { name: "k2", value: "v2" },
            ],
          },
        },
        true,
        false,
        5
      );
      expect(postParamsFull).toBe(
        "note over api.example.com: [postData] application/x-www-form-urlencoded<br>k1: v1<br>k2: v2\n"
      );

      const postXmlTrunc = generateMermaidPostData(
        {
          domain: "api.example.com",
          requestPostData: {
            mimeType: "application/xml",
            text: "1234567890",
          },
        },
        true,
        true,
        4
      );
      expect(postXmlTrunc).toBe(
        "note over api.example.com: [postData] application/xml<br>1234...\n"
      );

      const postXmlFull = generateMermaidPostData(
        {
          domain: "api.example.com",
          requestPostData: {
            mimeType: "application/xml",
            text: "1234567890",
          },
        },
        true,
        false,
        4
      );
      expect(postXmlFull).toBe(
        "note over api.example.com: [postData] application/xml<br>1234567890\n"
      );

      const postMimeOnly = generateMermaidPostData(
        {
          domain: "api.example.com",
          requestPostData: {
            mimeType: "application/octet-stream",
            text: "",
          },
        },
        true,
        false,
        10
      );
      expect(postMimeOnly).toBe(
        "note over api.example.com: [postData] application/octet-stream\n"
      );

      // Request & Response Cookies: truncated AND non-truncated (>50 chars split)
      const cookieEntry = {
        domain: "app.example.com",
        requestCookies: [
          { name: "c1", value: "1234567890" },
          { name: "c2", value: "x".repeat(55) },
        ],
        responseCookies: [
          { name: "s1", value: "abcdefghij" },
          { name: "s2", value: "y".repeat(55) },
        ],
      };

      expect(generateMermaidRequestCookies(cookieEntry, true, true, 4)).toBe(
        "note over app.example.com: [Request Cookies]<br>c1: 1234...<br>c2: xxxx...\n"
      );
      const reqCookiesFull = generateMermaidRequestCookies(cookieEntry, true, false, 4);
      expect(reqCookiesFull).toContain("[Request Cookies]<br>c1&#58; 1234567890<br>c2&#58; ");
      expect(reqCookiesFull.split("<br>").length).toBe(4); // header + c1 + 2 split lines for c2

      expect(generateMermaidResponseCookies(cookieEntry, true, true, 4)).toBe(
        "note over Browser: [Response Cookies]<br>s1: abcd...<br>s2: yyyy...\n"
      );
      const resCookiesFull = generateMermaidResponseCookies(cookieEntry, true, false, 4);
      expect(resCookiesFull).toContain(
        "note over Browser: [Response Cookies]<br>s1&#58; abcdefghij<br>s2&#58; "
      );
      expect(resCookiesFull.split("<br>").length).toBe(4);
    });

    it("verifies Mermaid response display flags and full PlantUML request/notes/response options", () => {
      const entry = {
        domain: "api.example.com",
        method: "POST",
        path: "/v1/submit",
        url: "https://api.example.com/v1/submit",
        status: 399,
        responseMimeType: "application/json",
        priority: "High",
        time: 125.4,
        responseContentLength: 2048,
        requestHeaderAll: [{ name: "Sec-Fetch-Mode", value: "cors" }],
        requestQueryString: [
          { name: "q1", value: "a".repeat(55) },
          { name: "q2", value: "short" },
        ],
        requestPostData: {
          mimeType: "application/x-www-form-urlencoded",
          params: [
            { name: "p1", value: "b".repeat(55) },
            { name: "p2", value: "ok" },
          ],
        },
        requestCookies: [
          { name: "rc1", value: "c".repeat(55) },
          { name: "rc2", value: "1" },
        ],
        responseCookies: [
          { name: "sc1", value: "d".repeat(55) },
          { name: "sc2", value: "2" },
        ],
      };

      // Mermaid response with status OFF and all extra metrics ON + lifeline
      const mRes = generateMermaidResponse(
        entry,
        true,
        false,
        true,
        true,
        true,
        true,
        true,
        true,
        formatTime,
        formatBytes
      );
      expect(mRes).toBe(
        "api.example.com -->> Browser: application/json - High - 125ms - 125ms - 2.0 KB - 2048bytes\n  deactivate api.example.com\n"
      );

      // PlantUML request variants: all flags ON, all flags OFF/fallback scheme
      const pReqFull = generatePlantUMLRequest(
        entry,
        true,
        true,
        true,
        true,
        true,
        false,
        20
      );
      expect(pReqFull).toBe(
        'Browser -> "api.example.com": [POST] /v1/submit scheme:https fetch-mode:cors\nactivate "api.example.com"\n'
      );

      const pReqInvalidScheme = generatePlantUMLRequest(
        {
          domain: "ws.example.com",
          method: "GET",
          path: "/sock",
          url: "wss:[invalid-url",
        },
        false,
        false,
        false,
        true,
        true,
        false,
        20
      );
      expect(pReqInvalidScheme).toBe(
        'Browser -> "ws.example.com": scheme:wss fetch-mode:n/a\n'
      );

      const pReqUnknownScheme = generatePlantUMLRequest(
        {
          domain: "local",
          method: "GET",
          path: "/",
          url: "plain-no-colon",
        },
        false,
        false,
        false,
        true,
        false,
        false,
        20
      );
      expect(pReqUnknownScheme).toBe('Browser -> "local": scheme:unknown\n');

      // PlantUML notes with truncate = false (>50 char split joined with \n)
      const pQs = generatePlantUMLQueryString(entry, true, false, 10);
      expect(pQs).toContain('note over "api.example.com": **[Query String]**\\nq1&#58; ');
      expect(pQs).toContain("\\nq2&#58; short\n");

      const pPostParams = generatePlantUMLPostData(entry, true, false, 10);
      expect(pPostParams).toContain('**[postData]** application/x-www-form-urlencoded\\np1&#58; ');
      expect(pPostParams).toContain("\\np2&#58; ok\n");

      const pPostText = generatePlantUMLPostData(
        {
          domain: "api.example.com",
          requestPostData: { mimeType: "text/plain", text: "t".repeat(60) },
        },
        true,
        false,
        10
      );
      expect(pPostText).toContain("tttttttttt\\ntttttttttt");

      const pReqCk = generatePlantUMLRequestCookies(entry, true, false, 10);
      expect(pReqCk).toContain('note over "api.example.com": **[Request Cookies]**\\nrc1&#58; ');
      expect(pReqCk).toContain("\\nrc2&#58; 1\n");

      const pResCk = generatePlantUMLResponseCookies(entry, true, false, 10);
      expect(pResCk).toContain("note over Browser: **[Response Cookies]**\\nsc1&#58; ");
      expect(pResCk).toContain("\\nsc2&#58; 2\n");

      // PlantUML response: 399 redirect, 400 error, 200 ok with all flags ON
      const pRes399 = generatePlantUMLResponse(
        entry,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        formatTime,
        formatBytes
      );
      expect(pRes399).toBe(
        '"api.example.com" --> Browser: 399 - application/json - P:High - 125ms - 125ms - 2.0 KB - 2048bytes\ndeactivate "api.example.com"\n'
      );

      const pRes400 = generatePlantUMLResponse(
        { ...entry, status: 400 },
        false,
        false,
        false,
        false,
        false,
        false,
        false,
        false,
        formatTime,
        formatBytes
      );
      expect(pRes400).toBe('"api.example.com" --> Browser !!: \n');

      // Full builders
      const mDiagram = buildMermaidSequence([entry], { addTitle: false }, formatTime, formatBytes);
      expect(mDiagram.startsWith("sequenceDiagram\n")).toBe(true);
      const pDiagram = buildPlantUMLSequence([entry], { addTitle: false }, formatTime, formatBytes);
      expect(pDiagram.startsWith("@startuml\n")).toBe(true);
      expect(pDiagram.endsWith("@enduml")).toBe(true);
    });
  });

  describe("harProcessor.js exact field defaults, populated fields, stats, filtering, and export defaults", () => {
    it("verifies normalizeHarEntry exact defaults on empty input and all populated fields on rich input", () => {
      const emptyNorm = normalizeHarEntry({}, 0);
      expect(emptyNorm).toMatchObject({
        uniqueEntryId: "0",
        sequenceNumber: 1,
        pageref: "NoPageRef",
        url: "",
        method: "GET",
        httpVersion: "",
        requestHttpVersion: "HTTP/1.1",
        responseHttpVersion: "HTTP/1.1",
        domain: "unknown",
        path: "",
        referer: "",
        startedDateTime: "",
        startTimeMs: 0,
        timestamp: "",
        time: 0,
        timings: {
          blocked: -1,
          dns: -1,
          connect: -1,
          ssl: -1,
          send: 0,
          wait: 0,
          receive: 0,
        },
        initiator: null,
        priority: "",
        resourceType: "",
        requestQueryString: [],
        requestBodySize: -1,
        responseHeaderSize: 0,
        responseBodySize: 0,
        responseTotalSize: "undefined",
        responseContentLength: 0,
        transferSize: 0,
        status: 0,
        statusText: "",
        statusRangeLabel: "Other",
        age: null,
        cacheControl: {},
        lastModified: "",
        etag: "",
        contentEncoding: "",
        vary: "",
        cdnDataSource: "Origin",
        setCookieCount: 0,
        hasHeaderAuthData: false,
      });

      // Exact 80-char vs 81-char invalid URL truncation boundary & root "/" path
      const exact80Url = `bad://[${"x".repeat(73)}`; // length 80
      const exact81Url = `bad://[${"x".repeat(74)}`; // length 81
      expect(normalizeHarEntry({ request: { url: exact80Url } }, 0).path).toBe(exact80Url);
      expect(normalizeHarEntry({ request: { url: exact81Url } }, 0).path).toBe(
        `${exact81Url.slice(0, 80)}...`
      );
      expect(
        normalizeHarEntry({ request: { url: "https://root.example.com" } }, 0).path
      ).toBe("/");

      // Rich populated entry with pages info, disk cache, cookies, timings, and headers
      const richNorm = normalizeHarEntry(
        {
          pageref: "page_main",
          startedDateTime: "2026-12-16T08:00:00.000Z",
          time: 45,
          _fromDiskCache: true,
          _initiator: { type: "parser" },
          _priority: "VeryHigh",
          _resourceType: "document",
          request: {
            method: "POST",
            url: "https://app.example.com/submit?x=1",
            httpVersion: "HTTP/2.0",
            bodySize: 128,
            queryString: [{ name: "x", value: "1" }],
            headers: [
              { name: "Authorization", value: "Bearer tok" },
              { name: "Referer", value: "https://app.example.com/" },
            ],
            cookies: [{ name: "req_c", value: "rv" }],
            postData: { mimeType: "text/plain", text: "body" },
          },
          response: {
            status: 201,
            statusText: "Created",
            httpVersion: "HTTP/2.0",
            headersSize: 100,
            bodySize: 400,
            _transferSize: 500,
            headers: [
              { name: "Cache-Control", value: "public, max-age=60" },
              { name: "Content-Encoding", value: "gzip" },
              { name: "ETag", value: '"abc"' },
              { name: "Vary", value: "Origin" },
              { name: "Last-Modified", value: "Wed, 16 Dec 2026 07:00:00 GMT" },
            ],
            cookies: [
              { name: "res_c1", value: "v1" },
              { name: "res_c2", value: "v2" },
            ],
            content: { size: 400, mimeType: "application/json" },
          },
          timings: {
            blocked: 1,
            dns: 2,
            connect: 3,
            ssl: 1,
            send: 2,
            wait: 30,
            receive: 6,
          },
        },
        2,
        true
      );
      expect(richNorm).toMatchObject({
        uniqueEntryId: "2",
        sequenceNumber: 3,
        pageref: "page_main",
        requestHttpVersion: "HTTP/2.0",
        responseHttpVersion: "HTTP/2.0",
        requestBodySize: 128,
        responseHeaderSize: 100,
        responseBodySize: 400,
        responseTotalSize: 500,
        transferSize: 500,
        statusText: "Created",
        contentEncoding: "gzip",
        etag: '"abc"',
        vary: "Origin",
        lastModified: "2026-12-16 07:00:00",
        cdnDataSource: "Disc Cache",
        initiator: { type: "parser" },
        priority: "VeryHigh",
        resourceType: "document",
        setCookieCount: 2,
      });
      expect(richNorm.requestCookieMap["req_c"]).toBe("rv");
      expect(richNorm.responseCookieMap["res_c2"]).toBe("v2");
    });

    it("verifies computeEntryStats flags/counts, processHarData metadata, filterHarEntries message filters, and buildExportHar defaults", () => {
      const emptyStats = computeEntryStats([]);
      expect(emptyStats).toEqual({
        statusCounts: {},
        typeCounts: {},
        methodCounts: {},
        messageTypeCounts: {},
        uniqueDomains: [],
        domainCounts: {},
        cookieNames: new Set(),
        hasPriority: false,
        hasResourceType: false,
        hasInitiatorInfo: false,
        hasCookieData: false,
        hasPostData: false,
        hasHeaderAuthData: false,
      });

      const fullDataset = processHarData({
        log: {
          version: "1.2",
          comment: "diagnostic capture",
          creator: { name: "HARlytics", version: "0.6.0" },
          pages: [{ id: "p1", title: "Main" }],
          entries: [
            {
              pageref: "p1",
              request: {
                method: "GET",
                url: "https://a.example.com/plain1",
                headers: [],
              },
              response: { status: 200, headers: [], content: { mimeType: "text/html" } },
            },
            {
              pageref: "p1",
              request: {
                method: "GET",
                url: "https://a.example.com/plain2",
                headers: [],
              },
              response: { status: 200, headers: [], content: { mimeType: "text/html" } },
            },
            {
              _priority: "High",
              _resourceType: "xhr",
              _initiator: { type: "script" },
              request: {
                method: "POST",
                url: "https://b.example.com/api?k=1",
                queryString: [{ name: "k", value: "1" }],
                headers: [{ name: "X-API-Key", value: "k" }],
                cookies: [{ name: "c_req", value: "1" }, {}],
                postData: { mimeType: "application/json", text: '{"a":1}' },
              },
              response: {
                status: 404,
                headers: [{ name: "Set-Cookie", value: "c_res=2" }],
                cookies: [{ name: "c_res", value: "2" }, {}],
                content: { mimeType: "application/json" },
              },
            },
          ],
        },
      });

      expect(fullDataset.metadata).toEqual({
        logVersion: "1.2",
        logCreator: "HARlytics (0.6.0)",
        logComment: "diagnostic capture",
        hasPagesInfo: true,
      });
      expect(fullDataset.entries[0].pageref).toBe("p1");
      expect(fullDataset.stats).toEqual({
        statusCounts: { "2xx": 2, "4xx": 1 },
        typeCounts: { Doc: 2, "Fetch/XHR": 1 },
        methodCounts: { GET: 2, POST: 1 },
        messageTypeCounts: {
          Plain: 2,
          Authorization: 1,
          QueryParameter: 1,
          PostData: 1,
          "Set-Cookie": 1,
        },
        uniqueDomains: ["a.example.com", "b.example.com"],
        domainCounts: { "a.example.com": 2, "b.example.com": 1 },
        cookieNames: new Set(["c_req", "c_res"]),
        hasPriority: true,
        hasResourceType: true,
        hasInitiatorInfo: true,
        hasCookieData: true,
        hasPostData: true,
        hasHeaderAuthData: true,
      });

      // filterHarEntries: test each message element and type/status rejections
      expect(filterHarEntries(fullDataset.entries, {})).toEqual([]);
      const baseFilter = {
        urlFilter: "",
        selectedDomains: [],
        selectedMethods: ["GET", "POST"],
        selectedStatusRanges: [{ label: "2xx" }, { label: "4xx" }],
        selectedTypes: ["Doc", "Fetch/XHR"],
      };
      for (const msgElem of ["Authorization", "QueryParameter", "PostData", "Set-Cookie"]) {
        const res = filterHarEntries(fullDataset.entries, {
          ...baseFilter,
          selectedMessageElements: [msgElem],
        });
        expect(res.map((e) => e.domain), msgElem).toEqual(["b.example.com"]);
      }
      expect(
        filterHarEntries(fullDataset.entries, {
          ...baseFilter,
          selectedTypes: ["Doc"],
          selectedMessageElements: ["Plain"],
        })
      ).toHaveLength(2);
      expect(
        filterHarEntries(fullDataset.entries, {
          ...baseFilter,
          selectedStatusRanges: [{ label: "5xx" }],
          selectedMessageElements: ["Plain", "Authorization"],
        })
      ).toEqual([]);

      // buildExportHar default fallbacks on minimal entry without appVersion arg
      const exported = buildExportHar([
        {
          startedDateTime: "2026-12-16T00:00:00.000Z",
          time: 12,
          method: "GET",
          url: "https://min.example.com/",
          status: 200,
        },
      ]);
      expect(exported.log.creator).toEqual({ name: "HARlytics", version: "0.6.0" });
      expect(exported.log.pages[0]).toMatchObject({
        id: "page_1",
        title: "Real-time Capture",
        pageTimings: { onContentLoad: -1, onLoad: -1 },
      });
      expect(exported.log.entries[0]).toEqual({
        startedDateTime: "2026-12-16T00:00:00.000Z",
        time: 12,
        request: {
          method: "GET",
          url: "https://min.example.com/",
          httpVersion: "HTTP/1.1",
          headers: [],
          queryString: [],
          cookies: [],
          headersSize: -1,
          bodySize: -1,
          postData: undefined,
        },
        response: {
          status: 200,
          statusText: "",
          httpVersion: "HTTP/1.1",
          headers: [],
          cookies: [],
          content: { size: 0, mimeType: "" },
          redirectURL: "",
          headersSize: -1,
          bodySize: -1,
          _transferSize: 0,
        },
        cache: {},
        timings: {
          blocked: -1,
          dns: -1,
          connect: -1,
          send: -1,
          wait: -1,
          receive: -1,
          ssl: -1,
        },
      });
    });
  });
});
