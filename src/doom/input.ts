/**
 * Input mapping for Doom on Even G2.
 *
 * Maps multiple input sources to Doom key events:
 *   - R1 ring gestures (via Even Hub SDK)
 *   - Phone touchscreen controls (virtual d-pad)
 *   - Phone gyroscope (optional look/move)
 *   - Keyboard (for development/debugging)
 */

import { DoomEngine, DOOM_KEYS } from "./engine.js";

/** Virtual D-pad zones for phone touchscreen */
interface TouchZone {
  label: string;
  doomKey: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Set up keyboard input for desktop debugging.
 * Maps arrow keys, Ctrl (fire), Space (use), Enter, Escape.
 */
export function bindKeyboardInput(engine: DoomEngine): () => void {
  const keyMap: Record<string, number> = {
    ArrowUp: DOOM_KEYS.KEY_UPARROW,
    ArrowDown: DOOM_KEYS.KEY_DOWNARROW,
    ArrowLeft: DOOM_KEYS.KEY_LEFTARROW,
    ArrowRight: DOOM_KEYS.KEY_RIGHTARROW,
    Control: DOOM_KEYS.KEY_FIRE,
    " ": DOOM_KEYS.KEY_USE,
    Enter: DOOM_KEYS.KEY_ENTER,
    Escape: DOOM_KEYS.KEY_ESCAPE,
    Tab: DOOM_KEYS.KEY_TAB,
    Shift: DOOM_KEYS.KEY_RSHIFT,
    Alt: DOOM_KEYS.KEY_RALT,
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const dk = keyMap[e.key];
    if (dk !== undefined) {
      e.preventDefault();
      engine.pushKey(true, dk);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    const dk = keyMap[e.key];
    if (dk !== undefined) {
      e.preventDefault();
      engine.pushKey(false, dk);
    }
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  return () => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
  };
}

/**
 * Set up touch-based virtual D-pad controls for the phone screen.
 * Returns a cleanup function and the zone definitions (for rendering the overlay).
 */
export function bindTouchInput(
  engine: DoomEngine,
  container: HTMLElement
): { cleanup: () => void; zones: TouchZone[] } {
  const w = container.clientWidth;
  const h = container.clientHeight;
  const pad = 20;

  // Left side: movement d-pad. Right side: action buttons.
  const zones: TouchZone[] = [
    // Movement
    { label: "\u25B2", doomKey: DOOM_KEYS.KEY_UPARROW, x: pad + 60, y: h - 200, w: 60, h: 60 },
    { label: "\u25BC", doomKey: DOOM_KEYS.KEY_DOWNARROW, x: pad + 60, y: h - 80, w: 60, h: 60 },
    { label: "\u25C0", doomKey: DOOM_KEYS.KEY_LEFTARROW, x: pad, y: h - 140, w: 60, h: 60 },
    { label: "\u25B6", doomKey: DOOM_KEYS.KEY_RIGHTARROW, x: pad + 120, y: h - 140, w: 60, h: 60 },
    // Actions
    { label: "FIRE", doomKey: DOOM_KEYS.KEY_FIRE, x: w - pad - 120, y: h - 140, w: 100, h: 60 },
    { label: "USE", doomKey: DOOM_KEYS.KEY_USE, x: w - pad - 120, y: h - 220, w: 100, h: 60 },
    { label: "ESC", doomKey: DOOM_KEYS.KEY_ESCAPE, x: w / 2 - 30, y: pad, w: 60, h: 40 },
    { label: "ENTER", doomKey: DOOM_KEYS.KEY_ENTER, x: w / 2 - 40, y: pad + 50, w: 80, h: 40 },
  ];

  const activeKeys = new Set<number>();

  function hitTest(cx: number, cy: number): TouchZone | undefined {
    return zones.find(
      (z) => cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h
    );
  }

  function handleTouches(e: TouchEvent) {
    e.preventDefault();
    const newActive = new Set<number>();

    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      const rect = container.getBoundingClientRect();
      const zone = hitTest(t.clientX - rect.left, t.clientY - rect.top);
      if (zone) newActive.add(zone.doomKey);
    }

    // Press newly active keys
    for (const k of newActive) {
      if (!activeKeys.has(k)) engine.pushKey(true, k);
    }
    // Release no-longer-active keys
    for (const k of activeKeys) {
      if (!newActive.has(k)) engine.pushKey(false, k);
    }

    activeKeys.clear();
    for (const k of newActive) activeKeys.add(k);
  }

  function handleTouchEnd(e: TouchEvent) {
    handleTouches(e);
    if (e.touches.length === 0) {
      for (const k of activeKeys) engine.pushKey(false, k);
      activeKeys.clear();
    }
  }

  container.addEventListener("touchstart", handleTouches, { passive: false });
  container.addEventListener("touchmove", handleTouches, { passive: false });
  container.addEventListener("touchend", handleTouchEnd, { passive: false });
  container.addEventListener("touchcancel", handleTouchEnd, { passive: false });

  const cleanup = () => {
    container.removeEventListener("touchstart", handleTouches);
    container.removeEventListener("touchmove", handleTouches);
    container.removeEventListener("touchend", handleTouchEnd);
    container.removeEventListener("touchcancel", handleTouchEnd);
  };

  return { cleanup, zones };
}

/**
 * Bind R1 ring events from Even Hub SDK to Doom controls.
 *
 * R1 ring typically provides:
 *   - Single tap → fire
 *   - Double tap → use/open
 *   - Swipe up/down → forward/back
 *   - Swipe left/right → turn left/right
 *   - Long press → menu (ESC)
 */
export function bindRingInput(
  engine: DoomEngine,
  evenSdk: any
): () => void {
  const HOLD_MS = 120; // how long to "hold" a key for tap gestures
  const timers: ReturnType<typeof setTimeout>[] = [];

  function tapKey(key: number) {
    engine.pushKey(true, key);
    const t = setTimeout(() => engine.pushKey(false, key), HOLD_MS);
    timers.push(t);
  }

  function onRingEvent(event: any) {
    switch (event.gesture) {
      case "tap":
        tapKey(DOOM_KEYS.KEY_FIRE);
        break;
      case "double_tap":
        tapKey(DOOM_KEYS.KEY_USE);
        break;
      case "swipe_up":
        tapKey(DOOM_KEYS.KEY_UPARROW);
        break;
      case "swipe_down":
        tapKey(DOOM_KEYS.KEY_DOWNARROW);
        break;
      case "swipe_left":
        tapKey(DOOM_KEYS.KEY_LEFTARROW);
        break;
      case "swipe_right":
        tapKey(DOOM_KEYS.KEY_RIGHTARROW);
        break;
      case "long_press":
        tapKey(DOOM_KEYS.KEY_ESCAPE);
        break;
    }
  }

  if (evenSdk?.ring?.on) {
    evenSdk.ring.on("gesture", onRingEvent);
  }

  return () => {
    timers.forEach(clearTimeout);
    if (evenSdk?.ring?.off) {
      evenSdk.ring.off("gesture", onRingEvent);
    }
  };
}
