# Cooking with ArduChef

A cookbook, recipe notebook and countdown timer for the 128 × 64 Arduboy.

![The chef follows a pancake from the hot skillet to the plate](ArduChef.gif)

[Open the cookbook](https://bateske.github.io/ArduChef/) · [Install on an Arduboy](INSTALL.md) · [Try the emulator](EMULATOR.md) · [Read about the recipes](SOURCES.md)

## Choose an edition

Open **My Arduboy → Install ArduChef** for a guided installation. If you prefer to use a loader or Ardens, the [release archive](https://github.com/bateske/ArduChef/releases/latest) includes the five `.arduboy` files under `build/` along with the dedicated cart images and videos. Each larger edition includes every recipe from the smaller editions.

| Package | Built-in recipes | Personal slots | Storage for personal recipes |
| --- | ---: | ---: | ---: |
| Classic | 44 | 2 | 1,008 B EEPROM |
| FX 512 KiB | 1,296 | 32 | 32 KiB |
| FX 1 MiB | 3,547 | 64 | 64 KiB |
| FX 8 MiB | 34,569 | 512 | 512 KiB |
| FX 16 MiB | 35,957 | 1,024 | 1 MiB |

**Original Arduboy.** The Classic HEX fits in 28,606 bytes with no external flash. The first 16 EEPROM bytes hold system settings. ArduChef uses the rest in two slots. Saving into a slot can overwrite other games' EEPROM data. Back up existing saves first.

**FX, FX-C and Mini.** To keep a collection of games, add the chosen FX package to a cart builder and keep its full save allocation. Each edition folder contains the matching HEX, data BIN and initial save BIN. A HEX alone does not include the cookbook. The firmware selects PD1 or PE2 from the bootloader pin state.

**Dedicated carts.** The 512 KiB, 1 MiB, 8 MiB and 16 MiB menu images start at flash address zero. **Installing a standalone cart can replace games and saves.** Back up first. For an existing ArduChef slot, use the editor's [in-place update](CART.md) instead. Never use a data BIN as a whole cart image.

## Title screen

Classic opens on the [illustrated title](title.png). FX plays a five-second opening at 25 frames per second. The chef follows the pancake across the screen, lands it on the stack, adds syrup and butter and presents the plate. Sound effects follow the Arduboy audio setting.

Press **A** at any time to enter the menu. On FX, press **B** during the movie to jump to the illustration. Press **B** on the illustration to replay. In the menu, **B** returns to the illustration. The chef changes props as you move between menu items on FX. Classic keeps the cookbook portrait.

The movie takes 44,240 bytes of the FX book allocation. Personal slots keep their full size. Compared with the same catalog without animation, the 512 KiB, 1 MiB and 8 MiB editions give up 143, 223 and 191 built-in recipes respectively. Classic and 16 MiB keep their full selections.

## Cook on the device

- **A** opens the menu. Use **Up / Down** to highlight a choice, **A** to select it and **B** to go back.
- **Cookbook** lists titles alphabetically. **Left / Right** move ten entries. Hold a direction to repeat. Pause on a long title to see the rest.
- **Find title** jumps to a prefix. **Up / Down** change a character, **Right** adds the next one, **Left** removes it and **A** jumps to the closest match. Up to six characters narrow the search.
- In a recipe, **Up / Down** turn the pages. Ingredients come first, followed by directions and any source credit. **A** opens the timer without losing the page.
- **Timer** starts at five minutes. **Up / Down** adjust a minute and **Left / Right** adjust ten seconds while paused. **A** starts or pauses. **B** returns to the recipe or menu. The countdown keeps running while the device is powered and ArduChef is open. A flashing alert and a repeating tone indicate the end. The tone follows the system audio setting. Press **A** or **B** to dismiss and restore the last duration.

### Write a recipe

1. Choose **My recipes**. Open an empty slot with **A**, or open a saved recipe and press **Right** to edit.
2. Move the D-pad to choose a character or use the top suggestion row. **Left / Right** cycle suggestions. Press **A** to append the highlighted word or key. The underscore key inserts a space.
3. On the bottom row, **Set** switches between ingredients, measures and cooking words. **Aa** changes case, **Del** removes the last character, **Line** starts another item and **Next** cycles through title, ingredients and directions. Enter at least one line in each field.
4. **B** opens options. Choose **Save to slot** and press **A**. To delete an existing recipe choose **Delete slot** and confirm. Each slot holds up to 495 ASCII bytes including separators. Titles can be up to 60 characters.

## Use the editor

Open [the cookbook](https://bateske.github.io/ArduChef/) or the [offline edition](https://bateske.github.io/ArduChef/ArduChef.html). Discover opens to one of 100 dishes. Use the arrows beside **Surprise me** to flip through them. On larger screens, the dish and arrows stay put while you scroll through **Ingredients** or **Directions**. Check off each item as you go.

**Add to cookbook** keeps a favorite in this browser. The offline file and the website can have separate cookbooks. Before you clear browser data, switch devices or replace your cookbook, choose **My cookbook → Export → Download JSON**. Import the file later to add the recipes to a different cookbook.

The first time you choose **Import**, **Export** or **Edit FX book**, a short guide explains the options. Find those guides again in **Help & recipe credits**, along with tips for [playing with Biscuit](WEB.md#meet-biscuit).

- **Import** adds recipes from files. You can also drop files onto the page. Try [UniTools World Recipes (JSON)](https://github.com/farcrak/unitools-recipes/blob/main/unitools-recipes-v1.json) or [Open Recipe Archive’s Italian collection (JSONL)](https://github.com/AdamBouhmad/open-recipe-archive/blob/main/collections/cucina-italiana/recipes.jsonl). Choose **Download raw file** on GitHub and import the saved file. See [supported formats](IMPORT.md) for spreadsheets, databases, text files and saved recipe pages.
- **Save recipe** updates your local cookbook. Under **My Arduboy**, you can run the 512 KiB edition in the browser. **Transfer recipes** uses the emulator until you connect a device. The personal slot size excludes source credits, which stay with the cookbook and JSON. The device uses plain text. Keep a JSON export to preserve the original spelling.
- **Export** downloads JSON or a data BIN for a matching FX sketch. New BINs offer a choice of the FX opening or a still title. If only part of the list fits, the editor offers the first recipes in order. Existing images keep their original intro when you edit them. In-place cart updates require the entire edited book to fit.
- **Edit FX book** opens an ArduChef data BIN or an Arduboy FX cartridge backup with one ArduChef slot. Opening the file replaces the recipes in **My cookbook** after you confirm. Edit the recipes and choose **Export → Download data BIN** for the cookbook alone. For a whole cartridge, use **Download edited cart BIN** to keep the other games and personal saves. Your original file and device stay unchanged. **Detach file** keeps the recipes here and lets you choose another data size.
- **My Arduboy → Connect an Arduboy** works while the device is in **USB sync**. Read, send or erase one personal slot, download all personal recipes as JSON, or copy a built-in recipe. The original Arduboy's built-in selection changes only by replacing its firmware. See [USB instructions and commands](USB.md).
- **My Arduboy → Manage an FX cartridge → Read FX cart** works in the FX bootloader menu. Download and keep the backup, edit, then use **Manage an FX cartridge → Write edited book to FX**. The editor first checks that the chip still matches the snapshot. It updates changed erase blocks and verifies them. Keep the device connected throughout. [Cart details and recovery](CART.md).

To see a featured dish on the virtual console, open the recipe, tap the paper plane and choose **Open in emulator**. You can do this even for recipes too long to fit in a personal slot.

For Web Serial, use a supported desktop browser and a USB data cable. If the browser restricts local files, run `node tools/serve.mjs` here and visit [127.0.0.1:8055](http://127.0.0.1:8055). No external services or account are required.

## What's in the book

The packer selects a ranked prefix and builds an alphabetical index. The first 36 compact recipes combine 27 adaptations with nine originals. Ranking uses review volume and ratings for matching **dish names**, frequency across the collections and recipe completeness. Individual recipes do not have verified download counts.

The largest edition compresses 21,197,613 text bytes into 8,035,602 bytes including the index and dictionary. It leaves about 7.3 MiB of cookbook space for personal imports, separate from the 1 MiB save area. Discover presents the first 100 recipes. The emulator has its own 512 KiB edition.

Most of the large editions come from historical books. Some entries have approximate quantities or machine-translated wording. They have not been individually kitchen-tested. Check the [source notes and food safety references](SOURCES.md) before using them. Keep [credits.json](../data/credits.json) and the source notes with copies of this collection.

## Build and verify

See [BUILDING.md](../BUILDING.md) for the compiler, custom Classic builds, packing details, third-party notices and test commands. The release was exercised under Ardens and Chromium with simulated serial ports. Physical USB transfers, EEPROM power-cycle behavior, sound level and flash updates still need testing on real hardware.
