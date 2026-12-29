import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {importRecipes} from '../web/imports.js';

const file = (name, data) => new File([data], name);
const json = data => file('book.json', JSON.stringify(data));
const basic = {title:'Soup', ingredients:['1 onion', '2 cups water'], steps:['Chop.', 'Boil.']};
const csv = rows => rows.map(row =>
  row.map(cell => '"' + cell.replaceAll('"','""') + '"').join(',')
).join('\r\n');

test('ArduChef JSON import preserves ordering and punctuation', async () => {
  const second = {...basic, title:'A [small] "recipe" with }{ and \\'};
  assert.deepEqual(await importRecipes(json([basic, second])), [basic, second]);
  assert.deepEqual(await importRecipes([json(basic),json(second)]), [basic, second]);
});

test('Editor and personal backups retain literal text, blank credits, metadata and slot numbers', async () => {
  const records = [
    {title:'Bread <fast>',ingredients:['1 egg | 1 flax egg','3 cups flour'],
      steps:['1. Heat oven.','2. Knead.'],source:'A &amp; B', slot:17},
    {...basic,source:'',rating:4.5,ratingCount:10,likes:8,downloads:39,dishReviews:12},
    {...basic,author:'Ann',source:'Custom credit',license:'CC BY-SA 4.0',sourceTitle:'Book',
      sourceYear:'1930',machine_translated:true,provenance:{credit:'Authors',url:'Original'}}
  ];
  assert.deepEqual(await importRecipes(json(records)), records);
  const alias = {...basic,source_url:'URL',unrelated:'private'};
  assert.deepEqual(await importRecipes(json(alias)),[{...basic,source:'URL'}]);
  assert.equal((await importRecipes(json({...basic,license:'CC0'})))[0].source, 'CC0');
  assert.deepEqual(await importRecipes(json({...basic,slot:-1})),[basic]);
});

test('Open Recipe Archive supports both embedded body and standalone Markdown', async () => {
  const body = '## Ingredients\n\n- 1 onion\n- 2 cups water\n## Directions\n1. Chop.\n2. Boil.\n## Provenance\n- Credit block';
  const md = '---\ntitle: "Soup"\nsource_url: "book"\n---\n' + body;
  const rows = [file('a.md',md), file('a.jsonl',JSON.stringify({body,title:'Soup',source_url:'book'}))];
  const expected = {...basic,source:'book'};
  assert.deepEqual(await importRecipes(rows), [expected,expected]);
});

test('UniTools bilingual records and structured ingredients, amounts, units and notes', async () => {
  const doc = {homepage:'https://example.invalid', attribution:'Test source', license:'Test license',recipes:[
    {name:{en:'Soup',ru:'Суп'}, ingredients:[
      {name:{en:'onion'},quantity:1,note:{en:'diced'}},
      {name:{en:'water'},quantity:2,unit:'cups'},
      {name:{en:'salt'},quantity:null,unit:'toTaste'}
    ], steps:[{text:{en:'Boil.'},minutes:2}]}
  ]};
  const [r] = await importRecipes(json(doc));
  assert.equal(r.title, 'Soup');
  assert.deepEqual(r.ingredients,['1 onion (diced)','2 cups water','salt to taste']);
  assert.deepEqual(r.steps,['Boil.']);
  assert.equal(r.license,'Test license');
  assert.equal(r.provenance,'Test source');
  assert.equal(r.source,'https://example.invalid | Test source | Test license');
  assert.deepEqual(await importRecipes(json(r)), [r]);
  await assert.rejects(importRecipes(file('a.csv','name_en,ingredients_count,steps_count\nSoup,3,1')), /counts only/);
});

test('Open Recipe Corpus joins by ID and ingredient position in either file order', async () => {
  const provenance = {url:'source', attribution:'credit',license:'CC BY-SA 4.0'};
  const base = {id:'plwb:7',source_lang:'pl',ingredients:[{qty:1},{qty:2,unit:'cups'}],step_count:2,provenance};
  const localized = {id:'plwb:7',name:'Soup',ingredients:[{name:'onion'},{name:'water'}],steps:basic.steps,machine_translated:true};
  const amountFile = file('recipes.jsonl',[JSON.stringify({...base,id:'plwb:1'}),JSON.stringify(base)].join('\n'));
  const names = file('en.jsonl',JSON.stringify(localized));
  for (const files of [[amountFile,names], [names,amountFile]]) {
    const [r] = await importRecipes(files);
    assert.deepEqual(r.ingredients,basic.ingredients);
    assert.equal(r.machine_translated, true);
    assert.deepEqual(r.provenance,provenance);
    assert.equal(r.source, 'source | credit | CC BY-SA 4.0 | Machine translated');
  }
  await assert.rejects(importRecipes(amountFile), /matching language/);
  await assert.rejects(importRecipes(names), /matching language/);
  const mismatch = file('recipes.jsonl', JSON.stringify({...base,step_count:3}));
  await assert.rejects(importRecipes([mismatch,names]), /do not match/);
  const api = {recipe:{...localized,attribution:{credit:'Example',url:'source'},ingredients:[{name:'onion', qty:1}]}};
  assert.deepEqual((await importRecipes(json(api)))[0].ingredients,['1 onion']);
});

test('RecipeNLG CSV handles multiline quoted fields, doubled quotes and JSON strings', async () => {
  const rows = [
    ['','title','ingredients','directions','link','source','NER'],
    ['0','Warm "soup"',JSON.stringify(['1 onion, chopped','2 cups water']),JSON.stringify(basic.steps),'book','Gathered','[]'],
    ['1','Soup','1 onion\r\n2 cups water','Chop.\r\nBoil.','','','']
  ];
  assert.deepEqual(await importRecipes(file('nlg.csv','\ufeff'+csv(rows))), [
    {...basic,title:'Warm "soup"',ingredients:['1 onion, chopped','2 cups water'],source:'book'},basic
  ]);
});

test('Simple Recipe Dataset reads Python string arrays without evaluating code', async () => {
  const content = csv([['Title','Ingredients','Instructions'],['Soup',"['1 farmer\\'s onion', \"salt, to taste\"]",'Chop.\nBoil.']]);
  assert.deepEqual((await importRecipes(file('13k.csv',content)))[0].ingredients, ["1 farmer's onion",'salt, to taste']);
  await assert.rejects(importRecipes(json({...basic, ingredients:"['a', fn()]"})), /Invalid list/);
});

test('Recipe1M layer1 streams across chunk boundaries and respects limits', async () => {
  const recipe = {title:'Soup',ingredients:basic.ingredients.map(text=>({text})), instructions:basic.steps.map(text=>({text}))};
  const data = JSON.stringify([{...recipe, extra:'α'.repeat(140000)},recipe]);
  assert.deepEqual(await importRecipes(file('layer1.json',data)),[basic,basic]);
  const progress = [], warnings = [];
  const first = await importRecipes(file('layer1.json',data.slice(0,-4)),{
    limit:1,onProgress:n=>progress.push(n),onWarning:s=>warnings.push(s)
  });
  assert.deepEqual(first,[basic]);
  assert.equal(progress.at(-1),1);
  assert.match(warnings[0],/limit/);
  await assert.rejects(importRecipes(file('layer1.json',data.slice(0,-4))),/Incomplete/);
});

test('schema.org JSON-LD in saved HTML, HowToSection and HTML escapes', async () => {
  const recipe = {'@type':'Recipe',name:'Soup &amp; stock',recipeIngredient:basic.ingredients,
    recipeInstructions:[{'@type':'HowToSection',name:'Make',itemListElement:[
      {'@type':'HowToStep',text:'<p>Chop.</p>'},{'@type':'HowToStep',text:'Boil.'}
    ]}], aggregateRating:{ratingValue:'4.7',reviewCount:'195'}};
  const html = '<script>throw Error("Never executed")</script><script type="application/ld+json">' +
    JSON.stringify({'@graph':[{'@type':'Organization'},recipe]}) + '</script>';
  assert.deepEqual(await importRecipes(file('soup.html',html)),
    [{...basic,title:'Soup & stock',rating:4.7,ratingCount:195}]);
});

test('RecipeML, plain text, TheMealDB and Mealie', async () => {
  const ml = '<recipe><head><title>Soup</title></head><ingredients>' +
    '<ing><amt><qty>1</qty></amt><item>onion</item></ing>' +
    '<ing><amt><qty>2</qty><unit>cups</unit></amt><item>water</item></ing></ingredients>' +
    '<directions><step>Chop.</step><step>Boil.</step></directions></recipe>';
  const meal = {meals:[{strMeal:'Soup',strIngredient1:'onion',strMeasure1:'1',strIngredient2:'water',
    strMeasure2:'2 cups',strIngredient3:null,strInstructions:'Chop.\nBoil.'}]};
  const mealie = {name:'Soup',recipeIngredient:[{quantity:1,food:{name:'onion'}},{quantity:2,unit:{name:'cups'},food:{name:'water'}}],
    recipeInstructions:[{text:'Chop.'},{text:'Boil.'}]};
  const txt = 'Soup\nIngredients:\n1 onion\n2 cups water\nMethod:\nChop.\nBoil.';
  assert.deepEqual(await importRecipes([file('a.xml',ml),file('b.txt',txt),json(meal),json(mealie)]), Array(4).fill(basic));
});

function dbFile(sql, fill) {
  const dir = mkdtempSync(join(tmpdir(), 'arduchef-import-'));
  const path = join(dir,'recipes.db');
  const db = new DatabaseSync(path);
  try {
    db.exec(sql);
    fill?.(db);
    db.close();
    return file('recipes.db',readFileSync(path));
  } finally {
    if (db.isOpen) db.close();
    rmSync(dir,{recursive:true});
  }
}

test('SQLite Global Recipe DB with overflow pages, extra columns, constraints and interior nodes', async () => {
  const db = dbFile('PRAGMA page_size=512; CREATE TABLE recipes (' +
    'id INTEGER PRIMARY KEY, title TEXT, extra DECIMAL(8,2), -- comments, commas\n' +
    'instructions TEXT, ingredients_raw TEXT, source_url TEXT, license TEXT,' +
    'rating REAL, rating_count INTEGER, CHECK (rating IN (4.3,5.0)))', connection=>{
      const insert = connection.prepare('INSERT INTO recipes VALUES(NULL,?,NULL,?,?,?,?,?,?)');
      connection.exec('BEGIN');
      for (let i=0;i<800;++i) {
        insert.run('Soup '+i,'Boil.'+'α'.repeat(i),JSON.stringify(['1 onion']), 'URL','License',4.3,8000000);
      }
      connection.exec('COMMIT');
    });
  const rows = await importRecipes(db);
  assert.equal(rows.length,800);
  assert.equal(rows[799].title,'Soup 799');
  assert.equal(rows[799].steps[0],'Boil.'+'α'.repeat(799));
  assert.equal(rows[799].ratingCount,8000000);
  assert.equal(rows[799].rating,4.3);
  assert.equal(rows[799].license,'License');
  assert.deepEqual(rows[799].ingredients,['1 onion']);
});

test('SQLite Simple Recipe Dataset with bracket-quoted fields and UTF-16', async () => {
  const db = dbFile('PRAGMA encoding="UTF-16"; CREATE TABLE "recipes" ([id] INTEGER PRIMARY KEY,[Title] TEXT,[Ingredients] TEXT,[Instructions] TEXT)', connection=>{
    connection.prepare('INSERT INTO recipes VALUES(NULL,?,?,?)').run('Soup',"['1 onion', '2 cups water']",'Chop.\nBoil.');
  });
  assert.deepEqual(await importRecipes(db),[basic]);
  await assert.rejects(importRecipes(file('bad.db',db.slice(0,2047))),/SQLite/);
  await assert.rejects(importRecipes(dbFile('CREATE TABLE a(title TEXT)')),/recipes table/);
});

test('Actionable diagnostics, abort and skipped rows', async () => {
  await assert.rejects(importRecipes(file('bad.jsonl',JSON.stringify(basic)+'\n{')),/line 2/);
  await assert.rejects(importRecipes(json({name:'summary only'})),/No complete recipes/);
  await assert.rejects(importRecipes(file('bad.csv','title,ingredients,steps\n"Soup,a,b')),/Incomplete quoted/);
  await assert.rejects(importRecipes(json(basic),{signal:AbortSignal.abort()}),{name:'AbortError'});
  const warnings = [];
  assert.deepEqual(await importRecipes(json([{},basic]),{onWarning:m=>warnings.push(m)}),[basic]);
  assert.match(warnings[0],/Skipped 1/);
});
