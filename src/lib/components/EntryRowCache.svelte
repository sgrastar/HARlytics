<script>
  import EntryDetailPanel from "$lib/components/EntryDetailPanel.svelte";
  import {
    getEntryId,
    httpStatusCSSClass as defaultHttpStatusCSSClass,
    formatTime as defaultFormatTime,
    safeGetHttpStatusDescription,
    formatBytes as defaultFormatBytes,
    truncateText as defaultTruncateText,
    normalizeHeaders as defaultNormalizeHeaders,
    normalizePostData as defaultNormalizePostData,
    formatGMTtoUTC as defaultFormatGMTtoUTC,
    formatToLocalTime as defaultFormatToLocalTime,
    calculateTimingBarWidth,
    calculateTimingBarLeft,
  } from "$lib/utils";

  let {
    entry,
    displayMode = "cacheStatus",
    isIndented = false,
    hasPageInfo = false,
    selectedEntryIndexes = new Set(),
    isPathTruncated = true,
    isDomainTruncated = true,
    toggleEntryDetails = () => {},
    handleKeyDown = () => {},
    selectedTabs = new Map(),
    selectTab = () => {},
    onDetailHeightChange = undefined,
    normalizeHeaders = defaultNormalizeHeaders,
    normalizePostData = defaultNormalizePostData,
    httpStatusCSSClass = defaultHttpStatusCSSClass,
    formatTime = defaultFormatTime,
    getHttpStatusDescription = safeGetHttpStatusDescription,
    formatBytes = defaultFormatBytes,
    truncateText = defaultTruncateText,
    formatGMTtoUTC = defaultFormatGMTtoUTC,
    formatToLocalTime = defaultFormatToLocalTime,
    calculateBarWidth = calculateTimingBarWidth,
    calculateBarLeft = calculateTimingBarLeft,
  } = $props();

  const entryId = $derived(getEntryId(entry));
  const isSelected = $derived(selectedEntryIndexes.has(entryId));
  const activeTab = $derived(selectedTabs.get(entryId) || "Headers");

  const timeTooltip = $derived(
    entry.time < 1000
      ? `${entry.time.toFixed(0)} ms`
      : `${entry.time.toFixed(0)} ms / ${formatTime(entry.time)}`
  );

  // entry.age is stored in seconds; convert to ms before passing to formatTime
  const ageFormatted = $derived(
    entry.age != null ? formatTime(entry.age * 1000) : ""
  );
  const ageTooltip = $derived(
    entry.age != null ? `${entry.age} s (${ageFormatted})` : ""
  );

  function freshnessClass(status) {
    if (status === "Fresh") {
      return "text-gray-900 dark:text-gray-100 bg-gray-100 dark:bg-gray-700 font-semibold";
    }
    if (status === "Not Cacheable") {
      return "text-gray-700 dark:text-gray-300 bg-gray-200 dark:bg-gray-600";
    }
    if (status === "Stale") {
      return "text-gray-700 dark:text-gray-300 bg-gray-300 dark:bg-gray-600";
    }
    return "text-gray-500 dark:text-gray-400 bg-gray-200 dark:bg-gray-600 italic font-light";
  }
</script>

<div
  class="table-row {hasPageInfo ? 'indent' : ''} entry-row {isIndented
    ? 'page-entry'
    : ''} text-gray-900 dark:text-gray-300 border-b border-solid border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-600"
  class:selected={isSelected}
  onclick={() => toggleEntryDetails(entry)}
  onkeydown={(e) => handleKeyDown(e, entry)}
  role="button"
  tabindex="0"
>
  <div class="sequenceNumber cell">{entry.sequenceNumber}</div>
  <div class="path cell">
    {#if isIndented}
      <span class="entry-indent"></span>
    {/if}
    <span title={entry.url}>
      {entry.path.length > 50 && isPathTruncated
        ? truncateText(entry.path, 50)
        : entry.path}
    </span>
  </div>

  <div class="domain cell">
    <span title={entry.domain}>
      {isDomainTruncated ? truncateText(entry.domain, 32) : entry.domain}
    </span>
  </div>

  <div class="method cell {entry.method}">{entry.method}</div>
  <div
    class="status cell {httpStatusCSSClass(entry.status)}"
    title={getHttpStatusDescription(entry.status)}
  >
    {entry.status}
  </div>

  <div class="time cell" title={timeTooltip}>
    {formatTime(entry.time)}
  </div>

  <div class="size cell">
    {formatBytes(entry.responseContentLength)}
  </div>

  <div class="cdnProvider cell" title={entry.cdnCacheStatus}>
    {entry.cdnProvider !== "None" ? entry.cdnProvider : ""}
  </div>

  <div class="cdnDataSource cell" title={entry.cdnDataSource}>
    {entry.cdnDataSource || ""}
  </div>

  {#if displayMode === "CDNDeliveryStatus"}
    <div class="httpVersion cell">{entry.httpVersion}</div>
    <div class="cdnEdgelocation cell" title={entry.cdnEdgeLocation}>
      {entry.cdnEdgeLocation}
    </div>
    <div
      class="cdnCacheStatus cell {entry.cdnCacheStatus === 'Unknown' ? 'unknown' : ''}"
      title={entry.cdnCacheStatus}
    >
      {entry.cdnCacheStatus !== "Unknown" ? entry.cdnCacheStatus : ""}
    </div>
  {/if}

  {#if displayMode === "cacheStatus"}
    <div class="cdnFreshness cell {freshnessClass(entry.cdnFreshness)}">
      {entry.cdnFreshness || ""}
    </div>
    <div class="browserFreshness cell {freshnessClass(entry.browserFreshness)}">
      {entry.browserFreshness || ""}
    </div>
  {/if}

  <div class="cacheStorage cell">{entry.cacheStorage || ""}</div>

  {#if displayMode !== "resourceValidation"}
    <div class="cacheTTL cell">{entry.cacheTTL || ""}</div>
  {/if}

  <div
    class="cachePolicy cell {entry.cachePolicy === 'None' ? 'none' : ''}"
    title={entry.cachePolicy}
  >
    {entry.cachePolicy && entry.cachePolicy !== "None" ? entry.cachePolicy : ""}
  </div>

  {#if displayMode === "resourceValidation"}
    <div class="etag cell" title={entry.etag}>{entry.etag || ""}</div>
    <div class="lastModified cell">{entry.lastModified || ""}</div>
  {/if}

  {#if displayMode === "resourceValidation" || displayMode === "cacheStatus"}
    <div class="age cell" title={ageTooltip}>
      {ageFormatted}
    </div>
  {/if}

  {#if displayMode === "cacheStatus"}
    <div class="vary cell" title={entry.vary}>{entry.vary || ""}</div>
  {/if}

  {#if displayMode === "CDNDeliveryStatus"}
    <div class="contentEncoding cell" title={entry.contentEncoding}>
      {entry.contentEncoding || ""}
    </div>
  {/if}
</div>

{#if isSelected}
  <EntryDetailPanel
    {entry}
    {entryId}
    {hasPageInfo}
    {activeTab}
    {selectTab}
    onHeightChange={onDetailHeightChange}
    {normalizeHeaders}
    {normalizePostData}
    {formatTime}
    {formatGMTtoUTC}
    {formatToLocalTime}
    {calculateBarWidth}
    {calculateBarLeft}
  />
{/if}

<style>
  .table-row {
    display: flex;
    padding: 0 0.5rem;
  }

  .table-row.selected {
    box-shadow: 4px 1px 10px -3px #666;
  }

  :global(.dark .table-row.selected) {
    box-shadow: 4px 1px 10px -3px #fff !important;
  }

  .cell {
    padding: 3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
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
  .cdnCacheStatus.unknown {
    font-style: italic;
    font-weight: 100;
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

  .page-entry {
    padding-left: 1.5rem;
    position: relative;
  }

  .page-entry::before {
    content: "";
    position: absolute;
    left: 0.75rem;
    top: 50%;
    width: 0.5rem;
    height: 1px;
    background-color: #e5e7eb;
  }

  .entry-indent {
    display: inline-block;
    width: 1rem;
  }

  :global(.table-row.indent) {
    margin-left: 30px;
  }
</style>
