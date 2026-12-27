// Run from the flowmap folder: node --test tests/flowmap.test.mjs
// Needs TypeScript: npm install typescript@5 --no-save
//
// Every /api/... address in a file under ui/patterns must be reached by a flow, and flows that start in a file must
// not reach another file's address. To add a pattern, add a file with an address of its own.
// Under ui/unused, addresses that start with /api/unused- belong to mutations nothing starts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadTs, scanUi } from '../ui-scan.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), kit = path.dirname(here);
const ts = loadTs(here, kit);

function scan(project) {
  const dir = path.join(here, 'ui', project), r = scanUi(dir, ts);
  const flows = r.entries.map(e => {
    const urls = new Set(), seen = new Set();
    (function walk(id) {
      if (seen.has(id)) return; seen.add(id);
      JSON.stringify(r.nodes[id].b ?? [], (k, v) => { if (k === 'h') urls.add(v[1]); if (k === 'c' && typeof v === 'string') walk(v); return v; });
    })(e.id);
    return { title: e.title, file: r.nodes[e.id].f, urls: [...urls] };
  });
  const files = fs.readdirSync(dir).filter(f => /\.tsx?$/.test(f)).map(f => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    return { f, urls: [...new Set([...text.matchAll(/['"](\/api\/[\w-]+)['"]/g)].map(m => m[1]))] };
  });
  return { flows, files, coverage: r.coverage };
}

test('UI patterns', async t => {
  const { flows, files, coverage } = scan('patterns');
  for (const { f, urls } of files.filter(x => x.urls.length)) await t.test(f, () => {
    for (const u of urls) assert.ok(flows.some(x => x.urls.includes(u)), `no flow reaches ${u}`);
    for (const x of flows.filter(x => x.file === f)) assert.deepEqual(x.urls.filter(u => !urls.includes(u)), [], `"${x.title}" reaches another file's address`);
  });
  await t.test('nothing is reported as missed or unused', () => {
    assert.deepEqual({ missed: coverage.missed, idle: coverage.idle }, { missed: [], idle: [] });
  });
  await t.test('two pages that share a hook keep their own endpoints', () => {
    const of = n => flows.filter(x => x.file === 'shared-hook-two-pages.tsx' && x.title.startsWith(n)).flatMap(x => x.urls);
    assert.deepEqual([of('PageA'), of('PageB')], [['/api/shared-hook-a'], ['/api/shared-hook-b']]);
  });
  await t.test('menu items each keep their own endpoint', () => {
    const items = Object.fromEntries(flows.filter(x => x.file === 'actions.tsx').map(x => [x.title, x.urls]));
    assert.deepEqual(items, {
      'createItemActions: “Delete Item(s)” onSelect': ['/api/menu-delete'],
      'createItemActions: “Flag” onSelect': ['/api/menu-flag'],
      'createMoreActions: “Unmark Gift / Mark Gift” onSelect': ['/api/menu-gift'],
    });
  });
});

test('unused mutations', async t => {
  const { flows, files, coverage } = scan('unused');
  assert.deepEqual(coverage.missed, []);
  for (const { f, urls } of files.filter(x => x.urls.length)) await t.test(f, () => {
    for (const u of urls) {
      const unused = u.startsWith('/api/unused-');
      assert.equal(flows.some(x => x.urls.includes(u)), !unused, `${u} ${unused ? 'should not be' : 'is not'} in a flow`);
      assert.equal(coverage.idle.some(s => s.includes(u)), unused, `${u} ${unused ? 'is not' : 'should not be'} listed as unused`);
    }
  });
});

const dotnet = spawnSync('dotnet', ['--version']).status === 0;
test('bundled sample, API to UI', { skip: dotnet ? false : 'the .NET SDK is not installed' }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flowmap-test-'));
  try {
    const out = path.join(tmp, 'sample.html');
    const r = spawnSync(process.execPath, [path.join(kit, 'flowmap.mjs'), '--api', path.join(kit, 'sample/api'), '--ui', path.join(kit, 'sample/ui'), '--out', out], { encoding: 'utf8', cwd: tmp });
    assert.equal(r.status, 0, r.stderr);
    const report = fs.readFileSync(path.join(tmp, 'sample.report.txt'), 'utf8');
    assert.match(report, /^flows=7 functions=\d+ endpoints=4 http-linked=4 http-unmatched=0/);
    assert.match(report, /UI flows reach 4 of 4 endpoints/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
