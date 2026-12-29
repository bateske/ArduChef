# ArduChef on an FX cart

## Installing and updating

For a fresh, dedicated cart, install the complete menu image at page zero with an FX cart writer. Back up the existing cart first. **Installing a standalone cart replaces the menu and can overwrite other games and saves.** To add ArduChef to a collection, use a cart builder with the sketch HEX, book data and full save allocation. A 16 MiB edition needs the whole chip. From the standalone boot menu, press Right, Down, then A to load ArduChef.

For later book edits, open the existing cart BIN in the editor or read the cart from the FX bootloader menu. Keep a copy of the original BIN. The editor can update one existing ArduChef slot in place. It preserves the program, title screen, personal recipes, other games and any data beyond the menu. If a cart builder has shortened a partition, restore the full allocation from a backup before editing.

For Ardens, use the original standalone image or a copy edited in ArduChef. Some other cart builders rewrite the first category header in a way that prevents Ardens from recognizing the image, even when the bootloader can read it. Arduboy Webtools also trims trailing erased pages. Keep the intro footer or final padding byte of the book and any marker in the final save page when repacking a collection.

Web Serial requires a compatible browser on localhost or HTTPS. Enter the FX menu and choose its bootloader port, often shown as Arduino Leonardo. The reader expects Cathy3K 1.3 or later and a 16 MiB chip. It reads the whole chip, including unused space. The separate write action asks for the bootloader port again. Keep the tab open and the device connected until verification finishes.

The editor checks the complete current cart against the backup before the first erase. If even one byte has changed, read the cart again and reapply your edits. The bootloader erases 64 KiB blocks. Updates write only changed blocks and include their original neighboring bytes. Each block is read back immediately. A power loss or disconnect during erase or programming can still damage any data in that block. If verification fails, keep the backup and use a full cart writer to restore it.

## Building a menu image

Run from the repository root with Node.js 22 or later.

```sh
node tools/cart-build.mjs firmware.hex data.bin save.bin output.bin
node --test tests/cart.test.mjs
```

An optional fifth argument supplies a 1024-byte game title bitmap in SSD1306 page order. The default art and menu navigation hints are generated locally. Use the FX sketch for the selected tier. A standalone image reserves 40 KiB for headers, title screens, the sketch, alignment and an erased terminator. The sketch receives patched FX data and save vectors at byte offsets 20 and 24.

| Total image | Book allocation | Personal saves |
| --- | ---: | ---: |
| 512 KiB | 440 KiB | 32 KiB |
| 1 MiB | 920 KiB | 64 KiB |
| 8 MiB | 7,640 KiB | 512 KiB |
| 16 MiB | 15,320 KiB | 1,024 KiB |

The book allocation above includes 44,240 bytes for the movie in the animated editions. ArduChef 1.1 can also open books made with 1.0. Without a valid movie, it shows the illustrated title. Opening and saving an existing cart in the editor preserves its original movie or absence of one. A book-only update leaves the firmware and boot menu artwork unchanged. To upgrade a 1.0 cart to the new graphics, back up personal recipes and replace the ArduChef package in your cart builder.

## Implementation notes

`web/cart.js` follows the FX slot chain in 256-byte pages. It checks slot links, extents, the two AVR vector pointers, the ArduChef signature and CRC, and the exact data and save allocations. Missing or duplicate books stop the operation. A patch replaces the fixed-size book and refreshes the slot's 32-byte SHA-256 field using the Webtools convention of hashing the vector-patched, padded program and data. The editor leaves all other bytes intact.

The browser uses the Cathy3K serial commands for identification, chip checks, button lock, page selection and cartridge reads and writes. It never selects a different flash bank or sends a sketch programming command. Tests use a simulated serial device with fragmented replies, stale snapshots, shared erase blocks and injected readback failure. Physical hardware testing is still needed.

The format and protocol references were the local Arduboy Webtools modules for FX carts and serial operations, Mr.Blinky's Arduboy Python Utilities and Cathy3K source, and the Ardens cart detector. The ArduChef modules use standard browser APIs directly and require no external runtime library.

## Arduboy Webtools attribution

```
MIT License

Copyright (c) 2026 bateske

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
