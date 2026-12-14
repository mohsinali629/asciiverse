/* ==========================================================================
   ASCIIVERSE core — shared, dependency-free logic for the ASCII studio and
   the image tools. Runs unchanged in the browser and in Node (tests import
   this file directly), so it must never touch the DOM.
   ========================================================================== */

/** Character ramps, densest first, lightest last. The studio renders light
 * glyphs on a dark ground, so bright pixels get the dense end. */
export const RAMPS = {
  standard: "@%#*+=-:. ",
  ultra: "$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'. ",
  dots: "........ ",
  blocks: "█▓▒░ ",
  matrix: "01#@*+=-:. ",
  binary: "10 ",
  minimal: "#+-. ",
};

export const COLOR_MODES = ["truecolor", "cyber", "matrix", "amber", "monochrome", "custom"];
export const VIEW_MODES = ["ascii", "split", "versions"];
export const RAMP_KEYS = [...Object.keys(RAMPS), "custom"];

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Rec. 709 luma for an sRGB triple. Inputs are 0–255; result is 0–255. */
export function luminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Map a luminance (0 = black, 255 = white) to a ramp character.
 * `ramp` may be a ramp string or a key of RAMPS. Bright pixels get the dense
 * character at the start of the ramp (light-on-dark rendering, matching the
 * original site); `reverse` flips that mapping for dark-on-light output.
 */
export function charForLuminance(lum, ramp, reverse = false) {
  const chars = typeof ramp === "string" && RAMPS[ramp] ? RAMPS[ramp] : String(ramp ?? "");
  if (chars.length === 0) return " ";
  const value = Number.isFinite(lum) ? clamp(lum, 0, 255) : 255;
  // Index 0 is the dense end: white (255) -> first char, black (0) -> last.
  const norm = reverse ? value / 255 : 1 - value / 255;
  const idx = clamp(Math.floor(norm * chars.length), 0, chars.length - 1);
  return chars[idx];
}

/* --------------------------------------------------------------------------
   Binary encoders
   -------------------------------------------------------------------------- */

/**
 * Encode RGBA pixels ({ width, height, data }, data row-major from the
 * top-left, 4 bytes per pixel — e.g. a canvas ImageData) as a real 24-bit
 * BMP: BITMAPFILEHEADER + BITMAPINFOHEADER, bottom-up rows, BGR byte order,
 * each row padded to a multiple of 4 bytes. Alpha is ignored.
 */
export function encodeBMP({ width, height, data } = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError(`encodeBMP: width and height must be positive integers, got ${width}×${height}`);
  }
  if (!data || typeof data.length !== "number") {
    throw new TypeError("encodeBMP: data must be a byte array of RGBA pixels");
  }
  if (data.length < width * height * 4) {
    throw new RangeError(
      `encodeBMP: data has ${data.length} bytes, need at least ${width * height * 4} for ${width}×${height} RGBA`
    );
  }

  const rowBytes = Math.ceil((width * 3) / 4) * 4; // 24-bit rows padded to 4 bytes
  const imageSize = rowBytes * height;
  const fileSize = 54 + imageSize;
  const out = new Uint8Array(fileSize);
  const view = new DataView(out.buffer);

  // BITMAPFILEHEADER (14 bytes)
  out[0] = 0x42; // 'B'
  out[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(6, 0, true); // reserved
  view.setUint32(10, 54, true); // offset of pixel data

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true); // header size
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // positive height = bottom-up rows
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 24, true); // bits per pixel
  view.setUint32(30, 0, true); // compression: BI_RGB (none)
  view.setUint32(34, imageSize, true);
  view.setInt32(38, 2835, true); // ~72 DPI, horizontal
  view.setInt32(42, 2835, true); // ~72 DPI, vertical
  view.setUint32(46, 0, true); // palette colours
  view.setUint32(50, 0, true); // important colours

  let offset = 54;
  for (let y = height - 1; y >= 0; y--) {
    // bottom-up: last image row is stored first
    let rowStart = offset;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      out[offset++] = data[i + 2]; // B
      out[offset++] = data[i + 1]; // G
      out[offset++] = data[i]; //     R
    }
    while (offset - rowStart < rowBytes) out[offset++] = 0; // row padding
  }
  return out;
}

/**
 * Wrap PNG bytes in a single-image ICO container (PNG-compressed entry, as
 * supported by Windows Vista+ and browsers). Width/height must be 1–256;
 * 256 is encoded as the byte 0, per the ICO format.
 */
export function encodeICO(pngBytes, width, height) {
  const png =
    pngBytes instanceof Uint8Array
      ? pngBytes
      : pngBytes instanceof ArrayBuffer
        ? new Uint8Array(pngBytes)
        : Array.isArray(pngBytes)
          ? Uint8Array.from(pngBytes)
          : null;
  if (!png || png.length === 0) {
    throw new TypeError("encodeICO: pngBytes must be a non-empty Uint8Array of PNG data");
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || width > 256 || height < 1 || height > 256) {
    throw new RangeError(`encodeICO: width and height must be integers from 1 to 256, got ${width}×${height}`);
  }

  const out = new Uint8Array(22 + png.length);
  const view = new DataView(out.buffer);

  // ICONDIR (6 bytes)
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type: 1 = icon
  view.setUint16(4, 1, true); // image count

  // ICONDIRENTRY (16 bytes)
  out[6] = width === 256 ? 0 : width;
  out[7] = height === 256 ? 0 : height;
  out[8] = 0; // colour count (0 = 256+ colours)
  out[9] = 0; // reserved
  view.setUint16(10, 1, true); // colour planes
  view.setUint16(12, 32, true); // bits per pixel
  view.setUint32(14, png.length, true); // bytes in resource
  view.setUint32(18, 22, true); // offset of the PNG data

  out.set(png, 22);
  return out;
}

/* --------------------------------------------------------------------------
   Settings: defaults, presets, URL encoding, sanitisation
   -------------------------------------------------------------------------- */

export const DEFAULT_SETTINGS = {
  rampKey: "standard",
  customChars: RAMPS.standard,
  cols: 135,
  fontSize: 12,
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
  viewMode: "ascii",
  exportScale: 1,
  rotation: 0,
  flipX: false,
  flipY: false,
};

/**
 * Curated looks. `settings` is a partial settings object: applying a preset
 * means defaults + preset settings (the studio keeps the current view,
 * export scale and rotate/flip state on top of that).
 */
export const PRESETS = [
  {
    id: "truecolor",
    name: "True-Color HD",
    description: "Full RGB colour with balanced tonal density.",
    settings: {
      rampKey: "standard", customChars: RAMPS.standard, colorMode: "truecolor",
      bgColor: "#04060c", customFg: "#00f5d4", cols: 135, fontSize: 12,
      brightness: 1.15, contrast: 1.1, saturation: 1.15,
      invert: false, reverseRamp: false, crtScanlines: false, neonGlow: false, transparentBg: false,
    },
  },
  {
    id: "matrix",
    name: "Matrix Bio-Code",
    description: "Phosphor-green code characters with CRT scanlines and glow.",
    settings: {
      rampKey: "matrix", customChars: RAMPS.matrix, colorMode: "matrix",
      bgColor: "#020804", customFg: "#22ff88", cols: 120, fontSize: 12,
      brightness: 1.2, contrast: 1.15, saturation: 1,
      invert: false, reverseRamp: false, crtScanlines: true, neonGlow: true, transparentBg: false,
    },
  },
  {
    id: "dots",
    name: "Minimalist Dots",
    description: "Dot-matrix shading in the image's own colours on black.",
    settings: {
      rampKey: "dots", customChars: RAMPS.dots, colorMode: "truecolor",
      bgColor: "#000000", customFg: "#ffffff", cols: 130, fontSize: 12,
      brightness: 1.45, contrast: 1.05, saturation: 1.15,
      invert: false, reverseRamp: false, crtScanlines: false, neonGlow: false, transparentBg: false,
    },
  },
  {
    id: "cyber-neon",
    name: "Cyber-Violet Neon",
    description: "Ultra-density ramp tinted violet-to-cyan by luminance, with glow.",
    settings: {
      rampKey: "ultra", customChars: RAMPS.ultra, colorMode: "cyber",
      bgColor: "#060410", customFg: "#a855f7", cols: 120, fontSize: 12,
      brightness: 1.2, contrast: 1.1, saturation: 1,
      invert: false, reverseRamp: false, crtScanlines: false, neonGlow: true, transparentBg: false,
    },
  },
  {
    id: "amber-crt",
    name: "Amber Mainframe CRT",
    description: "Block shading in amber phosphor with scanlines.",
    settings: {
      rampKey: "blocks", customChars: RAMPS.blocks, colorMode: "amber",
      bgColor: "#0c0702", customFg: "#ffb000", cols: 110, fontSize: 13,
      brightness: 1.15, contrast: 1.1, saturation: 1,
      invert: false, reverseRamp: false, crtScanlines: true, neonGlow: false, transparentBg: false,
    },
  },
  {
    id: "blueprint",
    name: "Blueprint Negative",
    description: "Inverted image in pale blue on a deep cobalt ground.",
    settings: {
      rampKey: "standard", customChars: RAMPS.standard, colorMode: "custom",
      bgColor: "#071936", customFg: "#e0f2fe", cols: 125, fontSize: 12,
      brightness: 1.1, contrast: 1.1, saturation: 1,
      invert: true, reverseRamp: false, crtScanlines: false, neonGlow: false, transparentBg: false,
    },
  },
  {
    id: "mono-minimal",
    name: "Mono Minimal",
    description: "A short bold ramp in silver monochrome — poster-like and stark.",
    settings: {
      rampKey: "minimal", customChars: RAMPS.minimal, colorMode: "monochrome",
      bgColor: "#0a0a0a", customFg: "#e5e5e5", cols: 110, fontSize: 14,
      brightness: 1.2, contrast: 1.25, saturation: 0,
      invert: false, reverseRamp: false, crtScanlines: false, neonGlow: false, transparentBg: false,
    },
  },
];

// Short URL keys keep share links compact; long names are accepted on decode
// too, so hand-edited links and stored JSON both work.
const SHORT_KEYS = {
  rampKey: "r",
  customChars: "cc",
  cols: "c",
  fontSize: "f",
  brightness: "b",
  contrast: "ct",
  saturation: "s",
  colorMode: "cm",
  customFg: "fg",
  bgColor: "bg",
  transparentBg: "tb",
  invert: "inv",
  reverseRamp: "rev",
  crtScanlines: "crt",
  neonGlow: "glow",
  viewMode: "v",
  exportScale: "es",
  rotation: "rot",
  flipX: "fx",
  flipY: "fy",
};
const LONG_KEYS = Object.fromEntries(Object.entries(SHORT_KEYS).map(([long, short]) => [short, long]));

// Valid ranges mirror the studio controls.
const NUMERIC_RULES = {
  cols: { min: 40, max: 240, integer: true },
  fontSize: { min: 6, max: 22, integer: true },
  brightness: { min: 0.4, max: 2.4 },
  contrast: { min: 0.5, max: 2.2 },
  saturation: { min: 0, max: 2.5 },
  exportScale: { min: 1, max: 3, integer: true },
};
const ENUM_RULES = {
  rampKey: RAMP_KEYS,
  colorMode: COLOR_MODES,
  viewMode: VIEW_MODES,
};
const BOOLEAN_KEYS = ["transparentBg", "invert", "reverseRamp", "crtScanlines", "neonGlow", "flipX", "flipY"];
const COLOR_KEYS = ["customFg", "bgColor"];
const MAX_CUSTOM_CHARS = 128;

function sanitizeValue(key, raw) {
  if (raw === undefined || raw === null || raw === "") return undefined;

  if (key in NUMERIC_RULES) {
    const n = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(n)) return undefined;
    const { min, max, integer } = NUMERIC_RULES[key];
    const clamped = clamp(n, min, max);
    return integer ? Math.round(clamped) : Math.round(clamped * 1000) / 1000;
  }
  if (key in ENUM_RULES) {
    return ENUM_RULES[key].includes(raw) ? raw : undefined;
  }
  if (BOOLEAN_KEYS.includes(key)) {
    if (typeof raw === "boolean") return raw;
    if (raw === 1 || raw === "1" || raw === "true") return true;
    if (raw === 0 || raw === "0" || raw === "false") return false;
    return undefined;
  }
  if (COLOR_KEYS.includes(key)) {
    return typeof raw === "string" && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw.toLowerCase() : undefined;
  }
  if (key === "customChars") {
    if (typeof raw !== "string") return undefined;
    // Strip control characters (they break canvas/SVG output); keep spaces.
    const cleaned = [...raw].filter((ch) => ch >= " " && ch !== "\x7f").join("").slice(0, MAX_CUSTOM_CHARS);
    return cleaned.length > 0 ? cleaned : undefined;
  }
  if (key === "rotation") {
    const n = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(n)) return undefined;
    const normalized = ((Math.round(n) % 360) + 360) % 360;
    return normalized % 90 === 0 ? normalized : undefined;
  }
  return undefined;
}

/**
 * Return a sanitised partial settings object: known keys only, numbers
 * clamped to the control ranges, enums/colours/booleans validated, anything
 * unrecognisable dropped rather than guessed at.
 */
export function sanitizeSettings(partial) {
  const out = {};
  if (!partial || typeof partial !== "object") return out;
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (key in partial) {
      const value = sanitizeValue(key, partial[key]);
      if (value !== undefined) out[key] = value;
    }
  }
  return out;
}

/**
 * Encode settings as a URL query string (no leading "?"). Only keys present
 * in `state` are encoded, after sanitisation, so
 * decodeSettings(encodeSettings(state)) returns the sanitised state.
 */
export function encodeSettings(state) {
  const clean = sanitizeSettings(state);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(clean)) {
    params.set(SHORT_KEYS[key], typeof value === "boolean" ? (value ? "1" : "0") : String(value));
  }
  return params.toString();
}

/**
 * Decode a query string ("?r=matrix&c=120", "r=matrix", or a full URL), a
 * URLSearchParams, or a plain object into a sanitised partial settings
 * object. Unknown keys and invalid values are ignored.
 */
export function decodeSettings(input) {
  let raw = {};
  if (input instanceof URLSearchParams) {
    raw = Object.fromEntries(input.entries());
  } else if (typeof input === "string") {
    let query = input.trim();
    const qIndex = query.indexOf("?");
    if (qIndex !== -1) query = query.slice(qIndex + 1);
    const hashIndex = query.indexOf("#");
    if (hashIndex !== -1) query = query.slice(0, hashIndex);
    raw = Object.fromEntries(new URLSearchParams(query).entries());
  } else if (input && typeof input === "object") {
    raw = input;
  } else {
    return {};
  }

  const partial = {};
  for (const [key, value] of Object.entries(raw)) {
    const longKey = key in DEFAULT_SETTINGS ? key : LONG_KEYS[key];
    if (longKey && !(longKey in partial)) partial[longKey] = value;
  }
  return sanitizeSettings(partial);
}

/* --------------------------------------------------------------------------
   Escaping helpers (shared by the SVG/HTML exporters)
   -------------------------------------------------------------------------- */

export function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
