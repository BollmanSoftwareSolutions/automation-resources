#!/usr/bin/env node
// Flowmap: maps React -> .NET -> Redis/SQL data flows into one offline HTML file.
// No AI, no network calls, nothing leaves this machine.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTs, scanUi } from './ui-scan.mjs';

const kit = path.dirname(fileURLToPath(import.meta.url));
const arg = {}; const list = { api: [], ui: [] };
for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); if (k in list) list[k].push(process.argv[++i]); else arg[k] = process.argv[++i]; }
if (!list.api.length && !list.ui.length) {
  console.log('Usage: node flowmap.mjs --api <.NET folder> [--api <another>] --ui <React folder> [--ui <another>] [--out flowmap.html] [--overrides overrides.json]');
  process.exit(1);
}
for (const d of [...list.api, ...list.ui]) if (!fs.existsSync(d)) { console.error(`Folder not found: ${d}`); process.exit(1); }
const out = path.resolve(arg.out ?? 'flowmap.html');
const ov = arg.overrides ? JSON.parse(fs.readFileSync(arg.overrides, 'utf8')) : {};
const nodes = {}, samples = {}, endpoints = [], entries = [], warnings = [];
const cover = { missed: [], idle: [], unresolved: [], uncalled: [] };
const tag = (i, pre) => pre ? JSON.parse(JSON.stringify(i), (k, v) => k === 'c' || k === 'id' ? typeof v === 'string' ? pre + v : v : v) : i;

// ---- .NET ----
if (list.api.length) {
  const src = path.join(kit, 'extractor'); let ver;
  try { ver = execFileSync('dotnet', ['--version'], { cwd: src, encoding: 'utf8' }).trim(); } catch { console.error('The .NET SDK (8 or later) is needed: "dotnet" was not found.'); process.exit(1); }
  const tfm = `net${ver.split('.')[0]}.0`, dll = path.join(src, 'bin', 'Release', tfm, 'FlowExtractor.dll');
  if (!fs.existsSync(dll) || fs.statSync(dll).mtimeMs < fs.statSync(path.join(src, 'Program.cs')).mtimeMs) {
    console.log('Building the extractor (first run only)...');
    try { execFileSync('dotnet', ['build', '-c', 'Release', '-v', 'q', '-nologo', `-p:FlowTfm=${tfm}`], { cwd: src, encoding: 'utf8', env: { ...process.env, DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1' } }); }
    catch (e) { console.error(e.stdout || e.message); process.exit(1); }
  }
  list.api.forEach((dir, i) => {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flowmap-')), 'api.json');
    execFileSync('dotnet', [dll, path.resolve(dir), tmp, ...(arg.overrides ? [path.resolve(arg.overrides)] : [])], { stdio: 'inherit' });
    const r = JSON.parse(fs.readFileSync(tmp, 'utf8')); fs.rmSync(path.dirname(tmp), { recursive: true });
    const pre = i ? `a${i}_` : '';
    for (const [k, v] of Object.entries(r.nodes)) nodes[pre + k] = tag(v, pre);
    Object.assign(samples, r.samples); warnings.push(...r.warnings);
    endpoints.push(...r.endpoints.map(e => tag(e, pre))); entries.push(...r.entries.map(e => ({ ...tag(e, pre), g: 'Background' })));
  });
}
// ---- React ----
list.ui.forEach((dir, i) => {
  let ts; try { ts = loadTs(dir, kit); } catch (e) { console.error(e.message); process.exit(1); }
  const r = scanUi(dir, ts), pre = `w${i}_`;
  for (const [k, v] of Object.entries(r.nodes)) nodes[pre + k] = tag(v, pre);
  warnings.push(...r.warnings); entries.push(...r.entries.map(e => ({ ...tag(e, pre), g: 'UI' })));
  for (const k in cover) cover[k].push(...r.coverage[k].map(s => list.ui.length > 1 ? `${r.project}: ${s}` : s));
});

// ---- same table reached through EF ("Orders") and SQL ("dbo.Orders") becomes one node; same key across repos too ----
const alias = {}, byName = {};
for (const [id, n] of Object.entries(nodes)) if (n.k === 'sql' || n.k === 'redis') (byName[n.k + n.n.toLowerCase()] ??= []).push(id);
for (const [id, n] of Object.entries(nodes)) {
  if (n.k !== 'sql' && n.k !== 'redis') continue;
  const same = byName[n.k + n.n.toLowerCase()];
  if (same[0] !== id) { alias[id] = same[0]; continue; }
  if (n.k === 'sql' && !n.n.includes('.')) { const m = Object.keys(byName).filter(k => k.startsWith('sql') && k.endsWith('.' + n.n.toLowerCase())); if (m.length === 1) alias[id] = byName[m[0]][0]; }
}

// ---- link HTTP calls to endpoints ----
const segs = u => u.replace(/^https?:\/\/[^/]*/, '').replace(/[?#].*$/, '').split('/').filter(Boolean).map(s => s.toLowerCase());
const isP = s => s.includes('{');
// A variable URL part may stand for a literal route part. That is a guess, so it needs a real literal match beside it.
// lead: the first URL part may be an unresolved base address. strict: no guesses anywhere else.
const guess = (url, route) => url.some((u, i) => i && isP(u) && !isP(route[i]));
function score(url, route, strict, lead) { // 0 = no match
  if (url.length !== route.length || !url.some((u, i) => u === route[i] && !isP(u))) return 0;
  if (strict && url.some((u, i) => isP(u) && !isP(route[i]) && !(lead && i === 0))) return 0;
  let s = 1;
  for (let i = 0; i < url.length; i++) {
    if (url[i] === route[i] && !isP(url[i])) s += 3;
    else if (isP(route[i])) s += isP(url[i]) ? 2 : 1;
    else if (isP(url[i])) s += 0.1; // a variable URL part might be a literal route part
    else return 0;
  }
  return s;
}
const ext = {}, unmatched = new Map(), guessed = new Set(); let matched = 0;
function link([m, u], from, line) {
  const pin = ov.routes?.[`${m} ${u}`]; if (pin) [m, u] = [pin.split(' ')[0], pin.split(' ').slice(1).join(' ')];
  const us = segs(u); let best = null, bs = 0, ties = new Set();
  for (const e of endpoints) {
    if (e.m !== m) continue; const rs = segs(e.r);
    let s = score(us, rs) * 10;
    // a gateway or base address may add or remove leading segments
    if (!s && us.length > rs.length && rs.length) s = score(us.slice(-rs.length), rs, true);
    if (!s && rs.length > us.length && us.length && us.some(q => !isP(q))) s = score(us, rs.slice(-us.length), true, true);
    if (!s || rs.every(isP) || s < bs) continue;
    if (s > bs) { bs = s; best = e; ties = new Set(); }
    ties.add(e.id);
  }
  if (best) {
    matched++; const rs = segs(best.r);
    if (!pin && us.length === rs.length && guess(us, rs)) guessed.add(`Best guess: ${m} ${u} (${from.f}:${line}) linked to ${best.m} ${best.r}. Pin it in overrides.json if wrong.`);
    else if (!pin && ties.size > 1) guessed.add(`Best guess: ${m} ${u} (${from.f}:${line}) fits ${ties.size} endpoints equally well; linked to the first, ${best.m} ${best.r}.`);
    return best.id;
  }
  const k = `${m} ${u}`; if (!unmatched.has(k)) unmatched.set(k, `${from.f}:${line}`);
  let host = /^https?:\/\/([^/]+)/.exec(u)?.[1] ?? 'Unmatched HTTP';
  if (!ext[k]) { ext[k] = 'x' + (Object.keys(ext).length + 1); nodes[ext[k]] = { n: k, k: 'http', p: host }; }
  return ext[k];
}
function each(items, fn) {
  for (const i of items ?? []) { fn(i); for (const k of ['t', 'e', 'b', 'try', 'lam']) if (Array.isArray(i[k])) each(i[k], fn); for (const c of i.cs ?? i.ca ?? []) each(c.b, fn); if (i.cs && i.ca) each(i.ca.flatMap(c => c.b), fn); }
}
for (const n of Object.values({ ...nodes })) each(n.b, i => { if (i.h) { i.c = link(i.h, n, i.l); i.op = i.h.slice(0, 2).join(' '); i.net = true; if (i.h[2]) i.ax = true; delete i.h; } if (alias[i.c]) i.c = alias[i.c]; });

// ---- what reaches data or the network ----
const io = new Set(Object.keys(nodes).filter(k => ['sql', 'redis', 'http', 'state'].includes(nodes[k].k)));
const hard = new Set([...io].filter(k => nodes[k].k !== 'state'));
for (const set of [io, hard]) for (let grew = true; grew;) {
  grew = false;
  for (const [id, n] of Object.entries(nodes)) if (!set.has(id)) { let hit = false; each(n.b, i => { if (set.has(i.c) || i.net) hit = true; }); if (hit) { set.add(id); grew = true; } }
}
for (const id of io) nodes[id].io = 1;

const flows = [
  ...entries.filter(e => e.g === 'UI' && hard.has(e.id)),
  ...endpoints.map(e => ({ id: e.id, title: `${e.m} ${e.r}`, g: 'API' })),
  ...entries.filter(e => e.g !== 'UI'),
];
// ---- drop anything no flow can reach ----
const keep = new Set(), q = flows.map(f => f.id);
while (q.length) { const id = q.pop(); if (keep.has(id)) continue; keep.add(id); each(nodes[id].b, i => i.c && q.push(i.c)); }
for (const id of Object.keys(nodes)) if (!keep.has(id)) delete nodes[id];
const used = new Set(); for (const n of Object.values(nodes)) { (n.a ?? []).forEach(a => used.add(a[1])); used.add(n.r); each(n.b, i => { used.add(typeof i.t === 'string' ? i.t : null); used.add(i.r); }); }
for (const k of Object.keys(samples)) if (!used.has(k)) delete samples[k];

// ---- coverage: which endpoints the UI flows reach ----
let coverage = null;
if (list.ui.length) {
  const seen = new Set(), go = flows.filter(f => f.g === 'UI').map(f => f.id);
  while (go.length) { const id = go.pop(); if (seen.has(id)) continue; seen.add(id); each(nodes[id].b, i => i.c && go.push(i.c)); }
  const api = flows.map((f, i) => ({ ...f, i })).filter(f => f.g === 'API');
  coverage = { total: api.length, unreached: api.filter(f => !seen.has(f.id)).map(f => f.i), ...cover };
}

if (!flows.length) warnings.push('No flows found. Check that the folders are right.');
warnings.push(...guessed);
for (const [u, at] of unmatched) warnings.push(`No endpoint matched ${u} (${at}).`);
const data = { v: 1, title: arg.title ?? 'Flowmap', at: new Date().toISOString(), flows, nodes, samples: { ...samples, ...(ov.samples ?? {}) }, warnings, coverage };
const json = JSON.stringify(data);
const html = fs.readFileSync(path.join(kit, 'viewer.html'), 'utf8').replace(/(<script id="flow-data" type="application\/json">)[\s\S]*?(<\/script>)/, (_, a, b) => a + json.replace(/</g, '\\u003c') + b);
fs.writeFileSync(out, html);
const report = [`flows=${flows.length} functions=${Object.keys(nodes).length} endpoints=${endpoints.length} http-linked=${matched} http-unmatched=${unmatched.size}`, ...warnings.map(w => '- ' + w)];
if (coverage) {
  const part = (title, l) => { if (l.length) report.push('', `${title}: ${l.length}`, ...l.map(s => '- ' + s)); };
  report.push('', `Coverage: UI flows reach ${coverage.total - coverage.unreached.length} of ${coverage.total} endpoints`);
  part('API calls in the UI code that no flow reaches (likely gaps in the map)', cover.missed);
  part('API functions that look used, but the call could not be followed', cover.unresolved);
  part('API calls in mutations that nothing seems to start (probably unused)', cover.idle);
  part('API functions with no caller found (probably unused)', cover.uncalled);
  part('Endpoints no UI flow reaches', coverage.unreached.map(i => flows[i].title));
}
fs.writeFileSync(out.replace(/\.html$/, '') + '.report.txt', report.join('\n') + '\n');
console.log(`${report.slice(0, 1 + warnings.length).join('\n')}${coverage ? `\nCoverage: UI flows reach ${coverage.total - coverage.unreached.length} of ${coverage.total} endpoints; ${cover.missed.length + cover.unresolved.length} API calls in the UI code are not in any flow. Details are in the report.` : ''}\nWrote ${out} (${Math.round(html.length / 1024)} KB)`);
