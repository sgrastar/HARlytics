<script>
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import {
    truncateText,
    formatTime,
    formatBytes,
    exportToCSV,
    getEntryId,
  } from "$lib/utils";
  import { computeWaterfallBounds } from "$lib/harProcessor";
  import { Button, Card, Radio, Tooltip } from "flowbite-svelte";
  import { FileCsvOutline, QuestionCircleSolid } from "flowbite-svelte-icons";
  import EntryRow from "$lib/components/EntryRowGeneral.svelte";
  import VirtualEntryList from "$lib/components/VirtualEntryList.svelte";

  let {
    entries = [],
    pages = [],
    logFilename = "",
    hasPriority = false,
    isPathTruncated = $bindable(true),
    isDomainTruncated = $bindable(true),
  } = $props();

  const ROW_BASE_HEIGHT = 27;
  const DEFAULT_EXPANDED_PANEL_HEIGHT = 340;
  const VIRTUALIZE_THRESHOLD = 100;

  let viewMode = $state("entry");
  let windowWidth = $state(1200);

  let selectedEntryIds = new SvelteSet();
  let selectedTabs = new SvelteMap();
  let detailHeights = new SvelteMap();

  const hasPagesInfo = $derived(Array.isArray(pages) && pages.length > 0);
  const showByPage = $derived(viewMode === "page" && hasPagesInfo);

  // Reset expanded rows whenever the entries dataset changes
  let prevEntriesLength = -1;
  let prevFirstEntry = null;
  $effect(() => {
    const firstEntry = entries[0] ?? null;
    if (prevEntriesLength !== entries.length || prevFirstEntry !== firstEntry) {
      prevEntriesLength = entries.length;
      prevFirstEntry = firstEntry;
      selectedEntryIds.clear();
      selectedTabs.clear();
      detailHeights.clear();
    }
  });

  $effect(() => {
    if (!hasPagesInfo && viewMode === "page") {
      viewMode = "entry";
    }
  });

  // Precompute waterfall timeline bounds once in O(N) instead of O(N^2) across rows
  const waterfallBounds = $derived(computeWaterfallBounds(entries));

  // Group entries by pageref once in O(N) when Page View is active
  const entriesByPage = $derived.by(() => {
    const map = new Map();
    if (!showByPage) return map;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const list = map.get(entry.pageref);
      if (list) list.push(entry);
      else map.set(entry.pageref, [entry]);
    }
    return map;
  });

  function toggleEntryDetails(entry) {
    const entryId = getEntryId(entry);
    if (selectedEntryIds.has(entryId)) {
      selectedEntryIds.delete(entryId);
      selectedTabs.delete(entryId);
      detailHeights.delete(entryId);
    } else {
      selectedEntryIds.add(entryId);
      selectedTabs.set(entryId, "Headers");
    }
  }

  function handleKeyDown(event, entry) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggleEntryDetails(entry);
    }
  }

  function selectTab(entryId, tab) {
    selectedTabs.set(entryId, tab);
  }

  function handleDetailHeightChange(entryId, panelHeight) {
    if (detailHeights.get(entryId) !== panelHeight) {
      detailHeights.set(entryId, panelHeight);
    }
  }

  function getRowHeight(entry) {
    const id = getEntryId(entry);
    if (!selectedEntryIds.has(id)) return ROW_BASE_HEIGHT;
    return ROW_BASE_HEIGHT + (detailHeights.get(id) ?? DEFAULT_EXPANDED_PANEL_HEIGHT);
  }

  function formatPageLoad(page) {
    const onLoad = page?.pageTimings?.onLoad;
    return typeof onLoad === "number" && onLoad >= 0 ? formatTime(onLoad) : "N/A";
  }

  function handleDetailExportCSV() {
    const csvRows = entries.map((entry) => {
      const t = entry.timings || {};
      return [
        entry.sequenceNumber,
        entry.pageref !== undefined ? entry.pageref : "",
        entry.path,
        entry.domain,
        entry.method,
        entry.status,
        entry.type,
        entry.responseMimeType,
        entry.timestamp,
        (entry.time || 0).toFixed(0),
        formatTime(entry.time || 0),
        entry.responseContentLength !== undefined ? entry.responseContentLength : "",
        entry.responseContentLength !== undefined
          ? formatBytes(entry.responseContentLength)
          : "",
        entry.age !== null ? entry.age : "",
        entry.age !== null ? formatTime(entry.age * 1000) : "",
        t.dns >= 0 ? t.dns.toFixed(2) : "",
        t.dns >= 0 ? formatTime(t.dns) : "",
        t.connect >= 0 ? t.connect.toFixed(2) : "",
        t.connect >= 0 ? formatTime(t.connect) : "",
        t.ssl >= 0 ? t.ssl.toFixed(2) : "",
        t.ssl >= 0 ? formatTime(t.ssl) : "",
        typeof t.send === "number" && t.send >= 0 ? t.send.toFixed(2) : "0.00",
        formatTime(typeof t.send === "number" && t.send >= 0 ? t.send : 0),
        typeof t.wait === "number" && t.wait >= 0 ? t.wait.toFixed(2) : "0.00",
        formatTime(typeof t.wait === "number" && t.wait >= 0 ? t.wait : 0),
        typeof t.receive === "number" && t.receive >= 0 ? t.receive.toFixed(2) : "0.00",
        formatTime(typeof t.receive === "number" && t.receive >= 0 ? t.receive : 0),
      ];
    });

    exportToCSV(
      csvRows,
      [
        "#",
        "pageref",
        "Path",
        "Domain",
        "Method",
        "Status",
        "Type",
        "MIMEType",
        "Timestamp",
        "Time",
        "Time-formatted",
        "Size",
        "Size-formatted",
        "Age",
        "Age-formatted",
        "DNS",
        "DNS-formatted",
        "Connect",
        "Connect-formatted",
        "SSL",
        "SSL-formatted",
        "Send",
        "Send-formatted",
        "Wait",
        "Wait-formatted",
        "Receive",
        "Receive-formatted",
      ],
      logFilename,
      "_overview"
    );
  }
</script>

<svelte:window bind:innerWidth={windowWidth} />

{#snippet tableHeader(indented)}
  <div class="table-header {indented ? 'indent' : ''} bg-white dark:bg-gray-700 dark:text-gray-300">
    <div class="sequenceNumber header-cell">#</div>
    <div class="path header-cell">Path</div>
    <div class="domain header-cell">Domain</div>
    <div class="method header-cell">Method</div>
    <div class="status header-cell">Status</div>
    <div class="type header-cell">Type</div>
    {#if windowWidth >= 980}
      <div class="mimetype header-cell">mimeType</div>
    {/if}
    <div class="sign">
      <table>
        <tbody>
          <tr>
            <td class="auth"><span title="Authorization Header">A</span></td>
            <td class="postData"><span title="Post Data">P</span></td>
            <td class="queryParameter"><span title="Query Parameter">Q</span></td>
            <td class="cookies"><span title="Set-Cookie">C</span></td>
          </tr>
        </tbody>
      </table>
    </div>
    {#if windowWidth >= 980}
      <div class="timestamp header-cell">Timestamp</div>
    {/if}
    <div class="time header-cell">Time</div>
    <div class="size header-cell">Size</div>
    {#if windowWidth >= 980}
      <div class="cached header-cell">isCached</div>
    {/if}
    {#if hasPriority}
      <div class="priority header-cell">Priority</div>
    {/if}
    <div class="waterfall header-cell">Waterfall</div>
  </div>
{/snippet}

<Card class="max-w-none w-full p-0 mb-4 text-gray-900 dark:text-gray-200">
  <div class="p-2">
    <div class="grid grid-cols-12">
      <div class="col-span-3 flex gap-4 items-center">
        <Radio bind:group={viewMode} value="entry">Entry View</Radio>
        {#if hasPagesInfo}
          <Radio bind:group={viewMode} value="page">Page View</Radio>
          <QuestionCircleSolid
            id="detail-page-view-help"
            size="sm"
            class="text-gray-500 dark:text-gray-300 cursor-pointer shrink-0"
          />
          <Tooltip triggeredBy="#detail-page-view-help" placement="right">
            Page View will not display entries without page information.
          </Tooltip>
        {:else}
          <Radio bind:group={viewMode} value="second" disabled>Page View</Radio>
        {/if}
      </div>
      <div class="col-span-9">
        {#if entries.length > 0}
          <div class="flex flex-row-reverse">
            <Button size="xs" onclick={handleDetailExportCSV}>
              <FileCsvOutline class="w-4 h-4 me-2" />Export Data to CSV
            </Button>
          </div>
        {/if}
      </div>
    </div>
  </div>
</Card>

<div class="request-detail-table">
  {#if entries.length === 0}
    <p style="text-align: center; line-height: 3em;" class="text-gray-900 dark:text-gray-300">
      No data to display.<br />Please load the file or check your filter settings.
    </p>
  {:else}
    <div class="table-body">
      {#if showByPage}
        {#each pages as page (page.id)}
          {@const pageEntries = entriesByPage.get(page.id) || []}
          {@const pageBounds = waterfallBounds.byPage.get(page.id) || waterfallBounds.global}
          <div class="page-header">
            <div class="flex items-center px-2 py-1 bg-white dark:bg-gray-600 dark:text-gray-200">
              <div class="flex-grow font-medium" title={page.title}>
                {truncateText(page.title, 100) || `Page ${page.id}`}
                <span class="text-sm float-right inline-block">
                  (Load: {formatPageLoad(page)})
                </span>
              </div>
            </div>
          </div>

          {@render tableHeader(true)}

          {#if pageEntries.length > VIRTUALIZE_THRESHOLD}
            <VirtualEntryList
              items={pageEntries}
              height={600}
              defaultItemSize={ROW_BASE_HEIGHT}
              getItemSize={getRowHeight}
              getKey={(e) => getEntryId(e)}
            >
              {#snippet row(entry)}
                <EntryRow
                  {entry}
                  baseTime={pageBounds.baseTime}
                  totalDuration={pageBounds.totalDuration}
                  hasPageInfo={true}
                  {hasPriority}
                  selectedEntryIndexes={selectedEntryIds}
                  {isPathTruncated}
                  {isDomainTruncated}
                  {toggleEntryDetails}
                  {handleKeyDown}
                  {selectedTabs}
                  {selectTab}
                  onDetailHeightChange={handleDetailHeightChange}
                />
              {/snippet}
            </VirtualEntryList>
          {:else}
            {#each pageEntries as entry (getEntryId(entry))}
              <EntryRow
                {entry}
                baseTime={pageBounds.baseTime}
                totalDuration={pageBounds.totalDuration}
                hasPageInfo={true}
                {hasPriority}
                selectedEntryIndexes={selectedEntryIds}
                {isPathTruncated}
                {isDomainTruncated}
                {toggleEntryDetails}
                {handleKeyDown}
                {selectedTabs}
                {selectTab}
              />
            {/each}
          {/if}
        {/each}
      {:else}
        {@render tableHeader(false)}

        {#if entries.length > VIRTUALIZE_THRESHOLD}
          <VirtualEntryList
            items={entries}
            height={600}
            defaultItemSize={ROW_BASE_HEIGHT}
            getItemSize={getRowHeight}
            getKey={(e) => getEntryId(e)}
          >
            {#snippet row(entry)}
              <EntryRow
                {entry}
                baseTime={waterfallBounds.global.baseTime}
                totalDuration={waterfallBounds.global.totalDuration}
                hasPageInfo={false}
                {hasPriority}
                selectedEntryIndexes={selectedEntryIds}
                {isPathTruncated}
                {isDomainTruncated}
                {toggleEntryDetails}
                {handleKeyDown}
                {selectedTabs}
                {selectTab}
                onDetailHeightChange={handleDetailHeightChange}
              />
            {/snippet}
          </VirtualEntryList>
        {:else}
          {#each entries as entry (getEntryId(entry))}
            <EntryRow
              {entry}
              baseTime={waterfallBounds.global.baseTime}
              totalDuration={waterfallBounds.global.totalDuration}
              hasPageInfo={false}
              {hasPriority}
              selectedEntryIndexes={selectedEntryIds}
              {isPathTruncated}
              {isDomainTruncated}
              {toggleEntryDetails}
              {handleKeyDown}
              {selectedTabs}
              {selectTab}
            />
          {/each}
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .request-detail-table {
    width: 100%;
    font-size: 0.8rem;
    overflow-x: auto;
  }

  .table-header {
    display: flex;
    align-items: center;
    position: sticky;
    top: 0;
    border-bottom: 1px solid #ccc;
    z-index: 1;
    padding: 0 0.5rem;
  }

  .table-header.indent {
    top: 29px;
  }

  .table-body {
    display: flex;
    flex-direction: column;
    min-width: 1160px;
  }

  .header-cell {
    padding: 3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: bold;
  }

  .sequenceNumber {
    width: 38px;
    flex-shrink: 0;
    text-align: center;
  }
  .path {
    flex: 2.2 1 180px;
    min-width: 120px;
  }
  .domain {
    flex: 1.2 1 140px;
    min-width: 110px;
  }
  .method {
    width: 64px;
    flex-shrink: 0;
    text-align: center;
  }
  .status {
    width: 56px;
    flex-shrink: 0;
    text-align: center;
  }
  .type {
    width: 78px;
    flex-shrink: 0;
    text-align: center;
  }
  .mimetype {
    flex: 1 1 135px;
    min-width: 105px;
    max-width: 190px;
  }
  .sign {
    width: 62px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .timestamp {
    width: 180px;
    flex-shrink: 0;
  }
  .time {
    width: 68px;
    flex-shrink: 0;
    text-align: right;
  }
  .size {
    width: 78px;
    flex-shrink: 0;
    text-align: right;
    padding-right: 0.5em;
  }
  .priority {
    width: 74px;
    flex-shrink: 0;
    text-align: center;
  }
  .cached {
    width: 60px;
    flex-shrink: 0;
    text-align: center;
    display: none;
  }
  .waterfall {
    flex: 1.6 1 150px;
    min-width: 130px;
  }
  .sign table td {
    font-size: 100%;
    font-weight: bold;
    width: 1.2em;
  }
  .sign table td.auth,
  .sign table td.postData {
    color: red;
  }
  .sign table td.queryParameter,
  .sign table td.cookies {
    color: green;
  }

  @media (max-width: 979px) {
    .table-body {
      min-width: 780px;
    }
    .mimetype,
    .timestamp,
    .cached {
      display: none;
    }
  }

  .page-header {
    border-bottom: 1px solid #e5e7eb;
    position: sticky;
    top: 0;
    z-index: 2;
  }

  :global(.table-header.indent) {
    margin-left: 30px;
  }
</style>
