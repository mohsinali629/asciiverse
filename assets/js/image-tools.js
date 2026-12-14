/* ==========================================================================
   ASCIIVERSE — Client-Side Image Suite (ES module)
   1. Format converter (WebP, PNG, JPEG, real BMP, real ICO) + batch mode
   2. Precision resizer & presets
   3. CyberFX filters (halftone, pixelate, glitch, duotone, sobel, noir)
   4. Dominant colour palette extractor & Base64 encoder

   BMP/ICO byte encoding lives in ./core.mjs?v=3 (encodeBMP / encodeICO).
   Everything runs locally in the browser; no image leaves the device.
   ========================================================================== */

import { encodeBMP, encodeICO } from "./core.mjs?v=3";

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per image
const MAX_BATCH_FILES = 20;
const MAX_WORK_EDGE = 4096; // converter / batch working-size cap (long edge)
const MAX_FILTER_EDGE = 2048; // CyberFX working-size cap (long edge)
const MAX_BASE64_EDGE = 2048; // Base64 data-URI working-size cap (long edge)
const BATCH_DOWNLOAD_DELAY_MS = 400;
const PANE_IDS = ["pane-converter", "pane-resizer", "pane-filters", "pane-palette"];

let activeImg = null; // HTMLCanvasElement | HTMLImageElement | ImageBitmap
let activeName = "";
let originalBytes = 0; // 0 = unknown (e.g. generated sample)
let activePaneId = null;
let batchItems = []; // [{ file, error }]
let batchRunning = false;
let statsToken = 0;
let statsTimer = null;

const dirtyPanes = new Set(PANE_IDS);
const rafPending = new Map();

/* ------------------------------ small helpers ------------------------------ */

const el = (id) => document.getElementById(id);
const els = (selector) => Array.from(document.querySelectorAll(selector));

function toast(message) {
  if (typeof window !== "undefined" && typeof window.showToast === "function") {
    window.showToast(message);
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "unknown size";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function imgW(img) {
  return (img && (img.naturalWidth || img.width)) || 640;
}
function imgH(img) {
  return (img && (img.naturalHeight || img.height)) || 480;
}

/** Scale (w,h) down so the long edge is at most maxEdge; never upscale. */
function fitWithin(w, h, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    capped: scale < 1,
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

/** Coalesce repeated calls for `key` into one animation frame. */
function scheduleFrame(key, fn) {
  if (rafPending.has(key)) return;
  const id = requestAnimationFrame(() => {
    rafPending.delete(key);
    fn();
  });
  rafPending.set(key, id);
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function copyText(text, successMessage) {
  if (!text) {
    toast("Nothing to copy yet.");
    return;
  }
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (!ok) throw new Error("copy command rejected");
    }
    toast(successMessage);
  } catch {
    toast("Copy failed — your browser blocked clipboard access. Select the text and copy it manually.");
  }
}

function triggerDownload(blob, filename, { announce = true } = {}) {
  if (!blob) {
    toast("Download failed — the browser could not encode that image.");
    return false;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  if (announce) toast(`Downloaded ${filename}`);
  return true;
}

/* --------------------------- image loading guards -------------------------- */

/** Returns an error string, or null when the file passes the guards. */
function validateImageFile(file) {
  if (!file) return "No file selected.";
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_FILE_BYTES) {
    return `"${file.name}" is ${formatBytes(file.size)} — the limit here is ${formatBytes(MAX_FILE_BYTES)} per image.`;
  }
  if (file.type && !file.type.startsWith("image/")) {
    return `"${file.name}" is not an image file (${file.type}).`;
  }
  return null;
}

/**
 * Decode a File into a drawable image, honouring EXIF orientation where the
 * browser supports it. Falls back from createImageBitmap to <img> + object
 * URL (the URL is revoked as soon as decoding finishes).
 */
async function decodeImageFile(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      try {
        return await createImageBitmap(file);
      } catch {
        /* fall through to <img> decoding (e.g. some SVG files) */
      }
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("image decode failed"));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function closeIfBitmap(img) {
  if (typeof ImageBitmap !== "undefined" && img instanceof ImageBitmap) {
    try {
      img.close();
    } catch {
      /* already closed */
    }
  }
}

function setActiveImage(img, name, bytes) {
  if (activeImg && activeImg !== img) closeIfBitmap(activeImg);
  activeImg = img;
  activeName = name;
  originalBytes = bytes || 0;
  PANE_IDS.forEach((id) => dirtyPanes.add(id));
  syncResizerInputs();
  renderActivePane();
}

async function loadToolImage(file) {
  const problem = validateImageFile(file);
  if (problem) {
    toast(problem);
    return;
  }
  let img;
  try {
    img = await decodeImageFile(file);
  } catch {
    toast(`Could not open "${file.name}" — it may be corrupt or in a format this browser cannot decode.`);
    return;
  }
  setActiveImage(img, file.name, file.size);
  const gifNote = file.type === "image/gif" ? " Animated GIFs are converted using their first frame." : "";
  toast(`Loaded "${file.name}" (${imgW(img)}×${imgH(img)}).${gifNote}`);
}

/* ------------------------------ pane handling ------------------------------ */

function renderPane(paneId) {
  if (!dirtyPanes.has(paneId)) return;
  dirtyPanes.delete(paneId);
  if (paneId === "pane-converter") updateConverterPreview();
  else if (paneId === "pane-resizer") renderResizedPreview();
  else if (paneId === "pane-filters") renderFilterPreview();
  else if (paneId === "pane-palette") extractPaletteAndBase64();
}

function renderActivePane() {
  if (activePaneId) renderPane(activePaneId);
}

function activatePane(paneId, { focus = false } = {}) {
  const buttons = els(".tool-nav-btn");
  const targetBtn = buttons.find((b) => b.getAttribute("data-pane") === paneId) || buttons[0];
  if (!targetBtn) return;
  const targetId = targetBtn.getAttribute("data-pane");

  buttons.forEach((btn) => {
    const selected = btn === targetBtn;
    btn.classList.toggle("active", selected);
    btn.setAttribute("aria-selected", selected ? "true" : "false");
    btn.tabIndex = selected ? 0 : -1;
  });
  els(".tool-pane").forEach((pane) => {
    const selected = pane.id === targetId;
    pane.classList.toggle("active", selected);
    pane.hidden = !selected;
  });

  activePaneId = targetId;
  if (focus) targetBtn.focus();
  renderActivePane();
}

function setupToolNavigation() {
  const buttons = els(".tool-nav-btn");
  buttons.forEach((btn, index) => {
    btn.addEventListener("click", () => activatePane(btn.getAttribute("data-pane")));
    btn.addEventListener("keydown", (e) => {
      let next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = buttons[(index + 1) % buttons.length];
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = buttons[(index - 1 + buttons.length) % buttons.length];
      else if (e.key === "Home") next = buttons[0];
      else if (e.key === "End") next = buttons[buttons.length - 1];
      if (next) {
        e.preventDefault();
        activatePane(next.getAttribute("data-pane"), { focus: true });
      }
    });
  });
  const initial = buttons.find((b) => b.classList.contains("active")) || buttons[0];
  if (initial) activatePane(initial.getAttribute("data-pane"));
}

/* ------------------------------- file upload ------------------------------- */

function setupFileUpload() {
  const input = el("tools-file-input");
  const dropzone = el("tools-dropzone");

  if (input) {
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      input.value = ""; // allow re-selecting the same file
      if (file) loadToolImage(file);
    });
  }

  if (dropzone) {
    ["dragenter", "dragover"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove("drag-over");
      });
    });
    dropzone.addEventListener("drop", (e) => {
      const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
      if (!files.length) return;
      if (files.length > 1) {
        toast(`Loading the first of ${files.length} dropped files — use batch conversion below to convert several at once.`);
      }
      loadToolImage(files[0]);
    });
  }

  els("[data-tool-sample]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-tool-sample");
      if (typeof window.generateDemoImage !== "function") {
        toast("Sample images are unavailable right now — please upload an image instead.");
        return;
      }
      const img = window.generateDemoImage(key);
      setActiveImage(img, `Sample: ${btn.textContent.trim()}`, 0);
      toast(`Loaded sample: ${btn.textContent.trim()} (${imgW(img)}×${imgH(img)})`);
    });
  });
}

/* ------------------------- shared encoding pipeline ------------------------ */

function selectedIcoSize() {
  const select = el("ico-size");
  const size = select ? parseInt(select.value, 10) : NaN;
  return [64, 128, 256].includes(size) ? size : 128;
}

function drawCover(ctx, img, size) {
  const sw = imgW(img);
  const sh = imgH(img);
  const scale = Math.max(size / sw, size / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
}

/** Draw `img` onto a fresh canvas; optionally flatten transparency on white. */
function drawToCanvas(img, width, height, { flattenOnWhite = false } = {}) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: flattenOnWhite });
  if (flattenOnWhite) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

/**
 * Encode a drawable image to the target format.
 * Returns { blob, ext, width, height, capped } with the blob's real bytes.
 * BMP and ICO are built by core.mjs; the rest use canvas encoding, and the
 * returned extension reflects the MIME type the browser actually produced.
 */
async function encodeImage(img, format, quality, icoSize) {
  if (format === "ico") {
    const size = [64, 128, 256].includes(icoSize) ? icoSize : 128;
    const canvas = makeCanvas(size, size);
    drawCover(canvas.getContext("2d"), img, size);
    const pngBlob = await canvasToBlob(canvas, "image/png");
    if (!pngBlob) throw new Error("PNG encoding failed");
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    const icoBytes = encodeICO(pngBytes, size, size);
    return {
      blob: new Blob([icoBytes], { type: "image/x-icon" }),
      ext: "ico",
      width: size,
      height: size,
      capped: false,
    };
  }

  const fit = fitWithin(imgW(img), imgH(img), MAX_WORK_EDGE);

  if (format === "bmp") {
    // 24-bit BMP has no alpha channel: flatten onto white first.
    const canvas = drawToCanvas(img, fit.width, fit.height, { flattenOnWhite: true });
    const imageData = canvas.getContext("2d").getImageData(0, 0, fit.width, fit.height);
    const bmpBytes = encodeBMP({ width: fit.width, height: fit.height, data: imageData.data });
    return {
      blob: new Blob([bmpBytes], { type: "image/bmp" }),
      ext: "bmp",
      width: fit.width,
      height: fit.height,
      capped: fit.capped,
    };
  }

  const mime = format === "jpeg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
  const canvas = drawToCanvas(img, fit.width, fit.height, { flattenOnWhite: format === "jpeg" });
  const blob = await canvasToBlob(canvas, mime, format === "png" ? undefined : quality);
  if (!blob) throw new Error(`${format.toUpperCase()} encoding failed`);
  // Some browsers silently fall back to PNG (e.g. WebP encode unsupported);
  // name the file after what was actually produced.
  const actualExt = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
  return { blob, ext: actualExt, width: fit.width, height: fit.height, capped: fit.capped };
}

/* -------------------------------- converter -------------------------------- */

function converterSettings() {
  const formatEl = el("conv-format");
  const qualityEl = el("conv-quality");
  return {
    format: formatEl ? formatEl.value : "webp",
    quality: qualityEl ? parseFloat(qualityEl.value) : 0.88,
    icoSize: selectedIcoSize(),
  };
}

function setupConverterTool() {
  const formatEl = el("conv-format");
  const qualityEl = el("conv-quality");
  const qualityVal = el("conv-qual-val");
  const icoSizeEl = el("ico-size");
  const downloadBtn = el("conv-download-btn");

  const syncQualityLabel = () => {
    if (qualityEl && qualityVal) qualityVal.textContent = `${Math.round(parseFloat(qualityEl.value) * 100)}%`;
  };
  const syncQualityEnabled = () => {
    if (!qualityEl || !formatEl) return;
    // Quality only affects lossy formats.
    qualityEl.disabled = !(formatEl.value === "webp" || formatEl.value === "jpeg");
  };

  syncQualityLabel();
  syncQualityEnabled();

  if (formatEl) {
    formatEl.addEventListener("change", () => {
      syncQualityEnabled();
      dirtyPanes.add("pane-converter");
      scheduleFrame("converter", () => renderPane("pane-converter"));
    });
  }
  if (qualityEl) {
    qualityEl.addEventListener("input", () => {
      syncQualityLabel();
      dirtyPanes.add("pane-converter");
      scheduleFrame("converter", () => renderPane("pane-converter"));
    });
  }
  if (icoSizeEl) {
    icoSizeEl.addEventListener("change", () => {
      if (converterSettings().format === "ico") {
        dirtyPanes.add("pane-converter");
        scheduleFrame("converter", () => renderPane("pane-converter"));
      }
    });
  }

  if (downloadBtn) {
    downloadBtn.addEventListener("click", async () => {
      if (!activeImg) {
        toast("Load an image first, then convert it.");
        return;
      }
      const { format, quality, icoSize } = converterSettings();
      downloadBtn.disabled = true;
      try {
        const result = await encodeImage(activeImg, format, quality, icoSize);
        const filename =
          format === "ico"
            ? `asciiverse-favicon-${result.width}x${result.height}.ico`
            : `asciiverse-converted.${result.ext}`;
        triggerDownload(result.blob, filename);
        if (result.ext !== (format === "jpeg" ? "jpg" : format)) {
          toast(`This browser cannot encode ${format.toUpperCase()}, so the file was saved as ${result.ext.toUpperCase()} instead.`);
        } else if (result.capped) {
          toast(`Saved at ${result.width}×${result.height}px (scaled down from ${imgW(activeImg)}×${imgH(activeImg)} for browser processing).`);
        }
      } catch {
        toast(`Conversion to ${format.toUpperCase()} failed in this browser.`);
      } finally {
        downloadBtn.disabled = false;
      }
    });
  }

  setupBatchTool();
}

function updateConverterPreview() {
  const canvas = el("conv-preview-canvas");
  const stats = el("conv-stats");
  if (!canvas) return;
  if (!activeImg) {
    if (stats) stats.textContent = "Load an image to see the converted size.";
    return;
  }

  const { format, quality, icoSize } = converterSettings();
  const ctx = canvas.getContext("2d");

  if (format === "ico") {
    canvas.width = icoSize;
    canvas.height = icoSize;
    ctx.clearRect(0, 0, icoSize, icoSize);
    drawCover(ctx, activeImg, icoSize);
  } else {
    const fit = fitWithin(imgW(activeImg), imgH(activeImg), MAX_WORK_EDGE);
    canvas.width = fit.width;
    canvas.height = fit.height;
    if (format === "jpeg" || format === "bmp") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, fit.width, fit.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(activeImg, 0, 0, fit.width, fit.height);
  }

  // Stats come from the real encoded bytes (BMP/ICO included), debounced so
  // dragging the quality slider does not re-encode on every tick.
  const token = ++statsToken;
  const img = activeImg;
  const bytes = originalBytes;
  if (stats) stats.textContent = "Calculating size…";
  clearTimeout(statsTimer);
  statsTimer = setTimeout(async () => {
    try {
      const result = await encodeImage(img, format, quality, icoSize);
      if (token !== statsToken || !stats) return;
      const label = format === "ico" ? `ICO ${result.width}×${result.height}` : format.toUpperCase();
      const cappedNote = result.capped ? `, scaled to ${result.width}×${result.height}px` : "";
      if (bytes > 0) {
        const diff = Math.round(((bytes - result.blob.size) / bytes) * 100);
        const badge = diff >= 0 ? `${diff}% smaller` : `${Math.abs(diff)}% larger`;
        stats.textContent = `Original: ${formatBytes(bytes)} → Output (${label}): ${formatBytes(result.blob.size)} (${badge}${cappedNote})`;
      } else {
        stats.textContent = `Output (${label}): ${formatBytes(result.blob.size)}${cappedNote}`;
      }
    } catch {
      if (token === statsToken && stats) stats.textContent = "Size unavailable — encoding failed in this browser.";
    }
  }, 180);
}

/* ----------------------------- batch conversion ---------------------------- */

function batchStatus(message) {
  const status = el("batch-status");
  if (status) status.textContent = message;
}

function renderBatchList() {
  const list = el("batch-list");
  if (!list) return;
  list.innerHTML = "";
  const itemTag = list.tagName === "UL" || list.tagName === "OL" ? "li" : "div";
  batchItems.forEach((item) => {
    const row = document.createElement(itemTag);
    row.className = "batch-item";

    const name = document.createElement("span");
    name.className = "batch-item-name";
    name.textContent = item.file.name;

    const size = document.createElement("span");
    size.className = "batch-item-size";
    size.textContent = formatBytes(item.file.size);

    const state = document.createElement("span");
    state.className = "batch-item-status";
    state.textContent = item.error ? `Skipped: ${item.error}` : "Ready";

    row.append(name, size, state);
    item.statusEl = state;
    list.appendChild(row);
  });
}

function setupBatchTool() {
  const input = el("batch-file-input");
  const downloadBtn = el("batch-download-btn");
  const status = el("batch-status");
  if (!input && !downloadBtn) return;

  if (status) {
    if (!status.hasAttribute("aria-live")) status.setAttribute("aria-live", "polite");
    if (!status.hasAttribute("role")) status.setAttribute("role", "status");
    if (!status.textContent.trim()) {
      status.textContent = `Select up to ${MAX_BATCH_FILES} images (max ${formatBytes(MAX_FILE_BYTES)} each) to convert them in one go.`;
    }
  }

  if (input) {
    input.addEventListener("change", () => {
      const files = input.files ? Array.from(input.files) : [];
      input.value = "";
      const truncated = files.length > MAX_BATCH_FILES;
      batchItems = files.slice(0, MAX_BATCH_FILES).map((file) => ({ file, error: validateImageFile(file) }));
      renderBatchList();
      const ready = batchItems.filter((i) => !i.error).length;
      const skipped = batchItems.length - ready;
      let message = batchItems.length
        ? `${batchItems.length} file(s) selected: ${ready} ready${skipped ? `, ${skipped} skipped (see list)` : ""}. They will use the format and quality selected above.`
        : "No files selected.";
      if (truncated) message += ` Only the first ${MAX_BATCH_FILES} files were kept.`;
      batchStatus(message);
    });
  }

  if (downloadBtn) {
    downloadBtn.addEventListener("click", runBatchConversion);
  }
}

async function runBatchConversion() {
  const downloadBtn = el("batch-download-btn");
  if (batchRunning) return;
  if (!batchItems.length) {
    batchStatus("Select some images first, then start the batch conversion.");
    toast("Select some images for batch conversion first.");
    return;
  }

  const { format, quality, icoSize } = converterSettings();
  const total = batchItems.length;
  let downloaded = 0;
  let failed = 0;
  const usedNames = new Set();

  batchRunning = true;
  if (downloadBtn) downloadBtn.disabled = true;
  batchStatus(
    `Converting ${total} file(s) to ${format.toUpperCase()}… Your browser may ask permission to download multiple files — allow it to receive them all.`
  );

  try {
    for (let i = 0; i < batchItems.length; i++) {
      const item = batchItems[i];
      if (item.error) {
        failed++;
        continue;
      }
      if (item.statusEl) item.statusEl.textContent = "Converting…";
      batchStatus(`Converting ${i + 1} of ${total}: ${item.file.name}…`);
      let img = null;
      try {
        img = await decodeImageFile(item.file);
        const result = await encodeImage(img, format, quality, icoSize);
        const base =
          item.file.name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "image";
        let filename = `${base}.${result.ext}`;
        let suffix = 2;
        while (usedNames.has(filename)) filename = `${base}-${suffix++}.${result.ext}`;
        usedNames.add(filename);
        if (!triggerDownload(result.blob, filename, { announce: false })) {
          throw new Error("download could not start");
        }
        downloaded++;
        if (item.statusEl) item.statusEl.textContent = `Downloaded as ${filename} (${formatBytes(result.blob.size)})`;
      } catch {
        failed++;
        if (item.statusEl) {
          item.statusEl.textContent = "Failed: this browser could not decode or encode the file.";
        }
      } finally {
        if (img) closeIfBitmap(img);
      }
      batchStatus(
        `Progress: ${i + 1} of ${total} processed (${downloaded} downloaded${failed ? `, ${failed} failed/skipped` : ""}).`
      );
      if (i < batchItems.length - 1) await delay(BATCH_DOWNLOAD_DELAY_MS);
    }
  } finally {
    batchRunning = false;
    if (downloadBtn) downloadBtn.disabled = false;
  }

  batchStatus(
    `Batch finished: ${downloaded} file(s) downloaded${failed ? `, ${failed} failed or skipped (see list)` : ""}.` +
      (downloaded > 1 ? " If some downloads are missing, check whether your browser blocked multiple downloads from this site." : "")
  );
  toast(`Batch conversion finished: ${downloaded} downloaded${failed ? `, ${failed} failed/skipped` : ""}.`);
}

/* --------------------------------- resizer --------------------------------- */

function syncResizerInputs() {
  if (!activeImg) return;
  const wInput = el("resize-w");
  const hInput = el("resize-h");
  if (wInput) wInput.value = imgW(activeImg);
  if (hInput) hInput.value = imgH(activeImg);
}

function renderResizedPreview() {
  const canvas = el("resize-preview-canvas");
  if (!canvas || !activeImg) return;
  const clamp = (v, fallback) => Math.max(1, Math.min(4096, parseInt(v, 10) || fallback));
  const w = clamp(el("resize-w")?.value, imgW(activeImg));
  const h = clamp(el("resize-h")?.value, imgH(activeImg));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(activeImg, 0, 0, w, h);
  const label = el("resize-dims-label");
  if (label) label.textContent = `Output dimensions: ${w} × ${h} px`;
}

function setupResizerTool() {
  const wInput = el("resize-w");
  const hInput = el("resize-h");
  const lockCheck = el("resize-lock");
  const downloadBtn = el("resize-download-btn");

  const schedule = () => {
    dirtyPanes.add("pane-resizer");
    scheduleFrame("resizer", () => renderPane("pane-resizer"));
  };

  if (wInput) {
    wInput.addEventListener("input", () => {
      if (lockCheck?.checked && activeImg && hInput) {
        const ratio = imgH(activeImg) / imgW(activeImg);
        hInput.value = Math.max(1, Math.round((parseInt(wInput.value, 10) || 1) * ratio));
      }
      schedule();
    });
  }
  if (hInput) {
    hInput.addEventListener("input", () => {
      if (lockCheck?.checked && activeImg && wInput) {
        const ratio = imgW(activeImg) / imgH(activeImg);
        wInput.value = Math.max(1, Math.round((parseInt(hInput.value, 10) || 1) * ratio));
      }
      schedule();
    });
  }

  els("[data-preset-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [pw, ph] = btn.getAttribute("data-preset-size").split("x").map(Number);
      if (!pw || !ph) return;
      if (lockCheck) lockCheck.checked = false;
      if (wInput) wInput.value = pw;
      if (hInput) hInput.value = ph;
      dirtyPanes.add("pane-resizer");
      renderPane("pane-resizer");
      toast(`Applied preset: ${pw}×${ph}px`);
    });
  });

  if (downloadBtn) {
    downloadBtn.addEventListener("click", async () => {
      if (!activeImg) {
        toast("Load an image first, then resize it.");
        return;
      }
      dirtyPanes.add("pane-resizer");
      renderPane("pane-resizer");
      const canvas = el("resize-preview-canvas");
      const blob = canvas ? await canvasToBlob(canvas, "image/png") : null;
      if (blob && canvas) triggerDownload(blob, `asciiverse-resized-${canvas.width}x${canvas.height}.png`);
      else toast("Resized export failed in this browser.");
    });
  }
}

/* --------------------------------- CyberFX --------------------------------- */

function renderFilterPreview() {
  const canvas = el("fx-preview-canvas");
  if (!canvas || !activeImg) return;
  const fit = fitWithin(imgW(activeImg), imgH(activeImg), MAX_FILTER_EDGE);
  const w = fit.width;
  const h = fit.height;
  canvas.width = w;
  canvas.height = h;
  canvas.dataset.capped = fit.capped ? "true" : "";
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const mode = el("fx-mode")?.value || "halftone";
  const intensity = (parseInt(el("fx-intensity")?.value, 10) || 55) / 100;

  if (mode === "pixelate") {
    const block = Math.max(2, Math.round(4 + intensity * 28));
    const sw = Math.max(1, Math.floor(w / block));
    const sh = Math.max(1, Math.floor(h / block));
    const tmp = makeCanvas(sw, sh);
    tmp.getContext("2d").drawImage(activeImg, 0, 0, sw, sh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, sw, sh, 0, 0, w, h);
    return;
  }

  ctx.drawImage(activeImg, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  if (mode === "halftone") {
    const step = Math.max(5, Math.round(6 + intensity * 12));
    ctx.fillStyle = "#05070d";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const i = (y * w + x) * 4;
        const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
        const radius = step * 0.52 * lum;
        if (radius < 0.45) continue;
        ctx.fillStyle = `rgb(${d[i]}, ${d[i + 1]}, ${d[i + 2]})`;
        ctx.beginPath();
        ctx.arc(x + step / 2, y + step / 2, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (mode === "glitch") {
    const shift = Math.round(4 + intensity * 26);
    const copy = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++) {
      const sliceJitter = Math.sin(y * 0.09) > 0.88 ? Math.round((Math.random() - 0.5) * shift * 2.5) : 0;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const rx = Math.min(w - 1, Math.max(0, x + shift + sliceJitter));
        const bx = Math.min(w - 1, Math.max(0, x - shift + sliceJitter));
        d[idx] = copy[(y * w + rx) * 4];
        d[idx + 2] = copy[(y * w + bx) * 4 + 2];
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (mode === "duotone") {
    for (let i = 0; i < d.length; i += 4) {
      const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      d[i] = Math.round(59 * (1 - lum));
      d[i + 1] = Math.round(7 * (1 - lum) + 245 * lum);
      d[i + 2] = Math.round(100 * (1 - lum) + 212 * lum);
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (mode === "sobel") {
    const gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      gray[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
    }
    const gain = 0.8 + intensity * 2.2;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const gx =
          -gray[(y - 1) * w + (x - 1)] + gray[(y - 1) * w + (x + 1)] -
          2 * gray[y * w + (x - 1)] + 2 * gray[y * w + (x + 1)] -
          gray[(y + 1) * w + (x - 1)] + gray[(y + 1) * w + (x + 1)];
        const gy =
          -gray[(y - 1) * w + (x - 1)] - 2 * gray[(y - 1) * w + x] - gray[(y - 1) * w + (x + 1)] +
          gray[(y + 1) * w + (x - 1)] + 2 * gray[(y + 1) * w + x] + gray[(y + 1) * w + (x + 1)];
        const mag = Math.min(255, Math.sqrt(gx * gx + gy * gy) * gain);
        const idx = (y * w + x) * 4;
        d[idx] = Math.round(mag * 0.15);
        d[idx + 1] = Math.round(mag);
        d[idx + 2] = Math.round(mag * 0.92);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  if (mode === "noir") {
    for (let i = 0; i < d.length; i += 4) {
      let lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      lum = ((lum / 255 - 0.5) * (1 + intensity * 0.9) + 0.5) * 255;
      lum = Math.max(0, Math.min(255, lum));
      d[i] = d[i + 1] = d[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
  }
}

function setupFilterLab() {
  const mode = el("fx-mode");
  const intensity = el("fx-intensity");
  const intensityVal = el("fx-int-val");
  const downloadBtn = el("fx-download-btn");

  const schedule = () => {
    dirtyPanes.add("pane-filters");
    scheduleFrame("filters", () => renderPane("pane-filters"));
  };

  if (intensity && intensityVal) intensityVal.textContent = `${intensity.value}%`;
  if (mode) mode.addEventListener("change", schedule);
  if (intensity) {
    intensity.addEventListener("input", () => {
      if (intensityVal) intensityVal.textContent = `${intensity.value}%`;
      schedule();
    });
  }
  if (downloadBtn) {
    downloadBtn.addEventListener("click", async () => {
      if (!activeImg) {
        toast("Load an image first, then apply a filter.");
        return;
      }
      dirtyPanes.add("pane-filters");
      renderPane("pane-filters");
      const canvas = el("fx-preview-canvas");
      const blob = canvas ? await canvasToBlob(canvas, "image/png") : null;
      if (blob && canvas) {
        triggerDownload(blob, `asciiverse-cyberfx-${mode?.value || "filter"}.png`);
        if (canvas.dataset.capped) {
          toast(`Exported at ${canvas.width}×${canvas.height}px (scaled down from ${imgW(activeImg)}×${imgH(activeImg)} for browser processing).`);
        }
      } else {
        toast("Filtered export failed in this browser.");
      }
    });
  }
}

/* ---------------------------- palette & Base64 ----------------------------- */

function extractPaletteAndBase64() {
  if (!activeImg) return;
  const grid = el("palette-grid");
  const base64Output = el("base64-output");

  if (grid) {
    const fit = fitWithin(imgW(activeImg), imgH(activeImg), 96);
    const sample = makeCanvas(fit.width, fit.height);
    const ctx = sample.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(activeImg, 0, 0, fit.width, fit.height);
    const data = ctx.getImageData(0, 0, fit.width, fit.height).data;

    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const key = [data[i], data[i + 1], data[i + 2]]
        .map((v) => Math.min(255, Math.round(v / 24) * 24))
        .join(",");
      buckets.set(key, (buckets.get(key) || 0) + 1);
    }

    const sorted = Array.from(buckets.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    grid.innerHTML = "";
    sorted.forEach(([rgbStr]) => {
      const [r, g, b] = rgbStr.split(",").map(Number);
      const hex = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "palette-swatch swatch-card";
      swatch.setAttribute("data-hex", hex);
      swatch.setAttribute("aria-label", `Copy colour ${hex}`);
      const colour = document.createElement("span");
      colour.className = "swatch-color";
      colour.style.background = hex;
      const info = document.createElement("span");
      info.className = "swatch-info";
      const hexLabel = document.createElement("span");
      hexLabel.textContent = hex;
      const copyLabel = document.createElement("span");
      copyLabel.textContent = "COPY";
      info.append(hexLabel, copyLabel);
      swatch.append(colour, info);
      swatch.addEventListener("click", () => copyText(hex, `Copied ${hex}`));
      grid.appendChild(swatch);
    });
  }

  if (base64Output) {
    const fit = fitWithin(imgW(activeImg), imgH(activeImg), MAX_BASE64_EDGE);
    const canvas = drawToCanvas(activeImg, fit.width, fit.height);
    base64Output.value = canvas.toDataURL("image/png");
    if (fit.capped && activePaneId === "pane-palette") {
      toast(`Base64 image scaled to ${fit.width}×${fit.height}px (from ${imgW(activeImg)}×${imgH(activeImg)}) to keep the data URI manageable.`);
    }
  }
}

function setupPaletteBase64Tool() {
  const copyCssBtn = el("copy-css-vars-btn");
  const copyBase64Btn = el("copy-base64-btn");

  if (copyCssBtn) {
    copyCssBtn.addEventListener("click", () => {
      dirtyPanes.add("pane-palette");
      renderPane("pane-palette");
      const hexes = els(".palette-swatch[data-hex]").map((s) => s.getAttribute("data-hex"));
      if (!hexes.length) {
        toast("Load an image first so a palette can be extracted.");
        return;
      }
      const css = `:root {\n${hexes.map((hex, i) => `  --palette-${i + 1}: ${hex};`).join("\n")}\n}`;
      copyText(css, "CSS colour variables copied.");
    });
  }
  if (copyBase64Btn) {
    copyBase64Btn.addEventListener("click", () => {
      dirtyPanes.add("pane-palette");
      renderPane("pane-palette");
      const output = el("base64-output");
      copyText(output ? output.value : "", "Base64 data URI copied.");
    });
  }
}

/* ---------------------------------- init ----------------------------------- */

function initImageTools() {
  if (!el("ultimate-tools-hub")) return;

  setupToolNavigation();
  setupFileUpload();
  setupConverterTool();
  setupResizerTool();
  setupFilterLab();
  setupPaletteBase64Tool();

  if (typeof window.generateDemoImage === "function") {
    const img = window.generateDemoImage("synthwave");
    setActiveImage(img, "Sample: Synthwave", 0);
  } else {
    renderActivePane();
  }
}

// Guarded so importing this module outside a browser (e.g. in Node) is safe.
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initImageTools, { once: true });
  } else {
    initImageTools();
  }
}
