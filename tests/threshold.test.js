/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const TH = require('../src/core/threshold.js');
const view = require('../src/content/view.js');
const store = require('../src/core/store.js');

function acct() {
  return { handle: 'me', threshold: TH.emptyThreshold() };
}

/* ---------------- record ---------------- */

test('record 按天记录官方数字，同日覆盖为最新值', () => {
  const a = acct();
  const r1 = TH.record(a, 24100, 500000, Date.parse('2026-12-10T09:00:00Z'));
  assert.equal(r1.ok, true);
  assert.equal(r1.isNewDay, true);
  assert.equal(r1.gain, null);
  assert.equal(a.threshold.history.length, 1);

  const r2 = TH.record(a, 25000, 500000, Date.parse('2026-12-10T20:00:00Z'));
  assert.equal(r2.isNewDay, false);
  assert.equal(a.threshold.history.length, 1);
  assert.equal(a.threshold.history[0].value, 25000);
  assert.equal(a.threshold.lastValue, 25000);
});

test('record 跨天追加并算出与上一次不同日期的增益', () => {
  const a = acct();
  TH.record(a, 24100, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  const r = TH.record(a, 26800, 500000, Date.parse('2026-12-11T09:00:00Z'), '2026-12-11');
  assert.equal(r.isNewDay, true);
  assert.equal(r.gain, 2700);
  assert.equal(a.threshold.history.length, 2);
});

test('record 拒绝无效数字', () => {
  const a = acct();
  assert.equal(TH.record(a, 'abc', 500000, Date.now()).ok, false);
  assert.equal(TH.record(a, -5, 500000, Date.now()).ok, false);
  assert.equal(a.threshold.history.length, 0);
});

/* ---------------- dailyGain ---------------- */

test('dailyGain 不足两天返回 null', () => {
  const a = acct();
  TH.record(a, 1000, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  assert.equal(TH.dailyGain(a), null);
});

test('dailyGain 用最近两个不同日期，可正可负', () => {
  const a = acct();
  TH.record(a, 10000, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  TH.record(a, 11200, 500000, Date.parse('2026-12-11T09:00:00Z'), '2026-12-11');
  TH.record(a, 11000, 500000, Date.parse('2026-12-12T09:00:00Z'), '2026-12-12');
  const g = TH.dailyGain(a);
  assert.equal(g.value, -200, '90 天窗口滚出可能让累计值下降');
  assert.equal(g.fromDay, '2026-12-11');
  assert.equal(g.toDay, '2026-12-12');
});

/* ---------------- gainSeries ---------------- */

test('gainSeries 按天给新增，第一天为 null', () => {
  const a = acct();
  TH.record(a, 1000, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  TH.record(a, 1500, 500000, Date.parse('2026-12-11T09:00:00Z'), '2026-12-11');
  TH.record(a, 2300, 500000, Date.parse('2026-12-12T09:00:00Z'), '2026-12-12');
  const s = TH.gainSeries(a);
  assert.equal(s.length, 3);
  assert.equal(s[0].gain, null);
  assert.equal(s[1].gain, 500);
  assert.equal(s[2].gain, 800);
});

/* ---------------- eta ---------------- */

test('eta 数据不足时 pending，不臆测天数', () => {
  const a = acct();
  assert.equal(TH.eta(a).pending, true);
  TH.record(a, 24100, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  const e = TH.eta(a);
  assert.equal(e.pending, true);
  assert.equal(e.reason, 'need-more-days');
  assert.equal(e.days, null);
});

test('eta 基于官方每日新增估算达标天数', () => {
  const a = acct();
  // 目标 1 万，每天 +1000，从 1000 起：还差 9000，约 9 天
  TH.record(a, 1000, 10000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  TH.record(a, 2000, 10000, Date.parse('2026-12-11T09:00:00Z'), '2026-12-11');
  TH.record(a, 3000, 10000, Date.parse('2026-12-12T09:00:00Z'), '2026-12-12');
  const e = TH.eta(a);
  assert.equal(e.pending, false);
  assert.equal(e.perDay, 1000);
  assert.equal(e.days, 7, '从 3000 到 10000 差 7000，日均 1000 → 7 天');
  assert.equal(e.current, 3000);
  assert.equal(e.target, 10000);
});

test('eta 已达标时 days=0；全无增长时继续 pending', () => {
  const done = acct();
  TH.record(done, 500000, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  assert.equal(TH.eta(done).days, 0);

  const flat = acct();
  TH.record(flat, 1000, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  TH.record(flat, 1000, 500000, Date.parse('2026-12-11T09:00:00Z'), '2026-12-11');
  const e = TH.eta(flat);
  assert.equal(e.pending, true);
  assert.equal(e.reason, 'no-growth');
});

/* ---------------- summary ---------------- */

test('summary 汇总当前值、新增与估算', () => {
  const a = acct();
  TH.record(a, 24100, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  TH.record(a, 26800, 500000, Date.parse('2026-12-11T09:00:00Z'), '2026-12-11');
  const s = TH.summary(a);
  assert.equal(s.hasData, true);
  assert.equal(s.dayCount, 2);
  assert.equal(s.current, 26800);
  assert.equal(s.gain, 2700);
  assert.equal(s.eta.current, 26800);
});

/* ---------------- 集成：buildModel / mergeOcr ---------------- */

function ocrAccount() {
  const a = store.emptyAccount('me');
  a.ocr = {
    status: 'not_eligible',
    total: null,
    nextPayoutDate: null,
    payouts: [],
    progress: [
      { label: '过去 90 天内，累积至少 50 万次已验证首页时间线曝光', current: 24100, target: 500000 },
      { label: '至少有 500 名已验证粉丝', current: 500, target: 500 },
    ],
  };
  return a;
}

test('mergeOcr 自动按天记录官方认证曝光数字', () => {
  const a = ocrAccount();
  store.mergeOcr(a, a.ocr, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  assert.equal(a.threshold.history.length, 1);
  assert.equal(a.threshold.history[0].value, 24100);
  assert.equal(a.threshold.history[0].target, 500000);
  // 同日再合并不同值：覆盖
  const ocr2 = JSON.parse(JSON.stringify(a.ocr));
  ocr2.progress[0].current = 25000;
  store.mergeOcr(a, ocr2, Date.parse('2026-12-10T20:00:00Z'), '2026-12-10');
  assert.equal(a.threshold.history.length, 1);
  assert.equal(a.threshold.history[0].value, 25000);
  // 跨日：追加
  const ocr3 = JSON.parse(JSON.stringify(a.ocr));
  ocr3.progress[0].current = 26800;
  store.mergeOcr(a, ocr3, Date.parse('2026-12-11T09:00:00Z'), '2026-12-11');
  assert.equal(a.threshold.history.length, 2);
  assert.equal(TH.dailyGain(a).value, 1800);
});

test('buildModel ETA 统一用官方历史，展示今日新增', () => {
  const a = ocrAccount();
  TH.record(a, 24100, 500000, Date.parse('2026-12-10T09:00:00Z'), '2026-12-10');
  TH.record(a, 26800, 500000, Date.parse('2026-12-11T09:00:00Z'), '2026-12-11');
  const now = Date.parse('2026-12-11T10:00:00Z');
  const m = view.buildModel(a, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  assert.ok(m.threshold && m.threshold.hasData);
  assert.equal(m.threshold.gain, 2700);
  // 有官方历史后，ETA 来自官方口径（或积累中标记），不再是本地 rolling90 的神秘数字
  assert.ok(m.progress.eta === null || m.progress.eta.source === 'official');
  const html = view.render(m, {});
  assert.ok(html.includes('th-gain') || html.includes('今日积累中') || html.includes('今日 +'), '面板应出现今日新增徽标');
  assert.ok(html.includes('今日 +2,700'), '今日增量徽章应显示千分位原数字（2700→2,700），不用 K');
  assert.ok(!html.includes('今日 +2.7K'), '今日增量徽章不应使用 K 单位');
});

/* ---------------- eta 单一口径：所有真实净增的简单平均 ---------------- */

test('eta 所有字段统一为简单平均口径，不再有中性/保守两档', () => {
  const a = acct();
  // 净增 [1000,1000,1000]：简单均值 = 1000
  TH.record(a, 1000, 10000, Date.parse('2026-12-01T09:00:00Z'), '2026-12-01');
  TH.record(a, 2000, 10000, Date.parse('2026-12-02T09:00:00Z'), '2026-12-02');
  TH.record(a, 3000, 10000, Date.parse('2026-12-03T09:00:00Z'), '2026-12-03');
  TH.record(a, 4000, 10000, Date.parse('2026-12-04T09:00:00Z'), '2026-12-04');
  const e = TH.eta(a);
  assert.equal(e.pending, false);
  assert.equal(e.days, e.conservativeDays, '两字段统一为同一档');
  assert.equal(e.perDay, e.conservativePerDay, '两个日均字段统一为同一档');
  assert.equal(e.perDay, 1000, '日均 = 简单算术平均');
});

test('eta 纳入负增长：简单平均把滚出日的拖累算进去', () => {
  const a = acct();
  // 净增序列：+1000, +1000, -2000, +4000 → 简单均值 = 1000
  TH.record(a, 1000, 500000, '2026-12-01', '2026-12-01');
  TH.record(a, 2000, 500000, '2026-12-02', '2026-12-02');
  TH.record(a, 3000, 500000, '2026-12-03', '2026-12-03');
  TH.record(a, 1000, 500000, '2026-12-04', '2026-12-04'); // -2000 滚出
  TH.record(a, 5000, 500000, '2026-12-05', '2026-12-05'); // +4000 新进
  const e = TH.eta(a);
  assert.equal(e.pending, false);
  // (1000+1000-2000+4000)/4 = 1000，负值被计入，不做加权偏袒近期
  assert.equal(e.perDay, 1000, '简单均值含负增长');
  assert.equal(e.days, Math.ceil((500000 - 5000) / 1000));
});

test('eta 全为负增长时不再臆测，返回 no-growth', () => {
  const a = acct();
  TH.record(a, 10000, 500000, '2026-12-01', '2026-12-01');
  TH.record(a, 9000, 500000, '2026-12-02', '2026-12-02');
  TH.record(a, 8000, 500000, '2026-12-03', '2026-12-03');
  const e = TH.eta(a);
  assert.equal(e.pending, true);
  assert.equal(e.reason, 'no-growth');
});

test('eta 增速放缓按简单平均，不偏袒近期（与加权口径拉开的区别）', () => {
  const slow = acct();
  // 净增 +4000, +1000, +1000 → 简单均值 = 2000（加权会更偏低）
  TH.record(slow, 1000, 500000, '2026-12-01', '2026-12-01');
  TH.record(slow, 5000, 500000, '2026-12-02', '2026-12-02'); // +4000
  TH.record(slow, 6000, 500000, '2026-12-03', '2026-12-03'); // +1000
  TH.record(slow, 7000, 500000, '2026-12-04', '2026-12-04'); // +1000
  const e = TH.eta(slow);
  assert.equal(e.pending, false);
  assert.equal(e.perDay, 2000, '简单均值 = (4000+1000+1000)/3 = 2000');
  assert.equal(e.perDay, e.conservativePerDay, '无加权档，两字段一致');
});

test('buildModel 透传 ETA 简单平均字段', () => {
  const a = ocrAccount();
  [1000, 3000, 6000, 10000].forEach((v, i) => {
    const day = `2026-12-0${i + 1}`;
    TH.record(a, v, 500000, day, day);
  });
  const now = Date.parse('2026-12-04T10:00:00Z');
  const m = view.buildModel(a, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  assert.ok(m.progress.eta, '应有 ETA');
  assert.equal(m.progress.eta.source, 'official');
  assert.equal(m.progress.eta.conservativeDays, m.progress.eta.days, '展示取的值就是简单平均天数');
  assert.ok(m.progress.eta.conservativePerDay != null);
  const html = view.render(m, {});
  assert.ok(html.includes('预计剩余'), '应显示「预计剩余」文案');
  assert.ok(!html.includes('预计剩余达标'), '不应再出现「预计剩余达标天数」旧文案');
});

/* ---------------- ETA 今日 +0 冻结缓存 ---------------- */

test('eta 今日 +0 时冻结上次真实增量的天数，不被 0 拉长', () => {
  const a = acct();
  // 稳定 +6000 六天到 3.1 万
  [1000, 7000, 13000, 19000, 25000, 31000].forEach((v, i) => {
    TH.record(a, v, 500000, `2026-12-${String(i + 1).padStart(2, '0')}`, `2026-12-${String(i + 1).padStart(2, '0')}`);
  });
  const before = TH.eta(a);
  assert.equal(before.pending, false);
  assert.equal(before.frozen, undefined, '有真实增量时不带冻结标记');

  // 官方今天没出数：记一条与昨天相同的值（gain=0）
  const r = TH.record(a, 31000, 500000, '2026-12-07', '2026-12-07');
  assert.equal(r.gain, 0);
  const e = TH.eta(a);
  assert.equal(e.frozen, true, '今日 +0 应标记冻结');
  assert.equal(e.days, before.days, '冻结天数应等于上次真实增量的天数');
  assert.equal(e.perDay, before.perDay, '冻结时日均也沿用缓存');

  // 连续 +0 仍冻结
  TH.record(a, 31000, 500000, '2026-12-08', '2026-12-08');
  const e2 = TH.eta(a);
  assert.equal(e2.frozen, true);
  assert.equal(e2.days, before.days);
});

test('eta 缓存随 record 写入 threshold 并可被 summary 读取（持久化字段）', () => {
  const a = acct();
  [1000, 3000, 6000, 10000].forEach((v, i) => {
    const d = `2026-12-0${i + 1}`;
    TH.record(a, v, 500000, d, d);
  });
  assert.ok(a.threshold.etaCache && !a.threshold.etaCache.pending, '有真实增量时应写入 etaCache');
  assert.equal(typeof a.threshold.etaCache.days, 'number');
  // 今日 +0 后 summary 也走冻结
  TH.record(a, 10000, 500000, '2026-12-05', '2026-12-05');
  const s = TH.summary(a);
  assert.equal(s.eta.frozen, true);
  assert.equal(s.eta.current, 10000);
});

test('eta 官方出新数字后重算并刷新缓存；负增长是真实回落不当作冻结', () => {
  const a = acct();
  [1000, 7000, 13000, 19000, 25000, 31000].forEach((v, i) => {
    const d = `2026-12-${String(i + 1).padStart(2, '0')}`;
    TH.record(a, v, 500000, d, d);
  });
  const frozenDays = TH.eta(a).days;
  TH.record(a, 31000, 500000, '2026-12-07', '2026-12-07'); // +0
  assert.equal(TH.eta(a).frozen, true);

  // 官方出真实数字 +6600 → 重算、刷新缓存、不再冻结
  TH.record(a, 37600, 500000, '2026-12-08', '2026-12-08');
  const fresh = TH.eta(a);
  assert.equal(fresh.frozen, undefined);
  assert.equal(fresh.current, 37600);
  assert.notEqual(fresh.days, frozenDays, '有新数字后天数应重算');
  assert.equal(a.threshold.etaCache.days, fresh.days, '缓存应刷新为新结论');

  // 负增长（90 天窗口滚出）是真实回落，也要重算而非冻结
  TH.record(a, 36000, 500000, '2026-12-09', '2026-12-09');
  const down = TH.eta(a);
  assert.equal(down.frozen, undefined, '负增长不应冻结');
  assert.ok(TH.dailyGain(a).value < 0);
});

test('eta 今日 +0 但历史无缓存时不臆造冻结天数', () => {
  const a = acct();
  // 只有两条相同值：第二条 gain=0，从未写过缓存；截掉末尾 0 值后不足两天，无法补建
  TH.record(a, 1000, 500000, '2026-12-01', '2026-12-01');
  TH.record(a, 1000, 500000, '2026-12-02', '2026-12-02');
  assert.equal(a.threshold.etaCache, null, 'gain=0 不应写缓存');
  const e = TH.eta(a);
  assert.equal(e.frozen, undefined, '无缓存且无有效历史不应标记冻结');
  assert.equal(e.reason, 'no-growth');
});

test('eta 老数据迁移：已有连续 +0 但无缓存时，用真实增量历史补建并冻结', () => {
  const a = acct();
  // 模拟旧版本产生的历史：稳定增长到 3.1 万后，连着两天官方没更新（+0），但没有 etaCache 字段
  [1000, 7000, 13000, 19000, 25000, 31000].forEach((v, i) => {
    const d = `2026-12-${String(i + 1).padStart(2, '0')}`;
    TH.record(a, v, 500000, d, d);
  });
  TH.record(a, 31000, 500000, '2026-12-07', '2026-12-07');
  TH.record(a, 31000, 500000, '2026-12-08', '2026-12-08');
  // 抹掉缓存，模拟刚升级
  a.threshold.etaCache = null;

  const e = TH.eta(a);
  assert.equal(e.frozen, true, '迁移后应冻结，避免显示被 0 拉长的天数');
  assert.ok(a.threshold.etaCache && !a.threshold.etaCache.pending, '应补建缓存');
  assert.equal(e.days, a.threshold.etaCache.days);
  // 补建的天数应接近真实 +6000 稳态（79 天），而不是被两天 0 拉长后的值
  const fresh = TH.gainSeries(a).map((x) => x.gain);
  assert.ok(e.days < 100, `补建天数应基于真实增量而非被 0 拖累，实际 ${e.days}`);
});

test('eta 旧算法缓存（无 algo 标记）升级后不沿用，按新算法重建', () => {
  const a = acct();
  // 稳定 +6000 六天
  [1000, 7000, 13000, 19000, 25000, 31000].forEach((v, i) => {
    const d = `2026-12-${String(i + 1).padStart(2, '0')}`;
    TH.record(a, v, 500000, d, d);
  });
  // 模拟旧版本缓存：加权口径、98 天、且没有 algo 标记
  a.threshold.etaCache = { pending: false, days: 98, conservativeDays: 98, perDay: 4733, conservativePerDay: 5400, current: 25000, target: 500000 };
  // 今日 +0
  TH.record(a, 31000, 500000, '2026-12-07', '2026-12-07');

  const e = TH.eta(a);
  assert.notEqual(e.days, 98, '不应继续冻结显示旧算法的 98 天');
  assert.equal(e.algo, 'simple-avg-v2', '重建结果带新算法标记');
  assert.ok(e.days > 0, '新算法给出简单平均天数');
});

/* ---------------- 官方每日增量表（替换好评卡片） ---------------- */

test('设置页好评卡片已替换为每日增量表入口', () => {
  const a = ocrAccount();
  TH.record(a, 24100, 500000, '2026-12-17', '2026-12-17');
  TH.record(a, 31000, 500000, '2026-12-18', '2026-12-18');
  const now = Date.parse('2026-12-18T10:00:00Z');
  const m = view.buildModel(a, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const html = view.render(m, { showSettings: true, settingsTab: 'general' });
  assert.ok(html.includes('data-act="open-gain-table"'), '设置页应出现增量表入口');
  assert.ok(html.includes('官方每日增量表'), '入口文案正确');
  assert.ok(!html.includes('给个五星好评'), '旧的五星好评卡片应移除');
});

test('增量表弹窗读官方门槛历史，涨绿跌红、含基线行', () => {
  const a = ocrAccount();
  const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
  const vals = [11300, 20000, 19200, 24400, 31000]; // 中间一天回落（滚出）
  days.forEach((d, i) => TH.record(a, vals[i], 500000, d, d));
  const now = Date.parse('2026-12-18T10:00:00Z');
  const m = view.buildModel(a, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const modal = view.renderExposureModal(m, { kind: 'gain-table' }, {});
  assert.ok(modal.includes('class="gain-table"'), '应渲染表格');
  assert.ok(modal.includes('官方累计') && modal.includes('当日新增'), '表头正确');
  assert.ok(modal.includes('基线'), '首日应标基线');
  assert.ok(modal.includes('gain-up'), '增长应带涨色类');
  assert.ok(modal.includes('gain-down'), '回落应带跌色类');
  assert.ok(modal.includes('31.0K'), '应显示官方累计真值');
});

test('无官方历史时增量表给出空提示而非报错', () => {
  const a = ocrAccount();
  const now = Date.parse('2026-12-18T10:00:00Z');
  const m = view.buildModel(a, Object.assign({}, store.DEFAULT_SETTINGS, { lang: 'zh' }), now);
  const modal = view.renderExposureModal(m, { kind: 'gain-table' }, {});
  assert.ok(modal.includes('gain-empty'), '无数据应显示空提示');
  assert.ok(modal.includes('class="gain-table"'), '仍渲染表格骨架');
});

test('官方资格页「今日 +X」徽章与面板绿色同款（绿点/绿边/千分位）', () => {
  const fs = require('fs');
  const path = require('path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  const a = main.slice(main.indexOf('function ocrBadgeLabel'), main.indexOf('function scheduleOcrBadgeSync'));
  assert.match(a, /V\.fmtPlain\(Math\.abs\(s\.gain\)\)/, '数字应始终千分位，不用 K/万');
  assert.doesNotMatch(a, /A78BFA|rgba\(167,139,250/, '不应再是紫色');
  assert.match(a, /color:#00ba7c/, '应为面板绿色 .th-gain.up 同色');
  assert.match(a, /background:rgba\(0,186,124,\.12\)/, '绿底一致');
  assert.match(a, /border:1px solid rgba\(0,186,124,\.22\)/, '绿边一致');
  assert.match(a, /border-radius:999px/, '全圆角胶囊');
  assert.match(a, /width:5px;height:5px;border-radius:50%;background:currentColor/, '应带 5px 绿点');
  assert.equal(typeof view.fmtPlain, 'function', 'view 应导出 fmtPlain');
  assert.equal(view.fmtPlain(55600), '55,600');
});
