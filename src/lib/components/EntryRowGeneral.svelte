<script>
  import WaterfallBar from "$lib/components/WaterfallBar.svelte";
  import EntryDetailPanel from "$lib/components/EntryDetailPanel.svelte";
  import {
    getEntryId,
    httpStatusCSSClass as defaultHttpStatusCSSClass,
    priorityCSSClass as defaultPriorityCSSClass,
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
    baseTime = undefined,
    totalDuration = undefined,
    entries = [],
    isIndented = false,
    hasPageInfo = false,
    hasPriority = false,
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
    priorityCSSClass = defaultPriorityCSSClass,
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
  <div class="type cell">{entry.type}</div>
  <div class="mimetype cell">{entry.responseMimeType}</div>
  <div class="sign cell">
    <table>
      <tbody>
        <tr>
          <td class="auth">
            {#if entry.hasHeaderAuthData}
              <span title="Authorization Header">A</span>
            {/if}
          </td>
          <td class="postData">
            {#if entry.requestPostData}
              <span title="Post Data">P</span>
            {/if}
          </td>
          <td class="queryParameter">
            {#if entry.requestQueryString?.length > 0}
              <span title="Query Parameter">Q</span>
            {/if}
          </td>
          <td class="cookies">
            {#if entry.responseCookies?.length > 0}
              <span title="Set-Cookie">C</span>
            {/if}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <div class="timestamp cell">{entry.timestamp}</div>
  <div class="time cell" title={timeTooltip}>
    {formatTime(entry.time)}
  </div>
  <div class="size cell">
    {formatBytes(entry.responseContentLength)}
  </div>
  <div class="cached cell">{entry.isCached ? entry.isCached : ""}</div>
  {#if hasPriority}
    <div class="priority cell {priorityCSSClass(entry.priority)}">
      {entry.priority}
    </div>
  {/if}
  <div class="waterfall cell">
    <WaterfallBar
      {entry}
      {baseTime}
      {totalDuration}
      {entries}
      {hasPageInfo}
      formatTime={(time) => `${time.toFixed(1)} ms`}
    />
  </div>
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

  .sign.cell {
    padding: 0;
  }

  .cell.waterfall {
    overflow: visible;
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

  .sign {
    width: 62px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  :global(.sign table td) {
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

  :global(.dark .sign table td.queryParameter, .dark .sign table td.cookies) {
    color: rgb(132, 225, 188) !important;
  }

  @media (max-width: 979px) {
    .mimetype,
    .timestamp,
    .cached {
      display: none;
    }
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

  .waterfall {
    flex: 1.6 1 150px;
    min-width: 130px;
    overflow: visible;
    display: flex;
    align-items: center;
  }
</style>
