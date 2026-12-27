// React scanner. Uses the TypeScript compiler already present in your repo's node_modules.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

export function loadTs(uiDir, kitDir) {
  const tried = [];
  for (const base of [uiDir, kitDir]) {
    for (let d = path.resolve(base); ; d = path.dirname(d)) {
      try {
        const ts = createRequire(path.join(d, 'x.js'))('typescript');
        if (typeof ts.createProgram === 'function' && ts.SyntaxKind) return ts;
        tried.push(`${ts.version} in ${d} has no JavaScript API`);
      } catch { /* keep looking */ }
      if (d === path.dirname(d)) break;
    }
  }
  throw new Error('TypeScript compiler not found' + (tried.length ? ` (${tried[0]})` : '') + `.\nRun "npm install" in the UI project, or "npm install typescript@5" in ${kitDir}.`);
}

export function scanUi(uiDir, ts) {
  uiDir = path.resolve(uiDir);
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (!/^(node_modules|dist|build|coverage|public|\..*|__tests__|__mocks__|e2e|cypress)$/.test(e.name)) walk(f); }
      else if (/\.(tsx?|jsx?)$/.test(e.name) && !/\.(test|spec|stories|d)\.\w+$|\.config\.\w+$/.test(e.name)) files.push(f);
    }
  })(uiDir);
  let opts = {};
  for (const c of ['tsconfig.app.json', 'tsconfig.json', 'jsconfig.json']) {
    const f = path.join(uiDir, c);
    if (!fs.existsSync(f)) continue;
    const r = ts.readConfigFile(f, ts.sys.readFile);
    if (r.config) opts = ts.parseJsonConfigFileContent(r.config, ts.sys, uiDir).options;
    if (opts.paths) break;
  }
  const program = ts.createProgram(files, { ...opts, allowJs: true, checkJs: false, noEmit: true, skipLibCheck: true, types: [], noLib: true, jsx: ts.JsxEmit.Preserve, composite: false, incremental: false });
  const ck = program.getTypeChecker();
  const K = ts.SyntaxKind;
  const project = (() => { try { return JSON.parse(fs.readFileSync(path.join(uiDir, 'package.json'))).name || 'ui'; } catch { return path.basename(uiDir); } })();
  const nodes = {}, entries = [], ids = new Map(), warnings = new Set();
  const walkedCalls = new Set(), walkedFns = new Set(), walkedHttp = new Set(); // what the flows went through, for the coverage check
  const isFn = n => n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n));
  const txt = (n, m = 110) => { const s = n.getText().replace(/\s+/g, ' '); return s.length > m ? s.slice(0, m - 1) + '…' : s; };
  const line = n => n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const rel = n => path.relative(uiDir, n.getSourceFile().fileName).replace(/\\/g, '/');
  const strip = e => { while (e && (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(e)) || e.kind === K.TypeAssertionExpression)) e = e.expression; return e; };
  const isAsync = f => !!f.modifiers?.some(m => m.kind === K.AsyncKeyword);
  const calleeName = c => { const e = strip(c.expression); return ts.isPropertyAccessExpression(e) ? e.name.text : ts.isIdentifier(e) ? e.text : ''; };

  function decl(e) {
    e = strip(e); if (!e) return null;
    let s = ck.getSymbolAtLocation(ts.isPropertyAccessExpression(e) ? e.name : e);
    if (s && ts.isIdentifier(e) && e.parent && ts.isShorthandPropertyAssignment(e.parent)) s = ck.getShorthandAssignmentValueSymbol(e.parent);
    if (s && s.flags & ts.SymbolFlags.Alias) { try { s = ck.getAliasedSymbol(s); } catch { } }
    const d = s?.declarations?.find(q => isFn(q) || ts.isVariableDeclaration(q) || ts.isPropertyAssignment(q) || ts.isPropertyDeclaration(q) || ts.isBindingElement(q) || ts.isParameter(q) || ts.isExportAssignment(q) || ts.isShorthandPropertyAssignment(q));
    if (d && ts.isShorthandPropertyAssignment(d)) { const v = ck.getShorthandAssignmentValueSymbol(d); return v?.valueDeclaration ?? v?.declarations?.[0] ?? null; }
    if (d && ts.isExportAssignment(d)) return ts.isIdentifier(d.expression) ? decl(d.expression) : d;
    if (!d) { // a method called through an interface, e.g. IOrdersClient: use the class that implements it
      const sig = s?.declarations?.find(q => ts.isMethodSignature(q) && ts.isInterfaceDeclaration(q.parent));
      if (sig) return implOf(sig.parent.name.text)?.members.find(q => ts.isMethodDeclaration(q) && q.body && q.name.getText() === sig.name.getText()) ?? null;
    }
    return d ?? null;
  }
  let impls = null;
  function implOf(name) {
    if (!impls) {
      impls = new Map();
      for (const sf of program.getSourceFiles()) if (!sf.isDeclarationFile) (function w(n) {
        if (ts.isClassDeclaration(n)) for (const h of n.heritageClauses ?? []) if (h.token === K.ImplementsKeyword) for (const t of h.types) { const k = t.expression.getText().split('.').pop(); if (!impls.has(k)) impls.set(k, n); }
        ts.forEachChild(n, w);
      })(sf);
    }
    return impls.get(name);
  }
  // dynamic(() => import('./x')) and lazy(() => import('./x').then(m => m.Name)): the component in that file
  function lazyTarget(c) {
    const g = strip(c.arguments[0]); if (!isFn(g) || !g.body) return null;
    let b = strip(ts.isBlock(g.body) ? g.body.statements.find(ts.isReturnStatement)?.expression : g.body), name = 'default';
    if (b && ts.isCallExpression(b) && calleeName(b) === 'then' && ts.isPropertyAccessExpression(b.expression)) {
      const m = /=>[\s\S]*?\b\w+\.(\w+)/.exec(b.arguments[0]?.getText() ?? ''); if (m) name = m[1]; // m => m.Name, m => ({ default: m.Name })
      b = strip(b.expression.expression);
    }
    if (!b || !ts.isCallExpression(b) || b.expression.kind !== K.ImportKeyword || !b.arguments[0]) return null;
    const mod = ck.getSymbolAtLocation(b.arguments[0]); let s = mod && ck.getExportsOfModule(mod).find(x => x.name === name); if (!s) return null;
    if (s.flags & ts.SymbolFlags.Alias) { try { s = ck.getAliasedSymbol(s); } catch { } }
    const d = s.declarations?.[0]; return d && ts.isExportAssignment(d) ? (ts.isIdentifier(strip(d.expression)) ? fnOf(decl(d.expression)) : isFn(strip(d.expression)) ? strip(d.expression) : null) : fnOf(d);
  }
  // declaration -> the function it stands for (unwraps useCallback, memo, createAsyncThunk ...)
  function fnOf(d) {
    if (!d) return null;
    if (d.getSourceFile().isDeclarationFile) return null; // a package's typings, e.g. useQuery: there is no code to follow
    if (isFn(d)) return d;
    const i = strip(d.initializer);
    if (isFn(i)) return i;
    if (i && ts.isCallExpression(i) && /^(dynamic|lazy)$/.test(calleeName(i))) { const f = lazyTarget(i); if (f) return f; }
    if (i && ts.isCallExpression(i) && !/^use(Query|Mutation|InfiniteQuery|State|Reducer)$/.test(calleeName(i))) return i.arguments.map(strip).find(isFn) ?? null;
    if (i && ts.isIdentifier(i)) return fnOf(decl(i));
    return null;
  }
  const nameOf = f => {
    if (f.name) return f.name.getText();
    let p = f.parent; while (p && (ts.isCallExpression(p) || ts.isParenthesizedExpression(p))) p = p.parent;
    if (p && ts.isPropertyAccessExpression(p)) return '(inline)'; // load().then(() => ...)
    return p?.name?.getText?.() ?? (p && ts.isExportAssignment(p) ? path.basename(rel(f)).replace(/\.\w+$/, '') : '(inline)');
  };

  // Best-effort constant evaluation for URLs. env maps parameter names to known values.
  function ev(e, env, d = 0) {
    e = strip(e); if (!e || d > 10) return null;
    if (ts.isStringLiteralLike(e)) return e.text;
    if (ts.isTemplateExpression(e)) return e.head.text + e.templateSpans.map(s => { const v = ev(s.expression, env, d + 1); return (typeof v === 'string' ? v : `{${txt(s.expression, 40)}}`) + s.literal.text; }).join('');
    if (ts.isBinaryExpression(e)) {
      const k = e.operatorToken.kind;
      if (k === K.PlusToken) { const a = ev(e.left, env, d + 1), b = ev(e.right, env, d + 1); return typeof a !== 'string' && typeof b !== 'string' ? null : (typeof a === 'string' ? a : `{${txt(e.left, 30)}}`) + (typeof b === 'string' ? b : `{${txt(e.right, 30)}}`); }
      if (k === K.BarBarToken || k === K.QuestionQuestionToken) { const a = ev(e.left, env, d + 1); return a || (/env\b/.test(e.left.getText()) ? '' : ev(e.right, env, d + 1)); }
    }
    if (ts.isConditionalExpression(e)) return ev(e.whenTrue, env, d + 1) ?? ev(e.whenFalse, env, d + 1);
    if (/^(import\.meta\.env|process\.env|window\.\w*(config|env)\w*)\b/i.test(e.getText())) return '';
    if (ts.isObjectLiteralExpression(e)) return { obj: e, env };
    if (ts.isCallExpression(e)) {
      if (/^(encodeURIComponent|String)$/.test(e.expression.getText())) return `{${txt(e.arguments[0], 40)}}`;
      const f = fnOf(decl(e.expression)); if (!f) return null;
      const r = f.body && !ts.isBlock(f.body) ? f.body : f.body?.statements.find(ts.isReturnStatement)?.expression;
      return r ? ev(r, bind(f, e.arguments, env), d + 1) : null;
    }
    if (ts.isIdentifier(e) || ts.isPropertyAccessExpression(e)) {
      if (ts.isIdentifier(e) && env && e.text in env) return env[e.text];
      const q = decl(e); if (!q || ts.isParameter(q)) return null;
      if (q.initializer && !ts.isBindingElement(q)) return ev(q.initializer, null, d + 1);
    }
    return null;
  }
  function bind(f, args, env) {
    const o = {};
    f.parameters.forEach((p, i) => {
      const v = args[i] ? ev(args[i], env) : p.initializer ? ev(p.initializer, null) : null;
      if (ts.isIdentifier(p.name)) o[p.name.text] = v;
      else if (ts.isObjectBindingPattern(p.name) && v?.obj) for (const b of p.name.elements) o[b.name.getText()] = prop(v, (b.propertyName ?? b.name).getText());
    });
    return o;
  }
  function propNode(o, k) { return o?.obj?.properties.find(p => p.name?.getText().replace(/['"]/g, '') === k) ?? null; }
  function prop(o, k) {
    const p = propNode(o, k);
    if (p) return ts.isShorthandPropertyAssignment(p) ? (o.env?.[k] ?? null) : ev(p.initializer, o.env);
    for (const s of o?.obj?.properties ?? []) if (ts.isSpreadAssignment(s)) { const v = ev(s.expression, o.env); if (v?.obj) { const r = prop(v, k); if (r) return r; } }
    return null;
  }

  const join = (b, u) => /^https?:/.test(u) || !b ? u : b.replace(/\/$/, '') + '/' + u.replace(/^\//, '');
  // "{this.baseUrl}/api/x" -> "/api/x": the base address is only known at run time
  const noBase = u => typeof u === 'string' ? u.replace(/^\{[^}]*(base_?ur[li]|api_?ur[li]|host|origin)[^}]*\}(?=\/)/i, '') : u;
  function http(c, env) { const h = httpCall(c, env); if (h) h[1] = noBase(h[1]); return h; }
  // options passed through a wrapper: (transformed) => fetch(url, transformed). Use the options object built in the same method.
  function builtOptions(c) {
    let f = c.parent; while (f && !ts.isMethodDeclaration(f) && !ts.isFunctionDeclaration(f)) f = f.parent;
    for (const s of f?.body?.statements ?? []) if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) { const o = d.initializer && ev(d.initializer, null); if (o?.obj && propNode(o, 'method')) return o; }
    return null;
  }
  function httpCall(c, env) {
    const e = strip(c.expression), n = calleeName(c), a = c.arguments;
    const looks = u => typeof u === 'string' && (u.includes('/') || u === '');
    if (ts.isIdentifier(e) && n === 'fetch' && !fnOf(decl(e))) {
      const u = ev(a[0], env), o = a[1] ? ev(a[1], env) : null, m = prop(o, 'method');
      return [(typeof m === 'string' ? m : 'GET').toUpperCase(), looks(u) ? u : `{${txt(a[0], 50)}}`];
    }
    if (ts.isPropertyAccessExpression(e) && n === 'fetch' && a.length && !fnOf(decl(e))) { // this.http.fetch(url_, options_) in NSwag clients, window.fetch
      const u = ev(a[0], env); if (!looks(u) || u === '') return null;
      const o = (a[1] ? ev(a[1], env) : null) ?? (a[1] ? builtOptions(c) : null), m = prop(o, 'method');
      return [(typeof m === 'string' ? m : 'GET').toUpperCase(), u];
    }
    if (ts.isPropertyAccessExpression(e) && /^(get|post|put|patch|delete|del|request)$/i.test(n) && a.length) {
      if (fnOf(decl(e))) return null;
      const d = decl(e.expression), i = strip(d?.initializer);
      const base = i && ts.isCallExpression(i) && /create|extend/.test(calleeName(i)) ? prop(ev(i.arguments[0], null), 'baseURL') ?? prop(ev(i.arguments[0], null), 'prefixUrl') : null;
      if (n === 'request') { const o = ev(a[0], env) ?? builtOptions(c), u = prop(o, 'url'); return u ? [(prop(o, 'method') || 'GET').toUpperCase(), join(base, u), true] : null; }
      const u = ev(a[0], env);
      if (!(looks(u) || base != null && typeof u === 'string') || (!base && !/axios|api|http|client|ky|instance/i.test(e.expression.getText()) && !/^(\/|https?:)/.test(u))) return null;
      return [n === 'del' ? 'DELETE' : n.toUpperCase(), join(base, u), true];
    }
    if (ts.isIdentifier(e) && (n === 'axios' || n === 'ky')) {
      const o = ev(a[0], env); if (typeof o === 'string') return ['GET', o, true];
      const u = prop(o, 'url'); return u ? [(prop(o, 'method') || 'GET').toUpperCase(), u, true] : null;
    }
    return null;
  }

  function nodeFor(f, env, kind) {
    walkedFns.add(f);
    const urlish = Object.entries(env ?? {}).filter(([, v]) => typeof v === 'string' && v.includes('/') || v?.obj && propNode(v, 'method') || v?.obj && propNode(v, 'url'));
    const key = f.getSourceFile().fileName + f.pos + '|' + urlish.map(([k, v]) => k + (typeof v === 'string' ? v : v.obj.pos + v.obj.getSourceFile().fileName)).join() + '|' + scopeKey(f, env);
    if (ids.has(key)) return ids.get(key);
    const id = 'u' + (ids.size + 1); ids.set(key, id);
    const nm = nameOf(f), n = nodes[id] = { n: nm, k: kind ?? (/^use[A-Z]/.test(nm) ? 'hook' : /^[A-Z]/.test(nm) ? 'component' : 'fn'), p: project, ty: path.basename(rel(f)), f: rel(f), l: line(f) };
    if (n.k !== 'component') { const a = f.parameters.map(p => [txt(p.name, 30), null]); if (a.length) n.a = a; }
    if (n.k !== 'component' && n.k !== 'hook') n.b = body(f, env);
    return id;
  }
  function body(f, env) { const o = []; if (!f.body) return o; ts.isBlock(f.body) ? f.body.statements.forEach(s => V(s, o, env)) : ret(f.body, o, env, f.body); return o; }
  function ret(e, o, env, at) { const from = o.length; if (e) V(e, o, env); if (o.length > from && o.at(-1).c && ts.isCallExpression(strip(e))) o.at(-1).rv = true; o.push({ ret: e ? txt(e) : '', l: line(at) }); }
  const sub = (n, env) => { const o = []; if (n) V(n, o, env); return o; };
  const nm = (o, from, v) => { for (let i = o.length - 1; i >= from; i--) if (o[i].c || o[i].h) { o[i].v = v; return; } };

  function V(n, o, env) {
    if (!n || isFn(n) || ts.isTypeNode(n) || ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) return;
    if (ts.isIfStatement(n)) { V(n.expression, o, env); const t = sub(n.thenStatement, env), e = sub(n.elseStatement, env); if (t.length || e.length) o.push({ if: txt(n.expression), l: line(n), t, ...(e.length && { e }) }); return; }
    if (ts.isConditionalExpression(n)) { V(n.condition, o, env); const t = sub(n.whenTrue, env), e = sub(n.whenFalse, env); if (t.length || e.length) o.push({ if: txt(n.condition), l: line(n), t, ...(e.length && { e }) }); return; }
    if (ts.isBinaryExpression(n) && [K.AmpersandAmpersandToken, K.BarBarToken, K.QuestionQuestionToken].includes(n.operatorToken.kind)) {
      V(n.left, o, env); const t = sub(n.right, env);
      if (t.length) o.push({ if: (n.operatorToken.kind === K.AmpersandAmpersandToken ? '' : 'not ') + txt(n.left, 60), l: line(n), t }); return;
    }
    if (ts.isTryStatement(n)) { const b = sub(n.tryBlock, env); if (b.length) o.push({ try: b, l: line(n), ...(n.catchClause && { ca: [{ n: 'Exception', l: line(n.catchClause), b: sub(n.catchClause.block, env) }] }) }); V(n.finallyBlock, o, env); return; }
    if (ts.isReturnStatement(n)) return ret(n.expression, o, env, n);
    if (ts.isThrowStatement(n)) { V(n.expression, o, env); o.push({ thr: ts.isNewExpression(n.expression) ? n.expression.expression.getText() : 'Error', x: txt(n.expression), l: line(n) }); return; }
    if (ts.isIterationStatement(n, false)) { if (n.expression) V(n.expression, o, env); const b = sub(n.statement, env); if (b.length) o.push({ lp: 'loop ' + txt(n.expression ?? n.condition ?? n, 50), l: line(n), b }); return; }
    if (ts.isSwitchStatement(n)) { const cs = n.caseBlock.clauses.map(c => { const b = []; c.statements.forEach(s => V(s, b, env)); return { n: c.expression ? txt(c.expression, 40) : 'default', b }; }); if (cs.some(c => c.b.length)) o.push({ sw: txt(n.expression), l: line(n), cs }); return; }
    if (ts.isVariableDeclaration(n)) { const f = o.length; V(n.initializer, o, env); if (n.initializer) nm(o, f, txt(n.name, 40)); return; }
    if (ts.isCallExpression(n)) return call(n, o, env);
    if (ts.isNewExpression(n) && n.expression.getText() === 'Promise' && isFn(strip(n.arguments?.[0]))) { o.push(...body(strip(n.arguments[0]), keep(env)).filter(i => i.ret === undefined)); return; }
    ts.forEachChild(n, c => V(c, o, env));
  }

  // ---- where a value comes from: follows variables, hook results, hook parameters, context and component props ----
  // Returns { n: function | object literal | useMutation call, env }, plus run: true for its mutate function.
  // alt holds the other possible values, e.g. of isNew ? add : update.
  const SCOPE = Symbol('scope'); // env[SCOPE]: parameter declaration -> { n: argument, env } for custom hooks
  const localFn = c => fnOf(decl(c.expression));
  const returned = f => f?.body && ts.isBlock(f.body) ? f.body.statements.findLast(ts.isReturnStatement)?.expression : f?.body;
  const scoped = (f, args, env) => { const m = new Map(env?.[SCOPE]); f.parameters.forEach((p, i) => args[i] ? m.set(p, { n: args[i], env }) : m.delete(p)); return { [SCOPE]: m }; };
  const keep = env => env?.[SCOPE] ? { [SCOPE]: env[SCOPE] } : {};
  const flat = v => v ? [v, ...(v.alt ?? [])] : [];
  function both(a, b) { if (!a || !b) return a ?? b ?? null; const l = flat(a); for (const x of flat(b)) if (!l.some(y => y.n === x.n && !y.run === !x.run)) l.push(x); return { ...a, alt: l.slice(1) }; }
  let fuel = 0;
  function origin(e, env) { fuel = 1000; return val(e, env, 0); }
  function val(e, env, d) {
    e = strip(e); if (!e || d > 14 || --fuel < 0) return null;
    if (isFn(e) || ts.isObjectLiteralExpression(e)) return { n: e, env };
    if (ts.isConditionalExpression(e)) return both(val(e.whenTrue, env, d + 1), val(e.whenFalse, env, d + 1));
    if (ts.isBinaryExpression(e)) {
      const k = e.operatorToken.kind;
      if (k === K.AmpersandAmpersandToken) return val(e.right, env, d + 1);
      return k === K.BarBarToken || k === K.QuestionQuestionToken ? both(val(e.left, env, d + 1), val(e.right, env, d + 1)) : null;
    }
    if (ts.isCallExpression(e)) {
      const n = calleeName(e), a = e.arguments, f = localFn(e);
      if (f) return val(returned(f), scoped(f, a, env), d + 1);
      if (n === 'useMutation') return { n: e, env, mut: true };
      if (n === 'useRef') return { n: e, env, ref: true };
      if (n === 'useMemo') { const g = strip(a[0]); return isFn(g) ? val(returned(g), env, d + 1) : null; }
      if (/^(useContext|use)$/.test(n) && a[0]) return val(provided(decl(a[0])), {}, d + 1);
      if (/^(query|mutation|infiniteQuery)Options$/.test(n)) return val(a[0], env, d + 1);
      const g = a.map(strip).find(isFn); if (g) return { n: g, env }; // useCallback(fn), debounce(fn)
      return /^(handleSubmit|debounce|throttle|useCallback|useEffectEvent)$/.test(n) && a[0] ? val(a[0], env, d + 1) : null;
    }
    if (ts.isIdentifier(e)) return valDecl(decl(e), env, d + 1);
    if (ts.isPropertyAccessExpression(e)) { const b = val(e.expression, env, d + 1); return (b && member(b, e.name.text, d + 1)) ?? valDecl(decl(e), env, d + 1); }
    return null;
  }
  function valDecl(q, env, d) {
    if (!q || q.getSourceFile().isDeclarationFile) return null;
    if (isFn(q)) return { n: q, env };
    if (ts.isParameter(q)) { const s = env?.[SCOPE]?.get(q); return s ? (s.more ?? []).reduce((v, m) => both(v, val(m.n, m.env, d + 1)), val(s.n, s.env, d + 1)) : propsOf(q); }
    if (ts.isBindingElement(q)) {
      if (!ts.isObjectBindingPattern(q.parent)) return null;
      const b = valDecl(q.parent.parent, env, d + 1);
      return b && (q.dotDotDotToken ? b : member(b, (q.propertyName ?? q.name).getText(), d + 1));
    }
    return q.initializer ? val(q.initializer, env, d + 1) : null;
  }
  function member(b, k, d) { return flat(b).reduce((r, x) => both(r, member1(x, k, d)), null); }
  function member1(b, k, d) {
    if (d > 14 || --fuel < 0) return null;
    if (b.mut) return !b.run && /^mutate(Async)?$/.test(k) ? { n: b.n, env: b.env, mut: true, run: true } : null;
    if (b.ref) { // ref.current = fn wins over useRef(initial)
      if (k !== 'current') return null;
      if (!refSets) indexRefs();
      return (refSets.get(b.n.parent) ?? []).reduce((r, x) => both(r, val(x, b.env, d + 1)), null) ?? val(b.n.arguments[0], b.env, d + 1);
    }
    if (b.jsx) { // on... props written out are flows of their own; spread ones are not
      let all = null;
      for (const at of b.jsx) for (const p of [...at.properties].reverse()) {
        if (!ts.isJsxSpreadAttribute(p) && /^on[A-Z]/.test(k)) { if (p.name.getText() === k) break; continue; }
        const v = ts.isJsxSpreadAttribute(p) ? val(p.expression, {}, d + 1) : p.name.getText() === k && p.initializer && ts.isJsxExpression(p.initializer) ? val(p.initializer.expression, {}, d + 1) : null;
        const r = v && ts.isJsxSpreadAttribute(p) ? member(v, k, d + 1) : v; if (r) { all = both(all, r); break; }
      }
      return all;
    }
    if (!ts.isObjectLiteralExpression(b.n)) return null;
    for (const p of [...b.n.properties].reverse()) {
      if (ts.isSpreadAssignment(p)) { const s = val(p.expression, b.env, d + 1), r = s && member(s, k, d + 1); if (r) return r; continue; }
      if (p.name?.getText().replace(/['"]/g, '') !== k) continue;
      return isFn(p) ? { n: p, env: b.env } : ts.isShorthandPropertyAssignment(p) ? valDecl(shorthand(p), b.env, d + 1) : val(p.initializer, b.env, d + 1);
    }
    return null;
  }
  const shorthand = p => decl(p.name);
  let jsxUse = null, ctxValue = null, refSets = null;
  function indexRefs() {
    refSets = new Map();
    for (const sf of program.getSourceFiles()) if (!sf.isDeclarationFile) (function w(n) {
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken && ts.isPropertyAccessExpression(n.left) && n.left.name.text === 'current') { const d = decl(n.left.expression); if (d) refSets.has(d) ? refSets.get(d).push(n.right) : refSets.set(d, [n.right]); }
      ts.forEachChild(n, w);
    })(sf);
  }
  function indexJsx() {
    jsxUse = new Map(); ctxValue = new Map();
    for (const sf of program.getSourceFiles()) if (!sf.isDeclarationFile) (function w(n) {
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
        const tag = n.tagName, isProv = ts.isPropertyAccessExpression(tag) && tag.name.text === 'Provider';
        const v = n.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.getText() === 'value')?.initializer;
        const d = isProv || v || /^[A-Z]/.test(tag.getText()) ? decl(isProv ? tag.expression : tag) : null;
        if (d && v && ts.isJsxExpression(v) && !ctxValue.has(d)) ctxValue.set(d, v.expression);
        const f = isProv ? null : fnOf(d); if (f) jsxUse.has(f) ? jsxUse.get(f).push(n.attributes) : jsxUse.set(f, [n.attributes]);
      }
      ts.forEachChild(n, w);
    })(sf);
  }
  function provided(ctx) { if (!jsxUse) indexJsx(); return ctxValue.get(ctx); }
  function propsOf(q) { if (!jsxUse) indexJsx(); const u = q.parent.parameters?.[0] === q && jsxUse.get(q.parent); return u ? { jsx: u } : null; }
  // Buttons made by a helper or hook, e.g. rowActions({ onDelete }): its parameters come from the places that call it
  let callUse = null;
  function callsOf(f) {
    if (!callUse) {
      callUse = new Map();
      for (const sf of program.getSourceFiles()) if (!sf.isDeclarationFile) (function w(c) { if (ts.isCallExpression(c)) { const g = localFn(c); if (g) callUse.has(g) ? callUse.get(g).push(c) : callUse.set(g, [c]); } ts.forEachChild(c, w); })(sf);
    }
    return callUse.get(f) ?? [];
  }
  function callers(n, seen = new Set()) {
    const m = new Map();
    for (let f = n.parent; f; f = f.parent) if (isFn(f) && callsOf(f).length && !seen.has(f)) {
      const up = new Set(seen).add(f), from = new Map(); // the caller may only pass on its own parameters, so look at its callers too
      const envOf = c => from.get(c) ?? from.set(c, up.size > 5 ? {} : callers(c, up)).get(c);
      f.parameters.forEach((p, i) => { const a = callUse.get(f).filter(c => c.arguments[i]).map(c => ({ n: c.arguments[i], env: envOf(c) })); if (a.length) m.set(p, { ...a[0], more: a.slice(1) }); });
    }
    return m.size ? { [SCOPE]: m } : {};
  }
  // does this value hold a function or a mutation?
  const carries = v => flat(v).some(x => x.mut || x.ref || x.n && (isFn(x.n) || ts.isObjectLiteralExpression(x.n) && x.n.properties.some(q => ts.isSpreadAssignment(q) || isFn(q) || flat(member(x, q.name.getText().replace(/['"]/g, ''), 0)).some(y => y.mut || y.ref || y.n && isFn(y.n)))));
  // The part of a scope that can change what function f does: options of a surrounding custom hook that carry functions
  function scopeKey(f, env) {
    const s = []; for (const [p, a] of env?.[SCOPE] ?? []) {
      const g = p.parent; if (g.getSourceFile() !== f.getSourceFile() || g.pos > f.pos || g.end < f.end) continue;
      const v = origin(a.n, a.env);
      if (carries(v)) s.push(p.pos + '=' + flat(v).filter(x => x.n).map(x => x.n.getSourceFile().fileName + x.n.pos + (x.run ? '!' : '')).join('/'));
    }
    return s.join();
  }

  const optFn = (o, k) => { const p = propNode(o, k); if (!p) return null; if (isFn(p)) return p; const i = ts.isShorthandPropertyAssignment(p) ? null : strip(p.initializer); return isFn(i) ? i : i && fnOf(decl(i)); };
  // useMutation({...}) or useMutation(fn, {...}). Each part is { n: function, env }.
  function queryParts(c, env) { return parts(c.arguments.map(a => origin(a, env)).filter(Boolean)); }
  function parts(vs) {
    const o = vs.filter(v => v.n && ts.isObjectLiteralExpression(v.n));
    const get = k => { for (const v of o) { fuel = 300; const r = member(v, k, 0); if (r?.n && isFn(r.n)) return r; } return null; };
    return { main: get('mutationFn') ?? get('queryFn') ?? vs.find(v => v.n && isFn(v.n)) ?? null, after: ['onSuccess', 'onSettled'].map(get).filter(Boolean), err: get('onError') };
  }
  // useQueries({ queries: [...] }) and useQueries({ queries: ids.map(id => ({...})) })
  function queriesParts(c, env) {
    const p = propNode(ev(c.arguments[0], null), 'queries'), q = p && ts.isPropertyAssignment(p) ? strip(p.initializer) : null;
    const items = !q ? [] : ts.isArrayLiteralExpression(q) ? [...q.elements] : ts.isCallExpression(q) && calleeName(q) === 'map' ? [returned(strip(q.arguments[0]))] : [];
    return items.map(i => origin(i, env)).filter(Boolean).map(v => parts([v]));
  }
  // RTK Query: useGetOrderQuery -> endpoints.getOrder
  let rtk = null;
  function rtkEndpoint(hook) {
    const m = /^use(Lazy)?([A-Z]\w*?)(Query|Mutation)$/.exec(hook); if (!m) return null;
    if (!rtk) {
      rtk = {};
      for (const sf of program.getSourceFiles()) if (!sf.isDeclarationFile) (function w(n, base) {
        if (ts.isCallExpression(n) && calleeName(n) === 'fetchBaseQuery') rtk.$base = prop(ev(n.arguments[0], null), 'baseUrl') ?? '';
        if (ts.isPropertyAssignment(n)) { const i = strip(n.initializer); if (i && ts.isCallExpression(i) && /^(query|mutation)$/.test(calleeName(i)) && ts.isPropertyAccessExpression(i.expression)) rtk[n.name.getText()] = i; }
        ts.forEachChild(n, w);
      })(sf);
    }
    const c = rtk[m[2][0].toLowerCase() + m[2].slice(1)]; if (!c) return null;
    const q = optFn(ev(c.arguments[0], null), 'query'); if (!q) return null;
    const r = q.body && !ts.isBlock(q.body) ? q.body : q.body?.statements.find(ts.isReturnStatement)?.expression;
    const v = ev(r, {}); const u = typeof v === 'string' ? v : prop(v, 'url');
    return u ? [((typeof v !== 'string' && prop(v, 'method')) || 'GET').toUpperCase(), join(rtk.$base, u), true] : null;
  }
  function hookVar(e) { // variable that came from useMutation / RTK / useState
    e = strip(e); const isMut = ts.isPropertyAccessExpression(e) && /^mutate(Async)?$/.test(e.name.text);
    const d = decl(isMut ? e.expression : e); if (!d) return null;
    const vd = ts.isBindingElement(d) ? d.parent.parent : d;
    const i = strip(vd.initializer); if (!i || !ts.isCallExpression(i)) return null;
    return { c: i, name: calleeName(i), idx: ts.isBindingElement(d) && ts.isArrayBindingPattern(d.parent) ? d.parent.elements.indexOf(d) : -1, isMut, bound: ts.isBindingElement(d) ? (d.propertyName ?? d.name).getText() : '' };
  }
  function runParts(p, o, args, env, at) {
    if (args[1]) { const x = parts(flat(origin(args[1], env))); p = { ...p, after: [...p.after, ...x.after], err: p.err ?? x.err }; } // mutate(value, { onSuccess })
    const inner = []; if (p.main) inner.push({ c: nodeFor(p.main.n, { ...bind(p.main.n, args, env), ...keep(p.main.env) }), l: line(at) });
    p.after.forEach(f => inner.push({ c: nodeFor(f.n, keep(f.env)), l: line(f.n), via: 'onSuccess' }));
    p.err ? o.push({ try: inner, l: line(at), ca: [{ n: 'Exception', l: line(p.err.n), b: [{ c: nodeFor(p.err.n, keep(p.err.env)), l: line(p.err.n), via: 'onError' }] }] }) : o.push(...inner);
  }

  // Runs what a value stands for: mutations and functions. With several possible values, shows them as alternatives.
  function runVal(v, o, args, env, at, more) {
    const l = flat(v).filter(x => x.run || !x.mut && !x.ref && x.n && isFn(x.n)); if (!l.length) return false;
    const cs = l.map(x => {
      const b = [];
      if (x.run) runParts(queryParts(x.n, x.env), b, args, env, at);
      else b.push({ c: nodeFor(x.n, { ...bind(x.n, args, env), ...argScope(x.n, args, x.env, env) }), l: line(at), ...more });
      return { n: x.mut ? x.n.parent.name?.getText() ?? 'mutation' : nameOf(x.n), b };
    });
    cs.length === 1 ? o.push(...cs[0].b) : o.push({ sw: 'depends on where it is used', l: line(at), cs });
    return true;
  }
  // scope for a call: arguments that hold functions or mutations. Inline functions are followed at the call itself.
  function argScope(f, args, own, env) {
    const m = new Map(own?.[SCOPE]);
    f.parameters.forEach((p, i) => { m.delete(p); const a = args[i]; if (a && !isFn(strip(a)) && carries(origin(a, env))) m.set(p, { n: a, env }); });
    return m.size ? { [SCOPE]: m } : {};
  }

  // The scope function f was created in when reached through e, e.g. go in: const { go } = useActions({ remove })
  const madeIn = (f, e, env) => flat(origin(e, env)).find(x => x.n === f)?.env ?? env;

  function call(c, o, env) {
    walkedCalls.add(c);
    const e = strip(c.expression), n = calleeName(c);
    if (n === 'catch' && ts.isPropertyAccessExpression(e) && c.arguments.length) { // promise.catch(handler): runs only on failure
      const t = [], b = []; V(e.expression, t, env); handler(c.arguments[0], b, c);
      if (t.length) o.push({ try: t, l: line(c), ca: [{ n: 'Exception', l: line(c.arguments[0]), b }] }); return;
    }
    if (n === 'addEventListener' && c.arguments.length > 1) { const t = []; handler(c.arguments[1], t, c, env); if (t.length) o.push({ if: `on ${txt(c.arguments[0], 40)}`, l: line(c), t }); return; }
    if (ts.isCallExpression(e)) { walkedCalls.add(e); handler(e, o, c, env); return; }
    if (ts.isPropertyAccessExpression(e)) V(e.expression, o, env);
    const h = http(c, env); const lam = [];
    for (const a of c.arguments) { const s = strip(a); if (isFn(s)) { if (!/^(setTimeout|addEventListener|useEffect)$/.test(n) || n === 'setTimeout') lam.push(...body(s, {}).filter(i => i.ret === undefined)); } else V(a, o, env); }
    if (h) { walkedHttp.add(c); o.push({ h, l: line(c) }); return; }
    if (/^(fetch|prefetch|ensure)(Infinite)?Query(Data)?$/.test(n) && ts.isPropertyAccessExpression(e) && !fnOf(decl(e))) { const p = queryParts(c, env); if (p.main) return runParts(p, o, [], env, c); }
    const hv = hookVar(e);
    if (hv) {
      if (hv.name === 'useState' && hv.idx === 1) {
        const a = strip(c.arguments[0]);
        if (a && !ts.isLiteralExpression(a) && ![K.TrueKeyword, K.FalseKeyword, K.NullKeyword].includes(a.kind)) {
          const comp = nameOf(owner(hv.c)), key = 'state' + hv.c.getSourceFile().fileName + hv.c.pos;
          if (!ids.has(key)) { const id = 'u' + (ids.size + 1); ids.set(key, id); nodes[id] = { n: hv.c.parent.name.elements[0]?.name?.getText() ?? 'state', k: 'state', p: project, ty: comp + ' state', f: rel(hv.c), l: line(hv.c) }; }
          o.push({ c: ids.get(key), l: line(c), op: n, w: txt(a, 60) });
        }
        return;
      }
      if (/^useMutation$/.test(hv.name) && (hv.isMut || /^mutate/.test(hv.bound))) return runParts(queryParts(hv.c, env), o, c.arguments, env, c);
      const r = hv.idx === 0 || hv.isMut ? rtkEndpoint(hv.name) : null; if (r) { o.push({ h: r, l: line(c) }); return; }
      const m = origin(e, env); if (m?.run) return runVal(m, o, c.arguments, env, c);
      // function returned from a custom hook, e.g. const { save } = useOrders()
      if (hv.bound && /^use[A-Z]/.test(hv.name)) {
        const hf = fnOf(decl(hv.c.expression)); const r2 = hf?.body && ts.isBlock(hf.body) ? hf.body.statements.find(ts.isReturnStatement)?.expression : hf?.body;
        const ob = strip(r2); const p = ob && ts.isObjectLiteralExpression(ob) ? ob.properties.find(q => q.name?.getText() === hv.bound) : null;
        const d = p && (isFn(p) ? p : ts.isShorthandPropertyAssignment(p) ? ck.getShorthandAssignmentValueSymbol(p)?.valueDeclaration : isFn(strip(p.initializer)) ? strip(p.initializer) : decl(p.initializer));
        const f = fnOf(d); if (f) { o.push({ c: nodeFor(f, { ...bind(f, c.arguments, env), ...argScope(f, c.arguments, madeIn(f, e, env), env) }), l: line(c), via: hv.name }); return; }
      }
    }
    const f = fnOf(decl(e));
    if (f && !/^use[A-Z]/.test(n)) { o.push({ c: nodeFor(f, { ...bind(f, c.arguments, env), ...argScope(f, c.arguments, madeIn(f, e, env), env) }), l: line(c), ...(lam.length && { lam }) }); return; }
    if (f && env === HOOK) return;
    const v = !f && (ts.isIdentifier(e) || ts.isPropertyAccessExpression(e)) ? origin(e, env) : null;
    if (runVal(v, o, c.arguments, env, c, lam.length && { lam })) return;
    if (/^(then|finally|forEach|map|all|dispatch|setTimeout|startTransition|unwrap)$/.test(n) || lam.length) o.push(...lam);
  }
  // whatever a handler prop, or an argument that is itself a handler, ends up running
  function handler(e, o, at, env = {}) {
    e = strip(e); if (!e) return;
    if (ts.isConditionalExpression(e)) { const t = [], x = []; handler(e.whenTrue, t, at, env); handler(e.whenFalse, x, at, env); if (t.length || x.length) o.push({ if: txt(e.condition), l: line(e), t, ...(x.length && { e: x }) }); return; }
    if (ts.isBinaryExpression(e) && [K.AmpersandAmpersandToken, K.BarBarToken, K.QuestionQuestionToken].includes(e.operatorToken.kind)) {
      const and = e.operatorToken.kind === K.AmpersandAmpersandToken, t = []; if (!and) handler(e.left, o, at, env);
      handler(e.right, t, at, env); if (t.length) o.push({ if: (and ? '' : 'not ') + txt(e.left, 60), l: line(e), t }); return;
    }
    if (isFn(e)) { o.push(...body(e, keep(env)).filter(i => i.ret === undefined)); return; }
    if (ts.isCallExpression(e)) { // form.handleSubmit(save), save.bind(null, id)
      const q = strip(e.expression), from = o.length;
      if (calleeName(e) === 'bind' && ts.isPropertyAccessExpression(q)) handler(q.expression, o, at, env); else e.arguments.forEach(a => handler(a, o, at, env));
      if (o.length === from) runVal(origin(e, env), o, [], env, at); // makeHandler(id)
      return;
    }
    if (!ts.isIdentifier(e) && !ts.isPropertyAccessExpression(e)) return;
    const f = fnOf(decl(e)); if (f) { o.push({ c: nodeFor(f, keep(madeIn(f, e, env))), l: line(at) }); return; }
    const hv = hookVar(e);
    if (/^use(ActionState|FormState)$/.test(hv?.name ?? '') && hv.idx === 1) return handler(hv.c.arguments[0], o, at, env);
    runVal(origin(e, env), o, [], env, at);
  }
  const HOOK = Object.freeze({});
  function owner(n) { let f = null; for (let p = n.parent; p; p = p.parent) if (isFn(p)) { f = p; if (/^([A-Z]|use[A-Z])/.test(nameOf(p))) return p; } return f ?? n.getSourceFile().statements[0]; }

  // work that runs when a component or hook mounts
  function onLoad(f, depth = 0, seen = new Set(), env = {}) {
    const key = f.getSourceFile().fileName + f.pos + '|' + scopeKey(f, env);
    const o = []; if (depth > 6 || seen.has(key)) return o; seen.add(key); walkedFns.add(f);
    if (!depth && isAsync(f)) return body(f, {}); // async component: its whole body runs on the server
    (function w(n) {
      if (n !== f && isFn(n)) return;
      if (ts.isCallExpression(n)) {
        const nm = calleeName(n);
        if (/^use(Layout)?Effect$/.test(nm)) { const g = strip(n.arguments[0]); if (isFn(g)) o.push(...body(g, keep(env)).filter(i => i.ret === undefined)); return; }
        if (/^use(Suspense|Prefetch)?(Infinite)?Quer(y|ies)$/.test(nm) && !localFn(n)) { for (const p of /ies$/.test(nm) ? queriesParts(n, env) : [queryParts(n, env)]) if (p.main) o.push({ c: nodeFor(p.main.n, keep(p.main.env)), l: line(n), via: nm }); return; }
        const r = /^use[A-Z]\w*Query$/.test(nm) && !/^useLazy/.test(nm) ? rtkEndpoint(nm) : null; if (r) { o.push({ h: r, l: line(n) }); return; }
        if (/^use[A-Z]/.test(nm)) { const g = fnOf(decl(n.expression)); if (g) { const ge = scoped(g, n.arguments, env), b = onLoad(g, depth + 1, seen, ge); if (b.length) { const id = nodeFor(g, ge, 'hook'); nodes[id].b = b; o.push({ c: id, l: line(n) }); } return; } }
      }
      ts.forEachChild(n, w);
    })(f.body ?? f);
    return o;
  }

  // Next.js calls every page "Page", so say which one
  const where = n => /^(page|layout|template|default|index)\.\w+$/.test(path.basename(rel(n))) ? ` (${path.dirname(rel(n))})` : '';
  const routes = files.filter(f => /[\\/]app[\\/](.*[\\/])?route\.[jt]s$/.test(f) || /[\\/]pages[\\/]api[\\/]/.test(f));
  if (routes.length) warnings.add(`${routes.length} Next.js route handler${routes.length > 1 ? 's' : ''} found (first: ${path.relative(uiDir, routes[0]).replace(/\\/g, '/')}). UI calls to them are not linked: they show as unmatched, or link straight to an API endpoint with the same route.`);
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile || !files.some(f => path.resolve(sf.fileName) === f)) continue;
    (function w(n) {
      const isRoute = isFn(n) && routes.includes(path.resolve(sf.fileName)) && /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(nameOf(n));
      if (isRoute) entries.push({ id: nodeFor(n, {}, 'fn'), title: `${nameOf(n)} route handler (${path.dirname(rel(n))})` });
      else if (isFn(n) && /^[A-Z]/.test(nameOf(n)) && !ts.isMethodDeclaration(n)) {
        const b = onLoad(n);
        if (b.length) { const id = 'u' + (ids.size + 1); ids.set('load' + sf.fileName + n.pos, id); nodes[id] = { n: nameOf(n), k: 'component', p: project, ty: path.basename(rel(n)), f: rel(n), l: line(n), b }; entries.push({ id, title: `${nameOf(n)} loads${where(n)}` }); }
      }
      if (isFn(n) && /^(generateMetadata|generateStaticParams|getServerSideProps|getStaticProps|getStaticPaths)$/.test(nameOf(n))) entries.push({ id: nodeFor(n, {}), title: `${nameOf(n)}${where(n) || ` (${rel(n)})`}` });
      if (ts.isJsxAttribute(n) && /^on[A-Z]|^(action|formAction)$/.test(n.name.getText()) && n.initializer && ts.isJsxExpression(n.initializer) && n.initializer.expression) {
        const e = strip(n.initializer.expression), ow = owner(n), comp = nameOf(ow);
        const el = n.parent.parent, tag = el.tagName.getText();
        const label = ts.isJsxOpeningElement(el) ? el.parent.children.filter(ts.isJsxText).map(t => t.text.trim()).filter(Boolean).join(' ').slice(0, 30) : '';
        const o = [];
        handler(e, o, n, callers(n));
        if (o.length) {
          const id = 'u' + (ids.size + 1); ids.set('ev' + sf.fileName + n.pos, id);
          nodes[id] = { n: `<${tag}> ${n.name.getText()}`, k: 'event', p: project, ty: comp, f: rel(n), l: line(n), b: o };
          entries.push({ id, title: `${comp}: ${label ? `“${label}”` : `<${tag}>`} ${n.name.getText()}${where(n)}` });
        }
      }
      // menu items, toast actions and the like: { label: 'Remove', onClick: () => ... }
      if ((ts.isPropertyAssignment(n) || ts.isMethodDeclaration(n)) && ts.isObjectLiteralExpression(n.parent) && /^on(Click|Select|Press|Action|Confirm|Cancel|Submit|Change)$/.test(n.name.getText())) {
        const o = []; handler(isFn(n) ? n : n.initializer, o, n, callers(n));
        if (o.length) {
          const text = e => { e = strip(e); return !e ? '' : ts.isStringLiteralLike(e) ? e.text : ts.isConditionalExpression(e) ? [text(e.whenTrue), text(e.whenFalse)].filter(Boolean).join(' / ') : ''; };
          const label = n.parent.properties.filter(p => ts.isPropertyAssignment(p) && /^(label|title|text|name)$/.test(p.name.getText())).map(p => text(p.initializer)).find(Boolean)?.slice(0, 40);
          const id = 'u' + (ids.size + 1), comp = nameOf(owner(n)); ids.set('ev' + sf.fileName + n.pos, id);
          nodes[id] = { n: `${label ?? 'item'} ${n.name.getText()}`, k: 'event', p: project, ty: comp, f: rel(n), l: line(n), b: o };
          entries.push({ id, title: `${comp}: ${label ? `“${label}”` : 'item'} ${n.name.getText()}${where(n)}` });
        }
      }
      ts.forEachChild(n, w);
    })(sf);
  }

  // ---- functions given to a hook or service that keeps them, e.g. scanner.subscribe(onScan) or useHeader({ onBack }) ----
  // Only those that reach an API call no other flow reaches: what sets them off is not visible here.
  const undo = (set, size) => { for (const x of [...(set instanceof Map ? set.keys() : set)].slice(size)) set.delete(x); };
  function registered(e, name, c) {
    const v = origin(e, callers(c)); if (!flat(v).some(x => x.run || x.n && isFn(x.n) && !x.mut)) return;
    const n0 = ids.size, c0 = walkedCalls.size, f0 = walkedFns.size, h0 = walkedHttp.size, o = [];
    handler(e, o, e, callers(c));
    if (walkedHttp.size === h0 || !o.length) { for (const id of [...ids.values()].slice(n0)) delete nodes[id]; undo(ids, n0); undo(walkedCalls, c0); undo(walkedFns, f0); return; }
    const id = 'u' + (ids.size + 1), comp = nameOf(owner(c)), to = txt(c.expression, 40); ids.set('reg' + e.getSourceFile().fileName + e.pos, id);
    nodes[id] = { n: `${name} given to ${to}`, k: 'event', p: project, ty: comp, f: rel(e), l: line(e), b: o };
    entries.push({ id, title: `${comp}: ${name} given to ${to}${where(c)}` });
  }
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile || !files.some(f => path.resolve(sf.fileName) === f)) continue;
    (function w(n) {
      if (ts.isCallExpression(n) && !/^(use(Query|Mutation|InfiniteQuery|SuspenseQuery|Queries|Effect|LayoutEffect|Callback|Memo|Ref|State|Reducer)|removeEventListener|unsubscribe|off|then|catch|finally|map|forEach|filter|find|some|every|reduce|sort|mutate|mutateAsync)$/.test(calleeName(n))) for (const a of n.arguments) {
        const s = strip(a);
        if (ts.isObjectLiteralExpression(s)) { for (const p of s.properties) if (p.name && !ts.isSpreadAssignment(p)) { const v = ts.isShorthandPropertyAssignment(p) ? p.name : isFn(p) ? p : ts.isPropertyAssignment(p) ? strip(p.initializer) : null; if (v && (isFn(v) || ts.isIdentifier(v) || ts.isPropertyAccessExpression(v))) registered(v, p.name.getText(), n); } }
        else if (ts.isIdentifier(s) || ts.isPropertyAccessExpression(s)) registered(s, txt(s, 40), n);
      }
      ts.forEachChild(n, w);
    })(sf);
  }

  // ---- coverage: API calls in the source that no flow went through ----
  function coverage() {
    const at = n => `${rel(n)}:${line(n)}`;
    const full = f => (ts.isMethodDeclaration(f) && f.parent.name ? f.parent.name.getText() + '.' : '') + nameOf(f);
    const encl = n => { for (let p = n.parent; p; p = p.parent) if (isFn(p) && nameOf(p) !== '(inline)') return p; return null; };
    const isUi = f => !f || /^([A-Z]|use[A-Z])/.test(nameOf(f)) && !ts.isMethodDeclaration(f);
    const idle = new Map(); // calls inside a mutation that nothing seems to start
    const refs = new Map(), direct = []; // name -> places it is used
    const add = (k, n) => refs.has(k) ? refs.get(k).push(n) : refs.set(k, [n]);
    for (const sf of program.getSourceFiles()) {
      if (sf.isDeclarationFile || !files.some(f => path.resolve(sf.fileName) === f) || /from\s+['"]msw['"/]/.test(sf.text)) continue; // msw: mock handlers, not calls
      const alias = new Set();
      for (const s of sf.statements) if (ts.isImportDeclaration(s) && s.importClause) {
        if (s.importClause.name) alias.add(s.importClause.name.text);
        const b = s.importClause.namedBindings; if (b && ts.isNamedImports(b)) b.elements.forEach(e => e.propertyName && alias.add(e.name.text));
      }
      (function w(n) {
        if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n)) return;
        if (ts.isCallExpression(n) && http(n, {})) direct.push(n);
        const p = n.parent;
        if (ts.isPropertyAccessExpression(n)) add(n.name.text, n);
        else if (ts.isIdentifier(n) && !(ts.isPropertyAccessExpression(p) && p.name === n) && !(p.name === n && !ts.isShorthandPropertyAssignment(p)) && !ts.isJsxOpeningLikeElement(p) && !ts.isJsxClosingElement(p) && !ts.isExportAssignment(p)) add(alias.has(n.text) ? '*' : n.text, n);
        ts.forEachChild(n, w);
      })(sf);
    }
    const target = new Map(), resolve = n => { if (!target.has(n)) { let f = null; try { f = fnOf(decl(n)); } catch { } target.set(n, f); } return target.get(n); };
    // Can this mutation be started? Follows names out of hooks; any doubt counts as yes.
    const STATUS = /^(isPending|isLoading|isError|isSuccess|isIdle|status|error|data|variables|reset|failureCount)$/;
    function live(name, seen) { if (seen.has(name)) return false; seen.add(name); return (refs.get(name) ?? []).some(n => {
      const p = n.parent;
      if (ts.isPropertyAccessExpression(p) && p.expression === n && STATUS.test(p.name.text)) return false;
      if (ts.isShorthandPropertyAssignment(p)) return false; // { name }: its other uses are already in this list
      if (ts.isPropertyAssignment(p) && p.initializer === n) return live(p.name.getText(), seen);
      if (ts.isBindingElement(p) && p.propertyName === n) return ts.isIdentifier(p.name) ? live(p.name.text, seen) : true;
      if (ts.isVariableDeclaration(p) && p.initializer === n) return ts.isIdentifier(p.name) ? live(p.name.text, seen) : true;
      if (ts.isArrayLiteralExpression(p) && ts.isCallExpression(p.parent) && /^use[A-Z]/.test(calleeName(p.parent)) && p.parent.arguments[0] !== p) return false; // dependency list
      const f = encl(n); if (!f || isUi(f)) return true;
      const k = nameOf(f); return /Fn$|^on[A-Z]/.test(k) ? true : live(k, seen);
    }); }
    // A mutation that only leaves its hook in the result, under names no caller of the hook takes
    function dropped(v) {
      const h = encl(v); if (!h?.body || !ts.isBlock(h.body) || !/^use[A-Z]/.test(nameOf(h)) || !ts.isIdentifier(v.name)) return false;
      const r = h.body.statements.findLast(ts.isReturnStatement), ob = strip(r?.expression); if (!ob || !ts.isObjectLiteralExpression(ob)) return false;
      const keys = new Set();
      for (const n of refs.get(v.name.text) ?? []) {
        if (n.getSourceFile() !== v.getSourceFile() || n.pos < h.pos || n.end > h.end) continue;
        if (ts.isPropertyAccessExpression(n.parent) && n.parent.expression === n && STATUS.test(n.parent.name.text)) continue;
        const p = ob.properties.find(q => q.pos <= n.pos && q.end >= n.end); if (!p?.name) return false; // used inside the hook
        keys.add(p.name.getText());
      }
      return callsOf(h).every(c => {
        const d = c.parent; if (ts.isExpressionStatement(d)) return true;
        return ts.isVariableDeclaration(d) && ts.isObjectBindingPattern(d.name) && d.name.elements.every(b => !b.dotDotDotToken && !keys.has((b.propertyName ?? b.name).getText()));
      }) && (refs.get(nameOf(h)) ?? []).every(n => ts.isCallExpression(n.parent) && n.parent.expression === n && resolve(n)); // not passed around
    }
    function started(c) {
      const v = c.parent; if (!ts.isVariableDeclaration(v)) return true;
      if (dropped(v)) return false;
      if (ts.isIdentifier(v.name)) return live(v.name.text, new Set());
      return !ts.isObjectBindingPattern(v.name) || v.name.elements.some(b => b.dotDotDotToken || !ts.isIdentifier(b.name) || /^mutate(Async)?$/.test((b.propertyName ?? b.name).getText()) && live(b.name.text, new Set()));
    }
    const mutationOf = n => { for (let p = n.parent; p; p = p.parent) if (ts.isCallExpression(p) && calleeName(p) === 'useMutation' && !localFn(p)) return p; return null; };
    const missed = new Map(), uncalled = [], unresolved = [], net = new Set(), users = new Map(), todo = [];
    const push = f => { if (f && !net.has(f)) { net.add(f); todo.push(f); } };
    const holds = new Set(); // functions that make an HTTP call themselves
    for (const c of direct) { const f = encl(c); if (f) { holds.add(f); push(f); } else if (!walkedCalls.has(c)) missed.set(at(c), `${at(c)} ${txt(c, 60)}`); }
    while (todo.length) {
      const f = todo.pop(), u = [...(refs.get(nameOf(f)) ?? []), ...(refs.get('*') ?? [])].filter(n => resolve(n) === f && encl(n) !== f);
      users.set(f, u); u.forEach(n => push(encl(n)));
    }
    const isCall = n => { let p = n.parent; while (p && (ts.isParenthesizedExpression(p) || ts.isNonNullExpression(p))) p = p.parent; return p && ts.isCallExpression(p) && strip(p.expression) === n ? p : null; };
    for (const f of net) {
      for (const n of users.get(f)) {
        const c = isCall(n), by = encl(n);
        if (c && walkedCalls.has(c) || (!c || /^use[A-Z]/.test(nameOf(f))) && walkedFns.has(f)) continue;
        if (by && !isUi(by) && users.get(by)?.length) continue; // reported where that function is used
        const m = mutationOf(n); (m && !started(m) ? idle : missed).set(at(n), `${at(n)} ${by ? nameOf(by) + ' uses ' : ''}${full(f)}`);
      }
      if (!holds.has(f) || users.get(f).length || walkedFns.has(f)) continue;
      if (isUi(f) || /^(mutationFn|queryFn)$/.test(nameOf(f))) { for (const c of direct) if (encl(c) === f && !walkedCalls.has(c)) { const m = mutationOf(c); (m && !started(m) ? idle : missed).set(at(c), `${at(c)} ${nameOf(f)}: ${txt(c, 60)}`); } continue; }
      // same name used on something whose type is unknown: probably a call to this one
      const maybe = /^(get|post|put|patch|delete|request|fetch|send|call|query|load|save|create|update|remove|list)$/i.test(nameOf(f)) ? null : (refs.get(nameOf(f)) ?? []).find(n => ts.isPropertyAccessExpression(n) && !resolve(n) && !ck.getSymbolAtLocation(n.name));
      maybe ? unresolved.push(`${full(f)} (looks used at ${at(maybe)})`) : uncalled.push(`${full(f)} (${at(f)})`);
    }
    return { missed: [...missed.values()].sort(), idle: [...idle.values()].sort(), unresolved: unresolved.sort(), uncalled: uncalled.sort() };
  }
  return { project, nodes, entries, warnings: [...warnings], coverage: coverage() };
}
