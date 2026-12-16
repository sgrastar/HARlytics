<script>
  import {
    normalizeHeaders as defaultNormalizeHeaders,
    normalizePostData as defaultNormalizePostData,
    formatTime as defaultFormatTime,
    formatGMTtoUTC as defaultFormatGMTtoUTC,
    formatToLocalTime as defaultFormatToLocalTime,
    calculateTimingBarWidth,
    calculateTimingBarLeft,
  } from "$lib/utils";

  let {
    entry,
    entryId,
    hasPageInfo = false,
    activeTab = "Headers",
    selectTab = () => {},
    onHeightChange = undefined,
    normalizeHeaders = defaultNormalizeHeaders,
    normalizePostData = defaultNormalizePostData,
    formatTime = defaultFormatTime,
    formatGMTtoUTC = defaultFormatGMTtoUTC,
    formatToLocalTime = defaultFormatToLocalTime,
    calculateBarWidth = calculateTimingBarWidth,
    calculateBarLeft = calculateTimingBarLeft,
  } = $props();

  let detailElem = $state(null);

  $effect(() => {
    if (!detailElem || typeof onHeightChange !== "function") return;

    const reportHeight = () => {
      if (!detailElem) return;
      // Include bottom margin (10px) so virtualized list reserves exact vertical space
      const height = detailElem.offsetHeight + 10;
      if (height > 10) {
        onHeightChange(entryId, height);
      }
    };

    reportHeight();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(reportHeight);
      observer.observe(detailElem);
      return () => observer.disconnect();
    }
  });

  const queryParams = $derived(entry?.requestQueryString || []);
  const responseCookies = $derived(entry?.responseCookies || []);
  const requestCookies = $derived(entry?.requestCookies || []);
  const hasPayload = $derived(queryParams.length > 0 || Boolean(entry?.requestPostData));
  const responseHeaders = $derived(
    entry?.responseHeaderAll ? normalizeHeaders(entry.responseHeaderAll) : []
  );
  const requestHeaders = $derived(
    entry?.requestHeaderAll ? normalizeHeaders(entry.requestHeaderAll) : []
  );
  const postDataParams = $derived(
    entry?.requestPostData ? normalizePostData(entry.requestPostData) || [] : []
  );

  const timingRows = $derived([
    {
      section: "Resource Scheduling",
      items: [{ key: "blocked", label: "Queueing", color: "bg-gray-400", fixedLeftZero: true }],
    },
    {
      section: "Connection Start",
      items: [
        { key: "dns", label: "DNS Lookup", color: "bg-blue-400" },
        { key: "connect", label: "Initial connection", color: "bg-orange-400" },
        { key: "ssl", label: "SSL", color: "bg-purple-400" },
      ],
    },
    {
      section: "Request/Response",
      items: [
        { key: "send", label: "Request sent", color: "bg-cyan-500", alwaysFormat: true },
        { key: "wait", label: "Waiting (TTFB)", color: "bg-green-500", alwaysFormat: true },
        { key: "receive", label: "Content Download", color: "bg-blue-500", alwaysFormat: true },
      ],
    },
  ]);
</script>

<div
  bind:this={detailElem}
  class="detail-row {hasPageInfo ? 'indent' : ''} text-gray-900 bg-white dark:text-gray-100 dark:bg-gray-900"
>
  <div class="custom-tabs">
    <div class="tab-list text-gray-900 bg-white dark:text-gray-100 dark:bg-gray-900">
      <button
        type="button"
        class="tab-button"
        class:active={activeTab === "Headers"}
        onclick={() => selectTab(entryId, "Headers")}
      >
        Headers
      </button>
      {#if hasPayload}
        <button
          type="button"
          class="tab-button"
          class:active={activeTab === "Payload"}
          onclick={() => selectTab(entryId, "Payload")}
        >
          Payload
        </button>
      {/if}
      <button
        type="button"
        class="tab-button"
        class:active={activeTab === "Timing"}
        onclick={() => selectTab(entryId, "Timing")}
      >
        Timing
      </button>
      <button
        type="button"
        class="tab-button"
        class:active={activeTab === "Cookies"}
        onclick={() => selectTab(entryId, "Cookies")}
      >
        Cookies [{responseCookies.length}]
      </button>
    </div>

    <div class="tab-content text-gray-900 bg-white dark:text-gray-100 dark:bg-gray-900">
      {#if activeTab === "Headers"}
        <div class="headers-container">
          <div class="header-general">
            <div class="header-title">General</div>
            <table>
              <tbody>
                <tr><th>Request URL</th><td>{entry.url}</td></tr>
                <tr><th>Request Method</th><td>{entry.method}</td></tr>
                <tr><th>Status Code</th><td>{entry.status}</td></tr>
                <tr><th>Referer</th><td>{entry.referer || ""}</td></tr>
              </tbody>
            </table>
          </div>

          <div class="header-sections-wrapper">
            <div class="header-section">
              <div class="header-title">Response Headers</div>
              <div class="header-table">
                <div class="table-header">
                  <div class="name-col">Name</div>
                  <div class="value-col">Value</div>
                </div>
                {#if responseHeaders.length > 0}
                  {#each responseHeaders as header}
                    <div class="table-row">
                      <div class="name-col">{header.name}</div>
                      <div class="value-col">{header.value}</div>
                    </div>
                  {/each}
                {:else}
                  <div class="table-row">
                    <div class="no-data">No response headers</div>
                  </div>
                {/if}
              </div>
            </div>

            <div class="header-section">
              <div class="header-title">Request Headers</div>
              <div class="header-table">
                <div class="table-header">
                  <div class="name-col">Name</div>
                  <div class="value-col">Value</div>
                </div>
                {#if requestHeaders.length > 0}
                  {#each requestHeaders as header}
                    <div class="table-row">
                      <div class="name-col">{header.name}</div>
                      <div class="value-col">{header.value}</div>
                    </div>
                  {/each}
                {:else}
                  <div class="table-row">
                    <div class="no-data">No request headers</div>
                  </div>
                {/if}
              </div>
            </div>
          </div>
        </div>
      {:else if activeTab === "Payload"}
        <div class="payload-container">
          <div class="payload-sections-wrapper">
            {#if queryParams.length > 0}
              <div class="payload-title">Query Parameter</div>
              <table class="payload-table queryParameter">
                <thead>
                  <tr>
                    <th class="payloadName name-col">Name</th>
                    <th class="payloadValue value-col">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {#each queryParams as param}
                    <tr>
                      <td class="payloadName name-col">{param.name}</td>
                      <td class="payloadValue value-col">{param.value}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/if}

            {#if entry.requestPostData}
              <div class="payload-title">Post Data</div>
              <div>MimeType : {entry.requestPostData.mimeType || ""}</div>
              <table class="payload-table postData">
                <thead>
                  <tr>
                    <th class="payloadName name-col">Name</th>
                    <th class="payloadValue value-col">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {#each postDataParams as param}
                    <tr>
                      <td class="payloadName name-col">{param.name}</td>
                      <td class="payloadValue value-col">{param.value}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/if}
          </div>
        </div>
      {:else if activeTab === "Timing"}
        <div class="timing-container p-4 bg-white rounded-lg dark:text-gray-100 dark:bg-gray-800">
          <div class="space-y-6">
            {#each timingRows as group}
              <div>
                <div class="text-sm text-gray-600 dark:text-gray-300 mb-2">
                  {group.section}
                </div>
                <div class="space-y-1">
                  {#each group.items as item}
                    {@const val = entry.timings?.[item.key] ?? -1}
                    <div class="flex justify-between items-center">
                      <div class="text-sm w-32">{item.label}</div>
                      <div class="timing-bar-container bg-gray-200 dark:bg-gray-700">
                        {#if val >= 0}
                          <div
                            class="absolute {item.color}"
                            style="width: {calculateBarWidth(val, entry.time)}%; height: 100%; left: {item.fixedLeftZero ? 0 : calculateBarLeft(entry.timings, item.key, entry.time)}%"
                          ></div>
                        {/if}
                      </div>
                      <div class="text-sm w-24 text-right">
                        {#if item.alwaysFormat}
                          {formatTime(val >= 0 ? val : 0)}
                        {:else}
                          {val >= 0 ? formatTime(val) : "-"}
                        {/if}
                      </div>
                    </div>
                  {/each}
                </div>
              </div>
            {/each}

            <div class="flex justify-between items-center pt-4 border-t border-gray-200">
              <div class="text-sm font-medium">Total</div>
              <div class="text-sm font-medium">{formatTime(entry.time)}</div>
            </div>
          </div>
        </div>
      {:else if activeTab === "Cookies"}
        <div class="cookies-container">
          <div class="cookies-sections-wrapper">
            <div class="cookies-section">
              <div class="cookies-title">Set-Cookies (Response Cookies)</div>
              <div class="cookies-table">
                <table>
                  {#if responseCookies.length > 0}
                    <thead>
                      <tr>
                        <th class="cookieName">Name</th>
                        <th class="cookieValue">Value</th>
                        <th class="cookiePath">Path</th>
                        <th class="cookieDomain">Domain</th>
                        <th class="cookieExpires">Expires</th>
                        <th class="cookieHttpOnly">HttpOnly</th>
                        <th class="cookieSecure">Secure</th>
                        <th class="cookieMaxAge">MaxAge</th>
                        <th class="cookieComment">Comment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {#each responseCookies as cookie}
                        <tr>
                          <td class="cookieName">{cookie.name}</td>
                          <td class="cookieValue">{cookie.value}</td>
                          <td class="cookiePath">{cookie.path}</td>
                          <td class="cookieDomain">
                            {cookie.domain ? cookie.domain : `null (${entry.domain})`}
                          </td>
                          <td
                            class="cookieExpires"
                            title={cookie.expires ? formatToLocalTime(cookie.expires) : ""}
                          >
                            {cookie.expires
                              ? formatGMTtoUTC(cookie.expires)
                              : "(Session Cookie)"}
                          </td>
                          <td class="cookieHttpOnly">{cookie.httpOnly || ""}</td>
                          <td class="cookieSecure">{cookie.secure}</td>
                          <td class="cookieMaxAge">{cookie._maxAge || ""}</td>
                          <td class="cookieComment">{cookie.comment || ""}</td>
                        </tr>
                      {/each}
                    </tbody>
                  {:else}
                    <tbody>
                      <tr><td>No Set-Cookies (Response Cookies)</td></tr>
                    </tbody>
                  {/if}
                </table>
              </div>
            </div>

            <div class="cookies-section">
              <div class="cookies-title">Request Cookies</div>
              <div class="cookies-table">
                <table>
                  {#if requestCookies.length > 0}
                    <thead>
                      <tr>
                        <th class="cookieName">Name</th>
                        <th class="cookieValue">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {#each requestCookies as cookie}
                        <tr>
                          <td class="cookieName">{cookie.name}</td>
                          <td class="cookieValue">{cookie.value}</td>
                        </tr>
                      {/each}
                    </tbody>
                  {:else}
                    <tbody>
                      <tr><td>No request Cookies</td></tr>
                    </tbody>
                  {/if}
                </table>
              </div>
            </div>
          </div>
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .detail-row {
    border-bottom: 1px solid #eee;
    box-shadow: 0px 0px 2px 0px inset #999;
    margin: 0 0 10px 10px;
    border-bottom-left-radius: 20px;
    border-bottom-right-radius: 10px;
  }

  :global(.dark .detail-row) {
    border-bottom: none !important;
    box-shadow: 0px 0px 2px 0px inset #fff !important;
  }

  .detail-row.indent {
    margin: 0 0 10px 30px;
  }

  .custom-tabs {
    background-color: #f8f9fa;
    margin: 10px 0 10px 20px;
    width: 90%;
  }

  .tab-list {
    display: flex;
    height: 24px;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .tab-button {
    padding: 2px 8px;
    background: none;
    border: none;
    font-size: 0.75rem;
    cursor: pointer;
    border-bottom: 2px solid transparent;
    white-space: nowrap;
  }

  .tab-button.active {
    border-bottom-color: #ee572e;
  }

  .tab-content {
    padding: 8px;
    font-size: 0.75rem;
    overflow-y: auto;
  }

  .header-general {
    margin-bottom: 10px;
  }

  .header-general table {
    width: 100%;
  }

  .header-general th {
    text-align: right;
    border-bottom: 1px solid #e5e7eb;
    padding: 0 4px;
    width: 200px;
  }

  .header-general td {
    text-align: left;
    border-bottom: 1px solid #e5e7eb;
    padding: 0 4px;
    word-break: break-all;
  }

  .headers-container,
  .payload-container,
  .cookies-container {
    font-size: 0.75rem;
    margin: -4px 0;
  }

  .header-sections-wrapper,
  .payload-sections-wrapper,
  .cookies-sections-wrapper {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  @media (min-width: 980px) {
    .header-sections-wrapper {
      flex-direction: row;
      align-items: flex-start;
    }

    .header-section {
      flex: 1;
      min-width: 0;
    }

    .header-section:first-child {
      margin-right: 4px;
    }

    .header-section:last-child {
      margin-left: 4px;
    }
  }

  .header-title,
  .payload-title,
  .cookies-title {
    font-weight: 600;
    padding: 2px 0;
  }

  .header-table,
  .cookies-table {
    width: 100%;
    overflow: hidden;
  }

  .header-table .table-header {
    display: flex;
    font-weight: 600;
    border-bottom: 1px solid #e5e7eb;
    padding: 0 0.5rem;
  }

  .header-table .table-row {
    display: flex;
    border-bottom: 1px solid #e5e7eb;
    padding: 0 0.5rem;
  }

  .header-table .table-row:last-child {
    border-bottom: none;
  }

  .name-col {
    width: 200px;
    padding: 0 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: bold;
    text-align: right;
  }

  .value-col {
    flex: 1;
    padding: 0 4px;
    text-overflow: ellipsis;
    word-break: break-all;
  }

  .cookies-table tr th {
    padding: 2px;
    border: 1px solid #ccc;
    font-weight: bold;
  }

  .cookies-table td {
    border: 1px solid #ccc;
    padding: 2px;
  }

  :global(.cookies-table th.cookieName) {
    width: 14em;
  }
  :global(.cookies-table td.cookieValue) {
    word-break: break-all;
  }
  :global(.cookies-table th.cookiePath) {
    min-width: 8em;
  }
  :global(.cookies-table th.cookieDomain) {
    min-width: 14em;
  }
  :global(.cookies-table th.cookieExpires) {
    width: 20em;
  }
  :global(.cookies-table th.cookieHttpOnly, .cookies-table th.cookieSecure) {
    width: 5em;
  }

  .timing-container {
    width: 100%;
  }

  @media (min-width: 980px) {
    .timing-container {
      width: 70%;
    }
  }

  .timing-bar-container {
    position: relative;
    flex-grow: 1;
    height: 16px;
    margin: 0 12px;
    border-radius: 4px;
    overflow: hidden;
  }
</style>
