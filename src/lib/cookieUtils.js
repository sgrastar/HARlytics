/**
 * Cookie Parsing, Decoding, and Lifecycle Aggregation Utilities
 *
 * Ensures cookies are reliably extracted even when HAR `cookies` arrays are empty
 * (falling back to `Cookie` and `Set-Cookie` headers), and provides O(N) single-pass
 * aggregation for both the Cookie Inspector (View A) and Request×Cookie Matrix (View B).
 */

/**
 * Parses `Cookie` request headers into `{ name, value }[]`
 * @param {Array<{name: string, value: string}>} headers
 * @returns {Array<{name: string, value: string}>}
 */
export function parseRequestCookieHeaders(headers) {
  if (!Array.isArray(headers) || headers.length === 0) return [];
  const cookies = [];

  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (!h?.name || h.name.toLowerCase() !== "cookie" || !h.value) continue;

    const pairs = String(h.value).split(";");
    for (let p = 0; p < pairs.length; p++) {
      const part = pairs[p].trim();
      if (!part) continue;
      const eqIdx = part.indexOf("=");
      if (eqIdx === -1) {
        cookies.push({ name: part, value: "" });
      } else {
        const name = part.slice(0, eqIdx).trim();
        const value = part.slice(eqIdx + 1).trim();
        if (name) {
          cookies.push({ name, value });
        }
      }
    }
  }

  return cookies;
}

/**
 * Parses a single `Set-Cookie` header value into a structured cookie object
 * @param {string} rawSetCookie
 * @returns {Object|null}
 */
export function parseSetCookieHeader(rawSetCookie) {
  if (!rawSetCookie || typeof rawSetCookie !== "string") return null;

  const segments = rawSetCookie.split(";");
  const first = segments[0]?.trim() || "";
  if (!first) return null;

  const eqIdx = first.indexOf("=");
  const name = eqIdx === -1 ? first : first.slice(0, eqIdx).trim();
  const value = eqIdx === -1 ? "" : first.slice(eqIdx + 1).trim();
  if (!name) return null;

  const cookie = {
    name,
    value,
    path: "",
    domain: "",
    expires: "",
    _maxAge: "",
    httpOnly: false,
    secure: false,
    sameSite: "",
  };

  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i].trim();
    if (!seg) continue;

    const attrEq = seg.indexOf("=");
    const attrName = (attrEq === -1 ? seg : seg.slice(0, attrEq)).trim().toLowerCase();
    const attrVal = attrEq === -1 ? "" : seg.slice(attrEq + 1).trim();

    switch (attrName) {
      case "path":
        cookie.path = attrVal;
        break;
      case "domain":
        cookie.domain = attrVal;
        break;
      case "expires":
        cookie.expires = attrVal;
        break;
      case "max-age":
        cookie._maxAge = attrVal;
        break;
      case "httponly":
        cookie.httpOnly = true;
        break;
      case "secure":
        cookie.secure = true;
        break;
      case "samesite":
        cookie.sameSite = attrVal;
        break;
    }
  }

  return cookie;
}

/**
 * Parses all `Set-Cookie` response headers into structured cookie objects
 * @param {Array<{name: string, value: string}>} headers
 * @returns {Array<Object>}
 */
export function parseResponseSetCookieHeaders(headers) {
  if (!Array.isArray(headers) || headers.length === 0) return [];
  const cookies = [];

  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (!h?.name || h.name.toLowerCase() !== "set-cookie" || !h.value) continue;

    // Some tools join multiple Set-Cookie headers with '\n'
    const lines = String(h.value).split(/\r?\n/);
    for (let l = 0; l < lines.length; l++) {
      const parsed = parseSetCookieHeader(lines[l]);
      if (parsed) cookies.push(parsed);
    }
  }

  return cookies;
}

/**
 * Extracts normalized request and response cookies for a HAR entry,
 * falling back to `Cookie` / `Set-Cookie` headers when HAR `cookies` arrays are empty
 * and enriching missing attributes (`sameSite`, `_maxAge`) from `Set-Cookie`.
 *
 * @param {Array} rawReqCookies
 * @param {Array} rawResCookies
 * @param {Array} requestHeaders
 * @param {Array} responseHeaders
 * @returns {{ requestCookies: Array, responseCookies: Array }}
 */
export function resolveEntryCookies(
  rawReqCookies,
  rawResCookies,
  requestHeaders,
  responseHeaders
) {
  const requestCookies =
    Array.isArray(rawReqCookies) && rawReqCookies.length > 0
      ? rawReqCookies
      : parseRequestCookieHeaders(requestHeaders);

  const headerResCookies = parseResponseSetCookieHeaders(responseHeaders);

  let responseCookies;
  if (Array.isArray(rawResCookies) && rawResCookies.length > 0) {
    if (headerResCookies.length > 0) {
      const headerByName = new Map();
      for (let i = 0; i < headerResCookies.length; i++) {
        headerByName.set(headerResCookies[i].name, headerResCookies[i]);
      }
      responseCookies = rawResCookies.map((c) => {
        const fromHeader = c?.name ? headerByName.get(c.name) : null;
        if (!fromHeader) return c;
        return {
          ...fromHeader,
          ...c,
          sameSite: c.sameSite || fromHeader.sameSite || "",
          _maxAge: c._maxAge || c.maxAge || fromHeader._maxAge || "",
          expires: c.expires || fromHeader.expires || "",
          path: c.path || fromHeader.path || "",
          domain: c.domain || fromHeader.domain || "",
        };
      });
    } else {
      responseCookies = rawResCookies;
    }
  } else {
    responseCookies = headerResCookies;
  }

  return { requestCookies, responseCookies };
}

/**
 * Determines whether a response Set-Cookie represents cookie deletion/clearing
 * @param {Object} cookie
 * @returns {boolean}
 */
export function isCookieDeletion(cookie) {
  if (!cookie) return false;
  if (cookie.value === "" || cookie.value === "deleted") return true;
  if (cookie._maxAge !== undefined && cookie._maxAge !== "") {
    const maxAgeNum = Number(cookie._maxAge);
    if (!Number.isNaN(maxAgeNum) && maxAgeNum <= 0) return true;
  }
  if (cookie.expires) {
    const expMs = new Date(cookie.expires).getTime();
    if (!Number.isNaN(expMs) && expMs <= 86400000) return true; // 1970 epoch
  }
  return false;
}

/**
 * Safely attempts URL decoding of a cookie value
 * @param {string} value
 * @returns {{ decoded: string, changed: boolean }}
 */
export function tryUrlDecodeCookie(value) {
  if (!value || typeof value !== "string" || !/%[0-9A-Fa-f]{2}/.test(value)) {
    return { decoded: value || "", changed: false };
  }
  try {
    const decoded = decodeURIComponent(value);
    return { decoded, changed: decoded !== value };
  } catch {
    return { decoded: value, changed: false };
  }
}

function decodeBase64Url(segment) {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  if (typeof atob === "function") {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
  return Buffer.from(padded, "base64").toString("utf-8");
}

/**
 * Attempts to parse structured cookie payloads (JSON or JWT) for inspection
 * @param {string} rawValue
 * @returns {{ kind: "jwt" | "json" | null, formatted: string }}
 */
export function inspectStructuredCookieValue(rawValue) {
  if (!rawValue || typeof rawValue !== "string") {
    return { kind: null, formatted: "" };
  }

  const candidate = tryUrlDecodeCookie(rawValue).decoded.trim();

  // Check JWT (header.payload.signature)
  const jwtParts = candidate.split(".");
  if (
    jwtParts.length === 3 &&
    jwtParts[0].length >= 8 &&
    jwtParts[1].length >= 8 &&
    /^[A-Za-z0-9_-]+$/.test(jwtParts[0]) &&
    /^[A-Za-z0-9_-]+$/.test(jwtParts[1])
  ) {
    try {
      const headerObj = JSON.parse(decodeBase64Url(jwtParts[0]));
      const payloadObj = JSON.parse(decodeBase64Url(jwtParts[1]));
      if (headerObj && typeof headerObj === "object" && payloadObj && typeof payloadObj === "object") {
        return {
          kind: "jwt",
          formatted: JSON.stringify({ header: headerObj, payload: payloadObj }, null, 2),
        };
      }
    } catch {
      // Not a valid JSON JWT
    }
  }

  // Check JSON object/array
  if (
    (candidate.startsWith("{") && candidate.endsWith("}")) ||
    (candidate.startsWith("[") && candidate.endsWith("]"))
  ) {
    try {
      const parsed = JSON.parse(candidate);
      return {
        kind: "json",
        formatted: JSON.stringify(parsed, null, 2),
      };
    } catch {
      // Ignore malformed JSON
    }
  }

  return { kind: null, formatted: "" };
}

/**
 * Aggregates all cookie lifecycles, values, attributes, and matrix metadata
 * across `entries` in a single O(N * C) pass.
 *
 * @param {Array<Object>} entries - Filtered normalized HAR entries
 * @returns {{
 *   cookies: Array<Object>,
 *   cookieNames: Array<string>,
 *   hasLongValue: Record<string, boolean>,
 *   hasLongPath: boolean,
 *   hasLongDomain: boolean,
 *   hasLongTimestamp: boolean,
 *   entriesWithCookiesCount: number
 * }}
 */
export function aggregateCookieCatalog(entries) {
  const byName = new Map();
  const hasLongValue = Object.create(null);
  let hasLongPath = false;
  let hasLongDomain = false;
  let hasLongTimestamp = false;
  let entriesWithCookiesCount = 0;

  if (!Array.isArray(entries) || entries.length === 0) {
    return {
      cookies: [],
      cookieNames: [],
      hasLongValue,
      hasLongPath,
      hasLongDomain,
      hasLongTimestamp,
      entriesWithCookiesCount: 0,
    };
  }

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!hasLongPath && entry.path?.length > 30) hasLongPath = true;
    if (!hasLongDomain && entry.domain?.length > 30) hasLongDomain = true;
    if (!hasLongTimestamp && entry.timestamp?.length > 10) hasLongTimestamp = true;

    const reqCookies = entry.requestCookies || [];
    const resCookies = entry.responseCookies || [];
    if (reqCookies.length > 0 || resCookies.length > 0) {
      entriesWithCookiesCount++;
    }

    // Track per-entry cookie touches so a request that both sends AND receives the same cookie creates one unified timeline event
    const touchedInEntry = new Map();

    for (let c = 0; c < reqCookies.length; c++) {
      const ck = reqCookies[c];
      if (!ck?.name) continue;
      const name = ck.name;
      const val = ck.value ?? "";

      if (name.length > 20 || val.length > 20) {
        hasLongValue[name] = true;
      }

      let record = byName.get(name);
      if (!record) {
        record = createCookieRecord(name);
        byName.set(name, record);
      }

      record.requestCount++;
      record.domainSet.add(entry.domain);
      record.distinctValueSet.add(val);
      if (val !== "") {
        record.latestValue = val;
      }

      touchedInEntry.set(name, {
        reqValue: val,
        hasReq: true,
        resValue: "",
        hasRes: false,
        resCookie: null,
      });
    }

    for (let c = 0; c < resCookies.length; c++) {
      const ck = resCookies[c];
      if (!ck?.name) continue;
      const name = ck.name;
      const val = ck.value ?? "";

      if (name.length > 20 || val.length > 20) {
        hasLongValue[name] = true;
      }

      let record = byName.get(name);
      if (!record) {
        record = createCookieRecord(name);
        byName.set(name, record);
      }

      record.setCookieCount++;
      record.domainSet.add(entry.domain);
      record.distinctValueSet.add(val);
      record.latestValue = val;
      record.latestAttributes = {
        domain: ck.domain || "",
        hostDomain: entry.domain || "",
        path: ck.path || "",
        expires: ck.expires || "",
        maxAge: ck._maxAge ?? ck.maxAge ?? "",
        httpOnly: Boolean(ck.httpOnly),
        secure: Boolean(ck.secure),
        sameSite: ck.sameSite || "",
      };

      const existingTouch = touchedInEntry.get(name);
      if (existingTouch) {
        existingTouch.hasRes = true;
        existingTouch.resValue = val;
        existingTouch.resCookie = ck;
      } else {
        touchedInEntry.set(name, {
          reqValue: "",
          hasReq: false,
          resValue: val,
          hasRes: true,
          resCookie: ck,
        });
      }
    }

    for (const [name, touch] of touchedInEntry.entries()) {
      const record = byName.get(name);
      let action = "sent";

      if (touch.hasRes) {
        if (isCookieDeletion(touch.resCookie)) {
          action = "deleted";
          record.wasDeleted = true;
        } else if (!record.hasSeenAnyValue) {
          action = "set-new";
        } else if (record.lastKnownValue !== touch.resValue) {
          action = "set-changed";
          record.hasValueChanged = true;
        } else {
          action = "set-same";
        }
        record.lastKnownValue = touch.resValue;
        record.hasSeenAnyValue = true;
      } else if (touch.hasReq) {
        if (record.hasSeenAnyValue && record.lastKnownValue !== touch.reqValue) {
          record.hasValueChanged = true;
        }
        record.lastKnownValue = touch.reqValue;
        record.hasSeenAnyValue = true;
      }

      record.events.push({
        id: `${entry.uniqueEntryId ?? i}-${name}`,
        sequenceNumber: entry.sequenceNumber,
        timestamp: entry.timestamp,
        method: entry.method,
        status: entry.status,
        domain: entry.domain,
        path: entry.path,
        url: entry.url,
        action,
        hasReq: touch.hasReq,
        reqValue: touch.reqValue,
        hasRes: touch.hasRes,
        resValue: touch.resValue,
        resCookie: touch.resCookie,
      });
    }
  }

  const cookies = [];
  const cookieNames = [];

  for (const [name, rec] of byName.entries()) {
    cookieNames.push(name);
    const distinctValues = Array.from(rec.distinctValueSet);
    if (distinctValues.length > 1) {
      rec.hasValueChanged = true;
    }

    const variantByValue = new Map();
    const valueVariants = new Array(distinctValues.length);
    for (let vIdx = 0; vIdx < distinctValues.length; vIdx++) {
      const val = distinctValues[vIdx];
      const vMeta = {
        index: vIdx,
        label: `V${vIdx + 1}`,
        value: val,
        setSeqs: [],
        reqSeqs: [],
        firstEventId: "",
      };
      variantByValue.set(val, vMeta);
      valueVariants[vIdx] = vMeta;
    }

    for (let eIdx = 0; eIdx < rec.events.length; eIdx++) {
      const ev = rec.events[eIdx];
      if (ev.hasReq) {
        const vMeta = variantByValue.get(ev.reqValue);
        if (vMeta) {
          vMeta.reqSeqs.push(ev.sequenceNumber);
          if (!vMeta.firstEventId) vMeta.firstEventId = ev.id;
          ev.reqVariantLabel = vMeta.label;
          ev.reqVariantIndex = vMeta.index;
        }
      }
      if (ev.hasRes) {
        const vMeta = variantByValue.get(ev.resValue);
        if (vMeta) {
          vMeta.setSeqs.push(ev.sequenceNumber);
          if (!vMeta.firstEventId) vMeta.firstEventId = ev.id;
          ev.resVariantLabel = vMeta.label;
          ev.resVariantIndex = vMeta.index;
        }
      }
    }

    cookies.push({
      name,
      domains: Array.from(rec.domainSet),
      requestCount: rec.requestCount,
      setCookieCount: rec.setCookieCount,
      distinctValues,
      valueVariants,
      hasValueChanged: rec.hasValueChanged,
      wasDeleted: rec.wasDeleted,
      latestValue: rec.latestValue,
      latestAttributes: rec.latestAttributes,
      events: rec.events,
    });
  }

  return {
    cookies,
    cookieNames,
    hasLongValue,
    hasLongPath,
    hasLongDomain,
    hasLongTimestamp,
    entriesWithCookiesCount,
  };
}

function createCookieRecord(name) {
  return {
    name,
    domainSet: new Set(),
    requestCount: 0,
    setCookieCount: 0,
    distinctValueSet: new Set(),
    hasValueChanged: false,
    wasDeleted: false,
    hasSeenAnyValue: false,
    lastKnownValue: "",
    latestValue: "",
    latestAttributes: null,
    events: [],
  };
}
