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

const ROOT = path.join(__dirname, '..');

test('助手弹窗限高且内容滚动，底部操作区保持可见', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/content/styles.js'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'src/content/main.js'), 'utf8');
  assert.ok(css.includes('max-height: calc(100dvh - 80px)'), '弹窗应按动态视口高度限高');
  assert.ok(css.includes('.cp-portal-wrap .cp-slot-scroll'), '应存在内容滚动区样式');
  assert.ok(css.includes('overflow-y: auto; overscroll-behavior-y: contain;'), '内容区应可滚动且隔离页面滚动');
  assert.ok(css.includes('.cp-portal-wrap .cp-slot-foot { flex: none;'), '底部操作区不应被压缩');
  assert.ok(main.includes("existingBubble.querySelector('.cp-slot-foot')"), '局部渲染应同步底部操作区');
});
