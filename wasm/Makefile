# Build doomgeneric as a WASM module using Emscripten.
#
# Prerequisites:
#   1. Install Emscripten SDK: https://emscripten.org/docs/getting_started/
#   2. Clone doomgeneric: git clone https://github.com/ozkl/doomgeneric.git
#   3. Set DOOMGENERIC_DIR below to point at your clone
#
# Usage:
#   make              — build doom.wasm + doom.js into build/
#   make clean        — remove build artifacts

DOOMGENERIC_DIR ?= ./doomgeneric

CC = emcc
BUILDDIR = build

# doomgeneric core sources (everything except platform-specific files)
DOOM_SRCS = $(filter-out $(DOOMGENERIC_DIR)/doomgeneric/doomgeneric_%.c, \
              $(wildcard $(DOOMGENERIC_DIR)/doomgeneric/*.c))

# Our WASM platform layer
PLATFORM_SRC = doomgeneric_wasm.c

ALL_SRCS = $(DOOM_SRCS) $(PLATFORM_SRC)

CFLAGS = \
	-I$(DOOMGENERIC_DIR)/doomgeneric \
	-O2 \
	-DNORMALUNIX \
	-DFEATURE_SOUND=0

LDFLAGS = \
	-s WASM=1 \
	-s EXPORTED_FUNCTIONS="[ \
		'_main', \
		'_wasm_push_key', \
		'_wasm_set_ticks', \
		'_wasm_get_screen_buffer', \
		'_wasm_get_screen_width', \
		'_wasm_get_screen_height', \
		'_malloc', \
		'_free' \
	]" \
	-s EXPORTED_RUNTIME_METHODS="['ccall','cwrap','HEAPU8','HEAPU32']" \
	-s ALLOW_MEMORY_GROWTH=1 \
	-s INITIAL_MEMORY=16777216 \
	-s TOTAL_STACK=4194304 \
	-s MODULARIZE=1 \
	-s EXPORT_NAME="DoomModule" \
	-s ENVIRONMENT="web" \
	--preload-file $(DOOMGENERIC_DIR)/doomgeneric/doom1.wad@/doom1.wad 2>/dev/null; true

.PHONY: all clean

all: $(BUILDDIR)/doom.js

$(BUILDDIR)/doom.js: $(ALL_SRCS) | $(BUILDDIR)
	$(CC) $(CFLAGS) $(LDFLAGS) -o $@ $(ALL_SRCS)

$(BUILDDIR):
	mkdir -p $(BUILDDIR)

clean:
	rm -rf $(BUILDDIR)
