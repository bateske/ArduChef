# Put ArduChef on your Arduboy

The web cookbook works on its own. To carry a copy into the kitchen, use a USB data cable and a computer with a browser that supports Web Serial. Leave the browser tab open and your Arduboy plugged in until installation finishes.

## Pick a book

**Original Arduboy** takes the Classic edition. This replaces the game on the device. Installing keeps your old game saves intact. Writing your own recipes later can use that same save space, so keep both backup files.

**FX, FX-C and Mini** share the same editions. Try 512 KiB first if you want room for your other games. Bigger books have more recipes. The 16 MiB edition is meant for an Arduboy dedicated to cooking.

## Install

1. In the web cookbook, open the Arduboy panel and choose the edition you want.
2. On an FX, FX-C or Mini, open the games menu. On an Original, press Reset just before choosing the USB port. The port may be called **Arduino Leonardo**. If it disappears, press Reset and choose it again.
3. Read the message about what will change. Download the backup files before continuing. For Original, keep the game HEX and the saves BIN. For FX, keep the whole games-and-saves BIN.
4. Confirm the installation. Leave the cable connected and wait for the check to finish.
5. On Original, ArduChef starts after installation. On FX, open your games menu again. A new copy appears in **Kitchen** at the end of the menu. An updated copy stays in its existing spot.

**If you see “Replace games menu,” pause here.** This choice can remove other games and saves. Cancel and pick a smaller edition if you want to keep them. If you only want to change recipes in an existing book, use [recipe sync](USB.md) or [edit your book in place](CART.md).

## If something goes wrong

- If a backup times out, return to the games menu or press Reset on Original, then start again. The review window lasts up to five minutes. Switching tabs or unplugging can end it sooner.
- If the installer reports that something changed, make a fresh backup before trying again.
- If a write was interrupted, **keep the original backup**. A new backup could contain a partial installation. On Original, enter the bootloader again and retry or restore your previous game with an Arduboy HEX uploader. The separate 1,024-byte BIN is for an EEPROM restore tool.
- On FX, use a whole-cart writer to restore the original 16 MiB BIN if the games menu is incomplete. Restoring the backup replaces changes made since it was taken.

## How the installer checks the device

The [installer](../web/install.js) uses an already open bootloader on the port you choose. It never resets the device to probe its model. It checks the ATmega32U4 signature and page size. FX also needs a Cathy3K-compatible bootloader, version 1.3 or later, and two matching flash ID reads for a 16 MiB chip. A failed check stops the request. The same FX program detects PD1 or PE2 at startup using the [Dab FX](../deps/DabFX-LICENSE.txt) approach.

The installer keeps one port open for review. A small read keeps the bootloader awake. Before writing, it checks the device and compares its contents against the private backup. It reads back every changed page or erase block and stops at the first mismatch. An interrupted transfer can still damage the active page or block.

On Original it uses AVR109 block commands and writes only the 28 KiB application area. On FX it adds a category in unused space or updates the installed ArduChef slot where possible. It recomputes the menu pointers, aligns the saves and updates the program vectors and digest. A separate confirmation is required if the operation would replace the games menu. The [cart notes](CART.md) cover the format and protocol references.

Run `node --test tests/cart.test.mjs tests/install.test.mjs` to exercise simulated serial ports. After a complete build, these tests also install all five release files on the simulated devices. Real USB transfers and recovery from power loss still need hardware testing.
