import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/svelte";
import Page from "../../../src/routes/+page.svelte";
import CookieTab from "../../../src/lib/components/CookieTab.svelte";
import { processHarData } from "../../../src/lib/harProcessor";

describe("CookieTab dual-view (Inspector & Matrix)", () => {
  const sampleHar = {
    log: {
      version: "1.2",
      creator: { name: "Test", version: "1.0" },
      pages: [],
      entries: [
        {
          startedDateTime: "2026-01-01T00:00:00.000Z",
          time: 100,
          request: {
            method: "GET",
            url: "https://example.com/login",
            httpVersion: "HTTP/2.0",
            headers: [{ name: "Cookie", value: "session_id=abc123; theme=dark%20mode" }],
            queryString: [],
            cookies: [], // Empty array to verify header fallback works end-to-end
            headersSize: -1,
            bodySize: 0,
          },
          response: {
            status: 200,
            statusText: "OK",
            httpVersion: "HTTP/2.0",
            headers: [
              {
                name: "Set-Cookie",
                value: "session_id=xyz789; Path=/; HttpOnly; Secure; SameSite=Lax",
              },
            ],
            cookies: [],
            content: { size: 120, mimeType: "text/html" },
            redirectURL: "",
            headersSize: -1,
            bodySize: 120,
          },
          cache: {},
          timings: { send: 1, wait: 50, receive: 49 },
        },
        {
          startedDateTime: "2026-01-01T00:00:01.000Z",
          time: 30,
          request: {
            method: "GET",
            url: "https://cdn.example.com/app.js",
            httpVersion: "HTTP/2.0",
            headers: [],
            queryString: [],
            cookies: [],
          },
          response: {
            status: 200,
            statusText: "OK",
            httpVersion: "HTTP/2.0",
            headers: [],
            cookies: [],
            content: { size: 500, mimeType: "application/javascript" },
          },
          cache: {},
          timings: { send: 1, wait: 10, receive: 19 },
        },
      ],
    },
  };

  it("renders View A (Cookie Inspector) by default with full cookie value and attributes", async () => {
    const processed = processHarData(sampleHar);
    const { getByTestId, container, getByText } = render(CookieTab, {
      props: {
        filteredEntries: processed.entries,
        logFilename: "test.har",
        hasSelectedTypes: true,
      },
    });

    expect(getByTestId("cookie-inspector-view")).toBeTruthy();
    expect(getByTestId("inspector-cookie-value").textContent).toContain("xyz789");
    expect(container.textContent).toContain("HttpOnly: ON");
    expect(container.textContent).toContain("SameSite=Lax");

    // Clicking V1 badge highlights matching timeline rows and displays origin communication numbers
    const v1Badge = getByTestId("cookie-variant-badge-0");
    expect(v1Badge.textContent).toContain("V1");
    expect(v1Badge.textContent).toContain("Req #1");
    await fireEvent.click(v1Badge);
    expect(getByTestId("inspector-cookie-value").textContent).toContain("abc123");
    expect(getByTestId("active-variant-origin-banner").textContent).toContain("Sent: #1");
    const highlightedRows = container.querySelectorAll('tr[data-variant-highlighted="true"]');
    expect(highlightedRows.length).toBe(1);

    // Select second cookie (`theme`) and verify URL decode option appears
    await fireEvent.click(getByText("theme"));
    expect(getByTestId("inspector-cookie-value").textContent).toContain("dark%20mode");
  });

  it("switches to View B (Request × Cookie Matrix) and supports cell value inspection", async () => {
    const processed = processHarData(sampleHar);
    const { getByTestId, container } = render(CookieTab, {
      props: {
        filteredEntries: processed.entries,
        logFilename: "test.har",
        hasSelectedTypes: true,
      },
    });

    await fireEvent.click(getByTestId("cookie-subtab-matrix"));
    expect(getByTestId("cookie-matrix-view")).toBeTruthy();
    expect(container.querySelector("#analyzeCookieDisplay")).toBeTruthy();
    expect(container.textContent).toContain("abc123");
    expect(container.textContent).toContain("xyz789");

    // Click a non-empty cell to open the cell value inspector bar
    const cells = Array.from(container.querySelectorAll("#analyzeCookieDisplay tbody td"));
    const resCell = cells.find((td) => td.textContent.includes("xyz789"));
    expect(resCell).toBeTruthy();
    await fireEvent.click(resCell);
    expect(getByTestId("matrix-cell-inspector").textContent).toContain("xyz789");
  });

  it("switches to Cookie tab when clicked in Page", async () => {
    const { container, getByRole } = render(Page);
    const cookieTabBtn = getByRole("tab", { name: /Cookie/i });
    await fireEvent.click(cookieTabBtn);
    expect(container.querySelector("#analyzeCookieDisplay")).toBeTruthy();
  });
});
