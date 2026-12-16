<script>
  import { computeStatisticsSummary, DATA_TONE_PALETTE } from "$lib/chartUtils";
  import { formatBytes, formatTime, httpStatusCSSClass } from "$lib/utils";
  import PieChart from "$lib/components/PieChart.svelte";

  let { filteredEntries = [] } = $props();

  // Interactive chart toggles
  let donutMetric = $state("count"); // "count" | "bytes"
  let thirdDonutMode = $state("delivery"); // "delivery" | "protocol"
  let domainMetric = $state("timing"); // "timing" | "bytes" | "count"
  let timelineMetric = $state("both"); // "both" | "requests" | "bytes"
  let hoveredBinIndex = $state(-1);

  const summary = $derived(computeStatisticsSummary(filteredEntries));

  const formatDonutVal = $derived(
    donutMetric === "bytes" ? (v) => formatBytes(v) : (v) => `${v}`
  );

  const donutCenterLabel = $derived(
    donutMetric === "bytes" ? "Total Size" : "Requests"
  );

  const donutCenterValue = $derived(
    !summary
      ? ""
      : donutMetric === "bytes"
        ? formatBytes(summary.kpis.totalBytes)
        : String(summary.kpis.totalRequests)
  );

  const statusDonutData = $derived(
    !summary
      ? []
      : summary.distributions.status.map((d) => ({
          name: d.name,
          value: donutMetric === "bytes" ? d.bytes : d.count,
          color: d.color,
        }))
  );

  const typeDonutData = $derived.by(() => {
    if (!summary) return [];
    let otherTotal = 0;
    const namedItems = [];

    for (let i = 0; i < summary.distributions.type.length; i++) {
      const d = summary.distributions.type[i];
      const val = donutMetric === "bytes" ? d.bytes : d.count;
      if (val <= 0) continue;
      if (d.name === "Other") {
        otherTotal += val;
      } else {
        namedItems.push({ name: d.name, value: val });
      }
    }

    namedItems.sort((a, b) => b.value - a.value);

    const topFour = namedItems.slice(0, 4).map((d, idx) => ({
      ...d,
      color: DATA_TONE_PALETTE[idx],
    }));
    for (let i = 4; i < namedItems.length; i++) {
      otherTotal += namedItems[i].value;
    }
    if (otherTotal > 0) {
      topFour.push({
        name: "Other",
        value: otherTotal,
        color: DATA_TONE_PALETTE[4],
      });
    }
    return topFour;
  });

  const thirdDonutData = $derived.by(() => {
    if (!summary) return [];
    const src =
      thirdDonutMode === "protocol"
        ? summary.distributions.protocol
        : summary.distributions.delivery;
    return src.map((d) => ({
      name: d.name,
      value: donutMetric === "bytes" ? d.bytes : d.count,
      color: d.color,
    }));
  });

  const sortedDomains = $derived.by(() => {
    if (!summary) return [];
    const list = [...summary.domains];
    if (domainMetric === "bytes") {
      list.sort((a, b) => b.bytes - a.bytes);
    } else if (domainMetric === "count") {
      list.sort((a, b) => b.count - a.count);
    } else {
      list.sort((a, b) => b.avgTime - a.avgTime);
    }
    return list.slice(0, 8);
  });

  const maxDomainScale = $derived.by(() => {
    if (sortedDomains.length === 0) return 1;
    if (domainMetric === "bytes") {
      return Math.max(1, ...sortedDomains.map((d) => d.bytes));
    }
    if (domainMetric === "count") {
      return Math.max(1, ...sortedDomains.map((d) => d.count));
    }
    return Math.max(
      1,
      ...sortedDomains.map((d) =>
        Math.max(d.avgTime, d.avgDns + d.avgConnect + d.avgWait + d.avgReceive)
      )
    );
  });

  // Timeline SVG geometry (viewBox 760 x 170)
  const TL_W = 760;
  const TL_H = 165;
  const TL_PAD_L = 36;
  const TL_PAD_R = 16;
  const TL_PAD_T = 16;
  const TL_PAD_B = 26;
  const TL_PLOT_W = TL_W - TL_PAD_L - TL_PAD_R;
  const TL_PLOT_H = TL_H - TL_PAD_T - TL_PAD_B;

  const timelineGeometry = $derived.by(() => {
    if (!summary || summary.timelineBins.length === 0) {
      return null;
    }
    const bins = summary.timelineBins;
    const count = bins.length;
    const maxReqs = Math.max(1, ...bins.map((b) => b.requests));
    const maxBytesBin = Math.max(1, ...bins.map((b) => b.bytes));
    const slotW = TL_PLOT_W / count;
    const barW = Math.max(4, Math.min(24, slotW * 0.56));

    const points = bins.map((bin, idx) => {
      const cx = TL_PAD_L + idx * slotW + slotW / 2;
      const reqH = (bin.requests / maxReqs) * TL_PLOT_H;
      const reqY = TL_PAD_T + TL_PLOT_H - reqH;
      const byteH = (bin.bytes / maxBytesBin) * TL_PLOT_H;
      const byteY = TL_PAD_T + TL_PLOT_H - byteH;
      return {
        ...bin,
        cx,
        slotX: TL_PAD_L + idx * slotW,
        slotW,
        barX: cx - barW / 2,
        barW,
        reqY,
        reqH,
        byteY,
        byteH,
      };
    });

    // Smooth SVG area & line path for bytes
    let linePath = "";
    let areaPath = "";
    if (points.length === 1) {
      const p = points[0];
      linePath = `M ${TL_PAD_L} ${p.byteY} L ${TL_PAD_L + TL_PLOT_W} ${p.byteY}`;
      areaPath = `${linePath} L ${TL_PAD_L + TL_PLOT_W} ${TL_PAD_T + TL_PLOT_H} L ${TL_PAD_L} ${TL_PAD_T + TL_PLOT_H} Z`;
    } else {
      linePath = points
        .map((p, i) => `${i === 0 ? "M" : "L"} ${p.cx.toFixed(1)} ${p.byteY.toFixed(1)}`)
        .join(" ");
      const firstX = points[0].cx.toFixed(1);
      const lastX = points[points.length - 1].cx.toFixed(1);
      const baseY = (TL_PAD_T + TL_PLOT_H).toFixed(1);
      areaPath = `${linePath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
    }

    return {
      points,
      maxReqs,
      maxBytesBin,
      linePath,
      areaPath,
    };
  });

  const hoveredBin = $derived(
    timelineGeometry &&
      hoveredBinIndex >= 0 &&
      hoveredBinIndex < timelineGeometry.points.length
      ? timelineGeometry.points[hoveredBinIndex]
      : null
  );
</script>

<div id="analyzeOverviewDisplay" class="text-gray-900 dark:text-gray-200">
  {#if !summary}
    <p class="text-gray-500 dark:text-gray-400">No data to display.</p>
  {:else}
    <div id="chart" class="space-y-4">
      <!-- ==================== 1. KPI SUMMARY CARDS ==================== -->
      <div
        data-testid="stats-kpi-grid"
        class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
      >
        <!-- Card 1: Requests & Error Rate -->
        <div
          class="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-800/80 flex flex-col justify-between"
        >
          <div class="flex items-start justify-between">
            <div>
              <div class="text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Total Requests
              </div>
              <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
                {summary.kpis.totalRequests.toLocaleString()}
              </div>
            </div>
            <span
              class="px-2 py-0.5 text-xs font-semibold rounded-full {summary.kpis.errorCount ===
              0
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'}"
            >
              {summary.kpis.errorRate.toFixed(1)}% Errors
            </span>
          </div>

          <!-- Mini status proportion bar -->
          <div class="mt-3">
            <div class="h-2 w-full rounded-full overflow-hidden flex bg-gray-200 dark:bg-gray-700">
              {#each summary.distributions.status as st (st.name)}
                <div
                  style="width: {(st.count / summary.kpis.totalRequests) * 100}%; background-color: {st.color};"
                  title="{st.name}: {st.count}"
                ></div>
              {/each}
            </div>
            <div class="mt-1.5 flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
              <span>4xx: <b class="text-gray-700 dark:text-gray-200">{summary.kpis.status4xxCount}</b></span>
              <span>5xx: <b class="text-gray-700 dark:text-gray-200">{summary.kpis.status5xxCount}</b></span>
              <span>Domains: <b class="text-gray-700 dark:text-gray-200">{summary.domains.length}</b></span>
            </div>
          </div>
        </div>

        <!-- Card 2: Payload Volume -->
        <div
          class="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-800/80 flex flex-col justify-between"
        >
          <div class="flex items-start justify-between">
            <div>
              <div class="text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Total Payload Volume
              </div>
              <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
                {formatBytes(summary.kpis.totalBytes)}
              </div>
            </div>
            <span
              class="px-2 py-0.5 text-xs font-medium rounded-full bg-gray-200/80 text-gray-700 dark:bg-gray-700 dark:text-gray-200"
            >
              Avg {formatBytes(Math.round(summary.kpis.avgBytes))}
            </span>
          </div>

          <div class="mt-3">
            <div class="h-2 w-full rounded-full overflow-hidden flex bg-gray-200 dark:bg-gray-700">
              {#each summary.distributions.type.slice(0, 5) as tp, idx (tp.name)}
                {#if tp.bytes > 0 && summary.kpis.totalBytes > 0}
                  <div
                    style="width: {(tp.bytes / summary.kpis.totalBytes) * 100}%; background-color: {DATA_TONE_PALETTE[idx % DATA_TONE_PALETTE.length]};"
                    title="{tp.name}: {formatBytes(tp.bytes)}"
                  ></div>
                {/if}
              {/each}
            </div>
            <div class="mt-1.5 flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
              <span>Largest Resource:</span>
              <b class="font-mono text-gray-700 dark:text-gray-200">
                {formatBytes(summary.kpis.maxBytes)}
              </b>
            </div>
          </div>
        </div>

        <!-- Card 3: Response Latency (P50 / P95 / Max) -->
        <div
          class="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-800/80 flex flex-col justify-between"
        >
          <div class="flex items-start justify-between">
            <div>
              <div class="text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Latency (P95 Tail)
              </div>
              <div class="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
                {formatTime(summary.kpis.p95Time)}
              </div>
            </div>
            <span
              class="px-2 py-0.5 text-xs font-medium rounded-full bg-gray-200/80 text-gray-700 dark:bg-gray-700 dark:text-gray-200"
            >
              Span {formatTime(summary.kpis.totalSpanMs)}
            </span>
          </div>

          <div class="mt-3 grid grid-cols-3 gap-1 pt-1.5 border-t border-gray-200/80 dark:border-gray-700 text-[11px]">
            <div>
              <span class="text-gray-500 dark:text-gray-400 block">Median (P50)</span>
              <b class="font-mono text-gray-800 dark:text-gray-100">{formatTime(summary.kpis.medianTime)}</b>
            </div>
            <div>
              <span class="text-gray-500 dark:text-gray-400 block">Average</span>
              <b class="font-mono text-gray-800 dark:text-gray-100">{formatTime(summary.kpis.avgTime)}</b>
            </div>
            <div>
              <span class="text-gray-500 dark:text-gray-400 block">Max</span>
              <b class="font-mono text-gray-800 dark:text-gray-100">{formatTime(summary.kpis.maxTime)}</b>
            </div>
          </div>
        </div>

        <!-- Card 4: Cache & Modern Protocol Efficiency -->
        <div
          class="p-3.5 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-800/80 flex flex-col justify-between"
        >
          <div class="space-y-2">
            <div>
              <div class="flex items-center justify-between text-xs mb-1">
                <span class="text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Cache / CDN Hit Ratio
                </span>
                <b class="text-teal-600 dark:text-teal-400">
                  {summary.kpis.cacheHitRate.toFixed(1)}%
                </b>
              </div>
              <div class="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                <div
                  class="h-full bg-teal-500 rounded-full transition-all duration-300"
                  style="width: {summary.kpis.cacheHitRate}%;"
                ></div>
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between text-xs mb-1">
                <span class="text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  HTTP/2 & HTTP/3 Adoption
                </span>
                <b class="text-blue-600 dark:text-blue-400">
                  {summary.kpis.modernHttpRate.toFixed(1)}%
                </b>
              </div>
              <div class="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                <div
                  class="h-full bg-blue-500 rounded-full transition-all duration-300"
                  style="width: {summary.kpis.modernHttpRate}%;"
                ></div>
              </div>
            </div>
          </div>

          <div class="mt-2 flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
            <span>Cached: <b class="text-gray-700 dark:text-gray-200">{summary.kpis.cacheHitCount}</b></span>
            <span>CDN Edge: <b class="text-gray-700 dark:text-gray-200">{summary.kpis.cdnCount}</b></span>
          </div>
        </div>
      </div>

      <!-- ==================== 2. INTERACTIVE DONUT CHARTS ==================== -->
      <div
        class="p-4 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-800/60"
      >
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 class="text-sm font-bold text-gray-900 dark:text-white">
              Traffic Composition Breakdown
            </h3>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              Compare distribution by request frequency or payload weight
            </p>
          </div>

          <div
            class="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 p-0.5 text-xs"
          >
            <button
              type="button"
              data-testid="donut-metric-count"
              onclick={() => (donutMetric = "count")}
              class="px-2.5 py-1 rounded-md font-medium transition-colors {donutMetric ===
              'count'
                ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'}"
            >
              By Request Count
            </button>
            <button
              type="button"
              data-testid="donut-metric-bytes"
              onclick={() => (donutMetric = "bytes")}
              class="px-2.5 py-1 rounded-md font-medium transition-colors {donutMetric ===
              'bytes'
                ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'}"
            >
              By Payload Size
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 divide-y lg:divide-y-0 lg:divide-x divide-gray-200 dark:divide-gray-700/70">
          <div class="pt-2 lg:pt-0 flex flex-col items-center">
            <h4 class="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
              HTTP Status Code Distribution
            </h4>
            <PieChart
              data={statusDonutData}
              width={260}
              height={195}
              innerRadius={52}
              centerValue={donutCenterValue}
              centerLabel={donutCenterLabel}
              formatValue={formatDonutVal}
            />
          </div>

          <div class="pt-4 lg:pt-0 lg:pl-4 flex flex-col items-center">
            <h4 class="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Resource / MIME Type Distribution
            </h4>
            <PieChart
              data={typeDonutData}
              width={260}
              height={195}
              innerRadius={52}
              centerValue={donutCenterValue}
              centerLabel={donutCenterLabel}
              formatValue={formatDonutVal}
            />
          </div>

          <div class="pt-4 lg:pt-0 lg:pl-4 flex flex-col items-center">
            <div class="flex items-center gap-2 mb-1">
              <button
                type="button"
                onclick={() => (thirdDonutMode = "delivery")}
                class="text-xs px-2 py-0.5 rounded-full transition-colors {thirdDonutMode ===
                'delivery'
                  ? 'bg-gray-200 dark:bg-gray-700 font-semibold text-gray-900 dark:text-white'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'}"
              >
                Delivery Source
              </button>
              <button
                type="button"
                onclick={() => (thirdDonutMode = "protocol")}
                class="text-xs px-2 py-0.5 rounded-full transition-colors {thirdDonutMode ===
                'protocol'
                  ? 'bg-gray-200 dark:bg-gray-700 font-semibold text-gray-900 dark:text-white'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'}"
              >
                HTTP Protocol
              </button>
            </div>
            <PieChart
              data={thirdDonutData}
              width={260}
              height={195}
              innerRadius={52}
              centerValue={donutCenterValue}
              centerLabel={donutCenterLabel}
              formatValue={formatDonutVal}
            />
          </div>
        </div>
      </div>

      <!-- ==================== 3. DOMAIN BREAKDOWN & LATENCY HISTOGRAM ==================== -->
      <div class="grid grid-cols-12 gap-4">
        <!-- Left: Domain Stacked Bar Chart -->
        <div
          class="col-span-12 xl:col-span-7 p-4 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-800/60"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 class="text-sm font-bold text-gray-900 dark:text-white">
                Domain Performance Breakdown
              </h3>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Top {sortedDomains.length} domains ranked by selected metric
              </p>
            </div>

            <div
              class="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 p-0.5 text-xs"
            >
              <button
                type="button"
                onclick={() => (domainMetric = "timing")}
                class="px-2 py-1 rounded-md font-medium transition-colors {domainMetric ===
                'timing'
                  ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-400'}"
              >
                Avg Timing Phases
              </button>
              <button
                type="button"
                onclick={() => (domainMetric = "bytes")}
                class="px-2 py-1 rounded-md font-medium transition-colors {domainMetric ===
                'bytes'
                  ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-400'}"
              >
                Payload Size
              </button>
              <button
                type="button"
                onclick={() => (domainMetric = "count")}
                class="px-2 py-1 rounded-md font-medium transition-colors {domainMetric ===
                'count'
                  ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-400'}"
              >
                Requests
              </button>
            </div>
          </div>

          {#if domainMetric === "timing"}
            <div class="mb-3 flex flex-wrap items-center gap-3 text-[11px] text-gray-600 dark:text-gray-300">
              <span class="inline-flex items-center gap-1">
                <span class="w-2.5 h-2.5 rounded-sm bg-slate-400"></span>DNS Lookup
              </span>
              <span class="inline-flex items-center gap-1">
                <span class="w-2.5 h-2.5 rounded-sm bg-sky-300"></span>Connect / SSL
              </span>
              <span class="inline-flex items-center gap-1">
                <span class="w-2.5 h-2.5 rounded-sm bg-blue-500"></span>Waiting (TTFB)
              </span>
              <span class="inline-flex items-center gap-1">
                <span class="w-2.5 h-2.5 rounded-sm bg-teal-400"></span>Content Download
              </span>
            </div>
          {/if}

          <div class="space-y-2.5">
            {#each sortedDomains as dom (dom.domain)}
              <div class="text-xs">
                <div class="flex items-center justify-between gap-2 mb-1">
                  <div class="flex items-center gap-2 min-w-0">
                    <span
                      class="font-medium text-gray-800 dark:text-gray-100 truncate"
                      title={dom.domain}
                    >
                      {dom.domain}
                    </span>
                    <span class="text-[11px] text-gray-400 shrink-0">
                      {dom.count} req
                    </span>
                    {#if dom.errorCount > 0}
                      <span
                        class="px-1.5 py-0.2 text-[10px] rounded bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300 shrink-0"
                      >
                        {dom.errorCount} err
                      </span>
                    {/if}
                  </div>

                  <span class="font-mono text-[11px] text-gray-700 dark:text-gray-200 shrink-0">
                    {#if domainMetric === "bytes"}
                      {formatBytes(dom.bytes)}
                    {:else if domainMetric === "count"}
                      {dom.count} ({((dom.count / summary.kpis.totalRequests) * 100).toFixed(1)}%)
                    {:else}
                      avg {formatTime(dom.avgTime)} · max {formatTime(dom.maxTime)}
                    {/if}
                  </span>
                </div>

                <div class="h-3 w-full rounded-md bg-gray-100 dark:bg-gray-700/70 overflow-hidden flex">
                  {#if domainMetric === "timing"}
                    {@const phaseSum =
                      dom.avgDns + dom.avgConnect + dom.avgWait + dom.avgReceive}
                    {#if phaseSum > 0}
                      <div
                        class="bg-slate-400 h-full"
                        style="width: {(dom.avgDns / maxDomainScale) * 100}%;"
                        title="Avg DNS: {formatTime(dom.avgDns)}"
                      ></div>
                      <div
                        class="bg-sky-300 h-full"
                        style="width: {(dom.avgConnect / maxDomainScale) * 100}%;"
                        title="Avg Connect/SSL: {formatTime(dom.avgConnect)}"
                      ></div>
                      <div
                        class="bg-blue-500 h-full"
                        style="width: {(dom.avgWait / maxDomainScale) * 100}%;"
                        title="Avg Waiting (TTFB): {formatTime(dom.avgWait)}"
                      ></div>
                      <div
                        class="bg-teal-400 h-full"
                        style="width: {(dom.avgReceive / maxDomainScale) * 100}%;"
                        title="Avg Content Download: {formatTime(dom.avgReceive)}"
                      ></div>
                    {:else}
                      <div
                        class="bg-blue-500/75 h-full rounded-md"
                        style="width: {(dom.avgTime / maxDomainScale) * 100}%;"
                        title="Avg Total: {formatTime(dom.avgTime)}"
                      ></div>
                    {/if}
                  {:else if domainMetric === "bytes"}
                    <div
                      class="bg-blue-500 h-full rounded-md transition-all duration-300"
                      style="width: {(dom.bytes / maxDomainScale) * 100}%;"
                    ></div>
                  {:else}
                    <div
                      class="bg-sky-500 h-full rounded-md transition-all duration-300"
                      style="width: {(dom.count / maxDomainScale) * 100}%;"
                    ></div>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        </div>

        <!-- Right: Response Time Distribution Histogram -->
        <div
          class="col-span-12 xl:col-span-5 p-4 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-800/60 flex flex-col justify-between"
        >
          <div>
            <h3 class="text-sm font-bold text-gray-900 dark:text-white">
              Response Time Histogram
            </h3>
            <p class="text-xs text-gray-500 dark:text-gray-400 mb-4">
              Latency distribution across all {summary.kpis.totalRequests} requests
            </p>
          </div>

          <div class="h-48 flex items-end justify-between gap-2 pt-6 px-1 border-b border-gray-200 dark:border-gray-700">
            {#each summary.latencyBuckets as bucket (bucket.label)}
              {@const barPct =
                bucket.count > 0
                  ? Math.max(6, (bucket.count / summary.maxBucketCount) * 100)
                  : 0}
              <div class="flex-1 flex flex-col items-center h-full justify-end group">
                <div class="mb-1 text-center leading-tight">
                  <span class="block text-xs font-bold text-gray-800 dark:text-gray-100">
                    {bucket.count}
                  </span>
                  <span class="block text-[10px] text-gray-400">
                    {bucket.percent.toFixed(0)}%
                  </span>
                </div>
                <div class="w-full max-w-[44px] h-32 flex items-end justify-center">
                  {#if bucket.count > 0}
                    <div
                      class="w-full rounded-t-md transition-all duration-300 group-hover:brightness-110"
                      style="height: {barPct}%; background-color: {bucket.color};"
                      title="{bucket.label}: {bucket.count} requests ({bucket.percent.toFixed(1)}%), {formatBytes(bucket.bytes)}"
                    ></div>
                  {:else}
                    <div class="w-full h-0.5 bg-gray-200 dark:bg-gray-700 rounded"></div>
                  {/if}
                </div>
              </div>
            {/each}
          </div>

          <div class="mt-2 flex justify-between gap-2 px-1 text-[10px] text-gray-500 dark:text-gray-400 text-center">
            {#each summary.latencyBuckets as bucket (bucket.label)}
              <div class="flex-1 truncate" title={bucket.label}>
                {bucket.label}
              </div>
            {/each}
          </div>

          <div
            class="mt-3 pt-2.5 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400"
          >
            <span>
              Fast (&lt;150ms):
              <b class="text-gray-800 dark:text-gray-200">
                {(
                  summary.latencyBuckets[0].percent +
                  summary.latencyBuckets[1].percent
                ).toFixed(1)}%
              </b>
            </span>
            <span>
              Slow (&gt;600ms):
              <b class="text-gray-800 dark:text-gray-200">
                {(
                  summary.latencyBuckets[4].percent +
                  summary.latencyBuckets[5].percent
                ).toFixed(1)}%
              </b>
            </span>
          </div>
        </div>
      </div>

      <!-- ==================== 4. TRAFFIC & BANDWIDTH OVER TIME ==================== -->
      {#if timelineGeometry && timelineGeometry.points.length > 1}
        <div
          class="p-4 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-800/60"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h3 class="text-sm font-bold text-gray-900 dark:text-white">
                Traffic & Bandwidth Over Time
              </h3>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Request concurrency bursts (bars) and payload transfer volume (area) across the capture timeline
              </p>
            </div>

            <div class="flex items-center gap-3">
              {#if hoveredBin}
                <div
                  class="px-2.5 py-1 rounded-md bg-gray-100 dark:bg-gray-700 text-xs font-mono"
                >
                  +{formatTime(hoveredBin.startOffsetMs)} – +{formatTime(hoveredBin.endOffsetMs)}
                  · <b class="text-sky-600 dark:text-sky-300">{hoveredBin.requests} req</b>
                  · <b class="text-blue-600 dark:text-blue-300">{formatBytes(hoveredBin.bytes)}</b>
                  {#if hoveredBin.errors > 0}
                    · <b class="text-rose-600 dark:text-rose-400">{hoveredBin.errors} err</b>
                  {/if}
                </div>
              {/if}

              <div
                class="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 p-0.5 text-xs"
              >
                <button
                  type="button"
                  onclick={() => (timelineMetric = "both")}
                  class="px-2 py-0.5 rounded font-medium {timelineMetric === 'both'
                    ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                    : 'text-gray-600 dark:text-gray-400'}"
                >
                  Combined
                </button>
                <button
                  type="button"
                  onclick={() => (timelineMetric = "requests")}
                  class="px-2 py-0.5 rounded font-medium {timelineMetric === 'requests'
                    ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                    : 'text-gray-600 dark:text-gray-400'}"
                >
                  Requests
                </button>
                <button
                  type="button"
                  onclick={() => (timelineMetric = "bytes")}
                  class="px-2 py-0.5 rounded font-medium {timelineMetric === 'bytes'
                    ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
                    : 'text-gray-600 dark:text-gray-400'}"
                >
                  Bandwidth
                </button>
              </div>
            </div>
          </div>

          <div class="w-full overflow-x-auto">
            <svg
              role="img"
              aria-label="Traffic and bandwidth over time"
              viewBox="0 0 {TL_W} {TL_H}"
              class="w-full h-44 select-none"
              onmouseleave={() => (hoveredBinIndex = -1)}
            >
              <defs>
                <linearGradient id="harlytics-bw-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.35" />
                  <stop offset="100%" stop-color="#3b82f6" stop-opacity="0.02" />
                </linearGradient>
              </defs>

              <!-- Horizontal guide lines -->
              {#each [0, 0.5, 1] as ratio}
                {@const y = TL_PAD_T + TL_PLOT_H * (1 - ratio)}
                <line
                  x1={TL_PAD_L}
                  y1={y}
                  x2={TL_W - TL_PAD_R}
                  y2={y}
                  stroke="currentColor"
                  stroke-dasharray="3 3"
                  class="text-gray-200 dark:text-gray-700"
                />
                <text
                  x={TL_PAD_L - 6}
                  y={y + 3}
                  text-anchor="end"
                  class="fill-gray-400 text-[9px] font-mono"
                >
                  {timelineMetric === "bytes"
                    ? formatBytes(Math.round(timelineGeometry.maxBytesBin * ratio))
                    : Math.round(timelineGeometry.maxReqs * ratio)}
                </text>
              {/each}

              <!-- Payload volume smooth area + line -->
              {#if timelineMetric === "both" || timelineMetric === "bytes"}
                <path d={timelineGeometry.areaPath} fill="url(#harlytics-bw-grad)" />
                <path
                  d={timelineGeometry.linePath}
                  fill="none"
                  stroke="#3b82f6"
                  stroke-width="2"
                />
              {/if}

              <!-- Request burst bars + error markers + hover hit targets -->
              {#each timelineGeometry.points as pt, idx (pt.index)}
                {#if (timelineMetric === "both" || timelineMetric === "requests") && pt.requests > 0}
                  <rect
                    x={pt.barX}
                    y={pt.reqY}
                    width={pt.barW}
                    height={pt.reqH}
                    rx="2"
                    fill={pt.errors > 0 ? "#ef4444" : "#38bdf8"}
                    fill-opacity={hoveredBinIndex === idx ? "0.95" : "0.65"}
                  />
                {/if}

                {#if (timelineMetric === "both" || timelineMetric === "bytes") && pt.bytes > 0}
                  <circle
                    cx={pt.cx}
                    cy={pt.byteY}
                    r={hoveredBinIndex === idx ? 4 : 2.5}
                    fill="#3b82f6"
                  />
                {/if}

                {#if hoveredBinIndex === idx}
                  <line
                    x1={pt.cx}
                    y1={TL_PAD_T}
                    x2={pt.cx}
                    y2={TL_PAD_T + TL_PLOT_H}
                    stroke="#94a3b8"
                    stroke-width="1"
                    stroke-dasharray="2 2"
                  />
                {/if}

                <!-- Invisible full-height hover column -->
                <rect
                  x={pt.slotX}
                  y={TL_PAD_T}
                  width={pt.slotW}
                  height={TL_PLOT_H}
                  fill="transparent"
                  role="presentation"
                  class="cursor-crosshair"
                  onmouseenter={() => (hoveredBinIndex = idx)}
                />
              {/each}

              <!-- X-axis time ticks -->
              <text
                x={TL_PAD_L}
                y={TL_H - 6}
                text-anchor="start"
                class="fill-gray-400 text-[10px] font-mono"
              >
                +0 ms
              </text>
              <text
                x={TL_PAD_L + TL_PLOT_W / 2}
                y={TL_H - 6}
                text-anchor="middle"
                class="fill-gray-400 text-[10px] font-mono"
              >
                +{formatTime(summary.kpis.totalSpanMs / 2)}
              </text>
              <text
                x={TL_W - TL_PAD_R}
                y={TL_H - 6}
                text-anchor="end"
                class="fill-gray-400 text-[10px] font-mono"
              >
                +{formatTime(summary.kpis.totalSpanMs)}
              </text>
            </svg>
          </div>
        </div>
      {/if}

      <!-- ==================== 5. TOP 5 SLOWEST & LARGEST BOTTLENECKS ==================== -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <!-- Top 5 Slowest Requests -->
        <div
          class="p-4 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-800/60"
        >
          <div class="flex items-center justify-between mb-3">
            <div>
              <h3 class="text-sm font-bold text-gray-900 dark:text-white">
                Top Slowest Requests
              </h3>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Setup (Slate) · Waiting TTFB (Blue) · Download (Teal)
              </p>
            </div>
          </div>

          <div class="space-y-2.5">
            {#each summary.slowestEntries as item (item.sequenceNumber)}
              {@const maxSlow = Math.max(summary.kpis.maxTime, 1)}
              <div class="text-xs">
                <div class="flex items-center justify-between gap-2 mb-1">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="font-mono text-[11px] text-gray-400 shrink-0">
                      #{item.sequenceNumber}
                    </span>
                    <span class="font-semibold text-[11px] text-gray-700 dark:text-gray-200 shrink-0">
                      {item.method}
                    </span>
                    <span
                      class="px-1.5 py-0.2 text-[10px] rounded shrink-0 {httpStatusCSSClass(
                        item.status
                      )}"
                    >
                      {item.status}
                    </span>
                    <span
                      class="truncate text-gray-700 dark:text-gray-300"
                      title={item.url}
                    >
                      <span class="text-gray-400">{item.domain}</span>{item.path}
                    </span>
                  </div>
                  <span class="font-mono font-semibold text-gray-800 dark:text-gray-100 shrink-0">
                    {formatTime(item.time)}
                  </span>
                </div>

                <div class="h-2 w-full rounded-full bg-gray-100 dark:bg-gray-700/70 overflow-hidden flex">
                  <div
                    class="bg-slate-400 h-full"
                    style="width: {(item.setup / maxSlow) * 100}%;"
                    title="Setup / Connect: {formatTime(item.setup)}"
                  ></div>
                  <div
                    class="bg-blue-500 h-full"
                    style="width: {(item.wait / maxSlow) * 100}%;"
                    title="Waiting (TTFB): {formatTime(item.wait)}"
                  ></div>
                  <div
                    class="bg-teal-400 h-full"
                    style="width: {(item.receive / maxSlow) * 100}%;"
                    title="Content Download: {formatTime(item.receive)}"
                  ></div>
                </div>
              </div>
            {/each}
          </div>
        </div>

        <!-- Top 5 Largest Payloads -->
        <div
          class="p-4 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-800/60"
        >
          <div class="flex items-center justify-between mb-3">
            <div>
              <h3 class="text-sm font-bold text-gray-900 dark:text-white">
                Top Largest Payloads
              </h3>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Heaviest responses and their share of total payload volume
              </p>
            </div>
          </div>

          <div class="space-y-2.5">
            {#each summary.largestEntries as item (item.sequenceNumber)}
              {@const maxLarge = Math.max(summary.kpis.maxBytes, 1)}
              {@const sharePct =
                summary.kpis.totalBytes > 0
                  ? (item.bytes / summary.kpis.totalBytes) * 100
                  : 0}
              <div class="text-xs">
                <div class="flex items-center justify-between gap-2 mb-1">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class="font-mono text-[11px] text-gray-400 shrink-0">
                      #{item.sequenceNumber}
                    </span>
                    <span
                      class="px-1.5 py-0.2 text-[10px] font-medium rounded shrink-0 bg-gray-200/80 text-gray-700 dark:bg-gray-700 dark:text-gray-200"
                    >
                      {item.type}
                    </span>
                    {#if item.isFromCDN || item.isCached}
                      <span
                        class="px-1 py-0.2 text-[10px] rounded bg-teal-100/80 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300 shrink-0"
                      >
                        {item.isFromCDN ? "CDN" : "Cached"}
                      </span>
                    {/if}
                    <span
                      class="truncate text-gray-700 dark:text-gray-300"
                      title={item.url}
                    >
                      <span class="text-gray-400">{item.domain}</span>{item.path}
                    </span>
                  </div>
                  <span class="font-mono text-gray-800 dark:text-gray-100 shrink-0">
                    <b>{formatBytes(item.bytes)}</b>
                    <span class="text-gray-400 text-[10px]">({sharePct.toFixed(1)}%)</span>
                  </span>
                </div>

                <div class="h-2 w-full rounded-full bg-gray-100 dark:bg-gray-700/70 overflow-hidden">
                  <div
                    class="h-full rounded-full bg-blue-500"
                    style="width: {(item.bytes / maxLarge) * 100}%;"
                  ></div>
                </div>
              </div>
            {/each}
          </div>
        </div>
      </div>
    </div>
  {/if}
</div>
