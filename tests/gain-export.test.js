/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const view = require('../src/content/view.js');

const model = {
  threshold: {
    series: [
      { day: '2026-12-16', value: 1000, gain: null },   // 基线
      { day: '2026-12-17', value: 1500, gain: 500 },
      { day: '2026-12-18', value: 1420, gain: -80 },    // 90 天窗口滚出，可为负
    ],
  },
};

test('增量表复制为 TSV：真实数字、最新在前、基线留空、制表符分隔', () => {
  const out = view.gainTableToText(model, 'tsv');
  const lines = out.split('\n');
  assert.equal(lines.length, 4, '表头 + 3 行数据');
  assert.match(lines[0], /\t/, '表头用制表符分隔');
  assert.equal(lines[1], '2026-12-18\t1420\t-80', '最新一天在前，保留真实数字与负增量');
  assert.equal(lines[2], '2026-12-17\t1500\t500');
  assert.equal(lines[3], '2026-12-16\t1000\t', '基线行当日新增留空');
  assert.equal(out.includes('万'), false, '不得用 fmtCount 缩写，必须是真实数字');
});

test('增量表导出为 CSV：带 BOM、逗号分隔', () => {
  const out = view.gainTableToText(model, 'csv');
  assert.equal(out.charCodeAt(0), 0xFEFF, 'CSV 应以 UTF-8 BOM 开头，避免 Excel 中文乱码');
  const lines = out.slice(1).split('\n');
  assert.equal(lines[1], '2026-12-18,1420,-80');
  assert.equal(lines[3], '2026-12-16,1000,');
});

test('CSV 对含逗号/引号的字段做转义', () => {
  const m = { threshold: { series: [{ day: '2026,12', value: 5, gain: null }] } };
  const out = view.gainTableToText(m, 'csv');
  assert.match(out, /"2026,12"/, '含逗号的字段应被引号包裹');
});

test('无数据时仍输出表头，不抛错', () => {
  const out = view.gainTableToText({ threshold: { series: [] } }, 'tsv');
  assert.equal(out.split('\n').length, 1, '只有表头一行');
  assert.match(out, /\t/, '表头三列');
});

test('增量表弹窗只保留分享图片按钮，复制/导出按钮及其接线已移除', () => {
  const fs = require('fs');
  const path = require('path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  assert.doesNotMatch(main, /act === 'gain-copy'/);
  assert.doesNotMatch(main, /act === 'gain-export'/);
  assert.doesNotMatch(main, /function doGainCopy/);
  assert.doesNotMatch(main, /function doGainExport/);
  assert.match(main, /act === 'gain-share'/);
  const vjs = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  assert.doesNotMatch(vjs, /data-act="gain-copy"/);
  assert.doesNotMatch(vjs, /data-act="gain-export"/);
  assert.match(vjs, /data-act="gain-share"/);
});

test('曝光弹窗可拖动：标题行带拖拽手柄，拖拽逻辑与样式已接线', () => {
  const fs = require('fs');
  const path = require('path');
  const vjs = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  const mjs = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  const sjs = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');
  // 两类弹窗（增量表 + 曝光明细）标题都应可拖
  assert.equal((vjs.match(/data-modal-drag="1"/g) || []).length, 2, '两个弹窗标题行都应带拖拽手柄');
  assert.match(mjs, /bindModalDrag\(modalShadow\)/);
  assert.match(mjs, /function bindModalDrag/);
  assert.match(mjs, /function applyModalDrag/);
  assert.match(mjs, /function resetModalDrag/);
  assert.match(mjs, /applyModalDrag\(\);\s*\n\s*modalPortal\.style\.display = ''/, '重绘后应恢复拖动偏移');
  assert.match(sjs, /\.exp-title\[data-modal-drag\]\s*\{\s*cursor: grab/);
});
