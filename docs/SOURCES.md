# ArduChef recipe sources

The ranked catalog contains 35,957 cards. Smaller editions take a prefix of that list. Discover features the first 100 cards, with original illustrations generated for each recipe. The browser emulator runs the 512 KiB edition. My cookbook starts empty and only stores recipes you choose to add or import.

## Reading a source line

Keep this file and `credits.json` with distributed copies of the included recipes. They are packaged together in the release archives. In the source tree the credit index lives at `data/credits.json`.

| Card label | Credit and lookup | Included cards |
| --- | --- | ---: |
| `Archive 1911 B37:2068` | [Open Recipe Archive](https://github.com/AdamBouhmad/open-recipe-archive/tree/ae3bd2c009a8899dfe63b9166fa98ae3fa8041a8) by AdamBouhmad. Each selected record is marked public-domain upstream. Look up `B37` in `Archive.books` for the author, title, year, original URL and collection. The final number identifies the line in that collection's `recipes.jsonl`, starting at 1. | 34,340 |
| `ORC 0689 CC BY-SA` | [Open recipe corpus](https://github.com/Rippy1911/open-recipe-corpus/tree/86102603bac07d79b94bc35cba5b50346798cc09), based on Wikibooks contributors and public-domain books on Wikisource. The corpus project machine-translated the English text from Polish. `ORC.recipes["0689"]` gives the individual credit, page, history, revision, license and upstream changes. | 1,165 |
| `UniTools 008 CC BY-SA` | Recipe data by [UniTools — theunitools.com](https://theunitools.com/en/data), version 2.0.0. `UniTools.recipes["008"]` identifies the dish in the [pinned dataset](https://github.com/farcrak/unitools-recipes/tree/2f554073f7e730b18d707fe1164d18308f6ec16c). | 443 |
| `ArduChef 01` | New compact recipes for highly reviewed dishes. The recipe text was written for this collection. | 9 |

The ORC and UniTools data and ArduChef's adaptations of those recipes are available under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). Preserve credit and the license link, indicate further edits and share adapted material under that license. The software and each user's own entries have separate terms.

ArduChef selects, ranks, converts to printable ASCII, formats ingredients, shortens or disambiguates some titles, adds occasional reminders about pasteurized eggs and compresses the records. No photographs are included. The suffix `AC` marks one of 27 compact adaptations. These have rewritten steps and sometimes updated ingredients, amounts, temperatures and timing. `pocket.recipes` identifies all 36 compact cards by their source label without the suffix.

## Ordering

The compact cards come first, so a small device can carry more complete recipes. Within that group and across the larger catalog, the ranking uses review volume and star ratings for corresponding **dish names**. A count on a dish such as pancakes combines different preparations. It does not measure reviews of the particular recipe shown on the device.

The signal comes from the [Food.com Recipes and Reviews dataset by Alvin (irkaal), version 2](https://www.kaggle.com/datasets/irkaal/foodcom-recipes-and-reviews), identified as CC0 by [Kaggle](https://api.kaggle.com/v1/datasets/view/irkaal/foodcom-recipes-and-reviews) and referenced by [Open Global Recipes](https://github.com/drwjkirkpatrick-web/global-recipe-db). Only numeric aggregates keyed by normalized dish titles are retained. No Food.com directions or individual reviews are bundled.

- The generator folds case, accents, punctuation and a short list of descriptors such as “easy” and “homemade”. It takes the more frequently reviewed of the name and its parenthesized alternate. A match can group unrelated dishes with the same name or miss synonyms.
- For each matched title, multiply the natural log of one plus its review count by the review-weighted mean rating, smoothed with ten four-star observations. 6,768 catalog entries matched rated titles. A zero `dishReviews` value means no usable signal.
- Repeated dish names in the open collections provide another measure of commonness. The rank adds 1.5 times the natural log of this frequency. Modern, compact, measured and concise preparations receive bonuses. Later variants and historical preparations without quantities rank lower. See `tools/corpus/build.mjs` for the weights.
- [Recipe1M](https://im2recipe.csail.mit.edu/), [RecipeNLG](https://recipenlg.cs.put.poznan.pl/), [Simple Recipe Dataset](https://github.com/josephrmartinez/recipe-dataset) and the mixed-source Global Recipe Database do not supply recipe text here. Redistribution permissions were unclear or differed across upstream collections.

## Kitchen notes

These recipes have not been individually kitchen-tested. Automated checks remove obvious non-food entries, incomplete references, suspect ingredients and many preservation instructions. Historical sources can still contain outdated practices, imprecise measures, missing quantities and translation errors. Treat the archive as historical reference. Check ingredients and allergens before cooking. Use [current safe internal temperatures](https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures), [FDA guidance on eggs](https://www.fda.gov/food/buy-store-serve-safe-food/what-you-need-know-about-egg-safety) and [tested canning instructions](https://www.cdc.gov/botulism/prevention/home-canned-foods.html).

## Rebuild the catalog

Normal firmware builds read `data/recipes.jsonl` offline. To regenerate that file and the credit index, use Node 22 or later and curl from the repository root.

```sh
node tools/corpus/download.mjs
node tools/corpus/build.mjs
node tools/corpus/check.mjs
```

The download script caches the three pinned source snapshots under `data/cache/`. The default generator uses only the relevant title aggregates saved in `tools/corpus/matched-ratings.json`. Each pair holds the count and the sum of each source rating multiplied by its review count.

To reproduce the aggregates too, first download the three snapshots as above. The additional CSV archive and extracted file take about 930 MB together. The script checks the CSV hash and row count before replacing the intermediate ratings table. On Windows use `curl.exe` if your shell aliases `curl`.

```sh
curl -fL https://api.kaggle.com/v1/datasets/download/irkaal/foodcom-recipes-and-reviews/recipes.csv -o data/cache/recipes.csv.zip
tar -xf data/cache/recipes.csv.zip -C data/cache recipes.csv
node tools/corpus/ratings.mjs
node tools/corpus/build.mjs --refresh-ratings
node tools/corpus/check.mjs
```
