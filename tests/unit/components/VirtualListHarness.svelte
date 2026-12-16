<script>
  import VirtualEntryList from "$lib/components/VirtualEntryList.svelte";

  let {
    items = [],
    height = 200,
    defaultItemSize = 30,
    getItemSize = undefined,
    overscan = 2,
  } = $props();
</script>

<VirtualEntryList
  {items}
  {height}
  {defaultItemSize}
  {getItemSize}
  {overscan}
  getKey={(item) => item.id}
>
  {#snippet row(item, index)}
    <div data-testid="vrow-{item.id}" data-index={index}>{item.label}</div>
  {/snippet}
</VirtualEntryList>
