/* ==========================================================================
   ASCIIVERSE — Ultimate Client-Side Image Suite
   1. Universal Format Converter & Optimizer (PNG, JPEG, WebP, BMP, ICO)
   2. Precision Resizer & Social Aspect Presets
   3. CyberFX & Retro Filter Lab (Pixelate, Halftone, Glitch, Duotone, Sobel)
   4. Dominant Color Palette Extractor & Base64 Encoder
   ========================================================================== */

(function () {
  let activeImg = null;
  let originalBytes = 0;

  document.addEventListener("DOMContentLoaded", () => {
    const toolsRoot = document.getElementById("ultimate-tools-hub");
    if (!toolsRoot) return;

    activeImg = window.generateDemoImage("synthwave");
    originalBytes = 148200;

    setupToolNavigation();
    setupFileUpload();
    setupConverterTool();
    setupResizerTool();
    setupFilterLab();
    setupPaletteBase64Tool();

    refreshAllTools();
  });

  function setupToolNavigation() {
    document.querySelectorAll(".tool-nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tool-nav-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tool-pane").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const target = document.getElementById(btn.getAttribute("data-pane"));
        if (target) target.classList.add("active");
      });
    });
  }

  function setupFileUpload() {
    const input = document.getElementById("tools-file-input");
    const dropzone = document.getElementById("tools-dropzone");

    input.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) loadToolImage(e.target.files[0]);
    });

    ["dragenter", "dragover"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add("drag-over"); });
    });
    ["dragleave", "drop"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove("drag-over"); });
    });
    dropzone.addEventListener("drop", (e) => {
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && f.type.startsWith("image/")) loadToolImage(f);
    });

    document.querySelectorAll("[data-tool-sample]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeImg = window.generateDemoImage(btn.getAttribute("data-tool-sample"));
        originalBytes = 142000;
        refreshAllTools();
        window.showToast(`Loaded sample: ${btn.textContent.trim()}`);
      });
    });
  }

  function loadToolImage(file) {
    originalBytes = file.size;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        activeImg = img;
        refreshAllTools();
        window.showToast(`Loaded "${file.name}" (${img.width}×${img.height})`);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function refreshAllTools() {
    updateConverterPreview();
    syncResizerInputs();
    renderFilterPreview();
    extractPaletteAndBase64();
  }

  function setupConverterTool() {
    const fmt = document.getElementById("conv-format");
    const qual = document.getElementById("conv-quality");
    const dlBtn = document.getElementById("conv-download-btn");

    fmt.addEventListener("change", updateConverterPreview);
    qual.addEventListener("input", () => {
      document.getElementById("conv-qual-val").textContent = `${Math.round(qual.value * 100)}%`;
      updateConverterPreview();
    });

    dlBtn.addEventListener("click", () => {
      const canvas = document.getElementById("conv-preview-canvas");
      const targetFmt = fmt.value;
      const quality = parseFloat(qual.value);

      if (targetFmt === "ico") {
        const icoCanvas = document.createElement("canvas");
        icoCanvas.width = 64;
        icoCanvas.height = 64;
        icoCanvas.getContext("2d").drawImage(activeImg, 0, 0, 64, 64);
        icoCanvas.toBlob((blob) => {
          triggerDownload(blob, "asciiverse-favicon-64x64.ico");
        }, "image/png");
        return;
      }

      const mimeMap = {
        webp: "image/webp",
        jpeg: "image/jpeg",
        png: "image/png",
        bmp: "image/bmp"
      };
      const mime = mimeMap[targetFmt] || "image/png";
      canvas.toBlob((blob) => {
        triggerDownload(blob, `asciiverse-converted.${targetFmt}`);
      }, mime, quality);
    });
  }

  function updateConverterPreview() {
    if (!activeImg) return;
    const canvas = document.getElementById("conv-preview-canvas");
    const fmt = document.getElementById("conv-format").value;
    const quality = parseFloat(document.getElementById("conv-quality").value);

    const w = fmt === "ico" ? 64 : (activeImg.width || 640);
    const h = fmt === "ico" ? 64 : (activeImg.height || 480);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");

    if (fmt === "jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(activeImg, 0, 0, w, h);

    const mime = fmt === "jpeg" ? "image/jpeg" : fmt === "webp" ? "image/webp" : "image/png";
    canvas.toBlob((blob) => {
      if (!blob) return;
      const newKB = (blob.size / 1024).toFixed(1);
      const origKB = (originalBytes / 1024).toFixed(1);
      const diff = originalBytes > 0 ? Math.round(((originalBytes - blob.size) / originalBytes) * 100) : 0;
      const badge = diff >= 0 ? `-${diff}% smaller` : `+${Math.abs(diff)}%`;
      document.getElementById("conv-stats").textContent = `Original: ${origKB} KB → Output (${fmt.toUpperCase()}): ${newKB} KB (${badge})`;
    }, mime, quality);
  }

  function setupResizerTool() {
    const wInput = document.getElementById("resize-w");
    const hInput = document.getElementById("resize-h");
    const lockCheck = document.getElementById("resize-lock");
    const dlBtn = document.getElementById("resize-download-btn");

    wInput.addEventListener("input", () => {
      if (lockCheck.checked && activeImg) {
        const ratio = (activeImg.height || 480) / (activeImg.width || 640);
        hInput.value = Math.max(1, Math.round(parseInt(wInput.value || 1) * ratio));
      }
      renderResizedPreview();
    });

    hInput.addEventListener("input", () => {
      if (lockCheck.checked && activeImg) {
        const ratio = (activeImg.width || 640) / (activeImg.height || 480);
        wInput.value = Math.max(1, Math.round(parseInt(hInput.value || 1) * ratio));
      }
      renderResizedPreview();
    });

    document.querySelectorAll("[data-preset-size]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [pw, ph] = btn.getAttribute("data-preset-size").split("x").map(Number);
        lockCheck.checked = false;
        wInput.value = pw;
        hInput.value = ph;
        renderResizedPreview();
        window.showToast(`Applied preset: ${pw}×${ph}px`);
      });
    });

    dlBtn.addEventListener("click", () => {
      const c = document.getElementById("resize-preview-canvas");
      c.toBlob((blob) => triggerDownload(blob, `asciiverse-resized-${c.width}x${c.height}.png`), "image/png");
    });
  }

  function syncResizerInputs() {
    if (!activeImg) return;
    document.getElementById("resize-w").value = activeImg.width || 640;
    document.getElementById("resize-h").value = activeImg.height || 480;
    renderResizedPreview();
  }

  function renderResizedPreview() {
    if (!activeImg) return;
    const w = Math.max(1, Math.min(4096, parseInt(document.getElementById("resize-w").value || 640)));
    const h = Math.max(1, Math.min(4096, parseInt(document.getElementById("resize-h").value || 480)));
    const canvas = document.getElementById("resize-preview-canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(activeImg, 0, 0, w, h);
    document.getElementById("resize-dims-label").textContent = `Output Dimensions: ${w} × ${h} px`;
  }

  function setupFilterLab() {
    const mode = document.getElementById("fx-mode");
    const intensity = document.getElementById("fx-intensity");
    const dlBtn = document.getElementById("fx-download-btn");

    mode.addEventListener("change", renderFilterPreview);
    intensity.addEventListener("input", () => {
      document.getElementById("fx-int-val").textContent = `${intensity.value}%`;
      renderFilterPreview();
    });

    dlBtn.addEventListener("click", () => {
      const c = document.getElementById("fx-preview-canvas");
      c.toBlob((blob) => triggerDownload(blob, `asciiverse-cyberfx-${mode.value}.png`), "image/png");
    });
  }

  function renderFilterPreview() {
    if (!activeImg) return;
    const canvas = document.getElementById("fx-preview-canvas");
    const w = activeImg.width || 640;
    const h = activeImg.height || 480;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const mode = document.getElementById("fx-mode").value;
    const intensity = parseInt(document.getElementById("fx-intensity").value) / 100;

    if (mode === "pixelate") {
      const block = Math.max(2, Math.round(4 + intensity * 28));
      const sw = Math.max(1, Math.floor(w / block));
      const sh = Math.max(1, Math.floor(h / block));
      const tmp = document.createElement("canvas");
      tmp.width = sw;
      tmp.height = sh;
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
          const radius = (step * 0.52) * lum;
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
        d[i] = Math.round(59 * (1 - lum) + 0 * lum);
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
            -gray[(y - 1) * w + (x - 1)] + gray[(y - 1) * w + (x + 1)]
            - 2 * gray[y * w + (x - 1)] + 2 * gray[y * w + (x + 1)]
            - gray[(y + 1) * w + (x - 1)] + gray[(y + 1) * w + (x + 1)];
          const gy =
            -gray[(y - 1) * w + (x - 1)] - 2 * gray[(y - 1) * w + x] - gray[(y - 1) * w + (x + 1)]
            + gray[(y + 1) * w + (x - 1)] + 2 * gray[(y + 1) * w + x] + gray[(y + 1) * w + (x + 1)];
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

  function setupPaletteBase64Tool() {
    document.getElementById("copy-css-vars-btn").addEventListener("click", () => {
      const swatches = Array.from(document.querySelectorAll(".swatch-card")).map((c, idx) =>
        `  --palette-${idx + 1}: ${c.getAttribute("data-hex")};`
      );
      const css = `:root {\n${swatches.join("\n")}\n}`;
      navigator.clipboard.writeText(css).then(() => window.showToast("CSS color variables copied!"));
    });

    document.getElementById("copy-base64-btn").addEventListener("click", () => {
      const ta = document.getElementById("base64-output");
      navigator.clipboard.writeText(ta.value).then(() => window.showToast("Base64 Data URI copied!"));
    });
  }

  function extractPaletteAndBase64() {
    if (!activeImg) return;
    const sampleC = document.createElement("canvas");
    sampleC.width = 80;
    sampleC.height = 60;
    const ctx = sampleC.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(activeImg, 0, 0, 80, 60);
    const data = ctx.getImageData(0, 0, 80, 60).data;

    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const qr = Math.round(data[i] / 24) * 24;
      const qg = Math.round(data[i + 1] / 24) * 24;
      const qb = Math.round(data[i + 2] / 24) * 24;
      const key = `${Math.min(255, qr)},${Math.min(255, qg)},${Math.min(255, qb)}`;
      buckets.set(key, (buckets.get(key) || 0) + 1);
    }

    const sorted = Array.from(buckets.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    const grid = document.getElementById("palette-grid");
    grid.innerHTML = "";
    sorted.forEach(([rgbStr]) => {
      const [r, g, b] = rgbStr.split(",").map(Number);
      const hex = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
      const card = document.createElement("div");
      card.className = "swatch-card";
      card.setAttribute("data-hex", hex);
      card.innerHTML = `
        <div class="swatch-color" style="background:${hex}"></div>
        <div class="swatch-info"><span>${hex}</span><span>COPY</span></div>
      `;
      card.addEventListener("click", () => {
        navigator.clipboard.writeText(hex).then(() => window.showToast(`Copied ${hex}`));
      });
      grid.appendChild(card);
    });

    const fullC = document.createElement("canvas");
    fullC.width = activeImg.width || 640;
    fullC.height = activeImg.height || 480;
    fullC.getContext("2d").drawImage(activeImg, 0, 0);
    document.getElementById("base64-output").value = fullC.toDataURL("image/png");
  }

  function triggerDownload(blob, filename) {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    window.showToast(`Downloaded ${filename}`);
  }
})();
