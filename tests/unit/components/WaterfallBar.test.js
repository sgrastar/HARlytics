import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/svelte";
import WaterfallBar from "$lib/components/WaterfallBar.svelte";
import { tick } from "svelte";

describe("WaterfallBar", () => {
  const mockEntry = {
    startedDateTime: "2024-01-01T12:00:00Z",
    time: 1000,
    timings: {
      blocked: 100,
      dns: 200,
      connect: 300,
      ssl: 400,
      send: 100,
      wait: 200,
      receive: 200,
    },
  };

  const mockEntries = [
    mockEntry,
    {
      startedDateTime: "2024-01-01T12:00:01Z",
      time: 800,
      timings: {
        blocked: 50,
        dns: 100,
        connect: 150,
        ssl: 200,
        send: 50,
        wait: 150,
        receive: 100,
      },
    },
  ];

  const defaultProps = {
    entry: mockEntry,
    entries: mockEntries,
    hasPageInfo: false,
    formatTime: vi.fn((time) => `${time} ms`),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders timing bars for all phases", () => {
    const { container } = render(WaterfallBar, { props: defaultProps });
    const bars = container.querySelectorAll(".absolute.h-full");
    expect(bars.length).toBe(7);
  });

  it("calculates correct bar widths", () => {
    const { container } = render(WaterfallBar, { props: defaultProps });
    const bars = container.querySelectorAll(".absolute.h-full");
    bars.forEach((bar) => {
      const width = parseFloat(bar.style.width);
      expect(width).toBeGreaterThan(0);
      expect(width).toBeLessThanOrEqual(100);
    });
  });

  it("supports precomputed baseTime and totalDuration without entries array", () => {
    const baseTime = new Date("2024-01-01T12:00:00Z").getTime();
    const { container } = render(WaterfallBar, {
      props: {
        entry: {
          ...mockEntry,
          startTimeMs: baseTime + 500,
        },
        baseTime,
        totalDuration: 2000,
      },
    });

    const bars = container.querySelectorAll(".absolute.h-full");
    expect(bars.length).toBe(7);
    expect(parseFloat(bars[0].style.left)).toBeCloseTo(25, 1);
  });

  it("handles zero timings correctly", () => {
    const entryWithZeroTimings = {
      ...mockEntry,
      timings: {
        blocked: 0,
        dns: 0,
        connect: 0,
        ssl: 0,
        send: 100,
        wait: 200,
        receive: 100,
      },
    };

    const { container } = render(WaterfallBar, {
      props: {
        ...defaultProps,
        entry: entryWithZeroTimings,
      },
    });

    const bars = container.querySelectorAll(".absolute.h-full");
    expect(bars.length).toBe(3);
  });

  it("handles negative timings correctly", () => {
    const entryWithNegativeTimings = {
      ...mockEntry,
      timings: {
        blocked: -1,
        dns: -1,
        connect: -1,
        ssl: -1,
        send: 100,
        wait: 200,
        receive: 100,
      },
    };

    const { container } = render(WaterfallBar, {
      props: {
        ...defaultProps,
        entry: entryWithNegativeTimings,
      },
    });

    const bars = container.querySelectorAll(".absolute.h-full");
    expect(bars.length).toBe(3);
  });

  describe("WaterfallBar mouse interactions", () => {
    it("updates tooltip position on mouse move", async () => {
      const { container } = render(WaterfallBar, { props: defaultProps });
      const waterfallContainer = container.querySelector(".waterfall-container");
      vi.spyOn(waterfallContainer, "getBoundingClientRect").mockReturnValue({
        left: 50,
        right: 250,
      });

      await fireEvent.mouseMove(waterfallContainer, {
        clientX: 100,
        clientY: 50,
      });

      expect(waterfallContainer.style.getPropertyValue("--tooltip-x")).toBe("50px");
    });

    it("handles mouse move near container edges", async () => {
      const { container } = render(WaterfallBar, { props: defaultProps });
      const waterfallContainer = container.querySelector(".waterfall-container");
      vi.spyOn(waterfallContainer, "getBoundingClientRect").mockReturnValue({
        left: 0,
        right: 200,
      });

      await fireEvent.mouseMove(waterfallContainer, { clientX: 5, clientY: 50 });
      await fireEvent.mouseMove(waterfallContainer, { clientX: 195, clientY: 50 });

      expect(waterfallContainer.style.getPropertyValue("--tooltip-x")).toBe("195px");
    });

    it("removes tooltip completely on mouse leave", async () => {
      const { container } = render(WaterfallBar, { props: defaultProps });
      const waterfallContainer = container.querySelector(".waterfall-container");

      await fireEvent.mouseMove(waterfallContainer);
      expect(container.querySelector(".tooltip")).toBeTruthy();

      await fireEvent.mouseLeave(waterfallContainer);
      expect(container.querySelector(".tooltip")).toBeFalsy();
    });
  });

  it("shows tooltip on mouseover and formats timing values", async () => {
    const { container } = render(WaterfallBar, { props: defaultProps });
    await fireEvent.mouseMove(container.querySelector(".waterfall-container"));

    const tooltip = container.querySelector(".tooltip");
    expect(tooltip).toBeTruthy();
    expect(tooltip.textContent).toContain("DNS: 200 ms");
    expect(tooltip.textContent).toContain("Connect: 300 ms");
    expect(tooltip.textContent).toContain("Wait: 200 ms");

    expect(defaultProps.formatTime).toHaveBeenCalledWith(200);
    expect(defaultProps.formatTime).toHaveBeenCalledWith(300);
  });

  it("calculates correct positions relative to page start time", async () => {
    const pageEntries = [
      {
        ...mockEntry,
        startedDateTime: "2024-01-01T12:00:00Z",
        pageref: "page1",
      },
      {
        ...mockEntry,
        startedDateTime: "2024-01-01T12:00:01Z",
        pageref: "page1",
      },
    ];

    const { container } = render(WaterfallBar, {
      props: {
        ...defaultProps,
        hasPageInfo: true,
        entries: pageEntries,
        entry: pageEntries[1],
      },
    });

    await tick();
    const firstBar = container.querySelector(".absolute.h-full");
    const left = parseFloat(firstBar.style.left);
    expect(left).toBeGreaterThan(0);
  });

  it("ensures bar positions never exceed 100%", async () => {
    const { container } = render(WaterfallBar, {
      props: {
        entry: {
          startedDateTime: "2024-01-01T12:00:00Z",
          time: 1000,
          timings: {
            blocked: 1000,
            dns: 1000,
            connect: 1000,
            ssl: 1000,
            send: 1000,
            wait: 1000,
            receive: 1000,
          },
        },
        entries: [mockEntry],
        hasPageInfo: false,
      },
    });

    await tick();
    const bars = container.querySelectorAll(".absolute.h-full");
    bars.forEach((bar) => {
      const left = parseFloat(bar.style.left);
      expect(left).toBeLessThanOrEqual(100);
    });
  });
});
