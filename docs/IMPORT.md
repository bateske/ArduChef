# Importing recipes

The editor starts with an empty collection. Choose local, uncompressed files. It reads recipe text locally and never follows links, executes scripts or contacts a recipe service. Make sure you have permission to use and share a collection. Keep the original files and any attribution records with exported libraries.

## Simple interchange

A UTF-8 JSON file can hold one recipe, an array of recipes or an object with a `recipes` array. Each recipe needs a title, ingredients and directions. Put one ingredient or step per string. Include measurements and instructions exactly as you want them displayed.

```json
{
  "title": "Lime soda",
  "ingredients": ["1 lime", "1 cup sparkling water", "Ice"],
  "steps": ["Juice the lime into a glass.", "Add ice and sparkling water. Stir."],
  "source": "Family recipe"
}
```

Use JSONL for one JSON object per line. CSV and TSV need headings such as `title,ingredients,steps,source`. List fields accept JSON string arrays, quoted Python string lists, line breaks or a pipe between items. Quote CSV fields containing commas, quotes or line breaks. An ingredient like “1 onion, chopped” stays together.

A Markdown or plain text file can contain one dish. Use a title line, a heading called **Ingredients**, and another called **Directions**, **Method**, **Steps** or **Instructions**. Bullet and numbered lists work.

## Collection formats

| Source | Select these files |
| --- | --- |
| [Open Recipe Archive](https://github.com/AdamBouhmad/open-recipe-archive) | One or more collection `recipes.jsonl` files or individual Markdown pages. The importer reads the embedded Markdown body and simple front matter. |
| [Open Global Recipes](https://github.com/drwjkirkpatrick-web/global-recipe-db) | A snapshot of `recipes.db` with `ingredients_raw` and `instructions`, or full JSON or CSV records. Summary exports without recipe text cannot populate a book. |
| [RecipeNLG](https://github.com/Glorf/recipenlg) | An authorized `full_dataset.csv` copy with the original `ingredients` and `directions` arrays. |
| [Recipe1M / Recipe1M+](https://im2recipe.csail.mit.edu/) | An authorized `layer1.json` file with ingredient and instruction text. The photo layer has no recipe text. |
| [Open Recipe Corpus](https://github.com/Rippy1911/open-recipe-corpus) | Select `data/recipes.jsonl` and one same-release language file such as `data/text/en.jsonl` together. The importer joins IDs and pairs ingredients by position. A saved [single-recipe API response](https://github.com/Rippy1911/open-recipe-corpus/blob/main/api/README.md) also works. |
| [UniTools World Recipes](https://github.com/farcrak/unitools-recipes) | Use the full [JSON](https://github.com/farcrak/unitools-recipes/blob/main/unitools-recipes-v1.json) for English names, quantities, notes and steps. Their [CSV](https://github.com/farcrak/unitools-recipes/blob/main/unitools-recipes-v1.csv) only reports counts for ingredients and steps. |
| [Simple Recipe Dataset](https://github.com/josephrmartinez/recipe-dataset) | The 5k or 13k SQLite file, or the CSV with `Title`, `Ingredients` and `Instructions`. |

The importer also recognizes common [schema.org Recipe](https://schema.org/Recipe) JSON-LD objects and scripts in saved HTML, HowToSection lists, TheMealDB meal objects, Mealie recipe JSON and simple RecipeML XML with `ing` and `step` elements. HTML pages require embedded JSON-LD. Specialized extensions, arbitrary XML or YAML, photos, videos, nutrition tables and timers are outside this interchange format.

## Limits and review

- Imports preserve file and record order, apart from matching the corpus tables. Check names, amounts, units, times, translated text and source credits before cooking or sharing. Historical material and scraped data can contain mistakes. Keep usage restrictions and original attribution with redistributed files.
- The device uses printable ASCII. The codec transliterates common fractions and accents. Review unfamiliar characters and overly long titles. An FX book carries a text credit line for each attributed recipe. Personal slots hold the recipe text only.
- The reader streams CSV, TSV, JSONL, top-level JSON arrays and SQLite. Split very large collections into smaller files to choose a different range. The default import limit is 65,535 complete recipes. Remaining input is left unread once the limit is reached. Other documents such as wrapped JSON or HTML are limited to 64 MiB.
- SQLite support covers ordinary rowid tables named `recipe` or `recipes` with all text in the same row. Take a consistent closed or backed-up database snapshot first. The [read-only scanner](../web/vendor/sqlite-rows.js) follows the [SQLite database file format](https://sqlite.org/fileformat2.html), including overflow pages. It does not execute SQL or consult WAL files. Encrypted files, generated columns, virtual tables, separate ingredient tables and records over 16 MiB need a CSV or JSON export.
- For integration, `await importRecipes(fileOrFileList, {limit, signal, onProgress, onWarning})` returns normalized recipe objects. The optional callbacks receive the accepted count and warning text respectively. Syntax errors reject the operation. Incomplete rows are skipped and reported through `onWarning`. A selection with no complete recipes fails.
