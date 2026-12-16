/**
 * Unified HAR Normalization, Filtering, and Aggregation Module
 *
 * Eliminates nested references (e.g. `entry.pages`) and unifies file-upload
 * and DevTools real-time capture entry schemas into a single flat data model.
 */

import {
  formatTimestamp,
  parseCacheControl,
  parseCacheControlSummary,
  isResponseCached,
  getCommunicationType,
  getTopDomain,
  calculateFreshness,
  parsePostData,
} from "$lib/utils";
import { analyzeCDN } from "$lib/cdnAnalyzer";
import { statusRanges } from "$lib/constants";
import { resolveEntryCookies } from "$lib/cookieUtils";

/**
 * Set of lowercase request header names treated as authentication/session headers
 */
export const AUTH_HEADER_NAMES = new Set([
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
]);

/**
 * Finds the status range label ("1xx", "2xx", ..., "Other") for an HTTP status code
 * @param {number} status
 * @returns {string}
 */
export function getStatusRangeLabel(status) {
  for (let i = 0; i < statusRanges.length; i++) {
    const range = statusRanges[i];
    if (range.other) {
      if (status < 100 || status >= 600 || isNaN(status)) {
        return range.label;
      }
    } else if (status >= range.min && status <= range.max) {
      return range.label;
    }
  }
  return "Other";
}

/**
 * Checks whether an entry has any special message element (Auth, Query, PostData, Set-Cookie)
 * @param {Object} entry - Normalized HAR entry
 * @returns {boolean}
 */
export function hasAnyMessageElement(entry) {
  return Boolean(
    entry.hasHeaderAuthData ||
      (entry.requestQueryString && entry.requestQueryString.length > 0) ||
      entry.requestPostData ||
      entry.setCookieCount > 0
  );
}

function normalizeHttpVersion(rawVersion) {
  if (!rawVersion || typeof rawVersion !== "string") return "";
  const lower = rawVersion.toLowerCase();
  if (lower === "h2" || lower === "http/2.0") return "HTTP/2";
  if (lower === "h3" || lower === "http/3.0") return "HTTP/3";
  return rawVersion.toUpperCase();
}

function parseUrlParts(rawUrl) {
  const safeUrl = rawUrl || "";
  try {
    const parsed = new URL(safeUrl);
    return {
      domain: parsed.hostname || parsed.protocol.replace(/:$/, "") || "unknown",
      path: parsed.pathname || "/",
    };
  } catch {
    const protoMatch = safeUrl.match(/^([a-zA-Z0-9.+-]+):/);
    return {
      domain: protoMatch ? protoMatch[1] : "unknown",
      path: safeUrl.length > 80 ? safeUrl.substring(0, 80) + "..." : safeUrl,
    };
  }
}

function buildCookieMap(cookies) {
  const map = Object.create(null);
  if (!Array.isArray(cookies)) return map;
  for (let i = 0; i < cookies.length; i++) {
    const c = cookies[i];
    if (c && c.name !== undefined) {
      map[c.name] = c.value ?? "";
    }
  }
  return map;
}

function extractResponseContentLength(response) {
  const headers = response?.headers || [];
  const contentLengthHeader = headers.find(
    (h) => h.name?.toLowerCase() === "content-length"
  );

  if (contentLengthHeader?.value !== undefined && contentLengthHeader?.value !== "") {
    const parsed =
      typeof contentLengthHeader.value === "number"
        ? contentLengthHeader.value
        : parseInt(contentLengthHeader.value, 10);
    if (!isNaN(parsed)) return parsed;
  }

  if (typeof response?.content?.size === "number" && response.content.size >= 0) {
    return response.content.size;
  }

  return 0;
}

/**
 * Normalizes a single raw HAR entry into a flat, self-contained object.
 * Used identically for both HAR file uploads and DevTools real-time capture.
 *
 * @param {Object} rawEntry - Raw HAR entry object
 * @param {number} index - Zero-based index / unique counter
 * @param {boolean} [hasPagesInfo=false] - Whether the parent HAR contains page definitions
 * @returns {Object} Normalized flat HAR entry
 */
export function normalizeHarEntry(rawEntry, index, hasPagesInfo = false) {
  const req = rawEntry?.request || {};
  const res = rawEntry?.response || {};
  const requestHeaders = Array.isArray(req.headers) ? req.headers : [];
  const responseHeaders = Array.isArray(res.headers) ? res.headers : [];
  const { requestCookies, responseCookies } = resolveEntryCookies(
    req.cookies,
    res.cookies,
    requestHeaders,
    responseHeaders
  );
  const requestQueryString = Array.isArray(req.queryString) ? req.queryString : [];

  const { domain, path } = parseUrlParts(req.url);
  const pageref = hasPagesInfo && rawEntry?.pageref ? rawEntry.pageref : "NoPageRef";

  let hasHeaderAuthData = false;
  let referer = "";
  for (let i = 0; i < requestHeaders.length; i++) {
    const h = requestHeaders[i];
    const lowerName = h?.name?.toLowerCase() || "";
    if (!hasHeaderAuthData && AUTH_HEADER_NAMES.has(lowerName)) {
      hasHeaderAuthData = true;
    }
    if (!referer && lowerName === "referer") {
      referer = h.value || "";
    }
  }

  let setCookieCount = 0;
  let ageRaw = null;
  let cacheControlRaw = "";
  let contentEncoding = "";
  let lastModifiedRaw = "";
  let etag = "";
  let vary = "";

  for (let i = 0; i < responseHeaders.length; i++) {
    const h = responseHeaders[i];
    const lowerName = h?.name?.toLowerCase() || "";
    if (lowerName === "set-cookie") setCookieCount++;
    else if (lowerName === "age" && ageRaw === null) ageRaw = h.value;
    else if (lowerName === "cache-control" && !cacheControlRaw) cacheControlRaw = h.value || "";
    else if (lowerName === "content-encoding" && !contentEncoding) contentEncoding = h.value || "";
    else if (lowerName === "last-modified" && !lastModifiedRaw) lastModifiedRaw = h.value || "";
    else if (lowerName === "etag" && !etag) etag = h.value || "";
    else if (lowerName === "vary" && !vary) vary = h.value || "";
  }

  setCookieCount = Math.max(setCookieCount, responseCookies.length);

  const parsedAge = ageRaw !== null && ageRaw !== "" ? parseInt(ageRaw, 10) : null;
  const ageInSeconds = parsedAge !== null && !isNaN(parsedAge) ? parsedAge : null;

  const parsedCacheControl = parseCacheControl(cacheControlRaw);
  const cacheInfo = parseCacheControlSummary(responseHeaders);
  const isCached = isResponseCached(ageInSeconds, parsedCacheControl);

  const cdnInfo = analyzeCDN(rawEntry);
  const cdnDataSource = cdnInfo.isFromCDN
    ? "CDN"
    : cdnInfo.isFromOrigin
      ? "Origin"
      : "Disc Cache";
  const cdnEdgeLocation = cdnInfo.details?.edgeLocation || "";

  const dataFreshness = calculateFreshness(rawEntry);
  const requestPostData = parsePostData(req.postData);

  const startedDate = rawEntry?.startedDateTime ? new Date(rawEntry.startedDateTime) : null;
  const startTimeMs =
    startedDate && !isNaN(startedDate.getTime()) ? startedDate.getTime() : 0;
  const timestamp = startedDate ? formatTimestamp(startedDate) : "";

  const headerSize = typeof res.headersSize === "number" ? res.headersSize : 0;
  const bodySize = typeof res.bodySize === "number" ? res.bodySize : 0;
  let responseTotalSize = "undefined";
  if (!(headerSize === -1 && bodySize === -1)) {
    const total = (headerSize === -1 ? 0 : headerSize) + (bodySize === -1 ? 0 : bodySize);
    responseTotalSize = total > 0 ? total : "undefined";
  }

  const rawTimings = rawEntry?.timings || {};
  const timings = {
    blocked: typeof rawTimings.blocked === "number" ? rawTimings.blocked : -1,
    dns: typeof rawTimings.dns === "number" ? rawTimings.dns : -1,
    connect: typeof rawTimings.connect === "number" ? rawTimings.connect : -1,
    ssl: typeof rawTimings.ssl === "number" ? rawTimings.ssl : -1,
    send: typeof rawTimings.send === "number" ? rawTimings.send : 0,
    wait: typeof rawTimings.wait === "number" ? rawTimings.wait : 0,
    receive: typeof rawTimings.receive === "number" ? rawTimings.receive : 0,
  };

  const mimeTypeRaw = res.content?.mimeType || "";
  const responseMimeType = mimeTypeRaw ? mimeTypeRaw.split(";")[0] : "";

  return {
    uniqueEntryId: String(index),
    sequenceNumber: index + 1,
    pageref,
    url: req.url || "",
    method: req.method || "GET",
    httpVersion: normalizeHttpVersion(res.httpVersion || req.httpVersion),
    requestHttpVersion: req.httpVersion || "HTTP/1.1",
    responseHttpVersion: res.httpVersion || "HTTP/1.1",
    domain,
    topDomain: getTopDomain(domain),
    path,
    referer,
    startedDateTime: rawEntry?.startedDateTime || "",
    startTimeMs,
    timestamp,
    time: typeof rawEntry?.time === "number" ? rawEntry.time : 0,
    timings,
    initiator: rawEntry?._initiator || null,
    priority: rawEntry?._priority || "",
    resourceType: rawEntry?._resourceType || "",
    requestHeaderAll: requestHeaders,
    requestPostData,
    rawPostData: req.postData,
    requestBodySize: typeof req.bodySize === "number" ? req.bodySize : -1,
    responseHeaderAll: responseHeaders,
    responseHeaderSize: headerSize,
    responseBodySize: bodySize,
    responseTotalSize,
    responseContentLength: extractResponseContentLength(res),
    transferSize: res._transferSize || 0,
    status: typeof res.status === "number" ? res.status : 0,
    statusText: res.statusText || "",
    statusRangeLabel: getStatusRangeLabel(res.status),
    age: ageInSeconds,
    cacheControl: parsedCacheControl,
    isCached,
    cacheStorage: cacheInfo.storage,
    cacheTTL: cacheInfo.ttl,
    cachePolicy: cacheInfo.policy,
    cdnFreshness: dataFreshness.cdn.status,
    browserFreshness: dataFreshness.browser.status,
    lastModified: lastModifiedRaw
      ? formatTimestamp(new Date(lastModifiedRaw), true)
      : "",
    etag,
    contentEncoding,
    vary,
    cdnProvider: cdnInfo.provider,
    isFromCDN: cdnInfo.isFromCDN,
    isFromOrigin: cdnInfo.isFromOrigin,
    isFromDiskCache: cdnInfo.isFromDiskCache,
    cdnDataSource,
    cdnEdgeLocation,
    cdnCacheStatus: cdnInfo.cacheStatus,
    cdnDetails: cdnInfo.details,
    requestQueryString,
    requestCookies,
    responseCookies,
    requestCookieMap: buildCookieMap(requestCookies),
    responseCookieMap: buildCookieMap(responseCookies),
    setCookieCount,
    type: getCommunicationType(rawEntry),
    mimeType: mimeTypeRaw,
    responseMimeType,
    hasHeaderAuthData,
  };
}

/**
 * Computes summary counts, domain lists, cookie names, and feature badges in a single O(N) pass
 * @param {Array} entries - Normalized HAR entries
 * @returns {Object} Aggregated statistics and capability flags
 */
export function computeEntryStats(entries) {
  const statusCounts = {};
  const typeCounts = {};
  const methodCounts = {};
  const messageTypeCounts = {};
  const domainCounts = {};
  const domainSet = new Set();
  const cookieNames = new Set();

  let hasPriority = false;
  let hasResourceType = false;
  let hasInitiatorInfo = false;
  let hasCookieData = false;
  let hasPostData = false;
  let hasHeaderAuthData = false;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

    const rangeLabel = entry.statusRangeLabel || getStatusRangeLabel(entry.status);
    statusCounts[rangeLabel] = (statusCounts[rangeLabel] || 0) + 1;
    typeCounts[entry.type] = (typeCounts[entry.type] || 0) + 1;
    methodCounts[entry.method] = (methodCounts[entry.method] || 0) + 1;
    domainCounts[entry.domain] = (domainCounts[entry.domain] || 0) + 1;
    domainSet.add(entry.domain);

    if (entry.priority) hasPriority = true;
    if (entry.resourceType) hasResourceType = true;
    if (entry.initiator) hasInitiatorInfo = true;
    if (entry.setCookieCount > 0) hasCookieData = true;
    if (entry.requestPostData) hasPostData = true;
    if (entry.hasHeaderAuthData) hasHeaderAuthData = true;

    let hasMsgElem = false;
    if (entry.hasHeaderAuthData) {
      messageTypeCounts["Authorization"] = (messageTypeCounts["Authorization"] || 0) + 1;
      hasMsgElem = true;
    }
    if (entry.requestQueryString && entry.requestQueryString.length > 0) {
      messageTypeCounts["QueryParameter"] = (messageTypeCounts["QueryParameter"] || 0) + 1;
      hasMsgElem = true;
    }
    if (entry.requestPostData) {
      messageTypeCounts["PostData"] = (messageTypeCounts["PostData"] || 0) + 1;
      hasMsgElem = true;
    }
    if (entry.setCookieCount > 0) {
      messageTypeCounts["Set-Cookie"] = (messageTypeCounts["Set-Cookie"] || 0) + 1;
      hasMsgElem = true;
    }
    if (!hasMsgElem) {
      messageTypeCounts["Plain"] = (messageTypeCounts["Plain"] || 0) + 1;
    }

    for (let c = 0; c < entry.requestCookies.length; c++) {
      const name = entry.requestCookies[c]?.name;
      if (name) cookieNames.add(name);
    }
    for (let c = 0; c < entry.responseCookies.length; c++) {
      const name = entry.responseCookies[c]?.name;
      if (name) cookieNames.add(name);
    }
  }

  return {
    statusCounts,
    typeCounts,
    methodCounts,
    messageTypeCounts,
    uniqueDomains: Array.from(domainSet),
    domainCounts,
    cookieNames,
    hasPriority,
    hasResourceType,
    hasInitiatorInfo,
    hasCookieData,
    hasPostData,
    hasHeaderAuthData,
  };
}

/**
 * Processes a full parsed HAR object into normalized pages, entries, metadata, and stats
 * @param {Object} harContent - Parsed HAR root object containing `log`
 * @returns {Object} Normalized HAR dataset
 */
export function processHarData(harContent) {
  const log = harContent?.log || {};
  const pages = Array.isArray(log.pages) ? log.pages : [];
  const rawEntries = Array.isArray(log.entries) ? log.entries : [];
  const hasPagesInfo = pages.length > 0;

  let logCreator = "Unknown";
  if (log.creator?.name) {
    logCreator = log.creator.version
      ? `${log.creator.name} (${log.creator.version})`
      : log.creator.name;
  }

  const entries = new Array(rawEntries.length);
  for (let i = 0; i < rawEntries.length; i++) {
    entries[i] = normalizeHarEntry(rawEntries[i], i, hasPagesInfo);
  }

  const stats = computeEntryStats(entries);

  return {
    pages,
    entries,
    metadata: {
      logVersion: log.version || "",
      logCreator,
      logComment: log.comment || "",
      hasPagesInfo,
    },
    stats,
  };
}

/**
 * Filters normalized HAR entries according to active filter state
 * @param {Array} entries - Normalized HAR entries
 * @param {Object} filters - Active filter settings
 * @returns {Array} Filtered HAR entries
 */
export function filterHarEntries(entries, filters) {
  if (!entries || entries.length === 0) return [];

  const {
    urlFilter = "",
    selectedDomains = [],
    selectedMethods = [],
    selectedStatusRanges = [],
    selectedTypes = [],
    selectedMessageElements = [],
  } = filters;

  if (
    selectedMethods.length === 0 ||
    selectedStatusRanges.length === 0 ||
    selectedTypes.length === 0 ||
    selectedMessageElements.length === 0
  ) {
    return [];
  }

  const urlTokens = urlFilter
    ? urlFilter
        .split(",")
        .map((f) => f.trim().toLowerCase())
        .filter((f) => f !== "" && f !== "-")
    : [];

  const domainSet = selectedDomains.length > 0 ? new Set(selectedDomains) : null;
  const methodSet = new Set(selectedMethods);
  const typeSet = new Set(selectedTypes);
  const statusLabelSet = new Set(selectedStatusRanges.map((r) => r.label));
  const msgSet = new Set(selectedMessageElements);

  const result = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry?.domain == null || entry?.path == null) continue;

    if (domainSet && !domainSet.has(entry.domain)) continue;
    if (!methodSet.has(entry.method)) continue;
    if (!typeSet.has(entry.type)) continue;

    const statusLabel = entry.statusRangeLabel || getStatusRangeLabel(entry.status);
    if (!statusLabelSet.has(statusLabel)) continue;

    if (urlTokens.length > 0) {
      const targetUrl = `${entry.domain}${entry.path}`.toLowerCase();
      let urlMatched = true;
      for (let t = 0; t < urlTokens.length; t++) {
        const token = urlTokens[t];
        if (token.startsWith("-")) {
          if (targetUrl.includes(token.slice(1))) {
            urlMatched = false;
            break;
          }
        } else if (!targetUrl.includes(token)) {
          urlMatched = false;
          break;
        }
      }
      if (!urlMatched) continue;
    }

    let matchesMsg = false;
    if (msgSet.has("Authorization") && entry.hasHeaderAuthData) matchesMsg = true;
    else if (
      msgSet.has("QueryParameter") &&
      entry.requestQueryString &&
      entry.requestQueryString.length > 0
    ) {
      matchesMsg = true;
    } else if (msgSet.has("PostData") && entry.requestPostData) matchesMsg = true;
    else if (msgSet.has("Set-Cookie") && entry.setCookieCount > 0) matchesMsg = true;
    else if (msgSet.has("Plain") && !hasAnyMessageElement(entry)) matchesMsg = true;

    if (matchesMsg) {
      result.push(entry);
    }
  }

  return result;
}

/**
 * Computes waterfall timeline bounds (`baseTime` and `totalDuration`) in a single O(N) pass
 * without array spread (`Math.min(...)`) so large HAR files never overflow the call stack.
 *
 * @param {Array} entries - Entries to measure
 * @returns {{ global: { baseTime: number, totalDuration: number }, byPage: Map<string, { baseTime: number, totalDuration: number }> }}
 */
export function computeWaterfallBounds(entries) {
  if (!entries || entries.length === 0) {
    return {
      global: { baseTime: 0, totalDuration: 1 },
      byPage: new Map(),
    };
  }

  let globalMinStart = Infinity;
  let globalMaxEnd = -Infinity;
  const pageRanges = new Map();

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const start =
      typeof e.startTimeMs === "number" && e.startTimeMs > 0
        ? e.startTimeMs
        : new Date(e.startedDateTime).getTime();
    if (isNaN(start)) continue;

    const end = start + (typeof e.time === "number" && e.time > 0 ? e.time : 0);

    if (start < globalMinStart) globalMinStart = start;
    if (end > globalMaxEnd) globalMaxEnd = end;

    if (e.pageref) {
      const existing = pageRanges.get(e.pageref);
      if (!existing) {
        pageRanges.set(e.pageref, { minStart: start, maxEnd: end });
      } else {
        if (start < existing.minStart) existing.minStart = start;
        if (end > existing.maxEnd) existing.maxEnd = end;
      }
    }
  }

  if (!Number.isFinite(globalMinStart)) {
    globalMinStart = 0;
    globalMaxEnd = 1;
  }

  const byPage = new Map();
  for (const [pageref, range] of pageRanges.entries()) {
    byPage.set(pageref, {
      baseTime: range.minStart,
      totalDuration: Math.max(range.maxEnd - range.minStart, 0),
    });
  }

  return {
    global: {
      baseTime: globalMinStart,
      totalDuration: Math.max(globalMaxEnd - globalMinStart, 0),
    },
    byPage,
  };
}

/**
 * Converts normalized real-time entries back into a valid HAR 1.2 log object for export
 * @param {Array} entries - Normalized entries
 * @param {string} appVersion - Application version string
 * @returns {Object} HAR root object `{ log: ... }`
 */
export function buildExportHar(entries, appVersion = "0.6.0") {
  return {
    log: {
      version: "1.2",
      creator: {
        name: "HARlytics",
        version: appVersion,
      },
      pages: [
        {
          startedDateTime: new Date().toISOString(),
          id: "page_1",
          title: "Real-time Capture",
          pageTimings: {
            onContentLoad: -1,
            onLoad: -1,
          },
        },
      ],
      entries: entries.map((e) => ({
        startedDateTime: e.startedDateTime,
        time: e.time,
        request: {
          method: e.method,
          url: e.url,
          httpVersion: e.requestHttpVersion || "HTTP/1.1",
          headers: e.requestHeaderAll || [],
          queryString: e.requestQueryString || [],
          cookies: e.requestCookies || [],
          headersSize: -1,
          bodySize: e.requestBodySize ?? -1,
          postData: e.rawPostData,
        },
        response: {
          status: e.status,
          statusText: e.statusText || "",
          httpVersion: e.responseHttpVersion || "HTTP/1.1",
          headers: e.responseHeaderAll || [],
          cookies: e.responseCookies || [],
          content: {
            size: e.responseContentLength || 0,
            mimeType: e.mimeType || "",
          },
          redirectURL: "",
          headersSize: e.responseHeaderSize ?? -1,
          bodySize: e.responseBodySize ?? -1,
          _transferSize: e.transferSize || 0,
        },
        cache: {},
        timings: e.timings || {
          blocked: -1,
          dns: -1,
          connect: -1,
          send: -1,
          wait: -1,
          receive: -1,
          ssl: -1,
        },
      })),
    },
  };
}
