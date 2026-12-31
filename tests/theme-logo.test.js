/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../src/core/store.js');
const V = require('../src/content/view.js');

function model(theme) {
  const a = S.emptyAccount('tester');
  return V.buildModel(a, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', theme }), Date.parse('2026-12-31T10:00:00Z'));
}

test('顶部 X按钮品牌图标改为 SVG，颜色继承主题而非固定紫色 PNG', () => {
  for (const theme of ['violet', 'teal', 'blue', 'coral']) {
    const html = V.render(model(theme), { collapsed: false });
    const brand = html.slice(html.indexOf('class="brand head-brand"'), html.indexOf('</span>', html.indexOf('class="brand head-brand"')));
    assert.match(brand, /<svg class="logo"/, `${theme} 主题应使用 SVG logo`);
    assert.match(brand, /fill="currentColor"/, 'logo 底色应继承主题色');
    assert.match(brand, /style="color:var\(--blue,var\(--accent,#A78BFA\)\)"/, 'SVG 显式使用主题变量并带 fallback');
    assert.doesNotMatch(brand, /icon48\.png/, '品牌按钮不再使用固定紫色 PNG');
  }
});

test('迷你面板与设置页品牌图标同样跟随主题', () => {
  const mini = V.render(model('teal'), { collapsed: true });
  assert.match(mini, /<svg class="logo"/);
  assert.match(mini, /fill="currentColor"/);
  const settings = V.render(model('coral'), { showSettings: true });
  assert.match(settings, /<svg class="logo"/);
  assert.match(settings, /fill="currentColor"/);
});

test('认证曝光小徽章颜色继承主题，不再固定紫色', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  const icon = src.slice(src.indexOf('    verified:'), src.indexOf('    verified:') + 700);
  assert.match(icon, /fill="currentColor"/, '认证图标应继承文字颜色');
  assert.doesNotMatch(icon, /#A78BFA/i, '认证图标不应写死紫色');
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  assert.match(css, /\.trend-v\s*\{[^}]*color:\s*var\(--blue\)/, '徽章文字应使用当前主题色');
});

test('样式保留四主题变量，logo 颜色指向当前主题', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  assert.match(css, /--accent:\s*#A78BFA;\s*--accent-rgb:\s*167,\s*139,\s*250/);
  assert.match(css, /\[data-theme="teal"\][^{]*\{[^}]*--accent:\s*#14b8a6/);
  assert.match(css, /\[data-theme="blue"\][^{]*\{[^}]*--accent:\s*#3b9dff/);
  assert.match(css, /\[data-theme="coral"\][^{]*\{[^}]*--accent:\s*#fb923c/);
  assert.match(css, /\.logo\s*\{[^}]*color:\s*var\(--blue\)/, 'logo 样式应跟随主题色');
});
