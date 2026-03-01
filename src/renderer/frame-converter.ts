/**
 * Frame converter: transforms Doom's 320x200 RGBA framebuffer into
 * a 1-bit BMP image suitable for the Even G2 glasses display.
 *
 * G2 display: 640x350 pixels, green micro-LED
 * BLE image protocol: 1-bit, 576x136 pixel BMP
 *
 * Pipeline:
 *   1. Scale 320x200 → 576x136 (bilinear)
 *   2. Convert RGBA → greyscale
 *   3. Dither to 1-bit
 *   4. Pack into 1-bit BMP format
 */

import {
  rgbaToGreyscale,
  floydSteinbergDither,
  bayerDither,
} from "./dither.js";

/** Target dimensions matching the G2 BLE image protocol */
export const TARGET_WIDTH = 576;
export const TARGET_HEIGHT = 136;

export type DitherMode = "floyd-steinberg" | "bayer" | "threshold";

/**
 * Bilinear downscale an RGBA buffer to target dimensions.
 * Returns a new RGBA Uint8Array at the target size.
 */
function bilinearScale(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Uint8Array {
  const dst = new Uint8Array(dstW * dstH * 4);
  const xRatio = srcW / dstW;
  const yRatio = srcH / dstH;

  for (let dy = 0; dy < dstH; dy++) {
    const sy = dy * yRatio;
    const sy0 = Math.floor(sy);
    const sy1 = Math.min(sy0 + 1, srcH - 1);
    const fy = sy - sy0;

    for (let dx = 0; dx < dstW; dx++) {
      const sx = dx * xRatio;
      const sx0 = Math.floor(sx);
      const sx1 = Math.min(sx0 + 1, srcW - 1);
      const fx = sx - sx0;

      const dstIdx = (dy * dstW + dx) * 4;

      for (let c = 0; c < 4; c++) {
        const v00 = src[(sy0 * srcW + sx0) * 4 + c];
        const v10 = src[(sy0 * srcW + sx1) * 4 + c];
        const v01 = src[(sy1 * srcW + sx0) * 4 + c];
        const v11 = src[(sy1 * srcW + sx1) * 4 + c];

        dst[dstIdx + c] =
          v00 * (1 - fx) * (1 - fy) +
          v10 * fx * (1 - fy) +
          v01 * (1 - fx) * fy +
          v11 * fx * fy;
      }
    }
  }

  return dst;
}

/**
 * Pack a 1-bit pixel array into a BMP file byte array.
 * Produces a standard Windows BMP with 1-bit color depth.
 *
 * In 1-bit BMP, each row is padded to a 4-byte boundary.
 * Color table: index 0 = black (pixel off), index 1 = white (pixel on).
 */
function packBmp1Bit(
  pixels: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const rowBytes = Math.ceil(width / 8);
  const paddedRowBytes = Math.ceil(rowBytes / 4) * 4;
  const pixelDataSize = paddedRowBytes * height;

  // BMP file header (14) + DIB header (40) + color table (8) + pixel data
  const headerSize = 14 + 40 + 8;
  const fileSize = headerSize + pixelDataSize;
  const bmp = new Uint8Array(fileSize);
  const view = new DataView(bmp.buffer);

  // BMP file header
  bmp[0] = 0x42; // 'B'
  bmp[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true); // file size
  view.setUint32(10, headerSize, true); // pixel data offset

  // DIB header (BITMAPINFOHEADER)
  view.setUint32(14, 40, true); // header size
  view.setInt32(18, width, true); // width
  view.setInt32(22, -height, true); // height (negative = top-down)
  view.setUint16(26, 1, true); // color planes
  view.setUint16(28, 1, true); // bits per pixel
  view.setUint32(30, 0, true); // compression (none)
  view.setUint32(34, pixelDataSize, true); // image size

  // Color table: 2 entries (black and white)
  // Entry 0: black (display off)
  bmp[54] = 0x00;
  bmp[55] = 0x00;
  bmp[56] = 0x00;
  bmp[57] = 0x00;
  // Entry 1: white (display on — will show as green on G2)
  bmp[58] = 0xff;
  bmp[59] = 0xff;
  bmp[60] = 0xff;
  bmp[61] = 0x00;

  // Pack pixel data: 8 pixels per byte, MSB first
  const dataOffset = headerSize;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[y * width + x] > 0) {
        const byteIdx = dataOffset + y * paddedRowBytes + Math.floor(x / 8);
        const bitIdx = 7 - (x % 8);
        bmp[byteIdx] |= 1 << bitIdx;
      }
    }
  }

  return bmp;
}

/**
 * Convert a Doom RGBA frame into a 1-bit BMP ready for BLE transmission.
 */
export function convertFrame(
  rgba: Uint8Array,
  srcWidth: number,
  srcHeight: number,
  ditherMode: DitherMode = "bayer"
): Uint8Array {
  // 1. Scale to G2 BLE target resolution
  const scaled = bilinearScale(
    rgba,
    srcWidth,
    srcHeight,
    TARGET_WIDTH,
    TARGET_HEIGHT
  );

  // 2. Convert to greyscale
  const grey = rgbaToGreyscale(scaled, TARGET_WIDTH, TARGET_HEIGHT);

  // 3. Dither to 1-bit
  let mono: Uint8Array;
  switch (ditherMode) {
    case "floyd-steinberg":
      mono = floydSteinbergDither(grey, TARGET_WIDTH, TARGET_HEIGHT);
      break;
    case "bayer":
      mono = bayerDither(grey, TARGET_WIDTH, TARGET_HEIGHT);
      break;
    default:
      mono = bayerDither(grey, TARGET_WIDTH, TARGET_HEIGHT);
  }

  // 4. Pack into BMP
  return packBmp1Bit(mono, TARGET_WIDTH, TARGET_HEIGHT);
}
