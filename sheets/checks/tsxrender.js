// Sheet-check helper (client 2 validator): renders a TSX component WITHOUT a browser or React DOM.
// The TSX is transpiled with the TypeScript compiler (found through NODE_PATH or QNX_TS; nothing is installed),
// JSX becomes plain {type, props, children} objects, hooks are fakes whose state can be preset per call order.
// If TypeScript cannot be found, render() returns null and the caller marks its render part as skipped.
'use strict';
const fs = require('fs');
const path = require('path');

function loadTs() {
  const tries = [process.env.QNX_TS, 'typescript'].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch (e) { /* next */ } }
  return null;
}
const ts = loadTs();

function h(type, props, ...children) {
  const p = { ...(props || {}), children: children.flat(Infinity) };
  if (typeof type === 'function') return type(p);
  return { type, props: p };
}
const Frag = ({ children }) => ({ type: 'frag', props: { children } });

function transpile(code) {
  return ts.transpileModule(code, { compilerOptions: { jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Frag',
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
}

// fake React hooks: useState returns preset[i] for the i-th useState call when given, else the initial value
function fakeReact(preset) {
  let i = 0;
  return { useState: init => { const k = i++; const v = Object.prototype.hasOwnProperty.call(preset, k) ? preset[k] : (typeof init === 'function' ? init() : init); return [v, () => {}]; },
    useCallback: f => f, useMemo: f => f(), useEffect: () => {}, useRef: v => ({ current: v }), _reset() { i = 0; } };
}

// load a TSX file as a module; mods maps import specifiers to fake modules
function loadTsx(file, mods) {
  if (!ts) return null;
  const out = transpile(fs.readFileSync(file, 'utf8'));
  const mod = { exports: {} };
  const req = s => { if (s in mods) return mods[s]; throw new Error('sheet check: no fake for import ' + s); };
  new Function('module', 'exports', 'require', 'h', 'Frag', out)(mod, mod.exports, req, h, Frag);
  return mod.exports;
}

// evaluate one TSX expression with the given names in scope
function evalTsxExpr(expr, scope) {
  if (!ts) return undefined;
  const names = Object.keys(scope);
  const out = transpile(`module.exports = function (${names.join(', ')}) { return (${expr}); };`);
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', 'h', 'Frag', out)(mod, mod.exports, () => ({}), h, Frag);
  return mod.exports(...names.map(n => scope[n]));
}

function walk(node, fn) {
  if (node === null || node === undefined || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(n => walk(n, fn)); return; }
  fn(node);
  walk(node.props && node.props.children, fn);
}
function find(node, pred) { const r = []; walk(node, n => { if (pred(n)) r.push(n); }); return r; }
function byTestId(node, id) { return find(node, n => n.props && n.props['data-testid'] === id); }
function text(node) {
  if (node === null || node === undefined || node === false || node === true) return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  return text(node.props && node.props.children);
}
const root = path.join(__dirname, '..', '..');
module.exports = { ts, h, Frag, fakeReact, loadTsx, evalTsxExpr, walk, find, byTestId, text, root };
