<script>
  import * as d3 from "d3";

  let {
    data = [],
    width = 320,
    height = 220,
    innerRadius = 52,
    outerRadius = undefined,
    centerValue = "",
    centerLabel = "",
    formatValue = (v) => String(v),
  } = $props();

  let hoveredSlice = $state(null);

  const fallbackPalette = ["#3b82f6", "#38bdf8", "#2dd4bf", "#93c5fd", "#64748b"];

  const nonZeroData = $derived(
    Array.isArray(data) ? data.filter((d) => d && d.value > 0) : []
  );

  const total = $derived(
    nonZeroData.reduce((acc, item) => acc + (item.value || 0), 0)
  );

  const computedOuterRadius = $derived(
    outerRadius !== undefined
      ? outerRadius
      : Math.max(40, Math.min(width, height) / 2 - 14)
  );

  const computedInnerRadius = $derived(
    Math.min(innerRadius, Math.max(0, computedOuterRadius - 18))
  );

  const targetSlices = $derived.by(() => {
    if (nonZeroData.length === 0) return [];
    const pieGen = d3
      .pie()
      .value((d) => d.value)
      .sort(null)
      .padAngle(nonZeroData.length > 1 ? 0.02 : 0);

    return pieGen(nonZeroData).map((arcDatum, idx) => {
      const pct = total > 0 ? (arcDatum.data.value / total) * 100 : 0;
      const color =
        arcDatum.data.color || fallbackPalette[idx % fallbackPalette.length];
      return {
        key: arcDatum.data.name,
        name: arcDatum.data.name,
        value: arcDatum.data.value,
        percent: pct,
        color,
        startAngle: arcDatum.startAngle,
        endAngle: arcDatum.endAngle,
        padAngle: arcDatum.padAngle,
      };
    });
  });

  // Animated slice paths state
  let renderedSlices = $state([]);
  let hasAnimatedInitial = false;
  const liveAngles = new Map();

  function buildArcGenerator(inR, outR) {
    return d3.arc().innerRadius(inR).outerRadius(outR).cornerRadius(3);
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  $effect(() => {
    const targets = targetSlices;
    const inR = computedInnerRadius;
    const outR = computedOuterRadius;
    const arcGen = buildArcGenerator(inR, outR);

    if (targets.length === 0) {
      liveAngles.clear();
      renderedSlices = [];
      return;
    }

    const isJsdom =
      typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent || "");
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (
      typeof requestAnimationFrame !== "function" ||
      isJsdom ||
      prefersReducedMotion
    ) {
      liveAngles.clear();
      renderedSlices = targets.map((s) => {
        liveAngles.set(s.key, { startAngle: s.startAngle, endAngle: s.endAngle });
        return {
          ...s,
          path: arcGen(s) || "",
        };
      });
      hasAnimatedInitial = true;
      return;
    }

    const hasSharedKeys =
      hasAnimatedInitial && targets.some((s) => liveAngles.has(s.key));
    const duration = hasSharedKeys ? 440 : 600;

    // Build interpolation plan:
    // - Initial mount or full dataset switch: clockwise 0 -> 360° radial sweep
    // - Metric / filter update with shared keys: smooth angle morphing
    const tweens = targets.map((s) => {
      if (hasSharedKeys) {
        const prev = liveAngles.get(s.key);
        return {
          target: s,
          fromStart: prev ? prev.startAngle : s.startAngle,
          fromEnd: prev ? prev.endAngle : s.startAngle,
          toStart: s.startAngle,
          toEnd: s.endAngle,
        };
      }
      return {
        target: s,
        fromStart: 0,
        fromEnd: 0,
        toStart: s.startAngle,
        toEnd: s.endAngle,
      };
    });

    hasAnimatedInitial = true;
    let rafId = 0;
    let startTs = 0;

    const applyFrame = (progress) => {
      const eased = easeOutCubic(progress);
      const next = new Array(tweens.length);

      for (let i = 0; i < tweens.length; i++) {
        const tw = tweens[i];
        const curStart = tw.fromStart + (tw.toStart - tw.fromStart) * eased;
        const curEnd = tw.fromEnd + (tw.toEnd - tw.fromEnd) * eased;
        liveAngles.set(tw.target.key, { startAngle: curStart, endAngle: curEnd });

        const span = curEnd - curStart;
        const effectivePad = span > 0.04 ? tw.target.padAngle : 0;

        next[i] = {
          ...tw.target,
          path:
            span > 0.0005
              ? arcGen({
                  startAngle: curStart,
                  endAngle: curEnd,
                  padAngle: effectivePad,
                }) || ""
              : "",
        };
      }

      // Prune stale keys after morph completes
      if (progress >= 1) {
        const validKeys = new Set(targets.map((t) => t.key));
        for (const k of liveAngles.keys()) {
          if (!validKeys.has(k)) liveAngles.delete(k);
        }
      }

      renderedSlices = next;
    };

    applyFrame(0);

    const tick = (now) => {
      if (!startTs) startTs = now;
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / duration);
      applyFrame(t);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  });

  const activeSlice = $derived(
    hoveredSlice
      ? targetSlices.find((s) => s.key === hoveredSlice) || null
      : null
  );
</script>

<div class="flex flex-col items-center w-full select-none">
  <div class="chart-container relative" style="height: {height}px;">
    <svg
      {width}
      {height}
      viewBox="{-width / 2} {-height / 2} {width} {height}"
      class="overflow-visible"
    >
      <g>
        {#if targetSlices.length === 0}
          <circle
            r={computedOuterRadius}
            fill="none"
            stroke="currentColor"
            stroke-width="12"
            class="text-gray-200 dark:text-gray-700"
          />
        {:else}
          <!-- Subtle background track ring so the radial sweep fills along a visible track -->
          {#if computedInnerRadius > 0}
            <circle
              r={(computedInnerRadius + computedOuterRadius) / 2}
              fill="none"
              stroke="currentColor"
              stroke-width={computedOuterRadius - computedInnerRadius}
              class="text-gray-100 dark:text-gray-700/40"
            />
          {/if}

          {#each renderedSlices as slice (slice.key)}
            {@const isHovered = hoveredSlice === slice.key}
            {#if slice.path}
              <path
                d={slice.path}
                fill={slice.color}
                role="img"
                aria-label="{slice.name}: {formatValue(slice.value)} ({slice.percent.toFixed(1)}%)"
                class="donut-slice cursor-pointer {hoveredSlice && !isHovered
                  ? 'opacity-45'
                  : 'opacity-100'}"
                style="transform: scale({isHovered ? 1.055 : 1});"
                onmouseenter={() => (hoveredSlice = slice.key)}
                onmouseleave={() => (hoveredSlice = null)}
              />
            {/if}
          {/each}
        {/if}

        {#if computedInnerRadius > 24}
          {#if activeSlice}
            <text
              text-anchor="middle"
              dy="-0.2em"
              class="fill-gray-900 dark:fill-white font-bold text-sm pointer-events-none"
            >
              {activeSlice.percent.toFixed(1)}%
            </text>
            <text
              text-anchor="middle"
              dy="1.05em"
              class="fill-gray-500 dark:fill-gray-300 text-[11px] pointer-events-none"
            >
              {activeSlice.name}
            </text>
            <text
              text-anchor="middle"
              dy="2.3em"
              class="fill-gray-400 dark:fill-gray-400 text-[10px] font-mono pointer-events-none"
            >
              {formatValue(activeSlice.value)}
            </text>
          {:else if centerValue !== ""}
            <text
              text-anchor="middle"
              dy="-0.05em"
              class="fill-gray-900 dark:fill-white font-bold text-base pointer-events-none"
            >
              {centerValue}
            </text>
            {#if centerLabel}
              <text
                text-anchor="middle"
                dy="1.35em"
                class="fill-gray-500 dark:fill-gray-400 text-[11px] pointer-events-none"
              >
                {centerLabel}
              </text>
            {/if}
          {/if}
        {/if}
      </g>
    </svg>
  </div>

  {#if targetSlices.length > 0}
    <div class="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1.5 px-2 text-xs">
      {#each targetSlices as slice (slice.key)}
        {@const isHovered = hoveredSlice === slice.key}
        <button
          type="button"
          onmouseenter={() => (hoveredSlice = slice.key)}
          onmouseleave={() => (hoveredSlice = null)}
          class="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded transition-colors {isHovered
            ? 'bg-gray-100 dark:bg-gray-700 font-semibold'
            : 'hover:bg-gray-50 dark:hover:bg-gray-800'}"
        >
          <span
            class="inline-block w-2.5 h-2.5 rounded-full shrink-0"
            style="background-color: {slice.color};"
          ></span>
          <span class="text-gray-700 dark:text-gray-200">{slice.name}</span>
          <span class="text-gray-500 dark:text-gray-400 font-mono text-[11px]">
            {formatValue(slice.value)} ({slice.percent.toFixed(1)}%)
          </span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  :global(.chart-container) {
    position: relative;
    width: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  .donut-slice {
    transform-box: view-box;
    transform-origin: 50% 50%;
    transition:
      transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
      opacity 180ms ease;
  }
</style>
