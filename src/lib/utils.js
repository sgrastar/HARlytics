/**
 * Formats a Date object into a UTC timestamp string
 *
 * @param {Date} date - The date object to format
 * @param {boolean} [excludeMilliseconds=false] - If true, milliseconds will be excluded from the output
 * @returns {string} Formatted timestamp string (e.g., "2025-03-11 12:34:56.789" or "2025-03-11 12:34:56")
 */
export function formatTimestamp(date, excludeMilliseconds = false) {
  if (!(date instanceof Date) || isNaN(date.getTime())) {
    return "";
  }
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const seconds = String(date.getUTCSeconds()).padStart(2, "0");

  if (excludeMilliseconds) {
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  }
  const milliseconds = String(date.getUTCMilliseconds()).padStart(3, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${milliseconds}`;
}

/**
 * Truncates text to a specified maximum length
 * @param {*} text - The text to truncate
 * @param {number} maxLength - Maximum length before truncation
 * @returns {string} Truncated text with ellipsis if needed
 */
export function truncateText(text, maxLength) {
  if (!text) return "";
  const str = String(text);
  if (str.length <= maxLength) return str;
  return str.slice(0, maxLength) + "...";
}

/**
 * Escapes special characters for Mermaid diagram syntax
 * @param {string} text - Text to escape
 * @returns {string} Escaped text safe for Mermaid diagrams
 */
export const escapeForMermaid = (text) => {
  if (!text) return "";

  return text
    .replace(/\\/g, "\\\\")
    .replace(/\$/g, "\\$")
    .replace(/\#/g, "\\#")
    .replace(/\_/g, "\\_")
    .replace(/\~/g, "\\~")
    .replace(/\*/g, "\\*")
    .replace(/\+/g, "\\+")
    .replace(/\=/g, "\\=")
    .replace(/\|/g, "\\|")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/\>/g, "\\>")
    .replace(/\</g, "\\<")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t")
    .replace(/\'/g, "\\'")
    .replace(/\"/g, '\\"')
    .replace(/[:;@]/g, (ch) =>
      ch === ":" ? "&#58;" : ch === ";" ? "&#59;" : "&#64;"
    )
    .replace(/&(?![#a-zA-Z0-9]+;)/g, "&amp;");
};

/**
 * Processes complex values by truncating and escaping
 * @param {string} str - String to process
 * @param {number} length - Maximum length before truncation
 * @returns {string} Processed string
 */
export function truncateAndEscape(str, length) {
  if (!str) return "";
  if (str.includes(";") && str.includes("@")) {
    return "[Complex Value]";
  }
  return escapeForMermaid(truncateText(str, length));
}

/**
 * Returns CSS classes for HTTP status code styling
 * @param {number} status - HTTP status code
 * @returns {string} CSS class string for the status code
 */
export function httpStatusCSSClass(status) {
  if (!status) return "other";

  if (status >= 100 && status < 200) {
    return "info text-blue-800 dark:text-blue-300 bg-blue-100 dark:bg-blue-900";
  } else if (status >= 200 && status < 300) {
    return "success text-green-800 dark:text-green-300 bg-green-100 dark:bg-green-900";
  } else if (status >= 300 && status < 400) {
    return "redirect text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900";
  } else if (status >= 400 && status < 500) {
    return "cliError text-red-800 dark:text-red-300 bg-red-100 dark:bg-red-900";
  } else if (status >= 500 && status < 600) {
    return "srvError text-white dark:text-white bg-red-600 dark:bg-red-700";
  }
  return "other text-gray-800 dark:text-gray-300 bg-gray-200 dark:bg-gray-700";
}

/**
 * Returns CSS classes for priority level styling
 * @param {string} priority - Priority level (VeryLow, Low, Medium, High, VeryHigh)
 * @returns {string} CSS class string for the priority level
 */
export function priorityCSSClass(priority) {
  if (priority === "VeryLow") {
    return "verylow text-green-800 dark:text-green-300 bg-green-100 dark:bg-green-900 font-bold";
  } else if (priority === "Low" || priority === "low") {
    return "low text-green-800 dark:text-green-300 bg-green-100 dark:bg-green-900";
  } else if (priority === "Medium" || priority === "medium") {
    return "medium text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900";
  } else if (priority === "High" || priority === "high") {
    return "high text-red-800 dark:text-red-300 bg-red-100 dark:bg-red-900";
  } else if (priority === "VeryHigh" || priority === "veryhigh") {
    return "veryhigh text-red-800 dark:text-red-300 bg-red-100 dark:bg-red-900 font-bold";
  }
  return "other text-gray-800 dark:text-gray-300 bg-gray-200 dark:bg-gray-700";
}

/**
 * Formats time in milliseconds to human-readable format
 * @param {number} time - Time in milliseconds
 * @returns {string} Formatted time string (e.g., "123ms", "1.23s", "1min 23s")
 */
export function formatTime(time) {
  if (time === null || time === undefined || isNaN(time)) {
    return "-";
  }
  if (time < 1000) {
    return `${Math.floor(time)}ms`;
  } else if (time < 60000) {
    const seconds = time / 1000;
    return `${Math.min(seconds, 59.99).toFixed(2)}s`;
  } else if (time < 3600000) {
    const minutes = Math.floor(time / 60000);
    const seconds = Math.floor((time % 60000) / 1000);
    if (seconds === 60) {
      return `${minutes + 1}min 00s`;
    }
    return `${minutes}min ${String(seconds).padStart(2, "0")}s`;
  }
  const hours = Math.floor(time / 3600000);
  const minutes = Math.floor((time % 3600000) / 60000);
  const seconds = Math.floor((time % 60000) / 1000);
  return `${hours}h ${String(minutes).padStart(2, "0")}min ${String(seconds).padStart(2, "0")}s`;
}

/**
 * Formats TTL or Age in seconds into a concise readable string
 * @param {number} seconds - Duration in seconds
 * @returns {string} Readable TTL string
 */
export function formatTTL(seconds) {
  if (seconds === null || seconds === undefined || isNaN(seconds)) return "";
  if (seconds === 0) return "0s (No caching)";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

/**
 * Formats bytes to human-readable format
 * @param {number} bytes - Number of bytes
 * @returns {string} Formatted byte string (e.g., "1.5 KB", "2.3 MB")
 */
export function formatBytes(bytes) {
  if (bytes === undefined || bytes === null || isNaN(bytes) || bytes === -1) {
    return "-";
  }
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
  const sign = Math.sign(bytes);
  const absBytes = Math.abs(bytes);

  const i = Math.floor(Math.log(absBytes) / Math.log(1024));
  const value = (absBytes / Math.pow(1024, i)).toFixed(1);

  return sign < 0 ? `-${value} ${units[i]}` : `${value} ${units[i]}`;
}

/**
 * Exports data to CSV file and properly revokes the created Blob URL
 * @param {Array<Array>} data - 2D array of data rows
 * @param {Array<string>} headers - Column headers
 * @param {string} logFilename - Base filename
 * @param {string} suffix - Filename suffix
 */
export function exportToCSV(data, headers, logFilename, suffix) {
  const csvContent = [
    headers.join(","),
    ...data.map((row) =>
      row
        .map((v) => (v === null || v === undefined ? "" : String(v)))
        .map((v) => `"${v.replace(/"/g, '""')}"`)
        .join(",")
    ),
  ].join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", (logFilename || "export") + suffix + ".csv");
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Splits text into chunks of specified length
 * @param {string} text - Text to split
 * @param {number} length - Length of each chunk
 * @returns {Array<string>} Array of text chunks
 */
export function splitByLength(text, length) {
  if (!text || length <= 0) return [];
  const lines = [];
  for (let i = 0; i < text.length; i += length) {
    lines.push(text.slice(i, i + length));
  }
  return lines;
}

/**
 * Parses Cache-Control header into an object
 * @param {string} cacheControlHeader - Cache-Control header value
 * @returns {Object} Parsed cache control directives
 */
export function parseCacheControl(cacheControlHeader) {
  if (!cacheControlHeader) {
    return {};
  }

  const directives = cacheControlHeader.split(",").map((d) => d.trim());
  const parsedDirectives = {};

  for (const directive of directives) {
    if (!directive) continue;
    const [key, value] = directive.split("=");
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    parsedDirectives[trimmedKey] = value ? parseInt(value, 10) : true;
  }

  return parsedDirectives;
}

/**
 * Extracts human-readable storage, TTL, and policy summary from response cache headers
 * @param {Array<{name: string, value: string}>} responseHeaders - HTTP response headers
 * @returns {{storage: string, ttl: string, policy: string}}
 */
export function parseCacheControlSummary(responseHeaders = []) {
  const cacheControl =
    responseHeaders.find((h) => h.name?.toLowerCase() === "cache-control")?.value || "";
  const expires =
    responseHeaders.find((h) => h.name?.toLowerCase() === "expires")?.value || "";

  const directives = cacheControl
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter((d) => d !== "");

  let storage = "";
  if (directives.includes("public")) {
    storage = "Public";
  } else if (directives.includes("private")) {
    storage = "Private";
  } else if (directives.includes("no-store")) {
    storage = "No-Store";
  }

  let ttl = "";
  const maxAgeMatch = cacheControl.match(/(?:^|,\s*)max-age=(\d+)/i);
  if (maxAgeMatch && maxAgeMatch[1]) {
    ttl = formatTTL(parseInt(maxAgeMatch[1], 10));
  }

  const sMaxAgeMatch = cacheControl.match(/s-maxage=(\d+)/i);
  if (sMaxAgeMatch && sMaxAgeMatch[1]) {
    const formattedSMax = formatTTL(parseInt(sMaxAgeMatch[1], 10));
    ttl = ttl ? `${ttl}, s-maxage: ${formattedSMax}` : `s-maxage: ${formattedSMax}`;
  }

  if (!maxAgeMatch && !sMaxAgeMatch && expires) {
    const expiresDate = new Date(expires);
    if (!isNaN(expiresDate.getTime())) {
      const diffInSeconds = Math.floor((expiresDate.getTime() - Date.now()) / 1000);
      ttl = diffInSeconds > 0 ? `Expires: ${formatTTL(diffInSeconds)}` : "Expired";
    }
  }

  const policyDirectives = directives.filter(
    (dir) =>
      !dir.includes("public") &&
      !dir.includes("private") &&
      !dir.includes("no-store") &&
      !dir.includes("max-age") &&
      !dir.includes("s-maxage")
  );

  return {
    storage,
    ttl,
    policy: policyDirectives.length > 0 ? policyDirectives.join(", ") : "None",
  };
}

/**
 * Checks if a response is cached based on age and cache control
 * @param {number|null} ageInSeconds - Age of the response in seconds
 * @param {Object} parsedCacheControl - Parsed cache control directives
 * @returns {boolean} True if response is cached
 */
export function isResponseCached(ageInSeconds, parsedCacheControl) {
  if (ageInSeconds !== null) {
    return true;
  }
  if (parsedCacheControl["no-cache"] || parsedCacheControl["no-store"]) {
    return false;
  }
  if (parsedCacheControl["max-age"] || parsedCacheControl["s-maxage"]) {
    return true;
  }
  return false;
}

/**
 * Calculates resource cache freshness for Browser & CDN
 * @param {Object} entry - HAR file entry
 * @returns {Object} Browser and CDN cache status
 */
export function calculateFreshness(entry) {
  const headers = entry?.response?.headers || [];
  const cacheControlHeader =
    headers.find((h) => h.name?.toLowerCase() === "cache-control")?.value || "";
  const expiresHeader =
    headers.find((h) => h.name?.toLowerCase() === "expires")?.value || "";
  const dateHeader =
    headers.find((h) => h.name?.toLowerCase() === "date")?.value || "";
  const xCacheHeader =
    headers.find((h) => h.name?.toLowerCase() === "x-cache")?.value || "";
  const cfCacheStatusHeader =
    headers.find((h) => h.name?.toLowerCase() === "cf-cache-status")?.value || "";

  let responseTime;
  if (dateHeader) {
    responseTime = new Date(dateHeader).getTime();
  } else if (entry?.startedDateTime) {
    responseTime = new Date(entry.startedDateTime).getTime();
  } else {
    responseTime = Date.now() - 100000;
  }

  const currentTime = Date.now();

  let maxAge = null;
  let sMaxAge = null;

  const maxAgeMatch = cacheControlHeader.match(/(?:^|,\s*)max-age=(\d+)/i);
  if (maxAgeMatch && maxAgeMatch[1]) {
    maxAge = parseInt(maxAgeMatch[1], 10);
  }

  const sMaxAgeMatch = cacheControlHeader.match(/s-maxage=(\d+)/i);
  if (sMaxAgeMatch && sMaxAgeMatch[1]) {
    sMaxAge = parseInt(sMaxAgeMatch[1], 10);
  }

  let expiresTime = null;
  if (expiresHeader) {
    expiresTime = new Date(expiresHeader).getTime();
  }

  let browserStatus = "Unknown";
  let browserExpiryTime = null;

  if (cacheControlHeader.includes("no-store") || cacheControlHeader.includes("no-cache")) {
    browserStatus = "Not Cacheable";
  } else if (maxAge !== null) {
    browserExpiryTime = responseTime + maxAge * 1000;
    browserStatus = currentTime < browserExpiryTime ? "Fresh" : "Stale";
  } else if (expiresTime) {
    browserExpiryTime = expiresTime;
    browserStatus = currentTime < browserExpiryTime ? "Fresh" : "Stale";
  }

  let cdnStatus = "Unknown";
  let cdnExpiryTime = null;
  let cdnProvider = null;

  if (cfCacheStatusHeader) {
    cdnProvider = "Cloudflare";
  } else if (xCacheHeader && xCacheHeader.includes("cloudfront")) {
    cdnProvider = "CloudFront";
  } else if (xCacheHeader) {
    cdnProvider = "Fastly/Other";
  }

  if (cdnProvider === "Cloudflare") {
    switch (cfCacheStatusHeader.toUpperCase()) {
      case "HIT":
      case "MISS":
      case "EXPIRED":
      case "REVALIDATED":
      case "UPDATING":
        cdnStatus = "Fresh";
        break;
      case "STALE":
        cdnStatus = "Stale";
        break;
      case "BYPASS":
      case "DYNAMIC":
      case "NONE":
      case "UNKNOWN":
        cdnStatus = "Not Cacheable";
        break;
      default:
        cdnStatus = "Unknown";
    }
  } else if (cdnProvider === "CloudFront") {
    if (
      xCacheHeader.includes("Miss from cloudfront") ||
      xCacheHeader.includes("Hit from cloudfront") ||
      xCacheHeader.includes("RefreshHit from cloudfront")
    ) {
      cdnStatus = "Fresh";
    } else if (xCacheHeader.includes("Error from cloudfront")) {
      cdnStatus = "Unknown";
    }
  } else if (cdnProvider === "Fastly/Other") {
    if (xCacheHeader.includes("Hit") || xCacheHeader.includes("Miss")) {
      cdnStatus = "Fresh";
    }
  } else {
    if (cacheControlHeader.includes("no-store")) {
      cdnStatus = "Not Cacheable";
    } else if (sMaxAge !== null) {
      cdnExpiryTime = responseTime + sMaxAge * 1000;
      cdnStatus = currentTime < cdnExpiryTime ? "Fresh" : "Stale";
    } else if (maxAge !== null) {
      cdnExpiryTime = responseTime + maxAge * 1000;
      cdnStatus = currentTime < cdnExpiryTime ? "Fresh" : "Stale";
    } else if (expiresTime) {
      cdnExpiryTime = expiresTime;
      cdnStatus = currentTime < cdnExpiryTime ? "Fresh" : "Stale";
    }
  }

  return {
    browser: {
      status: browserStatus,
      expiryTime: browserExpiryTime,
      ttl: browserExpiryTime ? Math.floor((browserExpiryTime - currentTime) / 1000) : null,
    },
    cdn: {
      status: cdnStatus,
      provider: cdnProvider,
      expiryTime: cdnExpiryTime,
      ttl: cdnExpiryTime ? Math.floor((cdnExpiryTime - currentTime) / 1000) : null,
      xCache: xCacheHeader,
      cfCacheStatus: cfCacheStatusHeader,
    },
  };
}

const HTTP_STATUS_MAP = new Map([
  [100, "Continue"],
  [101, "Switching Protocols"],
  [102, "Processing"],
  [103, "Early Hints"],
  [200, "OK"],
  [201, "Created"],
  [202, "Accepted"],
  [203, "Non-Authoritative Information"],
  [204, "No Content"],
  [205, "Reset Content"],
  [206, "Partial Content"],
  [207, "Multi-Status"],
  [208, "Already Reported"],
  [226, "IM Used"],
  [300, "Multiple Choices"],
  [301, "Moved Permanently"],
  [302, "Found"],
  [303, "See Other"],
  [304, "Not Modified"],
  [305, "Use Proxy"],
  [307, "Temporary Redirect"],
  [308, "Permanent Redirect"],
  [400, "Bad Request"],
  [401, "Unauthorized"],
  [402, "Payment Required"],
  [403, "Forbidden"],
  [404, "Not Found"],
  [405, "Method Not Allowed"],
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
  [418, "I'm a teapot"],
  [421, "Misdirected Request"],
  [422, "Unprocessable Entity"],
  [423, "Locked"],
  [424, "Failed Dependency"],
  [425, "Too Early"],
  [426, "Upgrade Required"],
  [428, "Precondition Required"],
  [429, "Too Many Requests"],
  [431, "Request Header Fields Too Large"],
  [451, "Unavailable For Legal Reasons"],
  [500, "Internal Server Error"],
  [501, "Not Implemented"],
  [502, "Bad Gateway"],
  [503, "Service Unavailable"],
  [504, "Gateway Timeout"],
  [505, "HTTP Version Not Supported"],
  [506, "Variant Also Negotiates"],
  [507, "Insufficient Storage"],
  [508, "Loop Detected"],
  [510, "Not Extended"],
  [511, "Network Authentication Required"],
]);

/**
 * Returns a description for an HTTP status code
 *
 * @param {number|string|null} statusCode - The HTTP status code
 * @returns {string} A string combining the status code and its description (e.g. "401 Unauthorized")
 * @throws {Error} If an invalid status code is provided
 */
export function getHttpStatusDescription(statusCode) {
  if (statusCode === null || statusCode === undefined || statusCode === "") {
    return "0 No Status Code Provided";
  }

  const code = Number(statusCode);

  if (code === 0) {
    return "0 No Response";
  }

  if (isNaN(code) || code < 100 || code >= 600) {
    throw new Error(`Invalid HTTP status code: ${statusCode}`);
  }

  const description = HTTP_STATUS_MAP.get(code);
  if (description) {
    return `${code} ${description}`;
  }

  if (code < 200) return `${code} Informational`;
  if (code < 300) return `${code} Success`;
  if (code < 400) return `${code} Redirection`;
  if (code < 500) return `${code} Client Error`;
  return `${code} Server Error`;
}

/**
 * Safe wrapper around getHttpStatusDescription for UI tooltips that never throws
 * on non-standard or aborted (-1) status codes
 *
 * @param {number|string|null} statusCode - The HTTP status code
 * @returns {string} Human-readable status description
 */
export function safeGetHttpStatusDescription(statusCode) {
  try {
    return getHttpStatusDescription(statusCode);
  } catch {
    return `${statusCode} Non-standard Status`;
  }
}

/**
 * Determines the communication type based on entry characteristics
 * @param {Object} entry - HAR file entry
 * @returns {string} Communication type (e.g., "WS", "Doc", "CSS", "JS", etc.)
 */
export function getCommunicationType(entry) {
  if (entry?._webSocketMessages) {
    return "WS";
  }

  const rawUrl = entry?.request?.url || "";
  const lowerUrl = rawUrl.toLowerCase();

  if (rawUrl && (rawUrl.endsWith("/favicon.ico") || lowerUrl.includes("favicon.ico"))) {
    return "Other";
  }

  const contentType = entry?.response?.content?.mimeType || "";
  if (!contentType) {
    return "Other";
  }

  if (
    contentType.includes("image/svg+xml") ||
    contentType.includes("image/svg") ||
    lowerUrl.endsWith(".svg")
  ) {
    return "Img";
  }

  if (
    contentType.includes("html") ||
    contentType.includes("xhtml") ||
    contentType.includes("xml")
  ) {
    return "Doc";
  }

  if (
    contentType.includes("manifest") ||
    contentType.includes("application/manifest+json") ||
    contentType.includes("text/cache-manifest")
  ) {
    return "Manifest";
  }

  if (contentType.includes("json")) {
    return "Fetch/XHR";
  }

  if (contentType.includes("css") || contentType.includes("style")) {
    return "CSS";
  }

  if (
    contentType.includes("javascript") ||
    contentType.includes("application/ecmascript") ||
    contentType.includes("module") ||
    lowerUrl.endsWith(".js") ||
    lowerUrl.endsWith(".mjs")
  ) {
    return "JS";
  }

  if (contentType.includes("font") || /\.(ttf|otf|woff|woff2|eot)$/.test(lowerUrl)) {
    return "Font";
  }

  if (
    contentType.includes("audio") ||
    contentType.includes("video") ||
    contentType.includes("application/ogg") ||
    contentType.includes("application/x-mpegURL") ||
    contentType.includes("application/vnd.apple.mpegURL") ||
    /\.(mp3|mp4|wav|ogg|m4a|m4v|webm|oga|ogv)$/.test(lowerUrl)
  ) {
    return "Media";
  }

  if (contentType.includes("wasm") || lowerUrl.endsWith(".wasm")) {
    return "Wasm";
  }

  if (contentType.includes("image")) {
    return "Img";
  }

  return "Other";
}

/**
 * Extracts the top-level domain from a full domain
 * @param {string} domain - Full domain name
 * @returns {string} Top-level domain
 */
export function getTopDomain(domain) {
  if (!domain) return "";
  const parts = domain.split(".");
  if (parts.length > 2) {
    return parts.slice(-2).join(".");
  }
  return domain;
}

/**
 * Aggregates data by counting occurrences of a specific key
 * @param {Array} entries - Array of entries to aggregate
 * @param {string} key - Key to aggregate by
 * @returns {Array<{name: string, value: number}>} Aggregated data
 */
export function aggregateData(entries, key) {
  const aggregatedData = entries.reduce((acc, entry) => {
    const value = String(entry[key] ?? "");
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});

  return Object.entries(aggregatedData).map(([name, value]) => ({
    name,
    value,
  }));
}

/**
 * Copies the value of a textarea element to clipboard
 * @param {string} elemId - ID of the textarea element
 */
export function copyTextarea(elemId) {
  const element = document.getElementById(elemId);
  if (element && element.value) {
    navigator.clipboard.writeText(element.value);
  }
}

/**
 * Formats a GMT date string to UTC format
 * @param {string} gmtDateString - GMT date string
 * @returns {string} UTC formatted date string
 */
export function formatGMTtoUTC(gmtDateString) {
  if (!gmtDateString) return "";

  try {
    const date = new Date(gmtDateString);
    if (isNaN(date.getTime())) return "";

    return date.toISOString().slice(0, -5).replace("T", " ");
  } catch {
    return "";
  }
}

/**
 * Formats a GMT date string to local time with timezone info
 * @param {string} gmtDateString - GMT date string
 * @returns {string} Local time string with timezone
 */
export function formatToLocalTime(gmtDateString) {
  if (!gmtDateString) return "";

  try {
    const date = new Date(gmtDateString);
    if (isNaN(date.getTime())) return "";

    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const offset = date.getTimezoneOffset();
    const offsetHours = Math.abs(Math.floor(offset / 60))
      .toString()
      .padStart(2, "0");
    const offsetMinutes = Math.abs(offset % 60)
      .toString()
      .padStart(2, "0");
    const offsetSign = offset <= 0 ? "+" : "-";
    const offsetString = `${offsetSign}${offsetHours}${offsetMinutes}`;

    return `${date.toLocaleString()} (${timeZone}, UTC${offsetString})`;
  } catch {
    return "";
  }
}

/**
 * Formats POST data values for display
 * @param {*} value - Value to format
 * @returns {string} Formatted value string
 */
export function formatPostDataValue(value) {
  if (value === null || value === undefined) {
    return "[null]";
  }

  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
    return "[Binary Data]";
  }

  if (typeof value === "object") {
    try {
      const serialized = JSON.stringify(value, null, 2);
      if (serialized.length > 1000) {
        return "[Complex Object]";
      }
      return serialized;
    } catch {
      return "[Complex Object]";
    }
  }

  if (typeof value === "string") {
    try {
      const decoded = decodeURIComponent(value);
      if (decoded !== value && /^[\x20-\x7E\s]+$/.test(decoded)) {
        return decoded;
      }
    } catch {
      // keep original
    }

    if (value.length > 500) {
      return value.substring(0, 500) + "... [Text Truncated]";
    }
    return value;
  }

  return String(value);
}

/**
 * Normalizes POST data for display without duplicating parsed parameters
 * @param {Object} postData - POST data object
 * @returns {Array<{name: string, value: string}>} Normalized data array
 */
export function normalizePostData(postData) {
  if (!postData) return [];

  const result = [];

  if (postData.mimeType) {
    result.push({
      name: "Content-Type",
      value: postData.mimeType,
    });
  }

  const hasParams = Array.isArray(postData.params) && postData.params.length > 0;

  if (hasParams) {
    for (const param of postData.params) {
      result.push({
        name: param.name ?? "",
        value: formatPostDataValue(param.value),
      });
    }
  } else if (postData.text) {
    try {
      if (postData.mimeType?.includes("application/x-www-form-urlencoded")) {
        const params = new URLSearchParams(postData.text);
        for (const [key, value] of params) {
          result.push({
            name: key,
            value: formatPostDataValue(value),
          });
        }
      } else {
        result.push({
          name: "Raw Data",
          value: formatPostDataValue(postData.text),
        });
      }
    } catch {
      result.push({
        name: "Raw Data",
        value: formatPostDataValue(postData.text),
      });
    }
  }

  return result;
}

const BINARY_MIME_PREFIXES = [
  "application/octet-stream",
  "application/x-protobuf",
  "application/x-msgpack",
  "application/zip",
  "application/x-gzip",
  "application/pdf",
  "image/",
  "audio/",
  "video/",
  "application/x-binary",
];

function detectBinaryFormat(data) {
  if (typeof data !== "string" || data.length === 0) return null;
  if (data.startsWith("\x1F\x8B")) return "gzip";
  if (data.startsWith("PK\x03\x04")) return "zip";
  if (data.startsWith("%PDF")) return "pdf";
  if (data.startsWith("\x89PNG")) return "png";
  if (data.startsWith("\xFF\xD8\xFF")) return "jpeg";
  if (data.startsWith("GIF87a") || data.startsWith("GIF89a")) return "gif";
  if (data.startsWith("\xCE\xB2\xCF\x81")) return "brotli";
  if (data.startsWith("\x28\xB5\x2F\xFD")) return "zstd";
  if (data.startsWith("\x5D\x00\x00")) return "lzma";
  if (/[\x00-\x1F]/.test(data) && !/[\x20-\x7E]/.test(data)) return "protobuf";
  return null;
}

function safeDecodeURIComponent(str) {
  if (typeof str !== "string") return str ?? "";
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

/**
 * Parses POST data into a clean normalized structure (without diagram-specific escaping)
 * @param {Object} postData - Raw HAR request.postData object
 * @returns {Object|null} Parsed POST data or null
 */
export function parsePostData(postData) {
  if (!postData) {
    return null;
  }

  const mimeType = postData.mimeType ? postData.mimeType.split(";")[0].trim() : "";

  try {
    const isBinaryMimeType = BINARY_MIME_PREFIXES.some((type) =>
      mimeType.startsWith(type)
    );
    const binaryFormat = postData.text ? detectBinaryFormat(postData.text) : null;

    if (binaryFormat || isBinaryMimeType) {
      return {
        mimeType,
        text: binaryFormat ? `[${binaryFormat.toUpperCase()} Data]` : "[Binary Data]",
        format: binaryFormat || "unknown",
        isBinary: true,
      };
    }

    if (mimeType === "application/x-www-form-urlencoded") {
      const rawParams = Array.isArray(postData.params) ? postData.params : null;
      return {
        mimeType,
        text: postData.text ? safeDecodeURIComponent(postData.text) : "",
        params: rawParams
          ? rawParams.map((param) => ({
              name: safeDecodeURIComponent(param?.name ?? ""),
              value: safeDecodeURIComponent(param?.value ?? ""),
            }))
          : undefined,
      };
    }

    if (mimeType === "text/plain") {
      return {
        mimeType,
        text: safeDecodeURIComponent(postData.text ?? ""),
      };
    }

    if (mimeType === "application/json") {
      const rawText = postData.text ?? "";
      const decodedText = safeDecodeURIComponent(rawText);
      try {
        const jsonData = JSON.parse(decodedText);
        if (jsonData && typeof jsonData === "object" && !Array.isArray(jsonData)) {
          return {
            mimeType,
            text: decodedText,
            params: Object.entries(jsonData).map(([name, value]) => ({
              name: safeDecodeURIComponent(name),
              value: typeof value === "object" ? JSON.stringify(value) : String(value ?? ""),
            })),
          };
        }
        return {
          mimeType,
          text: decodedText,
        };
      } catch {
        return {
          mimeType,
          text: rawText,
          error: true,
        };
      }
    }

    if (Array.isArray(postData.params) && postData.params.length > 0) {
      return {
        mimeType,
        params: postData.params.map((p) => ({
          name: p?.name ?? "",
          value: p?.value ?? "",
        })),
      };
    }

    if (!mimeType) {
      return postData.text ? { mimeType: "", text: String(postData.text) } : null;
    }

    return {
      mimeType,
      text: postData.text ? String(postData.text) : "[Unsupported Data Type]",
      isUnsupported: !postData.text,
    };
  } catch (e) {
    console.error("Error in parsePostData:", e);
    return {
      mimeType,
      text: "[Parse Error]",
      error: true,
    };
  }
}

/**
 * Returns a stable unique identifier for an entry.
 * Prefers uniqueEntryId when available; falls back to composite key for raw test mocks.
 * @param {Object} entry - HAR entry
 * @returns {string} Unique entry identifier
 */
export function getEntryId(entry) {
  if (!entry) return "";
  if (entry.uniqueEntryId !== undefined && entry.uniqueEntryId !== null) {
    return String(entry.uniqueEntryId);
  }
  return [
    entry.pageref || "no-page",
    entry.url || "",
    entry.timestamp || "",
    entry.startedDateTime || "",
  ].join("|");
}

/**
 * Checks whether a header value is a primitive displayable value
 * @param {*} value
 * @returns {boolean}
 */
export function isDisplayableValue(value) {
  return (
    value !== null &&
    value !== undefined &&
    typeof value !== "object" &&
    !ArrayBuffer.isView(value)
  );
}

/**
 * Safely formats a header value to string without debug logging
 * @param {*} value
 * @returns {string}
 */
export function formatHeaderValue(value) {
  if (!isDisplayableValue(value)) {
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
      return "[Binary Data]";
    }
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        return "[Complex Object]";
      }
    }
    return "[Unknown Data Type]";
  }
  return String(value);
}

/**
 * Normalizes headers into an array of {name, value} objects excluding Cookie/Set-Cookie
 * @param {Array|Object} headers
 * @returns {Array<{name: string, value: string}>}
 */
export function normalizeHeaders(headers) {
  if (!headers) return [];
  if (Array.isArray(headers)) {
    return headers.filter((header) => {
      const headerName = header?.name?.toLowerCase();
      return headerName && headerName !== "cookie" && headerName !== "set-cookie";
    });
  }
  if (typeof headers === "object") {
    return Object.entries(headers)
      .filter(([name]) => {
        const headerName = name.toLowerCase();
        return headerName !== "cookie" && headerName !== "set-cookie";
      })
      .map(([name, value]) => ({
        name,
        value: formatHeaderValue(value),
      }));
  }
  return [];
}

const TIMING_PHASES = [
  "blocked",
  "dns",
  "connect",
  "ssl",
  "send",
  "wait",
  "receive",
];

/**
 * Calculates timing bar width percentage (0..100)
 * @param {number} timing - Phase timing in ms
 * @param {number} totalTime - Total entry time in ms
 * @returns {number}
 */
export function calculateTimingBarWidth(timing, totalTime) {
  if (!timing || timing < 0 || !totalTime || totalTime <= 0) return 0;
  return Math.min((timing / totalTime) * 100, 100);
}

/**
 * Calculates timing bar start offset percentage (0..100)
 * @param {Object} timings - Timings object
 * @param {string} phase - Target phase name
 * @param {number} totalTime - Total entry time in ms
 * @returns {number}
 */
export function calculateTimingBarLeft(timings, phase, totalTime) {
  if (!timings || !totalTime || totalTime <= 0) return 0;
  const phaseIndex = TIMING_PHASES.indexOf(phase);
  if (phaseIndex <= 0) return 0;

  let left = 0;
  for (let i = 0; i < phaseIndex; i++) {
    const val = timings[TIMING_PHASES[i]];
    if (val >= 0) {
      left += val;
    }
  }

  return Math.min((left / totalTime) * 100, 100);
}
