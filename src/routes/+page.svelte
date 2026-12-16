<script>
  import { getContext, hasContext, onMount } from "svelte";
  import { validateHar } from "$lib/harValidator";
  import { SAMPLE_HAR_CONTEXT_KEY } from "$lib/sampleHarCatalog";
  import {
    normalizeHarEntry,
    processHarData,
    computeEntryStats,
    filterHarEntries,
    buildExportHar,
  } from "$lib/harProcessor";
  import {
    statusRanges,
    communicationTypes,
    httpMethods,
    messageElements,
  } from "$lib/constants";

  import FilterBar from "$lib/components/FilterBar.svelte";
  import EntryDetailTable from "$lib/components/EntryDetailTable.svelte";
  import EntryCacheTable from "$lib/components/EntryCacheTable.svelte";
  import SequenceTab from "$lib/components/SequenceTab.svelte";
  import CookieTab from "$lib/components/CookieTab.svelte";
  import StatisticsTab from "$lib/components/StatisticsTab.svelte";

  import {
    Alert,
    Badge,
    Button,
    Fileupload,
    Label,
    TabItem,
    Tabs,
  } from "flowbite-svelte";
  import {
    BarsFromLeftOutline,
    ChartPieSolid,
    DrawSquareOutline,
    WindowOutline,
  } from "flowbite-svelte-icons";

  const MAX_REALTIME_ENTRIES = 5000;
  const appVersion =
    typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.6.0";
  const sampleContext = hasContext(SAMPLE_HAR_CONTEXT_KEY)
    ? getContext(SAMPLE_HAR_CONTEXT_KEY)
    : null;

  // File & alert states
  let showEmptyFileAlert = $state(false);
  let showFileErrorAlert = $state(false);
  let validationErrors = $state([]);
  let logFilename = $state("");
  let logVersion = $state("");
  let logCreator = $state("");
  let logComment = $state("");
  let fileUploadResetKey = $state(0);
  let datasetVersion = $state(0);

  // Primary HAR data (single flat array without nested `pages` references)
  let pages = $state([]);
  let entries = $state([]);
  let entryIdCounter = 0;

  // Real-time DevTools capture states
  let realtimeMode = $state(false);
  let isCapturing = $state(false);
  let myTabId = null;

  // Filter states
  let urlFilter = $state("");
  let selectedDomains = $state([]);
  let selectedMethods = $state([...httpMethods]);
  let selectedStatusRanges = $state([...statusRanges]);
  let selectedTypes = $state([...communicationTypes]);
  let selectedMessageElements = $state([...messageElements]);

  // Shared table display options
  let isPathTruncated = $state(true);
  let isDomainTruncated = $state(true);

  // Derived statistics and filtered entries (computed in O(N) single passes)
  const hasPagesInfo = $derived(pages.length > 0);
  const totalStats = $derived(computeEntryStats(entries));

  const filteredEntries = $derived(
    filterHarEntries(entries, {
      urlFilter,
      selectedDomains,
      selectedMethods,
      selectedStatusRanges,
      selectedTypes,
      selectedMessageElements,
    })
  );

  const filteredStats = $derived(computeEntryStats(filteredEntries));

  onMount(() => {
    const unregisterSampleLoader = sampleContext?.registerLoader(
      (rawText, sample, fetchError) => {
        realtimeMode = false;
        isCapturing = false;
        logFilename = sample?.filename || "sample.har";
        fileUploadResetKey += 1;
        resetDataState();

        if (fetchError || !rawText) {
          showFileErrorAlert = true;
          validationErrors = [
            {
              path: "",
              message:
                fetchError?.message || "Failed to load the selected sample HAR file.",
            },
          ];
          return false;
        }

        return parseAndApplyHarText(rawText);
      }
    );

    if (typeof window === "undefined" || typeof document === "undefined") {
      return () => {
        unregisterSampleLoader?.();
      };
    }

    if (
      localStorage.getItem("color-theme") === "dark" ||
      (!("color-theme" in localStorage) &&
        window.matchMedia("(prefers-color-scheme: dark)").matches)
    ) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("mode") === "realtime") {
      realtimeMode = true;

      const sendTabReady = (tabId) => {
        if (globalThis.chrome?.runtime?.sendMessage) {
          globalThis.chrome.runtime
            .sendMessage({ type: "TAB_READY", tabId })
            .catch((err) => console.warn("TAB_READY send failed:", err));
        }
      };

      if (globalThis.chrome?.tabs?.getCurrent) {
        globalThis.chrome.tabs.getCurrent((tab) => {
          myTabId = tab?.id ?? null;
          sendTabReady(myTabId);
        });
      } else {
        sendTabReady(null);
      }
    }

    if (globalThis.chrome?.runtime?.onMessage) {
      const messageListener = (message, _sender, sendResponse) => {
        if (message?.type === "DEVTOOLS_FORWARD") {
          if (message.targetTabId && myTabId && message.targetTabId !== myTabId) {
            return false;
          }

          const payload = message.payload;
          if (!payload) return false;

          if (payload.type === "DEVTOOLS_READY") {
            realtimeMode = true;
            if (payload.isCapturing) {
              isCapturing = true;
            }
          } else if (payload.type === "REALTIME_ENTRIES") {
            handleRealtimeEntries(payload.entries);
          } else if (payload.type === "CAPTURE_STARTED") {
            isCapturing = true;
          } else if (payload.type === "CAPTURE_STOPPED") {
            isCapturing = false;
          } else if (payload.type === "CLEAR_ENTRIES") {
            clearRealtimeEntries();
          }

          sendResponse?.({ success: true });
          return true;
        }
        return false;
      };

      globalThis.chrome.runtime.onMessage.addListener(messageListener);
      return () => {
        unregisterSampleLoader?.();
        globalThis.chrome?.runtime?.onMessage?.removeListener(messageListener);
      };
    }

    return () => {
      unregisterSampleLoader?.();
    };
  });

  function resetDataState() {
    datasetVersion += 1;
    logVersion = "";
    logCreator = "";
    logComment = "";
    showEmptyFileAlert = false;
    showFileErrorAlert = false;
    validationErrors = [];
    entryIdCounter = 0;
    pages = [];
    entries = [];
    urlFilter = "";
    selectedDomains = [];
    selectedMethods = [...httpMethods];
    selectedStatusRanges = [...statusRanges];
    selectedTypes = [...communicationTypes];
    selectedMessageElements = [...messageElements];
  }

  function parseAndApplyHarText(rawText) {
    try {
      const validationResult = validateHar(rawText);
      const harContent = validationResult.parsedHar;

      if (!validationResult.isValid) {
        showFileErrorAlert = true;
        validationErrors = validationResult.errors;
        if (!harContent) {
          console.error(
            "HAR validation failed and no data could be parsed.",
            validationResult.errors
          );
          return false;
        }
        console.warn(
          "HAR validation issues found, attempting partial processing:",
          validationResult.errors
        );
      }

      if (!harContent?.log?.entries || !Array.isArray(harContent.log.entries)) {
        showFileErrorAlert = true;
        if (validationErrors.length === 0) {
          validationErrors = [
            {
              path: "log",
              message:
                "The 'log' object or 'entries' array is missing or invalid in the HAR file.",
            },
          ];
        }
        return false;
      }

      if (harContent.log.entries.length === 0) {
        showEmptyFileAlert = true;
        if (harContent.log.version) logVersion = harContent.log.version;
        if (harContent.log.creator?.name) {
          logCreator = harContent.log.creator.version
            ? `${harContent.log.creator.name} (${harContent.log.creator.version})`
            : harContent.log.creator.name;
        }
        if (harContent.log.comment) logComment = harContent.log.comment;
        return false;
      }

      const processed = processHarData(harContent);
      pages = processed.pages;
      entries = processed.entries;
      entryIdCounter = processed.entries.length;
      logVersion = processed.metadata.logVersion;
      logCreator = processed.metadata.logCreator;
      logComment = processed.metadata.logComment;
      return true;
    } catch (error) {
      console.error("Error parsing HAR file:", error);
      showFileErrorAlert = true;
      validationErrors = [
        ...validationErrors,
        {
          path: "",
          message: `An error occurred while processing the HAR file: ${error.message}`,
        },
      ];
      return false;
    }
  }

  function analyzeHAR(event) {
    const file = event.target?.files?.[0];
    if (!file) return;

    sampleContext?.clearActiveSample();
    logFilename = file.name;
    resetDataState();

    const reader = new FileReader();

    reader.onload = (e) => {
      parseAndApplyHarText(e.target?.result);
    };

    reader.onerror = () => {
      showFileErrorAlert = true;
      validationErrors = [{ path: "", message: "Failed to read the file." }];
      console.error("FileReader error:", reader.error);
    };

    reader.readAsText(file);
  }

  function handleRealtimeEntries(newRawEntries) {
    if (!realtimeMode || !isCapturing || !Array.isArray(newRawEntries) || newRawEntries.length === 0) {
      return;
    }

    const normalizedBatch = newRawEntries.map((raw) =>
      normalizeHarEntry(raw, entryIdCounter++, false)
    );

    const combined = [...entries, ...normalizedBatch];
    entries =
      combined.length > MAX_REALTIME_ENTRIES
        ? combined.slice(combined.length - MAX_REALTIME_ENTRIES)
        : combined;
  }

  function startCapture() {
    if (isCapturing) return;
    entries = [];
    entryIdCounter = 0;

    if (globalThis.chrome?.runtime?.sendMessage) {
      globalThis.chrome.runtime
        .sendMessage({ type: "START_CAPTURE" })
        .catch((err) => console.error("Failed to send START_CAPTURE:", err));
    }
  }

  function stopCapture() {
    if (!isCapturing) return;
    if (globalThis.chrome?.runtime?.sendMessage) {
      globalThis.chrome.runtime
        .sendMessage({ type: "STOP_CAPTURE" })
        .catch((err) => console.error("Failed to send STOP_CAPTURE:", err));
    }
  }

  function clearRealtimeEntries() {
    entries = [];
    entryIdCounter = 0;
    selectedDomains = [];
  }

  function exportCapturedHAR() {
    if (entries.length === 0) return;

    const harObject = buildExportHar(entries, appVersion);
    const harJson = JSON.stringify(harObject, null, 2);
    const blob = new Blob([harJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `harlytics-capture-${Date.now()}.har`;
    a.click();
    URL.revokeObjectURL(url);
  }
</script>

<main class="p-4">
  <div id="action">
    <div class="grid grid-cols-12 mb-2 space-x-1">
      <div class="col-span-3 p-2 rounded">
        {#if realtimeMode}
          <div
            class="mb-4 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700"
          >
            <div class="flex items-center gap-2 mb-2">
              <Badge color={isCapturing ? "green" : "gray"}>
                {isCapturing ? "Capturing" : "Ready"}
              </Badge>
              <span class="text-sm text-gray-700 dark:text-gray-300">
                {entries.length} entries (filtered: {filteredEntries.length})
              </span>
            </div>

            <div class="flex gap-2 mb-2">
              <Button size="xs" color="green" onclick={startCapture} disabled={isCapturing}>
                Start Capture
              </Button>
              <Button size="xs" color="red" onclick={stopCapture} disabled={!isCapturing}>
                Stop
              </Button>
              <Button size="xs" color="light" onclick={clearRealtimeEntries}>
                Clear
              </Button>
            </div>

            <div class="flex gap-2">
              <Button
                size="xs"
                color="blue"
                onclick={exportCapturedHAR}
                disabled={entries.length === 0}
              >
                Export HAR
              </Button>
            </div>
          </div>
        {:else}
          <div class="mb-2">
            <Label for="fileUpload">Select HAR file</Label>
            {#key fileUploadResetKey}
              <Fileupload
                id="fileUpload"
                accept=".har"
                onchange={analyzeHAR}
                size="sm"
              />
            {/key}
          </div>
        {/if}

        {#if !realtimeMode && showEmptyFileAlert}
          <Alert color="yellow" dismissable bind:alertStatus={showEmptyFileAlert}>
            <span class="font-medium">Caution!</span>
            The selected HAR file ({logFilename}) contains no entries.
            <br />
            Please select another HAR file or create a new one using your browser.
          </Alert>
        {/if}

        {#if !realtimeMode && showFileErrorAlert}
          <Alert
            color="red"
            dismissable
            bind:alertStatus={showFileErrorAlert}
            onclose={() => {
              validationErrors = [];
            }}
          >
            <span class="font-medium">Error!</span>
            {#if validationErrors.length > 0}
              The HAR file has the following issues:
              <ul class="mt-1.5 ml-4 list-disc list-inside text-sm">
                {#each validationErrors as error}
                  <li>
                    {#if error.path}<strong>Path:</strong> {error.path || "Root"} - {/if}
                    {error.message}
                  </li>
                {/each}
              </ul>
            {:else}
              An error occurred while loading or processing the HAR file.
              <br />
              Please verify that the file is in the correct HAR format.
            {/if}
          </Alert>
        {/if}

        <div class="mb-2 text-gray-900 dark:text-gray-300">
          {#if logFilename}
            <div
              class="text-xs font-semibold text-indigo-700 dark:text-indigo-300 mb-0.5 truncate"
              title={logFilename}
              data-testid="loaded-har-filename"
            >
              Loaded: {logFilename}
            </div>
          {/if}
          {#if logCreator}
            <span>{logCreator}</span><br />
          {/if}
          {#if logVersion}
            <span>HAR format version : {logVersion}</span><br />
          {/if}
          {#if logComment}
            <p
              class="mt-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded p-2"
              data-testid="loaded-har-comment"
            >
              {logComment}
            </p>
          {/if}
        </div>

        <div class="mb-2">
          {#if hasPagesInfo}
            <Badge rounded color="indigo">Pages</Badge>
          {/if}
          {#if totalStats.hasInitiatorInfo}
            <Badge rounded color="indigo">_initiator</Badge>
          {/if}
        </div>

        <div>
          {#if totalStats.hasHeaderAuthData}
            <Badge rounded color="red">Header Auth</Badge>
          {/if}
          {#if totalStats.hasCookieData}
            <Badge rounded color="red">Cookie</Badge>
          {/if}
          {#if totalStats.hasPostData}
            <Badge rounded color="red">POST Data</Badge>
          {/if}
        </div>
      </div>

      <FilterBar
        uniqueDomains={totalStats.uniqueDomains}
        domainCounts={totalStats.domainCounts}
        {totalStats}
        {filteredStats}
        {datasetVersion}
        bind:selectedDomains
        bind:urlFilter
        bind:selectedMethods
        bind:selectedStatusRanges
        bind:selectedTypes
        bind:selectedMessageElements
      />
    </div>
  </div>

  <div id="display">
    <Tabs
      tabStyle="underline"
      class="mt-0"
      classes={{ content: "p-4 bg-white dark:bg-gray-900 rounded-lg mt-4" }}
    >
      <TabItem open class="p-0">
        {#snippet titleSlot()}
          <div class="flex items-center gap-2">
            <BarsFromLeftOutline size="sm" />Overview
          </div>
        {/snippet}
        <div id="analyzeDetailDisplay">
          <EntryDetailTable
            entries={filteredEntries}
            {pages}
            {logFilename}
            hasPriority={totalStats.hasPriority}
            bind:isPathTruncated
            bind:isDomainTruncated
          />
        </div>
      </TabItem>

      <TabItem class="p-0">
        {#snippet titleSlot()}
          <div class="flex items-center gap-2">
            <BarsFromLeftOutline size="sm" />Cache/CDN
          </div>
        {/snippet}
        <div id="analyzeCacheDisplay">
          <EntryCacheTable
            entries={filteredEntries}
            {pages}
            {logFilename}
            bind:isPathTruncated
            bind:isDomainTruncated
          />
        </div>
      </TabItem>

      <TabItem>
        {#snippet titleSlot()}
          <div class="flex items-center gap-2">
            <DrawSquareOutline size="sm" />Sequence
          </div>
        {/snippet}
        <SequenceTab
          {filteredEntries}
          {logFilename}
          hasPriority={totalStats.hasPriority}
        />
      </TabItem>

      <TabItem>
        {#snippet titleSlot()}
          <div class="flex items-center gap-2">
            <WindowOutline size="sm" />Cookie
          </div>
        {/snippet}
        <CookieTab
          {filteredEntries}
          {logFilename}
          {datasetVersion}
          hasSelectedTypes={selectedTypes.length > 0}
          bind:isPathTruncated
          bind:isDomainTruncated
        />
      </TabItem>

      <TabItem>
        {#snippet titleSlot()}
          <div class="flex items-center gap-2">
            <ChartPieSolid size="sm" />Statistics
          </div>
        {/snippet}
        <StatisticsTab {filteredEntries} />
      </TabItem>
    </Tabs>
  </div>
</main>

<style>
  :global(body) {
    font-size: 100%;
  }

  main {
    font-size: 80%;
  }

  #action {
    height: 100%;
  }

  :global(div[role="tabpanel"]) {
    padding: 1em;
    margin-top: 0;
  }
</style>
