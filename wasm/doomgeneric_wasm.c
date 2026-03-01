/**
 * doomgeneric platform implementation for WebAssembly.
 *
 * This file implements the platform-specific functions that doomgeneric
 * expects. It bridges the C Doom engine with the JavaScript runtime
 * running in the Even App's WebView.
 *
 * Build with Emscripten: emcc targeting WASM with exported functions.
 */

#include <stdint.h>
#include <string.h>

/* ---- doomgeneric interface (must match doomgeneric.h) ---- */

#define DOOMGENERIC_RESX 320
#define DOOMGENERIC_RESY 200

/* Framebuffer: RGBA, written by Doom's renderer each frame */
uint32_t DG_ScreenBuffer[DOOMGENERIC_RESX * DOOMGENERIC_RESY];

/* Key queue — JS pushes key events here, Doom pops them */
#define KEY_QUEUE_SIZE 128

typedef struct {
    int pressed; /* 1 = pressed, 0 = released */
    int key;     /* Doom key code */
} KeyEvent;

static KeyEvent key_queue[KEY_QUEUE_SIZE];
static int key_queue_head = 0;
static int key_queue_tail = 0;

static uint32_t ticks_ms = 0;

/* ---- Functions imported from JavaScript (provided by Emscripten glue) ---- */

extern void js_draw_frame(uint32_t *buffer, int width, int height);
extern void js_sleep(int ms);
extern uint32_t js_get_ticks_ms(void);

/* ---- Functions exported to JavaScript ---- */

/**
 * Push a key event from JS into the Doom key queue.
 * Called by the TypeScript input handler.
 */
__attribute__((used))
void wasm_push_key(int pressed, int doom_key) {
    int next = (key_queue_head + 1) % KEY_QUEUE_SIZE;
    if (next == key_queue_tail) return; /* queue full, drop event */

    key_queue[key_queue_head].pressed = pressed;
    key_queue[key_queue_head].key = doom_key;
    key_queue_head = next;
}

/**
 * Set the current tick count (called from JS requestAnimationFrame).
 */
__attribute__((used))
void wasm_set_ticks(uint32_t ms) {
    ticks_ms = ms;
}

/**
 * Return a pointer to the screen buffer so JS can read it directly.
 */
__attribute__((used))
uint32_t *wasm_get_screen_buffer(void) {
    return DG_ScreenBuffer;
}

/**
 * Return the screen width.
 */
__attribute__((used))
int wasm_get_screen_width(void) {
    return DOOMGENERIC_RESX;
}

/**
 * Return the screen height.
 */
__attribute__((used))
int wasm_get_screen_height(void) {
    return DOOMGENERIC_RESY;
}

/* ---- doomgeneric platform callbacks ---- */

void DG_Init(void) {
    memset(DG_ScreenBuffer, 0, sizeof(DG_ScreenBuffer));
}

void DG_DrawFrame(void) {
    js_draw_frame(DG_ScreenBuffer, DOOMGENERIC_RESX, DOOMGENERIC_RESY);
}

void DG_SleepMs(uint32_t ms) {
    js_sleep(ms);
}

uint32_t DG_GetTicksMs(void) {
    return ticks_ms;
}

int DG_GetKey(int *pressed, unsigned char *key) {
    if (key_queue_tail == key_queue_head) return 0; /* empty */

    *pressed = key_queue[key_queue_tail].pressed;
    *key = (unsigned char)key_queue[key_queue_tail].key;
    key_queue_tail = (key_queue_tail + 1) % KEY_QUEUE_SIZE;
    return 1;
}

void DG_SetWindowTitle(const char *title) {
    (void)title; /* no window on glasses */
}
