/**
 * Cloud Edition Sample HAR Catalog
 *
 * Defines built-in diagnostic HAR samples displayed in the top header
 * when running on Web / Cloud Edition (https://cloud.harlytics.com/).
 */

export const SAMPLE_HAR_CONTEXT_KEY = Symbol("harlytics-sample-har");

/**
 * Determines whether the current runtime environment is Cloud/Web Edition
 * rather than a packaged browser extension (Chrome / Edge / Firefox / Safari).
 *
 * @param {Location | { protocol?: string } | undefined | null} loc
 * @returns {boolean}
 */
export function isCloudEditionLocation(loc) {
  const protocol = loc?.protocol || "";
  return protocol === "http:" || protocol === "https:";
}

/**
 * @typedef {Object} SampleHarDefinition
 * @property {string} id
 * @property {string} label
 * @property {string} filename
 * @property {string} url
 * @property {string} description
 */

/** @type {SampleHarDefinition[]} */
export const SAMPLE_HAR_FILES = [
  {
    id: "full-showcase",
    label: "All-in-One",
    filename: "sample-full-showcase.har",
    url: "samples/sample-full-showcase.har",
    description:
      "All HAR features: 3 pages, HTTP/1.1–h3, REST/GraphQL POST, Auth, Cookies, CDN, 429/503 errors & 1.8MB image bottleneck",
  },
  {
    id: "cookie-heavy",
    label: "Cookie Audit",
    filename: "sample-cookie-heavy.har",
    url: "samples/sample-cookie-heavy.har",
    description:
      "14 cookies across 5 domains: JWT & JSON decoding, value rotation/clearing, missing Secure/HttpOnly & SameSite issues",
  },
  {
    id: "cdn-origin-mix",
    label: "CDN vs Origin",
    filename: "sample-cdn-origin-mix.har",
    url: "samples/sample-cdn-origin-mix.har",
    description:
      "CloudFront, Cloudflare, Fastly & Varnish vs Origin: HIT/MISS/STALE/304, uncached large bundles & origin TTFB bottlenecks",
  },
  {
    id: "auth-lifecycle",
    label: "Auth Flow",
    filename: "sample-auth-lifecycle.har",
    url: "samples/sample-auth-lifecycle.har",
    description:
      "Login → MFA → My Page → 401 JWT Refresh → Logout: failed login, token rotation, cookie cleanup & post-logout 401 poll",
  },
];
