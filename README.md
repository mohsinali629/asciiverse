# ASCIIVERSE — Image to ASCII Art Studio

A free, browser-based ASCII art studio and image toolkit. No signup, no
backend: every image is processed locally in your browser with Canvas 2D and
is never uploaded.

Live site: https://asciiverse-ai.vercel.app/

![Preview](preview.png)

## ASCII Studio

- Drag & drop, paste from clipboard, browse, or start from a built-in sample
- Seven style presets plus custom character ramps and colour modes
- Live controls: resolution, glyph size, brightness, contrast, saturation,
  invert, reverse ramp, CRT scanlines, glow, transparent background
- Rotate and flip the source image
- Before/after split view (draggable and keyboard-operable) and a
  six-style comparison view
- Exports: PNG (1x/2x/3x), SVG, TXT, standalone HTML, copy ASCII or SVG
- Settings persist in `localStorage` and can be shared as a link
- Keyboard shortcuts: `1`/`2`/`3` switch views, `R` resets, `S` copies a
  share link

## Image Suite (`tools.html`)

- Format converter & compressor: WebP, PNG, JPEG, real 24-bit BMP, and real
  ICO favicons (64/128/256) — including batch conversion of up to 20 files
- Resizer with social-media presets and aspect-ratio lock
- Filters: halftone, pixelate, RGB glitch, duotone, Sobel edge detect, noir
- Dominant colour palette extractor (HEX/RGB/CSS variables) and Base64
  data-URI encoder

## Tech

Plain HTML, CSS and JavaScript — no framework, no build step. Shared pure
logic (character ramps, luminance mapping, BMP/ICO encoders, settings
encode/decode, presets) lives in `assets/js/core.mjs` as an ES module used by
both the browser pages and the Node test suite. Deployed as a static site on
Vercel (`vercel.json`).

There is no AI or machine learning involved: it is deterministic pixel
processing (sampling, luminance mapping, colour transforms) running on your
device.

## Develop

Serve the folder with any static server, e.g.:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Run the unit tests (Node 20+, zero dependencies):

```sh
npm test
```

## Feedback

Bug reports and feature requests are welcome as
[GitHub issues](https://github.com/mohsinali629/asciiverse/issues).
