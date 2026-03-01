/**
 * Debug canvas: renders a preview of what the G2 glasses display looks like
 * on the phone screen. Shows the dithered 1-bit green output alongside
 * the original Doom frame for comparison.
 *
 * Also renders the touch control overlay and performance stats.
 */

import { TARGET_WIDTH, TARGET_HEIGHT } from "../renderer/frame-converter.js";

export class DebugCanvas {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private statsEl: HTMLElement;

  constructor(container: HTMLElement) {
    // G2 preview canvas — shows what the glasses see
    this.canvas = document.createElement("canvas");
    this.canvas.width = TARGET_WIDTH;
    this.canvas.height = TARGET_HEIGHT;
    this.canvas.style.cssText = `
      width: 100%;
      max-width: ${TARGET_WIDTH}px;
      image-rendering: pixelated;
      background: #000;
      border: 1px solid #0f0;
      border-radius: 4px;
    `;
    container.appendChild(this.canvas);

    this.ctx = this.canvas.getContext("2d")!;

    // Stats overlay
    this.statsEl = document.createElement("div");
    this.statsEl.style.cssText = `
      font-family: monospace;
      font-size: 12px;
      color: #0f0;
      background: rgba(0,0,0,0.8);
      padding: 4px 8px;
      margin-top: 4px;
      border-radius: 4px;
    `;
    container.appendChild(this.statsEl);
  }

  /**
   * Draw the Doom framebuffer as it would appear on the G2 —
   * monochrome green on black.
   *
   * @param mono - 1-bit dithered pixel data (0 or 255 per pixel)
   * @param width - frame width
   * @param height - frame height
   */
  drawMonoFrame(mono: Uint8Array, width: number, height: number): void {
    const imageData = this.ctx.createImageData(width, height);
    const data = imageData.data;

    for (let i = 0; i < width * height; i++) {
      const on = mono[i] > 0;
      data[i * 4] = 0; // R
      data[i * 4 + 1] = on ? 255 : 0; // G — green micro-LED
      data[i * 4 + 2] = 0; // B
      data[i * 4 + 3] = 255; // A
    }

    this.ctx.putImageData(imageData, 0, 0);
  }

  /**
   * Draw a raw RGBA framebuffer (for previewing the unprocessed Doom output).
   */
  drawRgbaFrame(rgba: Uint8Array, width: number, height: number): void {
    const imageData = this.ctx.createImageData(width, height);
    imageData.data.set(rgba.subarray(0, width * height * 4));
    this.ctx.putImageData(imageData, 0, 0);
  }

  /**
   * Update the performance stats display.
   */
  updateStats(stats: {
    fps: number;
    avgTransmitMs: number;
    framesSent: number;
    framesDropped: number;
    bleConnected: boolean;
  }): void {
    this.statsEl.textContent = [
      `FPS: ${stats.fps}`,
      `TX: ${stats.avgTransmitMs.toFixed(1)}ms`,
      `Sent: ${stats.framesSent}`,
      `Drop: ${stats.framesDropped}`,
      `BLE: ${stats.bleConnected ? "ON" : "OFF"}`,
    ].join(" | ");
  }

  /**
   * Draw touch control zone overlays on a separate canvas.
   */
  drawTouchOverlay(
    overlayCanvas: HTMLCanvasElement,
    zones: { label: string; x: number; y: number; w: number; h: number }[]
  ): void {
    const ctx = overlayCanvas.getContext("2d")!;
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

    ctx.strokeStyle = "rgba(0, 255, 0, 0.4)";
    ctx.fillStyle = "rgba(0, 255, 0, 0.15)";
    ctx.lineWidth = 2;
    ctx.font = "14px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const zone of zones) {
      ctx.beginPath();
      ctx.roundRect(zone.x, zone.y, zone.w, zone.h, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "rgba(0, 255, 0, 0.8)";
      ctx.fillText(zone.label, zone.x + zone.w / 2, zone.y + zone.h / 2);
      ctx.fillStyle = "rgba(0, 255, 0, 0.15)";
    }
  }
}
