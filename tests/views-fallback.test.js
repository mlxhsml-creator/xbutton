/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/core/radar.js');

const HOUR = 3600000;
const NOW = Date.parse('2026-12-17T12:00:00Z');
const SNOWFLAKE = '1850000000000000001'; // 反推出 2026 附近时间

/* ---------- 轻量 DOM mock，够 extractDomTweetMetrics 用 ---------- */
function matchOne(el, sel) {
  const s = String(sel || '').trim();
  if (!s) return false;
  const low = s.toLowerCase();
  if (low === el.tagName.toLowerCase()) return true; // 标签名
  if (low === 'a[href]' && el.tagName === 'A' && el.getAttribute('href') != null) return true;
  if (low === 'article[data-testid="tweet"]' && el.tagName === 'ARTICLE' && el.getAttribute('data-testid') === 'tweet') return true;
  if (low === 'time[datetime]' && el.tagName === 'TIME' && el.getAttribute('datetime') != null) return true;
  // [attr="val"]
  const eq = s.match(/^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
  if (eq && el.getAttribute(eq[1]) === eq[2]) return true;
  // [attr] 存在
  const presence = s.match(/^\[([a-zA-Z0-9_-]+)\]$/);
  if (presence && el.getAttribute(presence[1]) != null) return true;
  // [role="button"] 已由 eq 覆盖
  return false;
}

function node(tag, attrs = {}, children = [], text = '') {
  const n = {
    tagName: String(tag).toUpperCase(),
    _attrs: Object.assign({}, attrs),
    children: [],
    parentElement: null,
    textContent: text,
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; },
    contains(other) {
      let cur = other;
      while (cur) { if (cur === this) return true; cur = cur.parentElement; }
      return false;
    },
    closest(sel) {
      const parts = String(sel).split(',').map((x) => x.trim()).filter(Boolean);
      let cur = this;
      while (cur) {
        if (parts.some((p) => matchOne(cur, p))) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const parts = String(sel).split(',').map((x) => x.trim()).filter(Boolean);
      const out = [];
      const walk = (p) => {
        for (const ch of p.children || []) {
          if (parts.some((q) => matchOne(ch, q))) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    },
  };
  for (const c of children) { c.parentElement = n; n.children.push(c); }
  return n;
}

function makeTweetPayload(viewsField) {
  // viewsField: 注入到 tweet 对象上的字段，测试多路径解析
  const tw = Object.assign({
    legacy: {
      id_str: SNOWFLAKE,
      created_at: 'Wed Dec 16 2026 10:00:00 +0000',
      full_text: 'hello world',
      favorite_count: 10, retweet_count: 2, reply_count: 1, bookmark_count: 3,
    },
    core: { user_results: { result: { legacy: { screen_name: 'tester', name: 'Tester' } } } },
  }, viewsField);
  return { data: { tweet_results: { result: { tweet: tw } } } };
}

/* ---------- 1. GraphQL views 多路径 ---------- */
test('extractTimelineTweets 从多种 views 字段路径取到浏览量', () => {
  // 经典路径
  assert.equal(R.extractTimelineTweets(makeTweetPayload({ views: { count: '1234' } }))[0].views, 1234);
  // 新版可能改用的路径
  assert.equal(R.extractTimelineTweets(makeTweetPayload({ view_count: '2345' }))[0].views, 2345);
  assert.equal(R.extractTimelineTweets(makeTweetPayload({ viewCount: '3456' }))[0].views, 3456);
  assert.equal(R.extractTimelineTweets(makeTweetPayload({ extViews: { views: { count: '4567' } } }))[0].views, 4567);
  // legacy 路径
  const p = makeTweetPayload({});
  p.data.tweet_results.result.tweet.legacy.views_count = '5678';
  assert.equal(R.extractTimelineTweets(p)[0].views, 5678);
});

/* ---------- 2. DOM 兜底：新版 data-testid="views" ---------- */
test('extractDomTweetMetrics 从 data-testid="views" 读取浏览量', () => {
  const viewsBtn = node('div', { 'data-testid': 'views', 'aria-label': '302 Views. View post analytics' }, [], '302');
  const timeEl = node('time', { datetime: '2026-12-16T10:00:00Z' }, [], '2h');
  const article = node('article', { 'data-testid': 'tweet' }, [viewsBtn, timeEl]);
  const metrics = R.extractDomTweetMetrics({
    tweetContainer: article,
    linkInfo: { id: SNOWFLAKE },
    timeEl,
  }, NOW);
  assert.ok(metrics, '应返回 metrics');
  assert.equal(metrics.views, 302);
  assert.ok(metrics.createdAt > 0);
});

/* ---------- 3. DOM 兜底：role=button + aria-label 数字在文本里 ---------- */
test('extractDomTweetMetrics 从 role=button 且数字在子文本时读取浏览量', () => {
  const innerSpan = node('span', {}, [], '1,234');
  const viewsBtn = node('div', { role: 'button', 'data-testid': 'views' }, [innerSpan]);
  const timeEl = node('time', { datetime: '2026-12-16T10:00:00Z' }, [], '2h');
  const article = node('article', { 'data-testid': 'tweet' }, [viewsBtn, timeEl]);
  const metrics = R.extractDomTweetMetrics({
    tweetContainer: article,
    linkInfo: { id: SNOWFLAKE },
    timeEl,
  }, NOW);
  assert.ok(metrics, '应返回 metrics');
  assert.equal(metrics.views, 1234);
});

/* ---------- 4b. 无发帖时间（新版推文无 time/非 snowflake）仍保留浏览量 ---------- */
test('extractDomTweetMetrics 无发帖时间时不再丢弃浏览量', () => {
  const viewsBtn = node('div', { 'data-testid': 'views', 'aria-label': '18.5K Views' }, [], '18.5K');
  const article = node('article', { 'data-testid': 'tweet' }, [viewsBtn]);
  const metrics = R.extractDomTweetMetrics({
    tweetContainer: article,
    linkInfo: { id: 'not-a-snowflake' },
    timeEl: null,
  }, NOW);
  assert.ok(metrics, '无发帖时间也应返回 metrics');
  assert.equal(metrics.views, 18500);
  assert.equal(metrics.createdAt, 0);
});

/* ---------- 4c. GraphQL 路径：无 createdAt 仍保留浏览量 ---------- */
test('extractTimelineTweets 无发帖时间时不再丢弃浏览量', () => {
  const p = makeTweetPayload({ views: { count: '4200' } });
  p.data.tweet_results.result.tweet.legacy.created_at = '';
  p.data.tweet_results.result.tweet.legacy.id_str = 'not-a-snowflake';
  const rows = R.extractTimelineTweets(p);
  assert.equal(rows.length, 1, '无时间也应产出一条');
  assert.equal(rows[0].views, 4200);
  assert.equal(rows[0].createdAt, 0);
});

/* ---------- 4d. 无发帖时间按浏览量分档，徽章显示浏览量数字 ---------- */
test('buildVelocityInsight 无发帖时间时按浏览量分档并给出 viewsLabel', () => {
  const hot = R.buildVelocityInsight({ views: 18500, createdAt: 0 }, NOW, 'zh');
  assert.equal(hot.hasTime, false);
  assert.equal(hot.tier, 'surging', '1.8万浏览应判起量中而非核爆');
  assert.equal(hot.viewsLabel, '18.5K');
  const mega = R.buildVelocityInsight({ views: 250000, createdAt: 0 }, NOW, 'zh');
  assert.equal(mega.tier, 'viral');
  assert.equal(mega.viewsLabel, '250K');
});

/* ---------- 4. cellInnerDiv 卡片：views 元素 owner 是祖先 article 时不被误过滤 ---------- */
test('extractDomTweetMetrics 在 cellInnerDiv 卡片下仍能读到浏览量', () => {
  const viewsBtn = node('a', { 'data-testid': 'views', href: '/someone/status/123/analytics', 'aria-label': '2.5K Views' }, [], '2.5K');
  const timeEl = node('time', { datetime: '2026-12-16T10:00:00Z' }, [], '2h');
  // container 是内层 div，article 是它的祖先后代结构：article 包住 container
  const container = node('div', { 'data-testid': 'cellInnerDiv' }, [viewsBtn, timeEl]);
  const article = node('article', { 'data-testid': 'tweet' }, [container]);
  const metrics = R.extractDomTweetMetrics({
    tweetContainer: container,
    linkInfo: { id: SNOWFLAKE },
    timeEl,
  }, NOW);
  assert.ok(metrics, '放宽 isOwnNode 后应返回 metrics');
  assert.equal(metrics.views, 2500);
});
