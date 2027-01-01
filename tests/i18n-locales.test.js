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
const E = require('../src/core/estimate.js');
const S = require('../src/core/store.js');
const V = require('../src/content/view.js');
const TZ = require('../src/core/tz.js');
const R = require('../src/core/radar.js');
const B = require('../src/core/benchmarks.js');
const RG = require('../src/core/reply-guard.js');
const SH = require('../src/content/share.js');
const C = require('../src/core/copilot.js');
const JA = require('../src/core/lang-ja.js');
const KO = require('../src/core/lang-ko.js');
const TW = require('../src/core/lang-tw.js');
const VI = require('../src/core/lang-vi.js');

const LANGS = ['zh', 'tw', 'en', 'ja', 'ko', 'vi'];
const NOW = Date.parse('2026-12-16T12:00:00Z');

const RE = {
  han: /[\u4e00-\u9fff]/,
  kana: /[\u3040-\u30ff]/,
  hangul: /[\uac00-\ud7af\u1100-\u11ff]/,
  vi: /[ăâđêôơưĂÂĐÊÔƠƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/,
  simp: /[这个们为关数对过还进让给说时会从发后里样现开长东马见贝车门问间听写实认证题请谈据计设试调转达运选边阈较]/,
};
const LANG_NAMES = /简体中文|繁體中文|日本語|한국어|Tiếng Việt/g;

function strip(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(LANG_NAMES, ' ')
    // 预置对标创作者的中文昵称属于用户可见数据，不算界面串语
    .replace(/归藏|宝玉|向阳乔木/g, ' ')
    .replace(/[归宝向](?=\s*@)/g, ' ')
    .replace(/\s+/g, ' ');
}

/** 正向：确实渲染出本语种文本；反向：绝不混入其它语种的文字 */
function assertLocale(lang, tag, html, opts) {
  const o = opts || {};
  const t = strip(html);
  const where = `[${lang}] ${tag}`;
  assert.ok(t.length >= (o.minLen == null ? 1 : o.minLen), `${where}: 渲染内容过少（${t.length}）`);
  assert.ok(!/\{\d+\}/.test(t), `${where}: 存在未替换的模板占位符`);
  assert.ok(!/\bundefined\b|\bNaN\b|\[object Object\]/.test(t), `${where}: 存在 undefined/NaN/[object Object]`);
  if (lang === 'zh') {
    assert.ok(RE.han.test(t), `${where}: 应包含中文`);
    assert.ok(!RE.kana.test(t) && !RE.hangul.test(t) && !RE.vi.test(t), `${where}: 不应串入日/韩/越文字`);
  } else if (lang === 'tw') {
    assert.ok(RE.han.test(t), `${where}: 应包含繁體中文`);
    assert.ok(!RE.kana.test(t) && !RE.hangul.test(t) && !RE.vi.test(t), `${where}: 不应串入日/韩/越文字`);
    const simp = t.match(new RegExp(RE.simp.source, 'g'));
    assert.equal(simp, null, `${where}: 残留简体字 ${simp && simp.slice(0, 6).join('')}`);
  } else if (lang === 'en') {
    assert.ok(/[A-Za-z]{3,}/.test(t), `${where}: 应包含英文`);
    assert.ok(!RE.han.test(t) && !RE.kana.test(t) && !RE.hangul.test(t) && !RE.vi.test(t), `${where}: 不应串入中/日/韩/越文字`);
  } else if (lang === 'ja') {
    assert.ok(RE.kana.test(t), `${where}: 应包含日文假名`);
    assert.ok(!RE.hangul.test(t) && !RE.vi.test(t), `${where}: 不应串入韩/越文字`);
  } else if (lang === 'ko') {
    assert.ok(RE.hangul.test(t), `${where}: 应包含韩文字母`);
    assert.ok(!RE.han.test(t) && !RE.kana.test(t) && !RE.vi.test(t), `${where}: 不应串入中/日/越文字`);
  } else if (lang === 'vi') {
    assert.ok(RE.vi.test(t), `${where}: 应包含越南语声调字符`);
    assert.ok(!RE.han.test(t) && !RE.kana.test(t) && !RE.hangul.test(t), `${where}: 不应串入中/日/韩文字`);
  }
  // 属性值（title / aria-label / placeholder / alt / data-tip）同样是用户可见文案，单独查一遍
  const attrRe = /\b(?:title|aria-label|placeholder|alt|data-tip)="([^"]*)"/g;
  let am;
  while ((am = attrRe.exec(String(html || '')))) {
    const a = am[1].replace(LANG_NAMES, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
    if (!a.trim()) continue;
    if (lang === 'en' || lang === 'ko' || lang === 'vi') {
      assert.ok(!RE.han.test(a), `${where}: 属性值残留中文（${am[0].slice(0, 70)}）`);
    }
    if (lang === 'ja' || lang === 'vi') {
      assert.ok(!RE.hangul.test(a), `${where}: 属性值串入韩文（${am[0].slice(0, 70)}）`);
    }
    if (lang === 'vi') {
      assert.ok(!RE.kana.test(a), `${where}: 属性值串入假名（${am[0].slice(0, 70)}）`);
    }
  }
}

function dailyUntil(endDay, imp, impV) {
  const daily = {};
  for (let i = 0; i < 200; i++) {
    const d = E.addDays('2026-09-01', i);
    if (d > endDay) break;
    daily[d] = { imp, impV };
  }
  return daily;
}

function makePosts() {
  const base = NOW - 3600000;
  const mk = (id, kind, hAgo, text, media, imp, likes, rt, rp, bk) => ({
    id,
    kind,
    createdAt: base - hAgo * 3600000,
    text,
    media,
    impressions: imp,
    engagements: likes + rt + rp + bk,
    likes,
    retweets: rt,
    replies: rp,
    bookmarks: bk,
  });
  return [
    mk('p1', 'post', 1, 'Building in public: week 12 recap', 'image', 12000, 320, 24, 18, 40),
    mk('p2', 'post', 5, 'A short take on creator payouts', 'none', 8000, 180, 12, 9, 20),
    mk('p3', 'post', 20, 'Video walkthrough of my dashboard', 'video', 26000, 640, 51, 33, 90),
    mk('p4', 'post', 30, 'Text only post about growth', 'none', 4200, 90, 7, 4, 8),
    mk('r1', 'reply', 3, 'Great point, totally agree', 'none', 2300, 40, 2, 1, 3),
    mk('r2', 'reply', 8, 'Thanks for sharing this', 'none', 900, 12, 0, 0, 0),
    mk('a1', 'article', 26, 'How I hit 500K verified views', 'none', 9100, 120, 15, 6, 22),
    mk('a2', 'article', 50, 'Weekly creator economy notes', 'none', 1500, 25, 2, 1, 4),
  ];
}

/** 完整数据账号：概览 + 收益 + 帖子 + 雷达 + 对标 + 巡检 + 关系 + 门槛历史 */
function richAccount() {
  let a = S.emptyAccount('creator');
  a.followers = 12345;
  a.verifiedFollowers = 800;
  a.daily = dailyUntil('2026-12-15', 100000, 10000);
  a.recent = { '2026-12-15': 102000, '2026-12-16': 110000 };
  const h0 = Date.parse('2026-12-16T00:00:00Z');
  a.recentHourly = {
    '2026-12-16': Array.from({ length: 12 }, (_, i) => ({ ts: h0 + i * 3600000, imp: 3000 + (i % 3) * 100 })),
  };
  a.posts = makePosts();
  a.ocr = {
    status: 'enrolled',
    total: 1969.28,
    nextPayoutDate: '2026-12-18',
    payouts: [
      { date: '2026-12-04', amount: 1042 },
      { date: '2026-11-20', amount: 927.28 },
    ],
    progress: [
      { label: 'impressions', current: 480000, target: 500000 },
      { label: 'followers', current: 1200, target: 1500 },
    ],
  };
  a.updated = { overview: NOW - 120000, content: NOW - 60000, ocr: NOW - 120000, syncAttempt: 0 };
  a.radar = {
    items: [
      { id: 't1', authorHandle: 'alpha', authorName: 'Alpha', text: 'Hot post one', views: 100000, likes: 1200, retweets: 80, replies: 40, bookmarks: 300, createdAt: NOW - 7200000, velocity: 14000, score: 82, tier: 'viral' },
      { id: 't2', authorHandle: 'beta', authorName: 'Beta', text: 'Growing post two', views: 20000, likes: 150, retweets: 10, replies: 6, bookmarks: 30, createdAt: NOW - 5400000, velocity: 3500, score: 55, tier: 'surging' },
    ],
    updatedAt: NOW - 300000,
    lastAutoSyncAt: 0,
  };
  a.benchmarks = {
    list: [
      {
        handle: 'bench',
        name: 'Bench',
        track: 'ai-tools',
        posts: [
          { id: 'b1', text: 'Bench post about AI tools', media: 'image', views: 50000, likes: 800, retweets: 50, replies: 20, bookmarks: 100, createdAt: NOW - 3600000 },
          { id: 'b2', text: 'Another benchmark post', media: 'none', views: 30000, likes: 400, retweets: 25, replies: 10, bookmarks: 40, createdAt: NOW - 7200000 },
        ],
        styleCard: { text: 'Short sentences. Concrete numbers. Ends with a question.', updatedAt: NOW - 3600000 },
      },
    ],
    candidates: [],
    dismissed: [],
    updatedAt: NOW - 300000,
    lastAutoSyncAt: 0,
  };
  a.replyGuard = {
    blacklist: ['spam_bot'],
    repliedIds: ['c9'],
    skippedIds: ['c8'],
    lastScanAt: NOW - 600000,
    lastPeekAt: 0,
    peekDay: '',
    peekCount: 0,
    mutedUntil: 0,
  };
  a.relation = {
    following: {
      nofollow1: { name: 'NoFollow', followedBy: false, verifiedType: 2, seenAt: NOW - 3600000 },
      mutual1: { name: 'Mutual', followedBy: true, verifiedType: 0, seenAt: NOW - 7200000 },
    },
    followingSession: {},
    lastFollowingAt: NOW - 3600000,
    targetUserId: 'u1',
  };
  a.threshold = {
    history: [
      { day: '2026-12-10', value: 470000, target: 500000, ts: NOW - 6 * 86400000, followers: 12000 },
      { day: '2026-12-11', value: 474000, target: 500000, ts: NOW - 5 * 86400000, followers: 12100 },
      { day: '2026-12-12', value: 478500, target: 500000, ts: NOW - 4 * 86400000, followers: 12200 },
      { day: '2026-12-13', value: 482000, target: 500000, ts: NOW - 3 * 86400000, followers: 12250 },
      { day: '2026-12-14', value: 486500, target: 500000, ts: NOW - 2 * 86400000, followers: 12300 },
      { day: '2026-12-15', value: 490000, target: 500000, ts: NOW - 86400000, followers: 12340 },
      { day: '2026-12-16', value: 493500, target: 500000, ts: NOW - 3600000, followers: 12345 },
    ],
    lastValue: 493500,
    lastDay: '2026-12-16',
    createdAt: NOW - 30 * 86400000,
  };
  a.onboardStarted = true;
  return a;
}

function buildSurgeAccount(kind) {
  let a = richAccount();
  if (kind === 'official') {
    const base = buildSurgeAccount('day');
    base.daily = Object.assign({}, base.daily, { '2026-12-16': { imp: 200000, impV: 21500 } });
    base.recent = { '2026-12-15': 12000, '2026-12-16': 20000 };
    return base;
  }
  if (kind === 'hour') {
    const h0 = Date.parse('2026-12-16T00:00:00Z');
    const imps = [100, 100, 110, 90, 100, 600];
    a.daily = dailyUntil('2026-12-15', 100000, 10000);
    a.todayTrace = {};
    a.recent = { '2026-12-16': imps.reduce((s, v) => s + v, 0) };
    a.recentHourly = { '2026-12-16': imps.map((imp, i) => ({ ts: h0 + i * 3600000, imp })) };
    return a;
  }
  // 日级爆量：今日 20000，昨日同期 10000 → 2.0 倍
  a.daily = dailyUntil('2026-12-15', 100000, 10000);
  a.todayTrace = {
    '2026-12-15': [
      { ts: Date.parse('2026-12-15T00:00:00Z'), total: 0 },
      { ts: Date.parse('2026-12-15T12:00:00Z'), total: 10000 },
    ],
  };
  a.recent = { '2026-12-15': 12000, '2026-12-16': 20000 };
  a.recentHourly = {};
  a.surgeDays = {};
  a = S.mergeOverview(a, { daily: a.daily, recent: a.recent, recentHourly: {} }, NOW, '2026-12-16', 'UTC');
  return a;
}

function buildStates() {
  const fresh = S.emptyAccount('newbie');
  fresh.updated = { overview: 0, content: 0, ocr: 0, syncAttempt: 0 };

  const locked = richAccount();
  locked.analyticsLocked = true;

  const noOcr = richAccount();
  noOcr.ocr = null;

  return {
    empty: { acct: fresh, now: NOW },
    rich: { acct: richAccount(), now: NOW },
    surgeDay: { acct: buildSurgeAccount('day'), now: NOW },
    surgeHour: { acct: buildSurgeAccount('hour'), now: Date.parse('2026-12-16T05:01:00Z') },
    surgeOfficial: { acct: buildSurgeAccount('official'), now: NOW },
    locked: { acct: locked, now: NOW },
    noOcr: { acct: noOcr, now: NOW },
  };
}

function renderSurfaces(m, acct) {
  const out = {};
  const run = (name, fn) => {
    try {
      out[name] = fn();
    } catch (e) {
      out[name] = { __error: e };
    }
  };
  run('main', () => V.render(m, { collapsed: false }));
  run('mini', () => V.render(m, { collapsed: true }));
  run('settingsGeneral', () => V.render(m, { showSettings: true, settingsTab: 'general' }));
  run('settingsSpirit', () => V.render(m, { showSettings: true, settingsTab: 'spirit' }));
  run('onboarding', () => V.render(m, { onboardModal: true }));
  run('celebrate', () => V.render(m, { celebrateModal: true }));
  run('celebrateSpirit', () => V.render(m, { celebrateModal: true, celebrateStep: 'spirit' }));
  run('syncing', () => V.render(m, { collapsed: false, syncing: true }));
  run('exposureToday', () => V.renderExposureModal(m, { scope: 'today', kind: 'all' }));
  run('exposure7d', () => V.renderExposureModal(m, { scope: '7d', kind: 'all' }));
  run('exposurePost', () => V.renderExposureModal(m, { scope: '7d', kind: 'post' }));
  run('exposureReply', () => V.renderExposureModal(m, { scope: '7d', kind: 'reply' }));
  run('gainTable', () => V.renderExposureModal(m, { kind: 'gain-table' }));
  const rgItems = [
    { id: 'c1', authorHandle: 'alice', authorName: 'Alice', text: 'Nice post!', replyText: 'Thank you!', risk: 'none', riskNote: '', decision: 'reply', blacklistReason: '', authorBlue: true, authorVerifiedKind: 'blue', createdAt: NOW - 60000 },
    { id: 'c2', authorHandle: 'bot1', authorName: 'Bot', text: 'Buy followers', replyText: '', risk: 'bot', riskNote: 'bot-like', decision: 'skip', blacklistReason: 'bot', authorBlue: false, authorVerifiedKind: 'none', createdAt: NOW - 120000 },
    { id: 'c3', authorHandle: 'spammy', authorName: 'Spammy', text: 'Free crypto', replyText: '', risk: 'spam', riskNote: 'spam', decision: 'block', blacklistReason: 'spam', authorBlue: false, authorVerifiedKind: 'gold', createdAt: NOW - 180000 },
  ];
  run('replyModal', () => V.renderReplyGuardModal(m, { replyGuard: { modalOpen: true, hasScanned: true, items: rgItems, filteredBlacklistCount: 1 } }));
  run('replySettings', () => V.renderReplyGuardSettingsModal(m, { replyGuard: { blacklist: ['spam_bot'], lastScanAt: NOW - 60000 } }));
  run('replyPeek', () => V.renderReplyGuardPeek(m, { replyGuard: { peekOpen: true, items: rgItems.slice(0, 2), filteredBlacklistCount: 2 } }));

  // 雷达 / 对标 / 关系标签页
  for (const tab of ['me', 'radar', 'benchmarks', 'relation']) {
    run(`tab_${tab}`, () => {
      const mm = Object.assign({}, m, { settings: Object.assign({}, m.settings, { panelTab: tab }) });
      return V.render(mm, { collapsed: false });
    });
  }
  // 助理气泡：就绪 / 生成中 / 失败 / 预生成 / 拆解 / 回复
  const src = { id: 't9', text: 'Source tweet text for drafting', authorHandle: 'someone', sourceType: 'timeline', metrics: { views: 5000, likes: 120, retweets: 8, replies: 4 } };
  run('copilotReady', () => V.renderCopilotBubble(m, { copilot: { open: true, mode: 'post', templateId: 'contrarian', generatedTemplateId: 'contrarian', source: src, drafts: ['My drafted post text'], angles: [] } }));
  run('copilotLoading', () => V.renderCopilotBubble(m, { copilot: { open: true, mode: 'reply', loading: true, source: src } }));
  run('copilotError', () => V.renderCopilotBubble(m, { copilot: { open: true, mode: 'post', error: 'Request failed', source: src } }));
  run('copilotPregen', () => V.renderCopilotBubble(m, { copilot: { open: true, mode: 'post', templateId: 'contrarian', source: src } }));
  run('copilotBreakdown', () => V.renderCopilotBubble(m, { copilot: { open: true, mode: 'breakdown', source: src, insight: R.buildVelocityInsight({ id: 't9', createdAt: NOW - 3600000, views: 5000, likes: 120, retweets: 8, replies: 4, bookmarks: 20 }, NOW, 'en') } }));

  // 分享包导入预览（成功 / 失败）
  const pack = B.exportBenchmarkPack([{ handle: 'newone', name: 'New One', track: 'ai-tools' }], { lang: 'en' });
  run('packOk', () => V.renderPackImportPreview(m.benchmarks ? m.benchmarks.list : [], { bmPackInput: pack.shareText }));
  run('packBad', () => V.renderPackImportPreview(m.benchmarks ? m.benchmarks.list : [], { bmPackInput: 'XBUTTON-PACK:v1:not-base64!!' }));

  return out;
}

test('越南语词典：与日/韩/繁词典键集完全对齐，占位符双向一致，无汉字/假名/谚文', () => {
  const jk = Object.keys(JA.DICT);
  const vk = Object.keys(VI.DICT);
  assert.equal(vk.length, jk.length, '越南语静态词条数量应与日语一致');
  assert.deepEqual(jk.filter((k) => !(k in VI.DICT)), [], '日语静态键应全部有越南语');
  assert.deepEqual(vk.filter((k) => !(k in JA.DICT)), [], '越南语不应有多余静态键');
  const jt = JA.TPL.map((p) => p[0]);
  const vt = VI.TPL.map((p) => p[0]);
  assert.deepEqual(jt.filter((k) => !vt.includes(k)), [], '日语动态模板键应全部有越南语');
  assert.deepEqual(vt.filter((k) => !jt.includes(k)), [], '越南语不应有多余动态模板键');

  const badValue = [];
  for (const [k, v] of Object.entries(VI.DICT)) {
    if (RE.han.test(v) || RE.kana.test(v) || RE.hangul.test(v)) badValue.push(k);
  }
  assert.deepEqual(badValue, [], '越南语词条不应含汉字/假名/谚文');

  const badPlaceholder = [];
  for (const [k, v] of Object.entries(VI.DICT)) {
    const src = new Set(k.match(/\{\d+\}/g) || []);
    const dst = new Set(String(v).match(/\{\d+\}/g) || []);
    if ([...src].some((p) => !dst.has(p)) || [...dst].some((p) => !src.has(p))) badPlaceholder.push(k);
  }
  assert.deepEqual(badPlaceholder, [], '静态词条占位符应双向一致');

  const badTpl = [];
  for (const [en, v] of VI.TPL) {
    if (RE.han.test(v) || RE.kana.test(v) || RE.hangul.test(v)) badTpl.push(['han', en]);
    const src = new Set(en.match(/\{\d+\}/g) || []);
    const dst = new Set(String(v).match(/\{\d+\}/g) || []);
    if ([...src].some((p) => !dst.has(p))) badTpl.push(['missing', en]);
    if ([...dst].some((p) => !src.has(p))) badTpl.push(['extra', en]);
  }
  assert.deepEqual(badTpl, [], '动态模板占位符/字符集应正确');

  // 反向：模板可实际替换；未知键与空值原样返回不抛错
  assert.equal(VI.translate('vs same time yesterday 2.5× (threshold 1.8×)'), 'so với cùng giờ hôm qua 2.5× (ngưỡng 1.8×)');
  assert.equal(VI.translate('share × 0.85, ±25% (6%–11%)'), 'tỷ lệ × 0.85, ±25% (6%–11%)');
  assert.equal(VI.translate('7d'), '7 ngày');
  assert.equal(VI.translate('12h'), '12 giờ');
  assert.equal(VI.translate('cached'), 'cached', '单位模板不应吞掉英文单词');
  assert.equal(VI.translate('Some unknown key'), 'Some unknown key');
  assert.equal(VI.translate(null), null);
  assert.equal(VI.translate(undefined), undefined);
  assert.equal(VI.translate(0), '0');

  // 所有 162 条动态模板都应能真实命中（用样本数字构造）
  const missTpl = [];
  for (const [en, vi] of VI.TPL) {
    const sample = en.replace(/\{(\d+)\}/g, (m, idx) => (idx === '0' ? '7' : '3'));
    const out = VI.translate(sample);
    const expectSame = vi === en;
    if (expectSame ? out !== sample : out === sample) missTpl.push(en);
  }
  assert.deepEqual(missTpl, [], '每条动态模板都应能被 translate 命中');
});

test('静态文案覆盖：view.js / main.js 中所有 L(中文, 英文) 的英文键都有越南语词条', () => {
  const re = /(?<![A-Za-z0-9_$.])(?:V\.)?L\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*\)/g;
  const missing = [];
  for (const rel of ['src/content/view.js', 'src/content/main.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
    let mt;
    while ((mt = re.exec(src))) {
      const en = (0, eval)("'" + mt[2] + "'");
      if (en && !Object.prototype.hasOwnProperty.call(VI.DICT, en)) missing.push(en);
    }
  }
  assert.deepEqual(missing, [], '所有静态 L(zh, en) 文案都应有越南语翻译');
});

test('注入到 x.com 的元素属性（setAttribute 的 aria-label / title）不得直出未翻译中文', () => {
  const bad = [];
  const re = /setAttribute\(\s*'(aria-label|title)'\s*,\s*(`[^`]*`|'[^']*'|"[^"]*")/g;
  for (const rel of ['src/content/main.js', 'src/content/view.js', 'src/content/share.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
    let m;
    while ((m = re.exec(src))) {
      const lit = m[2];
      if (RE.han.test(lit) && !/V\.L\(|V\.LC\(|(?<![A-Za-z0-9_$.])L\(/.test(lit)) {
        const line = src.slice(0, m.index).split('\n').length;
        bad.push(`${rel}:${line} ${lit.slice(0, 80)}`);
      }
    }
  }
  assert.deepEqual(bad, [], '属性文案需走 V.L()/V.LC()，否则非中文语种会看到中文');
});

test('语言解析：7 个设置值、页面语言/浏览器语言 auto 识别与非法值兜底', () => {
  for (const l of LANGS) assert.equal(V.resolveLang(l), l);
  // auto 在无 DOM 环境按浏览器/默认语言走：至少不能返回未支持的语言
  const auto = V.resolveLang('auto');
  assert.ok(LANGS.includes(auto), `auto 应解析为受支持语言，实际 ${auto}`);
  assert.ok(LANGS.includes(V.resolveLang('vi-VN')), '非标准设置值应回退 auto 解析，也不应抛错');
  assert.ok(LANGS.includes(V.resolveLang('fr-FR')), '未支持语言回退到受支持语言');
  // setLang 反向容错
  try {
    V.setLang('vi');
    assert.equal(V.L('设置', 'Settings'), 'Cài đặt');
    assert.equal(V.brandName(), 'XButton');
    assert.equal(V.fmtCount(683456), '683.5K');
    V.setLang('fr');
    assert.equal(V.L('设置', 'Settings'), '设置', '未知语言应回退简体中文');
  } finally {
    V.setLang('zh');
  }
});

test('时区：越南语默认时区、城市/地区本地化，正反搜索均命中', () => {
  assert.equal(TZ.defaultTimezoneForBrowser('vi-VN'), 'Asia/Ho_Chi_Minh');
  assert.equal(TZ.defaultTimezoneForBrowser('vi'), 'Asia/Ho_Chi_Minh');
  assert.equal(TZ.defaultTimezoneForBrowser('zh-CN'), 'Asia/Shanghai');
  const viHcm = TZ.getOptionMeta('Asia/Ho_Chi_Minh', 'vi', NOW);
  assert.equal(viHcm.city, 'TP. Hồ Chí Minh');
  assert.equal(viHcm.region, 'Việt Nam');
  assert.equal(TZ.getOptionMeta('America/New_York', 'vi', NOW).city, 'New York');
  assert.ok(TZ.fuzzyMatchTimezone(viHcm.searchText, 'ho chi minh'));
  assert.ok(TZ.fuzzyMatchTimezone(viHcm.searchText, 'vietnam'));
  assert.ok(TZ.fuzzyMatchTimezone(viHcm.searchText, '胡志明'), '中文搜索越南时区也应命中');
  assert.ok(!TZ.fuzzyMatchTimezone(viHcm.searchText, 'tokyo'));
  // 选项列表包含越南时区且为合法 IANA
  assert.ok(TZ.TIMEZONE_OPTIONS.some((o) => o.id === 'Asia/Ho_Chi_Minh'));
  assert.equal(TZ.isValidTimezone('Asia/Ho_Chi_Minh'), true);
  // 越南语下解析 auto 时区（反向：显式 IANA 原样返回）
  assert.equal(TZ.resolveTimezone('auto', { browserLang: 'vi-VN', lang: 'vi' }), 'Asia/Ho_Chi_Minh');
  assert.equal(TZ.resolveTimezone('auto', { browserLang: '', lang: 'vi' }), 'Asia/Ho_Chi_Minh');
  assert.equal(TZ.resolveTimezone('Asia/Ho_Chi_Minh', {}), 'Asia/Ho_Chi_Minh');
  assert.equal(TZ.resolveTimezone('Invalid/Zone', { browserLang: '', lang: 'vi' }), 'Asia/Ho_Chi_Minh');
  // 越南语标签
  const label = TZ.formatOptionLabel('Asia/Ho_Chi_Minh', 'vi', NOW);
  assert.ok(/TP\. Hồ Chí Minh/.test(label) && /UTC\+7/.test(label), label);
});

test('全流程渲染矩阵：7 种账号状态 × 6 种语言 × 全部界面，正向有本语种文案、反向不串语不报错', () => {
  const states = buildStates();
  try {
    for (const [stateName, st] of Object.entries(states)) {
      for (const lang of LANGS) {
        V.setLang(lang);
        const settings = Object.assign({}, S.DEFAULT_SETTINGS, { lang, timezone: 'UTC', onboardingDone: true });
        const m = V.buildModel(st.acct, settings, st.now);
        const surfaces = renderSurfaces(m, st.acct);
        const required = ['main', 'mini', 'settingsGeneral', 'settingsSpirit', 'exposureToday', 'exposure7d', 'exposurePost', 'exposureReply', 'gainTable', 'replyModal', 'replySettings', 'replyPeek', 'tab_me', 'tab_radar', 'tab_benchmarks', 'tab_relation', 'copilotReady', 'copilotLoading', 'copilotError', 'copilotPregen', 'copilotBreakdown', 'packOk', 'packBad', 'onboarding', 'celebrate', 'celebrateSpirit', 'syncing'];
        if (stateName === 'rich') {
          for (const name of required) {
            assert.ok(typeof surfaces[name] === 'string' && surfaces[name].length > 0, `[${lang}] rich/${name} 应实际渲染出内容（避免用例空跑）`);
          }
        }
        assert.ok(typeof surfaces.main === 'string' && surfaces.main.length > 0, `[${lang}] ${stateName}: 主面板不应为空`);
        for (const [name, html] of Object.entries(surfaces)) {
          if (html && typeof html === 'object' && html.__error) {
            assert.fail(`[${lang}] ${stateName}/${name} 渲染抛错: ${html.__error.message}`);
          }
          if (typeof html !== 'string' || !html.trim()) continue;
          assertLocale(lang, `${stateName}/${name}`, html);
        }
        // 产品关键位置必须出现本地化文案（正向锚点）
        const main = strip(surfaces.main);
        const set = strip(surfaces.settingsGeneral);
        const rawMain = surfaces.main;
        const rawSet = surfaces.settingsGeneral;
        assert.ok(rawSet.includes('data-v="vi"') && rawSet.includes('Tiếng Việt'), `${lang}/${stateName}: 设置页语言选项应含越南语`);
        if (lang === 'vi') assert.ok(set.includes('Chung') && set.includes('Ngôn ngữ'), 'vi 设置页应本地化');
        if (lang === 'ja') assert.ok(set.includes('一般設定') && set.includes('言語'), 'ja 设置页应本地化');
        if (lang === 'ko') assert.ok(set.includes('일반') && set.includes('언어'), 'ko 设置页应本地化');
        if (lang === 'tw') assert.ok(set.includes('通用設置'), 'tw 设置页应繁体化');
        if (lang === 'en') assert.ok(set.includes('General') && set.includes('Language'), 'en 设置页应为英文');
        if (lang === 'zh') assert.ok(set.includes('通用设置') && set.includes('语言'), 'zh 设置页应为简体');
        assert.ok(rawMain.length > 100, `${lang}/${stateName}: 主面板应有内容`);
      }
    }
  } finally {
    V.setLang('zh');
  }
});

test('爆量日专门流程：简/繁/英/日/韩/越 下徽章、区间、浮层均本地化', () => {
  try {
    for (const lang of LANGS) {
      V.setLang(lang);
      const settings = Object.assign({}, S.DEFAULT_SETTINGS, { lang, timezone: 'UTC' });
      const acct = buildSurgeAccount('day');
      const m = V.buildModel(acct, settings, NOW);
      const html = V.render(m, { collapsed: false });
      assert.ok(html.includes('surge-tag'), `${lang}: 应显示爆量徽章`);
      const text = strip(html);
      assertLocale(lang, 'surge/main', html);
      if (lang === 'vi') {
        assert.ok(text.includes('Ngày bùng nổ') && text.includes('Kiểm tra bùng nổ'), 'vi 爆量徽章/浮层标题');
        assert.ok(text.includes('Khoảng ước tính'), 'vi 估值区间标题');
        assert.ok(text.includes('ngưỡng 1.8×'), 'vi 阈值文案');
      }
      if (lang === 'en') assert.ok(text.includes('Surge day') && text.includes('Surge check') && text.includes('Est. range'));
      if (lang === 'ja') assert.ok(text.includes('急増日') && text.includes('急増判定') && text.includes('推定レンジ'));
      if (lang === 'ko') assert.ok(text.includes('급증일') && text.includes('급증 판정') && text.includes('추정 범위'));
      if (lang === 'tw') assert.ok(text.includes('爆量日') && text.includes('爆量判定') && text.includes('估值區間'));

      // 官方数据到达后：区间消失，精确值恢复
      const acct2 = buildSurgeAccount('official');
      const m2 = V.buildModel(acct2, settings, NOW);
      const html2 = V.render(m2, { collapsed: false });
      assertLocale(lang, 'surge/official', html2);
      if (lang === 'vi') assert.ok(strip(html2).includes('Ngày bùng nổ'), 'vi 官方值下仍保留徽章');
      if (lang === 'vi') assert.ok(!strip(html2).includes('Khoảng ước tính'), 'vi 官方值下不显示区间');
    }
  } finally {
    V.setLang('zh');
  }
});

test('运行时切换语言：正反向往返一致、逐语种轮转无状态残留', () => {
  const acct = richAccount();
  const snapshot = (lang) => {
    V.setLang(lang);
    const m = V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang, timezone: 'UTC' }), NOW);
    return V.render(m, { collapsed: false }) + '\u0001' + V.render(m, { showSettings: true });
  };
  try {
    const first = snapshot('vi');
    assert.equal(snapshot('zh') + '', snapshot('zh'), '同语种两次渲染应稳定');
    // 正向切换再切回：越南语 -> 其它（不保留越南语）-> 越南语 应完全一致
    for (const other of ['zh', 'tw', 'en', 'ja', 'ko']) {
      snapshot(other);
      assert.equal(snapshot('vi'), first, `vi → ${other} → vi 输出应一致`);
    }
    // 反向：从简体出发遍历所有语言再回到简体，应与初始一致
    const zhFirst = snapshot('zh');
    for (const l of ['vi', 'ko', 'ja', 'en', 'tw']) snapshot(l);
    assert.equal(snapshot('zh'), zhFirst, 'zh → 多语种 → zh 输出应一致');
    // 非法语言设置不应崩溃且回落 zh
    const bad = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: 'xx', timezone: 'UTC' }), NOW), { collapsed: false });
    assert.ok(bad.length > 0);
    // 各语种设置页的语言按钮应包含越南语按钮
    for (const l of LANGS) {
      const set = V.render(V.buildModel(acct, Object.assign({}, S.DEFAULT_SETTINGS, { lang: l, timezone: 'UTC' }), NOW), { showSettings: true });
      assert.ok(set.includes('data-set-choice="lang"') && set.includes('data-v="vi"') && set.includes('Tiếng Việt'), `${l}: 设置页应能选择越南语`);
    }
  } finally {
    V.setLang('zh');
  }
});

test('速度徽章 aria-label：6 语种正反向验证（正=本语种单位，反=不串语；含往返切换）', () => {
  const ins = { viewsLabel: '2.5K', velocityLabel: '1.2K/h' };
  const unit = { zh: '浏览量', tw: '瀏覽量', en: 'Views', ja: '表示回数', ko: '조회수', vi: 'Lượt xem' };
  try {
    for (const lang of LANGS) {
      V.setLang(lang);
      const s = V.velocityAriaLabel(ins);
      // 正向：本语种单位出现，且数值未丢
      assert.ok(s.includes(unit[lang]), `[${lang}] 应含本语种单位 ${unit[lang]}，实际: ${s}`);
      assert.ok(s.includes('2.5K') && s.includes('1.2K/h'), `[${lang}] 应保留数值: ${s}`);
      // 反向：不得串入其它语种文字
      if (lang !== 'zh' && lang !== 'tw' && lang !== 'ja') assert.ok(!RE.han.test(s), `[${lang}] 不应含汉字: ${s}`);
      if (lang !== 'ja') assert.ok(!RE.kana.test(s), `[${lang}] 不应含假名: ${s}`);
      if (lang !== 'ko') assert.ok(!RE.hangul.test(s), `[${lang}] 不应含谚文: ${s}`);
      if (lang !== 'vi') assert.ok(!RE.vi.test(s), `[${lang}] 不应含越南语声调字符: ${s}`);
      if (lang === 'tw') assert.equal(s.match(new RegExp(RE.simp.source, 'g')), null, `[tw] 不应含简体字: ${s}`);
    }
    // 正反向往返：vi → zh → vi 与 zh → vi → zh 各自稳定
    V.setLang('vi'); const viFirst = V.velocityAriaLabel(ins);
    V.setLang('zh'); const zhFirst = V.velocityAriaLabel(ins);
    assert.equal(zhFirst, '2.5K 浏览量 · 1.2K/h');
    V.setLang('vi'); assert.equal(V.velocityAriaLabel(ins), viFirst, 'vi → zh → vi 应还原');
    V.setLang('zh'); assert.equal(V.velocityAriaLabel(ins), zhFirst, 'zh → vi → zh 应还原');
    // 缺字段时不出现 undefined/NaN
    V.setLang('vi');
    const empty = V.velocityAriaLabel({});
    assert.ok(!/undefined|NaN/.test(empty), `空数据不应出现 undefined/NaN: ${empty}`);
  } finally {
    V.setLang('zh');
  }
});

test('业务模块多语言（正向本地化 + 反向不串语）：洞察、雷达归因、对标摘要、分享包、巡检提示词', () => {
  const topPosts = [
    { id: 'a', kind: 'post', media: 'video', text: 'hello world', createdAt: NOW - 3600000, impressions: 100 },
    { id: 'b', kind: 'post', media: 'video', text: 'another post here', createdAt: NOW - 7200000, impressions: 90 },
    { id: 'c', kind: 'post', media: 'video', text: 'third one', createdAt: NOW - 10800000, impressions: 80 },
  ];
  const expectInsight = {
    zh: '带视频', tw: '帶視頻', en: 'have video', ja: '動画あり', ko: '동영상', vi: 'có video',
  };
  for (const lang of LANGS) {
    const out = E.insights(topPosts, topPosts, topPosts, 7, NOW, lang, 'Asia/Ho_Chi_Minh');
    assert.ok(Array.isArray(out) && out.length > 0, `${lang}: insights 应有输出`);
    const text = out.join(' | ');
    assert.ok(text.includes(expectInsight[lang]), `${lang}: insights 缺少本语种文案: ${text}`);
    if (lang === 'vi') assert.ok(RE.vi.test(text) && !RE.han.test(text), `vi insights 不应含汉字: ${text}`);
    if (lang === 'en' || lang === 'ko') assert.ok(!RE.han.test(text), `${lang} insights 不应含汉字: ${text}`);
  }

  // 雷达速度归因
  const tweet = { id: 't1', text: 'hot', createdAt: NOW - 3600000, views: 12000, likes: 300, retweets: 30, replies: 20, bookmarks: 90 };
  const radarExpect = { zh: '算法强推中', tw: '算法強推中', en: 'Algo boost', ja: 'アルゴリズム', ko: '알고리즘', vi: 'Thuật toán' };
  for (const lang of LANGS) {
    const ins = R.buildVelocityInsight(tweet, NOW, lang);
    const text = ins.tierMood + ' | ' + ins.attribution;
    assert.ok(text.includes(radarExpect[lang]), `${lang}: 雷达归因未本地化: ${text}`);
    if (lang === 'vi') assert.ok(!RE.han.test(text) && (!RE.kana.test(String(ins.tierMood)) && !RE.hangul.test(String(ins.tierMood))), `vi 雷达应为纯越南语: ${text}`);
    if (lang === 'en' || lang === 'ko') assert.ok(!RE.han.test(text), `${lang} 雷达不应含汉字: ${text}`);
  }

  // 对标摘要与分享包
  const bm = {
    handle: 'bench',
    name: 'Bench',
    track: 'ai-tools',
    posts: [
      { id: 'b1', text: 'hello world post', media: 'image', likes: 10, retweets: 1, replies: 1, views: 1000, bookmarks: 2, createdAt: NOW - 3600000 },
      { id: 'b2', text: 'another post', media: 'image', likes: 10, retweets: 1, replies: 1, views: 900, bookmarks: 2, createdAt: NOW - 7200000 },
      { id: 'b3', text: 'third post', media: 'image', likes: 10, retweets: 1, replies: 1, views: 800, bookmarks: 2, createdAt: NOW - 10800000 },
    ],
  };
  const bmExpect = { zh: '带图或视频', tw: '帶圖或視頻', en: 'with media', ja: '画像・動画', ko: '이미지·동영상', vi: 'ảnh/video' };
  for (const lang of LANGS) {
    const r = B.getBenchmarkTopPosts(bm, { lang, now: NOW, rangeDays: 7 });
    assert.ok(String(r.summary).includes(bmExpect[lang]), `${lang}: 对标摘要未本地化: ${r.summary}`);
    if (lang === 'vi') assert.ok(!RE.han.test(r.summary), `vi 对标摘要不应含汉字: ${r.summary}`);

    const pack = B.exportBenchmarkPack([{ handle: 'a', name: 'A', track: 'ai-tools' }, { handle: 'b', name: 'B', track: 'ai-tools' }], { lang });
    assert.ok(pack.code.startsWith(B.PACK_PREFIX) || pack.shareText.includes('XBUTTON-PACK:v1:'), '分享包应包含有效码');
    assert.ok(pack.shareText.includes(pack.code), '分享文本应包含分享码');
    assert.ok(!/\{\d+\}/.test(pack.shareText), '分享文本不应含未替换占位符');
    if (lang === 'vi') {
      assert.ok(pack.shareText.includes('Gói Persona XButton') && pack.shareText.includes('Gồm:') && pack.shareText.includes('Nhập'));
      assert.ok(!RE.han.test(pack.shareText), `vi 分享文本不应含汉字: ${pack.shareText}`);
      assert.ok(pack.shareText.split('\n').some((l) => l.trim() === pack.code), 'vi 分享码应单独成行');
    }
    if (lang === 'en') {
      assert.ok(pack.shareText.includes('XButton Persona Pack') && pack.shareText.includes('Includes:'));
      assert.ok(pack.shareText.split('\n').some((l) => l.trim() === pack.code), 'en 分享码应单独成行');
    }
    // 往返：分享文本能被解析回来
    const parsed = B.parseBenchmarkPack(pack.shareText);
    assert.ok(parsed && parsed.ok, `${lang}: 分享文本应可被反向解析`);
    assert.equal(parsed.creators.length, 2);
  }

  // 评论区批量回复提示词
  const promptExpect = { en: null, zh: null, tw: null, ja: 'Japanese', ko: 'Korean', vi: 'Vietnamese' };
  for (const lang of LANGS) {
    const prompt = RG.buildBatchReplyPrompt({
      candidates: [{ id: 'c1', authorHandle: 'alice', authorName: 'Alice', text: 'Nice post, thanks!', authorVerifiedKind: 'blue', authorBlue: true }],
      myHandle: 'me',
      lang,
    });
    assert.ok(prompt.includes('@alice'), `${lang}: 提示词应包含候选评论`);
    if (promptExpect[lang]) assert.ok(prompt.includes(promptExpect[lang]), `${lang}: 提示词应包含 ${promptExpect[lang]} 语言指令`);
    if (lang === 'vi') assert.ok(!RE.han.test(prompt), 'vi 巡检提示词不应含汉字');
  }

  // 助理声音上下文（生成复用样本）
  const voice = { handle: 'bench', name: 'Bench', mode: 'benchmark', samples: [{ text: 'Sample post text' }], avgLen: 120, detectedLang: 'en' };
  for (const lang of LANGS) {
    const lines = C.buildVoiceContextLines(voice, lang, false).join('\n');
    assert.ok(lines.includes('Sample post text'), `${lang}: 应包含样本`);
    if (lang === 'vi') assert.ok(/@bench|Bench/.test(lines), 'vi 声音上下文应保留 handle');
    const prompt = C.buildDraftPrompt({ lang, mode: 'post', sourceTweet: { text: 'Source text' }, templateId: 'contrarian', idea: 'topic' });
    assert.ok(typeof prompt === 'string' && prompt.length > 50, `${lang}: 草稿提示词应可构建`);
    if (lang !== 'zh' && lang !== 'tw') assert.ok(!RE.han.test(prompt), `${lang}: 草稿提示词不应含中文`);
  }
});

test('分享海报文案：各语种均可生成全部模板，简繁本地化，英/日/韩/越不被模板半截替换', () => {
  const cases = [
    { cardType: 'exposure', isToday: true, hero: { total: 12345 }, verified: { value: 1234 }, topVal: { value: 5000 }, itemCount: 3, day: '2026-12-16', verifiedExact: true, share: 0.1, prevIsSameTime: true, prevTotal: 10000, changePct: 0.23 },
    { cardType: 'exposure', isToday: false, verified7d: 12345, total7d: 123456, itemCount: 5, dateRange: '12.10–12.16', share: 0.1 },
    { cardType: 'gain', currentLabel: '493.5K', lastGainLabel: '+3,500', rowCount: 7, maxGainLabel: '+4,500', lastGain: 3500, lastGainUp: true, handle: 'creator' },
    { enrolled: true, total: 1969.28, periodVerified: 196000, nextEst: 1042, nextPayoutDate: '2026-12-18', viewsPerDollarV: 120, viewsPerDollar: 12, target: 500000, current: 480000, progressPct: 0.96 },
  ];
  try {
    for (const lang of LANGS) {
      V.setLang(lang);
      for (const d of cases) {
        const list = SH.postTemplates(d);
        assert.ok(Array.isArray(list) && list.length >= 2, `${lang}: 应生成分享文案模板`);
        for (const t of list) {
          assert.ok(t.label && t.text, `${lang}: 模板应有标题与正文`);
          assert.ok(!/\{\d+\}/.test(t.text), `${lang}: 分享文案不应残留占位符`);
          assert.ok(!/\bundefined\b|\bNaN\b/.test(t.text), `${lang}: 分享文案不应含 undefined/NaN`);
          if (lang === 'zh') {
            assert.ok(RE.han.test(t.text), '中文分享文案应为中文');
          } else if (lang === 'tw') {
            assert.ok(RE.han.test(t.text), '繁体分享文案应为繁体');
            const simp = t.text.match(new RegExp(RE.simp.source, 'g'));
            assert.equal(simp, null, `tw 分享文案残留简体字 ${simp && simp.slice(0, 5).join('')}`);
          } else {
            assert.ok(!RE.han.test(t.text), `${lang} 分享文案不应含中文：${t.text.slice(0, 40)}`);
            assert.ok(!RE.kana.test(t.text), `${lang} 分享文案不应混入日文假名（模板误替换）`);
            assert.ok(!RE.hangul.test(t.text), `${lang} 分享文案不应混入韩文`);
            assert.ok(!/認証フォロワー|xác minh views/.test(t.text), `${lang} 分享文案不应被动态模板局部替换`);
          }
        }
      }
      // 正反方向：简体 → 繁体标题应变化，繁→简切回一致
      const labels = (l) => { V.setLang(l); return SH.postTemplates(cases[0]).map((t) => t.label); };
      assert.notDeepEqual(labels('zh'), labels('tw'), '简体与繁体标题应有差异');
      const before = labels('zh');
      labels('vi'); labels('en'); labels('ja');
      assert.deepEqual(labels('zh'), before, '往返切换后简体分享文案应一致');
    }
  } finally {
    V.setLang('zh');
  }
});

test('新装默认时区：越南语预选胡志明市，其余语言仍 UTC；老用户 auto 迁移逻辑保留', () => {
  assert.equal(S.timezoneForFreshSettings('vi'), 'Asia/Ho_Chi_Minh');
  for (const l of ['zh', 'tw', 'en', 'ja', 'ko']) assert.equal(S.timezoneForFreshSettings(l), 'UTC');
  // 预选值本身必须是合法 IANA 时区，并能被 resolveTimezone 原样采用
  assert.equal(TZ.resolveTimezone(S.timezoneForFreshSettings('vi'), { lang: 'vi' }), 'Asia/Ho_Chi_Minh');
  assert.equal(TZ.resolveTimezone(S.timezoneForFreshSettings('en'), { lang: 'en' }), 'UTC');
  // 启动逻辑：全新安装走 timezoneForFreshSettings；已有设置的历史 auto 仍迁移到 UTC
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'src/content/main.js'), 'utf8');
  assert.ok(/if\s*\(!hadSettings\)\s*tzFix\.timezone\s*=\s*S\.timezoneForFreshSettings\(V\.resolveLang\(s\.lang\)\)/.test(mainSrc), '新装应按时区预选逻辑写入');
  assert.ok(/else if\s*\(s && \(!s\.timezone \|\| s\.timezone === 'auto'\)\)\s*tzFix\.timezone = 'UTC'/.test(mainSrc), '老用户 auto 仍迁移 UTC');
});
