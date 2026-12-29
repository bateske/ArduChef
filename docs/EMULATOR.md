# ArduChef on the virtual Arduboy

Open the Arduboy panel to try the 512 KiB FX edition. The buttons drive the original sketch. The virtual Arduboy has 32 personal recipe slots, separate from your browser cookbook and any physical console. Closing the panel pauses emulation, including its countdown. Keep the panel visible and the tab active when testing the timer.

Open any Discover dish, tap the paper plane and choose **Open in emulator**. The emulator starts a fresh session and uses the firmware controls to turn to that recipe. This resets the emulated timer and abandons unsaved edits. The website timer runs separately.

The virtual saves stay in the current browser under `ArduChef.emulator.512KiB.v1`. If the browser blocks storage, changes last for the visit. Keep an exported cookbook for recipes you want to take elsewhere. Moving between the hosted and standalone versions can change which saves are available.

## How it works

[Ardens](https://github.com/tiberiusbrown/Ardens) by Peter Brown emulates the ATmega32U4, OLED, speaker and SPI flash. The [headless bridge](../tools/emulator/player.cpp) runs the ordinary release program directly from address zero. It reproduces the chip select pin state left by the bootloader on FX-C and Mini, or the original FX when `fxC: false` is supplied. It presents complete frames from the emulated OLED memory and feeds its 50 kHz speaker samples to Web Audio when enabled.

The [browser adapter](../web/emulator.js) uses the same recipe-transfer interface as a connected device. It reads and writes the virtual save sectors directly, including the alternating sectors, generations and record checksums in [storage.h](../src/storage.h). Browser writes appear on the running device without a reset. Edits made on the virtual console are read back from emulated flash. A physical USB connection is unnecessary.

The [hosted assets](../web/vendor/emulator) include the WebAssembly core and a private game file consisting of a padded sketch and a compressed cookbook. Keep this file with the website. Use the installer or the release packages for a real device. The offline build embeds both resources. The virtual console needs WebAssembly and a 2D canvas.

## Rebuilding and checking

Run commands from the repository root. Publishing the checked-in website requires no C++ build. After updating the 512 KiB firmware, `node tools/emulator-build.mjs` refreshes the game file. The full offline build does this automatically.

- `node --test tests/emulator.test.mjs` checks installer parity, storage and recipe transfer, then plays through the real firmware on both wiring profiles. It matches each distinct intro image, changes a slot on the live console, enters a recipe with the on-screen keyboard, resets and reads it back.
- `node tools/emulator/browser.mjs` checks the module and the standalone path using Playwright and Chromium. Set `CHROMIUM` to the executable if needed. It uses an isolated mock website, a local HTML file and no hardware.
- `node tools/emulator/compile.mjs` rebuilds the optional WebAssembly core with an activated Emscripten SDK. The checked-in build used Emscripten 6.0.4. Windows users may set `EMSDK` to the SDK root. Build caches go under `build/emscripten-cache`.

The [included Ardens core source](../tools/emulator/ardens) comes from the local AllArduboyGames Ardens source snapshot. The build omits the desktop UI, bootloader, file loader and debugger. The [license notices](../web/vendor/emulator/LICENSE.txt) include Ardens, Emscripten, musl and LLVM. [Recipe attribution](SOURCES.md) applies to the virtual cookbook.
