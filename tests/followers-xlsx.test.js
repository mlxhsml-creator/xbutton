/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const TH = require('../src/core/threshold.js');
const store = require('../src/core/store.js');
const view = require('../src/content/view.js');
const xlsx = require('../src/core/xlsx.js');

function acct() {
  const a = store.emptyAccount('tester');
  a.threshold = TH.emptyThreshold();
  return a;
}

test('总粉丝按天真实记录，同一天覆盖最新值，不污染曝光 history 与 ETA', () => {
  const a = acct();
  TH.record(a, 20000, 500000, Date.parse('2026-12-16T09:00:00Z'), '2026-12-16');
  TH.record(a, 25000, 500000, Date.parse('2026-12-17T09:00:00Z'), '2026-12-17');
  const t0 = JSON.stringify(a.threshold.history);
  assert.equal(TH.recordFollowers(a, 1200, Date.parse('2026-12-16T10:00:00Z'), '2026-12-16').ok, true);
  assert.equal(TH.recordFollowers(a, 1260, Date.parse('2026-12-16T18:00:00Z'), '2026-12-16').ok, true);
  assert.equal(TH.recordFollowers(a, 1300, Date.parse('2026-12-17T10:00:00Z'), '2026-12-17').ok, true);
  assert.equal(JSON.stringify(a.threshold.history), t0, '曝光历史不得受影响');
  assert.equal(a.threshold.followersHistory.length, 2, '同一天覆盖，不重复追加');
  assert.equal(a.threshold.followersHistory[0].followers, 1260);
  assert.equal(TH.gainSeries(a, 14).length, 2);
  assert.equal(TH.eta(a).days > 0, true);
});

test('无效粉丝数不写入，合并序列缺失字段为 null，不编造日增', () => {
  const a = acct();
  assert.equal(TH.recordFollowers(a, null, 1000, 1000, '2026-12-16').ok, false);
  assert.equal(TH.recordFollowers(a, -5, 1000, '2026-12-16').ok, false);
  TH.record(a, 1000, 500000, 1000, '2026-12-15');
  TH.recordFollowers(a, 800, 2000, '2026-12-16');
  const rows = TH.combinedSeries(a, 14);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { day: '2026-12-15', value: 1000, target: 500000, ts: 1000, followers: null, gain: null });
  assert.equal(rows[1].day, '2026-12-16');
  assert.equal(rows[1].followers, 800);
  assert.equal(rows[1].gain, null, '曝光无可比前一日，不编造日增');
  assert.equal('followersGain' in rows[1], false, '不做粉丝日增');
});

test('mergeOverview 只记录总粉丝，认证粉丝保持原有当前值语义', () => {
  const a = acct();
  const ov = { followers: 4321, verifiedFollowers: 999, daily: {}, recent: {} };
  store.mergeOverview(a, ov, Date.parse('2026-12-20T12:00:00Z'), '2026-12-20');
  assert.equal(a.followers, 4321);
  assert.equal(a.verifiedFollowers, 999);
  assert.equal(a.threshold.followersHistory.length, 1);
  assert.equal(a.threshold.followersHistory[0].followers, 4321);
  assert.equal('verifiedFollowers' in a.threshold.followersHistory[0], false);
});

test('增量表只有 4 列：日期 / 官方累计 / 当日新增 / 总粉丝', () => {
  const a = acct();
  TH.record(a, 11300, 500000, 1000, '2026-12-14');
  TH.record(a, 20000, 500000, 2000, '2026-12-15');
  TH.recordFollowers(a, 1200, 1500, '2026-12-15');
  const now = Date.parse('2026-12-15T12:00:00Z');
  const m = view.buildModel(a, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const modal = view.renderExposureModal(m, { kind: 'gain-table' }, {});
  assert.match(modal, /<th>总粉丝<\/th>/);
  assert.doesNotMatch(modal, /粉丝日增|认证粉丝日增/);
  assert.match(modal, /1,200/, '总粉丝显示真实千分位');
  assert.match(modal, /导出 Excel/);
  assert.match(modal, /data-act="gain-xlsx"/);

  const rows = view.gainTableRows(m);
  assert.equal(rows.length, 3, '表头 + 2 行');
  assert.deepEqual(rows[0], ['日期', '官方累计', '当日新增', '总粉丝']);
  assert.deepEqual(rows[1], ['2026-12-15', 20000, 8700, 1200], 'Excel 用真实数字，最新在前，不做缩写');
});

test('xlsx 生成合法 ZIP 与 OOXML，包含真实数字单元格', () => {
  const bytes = xlsx.buildWorkbook([{ name: '每日增量', rows: [
    ['日期', '官方累计', '当日新增', '总粉丝'],
    ['2026-12-15', 20000, 8700, 1200],
    ['2026-12-16', 21000, 1000, ''],
  ] }]);
  assert.ok(bytes instanceof Uint8Array);
  const buf = Buffer.from(bytes);
  assert.equal(buf.readUInt32LE(0), 0x04034b50, 'ZIP local header');
  const parts = ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml'];
  let off = 0;
  const found = {};
  for (let i = 0; i < parts.length; i++) {
    assert.equal(buf.readUInt32LE(off), 0x04034b50);
    const nameLen = buf.readUInt16LE(off + 26);
    const dataLen = buf.readUInt32LE(off + 18);
    const name = buf.slice(off + 30, off + 30 + nameLen).toString('utf8');
    found[name] = buf.slice(off + 30 + nameLen, off + 30 + nameLen + dataLen).toString('utf8');
    off += 30 + nameLen + dataLen;
  }
  assert.equal(buf.readUInt32LE(off), 0x02014b50, 'ZIP central directory');
  assert.deepEqual(Object.keys(found).sort(), parts.slice().sort());
  assert.match(found['xl/worksheets/sheet1.xml'], /<c r="D2" s="2"><v>1200<\/v><\/c>/, '总粉丝为真实数字单元格');
  assert.match(found['xl/worksheets/sheet1.xml'], /<c r="C3" s="2"><v>1000<\/v><\/c>/);
  assert.doesNotMatch(found['xl/worksheets/sheet1.xml'], /r="D3"/, '缺失值留空，不编造');
  assert.match(found['xl/workbook.xml'], /sheet name="每日增量"/);
});

test('包内接线：xlsx 模块已挂载、manifest 已加载、按钮已接线', () => {
  const root = path.join(__dirname, '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const scripts = manifest.content_scripts[1].js;
  assert.ok(scripts.includes('src/core/xlsx.js'), 'manifest 应加载 xlsx 模块');
  const main = fs.readFileSync(path.join(root, 'src/content/main.js'), 'utf8');
  assert.match(main, /act === 'gain-xlsx'/);
  assert.match(main, /XLSX\.download/);
  assert.match(main, /TH\.combinedSeries\(acct, TH\.KEEP_MAX\)/, '导出全量真实历史');
});
