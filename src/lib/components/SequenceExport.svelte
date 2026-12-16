<script>
  import { Button, Input, Label, Radio } from "flowbite-svelte";
  import {
    DownloadSolid,
    FileCopySolid,
    WindowSolid,
  } from "flowbite-svelte-icons";

  let { logFilename = "" } = $props();

  let imageFormat = $state("png");
  let sizeMode = $state("auto");
  let customSize = $state(1080);
  let backgroundColor = $state("transparent");
  // svelte-ignore state_referenced_locally
  let filename = $state(`Sequence_${logFilename || "diagram"}.png`);

  let copyStatus = $state("");
  let copyStatusTimeout = null;

  // Track changes to logFilename when a new HAR file is loaded
  // svelte-ignore state_referenced_locally
  let prevLogFilename = logFilename;
  $effect(() => {
    if (logFilename !== prevLogFilename) {
      prevLogFilename = logFilename;
      filename = `Sequence_${logFilename || "diagram"}.${imageFormat}`;
    }
  });

  // Update file extension whenever imageFormat changes
  $effect(() => {
    const ext = imageFormat;
    if (filename && !filename.endsWith(`.${ext}`)) {
      filename = filename.replace(/\.(png|svg)$/, `.${ext}`);
    }
  });

  async function getImageBlob() {
    const svg = document.querySelector("#graph svg");
    if (!svg) return null;

    const svgData = new XMLSerializer().serializeToString(svg);

    if (imageFormat === "svg") {
      return new Blob([svgData], { type: "image/svg+xml" });
    }

    return new Promise((resolve) => {
      const canvas = document.createElement("canvas");
      const svgSize = svg.getBoundingClientRect();

      let width = svgSize.width || 800;
      let height = svgSize.height || 600;
      const aspectRatio = width / height;

      if (sizeMode === "width") {
        width = customSize;
        height = width / aspectRatio;
      } else if (sizeMode === "height") {
        height = customSize;
        width = height * aspectRatio;
      }

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");

      if (backgroundColor !== "transparent") {
        if (backgroundColor === "white") {
          ctx.fillStyle = "#fff";
        } else if (backgroundColor === "dark") {
          ctx.fillStyle = "rgb(17,24,39)";
        } else if (backgroundColor === "black") {
          ctx.fillStyle = "#000";
        }
        ctx.fillRect(0, 0, width, height);
      }

      const image = new Image();
      image.onload = () => {
        ctx.drawImage(image, 0, 0, width, height);
        canvas.toBlob((blob) => resolve(blob), "image/png");
      };
      image.onerror = () => resolve(null);

      const bytes = new TextEncoder().encode(svgData);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Data = btoa(binary);
      image.src = `data:image/svg+xml;base64,${base64Data}`;
    });
  }

  async function exportDiagram() {
    const blob = await getImageBlob();
    if (!blob) return;

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function copyToClipboard() {
    try {
      const svg = document.querySelector("#graph svg");
      if (!svg) return;

      if (imageFormat === "svg") {
        const svgData = new XMLSerializer().serializeToString(svg);
        await navigator.clipboard.writeText(svgData);
      } else {
        const blob = await getImageBlob();
        if (!blob) return;
        await navigator.clipboard.write([
          new ClipboardItem({
            [blob.type]: blob,
          }),
        ]);
      }

      showCopyStatus("Copied!");
    } catch (err) {
      showCopyStatus("Failed to copy");
      console.error("Failed to copy image:", err);
    }
  }

  async function showPreview() {
    const svg = document.querySelector("#graph svg");
    if (!svg) return;

    if (imageFormat === "svg") {
      const svgData = new XMLSerializer().serializeToString(svg);
      const html = `<!DOCTYPE html>
<html>
  <head>
    <title>SVG Preview</title>
    <style>
      body { margin: 0; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
      svg { max-width: 100%; height: auto; }
    </style>
  </head>
  <body>${svgData}</body>
</html>`;
      const blob = new Blob([html], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      const blob = await getImageBlob();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  function showCopyStatus(status) {
    copyStatus = status;
    clearTimeout(copyStatusTimeout);
    copyStatusTimeout = setTimeout(() => {
      copyStatus = "";
    }, 2000);
  }
</script>

<div>
  <div class="flex flex-col p-2">
    <div class="flex flex-col">
      <div class="mb-3">
        <Label class="mb-2">Export Format</Label>
        <div class="flex gap-4">
          <Radio bind:group={imageFormat} value="png">PNG</Radio>
          <Radio bind:group={imageFormat} value="svg">SVG</Radio>
        </div>
      </div>

      <div class="mb-3">
        <Label class="mb-2">Output filename</Label>
        <div class="flex">
          <Input
            type="text"
            bind:value={filename}
            size="sm"
            class="flex-grow"
          />
        </div>
      </div>

      {#if imageFormat === "png"}
        <div class="mb-3">
          <Label class="mb-2">Background</Label>
          <div class="flex gap-4 flex-wrap">
            <Radio bind:group={backgroundColor} value="transparent">Transparent</Radio>
            <Radio bind:group={backgroundColor} value="white">White</Radio>
            <Radio bind:group={backgroundColor} value="dark">Dark</Radio>
            <Radio bind:group={backgroundColor} value="black">Black</Radio>
          </div>
        </div>
      {/if}
    </div>

    <div class="flex flex-col">
      {#if imageFormat === "png"}
        <div class="mb-2">
          <Label class="mb-2">Size</Label>
          <div class="flex gap-4">
            <Radio bind:group={sizeMode} value="auto">Auto</Radio>
            <Radio bind:group={sizeMode} value="width">Width</Radio>
            <Radio bind:group={sizeMode} value="height">Height</Radio>
          </div>
        </div>

        {#if sizeMode !== "auto"}
          <div class="mb-3">
            <Label class="mb-2">Size (pixels)</Label>
            <Input
              type="number"
              bind:value={customSize}
              min="100"
              max="10000"
              size="sm"
            />
          </div>
        {/if}
      {/if}
    </div>
  </div>

  <div class="mb-5 flex flex-col flex-wrap content-center gap-2">
    <Button size="xs" color="light" onclick={copyToClipboard}>
      <FileCopySolid class="w-4 h-4 me-2" />{copyStatus || "Copy to Clipboard"}
    </Button>

    <Button size="xs" color="light" onclick={showPreview}>
      <WindowSolid class="w-4 h-4 me-2" />Preview in New Tab
    </Button>

    <Button size="sm" onclick={exportDiagram}>
      <DownloadSolid class="w-4 h-4 me-2" />Export to {imageFormat === "png" ? "PNG" : "SVG"} file
    </Button>
  </div>
</div>
