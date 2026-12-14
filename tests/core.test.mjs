import { test } from "node:test";
import assert from "node:assert/strict";

import {
  RAMPS,
  DEFAULT_SETTINGS,
  PRESETS,
  clamp,
  luminance,
  charForLuminance,
  encodeBMP,
  encodeICO,
  encodeSettings,
  decodeSettings,
} from "../assets/js/core.mjs";

/* ------------------------------- BMP ---------------------------------- */

test("encodeBMP writes a valid 24-bit BMP header", () => {
  // 2×2 RGBA image.
  const data = new Uint8ClampedArray([
    255, 0, 0, 255, 0, 255, 0, 255, // top row: red, green
    0, 0, 255, 255, 255, 255, 255, 255, // bottom row: blue, white
  ]);
  const bmp = encodeBMP({ width: 2, height: 2, data });
  const view = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);

  assert.equal(String.fromCharCode(bmp[0], bmp[1]), "BM", "magic bytes");
  assert.equal(view.getUint32(2, true), bmp.length, "file-size field matches actual length");
  assert.equal(view.getUint32(10, true), 54, "pixel data offset");
  assert.equal(view.getUint32(14, true), 40, "BITMAPINFOHEADER size");
  assert.equal(view.getInt32(18, true), 2, "width");
  assert.equal(view.getInt32(22, true), 2, "positive height = bottom-up");
  assert.equal(view.getUint16(26, true), 1, "planes");
  assert.equal(view.getUint16(28, true), 24, "bits per pixel");
  assert.equal(view.getUint32(30, true), 0, "no compression");
  // Row = 2px × 3 bytes = 6, padded to 8; image = 8 × 2 = 16; total 54 + 16.
  assert.equal(view.getUint32(34, true), 16, "image size includes row padding");
  assert.equal(bmp.length, 70);
});

test("encodeBMP stores rows bottom-up in BGR order", () => {
  const data = new Uint8ClampedArray([
    255, 0, 0, 255, 0, 255, 0, 255, // top: red, green
    0, 0, 255, 255, 255, 255, 255, 255, // bottom: blue, white
  ]);
  const bmp = encodeBMP({ width: 2, height: 2, data });
  // First stored row is the image's bottom row: blue then white, as BGR.
  assert.deepEqual([...bmp.slice(54, 60)], [255, 0, 0, 255, 255, 255]);
  assert.deepEqual([...bmp.slice(60, 62)], [0, 0], "row padding is zeroed");
  // Second stored row is the top row: red then green, as BGR.
  assert.deepEqual([...bmp.slice(62, 68)], [0, 0, 255, 0, 255, 0]);
  assert.deepEqual([...bmp.slice(68, 70)], [0, 0], "row padding is zeroed");
});

test("encodeBMP pads odd-width rows to a multiple of 4 bytes", () => {
  // 3×1: 9 bytes of pixels + 3 bytes padding = 12-byte row.
  const data = new Uint8ClampedArray([
    10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255,
  ]);
  const bmp = encodeBMP({ width: 3, height: 1, data });
  assert.equal(bmp.length, 54 + 12);
  assert.deepEqual([...bmp.slice(54, 63)], [30, 20, 10, 60, 50, 40, 90, 80, 70]);
  assert.deepEqual([...bmp.slice(63, 66)], [0, 0, 0]);

  // 1×1: 3 bytes + 1 padding. 4×1: 12 bytes, no padding. 5×1: 15 + 1.
  const px = new Uint8ClampedArray(5 * 4).fill(128);
  assert.equal(encodeBMP({ width: 1, height: 1, data: px }).length, 54 + 4);
  assert.equal(encodeBMP({ width: 4, height: 1, data: px }).length, 54 + 12);
  assert.equal(encodeBMP({ width: 5, height: 1, data: px }).length, 54 + 16);
});

test("encodeBMP validates its inputs", () => {
  const px = new Uint8ClampedArray(16);
  assert.throws(() => encodeBMP({ width: 0, height: 1, data: px }), RangeError);
  assert.throws(() => encodeBMP({ width: 1.5, height: 1, data: px }), RangeError);
  assert.throws(() => encodeBMP({ width: 2, height: -1, data: px }), RangeError);
  assert.throws(() => encodeBMP({ width: 2, height: 2, data: null }), TypeError);
  assert.throws(() => encodeBMP({ width: 4, height: 4, data: px }), RangeError);
  assert.throws(() => encodeBMP(), RangeError);
});

/* ------------------------------- ICO ---------------------------------- */

const FAKE_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

test("encodeICO writes ICONDIR + ICONDIRENTRY and embeds the PNG intact", () => {
  const ico = encodeICO(FAKE_PNG, 32, 48);
  const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);

  assert.equal(view.getUint16(0, true), 0, "reserved");
  assert.equal(view.getUint16(2, true), 1, "type = icon");
  assert.equal(view.getUint16(4, true), 1, "image count");
  assert.equal(ico[6], 32, "width byte");
  assert.equal(ico[7], 48, "height byte");
  assert.equal(ico[8], 0, "colour count");
  assert.equal(ico[9], 0, "reserved byte");
  assert.equal(view.getUint16(10, true), 1, "planes");
  assert.equal(view.getUint16(12, true), 32, "bit count");
  assert.equal(view.getUint32(14, true), FAKE_PNG.length, "bytes in resource");
  assert.equal(view.getUint32(18, true), 22, "image offset");
  assert.equal(ico.length, 22 + FAKE_PNG.length);
  assert.deepEqual([...ico.slice(22)], [...FAKE_PNG], "PNG bytes embedded unchanged");
});

test("encodeICO encodes 256 as the byte 0", () => {
  const ico = encodeICO(FAKE_PNG, 256, 256);
  assert.equal(ico[6], 0);
  assert.equal(ico[7], 0);
  const mixed = encodeICO(FAKE_PNG, 256, 16);
  assert.equal(mixed[6], 0);
  assert.equal(mixed[7], 16);
});

test("encodeICO validates its inputs", () => {
  assert.throws(() => encodeICO(FAKE_PNG, 0, 32), RangeError);
  assert.throws(() => encodeICO(FAKE_PNG, 257, 32), RangeError);
  assert.throws(() => encodeICO(FAKE_PNG, 32, 12.5), RangeError);
  assert.throws(() => encodeICO(new Uint8Array(0), 32, 32), TypeError);
  assert.throws(() => encodeICO(null, 32, 32), TypeError);
});

/* --------------------------- luminance/ramps --------------------------- */

test("luminance follows Rec. 709", () => {
  assert.equal(luminance(0, 0, 0), 0);
  assert.ok(Math.abs(luminance(255, 255, 255) - 255) < 1e-9);
  assert.ok(Math.abs(luminance(255, 0, 0) - 0.2126 * 255) < 1e-9);
  assert.ok(Math.abs(luminance(0, 255, 0) - 0.7152 * 255) < 1e-9);
  assert.ok(Math.abs(luminance(0, 0, 255) - 0.0722 * 255) < 1e-9);
});

test("charForLuminance maps bright to dense, dark to light, and reverses", () => {
  const ramp = RAMPS.standard; // "@%#*+=-:. "
  assert.equal(charForLuminance(255, ramp), "@", "white = densest char at ramp start");
  assert.equal(charForLuminance(0, ramp), " ", "black = lightest char at ramp end");
  assert.equal(charForLuminance(255, ramp, true), " ", "reversed: white = lightest");
  assert.equal(charForLuminance(0, ramp, true), "@", "reversed: black = densest");
  // Ramp keys work too, and out-of-range luminance is clamped.
  assert.equal(charForLuminance(255, "blocks"), "█");
  assert.equal(charForLuminance(999, ramp), "@");
  assert.equal(charForLuminance(-50, ramp), " ");
  // Mid-grey lands in the middle of the ramp, not at an extreme.
  const mid = charForLuminance(127.5, ramp);
  assert.ok(ramp.indexOf(mid) > 0 && ramp.indexOf(mid) < ramp.length - 1);
});

test("RAMPS keeps the seven established ramps", () => {
  assert.deepEqual(Object.keys(RAMPS).sort(), ["binary", "blocks", "dots", "matrix", "minimal", "standard", "ultra"]);
  for (const ramp of Object.values(RAMPS)) assert.ok(ramp.length >= 3);
});

test("clamp bounds values", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
});

/* ------------------------------ settings ------------------------------- */

test("settings encode/decode round-trips a full state", () => {
  const state = {
    ...DEFAULT_SETTINGS,
    rampKey: "matrix",
    customChars: RAMPS.matrix,
    cols: 180,
    fontSize: 10,
    brightness: 1.4,
    contrast: 0.9,
    saturation: 0.5,
    colorMode: "matrix",
    customFg: "#22ff88",
    bgColor: "#020804",
    transparentBg: true,
    invert: true,
    reverseRamp: true,
    crtScanlines: true,
    neonGlow: true,
    viewMode: "split",
    exportScale: 3,
    rotation: 90,
    flipX: true,
    flipY: false,
  };
  assert.deepEqual(decodeSettings(encodeSettings(state)), state);
  // Also accepts a leading "?", a full URL, and URLSearchParams.
  const encoded = encodeSettings(state);
  assert.deepEqual(decodeSettings(`?${encoded}`), state);
  assert.deepEqual(decodeSettings(`https://asciiverse-ai.vercel.app/?${encoded}#studio`), state);
  assert.deepEqual(decodeSettings(new URLSearchParams(encoded)), state);
});

test("decodeSettings sanitises junk instead of trusting it", () => {
  const decoded = decodeSettings(
    "c=99999&f=-3&b=banana&cm=rainbow&r=nope&v=sideways&bg=red&fg=%23GGGGGG" +
      "&inv=maybe&glow=1&rot=45&es=99&unknown=1&s=7"
  );
  assert.equal(decoded.cols, 240, "out-of-range cols clamped to the control max");
  assert.equal(decoded.fontSize, 6, "out-of-range font size clamped to the control min");
  assert.equal(decoded.saturation, 2.5, "saturation clamped");
  assert.equal(decoded.exportScale, 3, "export scale clamped");
  assert.equal(decoded.neonGlow, true, "valid boolean kept");
  assert.ok(!("brightness" in decoded), "non-numeric brightness dropped");
  assert.ok(!("colorMode" in decoded), "bad colour-mode enum dropped");
  assert.ok(!("rampKey" in decoded), "bad ramp enum dropped");
  assert.ok(!("viewMode" in decoded), "bad view enum dropped");
  assert.ok(!("bgColor" in decoded), "non-hex colour dropped");
  assert.ok(!("customFg" in decoded), "invalid hex colour dropped");
  assert.ok(!("invert" in decoded), "non-boolean dropped");
  assert.ok(!("rotation" in decoded), "non-right-angle rotation dropped");
  assert.ok(!("unknown" in decoded), "unknown keys ignored");
});

test("decodeSettings normalises rotation and accepts long key names", () => {
  assert.equal(decodeSettings("rot=360").rotation, 0);
  assert.equal(decodeSettings("rot=-90").rotation, 270);
  assert.deepEqual(decodeSettings("cols=100&colorMode=amber&flipX=true"), {
    cols: 100,
    colorMode: "amber",
    flipX: true,
  });
  assert.deepEqual(decodeSettings(""), {});
  assert.deepEqual(decodeSettings(null), {});
  assert.deepEqual(decodeSettings(undefined), {});
});

test("encodeSettings only encodes sanitised, known keys", () => {
  const encoded = encodeSettings({ cols: 100, colorMode: "bogus", hacker: "x", invert: true });
  const decoded = decodeSettings(encoded);
  assert.deepEqual(decoded, { cols: 100, invert: true });
});

test("PRESETS are at least six curated, valid looks", () => {
  assert.ok(PRESETS.length >= 6);
  const ids = new Set();
  for (const preset of PRESETS) {
    assert.ok(preset.id && preset.name && preset.description, `preset ${preset.id} is labelled`);
    assert.ok(!ids.has(preset.id), `preset id ${preset.id} is unique`);
    ids.add(preset.id);
    // Every preset setting must survive sanitisation unchanged (i.e. be valid).
    assert.deepEqual(decodeSettings(encodeSettings(preset.settings)), preset.settings);
    if (preset.settings.rampKey && preset.settings.rampKey !== "custom") {
      assert.equal(preset.settings.customChars, RAMPS[preset.settings.rampKey]);
    }
  }
});
