# ArduChef on the web

## Try the cookbook

Run `node tools/serve.mjs` from the project folder and open [ArduChef](http://127.0.0.1:8055). Use **Surprise me** to find another dish and **Add to cookbook** to keep it. **My Arduboy** opens the emulator. You can try moving a recipe there without a USB cable.

On a wide screen, the picture and its arrows stay in place as you flip through dishes. Scroll inside **Ingredients** or **Directions**, or tap **More ingredients** or **More directions**. Check off items as you go. In **My cookbook**, the recipes scroll between the header and **Help & recipe credits**. On a phone, scroll to the end of the page for Help.

Your cookbook and the emulator's personal recipes stay in this browser. A downloaded copy, a local server and a published site can each have their own [browser storage](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Use **Export** to save a JSON copy before clearing browser data, moving the site or changing devices. The browser may also clear data from private sessions.

The emulator works independently of USB. For a physical Arduboy use a compatible desktop browser with [Web Serial](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API) on HTTPS or the local server. See [installing a complete book](INSTALL.md), [personal recipes](USB.md) and [editing a cartridge](CART.md).

## Bring in recipes or keep a copy

Open **My cookbook**. Each file button has a short guide the first time you use it. You can read the guides again under **Help & recipe credits**.

- **Import** adds recipes to your collection. Try [UniTools World Recipes](https://github.com/farcrak/unitools-recipes/blob/main/unitools-recipes-v1.json) or [Italian recipes from Open Recipe Archive](https://github.com/AdamBouhmad/open-recipe-archive/blob/main/collections/cucina-italiana/recipes.jsonl). Choose **Download raw file** on GitHub, then import the saved file. The guide lists the other formats and explains how to prepare a plain text recipe.
- **Export** makes a copy you can keep. Choose **Download JSON** to back up the full recipes, share them or import them on another computer. A data BIN is a compact book for a matching Arduboy FX edition.
- **Edit FX book** opens an existing ArduChef data BIN or an Arduboy cartridge backup containing ArduChef. It replaces the collection in this browser after confirmation. Export a JSON backup first to keep your current recipes. After editing, use **Export** to make a new file. **Download edited cart BIN** keeps the other games and saves. Your original file and the handheld stay untouched. **Detach file** keeps the recipes and removes the attached backup.

## Meet Biscuit

The first time you open the cookbook, Biscuit gives you a moment to look around, then runs in to offer a tour. Tap his speech bubble to hear a line again. Use the speaker on the card for his voice or the speaker at the top of the page for all kitchen sounds. If the first greeting is silent, tap the bubble to let the browser play it. To repeat the tour later, open **Help & recipe credits** at the bottom of the page and choose **Take a tour with Biscuit**.

Tap the fish beside Search, then tap where you want to drop the treat. With a keyboard, press Enter on the fish twice to call Biscuit to the middle of the page. Escape puts the treat away.

Stroke up over his cheek to fluff his fur, then down to smooth it. Keep scratching to hear him purr. Biscuit brings a tray with him. On a phone, the five buttons are pictures.

- Tap the **fish** for another treat.
- Tap the **yarn** to play catch. Roll it gently, flick it for a big bounce or tap to toss it back. Biscuit will keep batting it around on his own. With reduced motion, tap for one turn at a time.
- Tap the **paw** to play **Find me**. Catch him peeking around the edges three times.
- Tap the **curved arrow** to replay the tour.
- Tap **×** to send him running home.

Choose **Finish** to end either game. On a phone, the game’s icon turns into a checkmark. Tap it to finish.

With a mouse, hold the glove over his ears and rub gently. Right-click nearby to snap your fingers. He’ll look over, but you’ll need a treat to bring him closer. Shift and right-click open the usual menu.

## The loading screen

A [loading screen](../web/loading.js) covers the page until the first recipe, its pictures, the sounds and Biscuit are ready. It also decodes the sounds and draws Biscuit’s first frame so he can run in smoothly. Once the page opens, the other pictures and the emulator arrive in the background. The browser keeps the files, about 25 MB, for the next visit. A recipe opened before its picture has arrived loads that picture straight away. Browsers with data saving turned on skip the background pictures. The five installers and the recipe credits still download on request.

`web/pantry.json` lists each file with its size and a hash of its contents. After changing any of that media, run `node tools/kitchen.mjs` to refresh the list. Returning visitors then fetch only the changed files. The [loading checks](../tests/loading-browser.mjs) cover saved copies, updates and failed downloads.

## Take it offline

With Node.js 22 or later, run `node tools/offline.mjs`. Open `build/ArduChef.html` directly or copy it to another computer. It includes Biscuit and his voice, the pictures, both fonts, kitchen sounds, emulator, recipes, five installers and credits. The file contains no personal cookbook data. A browser that limits device access for local files may still need the local server for USB.

## Publish to GitHub Pages

The [social card](../web/assets/ArduChef-social.jpg) is ready for the repository’s **Settings → Social preview**. The site shares the same image through Open Graph and Twitter card tags in `web/index.html`. When hosting at a different address, update the canonical link and the absolute page and image URLs in that file. The [image prompt](social-card-prompt.json) uses the README banner as a reference.

The [Pages workflow](../.github/workflows/pages.yml) is ready for a repository whose main branch is named `main`. Choose **Settings → Pages → Build and deployment → Source → GitHub Actions**. Then push to `main` or run **Publish ArduChef** from **Actions**. See [GitHub's guide to Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

The workflow checks the site, runs the tests, and publishes the contents of `web/` with the generated `ArduChef.html` alongside. The site uses relative URLs, including when served under a project name. To host elsewhere, copy `web/` as a directory with the same paths. Serve `.wasm` as `application/wasm`. The `.pack` files are gzip archives inside the application. Serve them as ordinary binary files so the browser can unpack and verify each download.

## Refresh the published files

The site in a fresh checkout uses the checked-in release files. No AVR compiler or npm install is needed to start it.

- A [full firmware build](../BUILDING.md) updates all five installers, the emulator's program, the featured recipes and the offline file. Keep the resulting files under `web/` with the site. The installer verifies the SHA-256 digest of the uncompressed Classic HEX or complete FX cart before installing.
- `node tools/kitchen.mjs` refreshes `web/catalog.js`, `web/credits.txt` and the release packs from the build. Without a complete build it verifies and reuses the existing packs. The first 100 entries of `data/recipes.jsonl` correspond in order to `001.webp` through `100.webp` in both `web/dishes/` and `web/thumbs/`. Match both sets of artwork to the recipes again if the ranking changes.
- `node tools/kitchen.mjs --check` verifies the published release hashes and counts, the ranked selection, the credits, 100 illustrations and 100 distinct thumbnails with transparency. Local development builds warn about missing pictures. The publication check requires the complete set.
- `web/credits.txt` includes individual source links for the featured dishes, the full [recipe credit index](../data/credits.json), [source notes](SOURCES.md), kitchen sound and illustration credits, and notices for the bundled fonts and software.
