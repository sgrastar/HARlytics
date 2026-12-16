import { render, fireEvent, waitFor } from "@testing-library/svelte";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { validateHar } from "$lib/harValidator";
import { processHarData, computeEntryStats } from "$lib/harProcessor";
import { aggregateCookieCatalog, inspectStructuredCookieValue } from "$lib/cookieUtils";
import {
  SAMPLE_HAR_FILES,
  isCloudEditionLocation,
} from "$lib/sampleHarCatalog";
import SampleSwitcherHarness from "./SampleSwitcherHarness.svelte";

const STATIC_DIR = path.resolve(process.cwd(), "static");

function readStaticSample(sample) {
  const filePath = path.join(STATIC_DIR, sample.url);
  return fs.readFileSync(filePath, "utf-8");
}

describe("Cloud Edition Sample HAR Catalog & Diagnostic Files", () => {
  it("detects Cloud Edition vs Browser Extension protocols accurately", () => {
    expect(isCloudEditionLocation({ protocol: "https:" })).toBe(true);
    expect(isCloudEditionLocation({ protocol: "http:" })).toBe(true);
    expect(isCloudEditionLocation({ protocol: "chrome-extension:" })).toBe(false);
    expect(isCloudEditionLocation({ protocol: "extension:" })).toBe(false);
    expect(isCloudEditionLocation({ protocol: "moz-extension:" })).toBe(false);
    expect(isCloudEditionLocation({ protocol: "file:" })).toBe(false);
    expect(isCloudEditionLocation(null)).toBe(false);
  });

  it("validates all 4 built-in sample HAR files without schema errors", () => {
    expect(SAMPLE_HAR_FILES).toHaveLength(4);

    for (const sample of SAMPLE_HAR_FILES) {
      const raw = readStaticSample(sample);
      const validation = validateHar(raw);
      expect(validation.isValid, `${sample.filename} should be valid`).toBe(true);
      expect(validation.errors).toHaveLength(0);

      const processed = processHarData(validation.parsedHar);
      expect(processed.entries.length).toBeGreaterThanOrEqual(10);
      expect(processed.metadata.logComment).toContain("[Sample:");
    }
  });

  it("verifies diagnostic features across each of the 4 sample patterns", () => {
    // 1. Full Showcase: all HAR elements + 4xx/5xx + multi-page
    const fullShowcase = processHarData(
      JSON.parse(readStaticSample(SAMPLE_HAR_FILES[0]))
    );
    const fullStats = computeEntryStats(fullShowcase.entries);
    expect(fullShowcase.pages).toHaveLength(3);
    expect(fullStats.hasInitiatorInfo).toBe(true);
    expect(fullStats.hasHeaderAuthData).toBe(true);
    expect(fullStats.hasCookieData).toBe(true);
    expect(fullStats.hasPostData).toBe(true);
    expect(fullStats.hasPriority).toBe(true);
    expect(fullStats.statusCounts["4xx"]).toBeGreaterThan(0);
    expect(fullStats.statusCounts["5xx"]).toBeGreaterThan(0);

    // 2. Cookie Heavy: 12+ cookies, JWT/JSON decode, rotation, deletion, security flag pitfalls
    const cookieHeavy = processHarData(
      JSON.parse(readStaticSample(SAMPLE_HAR_FILES[1]))
    );
    const cookieCatalog = aggregateCookieCatalog(cookieHeavy.entries);
    expect(cookieCatalog.cookies.length).toBeGreaterThanOrEqual(12);

    const jwtCookie = cookieCatalog.cookies.find((c) => c.name === "id_token_jwt");
    expect(jwtCookie).toBeTruthy();
    expect(jwtCookie.hasValueChanged).toBe(true);
    expect(inspectStructuredCookieValue(jwtCookie.latestValue)?.kind).toBe("jwt");

    const insecureSid = cookieCatalog.cookies.find(
      (c) => c.name === "legacy_auth_sid"
    );
    expect(insecureSid).toBeTruthy();
    expect(insecureSid.wasDeleted).toBe(true);
    const firstSetEvent = insecureSid.events.find((e) => e.hasRes);
    expect(firstSetEvent.resCookie.httpOnly).toBe(false);
    expect(firstSetEvent.resCookie.secure).toBe(false);

    // 3. CDN vs Origin Mix: Cloudflare, CloudFront, Fastly, Varnish, Disk Cache & Origin bottlenecks
    const cdnMix = processHarData(
      JSON.parse(readStaticSample(SAMPLE_HAR_FILES[2]))
    );
    const providers = new Set(cdnMix.entries.map((e) => e.cdnProvider));
    expect(providers.has("Cloudflare")).toBe(true);
    expect(providers.has("CloudFront")).toBe(true);
    expect(providers.has("Fastly")).toBe(true);
    expect(providers.has("Varnish")).toBe(true);
    expect(cdnMix.entries.some((e) => e.isFromCDN)).toBe(true);
    expect(cdnMix.entries.some((e) => e.isFromDiskCache)).toBe(true);
    expect(
      cdnMix.entries.some((e) => e.isFromOrigin && e.timings.wait > 600)
    ).toBe(true);

    // 4. Auth Lifecycle: Login -> MFA -> My Page -> 401 Token Refresh -> Logout
    const authFlow = processHarData(
      JSON.parse(readStaticSample(SAMPLE_HAR_FILES[3]))
    );
    expect(authFlow.pages).toHaveLength(3);
    expect(authFlow.entries.some((e) => e.path === "/v1/login" && e.status === 401)).toBe(true);
    expect(authFlow.entries.some((e) => e.path === "/v1/mfa/verify" && e.status === 302)).toBe(true);
    expect(authFlow.entries.some((e) => e.path === "/v1/token/refresh" && e.status === 200)).toBe(true);
    expect(authFlow.entries.some((e) => e.path === "/v1/logout" && e.status === 204)).toBe(true);
  });
});

describe("Header Sample Switcher UI & Integration", () => {
  const originalLocation = window.location;

  beforeEach(() => {
    global.fetch = vi.fn((url) => {
      if (String(url).includes("licenses.txt")) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve("MIT License"),
        });
      }
      const match = SAMPLE_HAR_FILES.find((s) => s.url === url);
      if (match) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: () => Promise.resolve(readStaticSample(match)),
        });
      }
      return Promise.resolve({
        ok: false,
        status: 404,
        statusText: "Not Found",
        text: () => Promise.resolve(""),
      });
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
  });

  it("hides sample buttons when running inside Chrome/Edge extension protocol", () => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        protocol: "chrome-extension:",
        search: "",
      },
    });

    const { queryByTestId } = render(SampleSwitcherHarness);
    expect(queryByTestId("sample-har-toolbar")).toBeNull();
    expect(queryByTestId("cloud-edition-badge")).toBeNull();
  });

  it("loads a sample HAR on click and clears previous sample & filters when switching to another sample", async () => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        protocol: "https:",
        hostname: "cloud.harlytics.com",
        search: "",
      },
    });

    const { getByTestId, container } = render(SampleSwitcherHarness);

    const toolbar = await waitFor(() => getByTestId("sample-har-toolbar"));
    expect(toolbar).toBeTruthy();

    const fullBtn = getByTestId("sample-har-btn-full-showcase");
    const authBtn = getByTestId("sample-har-btn-auth-lifecycle");

    // Click Sample 1 (All-in-One)
    await fireEvent.click(fullBtn);

    await waitFor(() => {
      expect(getByTestId("loaded-har-filename").textContent).toContain(
        "sample-full-showcase.har"
      );
    });
    expect(fullBtn.getAttribute("aria-pressed")).toBe("true");
    expect(authBtn.getAttribute("aria-pressed")).toBe("false");
    expect(container.textContent).toContain("shop.example.com");

    // Apply a URL filter and toggle a Method filter while viewing Sample 1
    const urlInput = container.querySelector("#urlFilter");
    urlInput.value = "inventory-lock";
    urlInput.dispatchEvent(new Event("input", { bubbles: true }));
    urlInput.dispatchEvent(new Event("change", { bubbles: true }));
    expect(urlInput.value).toBe("inventory-lock");

    const methodFilter = getByTestId("method-filter");
    await fireEvent.mouseEnter(methodFilter);
    const allMethodsToggle = methodFilter.querySelector('input[type="checkbox"]');
    await fireEvent.click(allMethodsToggle);
    expect(methodFilter.querySelector("button").classList).toContain("bg-primary-700");

    // Switch to Sample 4 (Auth Flow): should clear Sample 1, reset URL & Method filters, and load Sample 4
    await fireEvent.click(authBtn);

    await waitFor(() => {
      expect(getByTestId("loaded-har-filename").textContent).toContain(
        "sample-auth-lifecycle.har"
      );
    });
    expect(fullBtn.getAttribute("aria-pressed")).toBe("false");
    expect(authBtn.getAttribute("aria-pressed")).toBe("true");
    expect(urlInput.value).toBe("");
    expect(methodFilter.querySelector("button").classList).toContain("bg-white");
    expect(container.textContent).not.toContain("shop.example.com");
    expect(container.textContent).toContain("auth.service.example");
  });
});
