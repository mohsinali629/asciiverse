/* ==========================================================================
   ASCIIVERSE — canvas ASCII studio (ES module).
   Shared logic (ramps, settings, presets, escaping) lives in ./core.mjs?v=3.
   Only the active view is rendered: the 6-variant matrix is debounced and
   cached, and exports render on demand at the chosen scale.
   ========================================================================== */

import {
  RAMPS,
  DEFAULT_SETTINGS,
  PRESETS,
  clamp,
  luminance,
  charForLuminance,
  encodeSettings,
  decodeSettings,
  sanitizeSettings,
  escapeXml,
  escapeHtml,
} from "./core.mjs?v=3";

const STORAGE_KEY = "asciiverse-settings-v1";
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ASPECT_RATIO = 0.56; // glyph cell height/width compensation
const VIEW_ORDER = ["ascii", "split", "versions"];

const state = { ...DEFAULT_SETTINGS };
let sourceImage = null;
let imageVersion = 0; // bumped whenever the source image changes
let lastAsciiGrid = [];
let lastRenderDims = { cols: 0, rows: 0, width: 0, height: 0 };
let lastGridKey = ""; // settings+image key the cached grid was rendered with
let splitPct = 50;

const versionsCache = new Map(); // key -> [{ preset, dataUrl, width, height, cols, rows }]
const el = {};

function toast(message) {
  if (typeof window !== "undefined" && typeof window.showToast === "function") {
    window.showToast(message);
  }
}

function settingsKey() {
  // View mode and export scale don't change the rendered glyphs.
  const { viewMode, exportScale, ...renderSettings } = state;
  return `${imageVersion}|${encodeSettings(renderSettings)}`;
}

/* --------------------------- settings loading -------------------------- */

function loadInitialSettings() {
  let loaded = decodeSettings(window.location.search);
  if (Object.keys(loaded).length === 0) {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) loaded = sanitizeSettings(JSON.parse(stored));
    } catch {
      /* storage unavailable or corrupt — fall back to defaults */
    }
  }
  Object.assign(state, loaded);
  // customChars follows the ramp unless it was set explicitly.
  if (!("customChars" in loaded) && state.rampKey !== "custom" && RAMPS[state.rampKey]) {
    state.customChars = RAMPS[state.rampKey];
  }
}

let saveTimer = null;
function saveSettingsDebounced() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      const { ...settings } = state;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      /* private mode / quota — settings simply won't persist */
    }
  }, 250);
}

/** Central path for any settings change: persist + render the active view. */
function onSettingsChanged() {
  syncPresetActive();
  saveSettingsDebounced();
  scheduleRender();
}

/* ------------------------------ rendering ------------------------------ */

let rafPending = false;
let versionsTimer = null;

function scheduleRender() {
  if (state.viewMode === "versions") {
    // Debounce the six-variant render so slider drags don't thrash it.
    window.clearTimeout(versionsTimer);
    versionsTimer = window.setTimeout(() => {
      versionsTimer = null;
      if (state.viewMode === "versions") renderCurrentView();
    }, 120);
    return;
  }
  window.clearTimeout(versionsTimer);
  versionsTimer = null;
  if (rafPending) return;
  rafPending = true;
  window.requestAnimationFrame(() => {
    rafPending = false;
    renderCurrentView();
  });
}

function sourceSize() {
  return {
    width: sourceImage.naturalWidth || sourceImage.width || 640,
    height: sourceImage.naturalHeight || sourceImage.height || 480,
  };
}

/**
 * Draw the source image into a cols×rows sampler (or any W×H box) with the
 * rotation/flip transform applied, so every view and export agrees.
 */
function drawTransformed(ctx, boxW, boxH, cfg) {
  const rotation = ((cfg.rotation || 0) % 360 + 360) % 360;
  const swapped = rotation === 90 || rotation === 270;
  ctx.save();
  ctx.translate(boxW / 2, boxH / 2);
  // Flip in display space (applied after rotation), then rotate.
  ctx.scale(cfg.flipX ? -1 : 1, cfg.flipY ? -1 : 1);
  ctx.rotate((rotation * Math.PI) / 180);
  const drawW = swapped ? boxH : boxW;
  const drawH = swapped ? boxW : boxH;
  ctx.drawImage(sourceImage, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function parseHexColor(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return { r: 4, g: 6, b: 12 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * Render ASCII art for `cfg` (defaults to current state) into a canvas.
 * Returns { grid, cols, rows, width, height } or null without a source.
 */
function renderAsciiToCanvas(targetCanvas, overrideCfg = {}) {
  if (!sourceImage || !targetCanvas) return null;
  const cfg = { ...state, ...overrideCfg };
  const { width: srcW, height: srcH } = sourceSize();
  const rotation = ((cfg.rotation || 0) % 360 + 360) % 360;
  const swapped = rotation === 90 || rotation === 270;
  const effW = swapped ? srcH : srcW;
  const effH = swapped ? srcW : srcH;

  const cols = clamp(Math.round(cfg.cols) || DEFAULT_SETTINGS.cols, 20, 280);
  const rows = Math.max(10, Math.round((effH / effW) * cols * ASPECT_RATIO));

  const sampler = document.createElement("canvas");
  sampler.width = cols;
  sampler.height = rows;
  const sCtx = sampler.getContext("2d", { willReadFrequently: true });
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = "high";
  drawTransformed(sCtx, cols, rows, cfg);
  const imgData = sCtx.getImageData(0, 0, cols, rows).data;

  const ramp = cfg.customChars && cfg.customChars.length > 0 ? cfg.customChars : RAMPS.standard;
  const fontSize = cfg.fontSize || DEFAULT_SETTINGS.fontSize;
  const cellW = Math.max(4, Math.round(fontSize * 0.62));
  const cellH = Math.max(7, Math.round(fontSize * 1.08));
  const outW = cols * cellW;
  const outH = rows * cellH;

  targetCanvas.width = outW;
  targetCanvas.height = outH;
  const ctx = targetCanvas.getContext("2d");

  if (cfg.transparentBg) {
    ctx.clearRect(0, 0, outW, outH);
  } else {
    ctx.fillStyle = cfg.bgColor || DEFAULT_SETTINGS.bgColor;
    ctx.fillRect(0, 0, outW, outH);
  }

  ctx.font = `700 ${fontSize}px "JetBrains Mono", "Consolas", monospace`;
  ctx.textBaseline = "top";
  ctx.shadowBlur = cfg.neonGlow ? Math.max(4, fontSize * 0.55) : 0;

  const bg = parseHexColor(cfg.bgColor);
  const grid = [];

  for (let y = 0; y < rows; y++) {
    const rowArr = [];
    for (let x = 0; x < cols; x++) {
      const idx = (y * cols + x) * 4;
      let r = imgData[idx];
      let g = imgData[idx + 1];
      let b = imgData[idx + 2];
      const a = imgData[idx + 3];

      if (a < 15 && cfg.transparentBg) {
        rowArr.push({ char: " ", color: "transparent" });
        continue;
      }
      if (a < 255) {
        // Composite semi-transparent pixels over the background colour.
        const t = a / 255;
        r = r * t + bg.r * (1 - t);
        g = g * t + bg.g * (1 - t);
        b = b * t + bg.b * (1 - t);
      }

      r = ((r / 255 - 0.5) * cfg.contrast + 0.5) * 255 * cfg.brightness;
      g = ((g / 255 - 0.5) * cfg.contrast + 0.5) * 255 * cfg.brightness;
      b = ((b / 255 - 0.5) * cfg.contrast + 0.5) * 255 * cfg.brightness;

      const lumaRaw = luminance(r, g, b);
      r = clamp(lumaRaw + (r - lumaRaw) * cfg.saturation, 0, 255);
      g = clamp(lumaRaw + (g - lumaRaw) * cfg.saturation, 0, 255);
      b = clamp(lumaRaw + (b - lumaRaw) * cfg.saturation, 0, 255);

      if (cfg.invert) {
        r = 255 - r;
        g = 255 - g;
        b = 255 - b;
      }

      const lum = luminance(r, g, b);
      const ch = charForLuminance(lum, ramp, cfg.reverseRamp);

      let fillColor;
      if (cfg.colorMode === "matrix") {
        const green = Math.round(70 + (lum / 255) * 185);
        fillColor = `rgb(${Math.round(green * 0.15)}, ${green}, ${Math.round(green * 0.45)})`;
      } else if (cfg.colorMode === "amber") {
        const amb = Math.round(80 + (lum / 255) * 175);
        fillColor = `rgb(${amb}, ${Math.round(amb * 0.62)}, 12)`;
      } else if (cfg.colorMode === "cyber") {
        const mix = lum / 255;
        fillColor = `rgb(${Math.round(168 * (1 - mix))}, ${Math.round(85 * (1 - mix) + 245 * mix)}, ${Math.round(247 * (1 - mix) + 212 * mix)})`;
      } else if (cfg.colorMode === "monochrome") {
        const v = Math.round(60 + (lum / 255) * 195);
        fillColor = `rgb(${v}, ${v}, ${v})`;
      } else if (cfg.colorMode === "custom") {
        fillColor = cfg.customFg || DEFAULT_SETTINGS.customFg;
      } else {
        fillColor = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
      }

      if (ch !== " ") {
        ctx.fillStyle = fillColor;
        if (cfg.neonGlow) ctx.shadowColor = fillColor;
        ctx.fillText(ch, x * cellW, y * cellH);
      }
      rowArr.push({ char: ch, color: fillColor });
    }
    grid.push(rowArr);
  }

  if (cfg.crtScanlines) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    const step = Math.max(3, Math.round(fontSize * 0.25));
    const thickness = Math.max(1, Math.round(step / 3));
    for (let sy = 0; sy < outH; sy += step) ctx.fillRect(0, sy, outW, thickness);
  }

  return { grid, cols, rows, width: outW, height: outH };
}

function updateTelemetry({ width, height, glyphs, elapsedMs, suffix = "" }) {
  const telDims = document.getElementById("tel-dims");
  const telChars = document.getElementById("tel-chars");
  const telTime = document.getElementById("tel-time");
  if (telDims) telDims.textContent = `${width}×${height}px${suffix}`;
  if (telChars) telChars.textContent = glyphs.toLocaleString();
  if (telTime) telTime.textContent = `${elapsedMs.toFixed(1)}ms`;
}

/** Render only the active view; telemetry measures the work actually done. */
function renderCurrentView() {
  if (!sourceImage) return;
  const t0 = performance.now();

  if (state.viewMode === "split") {
    const res = renderAsciiToCanvas(el.splitAsciiCanvas);
    if (!res) return;
    lastAsciiGrid = res.grid;
    lastRenderDims = res;
    lastGridKey = settingsKey();
    if (el.splitOriginalCanvas) {
      el.splitOriginalCanvas.width = res.width;
      el.splitOriginalCanvas.height = res.height;
      const oCtx = el.splitOriginalCanvas.getContext("2d");
      oCtx.imageSmoothingEnabled = true;
      oCtx.imageSmoothingQuality = "high";
      drawTransformed(oCtx, res.width, res.height, state);
    }
    updateTelemetry({ ...res, glyphs: res.cols * res.rows, elapsedMs: performance.now() - t0 });
  } else if (state.viewMode === "versions") {
    const variants = renderSixVersions();
    if (!variants || variants.length === 0) return;
    const first = variants[0];
    updateTelemetry({
      width: first.width,
      height: first.height,
      glyphs: variants.reduce((sum, v) => sum + v.cols * v.rows, 0),
      elapsedMs: performance.now() - t0,
      suffix: ` ×${variants.length}`,
    });
  } else {
    const res = renderAsciiToCanvas(el.mainCanvas);
    if (!res) return;
    lastAsciiGrid = res.grid;
    lastRenderDims = res;
    lastGridKey = settingsKey();
    updateTelemetry({ ...res, glyphs: res.cols * res.rows, elapsedMs: performance.now() - t0 });
  }
}

/* --------------------------- 6-variant matrix -------------------------- */

function renderSixVersions() {
  if (!el.versionsGrid || !sourceImage) return null;
  const key = settingsKey();

  let variants = versionsCache.get(key);
  if (!variants) {
    const tempCanvas = document.createElement("canvas");
    variants = PRESETS.slice(0, 6).map((preset, i) => {
      const cfg = {
        ...preset.settings,
        cols: 110,
        fontSize: 10,
        transparentBg: false,
        // Keep the user's rotate/flip so variants match the other views.
        rotation: state.rotation,
        flipX: state.flipX,
        flipY: state.flipY,
      };
      const res = renderAsciiToCanvas(tempCanvas, cfg);
      return {
        preset,
        index: i,
        cfg,
        dataUrl: tempCanvas.toDataURL("image/png"),
        width: res.width,
        height: res.height,
        cols: res.cols,
        rows: res.rows,
      };
    });
    versionsCache.set(key, variants);
    while (versionsCache.size > 4) {
      versionsCache.delete(versionsCache.keys().next().value); // evict oldest
    }
  }

  el.versionsGrid.replaceChildren(
    ...variants.map((v) => {
      const card = document.createElement("div");
      card.className = "version-card";

      const preview = document.createElement("div");
      preview.className = "version-preview";
      const img = document.createElement("img");
      img.src = v.dataUrl;
      img.alt = `${v.preset.name} ASCII variant`;
      img.loading = "lazy";
      preview.appendChild(img);

      const meta = document.createElement("div");
      meta.className = "version-meta";
      const title = document.createElement("h4");
      title.textContent = `${String(v.index + 1).padStart(2, "0")}. ${v.preset.name}`;
      const desc = document.createElement("p");
      desc.textContent = v.preset.description;

      const actions = document.createElement("div");
      actions.className = "version-actions";
      const applyBtn = document.createElement("button");
      applyBtn.type = "button";
      applyBtn.className = "btn btn-outline-cyan btn-sm apply-variant-btn";
      applyBtn.textContent = "Customize";
      applyBtn.addEventListener("click", () => {
        applyPreset(v.preset, { cols: v.cfg.cols, fontSize: v.cfg.fontSize });
        setViewMode("ascii");
        toast(`Loaded "${v.preset.name}" into the studio`);
      });
      const download = document.createElement("a");
      download.className = "btn btn-glass btn-sm";
      download.href = v.dataUrl;
      download.download = `asciiverse-${v.preset.id}.png`;
      download.textContent = "Download PNG";
      actions.append(applyBtn, download);

      meta.append(title, desc, actions);
      card.append(preview, meta);
      return card;
    })
  );
  return variants;
}

/* ------------------------- presets & view mode ------------------------- */

/**
 * Apply a curated preset: defaults + preset settings, keeping the current
 * view, export scale and rotate/flip state. `extra` overrides last.
 */
function applyPreset(preset, extra = {}) {
  const keep = {
    viewMode: state.viewMode,
    exportScale: state.exportScale,
    rotation: state.rotation,
    flipX: state.flipX,
    flipY: state.flipY,
  };
  Object.assign(state, DEFAULT_SETTINGS, preset.settings, keep, extra);
  syncControls();
  onSettingsChanged();
}

const PRESET_SHORT_NAMES = {
  truecolor: "True Color",
  matrix: "Matrix",
  dots: "Dots",
  "cyber-neon": "Cyber Neon",
  "amber-crt": "Amber CRT",
  blueprint: "Blueprint",
  "mono-minimal": "Mono",
};

/** Highlight the preset whose settings exactly match the current state. */
function syncPresetActive() {
  if (!el.presetGallery) return;
  const match = PRESETS.find((preset) =>
    Object.entries(preset.settings).every(([key, value]) => state[key] === value)
  );
  el.presetGallery.querySelectorAll(".preset-btn").forEach((btn) => {
    const active = Boolean(match) && btn.dataset.presetId === match.id;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function buildPresetGallery() {
  if (!el.presetGallery) return;
  el.presetGallery.replaceChildren(
    ...PRESETS.map((preset) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-btn";
      btn.dataset.presetId = preset.id;
      btn.setAttribute("aria-pressed", "false");
      btn.title = preset.description;
      btn.setAttribute("aria-label", `${preset.name}: ${preset.description}`);
      const name = document.createElement("span");
      name.className = "preset-name";
      name.textContent = PRESET_SHORT_NAMES[preset.id] || preset.name;
      const desc = document.createElement("span");
      desc.className = "preset-desc";
      desc.textContent = preset.description;
      btn.append(name, desc);
      btn.addEventListener("click", () => {
        applyPreset(preset);
        toast(`Applied preset: ${preset.name}`);
      });
      return btn;
    })
  );
}

function setViewMode(mode) {
  if (!VIEW_ORDER.includes(mode)) return;
  state.viewMode = mode;
  syncViewTabs();
  onSettingsChanged();
}

function syncViewTabs() {
  document.querySelectorAll(".view-tab").forEach((tab) => {
    const active = tab.getAttribute("data-view") === state.viewMode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  if (el.stageAscii) el.stageAscii.style.display = state.viewMode === "ascii" ? "flex" : "none";
  if (el.stageSplit) el.stageSplit.style.display = state.viewMode === "split" ? "flex" : "none";
  if (el.stageVersions) el.stageVersions.style.display = state.viewMode === "versions" ? "block" : "none";
}

/* --------------------------- control syncing --------------------------- */

function setLabel(id, text) {
  const label = document.getElementById(id);
  if (label) label.textContent = text;
}

/** Push every state value into its control (load / preset / reset). */
function syncControls() {
  if (el.rampSelect) el.rampSelect.value = state.rampKey;
  if (el.customChars) el.customChars.value = state.customChars;
  if (el.colsRange) el.colsRange.value = state.cols;
  if (el.fontRange) el.fontRange.value = state.fontSize;
  if (el.brightnessRange) el.brightnessRange.value = state.brightness;
  if (el.contrastRange) el.contrastRange.value = state.contrast;
  if (el.saturationRange) el.saturationRange.value = state.saturation;
  if (el.colorMode) el.colorMode.value = state.colorMode;
  if (el.bgColor) el.bgColor.value = state.bgColor;
  if (el.customFg) el.customFg.value = state.customFg;
  if (el.invertCheck) el.invertCheck.checked = state.invert;
  if (el.reverseCheck) el.reverseCheck.checked = state.reverseRamp;
  if (el.scanlinesCheck) el.scanlinesCheck.checked = state.crtScanlines;
  if (el.glowCheck) el.glowCheck.checked = state.neonGlow;
  if (el.transparentCheck) el.transparentCheck.checked = state.transparentBg;
  if (el.exportScale) el.exportScale.value = String(state.exportScale);
  if (el.flipXBtn) {
    el.flipXBtn.setAttribute("aria-pressed", String(state.flipX));
    el.flipXBtn.classList.toggle("active", state.flipX);
  }
  if (el.flipYBtn) {
    el.flipYBtn.setAttribute("aria-pressed", String(state.flipY));
    el.flipYBtn.classList.toggle("active", state.flipY);
  }
  setLabel("cols-val", `${state.cols} cols`);
  setLabel("font-val", `${state.fontSize}px`);
  setLabel("brightness-val", `${Math.round(state.brightness * 100)}%`);
  setLabel("contrast-val", `${Math.round(state.contrast * 100)}%`);
  setLabel("saturation-val", `${Math.round(state.saturation * 100)}%`);
  syncPresetActive();
  if (typeof window.updateRangeFills === "function") window.updateRangeFills();
  syncViewTabs();
}

function resetSettings() {
  Object.assign(state, DEFAULT_SETTINGS);
  syncControls();
  onSettingsChanged();
  toast("Settings reset to defaults");
}

/* ------------------------------ share link ----------------------------- */

async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  textarea.remove();
  return ok;
}

async function shareSettings() {
  const url = new URL(window.location.href);
  url.search = encodeSettings(state);
  try {
    if (await copyToClipboard(url.toString())) {
      toast("Share link copied — it encodes your current settings");
    } else {
      toast("Could not copy the share link automatically");
    }
  } catch {
    toast("Could not copy the share link automatically");
  }
}

/* ---------------------------- image loading ---------------------------- */

function setSourceImage(image, label) {
  if (sourceImage && sourceImage !== image && typeof sourceImage.close === "function") {
    sourceImage.close(); // release the previous ImageBitmap
  }
  sourceImage = image;
  imageVersion++;
  versionsCache.clear();
  lastGridKey = "";
  scheduleRender();
  if (label) {
    const { width, height } = sourceSize();
    toast(`Loaded ${label} (${width}×${height})`);
  }
}

async function loadUploadedFile(file) {
  if (!file) return;
  if (!file.type || !file.type.startsWith("image/")) {
    toast(`"${file.name || "That file"}" is not an image — nothing was loaded`);
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    toast(
      `"${file.name || "That image"}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB — ` +
        `the limit here is ${MAX_FILE_BYTES / (1024 * 1024)} MB, so nothing was loaded`
    );
    return;
  }

  if (typeof window.createImageBitmap === "function") {
    try {
      const bitmap = await window.createImageBitmap(file, { imageOrientation: "from-image" });
      setSourceImage(bitmap, `"${file.name || "pasted image"}"`);
      return;
    } catch {
      /* e.g. SVG in some browsers — fall through to the Image path */
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(objectUrl);
    setSourceImage(img, `"${file.name || "pasted image"}"`);
  };
  img.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    toast(`Could not decode "${file.name || "that image"}" — nothing was loaded`);
  };
  img.src = objectUrl;
}

/* ------------------------------- exports ------------------------------- */

/** Grid for text-based exports, re-rendered offscreen if settings moved on. */
function ensureGrid() {
  if (!sourceImage) return null;
  if (lastGridKey !== settingsKey() || lastAsciiGrid.length === 0) {
    const temp = document.createElement("canvas");
    const res = renderAsciiToCanvas(temp);
    if (!res) return null;
    lastAsciiGrid = res.grid;
    lastRenderDims = res;
    lastGridKey = settingsKey();
  }
  return lastAsciiGrid;
}

function downloadBlob(content, filename, mime) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportPNG() {
  if (!sourceImage) return;
  // Re-render glyphs at the scaled font size so the export stays crisp.
  const scale = clamp(Math.round(state.exportScale) || 1, 1, 3);
  const canvas = document.createElement("canvas");
  const res = renderAsciiToCanvas(canvas, { fontSize: state.fontSize * scale });
  if (!res) return;
  canvas.toBlob((blob) => {
    if (!blob) {
      toast("PNG export failed in this browser");
      return;
    }
    downloadBlob(blob, `asciiverse-art-${Date.now()}.png`);
    toast(`PNG downloaded (${res.width}×${res.height}px at ${scale}×)`);
  }, "image/png");
}

function gridToText(grid) {
  return grid.map((row) => row.map((c) => c.char).join("")).join("\n");
}

function exportTXT() {
  const grid = ensureGrid();
  if (!grid) return;
  downloadBlob(gridToText(grid), `asciiverse-art-${Date.now()}.txt`, "text/plain;charset=utf-8");
  toast("Plain text .TXT downloaded");
}

async function copyText() {
  const grid = ensureGrid();
  if (!grid) return;
  try {
    toast(
      (await copyToClipboard(gridToText(grid)))
        ? "ASCII text copied to clipboard"
        : "Copy failed — download the .TXT instead"
    );
  } catch {
    toast("Copy failed — download the .TXT instead");
  }
}

function buildSVG() {
  const grid = ensureGrid();
  if (!grid) return null;
  const fontSize = state.fontSize || DEFAULT_SETTINGS.fontSize;
  const cellW = Math.max(4, Math.round(fontSize * 0.62));
  const cellH = Math.max(7, Math.round(fontSize * 1.08));
  const w = lastRenderDims.cols * cellW;
  const h = lastRenderDims.rows * cellH;

  const rows = grid
    .map((row, y) => {
      const spans = row
        .map((cell, x) =>
          cell.char === " "
            ? ""
            : `<tspan x="${x * cellW}" fill="${escapeXml(cell.color)}">${escapeXml(cell.char)}</tspan>`
        )
        .join("");
      return spans ? `    <text y="${y * cellH + fontSize}" xml:space="preserve">${spans}</text>` : "";
    })
    .filter(Boolean)
    .join("\n");

  const bgRect = state.transparentBg
    ? ""
    : `  <rect width="100%" height="100%" fill="${escapeXml(state.bgColor)}"/>\n`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n` +
    bgRect +
    `  <g font-family="Consolas, 'JetBrains Mono', monospace" font-weight="700" font-size="${fontSize}px">\n` +
    `${rows}\n  </g>\n</svg>`
  );
}

function exportSVG() {
  const svg = buildSVG();
  if (!svg) return;
  downloadBlob(svg, `asciiverse-vector-${Date.now()}.svg`, "image/svg+xml;charset=utf-8");
  toast("Vector .SVG downloaded");
}

async function copySVG() {
  const svg = buildSVG();
  if (!svg) return;
  try {
    toast(
      (await copyToClipboard(svg))
        ? "SVG markup copied to clipboard"
        : "Copy failed — use Download SVG instead"
    );
  } catch {
    toast("Copy failed — use Download SVG instead");
  }
}

function exportHTML() {
  const grid = ensureGrid();
  if (!grid) return;
  const lines = grid
    .map((row) =>
      row
        .map((c) =>
          c.char === " " ? " " : `<span style="color:${escapeHtml(c.color)}">${escapeHtml(c.char)}</span>`
        )
        .join("")
    )
    .join("\n");
  const bg = state.transparentBg ? "transparent" : escapeHtml(state.bgColor);
  const htmlDoc =
    `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8"/>\n` +
    `<title>ASCIIVERSE Art Export</title>\n<style>\n` +
    `  body { background:${bg}; margin:0; padding:24px; display:flex; justify-content:center; align-items:center; min-height:100vh; }\n` +
    `  pre { font-family:'JetBrains Mono','Consolas',monospace; font-size:${state.fontSize}px; line-height:1.08; font-weight:700; letter-spacing:0; }\n` +
    `</style>\n</head>\n<body><pre>${lines}</pre></body>\n</html>`;
  downloadBlob(htmlDoc, `asciiverse-art-${Date.now()}.html`, "text/html;charset=utf-8");
  toast("Standalone .HTML downloaded");
}

/* ---------------------------- split slider ----------------------------- */

function setSplitPct(pct) {
  splitPct = clamp(pct, 5, 95);
  if (el.splitOverlay) el.splitOverlay.style.width = `${splitPct}%`;
  if (el.splitHandle) {
    el.splitHandle.style.left = `${splitPct}%`;
    el.splitHandle.setAttribute("aria-valuenow", String(Math.round(splitPct)));
    el.splitHandle.setAttribute("aria-valuetext", `${Math.round(splitPct)} percent`);
  }
}

function initSplitSlider() {
  if (!el.splitWrap || !el.splitHandle || !el.splitOverlay) return;
  el.splitHandle.setAttribute("aria-valuemin", "5");
  el.splitHandle.setAttribute("aria-valuemax", "95");
  setSplitPct(splitPct);

  let dragging = false;
  const moveTo = (clientX) => {
    const rect = el.splitWrap.getBoundingClientRect();
    if (rect.width > 0) setSplitPct(((clientX - rect.left) / rect.width) * 100);
  };

  el.splitWrap.addEventListener("pointerdown", (e) => {
    dragging = true;
    el.splitWrap.setPointerCapture(e.pointerId);
    moveTo(e.clientX);
  });
  el.splitWrap.addEventListener("pointermove", (e) => {
    if (dragging) moveTo(e.clientX);
  });
  const stop = () => {
    dragging = false;
  };
  el.splitWrap.addEventListener("pointerup", stop);
  el.splitWrap.addEventListener("pointercancel", stop);

  el.splitHandle.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") setSplitPct(splitPct - step);
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") setSplitPct(splitPct + step);
    else if (e.key === "Home") setSplitPct(5);
    else if (e.key === "End") setSplitPct(95);
    else return;
    e.preventDefault();
  });
}

/* ------------------------------- events -------------------------------- */

function on(element, event, handler, options) {
  if (element) element.addEventListener(event, handler, options);
}

function bindEvents() {
  on(el.fileInput, "change", (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // allow re-selecting the same file
    if (file) loadUploadedFile(file);
  });

  if (el.dropzone) {
    ["dragenter", "dragover"].forEach((evt) =>
      el.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.dropzone.classList.add("drag-over");
      })
    );
    ["dragleave", "drop"].forEach((evt) =>
      el.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.dropzone.classList.remove("drag-over");
      })
    );
    el.dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) loadUploadedFile(file);
    });
  }

  window.addEventListener("paste", (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) loadUploadedFile(blob);
        break;
      }
    }
  });

  document.querySelectorAll("[data-sample]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (typeof window.generateDemoImage !== "function") return;
      setSourceImage(window.generateDemoImage(btn.getAttribute("data-sample")));
      toast(`Loaded sample: ${btn.textContent.trim()}`);
    });
  });

  on(el.rampSelect, "change", () => {
    state.rampKey = el.rampSelect.value;
    if (state.rampKey !== "custom" && RAMPS[state.rampKey]) {
      state.customChars = RAMPS[state.rampKey];
      if (el.customChars) el.customChars.value = state.customChars;
    }
    onSettingsChanged();
  });

  on(el.customChars, "input", () => {
    state.customChars = el.customChars.value.length > 0 ? el.customChars.value : " ";
    state.rampKey = "custom";
    if (el.rampSelect) el.rampSelect.value = "custom";
    onSettingsChanged();
  });

  const bindSlider = (input, labelId, key, formatter) => {
    on(input, "input", () => {
      const value = parseFloat(input.value);
      if (!Number.isFinite(value)) return;
      state[key] = value;
      setLabel(labelId, formatter(value));
      onSettingsChanged();
    });
  };
  bindSlider(el.colsRange, "cols-val", "cols", (v) => `${v} cols`);
  bindSlider(el.fontRange, "font-val", "fontSize", (v) => `${v}px`);
  bindSlider(el.brightnessRange, "brightness-val", "brightness", (v) => `${Math.round(v * 100)}%`);
  bindSlider(el.contrastRange, "contrast-val", "contrast", (v) => `${Math.round(v * 100)}%`);
  bindSlider(el.saturationRange, "saturation-val", "saturation", (v) => `${Math.round(v * 100)}%`);

  on(el.colorMode, "change", () => {
    state.colorMode = el.colorMode.value;
    onSettingsChanged();
  });
  on(el.bgColor, "input", () => {
    state.bgColor = el.bgColor.value;
    onSettingsChanged();
  });
  on(el.customFg, "input", () => {
    state.customFg = el.customFg.value;
    if (state.colorMode !== "custom") {
      state.colorMode = "custom";
      if (el.colorMode) el.colorMode.value = "custom";
    }
    onSettingsChanged();
  });

  const bindCheck = (input, key) =>
    on(input, "change", () => {
      state[key] = input.checked;
      onSettingsChanged();
    });
  bindCheck(el.invertCheck, "invert");
  bindCheck(el.reverseCheck, "reverseRamp");
  bindCheck(el.scanlinesCheck, "crtScanlines");
  bindCheck(el.glowCheck, "neonGlow");
  bindCheck(el.transparentCheck, "transparentBg");

  document.querySelectorAll(".view-tab").forEach((tab) => {
    tab.addEventListener("click", () => setViewMode(tab.getAttribute("data-view")));
  });

  initSplitSlider();

  on(el.resetBtn, "click", resetSettings);
  on(el.shareBtn, "click", shareSettings);
  on(el.exportScale, "change", () => {
    state.exportScale = clamp(parseInt(el.exportScale.value, 10) || 1, 1, 3);
    saveSettingsDebounced(); // export scale doesn't change the on-screen render
  });
  on(el.rotateLeftBtn, "click", () => {
    state.rotation = (state.rotation + 270) % 360;
    onSettingsChanged();
  });
  on(el.rotateRightBtn, "click", () => {
    state.rotation = (state.rotation + 90) % 360;
    onSettingsChanged();
  });
  on(el.flipXBtn, "click", () => {
    state.flipX = !state.flipX;
    syncControls();
    onSettingsChanged();
  });
  on(el.flipYBtn, "click", () => {
    state.flipY = !state.flipY;
    syncControls();
    onSettingsChanged();
  });

  on(document.getElementById("export-png-btn"), "click", exportPNG);
  on(document.getElementById("export-svg-btn"), "click", exportSVG);
  on(document.getElementById("export-txt-btn"), "click", exportTXT);
  on(document.getElementById("export-html-btn"), "click", exportHTML);
  on(document.getElementById("copy-txt-btn"), "click", copyText);
  on(el.copySvgBtn, "click", copySVG);

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.closest("input, textarea, select, [contenteditable]"))
    ) {
      return;
    }
    if (e.key === "r" || e.key === "R") resetSettings();
    else if (e.key === "1") setViewMode("ascii");
    else if (e.key === "2") setViewMode("split");
    else if (e.key === "3") setViewMode("versions");
    else if (e.key === "s" || e.key === "S") shareSettings();
  });
}

/* -------------------------------- init --------------------------------- */

function init() {
  if (!document.getElementById("ascii-studio")) return;

  const byId = (id) => document.getElementById(id);
  el.fileInput = byId("ascii-file-input");
  el.dropzone = byId("ascii-dropzone");
  el.rampSelect = byId("ramp-select");
  el.customChars = byId("custom-chars");
  el.colsRange = byId("cols-range");
  el.fontRange = byId("font-range");
  el.brightnessRange = byId("brightness-range");
  el.contrastRange = byId("contrast-range");
  el.saturationRange = byId("saturation-range");
  el.colorMode = byId("color-mode");
  el.bgColor = byId("bg-color");
  el.customFg = byId("custom-fg");
  el.invertCheck = byId("invert-check");
  el.reverseCheck = byId("reverse-check");
  el.scanlinesCheck = byId("scanlines-check");
  el.glowCheck = byId("glow-check");
  el.transparentCheck = byId("transparent-check");
  el.mainCanvas = byId("ascii-output-canvas");
  el.splitOriginalCanvas = byId("split-original-canvas");
  el.splitAsciiCanvas = byId("split-ascii-canvas");
  el.splitOverlay = byId("split-overlay");
  el.splitHandle = byId("split-handle");
  el.splitWrap = byId("split-compare-wrap");
  el.versionsGrid = byId("versions-grid");
  el.stageAscii = byId("stage-ascii");
  el.stageSplit = byId("stage-split");
  el.stageVersions = byId("stage-versions");
  el.presetGallery = byId("preset-gallery");
  el.exportScale = byId("export-scale");
  el.shareBtn = byId("share-settings-btn");
  el.copySvgBtn = byId("copy-svg-btn");
  el.rotateLeftBtn = byId("rotate-left-btn");
  el.rotateRightBtn = byId("rotate-right-btn");
  el.flipXBtn = byId("flip-x-btn");
  el.flipYBtn = byId("flip-y-btn");
  el.resetBtn = byId("reset-ascii-btn");

  loadInitialSettings();
  buildPresetGallery();
  bindEvents();
  syncControls();

  if (typeof window.generateDemoImage === "function") {
    sourceImage = window.generateDemoImage("cyber-portrait");
    imageVersion++;
  }
  scheduleRender();
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}
