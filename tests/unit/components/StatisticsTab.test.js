import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/svelte";
import StatisticsTab from "../../../src/lib/components/StatisticsTab.svelte";
import { computeStatisticsSummary } from "../../../src/lib/chartUtils";
import { processHarData } from "../../../src/lib/harProcessor";

describe("StatisticsTab and computeStatisticsSummary", () => {
  const sampleHar = {
    log: {
      version: "1.2",
      creator: { name: "Test", version: "1.0" },
      pages: [],
      entries: [
        {
          startedDateTime: "2026-12-16T06:00:00.000Z",
          time: 120,
          request: {
            method: "GET",
            url: "https://app.example.com/index.html",
            httpVersion: "HTTP/2.0",
            headers: [],
            queryString: [],
            cookies: [],
          },
          response: {
            status: 200,
            httpVersion: "HTTP/2.0",
            headers: [{ name: "Cache-Control", value: "no-store" }],
            cookies: [],
            content: { size: 15000, mimeType: "text/html" },
          },
          timings: { dns: 10, connect: 25, ssl: 15, send: 2, wait: 68, receive: 15 },
        },
        {
          startedDateTime: "2026-12-16T06:00:00.200Z",
          time: 35,
          request: {
            method: "GET",
            url: "https://cdn.example.com/bundle.js",
            httpVersion: "HTTP/2.0",
            headers: [],
            queryString: [],
            cookies: [],
          },
          response: {
            status: 200,
            httpVersion: "HTTP/2.0",
            headers: [
              { name: "Cache-Control", value: "public, max-age=86400" },
              { name: "Age", value: "1200" },
              { name: "X-Cache", value: "Hit from cloudfront" },
            ],
            cookies: [],
            content: { size: 95000, mimeType: "application/javascript" },
          },
          timings: { dns: 2, connect: 6, ssl: 4, send: 1, wait: 10, receive: 16 },
        },
        {
          startedDateTime: "2026-12-16T06:00:01.000Z",
          time: 850,
          request: {
            method: "POST",
            url: "https://api.example.com/v1/report",
            httpVersion: "HTTP/1.1",
            headers: [],
            queryString: [],
            cookies: [],
          },
          response: {
            status: 500,
            httpVersion: "HTTP/1.1",
            headers: [],
            cookies: [],
            content: { size: 512, mimeType: "application/json" },
          },
          timings: { dns: 5, connect: 15, ssl: 10, send: 5, wait: 815, receive: 10 },
        },
      ],
    },
  };

  it("computes accurate KPIs, percentiles, domain phases, and timeline bins", () => {
    const { entries } = processHarData(sampleHar);
    const summary = computeStatisticsSummary(entries);

    expect(summary).toBeTruthy();
    expect(summary.kpis.totalRequests).toBe(3);
    expect(summary.kpis.errorCount).toBe(1);
    expect(summary.kpis.status5xxCount).toBe(1);
    expect(summary.kpis.totalBytes).toBe(110512);
    expect(summary.kpis.medianTime).toBe(120);
    expect(summary.kpis.p95Time).toBeGreaterThan(700);
    expect(summary.kpis.maxTime).toBe(850);
    expect(summary.domains).toHaveLength(3);
    expect(summary.slowestEntries[0].path).toBe("/v1/report");
    expect(summary.largestEntries[0].path).toBe("/bundle.js");
  });

  it("renders all dashboard visuals and supports interactive metric toggles", async () => {
    const { entries } = processHarData(sampleHar);
    const { container, getByTestId, getByText } = render(StatisticsTab, {
      props: { filteredEntries: entries },
    });

    expect(getByTestId("stats-kpi-grid")).toBeTruthy();
    expect(container.textContent).toContain("Total Payload Volume");
    expect(container.textContent).toContain("Domain Performance Breakdown");
    expect(container.textContent).toContain("Response Time Histogram");
    expect(container.textContent).toContain("Traffic & Bandwidth Over Time");
    expect(container.textContent).toContain("Top Slowest Requests");
    expect(container.textContent).toContain("Top Largest Payloads");

    // Toggle donut metric from Request Count to Payload Size
    await fireEvent.click(getByTestId("donut-metric-bytes"));
    expect(container.textContent).toContain("Total Size");

    // Switch third donut to HTTP Protocol
    await fireEvent.click(getByText("HTTP Protocol"));
    expect(container.textContent).toContain("HTTP/2");
  });
});
