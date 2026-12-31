/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');

test('官方资格页徽章观察器在 document_start 阶段也能启动', () => {
  assert.match(main, /ocrBadgeObserver\.observe\(document,\s*\{\s*childList:\s*true,\s*subtree:\s*true\s*\}\)/,
    '应观察 document 而不是可能尚未创建的 document.documentElement');
  assert.doesNotMatch(main, /if \(ocrBadgeObserver \|\| !document\.documentElement\) return/, '不得因 documentElement 为空而永久退出');
});

test('官方资格页徽章有定时守护与页面恢复兜底', () => {
  assert.match(main, /ocrBadgeGuardTimer = setInterval\([\s\S]*?OCR_PATH\.test\(location\.pathname\)[\s\S]*?syncOcrThresholdBadge\(\)/);
  assert.match(main, /window\.addEventListener\('pageshow', scheduleOcrBadgeSync\)/);
  assert.match(main, /visibilitychange[\s\S]*?!document\.hidden[\s\S]*?scheduleOcrBadgeSync\(\)/);
});

test('账号异步加载完成后主动补徽章，不等下一次同步', () => {
  const fn = main.slice(main.indexOf('async function setHandle'), main.indexOf('function logArticleSkip'));
  const renderAt = fn.indexOf('render();');
  const badgeAt = fn.indexOf('scheduleOcrBadgeSync();');
  assert.ok(renderAt >= 0 && badgeAt > renderAt, '账号加载并渲染后应主动补徽章');
});

test('离开官方资格页仍会清理残留徽章', () => {
  const fn = main.slice(main.indexOf('function syncOcrThresholdBadge'), main.indexOf('function scheduleOcrBadgeSync'));
  assert.match(fn, /if \(!OCR_PATH\.test\(location\.pathname\)\)\s*\{\s*document\.querySelectorAll\(`\[\$\{OCR_BADGE_ATTR\}\]`\)\.forEach\(\(b\) => b\.remove\(\)\);/);
});
