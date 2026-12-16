<script>
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import {
    truncateText,
    formatTime,
    formatBytes,
    exportToCSV,
    getEntryId,
  } from "$lib/utils";
  import { Button, Card, Radio, Tooltip } from "flowbite-svelte";
  import { FileCsvOutline, QuestionCircleSolid } from "flowbite-svelte-icons";
  import EntryRowCache from "$lib/components/EntryRowCache.svelte";
  import VirtualEntryList from "$lib/components/VirtualEntryList.svelte";

  let {
    entries = [],
    pages = [],
    logFilename = "",
    isPathTruncated = $bindable(true),
    isDomainTruncated = $bindable(true),
    displayMode = $bindable("cacheStatus"),
  } = $props();

  const ROW_BASE_HEIGHT = 27;
  const DEFAULT_EXPANDED_PANEL_HEIGHT = 340;
  const VIRTUALIZE_THRESHOLD = 100;

  let viewMode = $state("entry");

  let selectedEntryIds = new SvelteSet();
  let selectedTabs = new SvelteMap();
  let detailHeights = new SvelteMap();

  const hasPagesInfo = $derived(Array.isArray(pages) && pages.length > 0);
  const showByPage = $derived(viewMode === "page" && hasPagesInfo);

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

  function handleCacheExportCSV() {
    const csvRows = entries.map((entry) => [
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
      entry.cdnProvider !== "None" ? entry.cdnProvider : "",
      entry.cdnDataSource || "",
      entry.httpVersion || "",
      entry.cdnEdgeLocation || "",
      entry.cdnCacheStatus !== "Unknown" ? entry.cdnCacheStatus : "",
      entry.cdnFreshness || "",
      entry.browserFreshness || "",
      entry.cacheStorage || "",
      entry.cacheTTL || "",
      entry.cachePolicy !== "None" ? entry.cachePolicy : "",
      entry.etag || "",
      entry.lastModified || "",
      entry.age !== null ? entry.age : "",
      entry.age !== null ? formatTime(entry.age * 1000) : "",
      entry.vary !== undefined ? entry.vary : "",
      entry.contentEncoding !== undefined ? entry.contentEncoding : "",
    ]);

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
        "CDN",
        "Source",
        "HTTPVersion",
        "CDNLocation",
        "CDNCacheStatus",
        "CDNFreshness",
        "BrowserFreshness",
        "CacheStorage",
        "CacheTTL",
        "CachePolicy",
        "ETag",
        "Last-Modified",
        "Age",
        "Age-formatted",
        "Vary",
        "Content-Encoding",
      ],
      logFilename,
      "_cacheCDN"
    );
  }
</script>

{#snippet tableHeader(indented)}
  <div class="table-header {indented ? 'indent' : ''} bg-white dark:bg-gray-700 dark:text-gray-300">
    <div class="sequenceNumber header-cell">#</div>
    <div class="path header-cell">Path</div>
    <div class="domain header-cell">Domain</div>
    <div class="method header-cell">Method</div>
    <div class="status header-cell">Status</div>
    <div class="time header-cell">Time</div>
    <div class="size header-cell">Size</div>
    <div class="cdnProvider header-cell">CDN</div>
    <div class="cdnDataSource header-cell">Source</div>
    {#if displayMode === "CDNDeliveryStatus"}
      <div class="httpVersion header-cell">Protocol</div>
      <div class="cdnEdgelocation header-cell">Location</div>
      <div class="cdnCacheStatus header-cell">CDNCacheStatus</div>
    {/if}
    {#if displayMode === "cacheStatus"}
      <div
        class="cdnFreshness header-cell"
        title="Status of resource in CDN cache based on s-maxage or max-age directive."
      >
        CDNFresh
      </div>
      <div
        class="browserFreshness header-cell"
        title="Status of resource in browser cache based on max-age or Expires header."
      >
        BrowserFresh
      </div>
    {/if}
    <div class="cacheStorage header-cell">Storage</div>
    {#if displayMode !== "resourceValidation"}
      <div class="cacheTTL header-cell">TTL</div>
    {/if}
    <div class="cachePolicy header-cell">Policy</div>
    {#if displayMode === "resourceValidation"}
      <div class="etag header-cell">ETag</div>
      <div class="lastModified header-cell">Last-Modified</div>
    {/if}
    {#if displayMode === "resourceValidation" || displayMode === "cacheStatus"}
      <div class="age header-cell">Age</div>
    {/if}
    {#if displayMode === "cacheStatus"}
      <div class="vary header-cell">Vary</div>
    {/if}
    {#if displayMode === "CDNDeliveryStatus"}
      <div class="contentEncoding header-cell" title="Content-Encoding">
        {indented ? "CE" : "Content-Encoding"}
      </div>
    {/if}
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
            id="cache-page-view-help"
            size="sm"
            class="text-gray-500 dark:text-gray-300 cursor-pointer shrink-0"
          />
          <Tooltip triggeredBy="#cache-page-view-help" placement="right">
            Page View will not display entries without page information.
          </Tooltip>
        {:else}
          <Radio bind:group={viewMode} value="second" disabled>Page View</Radio>
        {/if}
      </div>
      <div class="col-span-6 flex">
        <div class="flex items-center gap-4">
          <span class="text-gray-600 dark:text-gray-400">Display Mode:</span>
          <Radio bind:group={displayMode} value="cacheStatus">Cache Status</Radio>
          <Radio bind:group={displayMode} value="CDNDeliveryStatus">CDN Delivery Status</Radio>
          <Radio bind:group={displayMode} value="resourceValidation">Resource Validation</Radio>
        </div>
      </div>
      <div class="col-span-3">
        {#if entries.length > 0}
          <div class="flex flex-row-reverse">
            <Button size="xs" onclick={handleCacheExportCSV}>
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
          <div class="page-header bg-white dark:bg-gray-600 dark:text-gray-200">
            <div class="flex items-center px-2 py-1">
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
                <EntryRowCache
                  {entry}
                  {displayMode}
                  hasPageInfo={true}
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
              <EntryRowCache
                {entry}
                {displayMode}
                hasPageInfo={true}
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
              <EntryRowCache
                {entry}
                {displayMode}
                hasPageInfo={false}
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
            <EntryRowCache
              {entry}
              {displayMode}
              hasPageInfo={false}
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
    min-width: 1280px;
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
    flex: 2 1 180px;
    min-width: 110px;
  }
  .domain {
    flex: 1.1 1 135px;
    min-width: 105px;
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
  .time {
    width: 68px;
    flex-shrink: 0;
    text-align: right;
  }
  .size {
    width: 78px;
    flex-shrink: 0;
    text-align: right;
  }
  .cdnProvider {
    width: 116px;
    flex-shrink: 0;
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .cdnDataSource {
    width: 82px;
    flex-shrink: 0;
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .httpVersion {
    width: 72px;
    flex-shrink: 0;
    text-align: center;
  }
  .cdnEdgelocation {
    width: 82px;
    flex-shrink: 0;
    text-align: center;
  }
  .cdnCacheStatus {
    flex: 1.4 1 150px;
    min-width: 120px;
  }
  .cdnFreshness,
  .browserFreshness {
    width: 110px;
    flex-shrink: 0;
    text-align: center;
  }
  .cacheStorage {
    width: 80px;
    flex-shrink: 0;
    text-align: center;
  }
  .cacheTTL {
    flex: 0.8 1 84px;
    min-width: 68px;
    text-align: right;
  }
  .cachePolicy {
    flex: 1.3 1 130px;
    min-width: 90px;
  }
  .age {
    width: 68px;
    flex-shrink: 0;
    text-align: right;
  }
  .etag {
    flex: 1.5 1 160px;
    min-width: 105px;
  }
  .lastModified {
    width: 180px;
    flex-shrink: 0;
  }
  .vary {
    flex: 1 1 100px;
    min-width: 70px;
  }
  .contentEncoding {
    width: 128px;
    flex-shrink: 0;
    text-align: right;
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
