# Building ArduChef

The release uses Node.js 24, AVR GCC 7.3.0-atmel3.6.1-arduino7 and the bundled Leonardo core and Arduboy2 sources. Use Node 22 or newer. The firmware, packer, catalog checks, offline editor and JavaScript tests need no npm dependencies.

## Website

[Run the site or publish to GitHub Pages](docs/WEB.md). Website 1.7 aligns the Discover and My cookbook headers, adds a replay button and mobile icons to Biscuit’s tray, and gives him a ball of yarn he can chase on his own. The five 1.1 firmware editions are unchanged. The site includes the [Ardens player](docs/EMULATOR.md), a [USB installer](docs/INSTALL.md), kitchen sounds and 100 illustrated recipes. Each recipe has a [full illustration](docs/illustration-prompts.json) and a matching [transparent thumbnail](docs/thumbnail-prompts.json). A browser build uses local assets and needs no image or audio service.

The site and the standalone cookbook share the [Three.js bundle](web/vendor/three.js). Normal builds use the checked-in copy. To regenerate it, run these commands from the repository root.

```sh
npm install --no-save --package-lock=false three@0.186.1 esbuild@0.28.2
node tools/vendor-three.mjs
node tools/offline.mjs
```

## Commands

Run these from the repository root. Put the AVR tools on PATH or set `AVR_BIN` to their bin directory. The builder also looks in the standard Windows Arduino15 location for the release toolchain.

```sh
node tools/build.mjs
node --test tests/*.test.mjs
node tools/corpus/check.mjs
node tools/verify.mjs
```

A complete build generates the five packages, HEX and ELF files, four sets of FX data, saves and dedicated carts, the manifest, checksums and the standalone HTML editor. To rebuild just the editor run `node tools/offline.mjs`. To serve its source modules on loopback run `node tools/serve.mjs`.

To make a custom Classic, export a JSON cookbook in the editor. In PowerShell use the commands below. They overwrite the local Classic build. A full build with the default catalog restores the release files and checksums.

```powershell
$env:RECIPES = 'D:\path\to\ArduChef.json'
node tools/build.mjs Classic
Remove-Item Env:RECIPES
```

The input may also be JSONL, one card per line. Required fields are `title`, `ingredients` and `steps`. Use string arrays for the last two. The optional `source` is a single credit line. Keep titles within 60 ASCII characters and each card within 8,191 bytes. The packer takes the longest initial selection that fits its generated dictionary. Put the most important recipes first. Review the printed count. Supply any additional credits and permissions for your own data when distributing a custom build. The default credits describe the shipped collection.

Classic links once with a small placeholder, derives its flash budget, then links again with the compressed book. FX compiles a matching set of geometry constants per edition. The builder refuses a sketch above 28,672 flash bytes or 2,150 bytes of static SRAM. A compiler upgrade can change the available book budget. Compare `build/manifest.json` with the [release manifest](https://github.com/bateske/ArduChef/releases/latest/download/manifest.json).

## Artwork and playback

See [Biscuit’s animation notes](docs/BISCUIT.md) for the rig, fur and voice. The website kitten lives in [Biscuit.blend](art/Biscuit/Biscuit.blend). The [Blender script](art/Biscuit/build.py) rebuilds that file and exports the rig to [Biscuit.glb](web/biscuit/Biscuit.glb). Save hand edits separately before running it. The site animates the skeleton in the browser, with [gait.js](web/gait.js) and [pose.js](web/pose.js) deciding how he walks and bounds, and uses a [still picture](web/biscuit/poster.webp) when WebGL is unavailable. The standalone cookbook embeds both the exported model and the picture.

The [studio sources](tools/studio) draw the chef, lettering, skillet, pancake and props as shapes and animate them in layers. The renderer samples each OLED pixel on a 6 × 6 grid and writes a single bit. The checked-in [device artwork](art) includes the 1,024-byte cover, two boot menu variants, menu poses and 125 frames in vertical SSD1306 page order. To redraw them, make `sharp` 0.35.5 available to Node and run `node tools/studio/render.mjs` before the normal build. The renderer also writes a storyboard under `build/proof`. To update just the browser copy of the art, run `node tools/offline.mjs`.

The [AF1 packer](tools/reel.mjs) chooses short sequences of skips, pixel runs, moves and references to earlier bytes. The movie and its 16-byte footer take 44,240 bytes at the end of each FX data partition. The footer stores little-endian payload length and CRC-32 followed by `ACMOVIE1`. The recipe CRC covers only the used recipe payload. The firmware verifies the movie once at launch, decodes directly into the previous OLED frame at 25 Hz and synthesizes effects at 8 kHz. At the end or on skip, it returns Timer 3 to the alarm. Classic omits the player, effects and movie. Both editions carry the final illustration in program memory.

## Checks

- The unit tests exercise the codec, file adapters, package structure, USB framing, cart edits and simulated bootloader transfers, including injected failures.
- The catalog checker verifies unique cards, required fields, provenance and review signal counts. The release verifier decodes every shipped recipe, checks the corresponding ranked selection, compares the cart's program and saves with the release files, then checks SHA-256 hashes.
- [Ardens instructions](docs/SMOKE.md) cover Classic, PD1 and PE2 input sequences, timer sound and slot persistence. The relocation test covers the real vector-patched program at its menu address.
- With Playwright and Chromium available, run `node tools/browser-test.mjs`. Set `CHROMIUM` to a browser executable if needed. Tests use a temporary profile and mock Web Serial. They create, persist, import and edit recipes, test personal save backup, check mobile width, export an unchanged cart byte for byte, then verify that an actual edited cart preserves unrelated ranges.
- `node tools/kitchen.mjs --check` checks the shipped site assets, including Biscuit’s rig, fallback picture, voice clips and timing. With Playwright and Chromium, run `node tests/kitten-browser.mjs` for the standalone cookbook or `node tests/kitten-browser.mjs http://127.0.0.1:8055/` for a running local site.
- Run `node tests/discover-browser.mjs` to check the position of the photo and controls across 100 recipes, both tabs and six window sizes. It also checks repeated navigation on a short screen and the glove over checkboxes.
- Run `node tests/cookbook-browser.mjs` to compare the header, footer and scrolling with empty and full cookbooks on desktop and mobile.
- Run `node tools/release.mjs` after building and checking the default editions. It refreshes the standalone cookbook and makes three archives in `build/`. Use `ArduChef-website.zip` for a static host, `ArduChef-meals.zip` for the transparent thumbnails and `ArduChef-1.7.zip` for the full distribution with sources and artwork. The recorded demos are optional. No release or test action flashes hardware.
- See [SOURCES.md](docs/SOURCES.md) to rebuild the catalog from its pinned sources.

## Storage

The shared [codec](web/codec.js) writes a 32-byte little-endian header with `ARDUCHEF`, version 1, a reserved byte, a 16-bit count and five 32-bit values. These are total used bytes, data capacity, save capacity, CRC-32 over the used payload, and index offset. The editor checks length, CRC and index bounds before decoding. The AVR checks the signature and geometry at startup. It avoids a full-chip CRC pass.

After the header come a table of 16-bit word offsets and NUL-terminated words. Up to 128 frequently repeated words use one-byte codes 128–255. Codes 11–31 plus one byte select up to 5,376 additional words. Printable ASCII and line feeds are literal. An alphabetical table of 24-bit absolute offsets gives random access to each NUL-terminated recipe. The AVR uses two cursors to stream a card. A binary search jumps to a title prefix without a RAM index.

Personal records use an eight-byte header, up to 495 text bytes and a terminator. Classic EEPROM updates invalidate the marker first and write it last. Losing power during an EEPROM edit can invalidate that slot. FX reserves one sixteenth of its target for saves. Eight records share two alternating 4 KiB sectors. The device copies unchanged neighbors, verifies each page and finally writes a generation marker. An interrupted update should leave the preceding committed sector available. The readback and reboot path has been emulated. Physical power interruption has not been tested.

## Third-party components

- [Arduboy2 6.0.0](https://github.com/MLXXXp/Arduboy2/tree/bc460a2cff1a3e116880991aa2f88bae4b2e3160) including the glyphs used in the screen preview. See [its license notices](deps/Arduboy2-master/LICENSE.txt).
- [Arduino AVR core and Leonardo variant](https://github.com/arduino/ArduinoCore-avr/tree/11b9130371e8447920edb65a75706a6c951e51fc), including the EEPROM driver. The bundled sources retain their file notices. See [LGPL 2.1](deps/LGPL-2.1.txt), [LGPL 2](deps/LGPL-2.txt) and [GPL 2](deps/GPL-2.txt). The build compiles the included sources so they can be modified and relinked.
- Kevin Bates's Dab FX supplied the local dependency snapshot, dual chip-select example and speaker PWM reference. See [its MIT license](deps/DabFX-LICENSE.txt). The compact streaming approach and the test workflow also draw on Ardublade and Cascade Path FX.
- Arduboy Webtools and the Arduboy Cloud Compiler served as local references for device workflows. See [cart protocol and attribution](docs/CART.md). The editor ships no compiler server, account code or remote recipe service.
- The site uses [Fredoka](web/vendor/Fredoka-OFL.txt) and [Nunito](web/vendor/Nunito-OFL.txt) under the SIL Open Font License. Ardens and the libraries in the emulator build have [their own notices](web/vendor/emulator/LICENSE.txt). The offline document embeds font and library notices.
- Three.js 0.186.1 and GLTFLoader render Biscuit in the browser. See [the MIT license](web/vendor/three-LICENSE.txt).
- The [recipe collection](docs/SOURCES.md) has separate attribution and licensing.
