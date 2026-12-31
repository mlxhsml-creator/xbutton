/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SIGNER_CODE = fs.readFileSync(path.join(__dirname, '..', 'src', 'page', 'xct-signer.js'), 'utf8');

/**
 * 用 mock DOM 运行 xct-signer.js，暴露内部函数用于断言。
 * 关键：importNode 必须被调用（深拷贝真实帧），且不再手工拼 <path> 简化层级。
 */
function loadSigner(opts) {
  const o = opts || {};
  const calls = { importNode: [], appendChild: [], setId: [] };

  function makeNode(tag, attrs) {
    return {
      tag,
      attrs: Object.assign({}, attrs || {}),
      children: [],
      id: (attrs && attrs.id) || '',
      shadowNodes: [],
      setAttribute(k, v) { this.attrs[k] = v; if (k === 'id') this.id = v; },
      getAttribute(k) { return this.attrs[k] != null ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(n) { this.children.push(n); calls.appendChild.push(n); return n; },
      remove() {},
      querySelectorAll() { return []; },
      cloneNode() { return makeNode(this.tag, this.attrs); },
    };
  }

  // 首页 HTML 里解析出的 4 个真实帧（含子节点/属性，模拟 X 改版后的深层结构）
  function makeFrame(i) {
    const f = makeNode('div', { id: `loading-x-anim-${i}`, class: 'anim-frame' });
    const svg = makeNode('svg', { viewBox: '0 0 24 24' });
    const g = makeNode('g', { transform: 'translate(1,2)' });
    const p1 = makeNode('path', { d: `M${i} 1` });
    const p2 = makeNode('path', { d: `M${i} 2` });
    g.appendChild(p1); g.appendChild(p2);
    svg.appendChild(g); f.appendChild(svg);
    return f;
  }
  const sourceFrames = o.frames != null ? o.frames : [makeFrame(0), makeFrame(1), makeFrame(2), makeFrame(3)];

  const homeDoc = {
    querySelectorAll(sel) {
      if (sel && sel.indexOf('loading-x-anim') >= 0) return sourceFrames;
      return [];
    },
  };

  const document = {
    createElement(tag) { return makeNode(tag); },
    createElementNS(ns, tag) { return makeNode(tag); },
    importNode(node, deep) {
      calls.importNode.push({ node, deep });
      // 模拟深拷贝：保留子节点与属性
      const copy = makeNode(node.tag, node.attrs);
      copy.children = deep ? node.children.slice() : [];
      return copy;
    },
    querySelector() { return o.verification ? { getAttribute: () => o.verification } : null; },
    querySelectorAll() { return []; },
    body: makeNode('body'),
    documentElement: makeNode('html'),
  };
  document.body.appendChild = document.body.appendChild.bind(document.body);

  const fakeWin = {};
  fakeWin.window = fakeWin;
  fakeWin.document = document;
  fakeWin.crypto = { randomUUID: () => 'uuid-1' };
  fakeWin.location = { origin: 'https://x.com' };
  fakeWin.addEventListener = () => {};
  fakeWin.postMessage = () => {};

  const ctx = vm.createContext({
    window: fakeWin,
    document,
    crypto: fakeWin.crypto,
    location: fakeWin.location,
    setTimeout: (fn) => { return 1; },
    clearTimeout: () => {},
    DOMParser: function () { this.parseFromString = () => homeDoc; },
    XMLHttpRequest: function () {},
    AbortController: function () { this.signal = {}; this.abort = () => {}; },
    Promise,
    Object,
    Array,
    String,
    Number,
    BigInt,
    Error,
    JSON,
    Math,
  });

  // 把内部函数挂到 window 上，便于直接调用断言（注入到 IIFE 内部，才能访问局部函数）
  const injected = SIGNER_CODE.replace(
    'window.__xbuttonXct = { generateTxId, ensureReady, reset, warmup };',
    'window.__xbuttonXct = { generateTxId, ensureReady, reset, warmup }; window.__test = { makeFrames };'
  );
  vm.runInContext(injected, ctx);
  return { ctx, fakeWin, calls, homeDoc, sourceFrames, makeFrame };
}

test('xct-signer makeFrames 用 importNode 深拷贝真实帧，不再手工拼 <path> 简化层级', () => {
  const s = loadSigner();
  const host = s.fakeWin.__test.makeFrames(s.homeDoc);

  // 4 个帧都走了深拷贝，且 deep=true
  assert.equal(s.calls.importNode.length, 4, '每个真实帧都应被 importNode 深拷贝');
  assert.ok(s.calls.importNode.every((c) => c.deep === true), 'importNode 必须 deep=true 保留完整子节点');

  // host 里挂了 4 个拷贝，id 被重命名为 loading-x-anim-{i}
  assert.equal(host.children.length, 4);
  host.children.forEach((c, i) => assert.equal(c.id, `loading-x-anim-${i}`));

  // 拷贝保留了原帧的子节点结构（深层 childNodes 完整），这是修复 childNodes 报错的关键
  assert.ok(host.children[0].children.length >= 1, '拷贝应保留原帧的子节点（svg/g/path 层级）');
});

test('xct-signer 帧数为 0 时抛中文错误，不再因长度!=4 误判', () => {
  const s = loadSigner({ frames: [] });
  assert.throws(() => s.fakeWin.__test.makeFrames(s.homeDoc), /animation frames missing/);
});

test('xct-signer 源码不再手工 createElementNS 拼 <path>（自适应 X 改版）', () => {
  assert.ok(!/createElementNS/.test(SIGNER_CODE), '不应再手工拼装 SVG 层级');
  assert.ok(!/querySelectorAll\('path'\)/.test(SIGNER_CODE), '不应再只取 path');
  assert.match(SIGNER_CODE, /document\.importNode\(source, true\)/);
});

test('xct-signer generateTxId 失败时重置重试，并把原生 childNodes 错误转成中文提示', () => {
  // 静态断言：失败重试 + 错误转译逻辑存在
  assert.match(SIGNER_CODE, /reset\(\);[\s\S]*ensureReady\(\)/, '失败后应 reset 再重建重试');
  assert.match(SIGNER_CODE, /childNodes\|Cannot read propert/, '应识别原生 TypeError 并转译');
  assert.match(SIGNER_CODE, /X 签名模块暂不可用/, '应给出可操作的中文提示');
});
