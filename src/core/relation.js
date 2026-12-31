/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/*
 * 关系模块：没回关检测（纯函数，可在 Node 里测试）。
 *
 * 设计原则：
 * - 只读复用 X 页面的 Following（正在关注）GraphQL 响应，不主动构造请求。
 * - 判定依据：X 在"正在关注"列表里给互关用户标注"关注了你"(followed_by=true)，
 *   没有该标注的即为"我关注了 TA、但 TA 没关注我"。
 * - 页面 DOM 上用户名旁的"关注了你"标签是最直接的实时信号，红条以它为准。
 * - 不做任何"存快照→隔天对比→推测掉粉"的判断，只看当前这一次采集的数据。
 * - 数据存在本机，按账号 handle 分区（由 store 管理）。
 */
(function (root) {
  'use strict';

  const USER_KEEP_MAX = 30000; // 单个列表最多记录的 handle 数，防止无限膨胀

  function normHandle(s) {
    return String(s || '').trim().toLowerCase().replace(/^@/, '');
  }

  /**
   * 从 Following GraphQL 响应中提取用户列表 + cursor。
   * 兼容两种常见结构：
   *  A) data.user.result.timeline.timeline.instructions[].entries[]
   *  B) data.user.result.following_timeline .timeline.instructions[]
   * 每条用户可能位于 content.itemContent.user_results.result 或 content.user.Result。
   */
  function parseFollowersPage(rawText) {
    let json;
    try {
      json = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
    } catch (e) {
      return { users: [], cursor: '', total: null };
    }
    if (!json || typeof json !== 'object') return { users: [], cursor: '', total: null };

    const users = new Map();
    let cursor = '';
    let total = null;

    const visit = (node, depth) => {
      if (!node || typeof node !== 'object' || depth > 30) return;
      if (Array.isArray(node)) {
        for (const item of node) visit(item, depth + 1);
        return;
      }
      if (node.approximated_count != null && total == null) {
        const n = Number(node.approximated_count);
        if (Number.isFinite(n)) total = n;
      }
      if (node.entryType === 'TimelineCursor' || (node.content && node.content.cursorType === 'next')) {
        const c = node.content && (node.content.value || node.content.cursor);
        if (typeof c === 'string' && c && node.content && node.content.cursorType === 'next') cursor = c;
      }
      const res = node.user_results && node.user_results.result
        || node.userResult && node.userResult.result
        || node.result && node.result.__typename && /^User/.test(node.result.__typename) ? node : null;

      const pickUser = (u) => {
        if (!u || typeof u !== 'object') return;
        if (u.__typename === 'UserUnavailable') return;
        const legacy = u.legacy || {};
        const core = u.core || {};
        const handle = normHandle(legacy.screen_name || core.screen_name || u.screen_name);
        if (!handle) return;
        let verifiedType = 0;
        if (u.verified_type != null) verifiedType = Number(u.verified_type) || 0;
        else if (legacy.verified_type != null) verifiedType = Number(legacy.verified_type) || 0;
        else if (u.is_blue_verified) verifiedType = 1;
        else if (legacy.verified) verifiedType = 1;
        const avatar = (u.avatar && (u.avatar.image_url || u.avatar.imageUrl)) ||
          legacy.profile_image_url_https || legacy.profile_image_url || '';
        // followed_by = 该用户是否关注了"我"。明确 true/false 才算数；缺失记为 undefined。
        // 2026-12-21 真实样本确认：新版 X 的 Following 响应里，
        // relationship_perspectives.followed_by 每人都有（样本 48 true / 2 false），是最准的官方信号。
        // 页面 DOM 的"关注了你"标签仅在官方字段缺失时兜底。
        const rp = u.relationship_perspectives || {};
        let followedBy;
        let followedByField = '';
        const FOLLOW_FIELD_CANDIDATES = [
          ['relationship_perspectives.followed_by', rp.followed_by],
          ['legacy.followed_by', legacy.followed_by],
          ['followed_by', u.followed_by],
          ['legacy.follows_you', legacy.follows_you],
          ['follows_you', u.follows_you],
          ['relationship.followed_by', u.relationship && u.relationship.followed_by],
          ['viewer_follows', u.viewer_follows],
        ];
        for (const [path, val] of FOLLOW_FIELD_CANDIDATES) {
          if (typeof val === 'boolean') { followedBy = val; followedByField = path; break; }
        }
        users.set(handle, {
          handle,
          name: String(legacy.name || core.name || u.name || '').trim(),
          userId: String(u.rest_id || u.id || core.rest_id || ''),
          avatar: typeof avatar === 'string' && avatar.startsWith('http') ? avatar : '',
          verifiedType,
          followedBy,
          followedByField,
          followedBySrc: typeof followedBy === 'boolean' ? 'gql' : '',
        });
      };

      if (node.__typename === 'User' || node.__typename === 'UserUnavailable') {
        pickUser(node);
      } else if (node.content && node.content.itemContent && node.content.itemContent.user_results) {
        pickUser(node.content.itemContent.user_results.result);
      } else if (node.itemContent && node.itemContent.user_results) {
        pickUser(node.itemContent.user_results.result);
      } else if (res && node.user_results) {
        pickUser(node.user_results.result);
      }

      for (const key of Object.keys(node)) {
        const v = node[key];
        if (v && typeof v === 'object') visit(v, depth + 1);
      }
    };

    visit(json, 0);
    return { users: [...users.values()], cursor, total };
  }

  function emptyRelation() {
    return {
      following: {},        // handle -> { handle, name, avatar, verifiedType, followedBy, seenAt }
      followingSession: {}, // 当前采集会话的"正在关注"集合（首屏重置，翻页追加）
      lastFollowingAt: 0,
      targetUserId: '',
    };
  }

  /**
   * 开始一轮"正在关注"采集会话。cursor 为空代表首屏，此时清空临时集合，
   * 让名单只反映当前这一次打开页面实际看到的人。
   * 返回 true 表示这是新一轮的首屏。
   */
  function beginCaptureSession(rel, cursor, now, kind) {
    if (!rel || typeof rel !== 'object') return false;
    const c = typeof cursor === 'string' ? cursor.trim() : '';
    if (!c) {
      rel.followingSession = {};
      return true;
    }
    if (!rel.followingSession || typeof rel.followingSession !== 'object') rel.followingSession = {};
    return false;
  }

  /** 把一页"正在关注"用户合并进集合（兼容旧的 kind 参数，其他 kind 一律当 following 处理）。 */
  function mergeFollowers(acct, users, kind, now) {
    const ts = Number.isFinite(now) ? now : Date.now();
    if (!acct.relation) acct.relation = emptyRelation();
    const rel = acct.relation;
    if (!rel.following) rel.following = {};
    if (!rel.followingSession) rel.followingSession = {};
    const list = Array.isArray(users) ? users : [];
    for (const u of list) {
      const h = normHandle(u && u.handle);
      if (!h) continue;
      const prev = rel.following[h] || {};
      // 本次有明确布尔值就以本次为准（对方取关后能从 true 更新为 false）；缺失时保留旧值。
      const hasBool = typeof u.followedBy === 'boolean';
      const followedBy = hasBool ? u.followedBy : prev.followedBy;
      const entry = {
        handle: h,
        name: String(u.name || prev.name || '').trim(),
        avatar: u.avatar || prev.avatar || '',
        verifiedType: u.verifiedType != null ? u.verifiedType : (prev.verifiedType || 0),
        followedBy,
        // 判定来源：gql=官方字段布尔值；dom=页面"关注了你"标注；''=未知。
        followedBySrc: hasBool ? 'gql' : (prev.followedBySrc || ''),
        followedByField: hasBool ? (u.followedByField || '') : (prev.followedByField || ''),
        seenAt: ts,
      };
      rel.following[h] = entry;
      rel.followingSession[h] = entry;
    }
    rel.lastFollowingAt = ts;

    const keys = Object.keys(rel.following);
    if (keys.length > USER_KEEP_MAX) {
      keys.sort((a, b) => (rel.following[a].seenAt || 0) - (rel.following[b].seenAt || 0));
      for (const k of keys.slice(0, keys.length - USER_KEEP_MAX)) delete rel.following[k];
    }
    return acct;
  }

  /**
   * 列出"我关注了 TA、但 TA 没关注我"的人。只看当前 following 数据的 followedBy 字段。
   * 优先用当前采集会话的集合，会话为空时回退到累积列表（兼容老数据）。
   * 字段缺失(undefined)的跳过，避免误报。
   */
  function listNotFollowingBack(acct) {
    if (!acct || !acct.relation) return [];
    const rel = acct.relation;
    const session = rel.followingSession && Object.keys(rel.followingSession).length ? rel.followingSession : null;
    const following = session || rel.following || {};
    const out = [];
    for (const h of Object.keys(following)) {
      const u = following[h];
      if (!u) continue;
      if (u.followedBy !== false) continue;
      out.push({
        handle: h,
        name: String(u.name || ''),
        avatar: u.avatar || '',
        verifiedType: Number(u.verifiedType) || 0,
        seenAt: Number(u.seenAt) || 0,
      });
    }
    out.sort((a, b) => b.seenAt - a.seenAt);
    return out;
  }

  /** 查某个 handle 当前的 followedBy 状态（优先当前会话，回退累积列表）。undefined=未知。 */
  function followedByOf(acct, handle) {
    const h = normHandle(handle);
    if (!h || !acct || !acct.relation) return undefined;
    const rel = acct.relation;
    const inSession = rel.followingSession && rel.followingSession[h];
    const inAll = rel.following && rel.following[h];
    const u = inSession || inAll;
    return u ? u.followedBy : undefined;
  }

  /**
   * 页面注入用：判断某个"正在关注"用户行是否该标"未关注你"。
   * 唯一依据就是 X 页面上用户名旁的"关注了你"标签：
   * domFollowsYou=true  -> 有标签，互关，绝不标记。
   * domFollowsYou=false -> 没标签，没回关，直接标记。
   * 未传（undefined）时回退到 GraphQL 的 followedBy===false，未知一律不标，避免误报。
   */
  function isNotFollowingBack(acct, handle, domFollowsYou) {
    if (typeof domFollowsYou === 'boolean') return !domFollowsYou;
    return followedByOf(acct, handle) === false;
  }

  /**
   * 把"正在关注"页 DOM 上读到的"关注了你"标注批量回写进采集数据。
   * 页面 DOM 的"关注了你"标签作为补充信号：
   * - 官方字段(gql)已给出布尔值时，绝不覆盖（官方字段最准，DOM 读不到标签不代表没回关）。
   * - 官方字段缺失时，用 DOM 标签补；DOM 也没扫到的人不写入（避免把无关账号算进来）。
   * @param statuses { [handle]: boolean } true=互关(关注了你)、false=没回关
   * @returns 实际发生变化的条数
   */
  function applyDomFollowsYou(acct, statuses, now) {
    if (!acct || !acct.relation || !statuses || typeof statuses !== 'object') return 0;
    const rel = acct.relation;
    const ts = Number.isFinite(now) ? now : Date.now();
    let changed = 0;
    for (const rawHandle of Object.keys(statuses)) {
      const h = normHandle(rawHandle);
      if (!h) continue;
      const val = statuses[rawHandle];
      if (typeof val !== 'boolean') continue;
      const inSession = rel.followingSession && rel.followingSession[h];
      const inAll = rel.following && rel.following[h];
      // 官方字段有明确布尔值 -> 以官方为准，DOM 不覆盖
      const gqlDecided = (inAll && inAll.followedBySrc === 'gql' && typeof inAll.followedBy === 'boolean')
        || (inSession && inSession.followedBySrc === 'gql' && typeof inSession.followedBy === 'boolean');
      if (gqlDecided) continue;
      // 官方缺失：用 DOM 补，但只补已捕获的人（避免把搜索/推荐里的无关账号算进来）
      if (!inAll && !inSession) continue;
      if (inAll && inAll.followedBy !== val) {
        rel.following[h] = Object.assign({}, inAll, {
          handle: h, followedBy: val, followedBySrc: 'dom',
          followedByField: (inAll && inAll.followedByField) || 'dom:关注了你', seenAt: ts,
        });
        changed++;
      }
      if (inSession && inSession.followedBy !== val) {
        rel.followingSession[h] = Object.assign({}, inSession, {
          handle: h, followedBy: val, followedBySrc: 'dom',
          followedByField: (inSession && inSession.followedByField) || 'dom:关注了你', seenAt: ts,
        });
      }
    }
    return changed;
  }

  const api = {
    normHandle,
    parseFollowersPage,
    emptyRelation,
    beginCaptureSession,
    mergeFollowers,
    listNotFollowingBack,
    followedByOf,
    isNotFollowingBack,
    applyDomFollowsYou,
    USER_KEEP_MAX,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { relation: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
