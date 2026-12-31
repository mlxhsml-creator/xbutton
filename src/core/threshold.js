/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/*
 * 门槛进度模块：按天记录 X 官方"认证首页时间线曝光"（截图里的 24.1K）数字，
 * 计算每日新增、最近增量序列，并基于官方数字本身估算达标天数。
 *
 * 设计原则：
 * - 只记录来自官方资格页（ocr.progress 里"曝光"项）的数字，不用本地 daily 估算混入口径。
 * - 同一天多次捕获覆盖为当天最新的值；跨天追加一条。
 * - 每日新增 = 当天值 - 上一次不同日期的值（可能为负，说明 90 天窗口滚出）。
 * - ETA 至少需要两个不同日期的记录才给结论，否则标注"积累中"。
 * - ETA 口径：所有真实每日净增取简单平均（含负值），再据此外推；不做加权、不取两档较大值。
 * - 总粉丝数按天独立记录，不写进曝光 history，避免污染 ETA 口径。
 * - 纯函数，可在 Node 里测试。
 */
(function (root) {
  'use strict';

  const KEEP_MAX = 400;
  const ETA_ALGO = 'simple-avg-v2'; // 算法版本标记：旧缓存无此标记，升级后用新算法重建，避免继续显示旧的加权天数

  function isoDay(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  function emptyThreshold() {
    return {
      history: [],   // [{ day, value, target, ts }] 按天升序
      followersHistory: [], // [{ day, followers, ts }] 按天升序，真实采集
      lastValue: null,
      lastDay: '',
      createdAt: 0,
      etaCache: null, // 最近一次「官方数字有真实变化」时算出的 ETA；今日 +0 时冻结显示，不重算
    };
  }

  function ensure(acct) {
    if (!acct.threshold || typeof acct.threshold !== 'object') acct.threshold = emptyThreshold();
    const th = acct.threshold;
    if (!Array.isArray(th.history)) th.history = [];
    if (!Array.isArray(th.followersHistory)) th.followersHistory = [];
    if (!('etaCache' in th)) th.etaCache = null; // 兼容老版本持久化数据
    return th;
  }

  function normValue(v) {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
  }

  /**
   * 记录一条官方认证曝光数字（按天）。
   * @param acct 账号对象
   * @param rawValue 官方当前值（如 24100）
   * @param rawTarget 官方目标值（如 500000），可选
   * @param now 时间戳
   * @param dayKey 可选，形如 '2026-12-17'；不传则用 UTC 日
   * @returns { ok, isNewDay, day, value, gain }
   */
  function record(acct, rawValue, rawTarget, now, dayKey) {
    const value = normValue(rawValue);
    if (value == null) return { ok: false, reason: 'invalid' };
    const ts = Number.isFinite(now) ? now : Date.now();
    const day = typeof dayKey === 'string' && dayKey ? dayKey : isoDay(ts);
    const target = Number(rawTarget) > 0 ? Number(rawTarget) : 500000;
    const th = ensure(acct);
    if (!th.createdAt) th.createdAt = ts;

    const idx = th.history.findIndex((h) => h && h.day === day);
    const entry = { day, value, target, ts };
    if (idx >= 0) th.history[idx] = entry;
    else th.history.push(entry);
    th.history.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    while (th.history.length > KEEP_MAX) th.history.shift();

    th.lastValue = value;
    th.lastDay = day;

    const prev = previousDistinct(th.history, day);
    const gain = prev ? value - prev.value : null;

    // 官方数字有真实变化时才重算并缓存 ETA（供今日 +0 时冻结显示）。
    // gain === 0 表示官方今天还没出数（沿用旧值），此时保留上次缓存，不重算、不覆盖。
    if (gain !== null && gain !== 0) {
      try {
        const e = computeEtaInternal(th, { now: ts });
        if (e && !e.pending) th.etaCache = e;
      } catch (err) { /* 缓存失败不影响记录主流程 */ }
    }

    return {
      ok: true,
      isNewDay: idx < 0,
      day,
      value,
      gain,
    };
  }

  function previousDistinct(history, beforeDay) {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i] && history[i].day !== beforeDay) return history[i];
    }
    return null;
  }

  /** 今日（最新一天）相对上一次不同日期的新增量；不足两天返回 null。 */
  function dailyGain(acct) {
    const th = acct && acct.threshold;
    const h = th && Array.isArray(th.history) ? th.history : [];
    if (h.length < 2) return null;
    const last = h[h.length - 1];
    const prev = previousDistinct(h, last.day);
    if (!prev) return null;
    return {
      value: last.value - prev.value,
      fromDay: prev.day,
      toDay: last.day,
      fromValue: prev.value,
      toValue: last.value,
    };
  }

  /**
   * 最近若干个"每日新增"序列（按天，只有与上一次不同日期才产生一条）。
   * 返回 [{ day, value, gain }]，value 为当天累计值，gain 为相对上一天的新增。
   */
  function gainSeries(acct, limit) {
    const th = acct && acct.threshold;
    const h = th && Array.isArray(th.history) ? th.history : [];
    const n = Number(limit) > 0 ? Math.min(KEEP_MAX, Math.floor(Number(limit))) : 14;
    const out = [];
    for (let i = 0; i < h.length; i++) {
      const prev = i > 0 ? h[i - 1] : null;
      out.push({
        day: h[i].day,
        value: h[i].value,
        gain: prev ? h[i].value - prev.value : null,
      });
    }
    return out.slice(-n);
  }

  /**
   * 记录一条真实总粉丝数，按天覆盖为当天最新值。
   * 单独存 followersHistory，不写曝光 history，避免影响 ETA 与每日曝光净增。
   */
  function recordFollowers(acct, rawFollowers, now, dayKey) {
    const f = normValue(rawFollowers);
    if (f == null) return { ok: false, reason: 'invalid' };
    const ts = Number.isFinite(now) ? now : Date.now();
    const day = typeof dayKey === 'string' && dayKey ? dayKey : isoDay(ts);
    const th = ensure(acct);
    const idx = th.followersHistory.findIndex((h) => h && h.day === day);
    const entry = idx >= 0 ? Object.assign({}, th.followersHistory[idx]) : { day };
    entry.followers = f;
    entry.ts = ts;
    if (idx >= 0) th.followersHistory[idx] = entry;
    else th.followersHistory.push(entry);
    th.followersHistory.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    while (th.followersHistory.length > KEEP_MAX) th.followersHistory.shift();
    return { ok: true, isNewDay: idx < 0, day, followers: f };
  }

  /**
   * 曝光历史与总粉丝历史按天合并，用于每日增量表与 Excel 导出。
   * 返回 [{ day, value, gain, followers }]，缺数据的字段为 null（表示「—」，不编造）。
   */
  function combinedSeries(acct, limit) {
    const th = acct && acct.threshold;
    const ih = th && Array.isArray(th.history) ? th.history : [];
    const fh = th && Array.isArray(th.followersHistory) ? th.followersHistory : [];
    const map = new Map();
    for (const h of ih) {
      if (!h || !h.day) continue;
      map.set(h.day, {
        day: h.day,
        value: normValue(h.value),
        target: Number(h.target) > 0 ? Number(h.target) : null,
        ts: Number(h.ts) || 0,
        followers: null,
      });
    }
    for (const h of fh) {
      if (!h || !h.day) continue;
      const f = normValue(h.followers);
      if (f == null) continue;
      let row = map.get(h.day);
      if (!row) {
        row = { day: h.day, value: null, target: null, ts: 0, followers: null };
        map.set(h.day, row);
      }
      row.followers = f;
      row.ts = Math.max(row.ts, Number(h.ts) || 0);
    }
    const rows = [...map.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    let lastImp = null;
    for (const r of rows) {
      r.gain = lastImp != null && r.value != null ? r.value - lastImp : null;
      if (r.value != null) lastImp = r.value;
    }
    const n = Number(limit) > 0 ? Math.min(KEEP_MAX, Math.floor(Number(limit))) : 14;
    return rows.slice(-n);
  }

  /**
   * 基于官方数字的达标天数估算（90 天滚动窗口）。
   *
   * 口径（用户确认）：所有真实每日净增取简单平均，再据此外推。
   *   - 每日净增 = 当天官方值 − 上一次不同日期的值，可能为负（90 天窗口滚出）。
   *   - 日均净增 = 近 N 个相邻净增的简单算术平均（含负值），不做加权、不取两档较大值。
   *   - 预计剩余天数 = ⌈(目标 − 当前) ÷ 日均净增⌉。
   * 至少两个不同日期记录、且日均净增 > 0 才给结论，否则标注"积累中"/"no-growth"。
   * 字段 days / conservativeDays / perDay / conservativePerDay 全部统一为同一档简单平均，
   * 仅为兼容旧展示层与持久化数据而保留，不再有"中性/保守"两套口径。
   */
  /**
   * 纯计算核心：基于当前历史给出 ETA，不读写缓存。
   * 抽出来供 record（有真实增量时刷新缓存）和 eta（渲染时判断冻结）共用同一套口径。
   */
  function computeEtaInternal(th, opts) {
    const h = th && Array.isArray(th.history) ? th.history : [];
    const o = opts || {};
    const fallbackTarget = Number(o.target) > 0 ? Number(o.target) : 500000;
    const last = h.length ? h[h.length - 1] : null;
    const current = last ? last.value : null;
    const target = last && Number(last.target) > 0 ? last.target : fallbackTarget;

    const base = {
      pending: true, days: null, conservativeDays: null, perDay: null, conservativePerDay: null,
      current, target, samples: 0, reason: '', algo: ETA_ALGO,
    };
    if (!last) return Object.assign(base, { reason: 'no-data' });
    if (current >= target) {
      return Object.assign(base, { pending: false, days: 0, conservativeDays: 0, samples: h.length, reason: 'met' });
    }
    if (h.length < 2) return Object.assign(base, { reason: 'need-more-days' });

    // 取最近 N 天的相邻净增；保留负值——90 天窗口滚出会让某些天净增为负，丢掉会偏乐观。
    const window = Math.max(2, Math.min(14, Number(o.window) > 0 ? Number(o.window) : 14));
    const slice = h.slice(-(window + 1));
    const gains = [];
    for (let i = 1; i < slice.length; i++) {
      const g = slice[i].value - slice[i - 1].value;
      if (Number.isFinite(g)) gains.push(g);
    }
    if (!gains.length) return Object.assign(base, { reason: 'no-growth' });

    // 唯一口径：所有真实净增的简单算术平均（含负值）。
    const perDay = gains.reduce((a, b) => a + b, 0) / gains.length;
    if (!(perDay > 0)) return Object.assign(base, { reason: 'no-growth' });

    const remaining = target - current;
    const days = Math.ceil(remaining / perDay);
    // 四个字段统一为同一档；保留旧字段名只为兼容，不再有中性/保守差异。
    return {
      pending: false,
      days,
      conservativeDays: days,
      perDay: Math.round(perDay),
      conservativePerDay: Math.round(perDay),
      current,
      target,
      samples: gains.length + 1,
      window,
      algo: ETA_ALGO,
      reason: '',
    };
  }

  /** 截掉末尾连续的「+0 没更新」日，返回可用于补建缓存的历史；不足两天返回 null。 */
  function trimTrailingFlat(th) {
    const h = th && Array.isArray(th.history) ? th.history : [];
    if (h.length < 2) return null;
    const out = h.slice();
    while (out.length > 1) {
      const last = out[out.length - 1];
      const prev = previousDistinct(out, last.day);
      if (prev && prev.value === last.value) out.pop();
      else break;
    }
    return out.length >= 2 ? { history: out } : null;
  }

  /**
   * 达标天数估算——带「今日 +0 冻结」语义。
   *
   * 官方数字今天没出数时，record 会记一条与昨天相同的值（gain === 0）。
   * 此时不重算天数，返回上一次有真实增量时缓存的结论——把「官方还没更新」
   * 和「增长停滞」区分开，避免一个 0 把天数从 79 拉到 214。
   * 一旦官方出了新数字（gain ≠ 0，含负增长），record 会刷新缓存，天数随之重算。
   */
  function eta(acct, opts) {
    const th = acct && acct.threshold;
    const fresh = computeEtaInternal(th, opts);
    const gain = dailyGain(acct);
    const todayStalled = !!(gain && gain.value === 0);
    // 只有新算法写入的缓存才可沿用；旧算法（无 algo 标记或版本不符）的缓存视为无效，
    // 否则升级后今日 +0 会继续冻结显示旧的加权天数（如 98 天）。
    const cacheUsable = !!(th && th.etaCache && !th.etaCache.pending && th.etaCache.algo === ETA_ALGO);

    if (todayStalled && cacheUsable) {
      // 冻结：沿用上次真实增量时的结论；current/target 同步为当前真值（+0 下本就相同）。
      return Object.assign({}, th.etaCache, {
        current: fresh.current,
        target: fresh.target,
        frozen: true,
      });
    }

    // 有真实增量（含负增长）时刷新缓存；今日 +0 且无有效缓存时不缓存被污染的值。
    // 注意即使今日 +0，若缓存是旧算法的，也借这次机会用新算法结果覆盖掉。
    if (!todayStalled && th && !fresh.pending) {
      th.etaCache = Object.assign({}, fresh);
      return fresh;
    }

    // 老数据迁移：历史里已有连续 +0，且没有有效的新算法缓存（旧版本升级而来）。
    // 用「截掉末尾 0 值日」的历史按新算法补建一次缓存，避免升级后仍显示被 0 拉长的天数。
    if (todayStalled && th && !cacheUsable) {
      const trimmed = trimTrailingFlat(th);
      if (trimmed) {
        const baseline = computeEtaInternal(trimmed, opts);
        if (!baseline.pending) {
          th.etaCache = Object.assign({}, baseline);
          return Object.assign({}, baseline, {
            current: fresh.current,
            target: fresh.target,
            frozen: true,
          });
        }
      }
    }

    return fresh;
  }

  /** 供 UI 展示的汇总模型片段。 */
  function summary(acct, opts) {
    const th = acct && acct.threshold;
    const h = th && Array.isArray(th.history) ? th.history : [];
    const gain = dailyGain(acct);
    return {
      hasData: h.length > 0,
      dayCount: h.length,
      current: h.length ? h[h.length - 1].value : null,
      target: h.length && Number(h[h.length - 1].target) > 0 ? h[h.length - 1].target : null,
      lastDay: h.length ? h[h.length - 1].day : '',
      firstDay: h.length ? h[0].day : '',
      gain: gain ? gain.value : null,
      gainFromDay: gain ? gain.fromDay : '',
      series: gainSeries(acct, opts && opts.limit),
      eta: eta(acct, opts),
    };
  }

  const api = {
    KEEP_MAX,
    emptyThreshold,
    record,
    dailyGain,
    gainSeries,
    recordFollowers,
    combinedSeries,
    eta,
    summary,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { threshold: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
