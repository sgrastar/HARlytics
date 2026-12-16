<script>
  /**
   * Lightweight, dependency-free Svelte 5 Runes virtual list supporting
   * dynamic variable row heights (e.g. inline accordion detail expansion)
   * via prefix-sum offsets and O(log N) binary search.
   */
  let {
    items = [],
    height = 600,
    defaultItemSize = 27,
    getItemSize = undefined,
    getKey = (_, i) => i,
    overscan = 5,
    row,
  } = $props();

  let scrollTop = $state(0);

  // Prefix sums: offsets[i] is top offset of item i; offsets[items.length] is total height
  const layout = $derived.by(() => {
    const count = items.length;
    const offsets = new Float64Array(count + 1);
    let sum = 0;
    for (let i = 0; i < count; i++) {
      offsets[i] = sum;
      const size = getItemSize ? getItemSize(items[i], i) : defaultItemSize;
      sum += size > 0 ? size : defaultItemSize;
    }
    offsets[count] = sum;
    return { offsets, totalHeight: sum, count };
  });

  function findStartIndex(offsets, count, targetOffset) {
    let low = 0;
    let high = count - 1;
    while (low <= high) {
      const mid = (low + high) >>> 1;
      if (offsets[mid + 1] <= targetOffset) {
        low = mid + 1;
      } else if (offsets[mid] > targetOffset) {
        high = mid - 1;
      } else {
        return mid;
      }
    }
    return Math.min(low, Math.max(0, count - 1));
  }

  const visibleRange = $derived.by(() => {
    const { offsets, count, totalHeight } = layout;
    if (count === 0 || totalHeight === 0) {
      return { start: 0, end: -1 };
    }

    const clampedScroll = Math.max(0, Math.min(scrollTop, Math.max(0, totalHeight - height)));
    const firstVisible = findStartIndex(offsets, count, clampedScroll);
    const maxOffset = clampedScroll + height;

    let lastVisible = firstVisible;
    while (lastVisible < count - 1 && offsets[lastVisible + 1] < maxOffset) {
      lastVisible++;
    }

    return {
      start: Math.max(0, firstVisible - overscan),
      end: Math.min(count - 1, lastVisible + overscan),
    };
  });

  const visibleItems = $derived.by(() => {
    const { start, end } = visibleRange;
    const { offsets } = layout;
    if (end < start) return [];

    const slice = [];
    for (let i = start; i <= end; i++) {
      const top = offsets[i];
      const itemHeight = offsets[i + 1] - top;
      slice.push({
        index: i,
        item: items[i],
        key: getKey(items[i], i),
        top,
        height: itemHeight,
      });
    }
    return slice;
  });

  function handleScroll(e) {
    scrollTop = e.currentTarget.scrollTop;
  }
</script>

<div
  class="virtual-list-wrapper"
  style="height: {height}px; width: 100%;"
  onscroll={handleScroll}
>
  <div
    class="virtual-list-inner"
    style="height: {layout.totalHeight}px;"
  >
    {#each visibleItems as vItem (vItem.key)}
      <div
        class="virtual-list-item"
        style="position: absolute; top: {vItem.top}px; left: 0; width: 100%; min-height: {vItem.height}px;"
      >
        {@render row(vItem.item, vItem.index)}
      </div>
    {/each}
  </div>
</div>

<style>
  .virtual-list-wrapper {
    overflow: auto;
    position: relative;
    -webkit-overflow-scrolling: touch;
  }

  .virtual-list-inner {
    position: relative;
    width: 100%;
  }
</style>
