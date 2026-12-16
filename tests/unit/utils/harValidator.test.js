import { describe, it, expect } from "vitest";
import { validateHar } from "$lib/harValidator";

function makeValidHarObject() {
  return {
    log: {
      version: "1.2",
      creator: { name: "Test", version: "1.0" },
      pages: [
        {
          startedDateTime: "2026-12-16T00:00:00.000Z",
          id: "page_1",
          title: "Home Page",
          pageTimings: { onContentLoad: 100, onLoad: 200 },
        },
      ],
      entries: [
        {
          pageref: "page_1",
          startedDateTime: "2026-12-16T00:00:00.123+09:00",
          time: 42,
          request: {
            method: "GET",
            url: "https://example.com/api",
            httpVersion: "HTTP/2.0",
            headers: [{ name: "Accept", value: "*/*" }],
            queryString: [],
            postData: { mimeType: "application/json", text: "{}" },
          },
          response: {
            status: 200,
            statusText: "OK",
            httpVersion: "HTTP/2.0",
            headers: [{ name: "Content-Type", value: "application/json" }],
            content: { size: 128, mimeType: "application/json" },
          },
          timings: { send: 1, wait: 35, receive: 6 },
        },
      ],
    },
  };
}

describe("validateHar", () => {
  it("accepts valid HAR JSON strings and parsed HAR objects", () => {
    const objResult = validateHar(makeValidHarObject());
    expect(objResult.isValid).toBe(true);
    expect(objResult.errors).toEqual([]);
    expect(objResult.parsedHar).toBeTruthy();

    const strResult = validateHar(JSON.stringify(makeValidHarObject()));
    expect(strResult.isValid).toBe(true);
    expect(strResult.errors).toEqual([]);
  });

  it("rejects non-string/non-object inputs and malformed JSON strings", () => {
    for (const invalidInput of [null, undefined, 42, true]) {
      const res = validateHar(invalidInput);
      expect(res.isValid).toBe(false);
      expect(res.parsedHar).toBeNull();
      expect(res.errors[0].message).toContain("Input must be a JSON string");
    }

    const badJson = validateHar("{ broken json");
    expect(badJson.isValid).toBe(false);
    expect(badJson.parsedHar).toBeNull();
    expect(badJson.errors[0].message).toContain("Invalid JSON format");
  });

  it("reports missing or invalid root log and log.entries", () => {
    const noLog = validateHar({});
    expect(noLog.isValid).toBe(false);
    expect(noLog.errors.some((e) => e.path === "log")).toBe(true);

    const badEntries = validateHar({ log: { entries: "not-an-array" } });
    expect(badEntries.isValid).toBe(false);
    expect(badEntries.errors.some((e) => e.path === "log.entries")).toBe(true);
  });

  it("reports invalid entry objects and invalid ISO 8601 startedDateTime values", () => {
    const har = makeValidHarObject();
    har.log.entries = [
      null,
      {
        ...makeValidHarObject().log.entries[0],
        startedDateTime: "2026/12/16 00:00:00",
        pageref: 12345,
      },
      {
        ...makeValidHarObject().log.entries[0],
        startedDateTime: 99999,
      },
    ];

    const res = validateHar(har);
    expect(res.isValid).toBe(false);
    expect(res.errors.some((e) => e.path === "log.entries[0]")).toBe(true);
    expect(
      res.errors.some((e) => e.path === "log.entries[1].startedDateTime")
    ).toBe(true);
    expect(res.errors.some((e) => e.path === "log.entries[1].pageref")).toBe(
      true
    );
    expect(
      res.errors.some((e) => e.path === "log.entries[2].startedDateTime")
    ).toBe(true);
  });

  it("validates request, response, content, and timings required fields", () => {
    const missingBlocks = {
      log: {
        entries: [
          {
            startedDateTime: "2026-12-16T00:00:00Z",
          },
        ],
      },
    };
    const res1 = validateHar(missingBlocks);
    expect(res1.isValid).toBe(false);
    expect(res1.errors.map((e) => e.path)).toEqual(
      expect.arrayContaining([
        "log.entries[0].request",
        "log.entries[0].response",
        "log.entries[0].timings",
      ])
    );

    const invalidInnerFields = {
      log: {
        entries: [
          {
            startedDateTime: "2026-12-16T00:00:00.000+0900",
            request: {
              method: "   ",
              url: "",
              httpVersion: 2,
              headers: "invalid",
              postData: "not-an-object",
            },
            response: {
              status: "200",
              httpVersion: null,
              headers: null,
              content: { size: "128" },
            },
            timings: { send: 0, wait: 1, receive: 1 },
          },
          {
            startedDateTime: "2026-12-16T00:00:00Z",
            request: {
              method: "GET",
              url: "https://example.com",
              httpVersion: "h2",
              headers: [],
            },
            response: {
              status: 200,
              httpVersion: "h2",
              headers: [],
              content: null,
            },
            timings: null,
          },
        ],
      },
    };

    const res2 = validateHar(invalidInnerFields);
    expect(res2.isValid).toBe(false);
    const paths = res2.errors.map((e) => e.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "log.entries[0].request.method",
        "log.entries[0].request.url",
        "log.entries[0].request.httpVersion",
        "log.entries[0].request.headers",
        "log.entries[0].request.postData",
        "log.entries[0].response.status",
        "log.entries[0].response.httpVersion",
        "log.entries[0].response.headers",
        "log.entries[0].response.content.size",
        "log.entries[1].response.content",
        "log.entries[1].timings",
      ])
    );
  });

  it("validates log.pages structure and required id/title fields", () => {
    const nonArrayPages = validateHar({
      log: { entries: [], pages: "invalid" },
    });
    expect(nonArrayPages.isValid).toBe(false);
    expect(nonArrayPages.errors.some((e) => e.path === "log.pages")).toBe(true);

    const invalidPageItems = validateHar({
      log: {
        entries: [],
        pages: [null, { id: "  ", title: 123 }],
      },
    });
    expect(invalidPageItems.isValid).toBe(false);
    expect(invalidPageItems.errors.map((e) => e.path)).toEqual(
      expect.arrayContaining([
        "log.pages[0]",
        "log.pages[1].id",
        "log.pages[1].title",
      ])
    );
  });
});
