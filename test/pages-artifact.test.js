const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const root = path.join(__dirname,'..');
const workflow = fs.readFileSync(path.join(root,'.github/workflows/pages.yml'),'utf8');
const files = /^\s*cp (web\/[^\n]+) dist\/$/m.exec(workflow)[1].split(' ');
function artifact(t, omit) {
  const tmp=fs.mkdtempSync(path.join(root,'pages-artifact-test-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  for(const file of files) if(file!==omit) fs.copyFileSync(path.join(root,file),path.join(tmp,path.basename(file)));
  for(const size of [192,512]) fs.writeFileSync(path.join(tmp,`icon-${size}.png`),Buffer.from(fs.readFileSync(path.join(root,`assets/icon-${size}.png.b64`),'utf8'),'base64'));
  return tmp;
}
const check = dir => cp.spawnSync(process.execPath,[path.join(root,'tools/verify-pages.mjs'),dir],{encoding:'utf8'});
test('current Pages explicit artifact serves every static dependency',t=>{
  const dir=artifact(t);
  const result=check(dir);
  assert.equal(result.status,0,result.stdout+result.stderr);
  // The old cached index asks for h742.js?v=h742, not the new ?v=h7421; both resolve to the same published file.
  const old=new URL('h742.js?v=h742','https://example.test/portal/');
  const fresh=new URL('h742.js?v=h7421','https://example.test/portal/');
  assert.equal(old.pathname,fresh.pathname);
  assert(fs.readFileSync(path.join(dir,path.basename(old.pathname)),'utf8').includes('root.MyDayH742=api'));
});
test('pre-fix missing Pages helper fails the real artifact check',t=>{
  const result=check(artifact(t,'web/h742.js'));
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/Missing\/empty published dependency.*h742\.js/);
});
