// /src/lib/chartUtils.js

import { communicationTypes } from "$lib/constants";

const STATUS_CODE_RANGES = [
  { min: 100, max: 199, label: "100" },
  { min: 200, max: 299, label: "200" },
  { min: 300, max: 399, label: "300" },
  { min: 400, max: 499, label: "400" },
  { min: 500, max: 599, label: "500" },
  { other: true, label: "Other" },
];

// Restrained, cohesive palette:
// - Semantic status colors only for 2xx / 4xx / 5xx
// - Calm analogous Blue -> Sky -> Teal -> Slate ramp for categorical & timing visuals
export const DATA_TONE_PALETTE = [
  "#3b82f6", // Blue 500
  "#38bdf8", // Sky 400
  "#2dd4bf", // Teal 400
  "#93c5fd", // Blue 300
  "#64748b", // Slate 500 (Other / Neutral)
];

export const STATUS_COLORS = {
  "2xx": "#10b981",
  "3xx": "#38bdf8",
  "4xx": "#f59e0b",
  "5xx": "#ef4444",
  "1xx": "#94a3b8",
  Other: "#64748b",
};

export const TYPE_COLORS = {
  "Fetch/XHR": "#3b82f6",
  Doc: "#38bdf8",
  JS: "#2dd4bf",
  CSS: "#60a5fa",
  Img: "#93c5fd",
  Font: "#94a3b8",
  Media: "#0ea5e9",
  Manifest: "#64748b",
  WS: "#5eead4",
  Wasm: "#475569",
  Other: "#64748b",
};

export const DELIVERY_COLORS = {
  "CDN Hit": "#10b981",
  "Disk / Browser Cache": "#38bdf8",
  "CDN Miss": "#94a3b8",
  "Origin Direct": "#3b82f6",
};

export const PROTOCOL_COLORS = {
  "HTTP/3": "#2dd4bf",
  "HTTP/2": "#3b82f6",
  "HTTP/1.1": "#94a3b8",
  Other: "#64748b",
};

const LATENCY_BUCKET_DEFS = [
  { label: "< 50ms", max: 50, color: "#38bdf8" },
  { label: "50–150ms", max: 150, color: "#3b82f6" },
  { label: "150–300ms", max: 300, color: "#3b82f6" },
  { label: "300–600ms", max: 600, color: "#60a5fa" },
  { label: "600ms–1s", max: 1000, color: "#f59e0b" },
  { label: "> 1s", max: Infinity, color: "#ef4444" },
];

/**
 * Aggregates entries by HTTP status code ranges in a single O(N) pass
 * @param {Array} filteredEntries - Array of filtered HAR entries
 * @returns {Array<{name: string, value: number}>} Status code data for charts
 */
export function getStatusCodeData(filteredEntries) {
  if (!filteredEntries || filteredEntries.length === 0) {
    return [];
  }

  const statusCodeData = {};
  for (let i = 0; i < filteredEntries.length; i++) {
    const statusCode = filteredEntries[i].status;
    const range = STATUS_CODE_RANGES.find(
      (r) =>
        (r.other && (statusCode < 100 || statusCode >= 600 || isNaN(statusCode))) ||
        (statusCode >= r.min && statusCode <= r.max)
    );
    const label = range ? range.label : "Other";
    statusCodeData[label] = (statusCodeData[label] || 0) + 1;
  }

  return Object.entries(statusCodeData).map(([name, value]) => ({
    name,
    value,
  }));
}

/**
 * Aggregates entries by MIME type categories in a single O(N) pass
 * @param {Array} filteredEntries - Array of filtered HAR entries
 * @returns {Array<{name: string, value: number}>} MIME type data for charts
 */
export function getMimeTypeData(filteredEntries) {
  if (!filteredEntries || filteredEntries.length === 0) {
    return [];
  }

  const counts = {};
  for (let i = 0; i < filteredEntries.length; i++) {
    const type = filteredEntries[i].type;
    counts[type] = (counts[type] || 0) + 1;
  }

  return communicationTypes.map((mimeType) => ({
    name: mimeType,
    value: counts[mimeType] || 0,
  }));
}

/**
 * Extracts effective payload size in bytes for an entry
 * @param {Object} entry
 * @returns {number}
 */
export function getEntryEffectiveBytes(entry) {
  if (!entry) return 0;
  if (typeof entry.responseContentLength === "number" && entry.responseContentLength > 0) {
    return entry.responseContentLength;
  }
  if (typeof entry.transferSize === "number" && entry.transferSize > 0) {
    return entry.transferSize;
  }
  if (typeof entry.responseBodySize === "number" && entry.responseBodySize > 0) {
    return entry.responseBodySize;
  }
  return 0;
}

function computePercentile(sortedAsc, p) {
  if (!sortedAsc || sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (p / 100) * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  const weight = idx - lo;
  return sortedAsc[lo] * (1 - weight) + sortedAsc[hi] * weight;
}

function classifyDeliverySource(entry) {
  if (entry.isFromDiskCache) return "Disk / Browser Cache";
  const hasCdnEdge =
    entry.isFromCDN ||
    Boolean(entry.cdnProvider && entry.cdnProvider !== "None");
  if (hasCdnEdge) {
    const status = String(entry.cdnCacheStatus || "").toLowerCase();
    if (
      status.includes("miss") ||
      status.includes("bypass") ||
      status.includes("expired") ||
      status.includes("dynamic")
    ) {
      return "CDN Miss";
    }
    if (
      entry.isFromCDN ||
      status.includes("hit") ||
      status.includes("memcache") ||
      status.includes("stale") ||
      entry.isCached
    ) {
      return "CDN Hit";
    }
    return "CDN Miss";
  }
  if (entry.isCached) return "Disk / Browser Cache";
  return "Origin Direct";
}

function classifyProtocol(entry) {
  const v = String(entry.httpVersion || "").toUpperCase();
  if (v.includes("HTTP/3") || v === "H3" || v.includes("QUIC")) return "HTTP/3";
  if (v.includes("HTTP/2") || v === "H2") return "HTTP/2";
  if (v.includes("HTTP/1")) return "HTTP/1.1";
  return "Other";
}

function classifyStatusGroup(status) {
  if (status >= 200 && status <= 299) return "2xx";
  if (status >= 300 && status <= 399) return "3xx";
  if (status >= 400 && status <= 499) return "4xx";
  if (status >= 500 && status <= 599) return "5xx";
  if (status >= 100 && status <= 199) return "1xx";
  return "Other";
}

/**
 * Computes comprehensive visual analytics metrics for the Statistics dashboard
 * in O(N) single-pass aggregation + O(N log N) numeric percentile calculation.
 *
 * @param {Array<Object>} entries - Filtered normalized HAR entries
 * @returns {Object} Rich dashboard summary object
 */
export function computeStatisticsSummary(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return null;
  }

  const n = entries.length;
  const times = new Float64Array(n);

  let totalBytes = 0;
  let maxBytes = 0;
  let totalTimeSum = 0;
  let maxTime = 0;
  let errorCount = 0;
  let status4xxCount = 0;
  let status5xxCount = 0;
  let cacheHitCount = 0;
  let cdnCount = 0;
  let modernHttpCount = 0;

  let minStartMs = Infinity;
  let maxEndMs = -Infinity;
  const startTimes = new Float64Array(n);
  const entryBytesArr = new Float64Array(n);

  const statusAgg = new Map();
  const typeAgg = new Map();
  const deliveryAgg = new Map();
  const protocolAgg = new Map();
  const domainMap = new Map();

  const latencyBuckets = LATENCY_BUCKET_DEFS.map((b) => ({
    label: b.label,
    color: b.color,
    count: 0,
    bytes: 0,
    percent: 0,
  }));

  for (let i = 0; i < n; i++) {
    const e = entries[i];
    const time = typeof e.time === "number" && e.time > 0 ? e.time : 0;
    const bytes = getEntryEffectiveBytes(e);
    const status = typeof e.status === "number" ? e.status : 0;

    times[i] = time;
    entryBytesArr[i] = bytes;
    totalTimeSum += time;
    if (time > maxTime) maxTime = time;
    totalBytes += bytes;
    if (bytes > maxBytes) maxBytes = bytes;

    // Timestamps for overall span & traffic over time
    const startMs =
      typeof e.startTimeMs === "number" && e.startTimeMs > 0
        ? e.startTimeMs
        : e.startedDateTime
          ? new Date(e.startedDateTime).getTime()
          : NaN;
    startTimes[i] = startMs;
    if (!Number.isNaN(startMs) && startMs > 0) {
      if (startMs < minStartMs) minStartMs = startMs;
      const endMs = startMs + time;
      if (endMs > maxEndMs) maxEndMs = endMs;
    }

    // Status classification
    const sGroup = classifyStatusGroup(status);
    if (sGroup === "4xx") {
      status4xxCount++;
      errorCount++;
    } else if (sGroup === "5xx") {
      status5xxCount++;
      errorCount++;
    } else if (sGroup === "Other") {
      errorCount++;
    }
    accumulateGroup(statusAgg, sGroup, bytes, STATUS_COLORS[sGroup]);

    // Resource type classification
    const rType = e.type || "Other";
    accumulateGroup(typeAgg, rType, bytes, TYPE_COLORS[rType] || TYPE_COLORS.Other);

    // Delivery / Cache classification
    const dSource = classifyDeliverySource(e);
    if (e.isFromCDN) cdnCount++;
    if (dSource === "CDN Hit" || dSource === "Disk / Browser Cache") {
      cacheHitCount++;
    }
    accumulateGroup(deliveryAgg, dSource, bytes, DELIVERY_COLORS[dSource]);

    // Protocol classification
    const proto = classifyProtocol(e);
    if (proto === "HTTP/2" || proto === "HTTP/3") {
      modernHttpCount++;
    }
    accumulateGroup(protocolAgg, proto, bytes, PROTOCOL_COLORS[proto]);

    // Latency histogram bucket
    for (let b = 0; b < LATENCY_BUCKET_DEFS.length; b++) {
      if (time <= LATENCY_BUCKET_DEFS[b].max) {
        latencyBuckets[b].count++;
        latencyBuckets[b].bytes += bytes;
        break;
      }
    }

    // Domain breakdown
    const domain = e.domain || "unknown";
    let dom = domainMap.get(domain);
    if (!dom) {
      dom = {
        domain,
        count: 0,
        bytes: 0,
        errorCount: 0,
        totalTime: 0,
        maxTime: 0,
        dnsSum: 0,
        connectSum: 0,
        waitSum: 0,
        receiveSum: 0,
      };
      domainMap.set(domain, dom);
    }
    dom.count++;
    dom.bytes += bytes;
    if (status >= 400 || status < 100) dom.errorCount++;
    dom.totalTime += time;
    if (time > dom.maxTime) dom.maxTime = time;

    const tm = e.timings || {};
    const dns = tm.dns > 0 ? tm.dns : 0;
    const ssl = tm.ssl > 0 ? tm.ssl : 0;
    // In HAR 1.2, `connect` often includes `ssl`; guard against double counting
    const rawConnect = tm.connect > 0 ? tm.connect : 0;
    const connectOnly = rawConnect >= ssl ? rawConnect - ssl : rawConnect;
    const connectPlusSsl = connectOnly + ssl;
    const wait = tm.wait > 0 ? tm.wait : 0;
    const receive = tm.receive > 0 ? tm.receive : 0;

    dom.dnsSum += dns;
    dom.connectSum += connectPlusSsl;
    dom.waitSum += wait;
    dom.receiveSum += receive;
  }

  // Sort times ascending for accurate P50 / P95
  times.sort();
  const medianTime = computePercentile(times, 50);
  const p95Time = computePercentile(times, 95);
  const avgTime = totalTimeSum / n;

  for (let b = 0; b < latencyBuckets.length; b++) {
    latencyBuckets[b].percent = (latencyBuckets[b].count / n) * 100;
  }

  const maxBucketCount = Math.max(1, ...latencyBuckets.map((b) => b.count));

  // Build domain breakdown array
  const allDomains = Array.from(domainMap.values()).map((d) => ({
    domain: d.domain,
    count: d.count,
    bytes: d.bytes,
    errorCount: d.errorCount,
    avgTime: d.totalTime / d.count,
    maxTime: d.maxTime,
    avgDns: d.dnsSum / d.count,
    avgConnect: d.connectSum / d.count,
    avgWait: d.waitSum / d.count,
    avgReceive: d.receiveSum / d.count,
  }));

  // Build Traffic Over Time bins (up to 24 bins)
  const hasValidSpan = Number.isFinite(minStartMs) && maxEndMs >= minStartMs;
  const totalSpanMs = hasValidSpan ? Math.max(maxEndMs - minStartMs, 1) : 0;
  const binCount = n === 1 ? 1 : Math.min(24, Math.max(8, Math.round(Math.sqrt(n) * 2)));
  const timelineBins = [];

  if (hasValidSpan) {
    const stepMs = totalSpanMs / binCount;
    for (let b = 0; b < binCount; b++) {
      timelineBins.push({
        index: b,
        startOffsetMs: b * stepMs,
        endOffsetMs: (b + 1) * stepMs,
        requests: 0,
        errors: 0,
        bytes: 0,
      });
    }
    for (let i = 0; i < n; i++) {
      const s = startTimes[i];
      if (Number.isNaN(s) || s <= 0) continue;
      let idx = stepMs > 0 ? Math.floor((s - minStartMs) / stepMs) : 0;
      if (idx < 0) idx = 0;
      if (idx >= binCount) idx = binCount - 1;
      timelineBins[idx].requests++;
      timelineBins[idx].bytes += entryBytesArr[i];
      const st = entries[i].status;
      if (st >= 400 || st < 100) timelineBins[idx].errors++;
    }
  }

  // Top 5 Slowest & Top 5 Largest (copy only lightweight display fields)
  const slowestEntries = [...entries]
    .sort((a, b) => (b.time || 0) - (a.time || 0))
    .slice(0, 5)
    .map((e) => {
      const total = Math.max(e.time || 0, 0.1);
      const wait = e.timings?.wait > 0 ? Math.min(e.timings.wait, total) : 0;
      const receive =
        e.timings?.receive > 0 ? Math.min(e.timings.receive, Math.max(0, total - wait)) : 0;
      const setup = Math.max(0, total - wait - receive);
      return {
        sequenceNumber: e.sequenceNumber,
        method: e.method,
        status: e.status,
        domain: e.domain,
        path: e.path,
        url: e.url,
        time: e.time || 0,
        wait,
        receive,
        setup,
      };
    });

  const largestEntries = [...entries]
    .map((e) => ({
      sequenceNumber: e.sequenceNumber,
      method: e.method,
      status: e.status,
      type: e.type || "Other",
      domain: e.domain,
      path: e.path,
      url: e.url,
      bytes: getEntryEffectiveBytes(e),
      isCached: Boolean(e.isCached || e.isFromDiskCache),
      isFromCDN: Boolean(e.isFromCDN),
    }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 5);

  return {
    kpis: {
      totalRequests: n,
      errorCount,
      status4xxCount,
      status5xxCount,
      errorRate: (errorCount / n) * 100,
      totalBytes,
      avgBytes: totalBytes / n,
      maxBytes,
      avgTime,
      medianTime,
      p95Time,
      maxTime,
      totalSpanMs,
      cacheHitCount,
      cacheHitRate: (cacheHitCount / n) * 100,
      cdnCount,
      cdnRate: (cdnCount / n) * 100,
      modernHttpCount,
      modernHttpRate: (modernHttpCount / n) * 100,
    },
    distributions: {
      status: mapToSortedArray(statusAgg, ["2xx", "3xx", "4xx", "5xx", "1xx", "Other"]),
      type: mapToSortedArray(typeAgg),
      delivery: mapToSortedArray(deliveryAgg, [
        "CDN Hit",
        "Disk / Browser Cache",
        "CDN Miss",
        "Origin Direct",
      ]),
      protocol: mapToSortedArray(protocolAgg, ["HTTP/3", "HTTP/2", "HTTP/1.1", "Other"]),
    },
    latencyBuckets,
    maxBucketCount,
    domains: allDomains,
    timelineBins,
    slowestEntries,
    largestEntries,
  };
}

function accumulateGroup(map, key, bytes, color) {
  const existing = map.get(key);
  if (existing) {
    existing.count++;
    existing.bytes += bytes;
  } else {
    map.set(key, { name: key, count: 1, bytes, color });
  }
}

function mapToSortedArray(map, preferredOrder = null) {
  if (preferredOrder) {
    const out = [];
    for (let i = 0; i < preferredOrder.length; i++) {
      const item = map.get(preferredOrder[i]);
      if (item) out.push(item);
    }
    return out;
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}
