/* ==========================================================================
   ASCIIVERSE — High-Speed HTML5 Canvas ASCII Engine & Multi-Version Renderer
   ========================================================================== */

(function () {
  const RAMPS = {
    standard: "@%#*+=-:. ",
    ultra: "$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'. ",
    dots: " .........",
    blocks: "█▓▒░ ",
    matrix: "01#@*+=-:. ",
    binary: "10 ",
    minimal: "#+-. "
  };

  let sourceImage = null;
  let lastAsciiGrid = [];
  let lastRenderDims = { cols: 0, rows: 0, width: 0, height: 0 };

  const state = {
    rampKey: "standard",
    customChars: "@%#*+=-:. ",
    cols: 135,
    fontSize: 12,
    aspectRatio: 0.56,
    brightness: 1.15,
    contrast: 1.1,
    saturation: 1.15,
    colorMode: "truecolor",
    customFg: "#00f5d4",
    bgColor: "#04060c",
    transparentBg: false,
    invert: false,
    reverseRamp: false,
    crtScanlines: false,
    neonGlow: false,
    viewMode: "ascii"
  };

  const el = {};

  document.addEventListener("DOMContentLoaded", () => {
    const studioRoot = document.getElementById("ascii-studio");
    if (!studioRoot) return;

    el.fileInput = document.getElementById("ascii-file-input");
    el.dropzone = document.getElementById("ascii-dropzone");
    el.rampSelect = document.getElementById("ramp-select");
    el.customChars = document.getElementById("custom-chars");
    el.colsRange = document.getElementById("cols-range");
    el.fontRange = document.getElementById("font-range");
    el.brightnessRange = document.getElementById("brightness-range");
    el.contrastRange = document.getElementById("contrast-range");
    el.saturationRange = document.getElementById("saturation-range");
    el.colorMode = document.getElementById("color-mode");
    el.bgColor = document.getElementById("bg-color");
    el.customFg = document.getElementById("custom-fg");
    el.invertCheck = document.getElementById("invert-check");
    el.reverseCheck = document.getElementById("reverse-check");
    el.scanlinesCheck = document.getElementById("scanlines-check");
    el.glowCheck = document.getElementById("glow-check");
    el.transparentCheck = document.getElementById("transparent-check");

    el.mainCanvas = document.getElementById("ascii-output-canvas");
    el.splitOriginalCanvas = document.getElementById("split-original-canvas");
    el.splitAsciiCanvas = document.getElementById("split-ascii-canvas");
    el.splitOverlay = document.getElementById("split-overlay");
    el.splitHandle = document.getElementById("split-handle");
    el.splitWrap = document.getElementById("split-compare-wrap");
    el.versionsGrid = document.getElementById("versions-grid");

    el.stageAscii = document.getElementById("stage-ascii");
    el.stageSplit = document.getElementById("stage-split");
    el.stageVersions = document.getElementById("stage-versions");

    bindEvents();

    sourceImage = window.generateDemoImage("cyber-portrait");
    scheduleRender();
  });

  function bindEvents() {
    el.fileInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) {
        loadUploadedFile(e.target.files[0]);
      }
    });

    ["dragenter", "dragover"].forEach((evt) => {
      el.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.dropzone.classList.add("drag-over");
      });
    });

    ["dragleave", "drop"].forEach((evt) => {
      el.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.dropzone.classList.remove("drag-over");
      });
    });

    el.dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && file.type.startsWith("image/")) {
        loadUploadedFile(file);
      }
    });

    window.addEventListener("paste", (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            loadUploadedFile(blob);
            window.showToast("Image pasted from clipboard!");
          }
        }
      }
    });

    document.querySelectorAll("[data-sample]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-sample");
        sourceImage = window.generateDemoImage(key);
        scheduleRender();
        window.showToast(`Loaded sample: ${btn.textContent.trim()}`);
      });
    });

    el.rampSelect.addEventListener("change", () => {
      state.rampKey = el.rampSelect.value;
      if (state.rampKey !== "custom") {
        state.customChars = RAMPS[state.rampKey];
        el.customChars.value = state.customChars;
      }
      scheduleRender();
    });

    el.customChars.addEventListener("input", () => {
      const val = el.customChars.value;
      state.customChars = val.length > 0 ? val : " ";
      el.rampSelect.value = "custom";
      scheduleRender();
    });

    const bindSlider = (input, labelId, key, formatter = (v) => v) => {
      input.addEventListener("input", () => {
        state[key] = parseFloat(input.value);
        const lbl = document.getElementById(labelId);
        if (lbl) lbl.textContent = formatter(state[key]);
        scheduleRender();
      });
    };

    bindSlider(el.colsRange, "cols-val", "cols", (v) => `${v} cols`);
    bindSlider(el.fontRange, "font-val", "fontSize", (v) => `${v}px`);
    bindSlider(el.brightnessRange, "brightness-val", "brightness", (v) => `${Math.round(v * 100)}%`);
    bindSlider(el.contrastRange, "contrast-val", "contrast", (v) => `${Math.round(v * 100)}%`);
    bindSlider(el.saturationRange, "saturation-val", "saturation", (v) => `${Math.round(v * 100)}%`);

    el.colorMode.addEventListener("change", () => {
      state.colorMode = el.colorMode.value;
      scheduleRender();
    });
    el.bgColor.addEventListener("input", () => {
      state.bgColor = el.bgColor.value;
      scheduleRender();
    });
    el.customFg.addEventListener("input", () => {
      state.customFg = el.customFg.value;
      if (state.colorMode !== "custom") {
        state.colorMode = "custom";
        el.colorMode.value = "custom";
      }
      scheduleRender();
    });

    el.invertCheck.addEventListener("change", () => { state.invert = el.invertCheck.checked; scheduleRender(); });
    el.reverseCheck.addEventListener("change", () => { state.reverseRamp = el.reverseCheck.checked; scheduleRender(); });
    el.scanlinesCheck.addEventListener("change", () => { state.crtScanlines = el.scanlinesCheck.checked; scheduleRender(); });
    el.glowCheck.addEventListener("change", () => { state.neonGlow = el.glowCheck.checked; scheduleRender(); });
    el.transparentCheck.addEventListener("change", () => { state.transparentBg = el.transparentCheck.checked; scheduleRender(); });

    document.querySelectorAll(".view-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".view-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        state.viewMode = tab.getAttribute("data-view");
        updateViewVisibility();
        scheduleRender();
      });
    });

    initSplitSlider();

    const resetBtn = document.getElementById("reset-ascii-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        Object.assign(state, {
          rampKey: "standard",
          customChars: RAMPS.standard,
          cols: 135,
          fontSize: 12,
          brightness: 1.15,
          contrast: 1.1,
          saturation: 1.15,
          colorMode: "truecolor",
          bgColor: "#04060c",
          transparentBg: false,
          invert: false,
          reverseRamp: false,
          crtScanlines: false,
          neonGlow: false
        });
        el.rampSelect.value = "standard";
        el.customChars.value = RAMPS.standard;
        el.colsRange.value = 135;
        el.fontRange.value = 12;
        el.brightnessRange.value = 1.15;
        el.contrastRange.value = 1.1;
        el.saturationRange.value = 1.15;
        el.colorMode.value = "truecolor";
        el.bgColor.value = "#04060c";
        el.invertCheck.checked = false;
        el.reverseCheck.checked = false;
        el.scanlinesCheck.checked = false;
        el.glowCheck.checked = false;
        el.transparentCheck.checked = false;

        document.getElementById("cols-val").textContent = "135 cols";
        document.getElementById("font-val").textContent = "12px";
        document.getElementById("brightness-val").textContent = "115%";
        document.getElementById("contrast-val").textContent = "110%";
        document.getElementById("saturation-val").textContent = "115%";
        scheduleRender();
        window.showToast("Parameters reset to default");
      });
    }

    document.getElementById("export-png-btn").addEventListener("click", exportPNG);
    document.getElementById("export-svg-btn").addEventListener("click", exportSVG);
    document.getElementById("export-txt-btn").addEventListener("click", exportTXT);
    document.getElementById("export-html-btn").addEventListener("click", exportHTML);
    document.getElementById("copy-txt-btn").addEventListener("click", copyText);
  }

  function loadUploadedFile(file) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        sourceImage = img;
        scheduleRender();
        window.showToast(`Loaded "${file.name || "Image"}" (${img.width}×${img.height})`);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function updateViewVisibility() {
    el.stageAscii.style.display = state.viewMode === "ascii" ? "flex" : "none";
    el.stageSplit.style.display = state.viewMode === "split" ? "flex" : "none";
    el.stageVersions.style.display = state.viewMode === "versions" ? "block" : "none";
  }

  let rafPending = false;
  function scheduleRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      renderCurrentView();
    });
  }

  function renderAsciiToCanvas(targetCanvas, overrideCfg = {}) {
    if (!sourceImage) return null;

    const cfg = { ...state, ...overrideCfg };
    const srcW = sourceImage.width || 640;
    const srcH = sourceImage.height || 480;

    const cols = Math.max(20, Math.min(280, Math.round(cfg.cols)));
    const rows = Math.max(10, Math.round((srcH / srcW) * cols * cfg.aspectRatio));

    const sampler = document.createElement("canvas");
    sampler.width = cols;
    sampler.height = rows;
    const sCtx = sampler.getContext("2d", { willReadFrequently: true });
    sCtx.imageSmoothingEnabled = true;
    sCtx.imageSmoothingQuality = "high";
    sCtx.drawImage(sourceImage, 0, 0, cols, rows);

    const imgData = sCtx.getImageData(0, 0, cols, rows).data;

    let ramp = cfg.customChars && cfg.customChars.length > 0 ? cfg.customChars : "@%#*+=-:. ";
    if (cfg.reverseRamp) {
      ramp = ramp.split("").reverse().join("");
    }
    const rampLen = ramp.length;

    const fontSize = cfg.fontSize || 12;
    const cellW = Math.max(4, Math.round(fontSize * 0.62));
    const cellH = Math.max(7, Math.round(fontSize * 1.08));

    const outW = cols * cellW;
    const outH = rows * cellH;

    targetCanvas.width = outW;
    targetCanvas.height = outH;
    const ctx = targetCanvas.getContext("2d");

    if (!cfg.transparentBg) {
      ctx.fillStyle = cfg.bgColor || "#04060c";
      ctx.fillRect(0, 0, outW, outH);
    } else {
      ctx.clearRect(0, 0, outW, outH);
    }

    ctx.font = `700 ${fontSize}px "JetBrains Mono", "Consolas", monospace`;
    ctx.textBaseline = "top";

    if (cfg.neonGlow) {
      ctx.shadowBlur = Math.max(4, fontSize * 0.55);
    } else {
      ctx.shadowBlur = 0;
    }

    const grid = [];
    const bright = cfg.brightness;
    const contrast = cfg.contrast;
    const sat = cfg.saturation;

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

        r = ((r / 255 - 0.5) * contrast + 0.5) * 255 * bright;
        g = ((g / 255 - 0.5) * contrast + 0.5) * 255 * bright;
        b = ((b / 255 - 0.5) * contrast + 0.5) * 255 * bright;

        const lumaRaw = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = lumaRaw + (r - lumaRaw) * sat;
        g = lumaRaw + (g - lumaRaw) * sat;
        b = lumaRaw + (b - lumaRaw) * sat;

        r = Math.max(0, Math.min(255, r));
        g = Math.max(0, Math.min(255, g));
        b = Math.max(0, Math.min(255, b));

        if (cfg.invert) {
          r = 255 - r;
          g = 255 - g;
          b = 255 - b;
        }

        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const norm = 1 - lum / 255;
        const charIdx = Math.min(rampLen - 1, Math.max(0, Math.floor(norm * rampLen)));
        const ch = ramp[charIdx];

        let fillColor;
        if (cfg.colorMode === "matrix") {
          const green = Math.round(70 + (lum / 255) * 185);
          fillColor = `rgb(${Math.round(green * 0.15)}, ${green}, ${Math.round(green * 0.45)})`;
        } else if (cfg.colorMode === "amber") {
          const amb = Math.round(80 + (lum / 255) * 175);
          fillColor = `rgb(${amb}, ${Math.round(amb * 0.62)}, 12)`;
        } else if (cfg.colorMode === "cyber") {
          const mix = lum / 255;
          const cr = Math.round(168 * (1 - mix) + 0 * mix);
          const cg = Math.round(85 * (1 - mix) + 245 * mix);
          const cb = Math.round(247 * (1 - mix) + 212 * mix);
          fillColor = `rgb(${cr}, ${cg}, ${cb})`;
        } else if (cfg.colorMode === "monochrome") {
          const v = Math.round(60 + (lum / 255) * 195);
          fillColor = `rgb(${v}, ${v}, ${v})`;
        } else if (cfg.colorMode === "custom") {
          fillColor = cfg.customFg || "#00f5d4";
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
      for (let sy = 0; sy < outH; sy += 3) {
        ctx.fillRect(0, sy, outW, 1);
      }
    }

    return { grid, cols, rows, width: outW, height: outH };
  }

  function renderCurrentView() {
    if (!sourceImage) return;

    const t0 = performance.now();
    const res = renderAsciiToCanvas(el.mainCanvas);
    if (res) {
      lastAsciiGrid = res.grid;
      lastRenderDims = res;
    }
    const elapsed = (performance.now() - t0).toFixed(1);

    const telDims = document.getElementById("tel-dims");
    const telChars = document.getElementById("tel-chars");
    const telTime = document.getElementById("tel-time");
    if (telDims) telDims.textContent = `${res.width}×${res.height}px`;
    if (telChars) telChars.textContent = (res.cols * res.rows).toLocaleString();
    if (telTime) telTime.textContent = `${elapsed}ms`;

    if (state.viewMode === "split") {
      renderSplitView();
    } else if (state.viewMode === "versions") {
      renderSixVersions();
    }
  }

  function renderSplitView() {
    renderAsciiToCanvas(el.splitAsciiCanvas);
    el.splitOriginalCanvas.width = el.splitAsciiCanvas.width;
    el.splitOriginalCanvas.height = el.splitAsciiCanvas.height;
    const oCtx = el.splitOriginalCanvas.getContext("2d");
    oCtx.drawImage(sourceImage, 0, 0, el.splitOriginalCanvas.width, el.splitOriginalCanvas.height);
  }

  function initSplitSlider() {
    if (!el.splitWrap || !el.splitHandle || !el.splitOverlay) return;
    let dragging = false;

    const move = (clientX) => {
      const rect = el.splitWrap.getBoundingClientRect();
      let pct = ((clientX - rect.left) / rect.width) * 100;
      pct = Math.max(5, Math.min(95, pct));
      el.splitOverlay.style.width = `${pct}%`;
      el.splitHandle.style.left = `${pct}%`;
    };

    el.splitWrap.addEventListener("mousedown", (e) => { dragging = true; move(e.clientX); });
    window.addEventListener("mousemove", (e) => { if (dragging) move(e.clientX); });
    window.addEventListener("mouseup", () => { dragging = false; });

    el.splitWrap.addEventListener("touchstart", (e) => { dragging = true; move(e.touches[0].clientX); }, { passive: true });
    window.addEventListener("touchmove", (e) => { if (dragging && e.touches[0]) move(e.touches[0].clientX); }, { passive: true });
    window.addEventListener("touchend", () => { dragging = false; });
  }

  function renderSixVersions() {
    if (!el.versionsGrid) return;
    const variants = [
      {
        id: "truecolor-hd",
        title: "01. True-Color HD",
        desc: "Full RGB pixel fidelity with balanced tonal density.",
        cfg: { rampKey: "standard", customChars: RAMPS.standard, colorMode: "truecolor", bgColor: "#04060c", cols: 110, fontSize: 10, crtScanlines: false, neonGlow: false, invert: false }
      },
      {
        id: "matrix-rain",
        title: "02. Matrix Bio-Code",
        desc: "Phosphor emerald binary stream with CRT scanlines.",
        cfg: { rampKey: "matrix", customChars: RAMPS.matrix, colorMode: "matrix", bgColor: "#020804", cols: 110, fontSize: 10, crtScanlines: true, neonGlow: true, invert: false }
      },
      {
        id: "original-dots",
        title: "03. Minimalist Dots (Classic)",
        desc: "Inspired by your original Python dot-matrix signature.",
        cfg: { rampKey: "dots", customChars: RAMPS.dots, colorMode: "truecolor", bgColor: "#000000", cols: 115, fontSize: 10, brightness: 1.45, crtScanlines: false, neonGlow: false, invert: false }
      },
      {
        id: "cyber-neon",
        title: "04. Cyber-Violet Neon",
        desc: "Dual-spectrum electric violet to bio-cyan luminance.",
        cfg: { rampKey: "ultra", customChars: RAMPS.ultra, colorMode: "cyber", bgColor: "#060410", cols: 110, fontSize: 10, crtScanlines: false, neonGlow: true, invert: false }
      },
      {
        id: "amber-crt",
        title: "05. Amber Mainframe CRT",
        desc: "1980s mainframe phosphor terminal with block shading.",
        cfg: { rampKey: "blocks", customChars: RAMPS.blocks, colorMode: "amber", bgColor: "#0c0702", cols: 95, fontSize: 11, crtScanlines: true, neonGlow: false, invert: false }
      },
      {
        id: "inverted-blueprint",
        title: "06. Quantum Blueprint",
        desc: "Inverted negative exposure on deep cobalt grid.",
        cfg: { rampKey: "standard", customChars: RAMPS.standard, colorMode: "custom", customFg: "#e0f2fe", bgColor: "#071936", cols: 110, fontSize: 10, invert: true, crtScanlines: false, neonGlow: false }
      }
    ];

    el.versionsGrid.innerHTML = "";
    const tempCanvas = document.createElement("canvas");

    variants.forEach((v) => {
      renderAsciiToCanvas(tempCanvas, v.cfg);
      const dataUrl = tempCanvas.toDataURL("image/png");

      const card = document.createElement("div");
      card.className = "version-card";
      card.innerHTML = `
        <div class="version-preview">
          <img src="${dataUrl}" alt="${v.title}" loading="lazy"/>
        </div>
        <div class="version-meta">
          <h4>${v.title}</h4>
          <p>${v.desc}</p>
          <div class="version-actions">
            <button class="btn btn-outline-cyan btn-sm apply-variant-btn">Customize</button>
            <a class="btn btn-glass btn-sm" href="${dataUrl}" download="asciiverse-${v.id}.png">Download PNG</a>
          </div>
        </div>
      `;

      card.querySelector(".apply-variant-btn").addEventListener("click", () => {
        Object.assign(state, v.cfg);
        el.rampSelect.value = v.cfg.rampKey;
        el.customChars.value = v.cfg.customChars;
        el.colorMode.value = v.cfg.colorMode;
        el.bgColor.value = v.cfg.bgColor;
        el.colsRange.value = v.cfg.cols;
        el.scanlinesCheck.checked = !!v.cfg.crtScanlines;
        el.glowCheck.checked = !!v.cfg.neonGlow;
        el.invertCheck.checked = !!v.cfg.invert;
        document.getElementById("cols-val").textContent = `${v.cfg.cols} cols`;

        document.querySelector('.view-tab[data-view="ascii"]').click();
        window.showToast(`Loaded "${v.title}" into Studio Editor`);
      });

      el.versionsGrid.appendChild(card);
    });
  }

  function exportPNG() {
    if (!el.mainCanvas) return;
    const link = document.createElement("a");
    link.download = `asciiverse-art-${Date.now()}.png`;
    link.href = el.mainCanvas.toDataURL("image/png");
    link.click();
    window.showToast("High-Resolution PNG exported!");
  }

  function exportTXT() {
    if (!lastAsciiGrid.length) return;
    const text = lastAsciiGrid.map((row) => row.map((c) => c.char).join("")).join("\n");
    downloadBlob(text, `asciiverse-art-${Date.now()}.txt`, "text/plain;charset=utf-8");
    window.showToast("Plain text .TXT file downloaded!");
  }

  function copyText() {
    if (!lastAsciiGrid.length) return;
    const text = lastAsciiGrid.map((row) => row.map((c) => c.char).join("")).join("\n");
    navigator.clipboard.writeText(text).then(() => {
      window.showToast("ASCII text copied to clipboard!");
    });
  }

  function exportSVG() {
    if (!lastAsciiGrid.length) return;
    const fontSize = state.fontSize || 12;
    const cellW = Math.max(4, Math.round(fontSize * 0.62));
    const cellH = Math.max(7, Math.round(fontSize * 1.08));
    const w = lastRenderDims.cols * cellW;
    const h = lastRenderDims.rows * cellH;

    const escapeXml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

    let svgRows = "";
    lastAsciiGrid.forEach((row, y) => {
      let spans = "";
      row.forEach((cell, x) => {
        if (cell.char !== " ") {
          spans += `<tspan x="${x * cellW}" fill="${cell.color}">${escapeXml(cell.char)}</tspan>`;
        }
      });
      if (spans) {
        svgRows += `<text y="${y * cellH + fontSize}" xml:space="preserve">${spans}</text>\n`;
      }
    });

    const bgRect = state.transparentBg ? "" : `<rect width="100%" height="100%" fill="${state.bgColor}"/>`;
    const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  ${bgRect}
  <g font-family="Consolas, 'JetBrains Mono', monospace" font-weight="700" font-size="${fontSize}px">
    ${svgRows}
  </g>
</svg>`;

    downloadBlob(svgContent, `asciiverse-vector-${Date.now()}.svg`, "image/svg+xml;charset=utf-8");
    window.showToast("Infinite-scale Vector .SVG exported!");
  }

  function exportHTML() {
    if (!lastAsciiGrid.length) return;
    const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const lines = lastAsciiGrid.map((row) =>
      row.map((c) => (c.char === " " ? " " : `<span style="color:${c.color}">${escapeHtml(c.char)}</span>`)).join("")
    ).join("\n");

    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>ASCIIVERSE Art Export</title>
<style>
  body { background:${state.bgColor}; margin:0; padding:24px; display:flex; justify-content:center; align-items:center; min-height:100vh; }
  pre { font-family:'JetBrains Mono','Consolas',monospace; font-size:${state.fontSize}px; line-height:1.08; font-weight:700; letter-spacing:0; }
</style>
</head>
<body><pre>${lines}</pre></body>
</html>`;

    downloadBlob(htmlDoc, `asciiverse-art-${Date.now()}.html`, "text/html;charset=utf-8");
    window.showToast("Standalone .HTML artwork downloaded!");
  }

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
})();
