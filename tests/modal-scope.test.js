/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MAIN = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');

// 截取从函数声明到下一个顶层函数声明之间的函数体源码。
function functionBody(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `应存在函数 ${name}`);
  const open = src.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return '';
}

test('回归：renderExposureModal 不得越界引用 ensureModal 的局部 modalShadow', () => {
  // 历史 bug：3657 行的 renderExposureModal 引用了只在 ensureModal 内部 const 声明的
  // modalShadow，运行时抛 ReferenceError，被 async onClick 静默吞掉 —— 表现成"点击无反应"。
  const ensureBody = functionBody(MAIN, 'ensureModal');
  const renderBody = functionBody(MAIN, 'renderExposureModal');

  // modalShadow 只在 ensureModal 内部声明为局部变量。
  assert.match(ensureBody, /const\s+modalShadow\s*=\s*modalPortal\.attachShadow/);

  // renderExposureModal 函数体内不得出现裸 modalShadow 标识符；
  // 应通过 modalPortal.shadowRoot 访问，才是作用域安全的。
  assert.equal(
    /\bmodalShadow\b/.test(renderBody),
    false,
    'renderExposureModal 内不得引用局部 modalShadow，否则点击弹窗会静默失败'
  );
  assert.match(
    renderBody,
    /rootShadow:\s*modalPortal\s*&&\s*modalPortal\.shadowRoot/,
    'renderExposureModal 应通过 modalPortal.shadowRoot 传递 rootShadow'
  );
});

test('四个可点击分支在 main.js 的 onClick 中均存在', () => {
  for (const act of ['open-gain-table', 'open-x-analytics', 'open-rewards', 'open-exposure']) {
    assert.match(MAIN, new RegExp(`act === '${act}'`), `onClick 应处理 ${act}`);
  }
});
