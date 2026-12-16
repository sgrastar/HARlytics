import { render, fireEvent } from "@testing-library/svelte";
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { processHarData } from "$lib/harProcessor";
import EntryCacheTable from "$lib/components/EntryCacheTable.svelte";
import EntryDetailTable from "$lib/components/EntryDetailTable.svelte";
import VirtualListHarness from "./VirtualListHarness.svelte";

const cdnHarRaw = fs.readFileSync(
  path.resolve(process.cwd(), "static/samples/sample-cdn-origin-mix.har"),
  "utf-8"
);
const cdnDataset = processHarData(JSON.parse(cdnHarRaw));

describe("VirtualEntryList", () => {
  it("renders empty state safely when items array is empty", () => {
    const { container } = render(VirtualListHarness, { items: [] });
    expect(container.querySelectorAll(".virtual-list-item")).toHaveLength(0);
  });

  it("virtualizes large lists with variable item heights and updates window on scroll", async () => {
    const items = Array.from({ length: 150 }, (_, i) => ({
      id: `item-${i}`,
      label: `Row #${i}`,
      tall: i === 2,
    }));

    const { container, queryByTestId } = render(VirtualListHarness, {
      items,
      height: 150,
      defaultItemSize: 30,
      overscan: 2,
      getItemSize: (item) => (item.tall ? 90 : 30),
    });

    // Total height = 149 * 30 + 90 = 4560px
    const inner = container.querySelector(".virtual-list-inner");
    expect(inner.getAttribute("style")).toContain("height: 4560px");

    // Initially renders top rows only (not row 100)
    expect(queryByTestId("vrow-item-0")).toBeTruthy();
    expect(queryByTestId("vrow-item-100")).toBeNull();

    // Scroll down to offset 3060px (~item 100)
    const wrapper = container.querySelector(".virtual-list-wrapper");
    Object.defineProperty(wrapper, "scrollTop", {
      configurable: true,
      value: 3060,
    });
    await fireEvent.scroll(wrapper);

    expect(queryByTestId("vrow-item-0")).toBeNull();
    expect(queryByTestId("vrow-item-100")).toBeTruthy();
  });
});

describe("EntryCacheTable", () => {
  it("renders empty message when no entries are provided", () => {
    const { container } = render(EntryCacheTable, {
      entries: [],
      pages: [],
      logFilename: "empty.har",
    });
    expect(container.textContent).toContain("No data to display.");
  });

  it("switches between Cache Status, CDN Delivery Status, and Resource Validation modes, Page View, row expansion, and CSV export", async () => {
    const createUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:cache-csv");
    const revokeUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const { container, getByText } = render(EntryCacheTable, {
      entries: cdnDataset.entries,
      pages: cdnDataset.pages,
      logFilename: "sample-cdn-origin-mix.har",
    });

    // Default mode: Cache Status
    expect(container.textContent).toContain("CDNFresh");
    expect(container.textContent).toContain("BrowserFresh");
    expect(container.textContent).toContain("Cloudflare");
    expect(container.textContent).toContain("CloudFront");

    // Switch Display Mode -> CDN Delivery Status
    const cdnDeliveryRadio = container.querySelector(
      'input[value="CDNDeliveryStatus"]'
    );
    await fireEvent.click(cdnDeliveryRadio);
    expect(container.textContent).toContain("Protocol");
    expect(container.textContent).toContain("CDNCacheStatus");
    expect(container.textContent).toContain("NRT57-P2");

    // Switch Display Mode -> Resource Validation
    const validationRadio = container.querySelector(
      'input[value="resourceValidation"]'
    );
    await fireEvent.click(validationRadio);
    expect(container.textContent).toContain("ETag");
    expect(container.textContent).toContain("Last-Modified");

    // Switch to Page View
    const pageViewRadio = container.querySelector('input[value="page"]');
    await fireEvent.click(pageViewRadio);
    expect(container.textContent).toContain("MediaHub Stream Portal");

    // Expand and collapse a row
    const firstRow = container.querySelector(".entry-row");
    await fireEvent.click(firstRow);
    expect(firstRow.classList.contains("selected")).toBe(true);
    await fireEvent.keyDown(firstRow, { key: "Enter" });
    expect(firstRow.classList.contains("selected")).toBe(false);

    // Export CSV
    const exportBtn = getByText("Export Data to CSV");
    await fireEvent.click(exportBtn);
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    clickSpy.mockRestore();
  });
});

describe("EntryDetailTable Page View, Virtualization (>100 entries) & CSV Export", () => {
  it("supports Page View, CSV export, and virtualized rendering for >100 entries", async () => {
    const createUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:detail-csv");
    const revokeUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    // Build 110 entries to exercise VirtualEntryList branch inside EntryDetailTable
    const largeEntries = Array.from({ length: 110 }, (_, idx) => ({
      ...cdnDataset.entries[idx % cdnDataset.entries.length],
      uniqueEntryId: `large-${idx}`,
      sequenceNumber: idx + 1,
    }));

    const { container, getByText } = render(EntryDetailTable, {
      entries: largeEntries,
      pages: cdnDataset.pages,
      logFilename: "large.har",
      hasPriority: true,
    });

    expect(container.querySelector(".virtual-list-wrapper")).toBeTruthy();

    // Switch to Page View (also >100 entries in page_cdn_1)
    const pageViewRadio = container.querySelector('input[value="page"]');
    await fireEvent.click(pageViewRadio);
    expect(container.textContent).toContain("MediaHub Stream Portal");
    expect(container.querySelector(".virtual-list-wrapper")).toBeTruthy();

    // Export CSV
    await fireEvent.click(getByText("Export Data to CSV"));
    expect(createUrlSpy).toHaveBeenCalledTimes(1);

    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    clickSpy.mockRestore();
  });
});
