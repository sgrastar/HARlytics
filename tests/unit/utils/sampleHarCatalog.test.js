import { describe, it, expect } from "vitest";
import {
  SAMPLE_HAR_CONTEXT_KEY,
  SAMPLE_HAR_FILES,
  isCloudEditionLocation,
} from "$lib/sampleHarCatalog";

describe("sampleHarCatalog", () => {
  it("exports a unique symbol context key", () => {
    expect(typeof SAMPLE_HAR_CONTEXT_KEY).toBe("symbol");
    expect(SAMPLE_HAR_CONTEXT_KEY.description).toBe("harlytics-sample-har");
  });

  it("detects Cloud Edition (http/https) vs browser extension or non-web protocols", () => {
    expect(isCloudEditionLocation({ protocol: "https:" })).toBe(true);
    expect(isCloudEditionLocation({ protocol: "http:" })).toBe(true);
    expect(isCloudEditionLocation({ protocol: "chrome-extension:" })).toBe(false);
    expect(isCloudEditionLocation({ protocol: "extension:" })).toBe(false);
    expect(isCloudEditionLocation({ protocol: "moz-extension:" })).toBe(false);
    expect(isCloudEditionLocation({ protocol: "file:" })).toBe(false);
    expect(isCloudEditionLocation({})).toBe(false);
    expect(isCloudEditionLocation(null)).toBe(false);
    expect(isCloudEditionLocation(undefined)).toBe(false);
  });

  it("defines 4 complete diagnostic sample HAR entries", () => {
    expect(SAMPLE_HAR_FILES).toHaveLength(4);
    const ids = SAMPLE_HAR_FILES.map((s) => s.id);
    expect(ids).toEqual([
      "full-showcase",
      "cookie-heavy",
      "cdn-origin-mix",
      "auth-lifecycle",
    ]);
    for (const sample of SAMPLE_HAR_FILES) {
      expect(sample.label.length).toBeGreaterThan(0);
      expect(sample.filename).toMatch(/^sample-.*\.har$/);
      expect(sample.url).toBe(`samples/${sample.filename}`);
      expect(sample.description.length).toBeGreaterThan(10);
    }
  });
});
