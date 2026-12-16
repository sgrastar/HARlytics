import { render, fireEvent, waitFor } from "@testing-library/svelte";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import mermaid from "mermaid";
import { processHarData } from "$lib/harProcessor";
import SequenceTab from "$lib/components/SequenceTab.svelte";
import CustomDarkMode from "$lib/components/CustomDarkMode.svelte";
import Page from "../../../src/routes/+page.svelte";

const authHarRaw = fs.readFileSync(
  path.resolve(process.cwd(), "static/samples/sample-auth-lifecycle.har"),
  "utf-8"
);
const authDataset = processHarData(JSON.parse(authHarRaw));

describe("SequenceTab", () => {
  it("generates Mermaid & PlantUML code, reacts to settings checkboxes, handles >250 entry limit, and surfaces render errors", async () => {
    const manyEntries = Array.from({ length: 255 }, (_, i) => ({
      ...authDataset.entries[i % authDataset.entries.length],
      uniqueEntryId: `seq-${i}`,
      sequenceNumber: i + 1,
    }));

    const { container, getByText } = render(SequenceTab, {
      filteredEntries: manyEntries,
      logFilename: "sample-auth-lifecycle.har",
      hasPriority: true,
    });

    // Safety truncation banner appears for >250 entries
    expect(container.textContent).toContain("Showing the first");
    expect(container.textContent).toContain("255");

    const mermaidTa = container.querySelector("#mermaidCodeTextarea");
    const plantTa = container.querySelector("#plantUMLCodeTextarea");
    expect(mermaidTa.value).toContain("sequenceDiagram");
    expect(plantTa.value).toContain("@startuml");

    // Toggle Auto-number & Notes checkboxes
    const checkboxes = Array.from(
      container.querySelectorAll('input[type="checkbox"]')
    );
    // First checkbox is "Add Auto-number"
    await fireEvent.click(checkboxes[0]);
    expect(mermaidTa.value).toContain("autonumber");

    // Click "Render All (255)"
    const renderAllBtn = getByText("Render All (255)");
    await fireEvent.click(renderAllBtn);
    expect(container.textContent).not.toContain("Showing the first");

    // Wait for debounced Mermaid render (150ms)
    await waitFor(
      () => {
        expect(container.querySelector("#graph").innerHTML).toContain("<svg>");
      },
      { timeout: 1000 }
    );

    // Simulate a Mermaid render failure on next update
    mermaid.render.mockRejectedValueOnce(new Error("Simulated syntax error"));
    await fireEvent.click(checkboxes[0]);
    await waitFor(
      () => {
        expect(container.textContent).toContain(
          "Failed to render sequence diagram."
        );
      },
      { timeout: 1000 }
    );
  });
});

describe("CustomDarkMode", () => {
  beforeEach(() => {
    document.documentElement.classList.remove("dark");
    localStorage.clear();
  });

  it("toggles dark class on documentElement and persists color-theme in localStorage", async () => {
    const onChangeSpy = vi.fn();
    const { getByLabelText } = render(CustomDarkMode, {
      btnClass: "test-dark-btn",
      onchange: onChangeSpy,
    });

    const btn = getByLabelText("Dark mode");
    await fireEvent.click(btn);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("color-theme")).toBe("dark");
    expect(onChangeSpy).toHaveBeenCalledWith(true);

    await fireEvent.click(btn);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("color-theme")).toBe("light");
    expect(onChangeSpy).toHaveBeenCalledWith(false);
  });
});

describe("Page File Upload Alerts & Real-time DevTools Capture Flows", () => {
  const originalLocation = window.location;
  const originalChrome = globalThis.chrome;

  afterEach(() => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
    globalThis.chrome = originalChrome;
  });

  it("handles valid HAR upload, empty HAR warning alert, and malformed HAR error alert via FileUpload", async () => {
    const { container } = render(Page);
    let fileInput = container.querySelector("input#fileUpload");

    // 1. Empty HAR file -> Caution yellow alert
    const emptyFile = new File(
      [JSON.stringify({ log: { version: "1.2", creator: { name: "Test" }, entries: [] } })],
      "empty.har",
      { type: "application/json" }
    );
    await fireEvent.change(fileInput, { target: { files: [emptyFile] } });
    await waitFor(() => {
      expect(container.textContent).toContain("contains no entries");
    });

    // 2. Invalid JSON HAR -> Error red alert
    fileInput = container.querySelector("input#fileUpload");
    const badFile = new File(["{ broken har"], "broken.har", {
      type: "application/json",
    });
    await fireEvent.change(fileInput, { target: { files: [badFile] } });
    await waitFor(() => {
      expect(container.textContent).toContain("Invalid JSON format");
    });

    // 3. Valid HAR file -> loads entries and metadata
    fileInput = container.querySelector("input#fileUpload");
    const validFile = new File([authHarRaw], "sample-auth-lifecycle.har", {
      type: "application/json",
    });
    await fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(container.textContent).toContain("auth.service.example");
    });
  });

  it("handles ?mode=realtime DevTools message stream, start/stop/clear, and Export HAR", async () => {
    let capturedListener = null;
    const sendMessageMock = vi.fn().mockResolvedValue({ ok: true });

    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        search: "?mode=realtime",
      },
    });

    globalThis.chrome = {
      tabs: {
        getCurrent: (cb) => cb({ id: 77 }),
      },
      runtime: {
        sendMessage: sendMessageMock,
        onMessage: {
          addListener: (fn) => {
            capturedListener = fn;
          },
          removeListener: vi.fn(),
        },
      },
    };

    const createUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:realtime-har");
    const revokeUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const { container, getByText } = render(Page);

    expect(sendMessageMock).toHaveBeenCalledWith({
      type: "TAB_READY",
      tabId: 77,
    });
    expect(capturedListener).toBeTypeOf("function");

    // Click Start Capture
    await fireEvent.click(getByText("Start Capture"));
    expect(sendMessageMock).toHaveBeenCalledWith({ type: "START_CAPTURE" });

    // Receive CAPTURE_STARTED and REALTIME_ENTRIES
    capturedListener(
      {
        type: "DEVTOOLS_FORWARD",
        targetTabId: 77,
        payload: { type: "CAPTURE_STARTED" },
      },
      {},
      vi.fn()
    );

    const rawEntries = JSON.parse(authHarRaw).log.entries.slice(0, 2);
    capturedListener(
      {
        type: "DEVTOOLS_FORWARD",
        targetTabId: 77,
        payload: { type: "REALTIME_ENTRIES", entries: rawEntries },
      },
      {},
      vi.fn()
    );

    await waitFor(() => {
      expect(container.textContent).toContain("2 entries");
    });

    // Export HAR
    await fireEvent.click(getByText("Export HAR"));
    expect(createUrlSpy).toHaveBeenCalledTimes(1);

    // Stop Capture & Clear
    await fireEvent.click(getByText("Stop"));
    expect(sendMessageMock).toHaveBeenCalledWith({ type: "STOP_CAPTURE" });

    capturedListener(
      {
        type: "DEVTOOLS_FORWARD",
        targetTabId: 77,
        payload: { type: "CAPTURE_STOPPED" },
      },
      {},
      vi.fn()
    );

    await fireEvent.click(getByText("Clear"));
    await waitFor(() => {
      expect(container.textContent).toContain("0 entries");
    });

    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    clickSpy.mockRestore();
  });
});
