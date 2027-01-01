/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/core/estimate.js');
const S = require('../src/core/store.js');
const V = require('../src/content/view.js');

S.DEFAULT_SETTINGS.lang = 'zh';

const NOW = Date.parse('2026-12-16T12:00:00Z');

/** 昨日与今日各 7 天官方日级数据，认证占比 10% */
function dailyWithShare(extra) {
  const daily = {};
  for (let i = 0; i < 7; i++) daily[E.addDays('2026-12-09', i)] = { imp: 100000, impV: 10000 };
  return Object.assign(daily, extra || {});
}

test('爆量判定：今日累计 ≥ 昨日同期 1.8 倍触发日级规则，未达阈值不触发', () => {
  const base = S.emptyAccount('me');
  base.daily = dailyWithShare();
  base.todayTrace = {
    '2026-12-15': [
      { ts: Date.parse('2026-12-15T00:00:00Z'), total: 0 },
      { ts: Date.parse('2026-12-15T12:00:00Z'), total: 10000 },
    ],
  };
  base.recent = { '2026-12-15': 12000, '2026-12-16': 20000 };
  base.recentHourly = {};
  const info = E.surgeInfo(base, base.daily, NOW, 'UTC');
  assert.ok(info, '2.0 倍应判定爆量');
  assert.equal(info.date, '2026-12-16');
  assert.equal(info.rule, 'day');
  assert.equal(info.prevIsSameTime, true);
  assert.equal(Math.round(info.dayRatio * 100) / 100, 2);

  // 1.7 倍：未达 1.8 阈值，不触发
  const calm = Object.assign({}, base, { recent: { '2026-12-15': 12000, '2026-12-16': 17000 } });
  assert.equal(E.surgeInfo(calm, calm.daily, NOW, 'UTC'), null);
  // 阈值可读：来自 E.SURGE
  assert.equal(E.SURGE.DAY_RATIO, 1.8);
  assert.equal(E.SURGE.HOUR_RATIO, 3);
});

test('爆量判定：最近整点新增 ≥ 前几小时均值 3 倍触发小时级规则', () => {
  const acct = S.emptyAccount('me');
  acct.daily = dailyWithShare();
  const h0 = Date.parse('2026-12-16T00:00:00Z');
  const imps = [100, 100, 110, 90, 100, 600];
  acct.recent = { '2026-12-16': imps.reduce((s, v) => s + v, 0) };
  acct.recentHourly = {
    '2026-12-16': imps.map((imp, i) => ({ ts: h0 + i * 3600000, imp })),
  };
  const info = E.surgeInfo(acct, acct.daily, h0 + 5 * 3600000 + 60000, 'UTC');
  assert.ok(info);
  assert.equal(info.rule, 'hour');
  assert.ok(info.hourRatio >= 3, `小时倍数应 ≥3：${info.hourRatio}`);
  // 没有突发的小时增量 → 不触发
  acct.recentHourly['2026-12-16'] = imps.map((imp, i) => ({ ts: h0 + i * 3600000, imp: i === 5 ? 120 : imp }));
  assert.equal(E.surgeInfo(acct, acct.daily, h0 + 5 * 3600000 + 60000, 'UTC'), null);
});

test('爆量日一旦命中即锁定：后续增速回落仍保留记录', () => {
  let acct = S.emptyAccount('me');
  acct.daily = dailyWithShare();
  acct.todayTrace = {
    '2026-12-15': [
      { ts: Date.parse('2026-12-15T00:00:00Z'), total: 0 },
      { ts: Date.parse('2026-12-15T12:00:00Z'), total: 10000 },
    ],
  };
  acct = S.mergeOverview(acct, { daily: acct.daily, recent: { '2026-12-15': 12000, '2026-12-16': 20000 }, recentHourly: {} }, NOW, '2026-12-16', 'UTC');
  const rec = acct.surgeDays['2026-12-16'];
  assert.ok(rec, '命中后应写入 surgeDays');
  assert.equal(rec.rule, 'day');
  assert.equal(rec.total, 20000);
  const lockedAt = rec.lockedAt;

  // 假设之后昨日同期数值补全，比值回落到 1.5 倍以下：不应删掉标签
  acct.todayTrace['2026-12-15'][1].total = 30000;
  acct = S.mergeOverview(acct, { daily: acct.daily, recent: { '2026-12-15': 30000, '2026-12-16': 20000 }, recentHourly: {} }, NOW + 600000, '2026-12-16', 'UTC');
  assert.ok(acct.surgeDays['2026-12-16'], '回落不撤销爆量日');
  assert.equal(acct.surgeDays['2026-12-16'].lockedAt, lockedAt, '保留首次判定时间');
  assert.equal(acct.surgeDays['2026-12-16'].total, 20000, '累计值不变');
});

test('爆量日卡片：琥珀徽章 + 区间估值 + 浮层判定依据，多语言同步', () => {
  let acct = S.emptyAccount('me');
  acct.daily = dailyWithShare();
  acct.todayTrace = {
    '2026-12-15': [
      { ts: Date.parse('2026-12-15T00:00:00Z'), total: 0 },
      { ts: Date.parse('2026-12-15T12:00:00Z'), total: 10000 },
    ],
  };
  acct = S.mergeOverview(acct, { daily: acct.daily, recent: { '2026-12-15': 12000, '2026-12-16': 20000 }, recentHourly: {} }, NOW, '2026-12-16', 'UTC');
  const settings = Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' });
  const m = V.buildModel(acct, settings, NOW);
  assert.ok(m.today.surge, '模型应带上爆量日记录');
  const html = V.render(m, { collapsed: false });
  assert.ok(html.includes('surge-tag'), '应渲染爆量徽章');
  assert.ok(html.includes('爆量日'));
  assert.ok(html.includes('badge up is-surge'), '涨幅徽章同日使用琥珀色');
  // 20,000 × 10% × 0.85 = 1,700，±25% → 1,275–2,125；占比区间 6%–11%
  assert.ok(html.includes('（6%–11%）'), '估算改为占比区间');
  assert.ok(/约 [\d.]+[KM万]?–[\d.]+[KM万]?/.test(html), '估算值显示为区间');
  assert.ok(html.includes('爆量判定') && html.includes('阈值 1.8×'), '浮层包含判定依据');
  assert.ok(html.includes('估值区间') && html.includes('占比 × 0.85，±25%'), '浮层包含区间口径');
  assert.ok(html.includes('今日为爆量日'), '浮层说明爆量日估算口径');

  // 日文 / 韩文 / 繁体
  try {
    V.setLang('ja');
    const ja = V.render(V.buildModel(acct, Object.assign({}, settings, { lang: 'ja' }), NOW), { collapsed: false });
    assert.ok(ja.includes('急増日') && ja.includes('急増判定'), '日文应有爆量日词条');
    V.setLang('ko');
    const ko = V.render(V.buildModel(acct, Object.assign({}, settings, { lang: 'ko' }), NOW), { collapsed: false });
    assert.ok(ko.includes('급증일') && ko.includes('급증 판정'), '韩文应有爆量日词条');
    V.setLang('tw');
    const tw = V.render(V.buildModel(acct, Object.assign({}, settings, { lang: 'tw' }), NOW), { collapsed: false });
    assert.ok(tw.includes('爆量日') && tw.includes('爆量判定'), '繁体应有爆量日词条');
  } finally {
    V.setLang('zh');
  }
});

test('官方日数据到达后：保留爆量日徽章但改回官方精确值，不再显示区间', () => {
  let acct = S.emptyAccount('me');
  acct.daily = dailyWithShare();
  acct.todayTrace = {
    '2026-12-15': [
      { ts: Date.parse('2026-12-15T00:00:00Z'), total: 0 },
      { ts: Date.parse('2026-12-15T12:00:00Z'), total: 10000 },
    ],
  };
  acct = S.mergeOverview(acct, { daily: acct.daily, recent: { '2026-12-15': 12000, '2026-12-16': 20000 }, recentHourly: {} }, NOW, '2026-12-16', 'UTC');
  assert.ok(acct.surgeDays['2026-12-16']);
  // 官方补上当日认证曝光真值
  acct.daily = Object.assign({}, acct.daily, { '2026-12-16': { imp: 20000, impV: 2150 } });
  const m = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'zh', timezone: 'UTC' }), NOW);
  assert.equal(m.today.verifiedExact, true);
  const html = V.render(m, { collapsed: false });
  assert.ok(html.includes('爆量日'), '爆量日徽章保留');
  assert.ok(html.includes('2.1K'), '显示官方认证曝光精确值');
  assert.ok(!html.includes('估值区间'), '切到官方值后不再展示估算区间');
});

test('语种矩阵：爆量日卡片在简/繁/英/日/韩与 auto 下都能渲染，且不串语、不报错', () => {
  let acct = S.emptyAccount('me');
  acct.daily = dailyWithShare();
  acct.todayTrace = {
    '2026-12-15': [
      { ts: Date.parse('2026-12-15T00:00:00Z'), total: 0 },
      { ts: Date.parse('2026-12-15T12:00:00Z'), total: 10000 },
    ],
  };
  acct = S.mergeOverview(acct, { daily: acct.daily, recent: { '2026-12-15': 12000, '2026-12-16': 20000 }, recentHourly: {} }, NOW, '2026-12-16', 'UTC');
  assert.ok(acct.surgeDays['2026-12-16'], '前置：已锁定爆量日');
  const strip = (h) => h.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/简体中文|繁體中文|日本語|한국어/g, ' ').replace(/\s+/g, ' ');
  const simpOnly = /[这个们为关数对过还进让给说时会从发后里样现开长东马见贝车门问间听写实认证题请谈据计设试调转达运选边阈较]/;
  try {
    for (const lang of ['zh', 'tw', 'en', 'ja', 'ko', 'vi', 'auto']) {
      const real = lang === 'auto' ? 'zh' : lang;
      V.setLang(real);
      const settings = Object.assign({}, S.DEFAULT_SETTINGS, { lang, timezone: 'UTC' });
      const m = V.buildModel(acct, settings, NOW);
      // 每个语种：主面板 + 设置页 + 曝光弹窗（今日/近 7 天）全部渲染一遍，不抛异常
      const main = V.render(m, { collapsed: false });
      const mini = V.render(m, { collapsed: true });
      const set = V.render(m, { showSettings: true });
      const expToday = V.renderExposureModal(m, { scope: 'today', kind: 'all' });
      const exp7 = V.renderExposureModal(m, { scope: '7d', kind: 'all' });
      assert.ok(main.includes('surge-tag'), `${lang} 应渲染爆量徽章`);
      assert.ok(mini.length > 0 && set.length > 0 && expToday.length > 0 && exp7.length > 0, `${lang} 各视图应可渲染`);

      const t = strip(main);
      if (lang === 'en') {
        assert.ok(t.includes('Surge day') && t.includes('Surge check') && t.includes('Est. range'));
        assert.ok(!/[\u4e00-\u9fa5]/.test(t), '英文界面不应有中文');
      }
      if (lang === 'tw') {
        assert.ok(t.includes('爆量日') && t.includes('爆量判定') && t.includes('估值區間') && t.includes('閾值 1.8×'));
        assert.ok(!simpOnly.test(t), '繁体界面不应残留简体字');
      }
      if (lang === 'ja') {
        assert.ok(t.includes('急増日') && t.includes('急増判定') && t.includes('推定レンジ'));
        assert.ok(t.includes('昨日同時刻比') && t.includes('閾値'), '日文浮层应翻译判定与阈值');
        assert.ok(t.includes('直近7日加重'), '日文应翻译加权口径');
        assert.ok(/[\u3040-\u30ff]/.test(t), '应包含日文假名');
      }
      if (lang === 'ko') {
        assert.ok(t.includes('급증일') && t.includes('급증 판정') && t.includes('추정 범위'));
        assert.ok(t.includes('어제 같은 시간 대비') && t.includes('임계값'), '韩文浮层应翻译判定与阈值');
        assert.ok(t.includes('최근 7일 가중'), '韩文应翻译加权口径');
        assert.ok(!/[\u4e00-\u9fff]/.test(t), '韩文界面不应残留汉字');
      }
      if (lang === 'vi') {
        assert.ok(t.includes('Ngày bùng nổ') && t.includes('Kiểm tra bùng nổ') && t.includes('Khoảng ước tính'));
        assert.ok(t.includes('so với cùng giờ hôm qua') && t.includes('ngưỡng'), '越南文浮层应翻译判定与阈值');
        assert.ok(t.includes('gia quyền 7 ngày'), '越南文应翻译加权口径');
        assert.ok(!/[\u4e00-\u9fff]/.test(t), '越南文界面不应残留汉字');
      }
    }
  } finally {
    V.setLang('zh');
  }
});

test('小时级爆量：各语种浮层文案与区间仍正常渲染', () => {
  const h0 = Date.parse('2026-12-16T00:00:00Z');
  const imps = [100, 100, 110, 90, 100, 600];
  let acct = S.emptyAccount('me');
  acct.daily = dailyWithShare();
  const recentHourly = { '2026-12-16': imps.map((imp, i) => ({ ts: h0 + i * 3600000, imp })) };
  acct = S.mergeOverview(acct, { daily: acct.daily, recent: { '2026-12-16': imps.reduce((s, v) => s + v, 0) }, recentHourly }, h0 + 5 * 3600000 + 60000, '2026-12-16', 'UTC');
  assert.equal(acct.surgeDays['2026-12-16'].rule, 'hour');
  try {
    for (const lang of ['zh', 'tw', 'en', 'ja', 'ko', 'vi']) {
      V.setLang(lang);
      const m = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang, timezone: 'UTC' }), h0 + 5 * 3600000 + 60000);
      const html = V.render(m, { collapsed: false });
      assert.ok(html.includes('surge-tag'), `${lang} 小时级爆量也显示徽章`);
      const text = html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      if (lang === 'zh') assert.ok(text.includes('阈值 3×'));
      if (lang === 'tw') assert.ok(text.includes('閾值 3×'), '繁体阈值应为閾值');
      if (lang === 'ja') assert.ok(text.includes('閾値 3倍'), '日文小时阈值应翻译');
      if (lang === 'ko') assert.ok(text.includes('임계값 3배'), '韩文小时阈值应翻译');
      if (lang === 'vi') assert.ok(text.includes('ngưỡng 3×'), '越南文小时阈值应翻译');
    }
  } finally {
    V.setLang('zh');
  }
});
