<script>
  import { Button } from "flowbite-svelte";
  import {
    ChevronDoubleRightOutline,
    ChevronDoubleLeftOutline,
    FileCsvOutline,
    FileCopyOutline,
    CheckOutline,
    CloseOutline,
    SearchOutline,
    TableColumnOutline,
    ListOutline,
  } from "flowbite-svelte-icons";
  import {
    truncateText,
    httpStatusCSSClass,
    exportToCSV,
    getEntryId,
    formatGMTtoUTC,
    formatToLocalTime,
  } from "$lib/utils";
  import {
    aggregateCookieCatalog,
    tryUrlDecodeCookie,
    inspectStructuredCookieValue,
    isCookieDeletion,
  } from "$lib/cookieUtils";

  let {
    filteredEntries = [],
    logFilename = "",
    datasetVersion = 0,
    hasSelectedTypes = true,
    isPathTruncated = $bindable(true),
    isDomainTruncated = $bindable(true),
  } = $props();

  // Sub-tab mode: "inspector" (View A) | "matrix" (View B)
  let viewMode = $state("inspector");

  // Shared copy feedback
  let copiedKey = $state("");
  let copyTimer = null;

  // View A (Cookie Inspector) state
  let cookieSearch = $state("");
  let inspectorFilter = $state("all"); // "all" | "set-cookie" | "changed"
  let selectedCookieName = $state("");
  let selectedEventId = $state("");
  let selectedDistinctIndex = $state(-1);
  let urlDecodeInspector = $state(false);

  // View B (Request × Cookie Matrix) state
  let isTimestampTruncated = $state(true);
  let manualTruncatedOverrides = $state({});
  let onlyCookieEntries = $state(false);
  let matrixCookieFilter = $state("");
  let columnSelectorOpen = $state(false);
  let deselectedMatrixCookies = $state({});
  let selectedMatrixCell = $state(null);
  let urlDecodeMatrixCell = $state(false);

  let prevDatasetVersion = -1;
  $effect(() => {
    if (prevDatasetVersion !== datasetVersion) {
      prevDatasetVersion = datasetVersion;
      cookieSearch = "";
      inspectorFilter = "all";
      selectedCookieName = "";
      selectedEventId = "";
      selectedDistinctIndex = -1;
      matrixCookieFilter = "";
      columnSelectorOpen = false;
      deselectedMatrixCookies = {};
      selectedMatrixCell = null;
    }
  });

  const catalog = $derived(aggregateCookieCatalog(filteredEntries));

  const setCookieItemsCount = $derived(
    catalog.cookies.filter((c) => c.setCookieCount > 0).length
  );
  const changedItemsCount = $derived(
    catalog.cookies.filter((c) => c.hasValueChanged || c.wasDeleted).length
  );

  // Filtered cookie list for View A left pane
  const visibleInspectorCookies = $derived.by(() => {
    const q = cookieSearch.trim().toLowerCase();
    return catalog.cookies.filter((c) => {
      if (inspectorFilter === "set-cookie" && c.setCookieCount === 0) return false;
      if (inspectorFilter === "changed" && !c.hasValueChanged && !c.wasDeleted) {
        return false;
      }
      if (!q) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.domains.some((d) => d.toLowerCase().includes(q))) return true;
      return c.distinctValues.some((v) => v.toLowerCase().includes(q));
    });
  });

  // Active cookie selected in View A
  const activeCookie = $derived.by(() => {
    if (visibleInspectorCookies.length === 0) return null;
    if (selectedCookieName) {
      const match = visibleInspectorCookies.find(
        (c) => c.name === selectedCookieName
      );
      if (match) return match;
    }
    return visibleInspectorCookies[0];
  });

  const activeEvent = $derived.by(() => {
    if (!activeCookie || !selectedEventId) return null;
    return activeCookie.events.find((ev) => ev.id === selectedEventId) || null;
  });

  const activeVariant = $derived.by(() => {
    if (
      !activeCookie ||
      selectedDistinctIndex < 0 ||
      selectedDistinctIndex >= activeCookie.valueVariants.length
    ) {
      return null;
    }
    return activeCookie.valueVariants[selectedDistinctIndex];
  });

  const inspectedRawValue = $derived.by(() => {
    if (!activeCookie) return "";
    if (activeEvent) {
      return activeEvent.hasRes ? activeEvent.resValue : activeEvent.reqValue;
    }
    if (activeVariant) {
      return activeVariant.value;
    }
    return activeCookie.latestValue ?? "";
  });

  const inspectedUrlDecoded = $derived(tryUrlDecodeCookie(inspectedRawValue));
  const inspectedDisplayValue = $derived(
    urlDecodeInspector && inspectedUrlDecoded.changed
      ? inspectedUrlDecoded.decoded
      : inspectedRawValue
  );
  const inspectedStructured = $derived(
    inspectStructuredCookieValue(inspectedRawValue)
  );

  const inspectedAttributes = $derived.by(() => {
    if (!activeCookie) return null;
    if (activeEvent?.resCookie) {
      const ck = activeEvent.resCookie;
      return {
        domain: ck.domain || "",
        hostDomain: activeEvent.domain || "",
        path: ck.path || "",
        expires: ck.expires || "",
        maxAge: ck._maxAge ?? ck.maxAge ?? "",
        httpOnly: Boolean(ck.httpOnly),
        secure: Boolean(ck.secure),
        sameSite: ck.sameSite || "",
      };
    }
    if (activeVariant) {
      for (let i = activeCookie.events.length - 1; i >= 0; i--) {
        const ev = activeCookie.events[i];
        if (ev.hasRes && ev.resVariantIndex === activeVariant.index && ev.resCookie) {
          const ck = ev.resCookie;
          return {
            domain: ck.domain || "",
            hostDomain: ev.domain || "",
            path: ck.path || "",
            expires: ck.expires || "",
            maxAge: ck._maxAge ?? ck.maxAge ?? "",
            httpOnly: Boolean(ck.httpOnly),
            secure: Boolean(ck.secure),
            sameSite: ck.sameSite || "",
          };
        }
      }
    }
    return activeCookie.latestAttributes;
  });

  // View B derived rows & columns
  const matrixEntries = $derived.by(() => {
    if (!onlyCookieEntries) return filteredEntries;
    return filteredEntries.filter(
      (e) =>
        (e.requestCookies && e.requestCookies.length > 0) ||
        (e.responseCookies && e.responseCookies.length > 0)
    );
  });

  const visibleMatrixCookieNames = $derived.by(() => {
    const q = matrixCookieFilter.trim().toLowerCase();
    return catalog.cookieNames.filter((name) => {
      if (deselectedMatrixCookies[name]) return false;
      if (q && !name.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  const matrixCellDecoded = $derived(
    tryUrlDecodeCookie(selectedMatrixCell?.value || "")
  );
  const matrixCellDisplayValue = $derived(
    urlDecodeMatrixCell && matrixCellDecoded.changed
      ? matrixCellDecoded.decoded
      : selectedMatrixCell?.value || ""
  );
  const matrixCellStructured = $derived(
    inspectStructuredCookieValue(selectedMatrixCell?.value || "")
  );

  function selectInspectorCookie(name) {
    selectedCookieName = name;
    selectedEventId = "";
    selectedDistinctIndex = -1;
  }

  function selectInspectorEvent(ev) {
    selectedEventId = selectedEventId === ev.id ? "" : ev.id;
    selectedDistinctIndex = -1;
  }

  let timelineContainerElem = $state(null);

  function formatSeqListCompact(seqs, maxItems = 3) {
    if (!seqs || seqs.length === 0) return "";
    const shown = seqs.slice(0, maxItems).map((n) => `#${n}`).join(",");
    return seqs.length > maxItems ? `${shown}+${seqs.length - maxItems}` : shown;
  }

  function formatVariantOriginBadge(variant) {
    const parts = [];
    if (variant.setSeqs.length > 0) {
      parts.push(`Set ${formatSeqListCompact(variant.setSeqs, 2)}`);
    }
    if (variant.reqSeqs.length > 0) {
      parts.push(`Req ${formatSeqListCompact(variant.reqSeqs, 2)}`);
    }
    return parts.join(" / ");
  }

  function formatVariantPreview(val) {
    if (!val) return "(empty)";
    const text = urlDecodeInspector ? tryUrlDecodeCookie(val).decoded : val;
    return truncateText(text, 18);
  }

  function selectDistinctValue(idx) {
    selectedEventId = "";
    const nextIdx = selectedDistinctIndex === idx ? -1 : idx;
    selectedDistinctIndex = nextIdx;

    if (nextIdx >= 0 && activeCookie && timelineContainerElem) {
      const targetEventId = activeCookie.valueVariants[nextIdx]?.firstEventId;
      if (targetEventId) {
        queueMicrotask(() => {
          const safeId =
            typeof CSS !== "undefined" && typeof CSS.escape === "function"
              ? CSS.escape(targetEventId)
              : targetEventId.replace(/"/g, '\\"');
          const row = timelineContainerElem?.querySelector(
            `[data-event-id="${safeId}"]`
          );
          if (row && typeof row.scrollIntoView === "function") {
            row.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }
        });
      }
    }
  }

  async function copyText(text, key) {
    try {
      if (globalThis.navigator?.clipboard?.writeText) {
        await globalThis.navigator.clipboard.writeText(text ?? "");
      } else {
        const ta = document.createElement("textarea");
        ta.value = text ?? "";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      copiedKey = key;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copiedKey = "";
      }, 1500);
    } catch (err) {
      console.warn("Clipboard copy failed:", err);
    }
  }

  function isCookieTruncated(name) {
    return manualTruncatedOverrides[name] ?? true;
  }

  function toggleValueTruncation(name) {
    manualTruncatedOverrides[name] = !isCookieTruncated(name);
  }

  function toggleMatrixColumn(name) {
    deselectedMatrixCookies[name] = !deselectedMatrixCookies[name];
  }

  function selectAllMatrixColumns() {
    deselectedMatrixCookies = {};
  }

  function clearAllMatrixColumns() {
    const next = {};
    for (let i = 0; i < catalog.cookieNames.length; i++) {
      next[catalog.cookieNames[i]] = true;
    }
    deselectedMatrixCookies = next;
  }

  function openMatrixCellDetail(entry, name, direction, value) {
    const resCookie =
      direction === "Response"
        ? entry.responseCookies?.find((c) => c.name === name) || null
        : null;
    selectedMatrixCell = {
      entryId: getEntryId(entry),
      sequenceNumber: entry.sequenceNumber,
      method: entry.method,
      status: entry.status,
      domain: entry.domain,
      path: entry.path,
      timestamp: entry.timestamp,
      name,
      direction,
      value,
      resCookie,
    };
  }

  function getResponseCookieForEntry(entry, name) {
    if (!entry.responseCookies || entry.responseCookies.length === 0) return null;
    for (let i = 0; i < entry.responseCookies.length; i++) {
      if (entry.responseCookies[i]?.name === name) {
        return entry.responseCookies[i];
      }
    }
    return null;
  }

  function formatShortTime(ts) {
    if (!ts || typeof ts !== "string") return "";
    const spaceIdx = ts.indexOf(" ");
    return spaceIdx !== -1 ? ts.slice(spaceIdx + 1) : ts;
  }

  function actionBadgeMeta(action) {
    switch (action) {
      case "set-new":
        return {
          label: "Set-Cookie (New)",
          cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200",
        };
      case "set-changed":
        return {
          label: "Set-Cookie (Updated)",
          cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200",
        };
      case "deleted":
        return {
          label: "Set-Cookie (Cleared)",
          cls: "bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200",
        };
      case "set-same":
        return {
          label: "Set-Cookie",
          cls: "bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200",
        };
      default:
        return {
          label: "Request Sent",
          cls: "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200",
        };
    }
  }

  function handleCookieExportCSV() {
    const names = visibleMatrixCookieNames;
    const rows = matrixEntries.map((entry) => [
      entry.path,
      entry.domain,
      entry.type,
      entry.status,
      entry.method,
      entry.timestamp,
      ...names.flatMap((name) => [
        entry.requestCookieMap?.[name] ?? "",
        entry.responseCookieMap?.[name] ?? "",
      ]),
    ]);

    exportToCSV(
      rows,
      [
        "Path",
        "Domain",
        "Type",
        "Status",
        "Method",
        "Timestamp",
        ...names.flatMap((name) => [`${name}(Req)`, `${name}(Res)`]),
      ],
      logFilename,
      "_cookies"
    );
  }
</script>

<div class="text-gray-900 dark:text-gray-200">
  {#if !hasSelectedTypes || filteredEntries.length === 0}
    <div id="analyzeCookieDisplay">
      <p class="text-gray-500 dark:text-gray-400">No data to display.</p>
    </div>
  {:else}
    <!-- Sub-Tab Switcher (View A: Cookie Inspector | View B: Request × Cookie Matrix) -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-gray-200 dark:border-gray-700"
    >
      <div
        class="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 p-1"
        role="tablist"
        aria-label="Cookie view modes"
      >
        <button
          type="button"
          role="tab"
          data-testid="cookie-subtab-inspector"
          aria-selected={viewMode === "inspector"}
          onclick={() => (viewMode = "inspector")}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors {viewMode ===
          'inspector'
            ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'}"
        >
          <ListOutline class="w-3.5 h-3.5" />
          Cookie Inspector
          <span
            class="ml-1 px-1.5 py-0.5 text-[11px] rounded-full bg-gray-200/80 dark:bg-gray-600 text-gray-700 dark:text-gray-200"
          >
            {catalog.cookies.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          data-testid="cookie-subtab-matrix"
          aria-selected={viewMode === "matrix"}
          onclick={() => (viewMode = "matrix")}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors {viewMode ===
          'matrix'
            ? 'bg-white dark:bg-gray-700 text-primary-600 dark:text-primary-400 shadow-sm'
            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'}"
        >
          <TableColumnOutline class="w-3.5 h-3.5" />
          Request × Cookie Matrix
          <span
            class="ml-1 px-1.5 py-0.5 text-[11px] rounded-full bg-gray-200/80 dark:bg-gray-600 text-gray-700 dark:text-gray-200"
          >
            {catalog.entriesWithCookiesCount}/{filteredEntries.length}
          </span>
        </button>
      </div>

      <div class="flex items-center gap-2">
        <Button size="xs" onclick={handleCookieExportCSV}>
          <FileCsvOutline class="w-4 h-4 me-1.5" />Export Data to CSV
        </Button>
      </div>
    </div>

    {#if viewMode === "inspector"}
      <!-- ==================== VIEW A: COOKIE INSPECTOR ==================== -->
      <div data-testid="cookie-inspector-view">
        {#if catalog.cookies.length === 0}
          <div
            class="p-6 text-center rounded-lg border border-dashed border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400"
          >
            No cookies (Request Cookie / Set-Cookie) found in the currently filtered entries.
          </div>
        {:else}
          <div class="grid grid-cols-12 gap-4">
            <!-- Left Pane: Cookie List -->
            <div
              class="col-span-12 lg:col-span-4 flex flex-col rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/60 overflow-hidden"
            >
              <div class="p-2.5 border-b border-gray-200 dark:border-gray-700 space-y-2">
                <div class="relative">
                  <div
                    class="absolute inset-y-0 start-0 flex items-center ps-2.5 pointer-events-none"
                  >
                    <SearchOutline class="w-3.5 h-3.5 text-gray-400" />
                  </div>
                  <input
                    type="text"
                    bind:value={cookieSearch}
                    placeholder="Search cookie name, value, or domain..."
                    class="block w-full ps-8 pe-7 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-primary-500 focus:border-primary-500"
                  />
                  {#if cookieSearch}
                    <button
                      type="button"
                      onclick={() => (cookieSearch = "")}
                      class="absolute inset-y-0 end-0 flex items-center pe-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                      aria-label="Clear cookie search"
                    >
                      <CloseOutline class="w-3 h-3" />
                    </button>
                  {/if}
                </div>

                <div class="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onclick={() => (inspectorFilter = "all")}
                    class="px-2 py-0.5 text-[11px] rounded-full border transition-colors {inspectorFilter ===
                    'all'
                      ? 'bg-primary-600 text-white border-primary-600'
                      : 'bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'}"
                  >
                    All ({catalog.cookies.length})
                  </button>
                  <button
                    type="button"
                    onclick={() => (inspectorFilter = "set-cookie")}
                    class="px-2 py-0.5 text-[11px] rounded-full border transition-colors {inspectorFilter ===
                    'set-cookie'
                      ? 'bg-primary-600 text-white border-primary-600'
                      : 'bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'}"
                  >
                    Set-Cookie ({setCookieItemsCount})
                  </button>
                  <button
                    type="button"
                    onclick={() => (inspectorFilter = "changed")}
                    class="px-2 py-0.5 text-[11px] rounded-full border transition-colors {inspectorFilter ===
                    'changed'
                      ? 'bg-primary-600 text-white border-primary-600'
                      : 'bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'}"
                  >
                    Changed / Cleared ({changedItemsCount})
                  </button>
                </div>
              </div>

              <div class="overflow-y-auto max-h-[56vh] divide-y divide-gray-200 dark:divide-gray-700">
                {#if visibleInspectorCookies.length === 0}
                  <div class="p-4 text-xs text-center text-gray-500 dark:text-gray-400">
                    No matching cookies found.
                  </div>
                {:else}
                  {#each visibleInspectorCookies as item (item.name)}
                    {@const isSelected = activeCookie?.name === item.name}
                    <button
                      type="button"
                      onclick={() => selectInspectorCookie(item.name)}
                      class="w-full text-left p-2.5 transition-colors {isSelected
                        ? 'bg-primary-50 dark:bg-gray-700/90 border-l-4 border-l-primary-600'
                        : 'bg-white dark:bg-gray-800/40 hover:bg-gray-100 dark:hover:bg-gray-700/50 border-l-4 border-l-transparent'}"
                    >
                      <div class="flex items-start justify-between gap-1.5">
                        <span
                          class="font-semibold text-xs text-gray-900 dark:text-white break-all"
                          title={item.name}
                        >
                          {item.name}
                        </span>
                        <div class="flex shrink-0 items-center gap-1">
                          {#if item.setCookieCount > 0}
                            <span
                              class="px-1.5 py-0.5 text-[10px] font-medium rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
                            >
                              Set
                            </span>
                          {/if}
                          {#if item.hasValueChanged}
                            <span
                              class="px-1.5 py-0.5 text-[10px] font-medium rounded bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200"
                            >
                              Changed
                            </span>
                          {/if}
                          {#if item.wasDeleted}
                            <span
                              class="px-1.5 py-0.5 text-[10px] font-medium rounded bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200"
                            >
                              Cleared
                            </span>
                          {/if}
                        </div>
                      </div>

                      <div
                        class="mt-1 font-mono text-[11px] text-gray-600 dark:text-gray-300 truncate"
                        title={item.latestValue}
                      >
                        {item.latestValue !== "" ? item.latestValue : "(empty value)"}
                      </div>

                      <div
                        class="mt-1.5 flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400"
                      >
                        <span class="truncate max-w-[60%]" title={item.domains.join(", ")}>
                          {item.domains.join(", ")}
                        </span>
                        <span class="shrink-0">
                          Req: <b>{item.requestCount}</b> / Res: <b>{item.setCookieCount}</b>
                        </span>
                      </div>
                    </button>
                  {/each}
                {/if}
              </div>
            </div>

            <!-- Right Pane: Selected Cookie Value & Lifecycle Inspector -->
            <div class="col-span-12 lg:col-span-8 space-y-3">
              {#if activeCookie}
                <!-- Cookie Header & Summary -->
                <div
                  class="p-3.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                >
                  <div class="flex flex-wrap items-start justify-between gap-2 mb-2.5">
                    <div>
                      <div class="flex items-center gap-2 flex-wrap">
                        <h3 class="text-base font-bold text-gray-900 dark:text-white break-all">
                          {activeCookie.name}
                        </h3>
                        <button
                          type="button"
                          onclick={() => copyText(activeCookie.name, "cookie-name")}
                          class="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                          title="Copy cookie name"
                        >
                          {#if copiedKey === "cookie-name"}
                            <CheckOutline class="w-3 h-3 text-emerald-600" />Copied
                          {:else}
                            <FileCopyOutline class="w-3 h-3" />Name
                          {/if}
                        </button>
                      </div>
                      <div class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                        Domains:
                        <span class="text-gray-800 dark:text-gray-200 font-medium">
                          {activeCookie.domains.join(", ")}
                        </span>
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        class="px-2 py-1 rounded bg-blue-50 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200"
                      >
                        Sent: <b>{activeCookie.requestCount}</b>
                      </span>
                      <span
                        class="px-2 py-1 rounded bg-emerald-50 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
                      >
                        Set-Cookie: <b>{activeCookie.setCookieCount}</b>
                      </span>
                      <span
                        class="px-2 py-1 rounded bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200"
                      >
                        Unique Values: <b>{activeCookie.distinctValues.length}</b>
                      </span>
                    </div>
                  </div>

                  <!-- Distinct Values Quick Switcher (when multiple values exist) -->
                  {#if activeCookie.valueVariants.length > 1}
                    <div class="mb-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                      <span class="text-gray-500 dark:text-gray-400">Observed Values:</span>
                      <button
                        type="button"
                        onclick={() => {
                          selectedEventId = "";
                          selectedDistinctIndex = -1;
                        }}
                        class="px-2 py-0.5 rounded border text-[11px] transition-colors {!activeEvent &&
                        selectedDistinctIndex === -1
                          ? 'bg-primary-600 text-white border-primary-600'
                          : 'bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'}"
                      >
                        Latest
                      </button>
                      {#each activeCookie.valueVariants as variant (variant.index)}
                        {@const isVariantActive = selectedDistinctIndex === variant.index}
                        {@const originSummary = formatVariantOriginBadge(variant)}
                        <button
                          type="button"
                          data-testid="cookie-variant-badge-{variant.index}"
                          onclick={() => selectDistinctValue(variant.index)}
                          class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] transition-colors {isVariantActive
                            ? 'bg-amber-500 text-gray-950 border-amber-500 font-semibold shadow-sm'
                            : 'bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600'}"
                          title="{variant.label} ({originSummary}): {variant.value || '(empty)'}"
                        >
                          <span
                            class="px-1 rounded text-[10px] font-bold {isVariantActive
                              ? 'bg-gray-900/20 text-gray-950'
                              : 'bg-gray-200 dark:bg-gray-600 text-gray-800 dark:text-gray-100'}"
                          >
                            {variant.label}
                          </span>
                          <span class="font-mono max-w-[130px] truncate">
                            {formatVariantPreview(variant.value)}
                          </span>
                          {#if originSummary}
                            <span
                              class="text-[10px] {isVariantActive
                                ? 'text-gray-900/90'
                                : 'text-gray-500 dark:text-gray-300'}"
                            >
                              ({originSummary})
                            </span>
                          {/if}
                        </button>
                      {/each}
                    </div>
                  {/if}

                  <!-- Value Box Toolbar -->
                  <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div class="flex flex-wrap items-center gap-2 text-xs">
                      <span class="font-semibold text-gray-700 dark:text-gray-300">
                        Cookie Value
                      </span>
                      {#if activeEvent}
                        <span
                          class="px-1.5 py-0.5 text-[11px] rounded bg-primary-100 text-primary-800 dark:bg-primary-900/50 dark:text-primary-200"
                        >
                          Entry #{activeEvent.sequenceNumber} ({activeEvent.hasRes
                            ? "Response Set-Cookie"
                            : "Request Cookie"})
                        </span>
                        <button
                          type="button"
                          onclick={() => (selectedEventId = "")}
                          class="text-[11px] text-primary-600 dark:text-primary-400 hover:underline"
                        >
                          Reset to Latest
                        </button>
                      {:else if activeVariant}
                        <span
                          data-testid="active-variant-origin-banner"
                          class="px-2 py-0.5 text-[11px] font-medium rounded bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200 border border-amber-300 dark:border-amber-500/40"
                        >
                          Highlighting {activeVariant.label}
                          {#if activeVariant.setSeqs.length > 0}
                            · Set-Cookie: {activeVariant.setSeqs.map((n) => `#${n}`).join(", ")}
                          {/if}
                          {#if activeVariant.reqSeqs.length > 0}
                            · Sent: {activeVariant.reqSeqs.map((n) => `#${n}`).join(", ")}
                          {/if}
                        </span>
                        <button
                          type="button"
                          onclick={() => (selectedDistinctIndex = -1)}
                          class="text-[11px] text-primary-600 dark:text-primary-400 hover:underline"
                        >
                          Clear
                        </button>
                      {/if}
                      <span class="text-[11px] text-gray-400">
                        ({inspectedDisplayValue.length} chars)
                      </span>
                    </div>

                    <div class="flex items-center gap-2">
                      {#if inspectedUrlDecoded.changed}
                        <label
                          class="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none text-gray-700 dark:text-gray-300"
                        >
                          <input
                            type="checkbox"
                            bind:checked={urlDecodeInspector}
                            class="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                          />
                          URL Decode
                        </label>
                      {/if}

                      <button
                        type="button"
                        onclick={() => copyText(inspectedDisplayValue, "inspector-value")}
                        class="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100 hover:bg-gray-200 dark:hover:bg-gray-600 border border-gray-300 dark:border-gray-600"
                      >
                        {#if copiedKey === "inspector-value"}
                          <CheckOutline class="w-3.5 h-3.5 text-emerald-600" />Copied!
                        {:else}
                          <FileCopyOutline class="w-3.5 h-3.5" />Copy Value
                        {/if}
                      </button>
                    </div>
                  </div>

                  <!-- Full Value Display -->
                  <div
                    data-testid="inspector-cookie-value"
                    class="p-3 rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 font-mono text-xs text-gray-900 dark:text-gray-100 break-all whitespace-pre-wrap max-h-36 overflow-y-auto select-all"
                  >
                    {inspectedDisplayValue !== "" ? inspectedDisplayValue : "(empty value)"}
                  </div>

                  <!-- Structured JWT / JSON Auto-Preview -->
                  {#if inspectedStructured.kind}
                    <div
                      class="mt-2.5 p-2.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30"
                    >
                      <div class="flex items-center justify-between mb-1">
                        <span
                          class="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300 uppercase"
                        >
                          {inspectedStructured.kind === "jwt"
                            ? "Decoded JWT (Header & Payload)"
                            : "Decoded JSON"}
                        </span>
                        <button
                          type="button"
                          onclick={() =>
                            copyText(inspectedStructured.formatted, "inspector-structured")}
                          class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
                        >
                          {#if copiedKey === "inspector-structured"}
                            <CheckOutline class="w-3 h-3" />Copied
                          {:else}
                            <FileCopyOutline class="w-3 h-3" />Copy JSON
                          {/if}
                        </button>
                      </div>
                      <pre
                        class="font-mono text-[11px] text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-all max-h-40 overflow-y-auto">{inspectedStructured.formatted}</pre>
                    </div>
                  {/if}

                  <!-- Set-Cookie Attributes Summary -->
                  {#if inspectedAttributes}
                    <div
                      class="mt-3 pt-2.5 border-t border-gray-200 dark:border-gray-700 flex flex-wrap items-center gap-2 text-xs"
                    >
                      <span class="font-semibold text-gray-600 dark:text-gray-400">
                        Set-Cookie Attributes:
                      </span>
                      <span
                        class="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200"
                      >
                        Domain:
                        <b>
                          {inspectedAttributes.domain ||
                            `host-only (${inspectedAttributes.hostDomain})`}
                        </b>
                      </span>
                      <span
                        class="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200"
                      >
                        Path: <b>{inspectedAttributes.path || "/"}</b>
                      </span>
                      <span
                        class="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200"
                        title={inspectedAttributes.expires
                          ? formatToLocalTime(inspectedAttributes.expires)
                          : ""}
                      >
                        Expires:
                        <b>
                          {inspectedAttributes.expires
                            ? formatGMTtoUTC(inspectedAttributes.expires)
                            : "(Session)"}
                        </b>
                      </span>
                      {#if inspectedAttributes.maxAge !== ""}
                        <span
                          class="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200"
                        >
                          Max-Age: <b>{inspectedAttributes.maxAge}s</b>
                        </span>
                      {/if}
                      <span
                        class="px-2 py-0.5 rounded font-medium {inspectedAttributes.httpOnly
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                          : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'}"
                      >
                        HttpOnly: {inspectedAttributes.httpOnly ? "ON" : "OFF"}
                      </span>
                      <span
                        class="px-2 py-0.5 rounded font-medium {inspectedAttributes.secure
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'}"
                      >
                        Secure: {inspectedAttributes.secure ? "ON" : "OFF"}
                      </span>
                      {#if inspectedAttributes.sameSite}
                        <span
                          class="px-2 py-0.5 rounded font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200"
                        >
                          SameSite={inspectedAttributes.sameSite}
                        </span>
                      {/if}
                    </div>
                  {/if}
                </div>

                <!-- Cookie Timeline Table -->
                <div
                  class="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden"
                >
                  <div
                    class="px-3.5 py-2 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between"
                  >
                    <h4 class="text-xs font-semibold text-gray-800 dark:text-gray-200">
                      Cookie Activity Timeline ({activeCookie.events.length} {activeCookie.events.length === 1 ? "entry" : "entries"})
                    </h4>
                  </div>

                  <div
                    bind:this={timelineContainerElem}
                    class="overflow-y-auto overflow-x-auto max-h-[34vh]"
                  >
                    <table class="w-full table-fixed min-w-[640px] text-xs border-collapse">
                      <thead
                        class="sticky top-0 z-10 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-b border-gray-200 dark:border-gray-600"
                      >
                        <tr>
                          <th class="py-1.5 px-1.5 text-center w-9">#</th>
                          <th class="py-1.5 px-1.5 text-left w-[7.25rem] whitespace-nowrap">Time</th>
                          <th class="py-1.5 px-1.5 text-left w-[10.5rem] whitespace-nowrap">Event</th>
                          <th class="py-1.5 px-1 text-center w-14">Method</th>
                          <th class="py-1.5 px-1 text-center w-12">Status</th>
                          <th class="py-1.5 px-2 text-left">Domain / Path</th>
                          <th class="py-1.5 px-2 text-left">Request Value</th>
                          <th class="py-1.5 px-2 text-left">Response (Set-Cookie)</th>
                          <th class="py-1.5 px-1 text-center w-10">Copy</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-gray-200 dark:divide-gray-700">
                        {#each activeCookie.events as ev (ev.id)}
                          {@const badge = actionBadgeMeta(ev.action)}
                          {@const isRowActive = selectedEventId === ev.id}
                          {@const matchesReqVariant =
                            activeVariant !== null &&
                            ev.hasReq &&
                            ev.reqVariantIndex === activeVariant.index}
                          {@const matchesResVariant =
                            activeVariant !== null &&
                            ev.hasRes &&
                            ev.resVariantIndex === activeVariant.index}
                          {@const matchesSelectedVariant =
                            matchesReqVariant || matchesResVariant}
                          {@const isDimmedByVariant =
                            activeVariant !== null && !matchesSelectedVariant}
                          {@const showVariantTags = activeCookie.valueVariants.length > 1}
                          {@const primaryVal = ev.hasRes ? ev.resValue : ev.reqValue}
                          <tr
                            data-event-id={ev.id}
                            data-variant-highlighted={matchesSelectedVariant ? "true" : "false"}
                            onclick={() => selectInspectorEvent(ev)}
                            class="cursor-pointer transition-all {isRowActive
                              ? 'bg-primary-50 dark:bg-primary-900/30 border-l-4 border-l-primary-500'
                              : matchesSelectedVariant
                                ? 'bg-amber-50 dark:bg-amber-500/20 border-l-4 border-l-amber-400 hover:bg-amber-100/80 dark:hover:bg-amber-500/30'
                                : isDimmedByVariant
                                  ? 'opacity-40 hover:opacity-75'
                                  : ev.hasRes
                                    ? 'bg-emerald-50/30 dark:bg-emerald-950/20 hover:bg-emerald-50/70 dark:hover:bg-emerald-900/30'
                                    : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'}"
                          >
                            <td
                              class="py-1.5 px-1.5 text-center truncate {matchesSelectedVariant
                                ? 'font-bold text-amber-700 dark:text-amber-300'
                                : 'text-gray-500'}"
                            >
                              {ev.sequenceNumber}
                            </td>
                            <td
                              class="py-1.5 px-1.5 font-mono whitespace-nowrap text-gray-600 dark:text-gray-300"
                              title={ev.timestamp}
                            >
                              {formatShortTime(ev.timestamp)}
                            </td>
                            <td class="py-1.5 px-1.5 whitespace-nowrap">
                              <span
                                class="inline-block px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap rounded {badge.cls}"
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td class="py-1.5 px-1 text-center font-medium truncate">
                              {ev.method}
                            </td>
                            <td
                              class="py-1.5 px-1 text-center {httpStatusCSSClass(ev.status)}"
                            >
                              {ev.status}
                            </td>
                            <td
                              class="py-1.5 px-2 truncate"
                              title={ev.url}
                            >
                              <span class="text-gray-500 dark:text-gray-400">{ev.domain}</span>{ev.path}
                            </td>
                            <td
                              class="py-1.5 px-2 font-mono truncate {matchesReqVariant
                                ? 'bg-amber-200/70 dark:bg-amber-400/25 font-semibold text-amber-950 dark:text-amber-100 rounded'
                                : ''}"
                              title={ev.reqValue}
                            >
                              {#if ev.hasReq}
                                {#if showVariantTags && ev.reqVariantLabel}
                                  <span
                                    class="mr-1 px-1 py-0.2 rounded text-[10px] font-sans font-bold {matchesReqVariant
                                      ? 'bg-amber-500 text-gray-900'
                                      : 'bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-200'}"
                                  >
                                    {ev.reqVariantLabel}
                                  </span>
                                {/if}
                                {ev.reqValue || "(empty)"}
                              {:else}
                                <span class="text-gray-400">-</span>
                              {/if}
                            </td>
                            <td
                              class="py-1.5 px-2 font-mono truncate {matchesResVariant
                                ? 'bg-amber-200/70 dark:bg-amber-400/25 font-semibold text-amber-950 dark:text-amber-100 rounded'
                                : ev.hasRes
                                  ? 'font-semibold text-emerald-800 dark:text-emerald-300'
                                  : 'text-gray-400'}"
                              title={ev.resValue}
                            >
                              {#if ev.hasRes}
                                {#if showVariantTags && ev.resVariantLabel}
                                  <span
                                    class="mr-1 px-1 py-0.2 rounded text-[10px] font-sans font-bold {matchesResVariant
                                      ? 'bg-amber-500 text-gray-900'
                                      : 'bg-emerald-200/80 dark:bg-emerald-800 text-emerald-900 dark:text-emerald-100'}"
                                  >
                                    {ev.resVariantLabel}
                                  </span>
                                {/if}
                                {ev.resValue || "(empty)"}
                              {:else}
                                -
                              {/if}
                            </td>
                            <td class="py-1.5 px-1 text-center">
                              <button
                                type="button"
                                onclick={(e) => {
                                  e.stopPropagation();
                                  copyText(primaryVal, `ev-${ev.id}`);
                                }}
                                class="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-600 dark:text-gray-300"
                                title="Copy value"
                                aria-label="Copy cookie value"
                              >
                                {#if copiedKey === `ev-${ev.id}`}
                                  <CheckOutline class="w-3.5 h-3.5 text-emerald-600" />
                                {:else}
                                  <FileCopyOutline class="w-3.5 h-3.5" />
                                {/if}
                              </button>
                            </td>
                          </tr>
                        {/each}
                      </tbody>
                    </table>
                  </div>
                </div>
              {/if}
            </div>
          </div>
        {/if}
      </div>
    {:else}
      <!-- ==================== VIEW B: REQUEST × COOKIE MATRIX ==================== -->
      <div data-testid="cookie-matrix-view">
        <!-- Matrix Filter & Column Toolbar -->
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-xs">
          <div class="flex flex-wrap items-center gap-3">
            <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                bind:checked={onlyCookieEntries}
                class="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
              />
              <span>
                Only entries with cookies ({catalog.entriesWithCookiesCount}/{filteredEntries.length})
              </span>
            </label>

            {#if catalog.cookieNames.length > 0}
              <div class="relative w-56">
                <div
                  class="absolute inset-y-0 start-0 flex items-center ps-2.5 pointer-events-none"
                >
                  <SearchOutline class="w-3.5 h-3.5 text-gray-400" />
                </div>
                <input
                  type="text"
                  bind:value={matrixCookieFilter}
                  placeholder="Filter cookie columns..."
                  class="block w-full ps-8 pe-6 py-1 text-xs rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
                {#if matrixCookieFilter}
                  <button
                    type="button"
                    onclick={() => (matrixCookieFilter = "")}
                    class="absolute inset-y-0 end-0 flex items-center pe-2 text-gray-400 hover:text-gray-600"
                    aria-label="Clear matrix column filter"
                  >
                    <CloseOutline class="w-3 h-3" />
                  </button>
                {/if}
              </div>

              <!-- Column Picker Popover -->
              <div class="relative">
                <button
                  type="button"
                  onclick={() => (columnSelectorOpen = !columnSelectorOpen)}
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 hover:bg-gray-100 dark:hover:bg-gray-600"
                >
                  <TableColumnOutline class="w-3.5 h-3.5" />
                  Columns ({visibleMatrixCookieNames.length}/{catalog.cookieNames.length})
                </button>

                {#if columnSelectorOpen}
                  <div
                    class="absolute left-0 mt-1 w-64 max-h-72 overflow-y-auto z-30 p-2 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800"
                  >
                    <div
                      class="flex items-center justify-between pb-1.5 mb-1.5 border-b border-gray-200 dark:border-gray-700"
                    >
                      <div class="flex gap-2">
                        <button
                          type="button"
                          onclick={selectAllMatrixColumns}
                          class="text-[11px] text-primary-600 dark:text-primary-400 hover:underline"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onclick={clearAllMatrixColumns}
                          class="text-[11px] text-gray-500 hover:underline"
                        >
                          Clear All
                        </button>
                      </div>
                      <button
                        type="button"
                        onclick={() => (columnSelectorOpen = false)}
                        class="text-gray-400 hover:text-gray-600"
                        aria-label="Close column selector"
                      >
                        <CloseOutline class="w-3 h-3" />
                      </button>
                    </div>
                    <div class="space-y-1">
                      {#each catalog.cookieNames as name (name)}
                        <label
                          class="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={!deselectedMatrixCookies[name]}
                            onchange={() => toggleMatrixColumn(name)}
                            class="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                          />
                          <span class="truncate text-xs" title={name}>{name}</span>
                        </label>
                      {/each}
                    </div>
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        </div>

        <!-- Selected Matrix Cell Value Inspector Bar -->
        {#if selectedMatrixCell}
          <div
            data-testid="matrix-cell-inspector"
            class="mb-2.5 p-3 rounded-lg border border-primary-200 dark:border-primary-800 bg-primary-50/40 dark:bg-gray-800"
          >
            <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <span class="font-bold text-gray-900 dark:text-white">
                  {selectedMatrixCell.name}
                </span>
                <span
                  class="px-1.5 py-0.5 text-[11px] font-medium rounded {selectedMatrixCell.direction ===
                  'Response'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                    : 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200'}"
                >
                  {selectedMatrixCell.direction === "Response"
                    ? "Response (Set-Cookie)"
                    : "Request"}
                </span>
                <span class="text-gray-500 dark:text-gray-400">
                  #{selectedMatrixCell.sequenceNumber} {selectedMatrixCell.method} {selectedMatrixCell.domain}{selectedMatrixCell.path}
                </span>
              </div>

              <div class="flex items-center gap-2">
                {#if matrixCellDecoded.changed}
                  <label class="inline-flex items-center gap-1 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      bind:checked={urlDecodeMatrixCell}
                      class="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                    />
                    URL Decode
                  </label>
                {/if}
                <button
                  type="button"
                  onclick={() => copyText(matrixCellDisplayValue, "matrix-cell")}
                  class="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 hover:bg-gray-100"
                >
                  {#if copiedKey === "matrix-cell"}
                    <CheckOutline class="w-3 h-3 text-emerald-600" />Copied!
                  {:else}
                    <FileCopyOutline class="w-3 h-3" />Copy
                  {/if}
                </button>
                <button
                  type="button"
                  onclick={() => (selectedMatrixCell = null)}
                  class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                  aria-label="Close cell detail"
                >
                  <CloseOutline class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div
              class="p-2 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono text-xs break-all whitespace-pre-wrap max-h-28 overflow-y-auto select-all"
            >
              {matrixCellDisplayValue || "(empty value)"}
            </div>

            {#if matrixCellStructured.kind}
              <pre
                class="mt-1.5 p-2 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 font-mono text-[11px] whitespace-pre-wrap break-all max-h-32 overflow-y-auto">{matrixCellStructured.formatted}</pre>
            {/if}

            {#if selectedMatrixCell.resCookie}
              {@const rc = selectedMatrixCell.resCookie}
              <div class="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300">
                <span>Domain: <b>{rc.domain || `host-only (${selectedMatrixCell.domain})`}</b></span>
                <span>Path: <b>{rc.path || "/"}</b></span>
                <span>
                  Expires:
                  <b>{rc.expires ? formatGMTtoUTC(rc.expires) : "(Session)"}</b>
                </span>
                {#if rc._maxAge}
                  <span>Max-Age: <b>{rc._maxAge}s</b></span>
                {/if}
                <span>HttpOnly: <b>{rc.httpOnly ? "ON" : "OFF"}</b></span>
                <span>Secure: <b>{rc.secure ? "ON" : "OFF"}</b></span>
                {#if rc.sameSite}
                  <span>SameSite: <b>{rc.sameSite}</b></span>
                {/if}
              </div>
            {/if}
          </div>
        {/if}

        <div id="analyzeCookieDisplay">
          {#if matrixEntries.length === 0}
            <p class="p-4 text-gray-500 dark:text-gray-400">
              No matching entries to display (uncheck "Only entries with cookies" to show all requests).
            </p>
          {:else}
            <table>
              <thead
                class="text-gray-900 dark:text-gray-200 border-b border-solid border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800"
              >
                <tr>
                  <th class="path bg-gray-100 dark:bg-gray-800" rowspan="2">
                    Path
                    {#if catalog.hasLongPath}
                      <button
                        type="button"
                        onclick={() => (isPathTruncated = !isPathTruncated)}
                        aria-label="Toggle path truncation"
                      >
                        {#if isPathTruncated}
                          <ChevronDoubleRightOutline class="w-3.5 h-3.5" />
                        {:else}
                          <ChevronDoubleLeftOutline class="w-3.5 h-3.5" />
                        {/if}
                      </button>
                    {/if}
                  </th>
                  <th class="domain bg-gray-100 dark:bg-gray-800" rowspan="2">
                    Domain
                    {#if catalog.hasLongDomain}
                      <button
                        type="button"
                        onclick={() => (isDomainTruncated = !isDomainTruncated)}
                        aria-label="Toggle domain truncation"
                      >
                        {#if isDomainTruncated}
                          <ChevronDoubleRightOutline class="w-3.5 h-3.5" />
                        {:else}
                          <ChevronDoubleLeftOutline class="w-3.5 h-3.5" />
                        {/if}
                      </button>
                    {/if}
                  </th>
                  <th class="type bg-gray-100 dark:bg-gray-800" rowspan="2">Type</th>
                  <th class="status bg-gray-100 dark:bg-gray-800" rowspan="2">Status</th>
                  <th class="method bg-gray-100 dark:bg-gray-800" rowspan="2">Method</th>
                  <th class="timestamp bg-gray-100 dark:bg-gray-800" rowspan="2">
                    Timestamp
                    {#if catalog.hasLongTimestamp}
                      <button
                        type="button"
                        onclick={() => (isTimestampTruncated = !isTimestampTruncated)}
                        aria-label="Toggle timestamp truncation"
                      >
                        {#if isTimestampTruncated}
                          <ChevronDoubleRightOutline class="w-3.5 h-3.5" />
                        {:else}
                          <ChevronDoubleLeftOutline class="w-3.5 h-3.5" />
                        {/if}
                      </button>
                    {/if}
                  </th>
                  {#each visibleMatrixCookieNames as name (name)}
                    {@const truncated = isCookieTruncated(name)}
                    <th
                      colspan="2"
                      class="cookie-group-header bg-gray-100 dark:bg-gray-800 border-l border-gray-300 dark:border-gray-600"
                    >
                      {#if catalog.hasLongValue[name]}
                        <span title={name}>
                          {truncated ? truncateText(name, 20) : name}
                        </span>
                        <button
                          type="button"
                          onclick={() => toggleValueTruncation(name)}
                          aria-label="Toggle value truncation for {name}"
                        >
                          {#if truncated}
                            <ChevronDoubleRightOutline class="w-3.5 h-3.5" />
                          {:else}
                            <ChevronDoubleLeftOutline class="w-3.5 h-3.5" />
                          {/if}
                        </button>
                      {:else}
                        {name}
                      {/if}
                    </th>
                  {/each}
                </tr>
                <tr>
                  {#each visibleMatrixCookieNames as name (name)}
                    <th
                      class="sub-col bg-gray-50 dark:bg-gray-700 border-l border-gray-300 dark:border-gray-600 text-xs"
                    >
                      Request
                    </th>
                    <th class="sub-col bg-gray-50 dark:bg-gray-700 text-xs">
                      Response
                    </th>
                  {/each}
                </tr>
              </thead>
              <tbody
                class="text-gray-900 dark:text-gray-300 divide-y divide-gray-200 dark:divide-gray-700"
              >
                {#each matrixEntries as entry (getEntryId(entry))}
                  <tr class="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                    <th class="path bg-white dark:bg-gray-900">
                      {#if entry.path.length > 30}
                        <span title={entry.url}>
                          {isPathTruncated
                            ? truncateText(entry.path, 30)
                            : entry.path}
                        </span>
                      {:else}
                        <span title={entry.url}>{entry.path}</span>
                      {/if}
                    </th>
                    <th class="domain">
                      {#if entry.domain.length > 30}
                        <span title={entry.domain}>
                          {isDomainTruncated
                            ? truncateText(entry.domain, 30)
                            : entry.domain}
                        </span>
                      {:else}
                        {entry.domain}
                      {/if}
                    </th>
                    <th class="type"><span>{entry.type}</span></th>
                    <th class="status {httpStatusCSSClass(entry.status)}">
                      {entry.status}
                    </th>
                    <th class="method {entry.method}">
                      <span>{entry.method}</span>
                    </th>
                    <th class="timestamp">
                      {#if entry.timestamp.length > 10}
                        <span title={entry.timestamp}>
                          {isTimestampTruncated
                            ? truncateText(entry.timestamp, 10)
                            : entry.timestamp}
                        </span>
                      {:else}
                        {entry.timestamp}
                      {/if}
                    </th>
                    {#each visibleMatrixCookieNames as name (name)}
                      {@const hasReq =
                        entry.requestCookieMap && name in entry.requestCookieMap}
                      {@const reqVal = hasReq ? entry.requestCookieMap[name] : ""}
                      {@const resCookie = getResponseCookieForEntry(entry, name)}
                      {@const hasRes = Boolean(resCookie)}
                      {@const resVal = hasRes
                        ? resCookie.value ?? ""
                        : entry.responseCookieMap?.[name] ?? ""}
                      {@const deleted = hasRes && isCookieDeletion(resCookie)}
                      {@const truncated = isCookieTruncated(name)}
                      <td
                        onclick={() =>
                          hasReq &&
                          openMatrixCellDetail(entry, name, "Request", reqVal)}
                        class="border-l border-gray-200 dark:border-gray-700 font-mono {hasReq
                          ? 'cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/30'
                          : ''}"
                      >
                        {#if hasReq}
                          {#if reqVal.length > 20}
                            <span title={reqVal}>
                              {truncated ? truncateText(reqVal, 20) : reqVal}
                            </span>
                          {:else}
                            {reqVal || "(empty)"}
                          {/if}
                        {/if}
                      </td>
                      <td
                        onclick={() =>
                          (hasRes || resVal) &&
                          openMatrixCellDetail(entry, name, "Response", resVal)}
                        class="font-mono {hasRes || resVal
                          ? deleted
                            ? 'cursor-pointer bg-red-50/70 dark:bg-red-950/40 text-red-800 dark:text-red-300 font-medium hover:bg-red-100/80'
                            : 'cursor-pointer bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-300 font-medium hover:bg-emerald-100/80'
                          : ''}"
                      >
                        {#if hasRes || resVal}
                          {#if resVal.length > 20}
                            <span title={resVal}>
                              {truncated ? truncateText(resVal, 20) : resVal}
                            </span>
                          {:else}
                            {resVal || (deleted ? "(cleared)" : "(empty)")}
                          {/if}
                        {/if}
                      </td>
                    {/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  #analyzeCookieDisplay {
    max-height: 55vh;
    overflow: auto;
    border: 1px solid rgba(156, 163, 175, 0.3);
    border-radius: 0.5rem;
  }

  #analyzeCookieDisplay table {
    border-collapse: separate;
    border-spacing: 0;
    width: 100%;
  }

  #analyzeCookieDisplay th,
  #analyzeCookieDisplay td {
    padding: 4px 8px;
    text-align: left;
    white-space: nowrap;
    border-bottom: 1px solid rgba(156, 163, 175, 0.25);
  }

  #analyzeCookieDisplay thead {
    position: sticky;
    top: 0;
    z-index: 10;
  }

  #analyzeCookieDisplay th.path {
    position: sticky;
    left: 0;
    z-index: 5;
    border-right: 1px solid rgba(156, 163, 175, 0.3);
  }

  #analyzeCookieDisplay thead th.path {
    z-index: 15;
    width: 8em;
  }

  #analyzeCookieDisplay thead th.domain {
    width: 8em;
  }

  #analyzeCookieDisplay thead th.timestamp {
    width: 12em;
  }

  #analyzeCookieDisplay thead th.method {
    width: 6em;
    text-align: center;
  }

  #analyzeCookieDisplay thead th.status {
    width: 4.5em;
    text-align: center;
  }

  #analyzeCookieDisplay thead th.type {
    width: 8em;
    text-align: center;
  }

  #analyzeCookieDisplay thead th.cookie-group-header {
    text-align: center;
  }

  #analyzeCookieDisplay thead th > * {
    display: inline-block;
    vertical-align: middle;
  }

  #analyzeCookieDisplay thead th button {
    margin-left: 4px;
  }

  #analyzeCookieDisplay tbody th {
    font-weight: normal;
  }

  #analyzeCookieDisplay tbody th.timestamp,
  #analyzeCookieDisplay tbody th.method,
  #analyzeCookieDisplay tbody th.type,
  #analyzeCookieDisplay tbody th.status {
    text-align: center;
  }
</style>
