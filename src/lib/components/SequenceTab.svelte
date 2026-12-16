<script>
  import {
    Alert,
    Button,
    Card,
    Checkbox,
    Input,
    Label,
    Range,
    Textarea,
    Tooltip,
  } from "flowbite-svelte";
  import { QuestionCircleSolid } from "flowbite-svelte-icons";
  import { formatTime, formatBytes, copyTextarea } from "$lib/utils";
  import {
    buildMermaidSequence,
    buildPlantUMLSequence,
  } from "$lib/sequenceDiagramGenerator";
  import SequenceExport from "$lib/components/SequenceExport.svelte";

  let {
    filteredEntries = [],
    logFilename = "",
    hasPriority = false,
  } = $props();

  const SAFE_DIAGRAM_ENTRY_LIMIT = 250;

  let mermaidContainer = $state(null);
  let renderAllOverride = $state(false);
  let renderError = $state("");

  // General settings
  let addAutoNumber = $state(false);
  let addTitle = $state(true);
  // svelte-ignore state_referenced_locally
  let sequenceTitle = $state(logFilename ? `Sequence: ${logFilename}` : "");
  let addLifeline = $state(true);

  // Request arrow display settings
  let reqShowMethod = $state(true);
  let reqShowPath = $state(true);
  let reqShowScheme = $state(false);
  let reqShowSecFetchMode = $state(false);

  // Response arrow display settings
  let resShowStatus = $state(true);
  let resShowMimeType = $state(true);
  let resShowPriority = $state(false);
  let resShowTimeFormatted = $state(false);
  let resShowTimeMs = $state(false);
  let resShowSizeFormatted = $state(false);
  let resShowSizeBytes = $state(false);

  // Note settings
  let addRequestQueryString = $state(false);
  let truncateQueryStrings = $state(true);
  let truncateQueryStringsLength = $state(25);

  let addRequestPostData = $state(false);
  let truncatePostData = $state(true);
  let truncatePostDataLength = $state(25);

  let addRequestCookies = $state(false);
  let truncateReqCookie = $state(true);
  let truncateReqCookieLength = $state(25);

  let addResponseCookies = $state(false);
  let truncateResCookie = $state(true);
  let truncateResCookieLength = $state(25);

  // Update default title when a new HAR file is loaded
  // svelte-ignore state_referenced_locally
  let prevFilename = logFilename;
  $effect(() => {
    if (logFilename !== prevFilename) {
      prevFilename = logFilename;
      sequenceTitle = logFilename ? `Sequence: ${logFilename}` : "";
      renderAllOverride = false;
    }
  });

  const isTruncatedByLimit = $derived(
    !renderAllOverride && filteredEntries.length > SAFE_DIAGRAM_ENTRY_LIMIT
  );

  const diagramEntries = $derived(
    isTruncatedByLimit
      ? filteredEntries.slice(0, SAFE_DIAGRAM_ENTRY_LIMIT)
      : filteredEntries
  );

  const diagramSettings = $derived({
    addTitle,
    sequenceTitle,
    addAutoNumber,
    addLifeline,
    reqShowMethod,
    reqShowPath,
    reqShowScheme,
    reqShowSecFetchMode,
    resShowStatus,
    resShowMimeType,
    resShowPriority,
    resShowTimeFormatted,
    resShowTimeMs,
    resShowSizeFormatted,
    resShowSizeBytes,
    addRequestQueryString,
    truncateQueryStrings,
    truncateQueryStringsLength,
    addRequestPostData,
    truncatePostData,
    truncatePostDataLength,
    addRequestCookies,
    truncateReqCookie,
    truncateReqCookieLength,
    addResponseCookies,
    truncateResCookie,
    truncateResCookieLength,
  });

  const mermaidCode = $derived(
    buildMermaidSequence(diagramEntries, diagramSettings, formatTime, formatBytes)
  );
  const plantUMLCode = $derived(
    buildPlantUMLSequence(diagramEntries, diagramSettings, formatTime, formatBytes)
  );

  let renderCounter = 0;

  $effect(() => {
    const code = mermaidCode;
    const target = mermaidContainer;
    if (!target) return;

    if (!code) {
      target.innerHTML = "";
      renderError = "";
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        const isDark =
          typeof document !== "undefined" &&
          document.documentElement.classList.contains("dark");

        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? "dark" : "base",
          sequence: { noteAlign: "left" },
          maxTextSize: 200000,
        });

        const renderId = `sequenceArea_${++renderCounter}`;
        const { svg } = await mermaid.render(renderId, code);
        if (mermaidContainer) {
          mermaidContainer.innerHTML = svg;
          renderError = "";
        }
      } catch (err) {
        console.error("Mermaid rendering error:", err);
        renderError = "Failed to render sequence diagram. Try narrowing your filters or truncating notes.";
      }
    }, 150);

    return () => clearTimeout(timer);
  });
</script>

<div id="analyzeSequenceDisplay" class="grid grid-cols-12 gap-2">
  <div class="col-span-2">
    <Card class="max-w-none p-4 text-gray-900 dark:text-gray-100">
      <h3 class="text-lg font-semibold mb-4 text-gray-900 dark:text-white">Sequence Diagram Settings</h3>
      <h4 class="text-base font-medium mb-2 text-gray-800 dark:text-gray-100">General Settings</h4>
      <div class="ml-2">
        <div class="mb-2">
          <Checkbox bind:checked={addAutoNumber}>Add Auto-number</Checkbox>
        </div>
        <div class="mb-2">
          <Checkbox bind:checked={addTitle} class="mb-2">Add Title</Checkbox>
          <Input
            type="text"
            id="sequenceTitle"
            bind:value={sequenceTitle}
            size="sm"
          />
        </div>
        <div class="mb-2">
          <Checkbox bind:checked={addLifeline} class="mb-2">
            Add Lifeline Activation and Destruction
          </Checkbox>
        </div>
      </div>

      <h4 class="text-base font-medium mb-2 text-gray-800 dark:text-gray-100">Display Settings</h4>
      <div class="mb-4">
        <div class="mb-2">
          <h5 class="text-sm font-medium mb-2 text-gray-700 dark:text-gray-200">Request Arrow</h5>
          <div class="ml-2">
            <Checkbox bind:checked={reqShowMethod} class="mb-1">Method (GET, POST, etc.)</Checkbox>
            <Checkbox bind:checked={reqShowPath} class="mb-1">Path</Checkbox>
            <Checkbox bind:checked={reqShowScheme} class="mb-1">Scheme (https, wss, etc.)</Checkbox>
            <Checkbox bind:checked={reqShowSecFetchMode} class="mb-1">Sec-Fetch-Mode</Checkbox>
          </div>
        </div>

        <div class="mb-2">
          <h5 class="text-sm font-medium mb-2 text-gray-700 dark:text-gray-200">Response Arrow</h5>
          <div class="ml-2">
            <Checkbox bind:checked={resShowStatus} class="mb-1">Status (200, 404, etc.)</Checkbox>
            <Checkbox bind:checked={resShowMimeType} class="mb-1">MIME Type</Checkbox>
            <div class="relative inline-block">
              <span id="priority-checkbox-wrapper" class:opacity-50={!hasPriority}>
                <Checkbox bind:checked={resShowPriority} class="mb-1" disabled={!hasPriority}>
                  Priority
                </Checkbox>
              </span>
              {#if !hasPriority}
                <Tooltip triggeredBy="#priority-checkbox-wrapper" placement="top">
                  This HAR file does not contain priority information.
                </Tooltip>
              {/if}
            </div>
            <Checkbox bind:checked={resShowTimeFormatted} class="mb-1">Time (formatted)</Checkbox>
            <Checkbox bind:checked={resShowTimeMs} class="mb-1">Time (ms)</Checkbox>
            <Checkbox bind:checked={resShowSizeFormatted} class="mb-1">Size (formatted)</Checkbox>
            <Checkbox bind:checked={resShowSizeBytes} class="mb-1">Size (bytes)</Checkbox>
          </div>
        </div>
      </div>

      <h4 class="text-base font-medium mb-2 text-gray-800 dark:text-gray-100">Notes Settings</h4>
      <div class="ml-2">
        <div class="mb-2">
          <Checkbox bind:checked={addRequestQueryString}>Show QueryString</Checkbox>
          {#if addRequestQueryString}
            <Checkbox bind:checked={truncateQueryStrings} class="ml-4 mt-2">
              Truncate QueryString
            </Checkbox>
            {#if truncateQueryStrings}
              <div class="mt-1" style="margin-left: 3.1em;">
                <Label>Number of characters to show<span>: {truncateQueryStringsLength}</span></Label>
                <Range
                  size="sm"
                  id="range-truncate-query-strings"
                  min="5"
                  max="100"
                  bind:value={truncateQueryStringsLength}
                  step="5"
                />
              </div>
            {/if}
          {/if}
        </div>

        <div class="mb-2">
          <Checkbox bind:checked={addRequestPostData}>Show postData</Checkbox>
          {#if addRequestPostData}
            <Checkbox bind:checked={truncatePostData} class="ml-4 mt-2">
              Truncate postData
            </Checkbox>
            {#if truncatePostData}
              <div class="mt-1" style="margin-left: 3.1em;">
                <Label>Number of characters to show<span>: {truncatePostDataLength}</span></Label>
                <Range
                  size="sm"
                  id="range-truncate-post-data"
                  min="5"
                  max="100"
                  bind:value={truncatePostDataLength}
                  step="5"
                />
              </div>
            {/if}
          {/if}
        </div>

        <div class="mb-2">
          <Checkbox bind:checked={addRequestCookies}>Show Request Cookies</Checkbox>
          {#if addRequestCookies}
            <Checkbox bind:checked={truncateReqCookie} class="ml-4 mt-2">
              Truncate Request Cookies
            </Checkbox>
            {#if truncateReqCookie}
              <div class="mt-1" style="margin-left: 3.1em;">
                <Label>Number of characters to show<span>: {truncateReqCookieLength}</span></Label>
                <Range
                  size="sm"
                  id="range-truncate-req-cookie"
                  min="5"
                  max="100"
                  bind:value={truncateReqCookieLength}
                  step="5"
                />
              </div>
            {/if}
          {/if}
        </div>

        <div class="mb-2">
          <Checkbox bind:checked={addResponseCookies}>Show Response Cookies</Checkbox>
          {#if addResponseCookies}
            <Checkbox bind:checked={truncateResCookie} class="ml-4 mt-2">
              Truncate Response Cookies
            </Checkbox>
            {#if truncateResCookie}
              <div class="mt-1" style="margin-left: 3.1em;">
                <Label>Number of characters to show<span>: {truncateResCookieLength}</span></Label>
                <Range
                  size="sm"
                  id="range-truncate-res-cookie"
                  min="5"
                  max="100"
                  bind:value={truncateResCookieLength}
                  step="5"
                />
              </div>
            {/if}
          {/if}
        </div>
      </div>
    </Card>
  </div>

  <div class="col-span-8 p-4">
    <div class="flex items-center gap-2 dark:bg-gray-900 text-gray-800 dark:text-gray-100 mb-2">
      <h3 class="text-lg font-semibold text-gray-900 dark:text-white">Sequence Preview (Mermaid)</h3>
      <QuestionCircleSolid
        id="sequence-limitations-help"
        size="sm"
        class="text-gray-500 dark:text-gray-300 cursor-pointer shrink-0"
      />
    </div>
    <Tooltip triggeredBy="#sequence-limitations-help" placement="right">
      Due to limitations of Mermaid and PlantUML,<br />the following values may be escaped or displayed in<br />a simplified form without displaying their contents.<br />
      <ul>
        <li>- postData values</li>
        <li>- JSON values</li>
        <li>- URL encoded values</li>
      </ul>
    </Tooltip>

    {#if isTruncatedByLimit}
      <Alert color="yellow" class="mb-3">
        <div class="flex items-center justify-between gap-2">
          <span>
            Showing the first <strong>{SAFE_DIAGRAM_ENTRY_LIMIT}</strong> of
            <strong>{filteredEntries.length}</strong> filtered entries to keep diagram rendering responsive.
          </span>
          <Button size="xs" color="light" onclick={() => (renderAllOverride = true)}>
            Render All ({filteredEntries.length})
          </Button>
        </div>
      </Alert>
    {/if}

    {#if renderError}
      <Alert color="red" class="mb-3">{renderError}</Alert>
    {/if}

    <div
      id="graph"
      class="dark:bg-gray-900 text-gray-500 dark:text-gray-400 overflow-x-auto"
      bind:this={mermaidContainer}
    ></div>
  </div>

  <div class="col-span-2 rounded">
    <Card class="max-w-none p-4 text-gray-900 dark:text-gray-100">
      <h3 class="text-lg font-semibold mb-4 text-gray-900 dark:text-white">Export...</h3>

      <div class="mb-2">
        <h4 class="text-base font-medium mb-2 text-gray-800 dark:text-gray-100">PNG/SVG Format</h4>
        <SequenceExport {logFilename} />
      </div>

      <div class="mb-2">
        <div class="mb-2 flex justify-between items-center">
          <h4 class="text-base font-medium text-gray-800 dark:text-gray-100">Mermaid Diagram</h4>
          <Button
            size="xs"
            class="px-2 py-0.5 font-light"
            onclick={() => copyTextarea("mermaidCodeTextarea")}
          >
            Copy
          </Button>
        </div>

        <Textarea
          rows="5"
          id="mermaidCodeTextarea"
          readonly
          value={mermaidCode}
        ></Textarea>
      </div>

      <div class="mb-2">
        <div class="mb-2 flex justify-between items-center">
          <h4 class="text-base font-medium text-gray-800 dark:text-gray-100">PlantUML Diagram</h4>
          <Button
            size="xs"
            class="px-2 py-0.5 font-light"
            onclick={() => copyTextarea("plantUMLCodeTextarea")}
          >
            Copy
          </Button>
        </div>

        <Textarea
          id="plantUMLCodeTextarea"
          rows="5"
          readonly
          value={plantUMLCode}
        ></Textarea>
      </div>
    </Card>
  </div>
</div>
