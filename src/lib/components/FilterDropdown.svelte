<script>
  import { Button, DropdownDivider } from "flowbite-svelte";
  import { ChevronDownOutline, FilterSolid } from "flowbite-svelte-icons";

  /**
   * Reusable hover/click multi-select filter dropdown
   * Replaces 4 duplicated dropdown blocks in +page.svelte
   */
  let {
    testId,
    label,
    items = [],
    isOpen = false,
    isPinned = false,
    alignRight = false,
    isAllSelected = true,
    onOpen = () => {},
    onClose = () => {},
    onTogglePin = () => {},
    onToggleAll = () => {},
    onToggleItem = () => {},
  } = $props();

  const isFiltered = $derived(!isAllSelected);
  const buttonColor = $derived(isFiltered ? "primary" : "light");
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="relative inline-block col-span-2 ml-2 mr-2"
  data-testid={testId}
  onmouseenter={() => onOpen()}
  onmouseleave={() => onClose(false)}
>
  <Button
    color={buttonColor}
    size="sm"
    class="w-full"
    aria-expanded={isOpen}
    onclick={(e) => {
      e.stopPropagation();
      onTogglePin();
    }}
  >
    {#if isFiltered}
      <FilterSolid class="w-3 h-3 mr-1" />
    {/if}
    {label}
    <ChevronDownOutline
      class="w-3 h-3 ml-2 transition-transform duration-150 {isOpen ? 'rotate-180' : ''}"
    />
  </Button>

  {#if isOpen}
    <!-- `pt-1.5` (instead of `mt-1`) creates an unbroken hover bridge between button and menu -->
    <div
      class="absolute top-full {alignRight ? 'right-0' : 'left-0'} pt-1.5 z-50 w-56"
      onmouseenter={() => onOpen()}
    >
      <div
        class="bg-white rounded-lg shadow-lg dark:bg-gray-800 p-3 space-y-2 text-sm border {isPinned
          ? 'border-primary-400 dark:border-primary-500'
          : 'border-gray-200 dark:border-gray-700'}"
      >
        <div class="px-2 py-1">
          <label class="rounded p-2 hover:bg-gray-100 dark:hover:bg-gray-600 flex items-center cursor-pointer text-sm font-medium text-gray-900 dark:text-gray-300">
            <input
              type="checkbox"
              class="sr-only peer"
              checked={isAllSelected}
              onchange={(e) => onToggleAll(e.currentTarget.checked)}
            />
            <span
              class="me-3 shrink-0 bg-gray-200 rounded-full peer-focus:ring-4 peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:bg-white after:border-gray-300 after:border after:rounded-full after:transition-all dark:bg-gray-700 dark:border-gray-600 peer-focus:ring-primary-300 dark:peer-focus:ring-primary-800 peer-checked:bg-primary-600 w-9 h-5 after:top-[2px] after:start-[2px] after:h-4 after:w-4 relative"
            ></span>
            All
          </label>
        </div>

        <DropdownDivider />

        {#each items as item (item.key)}
          <div class="rounded p-1 hover:bg-gray-100 dark:hover:bg-gray-600">
            <label class="text-sm font-medium text-gray-900 dark:text-gray-300 flex items-center cursor-pointer">
              <input
                type="checkbox"
                class="w-4 h-4 bg-gray-100 border-gray-300 dark:ring-offset-gray-800 focus:ring-2 me-2 dark:bg-gray-700 dark:border-gray-600 rounded text-primary-600 focus:ring-primary-500 dark:focus:ring-primary-600"
                checked={item.checked}
                onchange={() => onToggleItem(item.key)}
              />
              {item.label} ({item.filteredCount}/{item.totalCount})
            </label>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
