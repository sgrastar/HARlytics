<script>
  let {
    entry,
    baseTime = undefined,
    totalDuration = undefined,
    entries = [],
    hasPageInfo = false,
    formatTime = (t) => `${Number(t).toFixed(1)} ms`,
  } = $props();

  let tooltipVisible = $state(false);
  let container = $state(null);

  // Use precomputed parent bounds when provided (O(1), zero array references);
  // fall back to loop-based calculation only when rendered standalone (e.g. unit tests)
  const fallbackBounds = $derived.by(() => {
    if (baseTime !== undefined && totalDuration !== undefined) {
      return { baseTime, totalDuration };
    }

    const list =
      hasPageInfo && entry?.pageref
        ? entries.filter((e) => e.pageref === entry.pageref)
        : entries;

    if (!list || list.length === 0) {
      const entryMs =
        typeof entry?.startTimeMs === "number"
          ? entry.startTimeMs
          : new Date(entry?.startedDateTime || 0).getTime();
      return { baseTime: entryMs || 0, totalDuration: entry?.time || 1 };
    }

    let minStart = Infinity;
    let maxEnd = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const start =
        typeof item.startTimeMs === "number" && item.startTimeMs > 0
          ? item.startTimeMs
          : new Date(item.startedDateTime).getTime();
      if (isNaN(start)) continue;
      const end = start + (item.time || 0);
      if (start < minStart) minStart = start;
      if (end > maxEnd) maxEnd = end;
    }

    if (!Number.isFinite(minStart)) {
      return { baseTime: 0, totalDuration: 1 };
    }
    return {
      baseTime: minStart,
      totalDuration: Math.max(maxEnd - minStart, 0),
    };
  });

  const resolvedBaseTime = $derived(fallbackBounds.baseTime);
  const resolvedTotalDuration = $derived(fallbackBounds.totalDuration);

  const entryStartMs = $derived(
    typeof entry?.startTimeMs === "number" && entry.startTimeMs > 0
      ? entry.startTimeMs
      : new Date(entry?.startedDateTime || 0).getTime()
  );

  const entryStartPosition = $derived(
    resolvedTotalDuration > 0
      ? Math.min(
          Math.max(((entryStartMs - resolvedBaseTime) / resolvedTotalDuration) * 100, 0),
          100
        )
      : 0
  );

  const timings = $derived({
    blocked: entry?.timings?.blocked >= 0 ? entry.timings.blocked : 0,
    dns: entry?.timings?.dns >= 0 ? entry.timings.dns : 0,
    connect: entry?.timings?.connect >= 0 ? entry.timings.connect : 0,
    ssl: entry?.timings?.ssl >= 0 ? entry.timings.ssl : 0,
    send: entry?.timings?.send >= 0 ? entry.timings.send : 0,
    wait: entry?.timings?.wait >= 0 ? entry.timings.wait : 0,
    receive: entry?.timings?.receive >= 0 ? entry.timings.receive : 0,
  });

  const startPositions = $derived.by(() => {
    const dur = resolvedTotalDuration;
    const afterBlocked = timings.blocked;
    const afterDns = afterBlocked + timings.dns;
    const afterConnect = afterDns + timings.connect;
    const afterSsl = afterConnect + timings.ssl;
    const afterSend = afterSsl + timings.send;
    const afterWait = afterSend + timings.wait;

    return {
      blocked: 0,
      dns: Math.min(afterBlocked, dur),
      connect: Math.min(afterDns, dur),
      ssl: Math.min(afterConnect, dur),
      send: Math.min(afterSsl, dur),
      wait: Math.min(afterSend, dur),
      receive: Math.min(afterWait, dur),
    };
  });

  export function calculateBarWidth(duration) {
    if (!resolvedTotalDuration || resolvedTotalDuration <= 0 || duration <= 0) return 0;
    const width = (duration / resolvedTotalDuration) * 100;
    const remainingSpace = 100 - entryStartPosition;
    return Math.min(width, remainingSpace);
  }

  function calculateBarPosition(startPos, duration) {
    if (!resolvedTotalDuration || resolvedTotalDuration <= 0) {
      return { left: "0%", width: "0%" };
    }
    const left = Math.min(
      entryStartPosition + (startPos / resolvedTotalDuration) * 100,
      100
    );
    const width = Math.min(calculateBarWidth(duration), 100 - left);
    return {
      left: `${left}%`,
      width: `${width}%`,
    };
  }

  function handleMouseMove(event) {
    tooltipVisible = true;
    if (container) {
      const rect = container.getBoundingClientRect();
      const x = event.clientX - rect.left;
      container.style.setProperty("--tooltip-x", `${x}px`);
    }
  }

  function handleMouseLeave() {
    tooltipVisible = false;
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="waterfall-container bg-gray-200 dark:bg-gray-700"
  bind:this={container}
  onmousemove={handleMouseMove}
  onmouseleave={handleMouseLeave}
>
  {#if timings.blocked > 0}
    {@const pos = calculateBarPosition(startPositions.blocked, timings.blocked)}
    <div
      class="absolute h-full bg-gray-400"
      style="left: {pos.left}; width: {pos.width};"
    ></div>
  {/if}

  {#if timings.dns > 0}
    {@const pos = calculateBarPosition(startPositions.dns, timings.dns)}
    <div
      class="absolute h-full bg-blue-400"
      style="left: {pos.left}; width: {pos.width};"
    ></div>
  {/if}

  {#if timings.connect > 0}
    {@const pos = calculateBarPosition(startPositions.connect, timings.connect)}
    <div
      class="absolute h-full bg-orange-400"
      style="left: {pos.left}; width: {pos.width};"
    ></div>
  {/if}

  {#if timings.ssl > 0}
    {@const pos = calculateBarPosition(startPositions.ssl, timings.ssl)}
    <div
      class="absolute h-full bg-purple-400"
      style="left: {pos.left}; width: {pos.width};"
    ></div>
  {/if}

  {#if timings.send > 0}
    {@const pos = calculateBarPosition(startPositions.send, timings.send)}
    <div
      class="absolute h-full bg-cyan-400"
      style="left: {pos.left}; width: {pos.width};"
    ></div>
  {/if}

  {#if timings.wait > 0}
    {@const pos = calculateBarPosition(startPositions.wait, timings.wait)}
    <div
      class="absolute h-full bg-green-400"
      style="left: {pos.left}; width: {pos.width};"
    ></div>
  {/if}

  {#if timings.receive > 0}
    {@const pos = calculateBarPosition(startPositions.receive, timings.receive)}
    <div
      class="absolute h-full bg-blue-400"
      style="left: {pos.left}; width: {pos.width};"
    ></div>
  {/if}

  {#if tooltipVisible}
    <div class="tooltip">
      <div class="tooltip-content">
        {#if timings.dns > 0}
          <span class="dns">DNS: {formatTime(timings.dns)}</span>
        {/if}
        {#if timings.connect > 0}
          <span class="connect">Connect: {formatTime(timings.connect)}</span>
        {/if}
        {#if timings.ssl > 0}
          <span class="ssl">SSL: {formatTime(timings.ssl)}</span>
        {/if}
        <span class="send">Send: {formatTime(timings.send)}</span>
        <span class="wait">Wait: {formatTime(timings.wait)}</span>
        <span class="receive">Receive: {formatTime(timings.receive)}</span>
      </div>
    </div>
  {/if}
</div>

<style>
  .absolute {
    position: absolute;
  }

  .h-full {
    height: 100%;
  }

  .waterfall-container {
    position: relative;
    width: 100%;
    height: 1rem;
    border-radius: 0.25rem;
    --tooltip-x: 0px;
  }

  .tooltip {
    position: absolute;
    left: var(--tooltip-x);
    top: -2px;
    transform: translateY(-100%);
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 4px;
    padding: 4px 8px;
    z-index: 1000;
    font-size: 11px;
    white-space: nowrap;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  }

  .tooltip-content {
    display: flex;
    gap: 8px;
    flex-direction: column;
  }

  .tooltip span {
    display: inline-block;
    align-items: center;
  }

  .dns {
    color: #60a5fa;
  }
  .connect {
    color: #f97316;
  }
  .ssl {
    color: #a855f7;
  }
  .send {
    color: #06b6d4;
  }
  .wait {
    color: #22c55e;
  }
  .receive {
    color: #3b82f6;
  }

  .tooltip span:not(:last-child)::after {
    content: "|";
    margin-left: 8px;
    color: #e5e7eb;
  }
</style>
