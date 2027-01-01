import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir = process.argv[2];
assert(dir, 'Usage: node tools/verify-pages.mjs <built-pages-directory>');
// Validate the built artifact itself, not source files. Keep this explicit: no broad copy.
for (const name of ['index.html','bus.html','bus-classic.html']) {
  const html = fs.readFileSync(path.join(dir,name),'utf8');
  for (const match of html.matchAll(/<(?:script\b[^>]*?\bsrc|link\b[^>]*?\bhref)\s*=\s*["']([^"']+)["']/gi)) {
    const url = new URL(match[1], 'https://example.test/portal/' + name);
    if (url.origin !== 'https://example.test') continue;
    assert(url.pathname.startsWith('/portal/'), `Unexpected local path in ${name}: ${match[1]}`);
    const file = path.join(dir, decodeURIComponent(url.pathname.slice('/portal/'.length)));
    assert(fs.existsSync(file) && fs.statSync(file).isFile() && fs.statSync(file).size > 0, `Missing/empty published dependency of ${name}: ${match[1]}`);
  }
}
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
const helper=html.indexOf('src="h742.js?');
assert(helper>=0 && helper<html.indexOf('src="app.js?'), 'Helper must load synchronously before app.js');
console.log('Pages artifact entry dependencies PASS');
