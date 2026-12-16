<script>
  import { Label, Button, MultiSelect, Search } from "flowbite-svelte";
  import { getTopDomain } from "$lib/utils";
  import {
    statusRanges,
    communicationTypes,
    httpMethods,
    messageElements,
  } from "$lib/constants";
  import FilterDropdown from "$lib/components/FilterDropdown.svelte";

  let {
    uniqueDomains = [],
    domainCounts = {},
    totalStats = {},
    filteredStats = {},
    datasetVersion = 0,
    selectedDomains = $bindable([]),
    urlFilter = $bindable(""),
    selectedMethods = $bindable([...httpMethods]),
    selectedStatusRanges = $bindable([...statusRanges]),
    selectedTypes = $bindable([...communicationTypes]),
    selectedMessageElements = $bindable([...messageElements]),
  } = $props();

  const CLOSE_DELAY = 280;

  let activeDropdown = $state(null);
  let pinnedDropdown = $state(null);
  let filterBarElem = $state(null);
  let closeTimers = {};
  let urlInputDraft = $state("");
  let prevDatasetVersion = -1;

  $effect(() => {
    if (datasetVersion !== prevDatasetVersion) {
      prevDatasetVersion = datasetVersion;
      urlInputDraft = "";
      activeDropdown = null;
      pinnedDropdown = null;
    }
  });

  $effect(() => {
    const trimmed = (urlInputDraft ?? "").trim();
    if (trimmed === "") {
      urlFilter = "";
      return;
    }
    const timer = setTimeout(() => {
      urlFilter = trimmed;
    }, 300);
    return () => clearTimeout(timer);
  });

  // Close open/pinned dropdown when clicking outside or pressing Escape
  $effect(() => {
    if (!activeDropdown || typeof window === "undefined") return;

    const handleDocPointerDown = (e) => {
      if (filterBarElem && !filterBarElem.contains(e.target)) {
        Object.values(closeTimers).forEach(clearTimeout);
        activeDropdown = null;
        pinnedDropdown = null;
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        Object.values(closeTimers).forEach(clearTimeout);
        activeDropdown = null;
        pinnedDropdown = null;
      }
    };

    document.addEventListener("pointerdown", handleDocPointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleDocPointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  });

  // Keep draft input synced if parent resets urlFilter (e.g. when loading a new HAR file)
  $effect(() => {
    if (urlFilter === "" && urlInputDraft !== "") {
      urlInputDraft = "";
    }
  });

  const domainOptions = $derived(
    [...uniqueDomains]
      .sort((a, b) => {
        const topA = getTopDomain(a);
        const topB = getTopDomain(b);
        return topA.localeCompare(topB) || a.localeCompare(b);
      })
      .map((domain) => ({
        value: domain,
        name: `${domain} (${domainCounts[domain] || 0})`,
      }))
  );

  const methodItems = $derived(
    httpMethods.map((method) => ({
      key: method,
      label: method,
      checked: selectedMethods.includes(method),
      filteredCount: filteredStats.methodCounts?.[method] || 0,
      totalCount: totalStats.methodCounts?.[method] || 0,
    }))
  );

  const statusItems = $derived(
    statusRanges.map((range) => ({
      key: range.label,
      label: range.label,
      checked: selectedStatusRanges.some((r) => r.label === range.label),
      filteredCount: filteredStats.statusCounts?.[range.label] || 0,
      totalCount: totalStats.statusCounts?.[range.label] || 0,
    }))
  );

  const typeItems = $derived(
    communicationTypes.map((type) => ({
      key: type,
      label: type,
      checked: selectedTypes.includes(type),
      filteredCount: filteredStats.typeCounts?.[type] || 0,
      totalCount: totalStats.typeCounts?.[type] || 0,
    }))
  );

  const messageItems = $derived(
    messageElements.map((elem) => ({
      key: elem,
      label: elem,
      checked: selectedMessageElements.includes(elem),
      filteredCount: filteredStats.messageTypeCounts?.[elem] || 0,
      totalCount: totalStats.messageTypeCounts?.[elem] || 0,
    }))
  );

  function openDropdown(type) {
    Object.values(closeTimers).forEach(clearTimeout);
    if (pinnedDropdown && pinnedDropdown !== type) {
      return;
    }
    activeDropdown = type;
  }

  function togglePinDropdown(type) {
    Object.values(closeTimers).forEach(clearTimeout);
    if (pinnedDropdown === type) {
      pinnedDropdown = null;
      activeDropdown = null;
    } else {
      pinnedDropdown = type;
      activeDropdown = type;
    }
  }

  function closeDropdown(type, immediate = false) {
    clearTimeout(closeTimers[type]);
    if (immediate === true) {
      if (activeDropdown === type) activeDropdown = null;
      if (pinnedDropdown === type) pinnedDropdown = null;
      return;
    }
    if (pinnedDropdown === type) {
      return;
    }
    closeTimers[type] = setTimeout(() => {
      if (activeDropdown === type && pinnedDropdown !== type) {
        activeDropdown = null;
      }
    }, CLOSE_DELAY);
  }

  function toggleMethod(method) {
    if (selectedMethods.includes(method)) {
      selectedMethods = selectedMethods.filter((m) => m !== method);
    } else {
      selectedMethods = [...selectedMethods, method];
    }
  }

  function toggleStatusRange(label) {
    const target = statusRanges.find((r) => r.label === label);
    if (!target) return;
    if (selectedStatusRanges.some((r) => r.label === label)) {
      selectedStatusRanges = selectedStatusRanges.filter((r) => r.label !== label);
    } else {
      selectedStatusRanges = [...selectedStatusRanges, target];
    }
  }

  function toggleType(type) {
    if (selectedTypes.includes(type)) {
      selectedTypes = selectedTypes.filter((t) => t !== type);
    } else {
      selectedTypes = [...selectedTypes, type];
    }
  }

  function toggleMessageElement(elem) {
    if (selectedMessageElements.includes(elem)) {
      selectedMessageElements = selectedMessageElements.filter((t) => t !== elem);
    } else {
      selectedMessageElements = [...selectedMessageElements, elem];
    }
  }
</script>

<div bind:this={filterBarElem} class="col-span-9 p-2 rounded bg-gray-0 dark:bg-gray-800">
  <div class="grid grid-cols-12 mb-2 items-center">
    <div class="col-span-10" id="domainFilterDiv">
      <Label for="domainFilter">Filter by Domain:</Label>
      <MultiSelect
        id="domainFilter"
        bind:value={selectedDomains}
        items={domainOptions}
        size="sm"
        placeholder="Load the file and select the domain(s) you want to analyze..."
      />
    </div>
    <div class="col-span-2 flex justify-center">
      <Button
        size="xs"
        color="light"
        onclick={() => (selectedDomains = [...uniqueDomains])}
      >
        Select All Domains
      </Button>
    </div>
  </div>

  <div class="grid grid-cols-12 mb-2 items-end">
    <div class="col-span-4">
      <Label for="urlFilter">URL Filters (any match):</Label>
      <Search
        type="text"
        id="urlFilter"
        bind:value={urlInputDraft}
        placeholder="comma-separated, use '-' to exclude"
        size="sm"
      />
    </div>

    <FilterDropdown
      testId="method-filter"
      label="Method Filter"
      items={methodItems}
      isOpen={activeDropdown === "method"}
      isPinned={pinnedDropdown === "method"}
      isAllSelected={selectedMethods.length === httpMethods.length}
      onOpen={() => openDropdown("method")}
      onClose={(imm) => closeDropdown("method", imm)}
      onTogglePin={() => togglePinDropdown("method")}
      onToggleAll={(checked) => (selectedMethods = checked ? [...httpMethods] : [])}
      onToggleItem={toggleMethod}
    />

    <FilterDropdown
      testId="status-filter"
      label="Status Filter"
      items={statusItems}
      isOpen={activeDropdown === "status"}
      isPinned={pinnedDropdown === "status"}
      isAllSelected={selectedStatusRanges.length === statusRanges.length}
      onOpen={() => openDropdown("status")}
      onClose={(imm) => closeDropdown("status", imm)}
      onTogglePin={() => togglePinDropdown("status")}
      onToggleAll={(checked) => (selectedStatusRanges = checked ? [...statusRanges] : [])}
      onToggleItem={toggleStatusRange}
    />

    <FilterDropdown
      testId="type-filter"
      label="mimeType Filter"
      items={typeItems}
      isOpen={activeDropdown === "type"}
      isPinned={pinnedDropdown === "type"}
      isAllSelected={selectedTypes.length === communicationTypes.length}
      onOpen={() => openDropdown("type")}
      onClose={(imm) => closeDropdown("type", imm)}
      onTogglePin={() => togglePinDropdown("type")}
      onToggleAll={(checked) => (selectedTypes = checked ? [...communicationTypes] : [])}
      onToggleItem={toggleType}
    />

    <FilterDropdown
      testId="message-filter"
      label="Message Filter"
      items={messageItems}
      isOpen={activeDropdown === "messageElement"}
      isPinned={pinnedDropdown === "messageElement"}
      alignRight={true}
      isAllSelected={selectedMessageElements.length === messageElements.length}
      onOpen={() => openDropdown("messageElement")}
      onClose={(imm) => closeDropdown("messageElement", imm)}
      onTogglePin={() => togglePinDropdown("messageElement")}
      onToggleAll={(checked) => (selectedMessageElements = checked ? [...messageElements] : [])}
      onToggleItem={toggleMessageElement}
    />
  </div>
</div>

<style>
  :global(#domainFilterDiv div[role="listbox"] span) {
    height: 4.2em;
    overflow: auto;
  }
</style>
