const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../web/style.css'),'utf8');
const app=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
test('Claude ring geometry and single-line pills are retained without later overriding rules',()=>{
 assert.match(css,/#ring\s*\{\s*--d:\s*min\(252px,\s*65vw\)/);
 assert.equal([...css.matchAll(/#ring\s*\{/g)].length,1,'ring geometry overwritten');
 assert.equal([...css.matchAll(/\.area\s*\{/g)].length,2,'pill geometry overwritten (one normal rule, one narrow media rule)');
 assert.match(css,/\.area\s*\{\s*position:\s*absolute;[^}]*white-space:\s*nowrap/);
 assert.doesNotMatch(css,/\.area[^{}]*\{[^}]*(?:white-space:\s*normal|overflow-wrap:\s*anywhere|max-width:\s*min\(142px)/);
 assert.match(css,/\.area:nth-child\(2\)\s*\{ left: 100%; top: 50%; \}/);
 assert.match(css,/\.area:nth-child\(4\)\s*\{ left: 0; top: 50%; \}/);
 assert.match(css,/@media \(max-width: 350px\)\s*\{ \.area\s*\{ padding: 0 8px; font-size: 11px; \} \.area:nth-child\(even\) svg\s*\{ display: none; \}/);
});
test('work gets a short displayed label only; grouped key and filter remain canonical',()=>{
 assert.match(app,/const label = area\.name === 'Работа и поиск' \? 'Работа' : area\.name;/);
 assert.match(app,/chip\.append\(el\('span', label\)\)/);
 assert.match(app,/chip\.setAttribute\('aria-label', area\.name \+/);
 assert.match(app,/chip\.dataset\.area = area\.name/);
 assert.match(app,/selectArea\(areaFilter === area\.name \? '' : area\.name\)/);
 assert.match(html,/style\.css\?v=h7422/);assert.match(html,/app\.js\?v=h7422/);
});
