import { describe, it, expect } from "vitest";
import {
  parseRequestCookieHeaders,
  parseSetCookieHeader,
  resolveEntryCookies,
  tryUrlDecodeCookie,
  inspectStructuredCookieValue,
  aggregateCookieCatalog,
} from "../../../src/lib/cookieUtils";
import { processHarData } from "../../../src/lib/harProcessor";

describe("cookieUtils", () => {
  it("parses request Cookie headers when cookies array is empty", () => {
    const parsed = parseRequestCookieHeaders([
      { name: "Accept", value: "*/*" },
      { name: "Cookie", value: "sid=abc=123; theme=dark; empty_flag" },
    ]);
    expect(parsed).toEqual([
      { name: "sid", value: "abc=123" },
      { name: "theme", value: "dark" },
      { name: "empty_flag", value: "" },
    ]);
  });

  it("parses Set-Cookie attributes accurately", () => {
    const parsed = parseSetCookieHeader(
      "token=xyz987; Path=/api; Domain=.example.com; Max-Age=3600; HttpOnly; Secure; SameSite=Lax"
    );
    expect(parsed).toMatchObject({
      name: "token",
      value: "xyz987",
      path: "/api",
      domain: ".example.com",
      _maxAge: "3600",
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
    });
  });

  it("falls back to headers in processHarData when HAR cookies arrays are empty", () => {
    const har = {
      log: {
        version: "1.2",
        creator: { name: "DevTools", version: "1.0" },
        entries: [
          {
            startedDateTime: "2026-01-01T00:00:00.000Z",
            time: 50,
            request: {
              method: "GET",
              url: "https://app.example.com/profile",
              headers: [{ name: "cookie", value: "auth_state=ready; lang=ja" }],
              cookies: [],
              queryString: [],
            },
            response: {
              status: 200,
              headers: [
                {
                  name: "set-cookie",
                  value: "auth_state=refreshed; Path=/; HttpOnly; Secure; SameSite=Strict",
                },
              ],
              cookies: [],
              content: { size: 10, mimeType: "application/json" },
            },
            timings: { send: 1, wait: 20, receive: 29 },
          },
        ],
      },
    };

    const { entries } = processHarData(har);
    expect(entries[0].requestCookieMap.auth_state).toBe("ready");
    expect(entries[0].requestCookieMap.lang).toBe("ja");
    expect(entries[0].responseCookieMap.auth_state).toBe("refreshed");
    expect(entries[0].responseCookies[0].sameSite).toBe("Strict");
    expect(entries[0].responseCookies[0].httpOnly).toBe(true);
  });

  it("decodes URL-encoded, JSON, and JWT cookie values", () => {
    const urlRes = tryUrlDecodeCookie("hello%20world%3D1");
    expect(urlRes).toEqual({ decoded: "hello world=1", changed: true });

    const jsonRes = inspectStructuredCookieValue(
      encodeURIComponent('{"userId":42,"role":"admin"}')
    );
    expect(jsonRes.kind).toBe("json");
    expect(jsonRes.formatted).toContain('"userId": 42');

    // Valid unsigned-style 3-part JWT
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: "user_1", exp: 1900000000 })).toString("base64url");
    const jwt = `${header}.${payload}.sig123456`;
    const jwtRes = inspectStructuredCookieValue(jwt);
    expect(jwtRes.kind).toBe("jwt");
    expect(jwtRes.formatted).toContain('"sub": "user_1"');
  });

  it("aggregates cookie lifecycle events including updates and deletions", () => {
    const har = {
      log: {
        version: "1.2",
        entries: [
          {
            startedDateTime: "2026-01-01T00:00:01.000Z",
            time: 10,
            request: { method: "POST", url: "https://example.com/login", headers: [], cookies: [] },
            response: {
              status: 200,
              headers: [{ name: "Set-Cookie", value: "sid=v1; Path=/; HttpOnly" }],
              cookies: [],
              content: { size: 0, mimeType: "application/json" },
            },
            timings: {},
          },
          {
            startedDateTime: "2026-01-01T00:00:02.000Z",
            time: 10,
            request: {
              method: "GET",
              url: "https://example.com/me",
              headers: [{ name: "Cookie", value: "sid=v1" }],
              cookies: [],
            },
            response: {
              status: 200,
              headers: [{ name: "Set-Cookie", value: "sid=v2; Path=/; HttpOnly" }],
              cookies: [],
              content: { size: 0, mimeType: "application/json" },
            },
            timings: {},
          },
          {
            startedDateTime: "2026-01-01T00:00:03.000Z",
            time: 10,
            request: {
              method: "POST",
              url: "https://example.com/logout",
              headers: [{ name: "Cookie", value: "sid=v2" }],
              cookies: [],
            },
            response: {
              status: 200,
              headers: [{ name: "Set-Cookie", value: "sid=; Path=/; Max-Age=0" }],
              cookies: [],
              content: { size: 0, mimeType: "application/json" },
            },
            timings: {},
          },
        ],
      },
    };

    const { entries } = processHarData(har);
    const catalog = aggregateCookieCatalog(entries);
    expect(catalog.cookies).toHaveLength(1);
    const sid = catalog.cookies[0];
    expect(sid.requestCount).toBe(2);
    expect(sid.setCookieCount).toBe(3);
    expect(sid.hasValueChanged).toBe(true);
    expect(sid.wasDeleted).toBe(true);
    expect(sid.events.map((e) => e.action)).toEqual([
      "set-new",
      "set-changed",
      "deleted",
    ]);
  });
});
