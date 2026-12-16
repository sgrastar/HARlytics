<script>
  import "../app.css";
  import { onMount, setContext } from "svelte";
  import { Badge, Button, Modal } from "flowbite-svelte";
  import CustomDarkMode from "../lib/components/CustomDarkMode.svelte";
  import { GithubSolid, HomeSolid } from "flowbite-svelte-icons";
  import {
    SAMPLE_HAR_CONTEXT_KEY,
    SAMPLE_HAR_FILES,
    isCloudEditionLocation,
  } from "$lib/sampleHarCatalog";

  let { children } = $props();

  const appVersion =
    typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.6.0";
  const buildTimestamp =
    typeof __BUILD_TIMESTAMP__ !== "undefined"
      ? __BUILD_TIMESTAMP__
      : "Development Build";

  let isLive = $state(false);
  let scrollingModal = $state(false);
  let licenseText = $state("");
  let mounted = $state(false);
  let fadeOut = $state(false);

  // Cloud Edition sample HAR switcher state
  let activeSampleId = $state(null);
  let loadingSampleId = $state(null);
  let registeredSampleLoader = null;

  setContext(SAMPLE_HAR_CONTEXT_KEY, {
    get activeSampleId() {
      return activeSampleId;
    },
    get loadingSampleId() {
      return loadingSampleId;
    },
    clearActiveSample() {
      activeSampleId = null;
    },
    registerLoader(fn) {
      registeredSampleLoader = fn;
      return () => {
        if (registeredSampleLoader === fn) {
          registeredSampleLoader = null;
        }
      };
    },
  });

  async function handleSelectSample(sample) {
    if (!sample || loadingSampleId) return;
    loadingSampleId = sample.id;

    try {
      const response = await fetch(sample.url);
      if (!response.ok) {
        throw new Error(
          `Failed to fetch sample HAR (${response.status} ${response.statusText || ""})`.trim()
        );
      }
      const rawText = await response.text();
      if (registeredSampleLoader) {
        const loaded = registeredSampleLoader(rawText, sample, null);
        activeSampleId = loaded ? sample.id : null;
      }
    } catch (error) {
      console.error("Error loading sample HAR:", error);
      if (registeredSampleLoader) {
        registeredSampleLoader(null, sample, error);
      }
      activeSampleId = null;
    } finally {
      loadingSampleId = null;
    }
  }

  const btnClass =
    "text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-xl p-2";

  onMount(() => {
    if (typeof window !== "undefined") {
      isLive = isCloudEditionLocation(window.location);
    }

    fetch("licenses.txt")
      .then((res) => res.text())
      .then((text) => {
        licenseText = text;
      })
      .catch(() => {
        licenseText = "";
      });

    const mountTimer = setTimeout(() => {
      mounted = true;
    }, 100);

    const fadeTimer = setTimeout(() => {
      fadeOut = true;
    }, 2500);

    return () => {
      clearTimeout(mountTimer);
      clearTimeout(fadeTimer);
    };
  });
</script>

{#if !fadeOut}
  <div
    class="fixed inset-0 z-[9999] flex items-center justify-center bg-gray-100 transition-opacity duration-1000 ease-in-out opacity-100"
  >
    <div
      class="text-center transform transition-all duration-1000 ease-in-out {mounted
        ? 'translate-y-0 opacity-100'
        : 'translate-y-4 opacity-0'}"
    >
      <h1 class="text-4xl font-bold text-black mb-4">
        <img
          src="favicon.png"
          alt="logo"
          style="display: inline-block; width:.75em"
        /> HARlytics
      </h1>
      <p
        class="text-gray-600"
        style="text-align-last: justify; font-family:serif"
      >
        {mounted ? "Making HTTP tell its story" : "Loading..."}
      </p>
    </div>
  </div>
{/if}

<div
  class="transition-opacity duration-500 {fadeOut
    ? 'opacity-100'
    : 'opacity-0'}"
>
  <header class="text-white body-font bg-gray-800">
    <div
      class="mx-auto flex flex-wrap px-4 py-1 flex-col md:flex-row items-center gap-y-1"
    >
      <div class="flex flex-wrap items-center">
        <div class="flex flex-row items-center">
          <img
            src="favicon.png"
            alt="logo"
            style="display: inline-block; margin-right:.5em"
            width="15px"
            height="15px"
          />
          <span>HARlytics</span>
        </div>

        {#if isLive}
          <div
            class="flex flex-wrap items-center gap-1.5 ml-3 pl-3 border-l border-gray-600"
            data-testid="sample-har-toolbar"
            aria-label="Sample HAR presets"
          >
            <span
              class="text-[11px] font-medium uppercase tracking-wider text-gray-400 mr-0.5 select-none"
            >
              Samples:
            </span>
            {#each SAMPLE_HAR_FILES as sample (sample.id)}
              {@const isActive = activeSampleId === sample.id}
              {@const isLoading = loadingSampleId === sample.id}
              <button
                type="button"
                data-testid="sample-har-btn-{sample.id}"
                aria-pressed={isActive}
                title={sample.description}
                disabled={Boolean(loadingSampleId)}
                onclick={() => handleSelectSample(sample)}
                class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-medium transition-colors border cursor-pointer disabled:opacity-60 {isActive
                  ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm'
                  : 'bg-gray-700/80 text-gray-200 border-gray-600 hover:bg-gray-600 hover:text-white'}"
              >
                {#if isLoading}
                  <span
                    class="inline-block w-2 h-2 rounded-full border border-white border-t-transparent animate-spin"
                  ></span>
                {:else if isActive}
                  <span
                    class="inline-block w-1.5 h-1.5 rounded-full bg-emerald-300"
                  ></span>
                {/if}
                {sample.label}
              </button>
            {/each}
          </div>
        {/if}
      </div>

      <nav
        class="md:ml-auto flex flex-wrap items-center space-x-2 text-base justify-center"
      >
        <CustomDarkMode {btnClass} />
        <div
          id="buildTimestamp"
          class="text-xs"
          title="Build: {buildTimestamp}"
        >
          v{appVersion}
        </div>
        <div class="text-xs">
          <a
            href="https://github.com/sgrastar/HARlytics/releases"
            target="_blank"
            rel="noreferrer"
          >
            Release Note
          </a>
        </div>
        {#if isLive}
          <Badge
            large
            color="indigo"
            class="ml-4"
            data-testid="cloud-edition-badge"
          >
            Cloud Edition
          </Badge>
        {/if}
        <Button
          color="light"
          size="sm"
          class="px-2 py-0"
          onclick={() => (scrollingModal = true)}
          autoclose
        >
          License
        </Button>
        <a
          href="https://harlytics.com/"
          target="_blank"
          rel="noreferrer"
          title="HARlytics.com"
        >
          <HomeSolid />
        </a>
        <a
          href="https://github.com/sgrastar/HARlytics"
          target="_blank"
          rel="noreferrer"
          title="GitHub"
        >
          <GithubSolid />
        </a>
      </nav>
    </div>
  </header>

  <Modal title="License" bind:open={scrollingModal}>
    <h3 class="text-lg font-semibold text-gray-900 dark:text-white">HARlytics</h3>
    <p class="text-base leading-relaxed text-gray-500 dark:text-gray-400">
      The MIT License (MIT)
    </p>
    <p class="text-base leading-relaxed text-gray-500 dark:text-gray-400">
      Copyright (c) 2024 Yuta Hoshina &lt;yuta@sgrastar.org&gt;<br />
      (<a
        href="https://github.com/sgrastar/HARlytics"
        target="_blank"
        rel="noreferrer"
      >
        https://github.com/sgrastar/HARlytics
      </a>)
    </p>

    <p class="text-base leading-relaxed text-gray-500 dark:text-gray-400">
      Permission is hereby granted, free of charge, to any person obtaining a
      copy of this software and associated documentation files (the "Software"),
      to deal in the Software without restriction, including without limitation
      the rights to use, copy, modify, merge, publish, distribute, sublicense,
      and/or sell copies of the Software, and to permit persons to whom the
      Software is furnished to do so, subject to the following conditions:
    </p>

    <p class="text-base leading-relaxed text-gray-500 dark:text-gray-400">
      The above copyright notice and this permission notice shall be included in
      all copies or substantial portions of the Software.
    </p>

    <p class="text-base leading-relaxed text-gray-500 dark:text-gray-400">
      THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
      IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
      FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
      THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
      LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
      FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
      DEALINGS IN THE SOFTWARE.
    </p>
    <hr />
    <pre
      class="text-gray-700 dark:text-gray-300"
      style="width: 100%; white-space: pre-wrap; font-size: 75%;">{licenseText}</pre>
  </Modal>

  {@render children?.()}
</div>

<style>
  :global(body) {
    transition: background-color 0.3s ease, color 0.3s ease;
  }
</style>
