# Device checks with Ardens

Run these tests from the ArduChef root after building. The smoke test uses the existing HEX, ELF and matching FX data and save files. It only writes to `build/smoke/` and never opens a serial port.

The default driver is `../CascadePathFX/CascadePathFX/build/ardens-test.exe`, the headless Ardens runner from that project's `tools/ardens.cpp`. Set `ARDENS_TEST` to the executable path if yours is elsewhere. Use a build of the runner with the `globals`, `ram`, `record`, `save` and `reset` commands.

```sh
# Classic plus both chip-select variants of the 512 KiB edition
node tools/smoke.mjs

# All editions, after a full build
node tools/intro-check.mjs Classic 512KiB 1MiB 8MiB 16MiB
node tools/smoke.mjs Classic 512KiB 1MiB 8MiB 16MiB
node tools/relocation.mjs
```

Each FX edition runs twice. The FX profile uses PD1 for flash selection. The Mini profile exercises the PE2 wiring shared with FX-C. The runner reserves two 4 KiB save sectors, so the test appends the preceding save sectors to the supplied data image. This places every byte at its intended development address. The test writes to the last personal slot to allow direct inspection of the two sectors the driver exports.

## Opening sequence

The intro check samples the Ardens OLED every ten milliseconds. It reconstructs the one-bit screen and matches every complete frame against the artwork in order at 25 Hz. It checks the still, A and B skips, menu return, replay and a held launch button on both chip selections. On the 512 KiB build it also checks missing and corrupt movie fallback, then runs the timer through a replay and checks that the alarm interrupts playback. These files are saved in `build/intro-check/`.

## Cookbook and timer checks

1. Start the sketch, browse the cookbook, open the first entry, advance a page and visit the title search.
2. Start a ten-second countdown from a recipe and return to reading. Check the alarm text and recorded speaker signal, then dismiss the alert and check that the tone stops.
3. Type **Oats** and use the word picker, units and line breaks to enter two ingredients and two steps. Save the recipe.
4. Reopen the saved entry, match every visible row against the Arduboy font and verify the exact stored text, length, terminator and CRC in SRAM.
5. On FX, reset the simulated CPU between save and reload. Verify the newly committed sector and check that its inactive partner stayed unchanged.

The Classic image uses the FX runner with an unused blank flash image. Ardens' hard reset initializes the entire emulated EEPROM to `0xff`. For this reason the Classic test clears the draft through another slot, verifies the blank draft in SRAM, returns to the title and reloads from EEPROM. This covers readback within one session. Classic power-cycle persistence still needs a hardware test or an emulator driver that preserves EEPROM.

Each profile leaves a command transcript, CPU and stack log, 128×64 PGM captures, speaker samples and memory dumps in its own directory. The script reports the smallest observed stack margin against the linked SRAM sections. These checks do not exercise USB transport, a physical speaker, the bootloader's cart installation or power interruptions.

The additional relocation test runs the program bytes from the 512 KiB menu cart, including the patched page vectors. It exercises the same save, reset and readback at the cart address. A second run shortens the simulated slot by one sector and verifies that the firmware refuses to mount it.

Run `node tools/demo.mjs` after these tests to record the FX 512 KiB demonstration with FFmpeg and the headless Ardens driver. The full video records the emulator display and speaker. The separate opening video pairs the native 25 Hz OLED frames with emulator audio. The looping GIF uses the same frames with an extra hold on the title.
