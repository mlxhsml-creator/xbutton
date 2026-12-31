/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Share = require('../src/content/share.js');

const model = {
  handle: 'TestUser',
  displayName: 'Tester',
  avatar: null,
  followers: 1000,
  lang: 'zh',
  threshold: {
    current: 50000,
    target: 500000,
    series: [
      { day: '2026-12-16', value: 40000, gain: null },
      { day: '2026-12-17', value: 45000, gain: 5000 },
      { day: '2026-12-18', value: 50000, gain: 5000 },
    ],
  },
};

test('增量表分享卡 collectGain：真实官方数字、日期升序、基线/增长标记', () => {
  const d = Share.collectGain(model, {});
  assert.equal(d.cardType, 'gain');
  assert.equal(d.rowCount, 3);
  assert.equal(d.current, 50000);
  assert.equal(d.lastGain, 5000);
  assert.equal(d.lastGainUp, true);
  assert.equal(d.maxGain, 5000);
  assert.deepEqual(d.rows.map((r) => r.day), ['2026-12-16', '2026-12-17', '2026-12-18'], '海报按旧→新排序');
  assert.equal(d.rows[0].gain, null, '首条为基线');
  assert.equal(d.rows[0].gainLabel, '基线');
  assert.equal(d.rows[2].isUp, true);
});

test('增量表分享卡支持负增量（红跌）', () => {
  const m = JSON.parse(JSON.stringify(model));
  m.threshold.series.push({ day: '2026-12-19', value: 48000, gain: -2000 });
  const d = Share.collectGain(m, {});
  assert.equal(d.lastGain, -2000);
  assert.equal(d.lastGainUp, false);
  assert.equal(d.rows[d.rows.length - 1].isDown, true);
  assert.match(d.rows[d.rows.length - 1].gainLabel, /−/, '负增量用减号');
});

test('增量表分享卡 posterMetrics：isGain、最多 8 行、不放二维码', () => {
  const many = JSON.parse(JSON.stringify(model));
  many.threshold.series = [];
  for (let i = 0; i < 14; i++) {
    many.threshold.series.push({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, value: 1000 + i * 100, gain: i ? 100 : null });
  }
  const d = Share.collectGain(many, {});
  const pm = Share.posterMetrics(d);
  assert.equal(pm.isGain, true);
  assert.equal(pm.isExposure, false);
  assert.equal(pm.rows.length, 8, '海报最多展示 8 行');
  assert.equal(pm.qs, 0, '不放二维码（去导流）');
  assert.ok(pm.height > 0);
});

test('增量表分享文案只用真实数字，且不含商店导流链接', () => {
  const d = Share.collectGain(model, {});
  const tpls = Share.postTemplates(d);
  assert.ok(tpls.length >= 2, '至少两套文案模板');
  for (const t of tpls) {
    assert.ok(t.id && t.label && t.text, '模板字段完整');
    assert.match(t.text, /5\.0K|50,000|5\.0万/, '文案含真实累计数字');
    assert.equal(/chromewebstore|utm_source|https?:\/\//.test(t.text), false, '文案不得含商店导流链接');
  }
});

test('增量表弹窗有分享按钮，main.js 接线到 share.open(gain)', () => {
  const vjs = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  const mjs = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  assert.match(vjs, /data-act="gain-share"/);
  assert.match(mjs, /act === 'gain-share'/);
  assert.match(mjs, /XP\.share\.open\(model[\s\S]{0,120}gain:/);
});

test('share.js 已接入 collectGain / drawGainCard / gain 分派，且增量卡片不画二维码', () => {
  const sjs = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'share.js'), 'utf8');
  assert.match(sjs, /function collectGain/);
  assert.match(sjs, /function drawGainCard/);
  assert.match(sjs, /if \(pm\.isGain\)/);
  assert.match(sjs, /d\.cardType === 'gain'\) return gainTemplates/);
  // 增量卡片分支直接返回，不调用 drawFooter（二维码）
  const gainBranch = sjs.match(/if \(pm\.isGain\) \{[\s\S]*?\n    \}/)[0];
  assert.equal(/drawFooter/.test(gainBranch), false, '增量卡片不应绘制二维码导流');
});
