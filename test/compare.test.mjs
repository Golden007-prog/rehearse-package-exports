import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compare, snapshot } from '../skills/rehearse-package-exports/scripts/compare.mjs';

const skill = new URL('../skills/rehearse-package-exports/', import.meta.url);
const files = ['before.package', 'before.pack', 'after.package', 'after.pack', 'consumer'].map(f => fileURLToPath(new URL('examples/' + f + '.json', skill)));
const [bm,bp,am,ap,c] = files.map(f => JSON.parse(readFileSync(f, 'utf8')));
const before = snapshot(bm, bp), after = snapshot(am, ap);
const contract = (path, mode = 'import') => ({ package: bm.name, imports: [{ path, mode }] });
const one = (map, route = contract('.')) => compare(before, snapshot({ ...am, exports: map }, ap), route).rows[0];

test('sample catches two newly missing files and a preserved renamed target', () => {
  const r = compare(before, after, c);
  assert.equal(r.exitCode, 1);
  assert.deepEqual(r.rows.map(x=>x.verdict), ['preserved','regression','retargeted','preserved','regression']);
  assert.equal(r.rows[1].after.target, 'dist/index.cjs'); assert.equal(r.rows[4].after.target, 'bin/ledger.cjs');
});
test('wildcards, arrays and unmodeled conditions stay inconclusive', () => {
  assert.equal(one({'./*':'./dist/*-v2.mjs'},contract('./format')).verdict,'review');
  assert.equal(one(['./dist/index.mjs']).after.state,'unknown');
  assert.equal(one({custom:'./dist/custom.js', default:'./dist/index.mjs'}).verdict,'review');
});
test('exact key wins over wildcard and declared conditions are evaluated in order', () => {
  assert.equal(one({'./*':null,'./format':'./dist/format-v2.mjs'},contract('./format')).verdict,'retargeted');
  assert.equal(one({default:'./dist/index.mjs',import:'./empty'}).verdict,'preserved');
  assert.equal(one({import:{require:'./empty'}, default:'./dist/index.mjs'}).verdict,'preserved');
  assert.equal(one({import:null,default:'./dist/index.mjs'}).verdict,'regression');
});
test('type inference, escaping targets and uncertain legacy fallback require review', () => {
  const t = { package: bm.name, types: ['.'] };
  assert.equal(one('./dist/index.mjs',t).verdict,'review');
  for (const target of ['../index','./../index','./node_modules/demo/index.js','./%2e%2e/a','C:\\private']) assert.equal(one(target).after.state,'unknown');
  assert.equal(one(null).after.state,'unknown');
});
test('existing gaps and new subpaths are distinguished from regressions', () => {
  const baselineGap = contract('./not-there');
  assert.equal(compare(before,after,baselineGap).exitCode,3);
  assert.equal(compare(before,after,baselineGap).rows[0].verdict,'existing gap');
  assert.equal(one({'./not-there':'./dist/index.mjs'},baselineGap).verdict,'restored');
});
test('reject mismatches, duplicates, traversal, empty contracts and malformed groups', () => {
  assert.throws(()=>snapshot(am,bp)); assert.throws(()=>snapshot(bm,[...bp,...bp]));
  assert.throws(()=>snapshot(bm,[{...bp[0],files:[{path:'../secret'}]}]));
  assert.throws(()=>compare(before,after,{...c,imports:[c.imports[0],c.imports[0]]}));
  assert.throws(()=>compare(before,after,{package:c.package}));
  assert.throws(()=>compare(before,after,{package:c.package,types:null}));
  assert.throws(()=>compare(before,after,contract('./../escape')));
});
test('legacy explicit fields and scoped string bin become present', () => {
  const legacy = snapshot({ ...bm,exports:null, main:'dist/index.cjs',types:'dist/index.d.ts',bin:'bin/ledger.cjs' },bp);
  const r = compare(before,legacy,{ package:c.package,types:['.'],bins:['ledger'],imports:[{path:'.',mode:'require'}] });
  assert.equal(r.exitCode,0); assert.deepEqual(r.rows.map(row=>row.verdict),['preserved','preserved','preserved']);
});
test('CLI accepts explicit path inputs independent of cwd and returns valid JSON with CI exit status', () => {
  const flags = ['--before-manifest','--before-pack','--after-manifest','--after-pack','--contract'];
  const args = [fileURLToPath(new URL('scripts/compare.mjs',skill)), ...flags.flatMap((f,i)=>[f,files[i]])];
  const json = spawnSync(process.execPath, [...args,'--json'], { encoding:'utf8' });
  assert.equal(json.status,1); assert.equal(JSON.parse(json.stdout).rows.length,5);
  assert.match(spawnSync(process.execPath,args,{encoding:'utf8'}).stdout,/regression \| bin ledger/);
  assert.equal(spawnSync(process.execPath,args.slice(0,-2)).status,2);
});
