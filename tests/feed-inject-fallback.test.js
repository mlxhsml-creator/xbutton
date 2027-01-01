/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../src/core/copilot.js');

/* 精简 DOM mock：支持宽松兜底定位所需的选择器 */
function h(tag, attrs, children) {
  const el = {
    tagName: String(tag).toUpperCase(),
    attrs: Object.assign({}, attrs || {}),
    children: [],
    parentElement: null,
    get firstChild() { return this.children[0] || null; },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? String(this.attrs[k]) : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    contains(other) { let cur = other; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; },
    get textContent() { return (this.attrs._text ? String(this.attrs._text) : '') + this.children.map((c) => c.textContent).join(''); },
    getBoundingClientRect() { return this.attrs._rect || { height: 22 }; },
  };
  const list = Array.isArray(children) ? children : [];
  for (const ch of list) { if (ch) { ch.parentElement = el; el.children.push(ch); } }
  const simple = (node, sel) => {
    const s = String(sel).trim();
    if (s === 'main') return node.tagName === 'MAIN';
    if (s === 'article') return node.tagName === 'ARTICLE';
    if (s === 'button') return node.tagName === 'BUTTON';
    if (s === 'time') return node.tagName === 'TIME';
    if (s === 'article[data-testid="tweet"]') return node.tagName === 'ARTICLE' && node.getAttribute('data-testid') === 'tweet';
    if (s === 'article[role="article"]') return node.tagName === 'ARTICLE' && node.getAttribute('role') === 'article';
    if (s === '[data-testid="cellInnerDiv"]') return node.getAttribute('data-testid') === 'cellInnerDiv';
    if (s === '[data-testid="User-Name"]') return node.getAttribute('data-testid') === 'User-Name';
    if (s === '[data-testid="tweetButtonInline"]') return node.getAttribute('data-testid') === 'tweetButtonInline';
    if (s === 'a[href*="/status/"]') return node.tagName === 'A' && (node.getAttribute('href') || '').includes('/status/');
    if (s === 'button[aria-haspopup="menu"]') return node.tagName === 'BUTTON' && node.getAttribute('aria-haspopup') === 'menu';
    if (s === '[data-testid="caret"]') return node.getAttribute('data-testid') === 'caret';
    const eq = s.match(/^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
    if (eq) return node.getAttribute(eq[1]) === eq[2];
    return false;
  };
  const any = (node, sels) => String(sels).split(',').map((x) => x.trim()).filter(Boolean).some((s) => simple(node, s));
  el.closest = function (sels) { let cur = this; while (cur) { if (any(cur, sels)) return cur; cur = cur.parentElement; } return null; };
  el.querySelectorAll = function (sels) {
    const out = [];
    const walk = (n) => { for (const c of n.children) { if (any(c, sels)) out.push(c); walk(c); } };
    walk(this);
    return out;
  };
  el.querySelector = function (sels) { return this.querySelectorAll(sels)[0] || null; };
  return el;
}

const rowStyle = () => ({ display: 'flex', flexDirection: 'row' });

function buildDetailArticle() {
  // header 行是 article 的直接子节点，且 User-Name 往上一层就到 article —— 严格版会 break
  const userName = h('div', { 'data-testid': 'User-Name' }, [h('span', {}, 'xinhui.base.eth')]);
  const timeLink = h('a', { href: '/xinhu999/status/123456789' }, [h('time', {}, '4分钟')]);
  const nameCol = h('div', {}, [userName, timeLink]);
  const moreBtn = h('button', { 'aria-haspopup': 'menu', _rect: { height: 28 } }, [h('svg')]);
  const rightCol = h('div', {}, [moreBtn]);
  const headerRow = h('div', { _rect: { height: 30 }, _style: { display: 'flex', flexDirection: 'row' } }, [nameCol, rightCol]);
  const text = h('div', { 'data-testid': 'tweetText' }, '就这个舞蹈被写上热搜');
  return h('article', { 'data-testid': 'tweet' }, [headerRow, text]);
}

/* ---------- 1. 严格版漏掉、宽松版能补上 ---------- */
test('findFeedTweetTargetsLoose 定位详情页视频帖（header 紧贴 article）', () => {
  const article = buildDetailArticle();
  const main = h('main', {}, [article]);
  const doc = {
    querySelector: (s) => (s === 'main' ? main : null),
    querySelectorAll: (s) => main.querySelectorAll(s),
    body: main,
  };
  const strict = C.findFeedTweetTargets(doc, rowStyle, { pathname: '/xinhu999/status/123456789' });
  const loose = C.findFeedTweetTargetsLoose(doc, rowStyle, { pathname: '/xinhu999/status/123456789' });
  assert.equal(loose.length, 1, '宽松版应定位到 1 条主帖');
  assert.equal(loose[0].linkInfo.id, '123456789');
  assert.equal(loose[0].tweetContainer, article);
  assert.ok(loose[0].insertParent, '应给出可注入的父节点');
  assert.ok(strict.length <= loose.length, '宽松版是补充，不应比严格版少');
});

/* ---------- 2. GraphQL 浏览量门槛已移除 ---------- */
test('recordFeedMetrics 允许无 createdAt 的浏览量入库', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  assert.ok(!/if \(!views \|\| !createdAt\) continue/.test(src), '不应再因缺 createdAt 丢弃浏览量');
  assert.ok(/if \(!views\) continue/.test(src), '应只按浏览量入库');
});

/* ---------- 3. 注入装饰已合并宽松兜底 ---------- */
test('injectFeedDecorations 合并 findFeedTweetTargetsLoose', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  assert.ok(src.includes('C.findFeedTweetTargetsLoose'), '应调用宽松兜底定位');
});

/* ---------- 4. 关键：扫描调度器必须存在定义（曾被引擎级误删导致全站组件失效） ---------- */
test('scheduleTimelineScan 有定义（避免全站注入刷新的 ReferenceError）', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  const defRe = /function\s+scheduleTimelineScan\s*\(/;
  assert.ok(defRe.test(src), 'scheduleTimelineScan 必须有函数定义，不能只有调用');
  const calls = (src.match(/scheduleTimelineScan\s*\(/g) || []).length;
  assert.ok(calls >= 2, '该调度器被多处调用，缺定义会引发 ReferenceError');
  // 定义内部应调用注入器
  const defStart = src.search(defRe);
  const defBody = src.slice(defStart, defStart + 500);
  assert.ok(/injectFeedDecorations\s*\(/.test(defBody), '调度器应触发 injectFeedDecorations');
});

/* ---------- 5. 禁止裸 L()（main.js 无局部 L 定义，会抛 ReferenceError） ---------- */
test('main.js 无裸 L() 调用（应用 V.L）', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  const bare = [...src.matchAll(/(^|[^.\w])L\s*\(/gm)].filter((m) => !/V\s*$/.test(m[1]));
  assert.equal(bare.length, 0, 'main.js 不允许出现未定义的裸 L() 调用');
});

/* ---------- 6. 徽章强制小气泡样式 + 版本号可见标记（防止旧包残留误判） ---------- */
test('th-gain 徽章有强制行内小气泡样式（!important 防拉伸/防竖排）', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  assert.ok(/\.th-gain[^{]*\{[^}]*flex-direction:\s*row\s*!important/.test(css), '必须强制 flex-direction:row !important');
  assert.ok(/width:\s*max-content\s*!important/.test(css), '必须强制 width:max-content !important');
  assert.ok(/\.mini-gain-row\s*>\s*\.th-gain/.test(css), 'mini 卡内的徽章也要被强约束');
});

test('面板不再显示调试版本号（versionTag / ver-tag 已移除）', () => {
  const view = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  assert.ok(!/versionTag/.test(view), 'view.js 不应再定义或使用 versionTag');
  assert.ok(!/ver-tag/.test(view), 'view.js 不应再引用 ver-tag');
  assert.ok(!/\.ver-tag/.test(css), 'styles.js 不应再有 .ver-tag 样式');
});

test('版本号已升到 0.1.32（manifest 与 package 同步）', () => {
  const mf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(mf.version, '0.1.32');
  assert.equal(pkg.version, '0.1.32');
});

test('品牌区恢复纯净（无版本 wrap，品牌名强制不换行）', () => {
  const view = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  assert.ok(!/head-brand-wrap/.test(view) && !/mini-brand-wrap/.test(view), '不应再有为版本号加的外层 wrap');
  assert.ok(/class="brand head-brand"/.test(view), '展开头部应保留纯净的品牌胶囊');
  assert.ok(/white-space:\s*nowrap/.test(css), '品牌名必须强制不换行，防止竖排');
});

test('曲线末端留白（PAD）避免光环贴边被裁', () => {
  const view = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  assert.ok(/const PAD\s*=\s*\d+/.test(view), 'sparkline 应定义留白常量');
  assert.ok(/PAD\s*\+\s*\(i \/ \(vals\.length - 1\)\) \* \(W - PAD \* 2\)/.test(view), '数据点应映射到留白后的区间');
  assert.ok(/\$\{W - PAD\},\$\{H\}/.test(view), '渐变区域底边也要内缩留白');
});

test('本地版已彻底移除 Pro 付费/云同步/Token 入口，仅保留 X 官方 Premium 跳转', () => {
  const view = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  assert.ok(view.includes('premium_sign_up'), 'X 官方订阅页链接保留给未开通账号');
  assert.ok(!view.includes('$99.99') && !view.includes('$9.99') && !view.includes('$27.99'), '不得出现任何价格');
  assert.ok(!view.includes('data-pay='), '不得出现支付方式');
  assert.ok(!view.includes('pro-tok-inp') && !view.includes('xgp_'), '不得出现 Token 激活框');
  assert.ok(!view.includes('7 天无理由退款'), '不得出现退款承诺');
  assert.ok(!view.includes('data-pro-panel') && !view.includes('Pro 云端'), '不得出现 Pro 面板/云端文案');
  assert.ok(!view.includes('celeb-pro-card') && !view.includes('bm-pack-official-open'), '不得出现 Pro 推荐条与官方精选包入口');
});
