/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const REL = require('../src/core/relation.js');
const R = require('../src/core/radar.js');
const S = require('../src/core/store.js');
const V = require('../src/content/view.js');
S.DEFAULT_SETTINGS.lang = 'zh';

const D1 = Date.parse('2026-12-10T09:00:00Z');
const D2 = Date.parse('2026-12-12T09:00:00Z');

/* ---------------- parseFollowersPage ---------------- */

function followersBody(handles, cursor) {
  const entries = handles.map((h) => ({
    entryId: `user-${h}`,
    entryType: 'TimelineEntry',
    content: {
      itemType: 'User',
      itemContent: {
        user_results: {
          result: {
            __typename: 'User',
            rest_id: `id-${h}`,
            is_blue_verified: h.startsWith('blue'),
            verified_type: h.startsWith('gold') ? 2 : (h.startsWith('blue') ? 1 : 0),
            legacy: {
              screen_name: h,
              name: `Name ${h}`,
              followed_by: false,
              profile_image_url_https: `https://pbs.twimg.com/${h}.jpg`,
            },
          },
        },
      },
    },
  }));
  if (cursor) {
    entries.push({ entryId: 'cursor-bottom', entryType: 'TimelineCursor', content: { cursorType: 'next', value: cursor } });
  }
  return JSON.stringify({
    data: {
      user: {
        result: {
          timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries }] } },
        },
      },
    },
  });
}

test('parseFollowersPage 提取 handle/认证类型/cursor', () => {
  const parsed = REL.parseFollowersPage(followersBody(['alice', 'blue_bob', 'gold_org'], 'CUR2'));
  assert.equal(parsed.users.length, 3);
  assert.equal(parsed.cursor, 'CUR2');
  const by = Object.fromEntries(parsed.users.map((u) => [u.handle, u]));
  assert.equal(by.alice.verifiedType, 0);
  assert.equal(by.blue_bob.verifiedType, 1);
  assert.equal(by.gold_org.verifiedType, 2);
  assert.equal(by.alice.name, 'Name alice');
  assert.equal(by.alice.followedBy, false);
});

test('parseFollowersPage 去重 + 忽略 UserUnavailable + 坏 JSON', () => {
  const dup = followersBody(['alice', 'alice'], '');
  const parsed = REL.parseFollowersPage(dup);
  assert.equal(parsed.users.length, 1);
  const bad = REL.parseFollowersPage('{not json');
  assert.equal(bad.users.length, 0);
  const entries = [
    { content: { itemContent: { user_results: { result: { __typename: 'UserUnavailable' } } } } },
    { content: { itemContent: { user_results: { result: { __typename: 'User', rest_id: '1', legacy: { screen_name: 'ok' } } } } } },
  ];
  const body = JSON.stringify({ data: { user: { result: { timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries }] } } } } } });
  const p = REL.parseFollowersPage(body);
  assert.equal(p.users.length, 1);
  assert.equal(p.users[0].handle, 'ok');
});

test('parseFollowersPage 区分 followed_by 缺失(undefined)与 false', () => {
  const mk = (screen_name, legacyExtra) => ({
    content: { itemContent: { user_results: { result: {
      __typename: 'User',
      rest_id: screen_name,
      legacy: Object.assign({ screen_name }, legacyExtra),
    } } } },
  });
  const entries = [
    mk('nofalse', { followed_by: false }),
    mk('nomissing', {}),
  ];
  const body = JSON.stringify({
    data: { user: { result: { timeline: { timeline: { instructions: [
      { type: 'TimelineAddEntries', entries },
    ] } } } } },
  });
  const parsed = REL.parseFollowersPage(body);
  const by = Object.fromEntries(parsed.users.map((u) => [u.handle, u]));
  assert.equal(by.nofalse.followedBy, false);
  assert.equal(by.nomissing.followedBy, undefined);
});

test('normHandle 去 @、转小写、去空格', () => {
  assert.equal(REL.normHandle('  @Alice '), 'alice');
  assert.equal(REL.normHandle(''), '');
});

/* ---------------- 采集会话与合并（正在关注） ---------------- */

function acct() {
  return { relation: REL.emptyRelation() };
}

test('emptyRelation 只含当前关注数据，无快照字段', () => {
  const rel = REL.emptyRelation();
  assert.deepEqual(Object.keys(rel).sort(), ['following', 'followingSession', 'lastFollowingAt', 'targetUserId']);
  assert.equal(rel.snapshots, undefined);
  assert.equal(rel.sessionHandles, undefined);
});

test('beginCaptureSession 首屏重置，续页保留', () => {
  const a = acct();
  a.relation.followingSession = { old: { handle: 'old' } };
  assert.equal(REL.beginCaptureSession(a.relation, '', D1, 'following'), true);
  assert.deepEqual(a.relation.followingSession, {});
  REL.mergeFollowers(a, [{ handle: 'alice' }], 'following', D1);
  assert.equal(REL.beginCaptureSession(a.relation, 'CUR2', D1 + 1, 'following'), false);
  assert.ok(a.relation.followingSession.alice);
  REL.mergeFollowers(a, [{ handle: 'bob' }], 'following', D1 + 2);
  assert.equal(Object.keys(a.relation.followingSession).length, 2);
  // 再次回到首屏（新会话）又清空
  assert.equal(REL.beginCaptureSession(a.relation, '', D1 + 3, 'following'), true);
  assert.deepEqual(a.relation.followingSession, {});
});

test('mergeFollowers 合并关注列表并记录时间', () => {
  const a = acct();
  REL.mergeFollowers(a, [
    { handle: 'alice', name: 'Alice', followedBy: false, verifiedType: 1 },
    { handle: 'bob', followedBy: true },
  ], 'following', D1);
  assert.equal(a.relation.lastFollowingAt, D1);
  assert.equal(a.relation.following.alice.followedBy, false);
  assert.equal(a.relation.followingSession.bob.followedBy, true);
});

/* ---------------- 没回关检测 ---------------- */

test('listNotFollowingBack 只列明确没回关的人，跳过互关与缺失字段', () => {
  const a = acct();
  REL.mergeFollowers(a, [
    { handle: 'alice', name: 'Alice', followedBy: false, verifiedType: 1 },
    { handle: 'bob', name: 'Bob', followedBy: true },
    { handle: 'carol', name: 'Carol' },
  ], 'following', D1);
  const list = REL.listNotFollowingBack(a);
  assert.equal(list.length, 1);
  assert.equal(list[0].handle, 'alice');
  assert.equal(list[0].verifiedType, 1);
});

test('mergeFollowers 用本次明确的 followedBy 覆盖旧值（对方取关后能检测到）', () => {
  const a = acct();
  REL.mergeFollowers(a, [{ handle: 'alice', followedBy: true }], 'following', D1);
  assert.equal(REL.listNotFollowingBack(a).length, 0, '起初互关，不在名单');
  REL.beginCaptureSession(a.relation, '', D2, 'following');
  REL.mergeFollowers(a, [{ handle: 'alice', followedBy: false }], 'following', D2);
  const list = REL.listNotFollowingBack(a);
  assert.equal(list.length, 1, '取关后应出现在没回关名单');
  assert.equal(list[0].handle, 'alice');
});

test('listNotFollowingBack 优先用当前会话集合（重新采集后不再列上次的人）', () => {
  const a = acct();
  REL.beginCaptureSession(a.relation, '', D1, 'following');
  REL.mergeFollowers(a, [{ handle: 'alice', followedBy: false }, { handle: 'bob', followedBy: true }], 'following', D1);
  assert.deepEqual(REL.listNotFollowingBack(a).map((u) => u.handle), ['alice']);
  REL.beginCaptureSession(a.relation, '', D2, 'following');
  REL.mergeFollowers(a, [{ handle: 'bob', followedBy: true }], 'following', D2);
  assert.equal(REL.listNotFollowingBack(a).length, 0, '会话重置后不应再列 alice');
});

test('followedByOf 返回明确状态，未知返回 undefined', () => {
  const a = acct();
  REL.mergeFollowers(a, [
    { handle: 'alice', followedBy: false },
    { handle: 'bob', followedBy: true },
    { handle: 'carol' },
  ], 'following', D1);
  assert.equal(REL.followedByOf(a, '@Alice'), false);
  assert.equal(REL.followedByOf(a, 'bob'), true);
  assert.equal(REL.followedByOf(a, 'carol'), undefined);
  assert.equal(REL.followedByOf(a, 'nobody'), undefined);
});

test('isNotFollowingBack 以 DOM 的"关注了你"标注为准（新版 GraphQL 字段缺失时的可靠信号）', () => {
  const a = acct();
  REL.mergeFollowers(a, [
    { handle: 'alice', followedBy: false },
    { handle: 'bob', followedBy: true },
    { handle: 'carol' },
  ], 'following', D1);
  assert.equal(REL.isNotFollowingBack(a, 'alice', false), true, '页面无"关注了你" -> 标注没回关');
  assert.equal(REL.isNotFollowingBack(a, 'alice', true), false, '页面明确"关注了你" -> 不标注，避免误报');
  assert.equal(REL.isNotFollowingBack(a, 'bob', false), true, 'DOM 说没标注 -> 即使 GraphQL 记录互关也以 DOM 为准');
  assert.equal(REL.isNotFollowingBack(a, 'bob', true), false, 'DOM 说互关 -> 不标注');
  assert.equal(REL.isNotFollowingBack(a, 'carol', false), true, 'DOM 说没标注 -> 标注（不依赖 GraphQL 的 undefined）');
  assert.equal(REL.isNotFollowingBack(a, 'carol', undefined), false, '未传 DOM 信号时回退 GraphQL，未知 -> 不标注');
});

test('applyDomFollowsYou 只在官方字段缺失时用 DOM 补，且不覆盖官方、不写未捕获账号', () => {
  const a = acct();
  REL.beginCaptureSession(a.relation, '', D1, 'following');
  REL.mergeFollowers(a, [
    { handle: 'alice', name: 'Alice' },                                    // 官方缺失 -> DOM 可补
    { handle: 'bob', name: 'Bob', followedBy: true, followedByField: 'relationship_perspectives.followed_by', followedBySrc: 'gql' }, // 官方已判定互关
    { handle: 'carol', name: 'Carol' },                                    // 官方缺失
  ], 'following', D1);

  // alice 页面无标签(false)，bob 页面也无标签(false，但官方是 true)，dave 未捕获
  const changed = REL.applyDomFollowsYou(a, { alice: false, bob: false, dave: false }, D2);
  assert.equal(REL.followedByOf(a, 'alice'), false, '官方缺失，DOM 补为没回关');
  assert.equal(REL.followedByOf(a, 'bob'), true, '官方字段优先，DOM 的 false 不覆盖官方 true');
  assert.equal(REL.followedByOf(a, 'dave'), undefined, '未捕获账号不写入');
  assert.deepEqual(REL.listNotFollowingBack(a).map((u) => u.handle).sort(), ['alice'], '只有 alice 进没回关名单');

  // 幂等：同样状态再回写不产生变化
  assert.equal(REL.applyDomFollowsYou(a, { alice: false, bob: false, dave: false }, D2 + 1), 0);

  // 官方缺失的人后来页面出现"关注了你" -> DOM 回填 true，从名单移除
  assert.equal(REL.applyDomFollowsYou(a, { alice: true }, D2 + 2), 1);
  assert.ok(!REL.listNotFollowingBack(a).some((u) => u.handle === 'alice'), '回填互关后 alice 从名单移除');
});

/* ---------------- classifyVerification（认证徽章数据） ---------------- */

test('classifyVerification 区分蓝/金/灰/无', () => {
  assert.equal(R.classifyVerification({ verified_type: 1, is_blue_verified: true }).kind, 'blue');
  assert.equal(R.classifyVerification({ verified_type: 2 }).kind, 'gold');
  assert.equal(R.classifyVerification({ verified_type: 3 }).kind, 'gray');
  assert.equal(R.classifyVerification({ verified_type: 0 }).kind, 'none');
  assert.equal(R.classifyVerification({ legacy: { verified: true } }).kind, 'blue');
});

/* ---------------- DOM 回写与名单点击跳转的静态接线 ---------------- */

test('关系面板静态接线：红条按本行"关注了你"标签判定、头像锚点不进 bio、面板名单可点、账号行可跳转', () => {
  const fs = require('fs');
  const path = require('path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  const view = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  const styles = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'styles.js'), 'utf8');

  // 唯一判据 = X 本行渲染的「关注了你」标签
  assert.match(main, /const NFB_FOLLOWS_TEXT = \/关注了你\|follows you\/i/, '应识别官方"关注了你"标签');
  assert.match(main, /function nfbFindRow\(avatar, handle\)/, '应从头像定位到本行容器');
  assert.match(main, /NFB_FOLLOWS_TEXT\.test\(String\(row\.textContent/, '读本行标签判定互关');
  // 头像为唯一行锚点：bio 里的 @提及没有头像，绝不会被当用户
  assert.ok(main.includes('UserAvatar-Container-'), '应以头像为行锚点');
  assert.match(main, /avCount === 1 && nameLink/, '行容器须恰好一个头像，避免爬到 bio 提及');
  assert.match(main, /if \(nfbHandleLink\(a\) === handle && \/\^@\/.test\(txt\)\)/, '只认 @ 开头的名字链接');
  assert.match(main, /if \(followsYou\) \{[\s\S]*?badge\.remove\(\)/, '互关则移除红条');
  assert.doesNotMatch(main, /for \(const u of REL\.listNotFollowingBack\(acct\)\)[\s\S]{0,200}notBack/, '不应靠后台名单驱动红条');
  // 守护定时器防 React 冲掉 badge
  assert.match(main, /nfbGuardTimer = setInterval/, '守护定时器防 React 冲掉 badge');
  assert.match(main, /isFollowingPage\(\)/, '页面判断应存在');
  // handle 提取只认 X 自家域名
  assert.match(main, /function handleFromHref/, '应有 handle 提取函数');
  assert.match(main, /host !== 'x\.com' && host !== 'twitter\.com'/, '外链域名不应算作 handle');
  // 红条插在名字旁 @handle 链接后，不进 bio
  assert.match(main, /nameLink\.insertAdjacentElement\('afterend', badge\)/, '红条应插到名字旁 @handle 链接后，不进 bio');
  assert.match(main, /setAttribute\('data-xb-nfb-handle', handle\)/, '插入时应写入 handle 身份标记');
  assert.match(main, /if \(!seen\.has\(h\)\) el\.remove\(\)/, '已互关/离开列表应清掉残留红条');
  // 点击"没回关"数字定位名单 + 点击账号跳转主页
  assert.match(main, /act === 'relation-nfb-list'/);
  assert.match(main, /act === 'relation-open-profile'/);
  assert.match(main, /x\.com\/' \+ encodeURIComponent\(h\)/);
  assert.match(view, /'relation-nfb-list'/, '没回关数字应带可点击 act');
  assert.match(view, /data-act="relation-open-profile" data-handle=/);
  assert.match(styles, /\.rel-stat\.is-clickable/);
  assert.match(styles, /\.rel-user\.is-clickable/);
});

/* ---------------- 没回关名单多时的表格 + 逐条检查 ---------------- */

function accountWithNotBack(count) {
  const a = acct();
  REL.beginCaptureSession(a.relation, '', D1, 'following');
  const users = [];
  for (let i = 0; i < count; i++) users.push({ handle: `user${i}`, name: `User ${i}`, followedBy: false });
  REL.mergeFollowers(a, users, 'following', D1);
  return a;
}

function renderRelation(a, ui) {
  const settings = Object.assign({}, S.DEFAULT_SETTINGS, { panelTab: 'relation' });
  const m = V.buildModel(a, settings, D2);
  return V.render(m, Object.assign({ collapsed: false, dismissOnboard: true, dismissSpotlight: true }, ui || {}));
}

test('没回关人数少(<20)时用卡片列表，不出现表格', () => {
  const a = accountWithNotBack(5);
  const html = renderRelation(a);
  assert.match(html, /class="rel-list"/);
  assert.doesNotMatch(html, /rel-nfb-table/);
  assert.doesNotMatch(html, /data-act="relation-nfb-prev"/);
});

test('没回关人数多(>=20)时出表格，每行带链接与上/下一个导航', () => {
  const a = accountWithNotBack(25);
  const html = renderRelation(a);
  assert.match(html, /class="rel-nfb-table"/, '应渲染表格');
  assert.match(html, /data-act="relation-nfb-prev"/, '有上一个按钮');
  assert.match(html, /data-act="relation-nfb-next"/, '有下一个按钮');
  assert.match(html, /data-act="relation-nfb-pick"/, '行可点选');
  assert.match(html, /data-act="relation-open-profile" data-handle=/, '表内有主页链接');
  assert.match(html, /第 <b>1<\/b> \/ 25 个/, '显示第 1 / 25 个');
  assert.match(html, /rel-nfb-row is-current/, '首行高亮为当前');
  assert.equal((html.match(/rel-nfb-link/g) || []).length, 25, '每行一个链接');
});

test('逐条检查：传入 relationNfbIdx 时高亮对应行并更新计数', () => {
  const a = accountWithNotBack(25);
  const html = renderRelation(a, { relationNfbIdx: 7 });
  assert.match(html, /第 <b>8<\/b> \/ 25 个/, '索引 7 显示第 8 个');
  // 第 8 行应高亮：定位含 user7 的那一行 tr
  const rowMatch = html.match(/<tr class="rel-nfb-row[^"]*"[^>]*data-idx="7"[^>]*>/);
  assert.ok(rowMatch, '存在 data-idx=7 的行');
  assert.match(rowMatch[0], /is-current/, 'data-idx=7 行高亮');
  // 打开主页按钮指向当前账号
  assert.match(html, /class="rel-nfb-open" data-act="relation-open-profile" data-handle="user7"/);
});

test('relationNfbIdx 越界时收敛到合法范围', () => {
  const a = accountWithNotBack(25);
  const htmlHigh = renderRelation(a, { relationNfbIdx: 999 });
  assert.match(htmlHigh, /第 <b>25<\/b> \/ 25 个/, '越界高位收敛到最后一条');
  const htmlNeg = renderRelation(a, { relationNfbIdx: -5 });
  assert.match(htmlNeg, /第 <b>1<\/b> \/ 25 个/, '负数收敛到第一条');
});

test('表格静态接线：上一个/下一个/选行动作与状态字段存在', () => {
  const fs = require('fs');
  const path = require('path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'main.js'), 'utf8');
  assert.match(main, /relationNfbIdx: 0/, 'ui 有当前索引状态');
  assert.match(main, /act === 'relation-nfb-prev' \|\| act === 'relation-nfb-next'/, '上/下一个动作已接线');
  assert.match(main, /act === 'relation-nfb-pick'/, '选行动作已接线');
  assert.match(main, /REL\.listNotFollowingBack\(acct\)\.length/, '用真实名单长度做边界');
});

/* ---------------- 判定来源标记 ---------------- */

test('parseFollowersPage 优先读官方字段 relationship_perspectives.followed_by（真实样本结构）', () => {
  // 复刻 2026-12-21 真实样本：新版 Following 响应，互关关系放在 relationship_perspectives 里
  const mkUser = (h, followedBy) => ({
    content: { itemContent: { user_results: { result: {
      __typename: 'User',
      rest_id: 'id-' + h,
      core: { screen_name: h, name: h },
      relationship_perspectives: {
        followed_by: followedBy, following: true, muting: false,
        blocked_by: false, blocking: false, live_following: false,
      },
      // 旧字段 legacy.followed_by 完全缺失 —— 旧代码因此一个都读不到
    } } } },
  });
  const entries = [
    mkUser('alice', true),   // 互关
    mkUser('bob', false),    // 没回关
    mkUser('carol', true),   // 互关
  ];
  const body = JSON.stringify({ data: { user: { result: {
    timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries }] } },
  } } } });
  const parsed = REL.parseFollowersPage(body);
  const by = Object.fromEntries(parsed.users.map((u) => [u.handle, u]));
  assert.equal(by.alice.followedBy, true, '官方字段 true -> 互关');
  assert.equal(by.bob.followedBy, false, '官方字段 false -> 没回关');
  assert.equal(by.carol.followedBy, true);
  assert.equal(by.bob.followedByField, 'relationship_perspectives.followed_by', '来源应是官方字段');
  assert.equal(by.bob.followedBySrc, 'gql');
  const a = acct();
  REL.mergeFollowers(a, parsed.users, 'following', D1);
  assert.deepEqual(REL.listNotFollowingBack(a).map((u) => u.handle), ['bob'], '只有官方字段 false 的人进没回关名单');
});

test('parseFollowersPage 记录 followedBy 来源 gql 与字段路径', () => {
  const body = followersBody(['alice', 'bob'], '');
  // 给 alice 一个明确的官方字段
  const j = JSON.parse(body);
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.legacy && n.legacy.screen_name === 'bob') delete n.legacy.followed_by;
    for (const k of Object.keys(n)) if (n[k] && typeof n[k] === 'object') visit(n[k]);
  };
  visit(j);
  const parsed = REL.parseFollowersPage(JSON.stringify(j));
  const alice = parsed.users.find((u) => u.handle === 'alice');
  assert.equal(alice.followedBy, false);
  assert.equal(alice.followedBySrc, 'gql');
  assert.equal(alice.followedByField, 'legacy.followed_by');
  const bob = parsed.users.find((u) => u.handle === 'bob');
  assert.equal(bob.followedBySrc, '', '缺失字段的来源为空');
});

test('mergeFollowers 保留 gql 来源，applyDomFollowsYou 标记为 dom', () => {
  const a = S.emptyAccount('u');
  const D0 = Date.parse('2026-12-10T09:00:00Z');
  REL.mergeFollowers(a, [
    { handle: 'alice', followedBy: false, followedByField: 'legacy.followed_by', followedBySrc: 'gql' },
    { handle: 'bob' },
  ], 'following', D0);
  assert.equal(a.relation.following.alice.followedBySrc, 'gql');
  // DOM 回写：bob 互关、alice 也确认为 false（dom 补丁不应覆盖 gql 来源）
  REL.applyDomFollowsYou(a, { alice: false, bob: true }, D0 + 1000);
  assert.equal(a.relation.following.alice.followedBySrc, 'gql', 'gql 来源优先保留');
  assert.equal(a.relation.following.bob.followedBy, true);
  assert.equal(a.relation.following.bob.followedBySrc, 'dom', 'DOM 回写标记为 dom');
});

test('关系面板不再显示自检卡片与导出按钮（恢复简洁）', () => {
  const a = S.emptyAccount('u');
  const D0 = Date.parse('2026-12-10T09:00:00Z');
  REL.mergeFollowers(a, [
    { handle: 'a', followedBy: false },
    { handle: 'b', followedBy: true },
  ], 'following', D0);
  const html = renderRelation(a, {});
  assert.doesNotMatch(html, /class="rel-selfcheck"/, '自检卡片已移除');
  assert.doesNotMatch(html, /relation-export-selfcheck/, '导出自检按钮已移除');
  assert.doesNotMatch(html, /relation-export-raw/, '导出原始样本按钮已移除');
  assert.match(html, /relation-clear/, '保留清除按钮');
});
