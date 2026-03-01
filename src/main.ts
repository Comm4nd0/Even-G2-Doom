/**
 * Even G2 Doom — Main entry point.
 *
 * Boots up the Doom WASM engine, connects to the G2 glasses via
 * Even Hub SDK, and runs the game loop that:
 *   1. Ticks the Doom engine
 *   2. Converts each frame to 1-bit dithered BMP
 *   3. Sends it to the glasses over BLE
 *   4. Shows a debug preview on the phone screen
 */

import { loadDoomEngine, type DoomEngine, type OnFrameCallback } from "./doom/engine.js";
import { bindKeyboardInput, bindTouchInput, bindRingInput } from "./doom/input.js";
import {
  convertFrame,
  TARGET_WIDTH,
  TARGET_HEIGHT,
  type DitherMode,
} from "./renderer/frame-converter.js";
import { rgbaToGreyscale, bayerDither } from "./renderer/dither.js";
import { BleDisplay } from "./transport/ble-display.js";
import { DebugCanvas } from "./ui/debug-canvas.js";

/* ---- Configuration ---- */

const CONFIG = {
  /** URL to the Emscripten-generated doom.js loader */
  wasmLoaderUrl: "/wasm/build/doom.js",
  /** Target FPS for the game loop (actual FPS will be limited by BLE throughput) */
  targetFps: 10,
  /** Dithering algorithm to use */
  ditherMode: "bayer" as DitherMode,
  /** Show debug preview on phone screen */
  showDebug: true,
};

/* ---- App state ---- */

let engine: DoomEngine | null = null;
let bleDisplay: BleDisplay | null = null;
let debugCanvas: DebugCanvas | null = null;
let running = false;
let evenSdk: any = null;

/* ---- Frame handling ---- */

/** Last frame's dithered mono pixels (for debug display) */
let lastMonoFrame: Uint8Array | null = null;

/**
 * Called by the Doom engine each time it renders a frame.
 * Converts the RGBA output and sends it to the glasses.
 */
const onFrame: OnFrameCallback = (rgba, width, height) => {
  // Convert to 1-bit BMP for the glasses
  const bmp = convertFrame(rgba, width, height, CONFIG.ditherMode);

  // Send to glasses (non-blocking — drops frame if BLE is busy)
  if (bleDisplay) {
    bleDisplay.sendFrameViaSdk(bmp);
  }

  // Update debug preview on phone
  if (debugCanvas && CONFIG.showDebug) {
    // Recompute the mono pixels for the green debug view
    // (We could cache this from convertFrame, but it's cheap enough)
    const scaled = quickScale(rgba, width, height, TARGET_WIDTH, TARGET_HEIGHT);
    const grey = rgbaToGreyscale(scaled, TARGET_WIDTH, TARGET_HEIGHT);
    lastMonoFrame = bayerDither(grey, TARGET_WIDTH, TARGET_HEIGHT);
    debugCanvas.drawMonoFrame(lastMonoFrame, TARGET_WIDTH, TARGET_HEIGHT);
  }
};

/**
 * Quick nearest-neighbor scale for the debug preview.
 */
function quickScale(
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
    const sy = Math.floor(dy * yRatio);
    for (let dx = 0; dx < dstW; dx++) {
      const sx = Math.floor(dx * xRatio);
      const srcIdx = (sy * srcW + sx) * 4;
      const dstIdx = (dy * dstW + dx) * 4;
      dst[dstIdx] = src[srcIdx];
      dst[dstIdx + 1] = src[srcIdx + 1];
      dst[dstIdx + 2] = src[srcIdx + 2];
      dst[dstIdx + 3] = src[srcIdx + 3];
    }
  }
  return dst;
}

/* ---- Game loop ---- */

function gameLoop(): void {
  if (!running || !engine) return;

  engine.setTicks(performance.now() | 0);

  // Update stats display
  if (debugCanvas && bleDisplay) {
    const stats = bleDisplay.getStats();
    debugCanvas.updateStats({
      ...stats,
      bleConnected: !!evenSdk,
    });
  }

  setTimeout(gameLoop, 1000 / CONFIG.targetFps);
}

/* ---- Initialization ---- */

async function init(): Promise<void> {
  const app = document.getElementById("app");
  if (!app) throw new Error("Missing #app element");

  // Status display
  const status = document.createElement("div");
  status.id = "status";
  status.style.cssText =
    "color: #0f0; font-family: monospace; padding: 8px; text-align: center;";
  status.textContent = "Initializing...";
  app.appendChild(status);

  // Debug preview container
  const previewContainer = document.createElement("div");
  previewContainer.id = "preview";
  previewContainer.style.cssText =
    "display: flex; flex-direction: column; align-items: center; padding: 8px;";
  app.appendChild(previewContainer);

  // Touch control container (full-screen overlay)
  const touchContainer = document.createElement("div");
  touchContainer.id = "controls";
  touchContainer.style.cssText = `
    position: fixed; top: 0; left: 0; right: 0; bottom: 0;
    pointer-events: all; z-index: 10;
  `;
  app.appendChild(touchContainer);

  debugCanvas = new DebugCanvas(previewContainer);

  // Try to initialize Even Hub SDK
  status.textContent = "Connecting to Even Hub SDK...";
  try {
    const evenModule = await import("@evenrealities/even_hub_sdk");
    evenSdk = evenModule.default || evenModule;
    status.textContent = "Even SDK loaded. Connecting to glasses...";
  } catch {
    status.textContent = "Even SDK not available — running in debug mode";
    console.warn(
      "[G2Doom] Even Hub SDK not found. Running in desktop debug mode."
    );
  }

  if (evenSdk) {
    bleDisplay = new BleDisplay(evenSdk);
  }

  // Load Doom engine
  status.textContent = "Loading Doom engine...";
  try {
    engine = await loadDoomEngine(CONFIG.wasmLoaderUrl, onFrame);
    status.textContent = "Doom loaded. Starting...";
  } catch (err) {
    status.textContent = `Failed to load Doom: ${err}`;
    console.error("[G2Doom] Engine load failed:", err);
    return;
  }

  // Bind inputs
  bindKeyboardInput(engine);
  bindTouchInput(engine, touchContainer);
  if (evenSdk) {
    bindRingInput(engine, evenSdk);
  }

  // Start
  running = true;
  engine.start();
  gameLoop();

  status.textContent = "DOOM is running.";
}

// Boot
init().catch((err) => {
  console.error("[G2Doom] Fatal:", err);
  const status = document.getElementById("status");
  if (status) status.textContent = `Fatal error: ${err}`;
});
