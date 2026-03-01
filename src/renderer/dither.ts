/**
 * Dithering algorithms for converting Doom's RGBA framebuffer to
 * 1-bit monochrome suitable for the Even G2's green micro-LED display.
 *
 * The G2 display supports 4-bit greyscale (16 shades), but the BLE
 * image protocol currently only supports 1-bit BMP. Floyd-Steinberg
 * dithering produces good results at 1-bit depth for game graphics.
 */

/**
 * Convert an RGBA framebuffer to greyscale luminance values.
 * Uses perceptual luminance weights (ITU-R BT.709).
 */
export function rgbaToGreyscale(
  rgba: Uint8Array,
  width: number,
  height: number
): Float32Array {
  const grey = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    grey[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return grey;
}

/**
 * Apply Floyd-Steinberg dithering to a greyscale image, producing
 * a 1-bit output (0 or 255 per pixel).
 *
 * Modifies `grey` in place and returns a Uint8Array of 0/255 values.
 */
export function floydSteinbergDither(
  grey: Float32Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const oldVal = grey[idx];
      const newVal = oldVal >= 128 ? 255 : 0;
      out[idx] = newVal;

      const err = oldVal - newVal;

      // Distribute error to neighboring pixels
      if (x + 1 < width) {
        grey[idx + 1] += err * (7 / 16);
      }
      if (y + 1 < height) {
        if (x > 0) {
          grey[(y + 1) * width + (x - 1)] += err * (3 / 16);
        }
        grey[(y + 1) * width + x] += err * (5 / 16);
        if (x + 1 < width) {
          grey[(y + 1) * width + (x + 1)] += err * (1 / 16);
        }
      }
    }
  }

  return out;
}

/**
 * Simple threshold dithering (faster, lower quality).
 * Useful if Floyd-Steinberg is too slow at target frame rates.
 */
export function thresholdDither(
  grey: Float32Array,
  width: number,
  height: number,
  threshold: number = 128
): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    out[i] = grey[i] >= threshold ? 255 : 0;
  }
  return out;
}

/**
 * Ordered (Bayer) 4x4 dithering — good balance of speed and quality.
 */
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function bayerDither(
  grey: Float32Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const threshold = ((BAYER_4X4[y % 4][x % 4] + 0.5) / 16) * 255;
      out[idx] = grey[idx] >= threshold ? 255 : 0;
    }
  }
  return out;
}

/**
 * Convert a greyscale image to 4-bit greyscale (16 shades).
 * For future use when the G2 SDK supports 4-bit image transfer.
 */
export function quantize4bit(
  grey: Float32Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    // Map 0-255 to 0-15, then back to 0-255 for display
    out[i] = (Math.round((grey[i] / 255) * 15) / 15) * 255;
  }
  return out;
}
