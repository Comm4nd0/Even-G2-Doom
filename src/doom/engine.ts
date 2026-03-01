/**
 * WASM Doom engine loader and interface.
 *
 * Loads the Emscripten-compiled doomgeneric WASM module and provides
 * a clean TypeScript API for the rest of the app to interact with the
 * Doom engine (push keys, read framebuffer, tick the game loop).
 */

export interface DoomEngine {
  /** Start the Doom main loop. Call once after init. */
  start(): void;

  /** Push a key event into Doom's input queue. */
  pushKey(pressed: boolean, doomKeyCode: number): void;

  /** Update the engine tick counter (call from requestAnimationFrame). */
  setTicks(ms: number): void;

  /**
   * Read the current framebuffer as an RGBA Uint8Array.
   * Returns a view into WASM memory — copy if you need to keep it.
   */
  getFrameBuffer(): { data: Uint8Array; width: number; height: number };
}

/** Callback invoked each time Doom draws a frame. */
export type OnFrameCallback = (
  rgba: Uint8Array,
  width: number,
  height: number
) => void;

/**
 * Load and initialize the Doom WASM engine.
 *
 * @param wasmUrl - URL to the Emscripten-generated doom.js loader
 * @param onFrame - called every time the engine renders a frame
 */
export async function loadDoomEngine(
  wasmUrl: string,
  onFrame: OnFrameCallback
): Promise<DoomEngine> {
  // Dynamically import the Emscripten module loader
  const script = document.createElement("script");
  script.src = wasmUrl;
  document.head.appendChild(script);

  await new Promise<void>((resolve, reject) => {
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${wasmUrl}`));
  });

  // DoomModule is the Emscripten factory function (MODULARIZE=1)
  const DoomModule = (window as any).DoomModule;
  if (!DoomModule) {
    throw new Error("DoomModule not found on window after script load");
  }

  const module = await DoomModule({
    // Provide JS implementations of the C extern functions
    js_draw_frame: (bufferPtr: number, width: number, height: number) => {
      const byteLength = width * height * 4;
      const rgba = new Uint8Array(module.HEAPU8.buffer, bufferPtr, byteLength);
      onFrame(rgba, width, height);
    },
    js_sleep: (_ms: number) => {
      // No-op in async browser environment — Doom's sleep is handled
      // by requestAnimationFrame pacing in our game loop.
    },
    js_get_ticks_ms: () => {
      return performance.now() | 0;
    },
  });

  const pushKey = module.cwrap("wasm_push_key", null, ["number", "number"]);
  const setTicks = module.cwrap("wasm_set_ticks", null, ["number"]);
  const getScreenBuffer = module.cwrap("wasm_get_screen_buffer", "number", []);
  const getScreenWidth = module.cwrap("wasm_get_screen_width", "number", []);
  const getScreenHeight = module.cwrap("wasm_get_screen_height", "number", []);

  return {
    start() {
      module._main();
    },

    pushKey(pressed: boolean, doomKeyCode: number) {
      pushKey(pressed ? 1 : 0, doomKeyCode);
    },

    setTicks(ms: number) {
      setTicks(ms | 0);
    },

    getFrameBuffer() {
      const ptr = getScreenBuffer();
      const width = getScreenWidth();
      const height = getScreenHeight();
      const byteLength = width * height * 4;
      return {
        data: new Uint8Array(module.HEAPU8.buffer, ptr, byteLength),
        width,
        height,
      };
    },
  };
}

/**
 * Doom key codes (matching doomkeys.h from doomgeneric).
 */
export const DOOM_KEYS = {
  KEY_RIGHTARROW: 0xae,
  KEY_LEFTARROW: 0xac,
  KEY_UPARROW: 0xad,
  KEY_DOWNARROW: 0xaf,
  KEY_FIRE: 0xa1, // KEY_RCTRL
  KEY_USE: 0x20, // spacebar
  KEY_ENTER: 13,
  KEY_ESCAPE: 27,
  KEY_TAB: 9,
  KEY_RSHIFT: 0xa0,
  KEY_RALT: 0xa2,
  KEY_RCTRL: 0xa1,
  KEY_PAUSE: 0xff,
} as const;
