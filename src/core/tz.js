/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/*
 * 时区工具：统一管理用户选择的统计时区、浏览器语言默认时区与 DST 安全的日期/时间换算。
 * 纯函数实现，在扩展 content script 与 Node 测试环境中共用。
 */
(function (root) {
  'use strict';

  const DAY = 86400000;

  const TIMEZONE_OPTIONS = [
    { id: 'Asia/Shanghai', flag: 'CN', cityZh: '北京 / 上海', regionZh: '中国', cityEn: 'Beijing / Shanghai', regionEn: 'China', zh: '中国 · 北京/上海', en: 'China · Beijing / Shanghai', aliases: 'beijing shanghai china 东八区 cn zhongguo bj sh' },
    { id: 'America/New_York', flag: 'US', cityZh: '纽约', regionZh: '美东', cityEn: 'New York', regionEn: 'US East', zh: '美国东部 · 纽约', en: 'US Eastern · New York', aliases: 'new york nyc ny est edt eastern usa meiguo meidong' },
    { id: 'America/Los_Angeles', flag: 'US', cityZh: '洛杉矶', regionZh: '美西', cityEn: 'Los Angeles', regionEn: 'US West', zh: '美国西部 · 洛杉矶', en: 'US Pacific · Los Angeles', aliases: 'los angeles la sf san francisco pst pdt pacific usa meiguo meixi' },
    { id: 'America/Chicago', flag: 'US', cityZh: '芝加哥', regionZh: '美中', cityEn: 'Chicago', regionEn: 'US Central', zh: '美国中部 · 芝加哥', en: 'US Central · Chicago', aliases: 'chicago cst cdt central usa meiguo meizhong' },
    { id: 'UTC', flag: 'UTC', cityZh: 'UTC', regionZh: '世界时', cityEn: 'UTC', regionEn: 'Universal', zh: '协调世界时', en: 'UTC', aliases: 'utc gmt greenwich 格林威治 协调世界时' },
    { id: 'Europe/London', flag: 'GB', cityZh: '伦敦', regionZh: '英国', cityEn: 'London', regionEn: 'UK', zh: '英国 · 伦敦', en: 'UK · London', aliases: 'london uk britain england bst gmt 英国 伦敦 yingguo lundun' },
    { id: 'Europe/Berlin', flag: 'EU', cityZh: '柏林 / 巴黎', regionZh: '中欧', cityEn: 'Berlin / Paris', regionEn: 'Central Europe', zh: '欧洲中部 · 柏林/巴黎', en: 'Central Europe · Berlin / Paris', aliases: 'berlin paris europe cet cest germany france 德国 法国 欧洲 bolin bali' },
    { id: 'Asia/Tokyo', flag: 'JP', cityZh: '东京', regionZh: '日本', cityEn: 'Tokyo', regionEn: 'Japan', zh: '日本 · 东京', en: 'Japan · Tokyo', aliases: 'tokyo japan jst 东九区 日本 东京 riben dongjing jp' },
    { id: 'Asia/Seoul', flag: 'KR', cityZh: '首尔', regionZh: '韩国', cityEn: 'Seoul', regionEn: 'Korea', zh: '韩国 · 首尔', en: 'Korea · Seoul', aliases: 'seoul korea kst 韩国 首尔 hanguo shouer kr' },
    { id: 'Asia/Singapore', flag: 'SG', cityZh: '新加坡', regionZh: '新加坡', cityEn: 'Singapore', regionEn: 'Singapore', zh: '新加坡', en: 'Singapore', aliases: 'singapore sg sgt 新加坡 xinjiapo' },
    { id: 'Asia/Ho_Chi_Minh', flag: 'VN', cityZh: '胡志明市', regionZh: '越南', cityEn: 'Ho Chi Minh City', regionEn: 'Vietnam', zh: '越南 · 胡志明市', en: 'Vietnam · Ho Chi Minh City', aliases: 'ho chi minh hanoi vietnam vn ict 越南 胡志明 河内 yuenan huzhiming henei' },
    { id: 'Asia/Hong_Kong', flag: 'HK', cityZh: '香港', regionZh: '中国香港', cityEn: 'Hong Kong', regionEn: 'China HK', zh: '中国香港', en: 'Hong Kong', aliases: 'hong kong hk hkt 香港 xianggang' },
    { id: 'Asia/Taipei', flag: 'TW', cityZh: '台北', regionZh: '中国台北', cityEn: 'Taipei', regionEn: 'Taipei', zh: '中国台北', en: 'Taipei', aliases: 'taipei taiwan tw 台北 台湾 taibei' },
    { id: 'Australia/Sydney', flag: 'AU', cityZh: '悉尼', regionZh: '澳大利亚', cityEn: 'Sydney', regionEn: 'Australia', zh: '澳大利亚 · 悉尼', en: 'Australia · Sydney', aliases: 'sydney melbourne australia aest aedt 澳洲 澳大利亚 悉尼 xini aozhou au' },
    { id: 'Asia/Dubai', flag: 'AE', cityZh: '迪拜', regionZh: '阿联酋', cityEn: 'Dubai', regionEn: 'UAE', zh: '阿联酋 · 迪拜', en: 'UAE · Dubai', aliases: 'dubai uae gst 阿联酋 迪拜 dibai ae' },
    { id: 'Asia/Kolkata', flag: 'IN', cityZh: '新德里', regionZh: '印度', cityEn: 'New Delhi', regionEn: 'India', zh: '印度 · 新德里', en: 'India · Kolkata', aliases: 'kolkata delhi mumbai india ist 印度 新德里 yindu xindeli in' },
    { id: 'America/Toronto', flag: 'CA', cityZh: '多伦多', regionZh: '加拿大', cityEn: 'Toronto', regionEn: 'Canada', zh: '加拿大 · 多伦多', en: 'Canada · Toronto', aliases: 'toronto canada est 加拿大 多伦多 jianada duolunduo ca' },
    { id: 'America/Vancouver', flag: 'CA', cityZh: '温哥华', regionZh: '加拿大', cityEn: 'Vancouver', regionEn: 'Canada', zh: '加拿大 · 温哥华', en: 'Canada · Vancouver', aliases: 'vancouver canada pst 加拿大 温哥华 jianada wengehua ca' },
    { id: 'America/Sao_Paulo', flag: 'BR', cityZh: '圣保罗', regionZh: '巴西', cityEn: 'São Paulo', regionEn: 'Brazil', zh: '巴西 · 圣保罗', en: 'Brazil · São Paulo', aliases: 'sao paulo brazil br 巴西 圣保罗 baxi shengbaoluo' },
  ];

  const TW = () => (typeof require === 'function' ? require('./lang-tw.js') : (root.XP && root.XP.langTw));
  const KO_TZ_META = {
    'Asia/Shanghai': ['베이징 / 상하이', '중국'],
    'America/New_York': ['뉴욕', '미국 동부'],
    'America/Los_Angeles': ['로스앤젤레스', '미국 서부'],
    'America/Chicago': ['시카고', '미국 중부'],
    'UTC': ['UTC', '협정 세계시'],
    'Europe/London': ['런던', '영국'],
    'Europe/Berlin': ['베를린 / 파리', '중부 유럽'],
    'Asia/Tokyo': ['도쿄', '일본'],
    'Asia/Seoul': ['서울', '한국'],
    'Asia/Ho_Chi_Minh': ['호찌민', '베트남'],
    'Asia/Singapore': ['싱가포르', '싱가포르'],
    'Asia/Hong_Kong': ['홍콩', '중국 홍콩'],
    'Asia/Taipei': ['타이베이', '중국 타이완'],
    'Australia/Sydney': ['시드니', '호주'],
    'Asia/Dubai': ['두바이', '아랍에미리트'],
    'Asia/Kolkata': ['뉴델리', '인도'],
    'America/Toronto': ['토론토', '캐나다'],
    'America/Vancouver': ['밴쿠버', '캐나다'],
    'America/Sao_Paulo': ['상파울루', '브라질'],
  };
  const JA_TZ_META = {
    'Asia/Shanghai': ['北京 / 上海', '中国'],
    'America/New_York': ['ニューヨーク', '米国東部'],
    'America/Los_Angeles': ['ロサンゼルス', '米国西部'],
    'America/Chicago': ['シカゴ', '米国中部'],
    'UTC': ['UTC', '協定世界時'],
    'Europe/London': ['ロンドン', 'イギリス'],
    'Europe/Berlin': ['ベルリン / パリ', '中央ヨーロッパ'],
    'Asia/Tokyo': ['東京', '日本'],
    'Asia/Seoul': ['ソウル', '韓国'],
    'Asia/Ho_Chi_Minh': ['ホーチミン', 'ベトナム'],
    'Asia/Singapore': ['シンガポール', 'シンガポール'],
    'Asia/Hong_Kong': ['香港', '中国香港'],
    'Asia/Taipei': ['台北', '中国台湾'],
    'Australia/Sydney': ['シドニー', 'オーストラリア'],
    'Asia/Dubai': ['ドバイ', 'アラブ首長国連邦'],
    'Asia/Kolkata': ['ニューデリー', 'インド'],
    'America/Toronto': ['トロント', 'カナダ'],
    'America/Vancouver': ['バンクーバー', 'カナダ'],
    'America/Sao_Paulo': ['サンパウロ', 'ブラジル'],
  };
  const VI_TZ_META = {
    'Asia/Shanghai': ['Bắc Kinh / Thượng Hải', 'Trung Quốc'],
    'America/New_York': ['New York', 'Miền Đông Mỹ'],
    'America/Los_Angeles': ['Los Angeles', 'Miền Tây Mỹ'],
    'America/Chicago': ['Chicago', 'Miền Trung Mỹ'],
    'UTC': ['UTC', 'Giờ phối hợp quốc tế'],
    'Europe/London': ['Luân Đôn', 'Vương quốc Anh'],
    'Europe/Berlin': ['Berlin / Paris', 'Trung Âu'],
    'Asia/Tokyo': ['Tokyo', 'Nhật Bản'],
    'Asia/Seoul': ['Seoul', 'Hàn Quốc'],
    'Asia/Ho_Chi_Minh': ['TP. Hồ Chí Minh', 'Việt Nam'],
    'Asia/Singapore': ['Singapore', 'Singapore'],
    'Asia/Hong_Kong': ['Hồng Kông', 'Trung Quốc Hồng Kông'],
    'Asia/Taipei': ['Đài Bắc', 'Trung Quốc Đài Loan'],
    'Australia/Sydney': ['Sydney', 'Úc'],
    'Asia/Dubai': ['Dubai', 'UAE'],
    'Asia/Kolkata': ['New Delhi', 'Ấn Độ'],
    'America/Toronto': ['Toronto', 'Canada'],
    'America/Vancouver': ['Vancouver', 'Canada'],
    'America/Sao_Paulo': ['São Paulo', 'Brazil'],
  };
  const OPTION_MAP = new Map(TIMEZONE_OPTIONS.map((o) => [o.id, o]));
  const VALID_CACHE = new Map();
  const FMT_CACHE = new Map();

  function isValidTimezone(tz) {
    if (typeof tz !== 'string') return false;
    const s = tz.trim();
    if (!s || s === 'auto') return false;
    if (VALID_CACHE.has(s)) return VALID_CACHE.get(s);
    let ok = false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: s });
      ok = true;
    } catch (e) {
      ok = false;
    }
    VALID_CACHE.set(s, ok);
    return ok;
  }

  function getFormatter(tz) {
    const key = isValidTimezone(tz) ? tz.trim() : 'UTC';
    if (FMT_CACHE.has(key)) return FMT_CACHE.get(key);
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: key,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    FMT_CACHE.set(key, fmt);
    return fmt;
  }

  function detectBrowserLang() {
    if (typeof navigator !== 'undefined') {
      const first = (navigator.languages && navigator.languages[0]) || navigator.language || '';
      if (first) return String(first).trim();
    }
    return '';
  }

  function defaultTimezoneForBrowser(browserLang, fallbackLang) {
    const raw = browserLang !== undefined ? String(browserLang || '').trim() : detectBrowserLang();
    if (raw) {
      const low = raw.toLowerCase();
      if (/^zh/i.test(raw)) {
        if (/^zh[-_]?(tw|hant)/.test(low)) return 'Asia/Taipei';
        if (/^zh[-_]?(hk|mo)/.test(low)) return 'Asia/Hong_Kong';
        return 'Asia/Shanghai';
      }
      if (/^ja/i.test(raw)) return 'Asia/Tokyo';
      if (/^ko/i.test(raw)) return 'Asia/Seoul';
      if (/^vi/i.test(raw)) return 'Asia/Ho_Chi_Minh';
      if (/^en/i.test(raw)) return 'America/New_York';
      try {
        const sysTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (isValidTimezone(sysTz)) return sysTz;
      } catch (e) { /* ignore */ }
      return 'America/New_York';
    }
    const fb = String(fallbackLang || '').toLowerCase();
    if (/^ja/.test(fb)) return 'Asia/Tokyo';
    if (/^ko/.test(fb)) return 'Asia/Seoul';
    if (/^tw/.test(fb)) return 'Asia/Taipei';
    if (/^vi/.test(fb)) return 'Asia/Ho_Chi_Minh';
    return fb === 'en' ? 'America/New_York' : 'Asia/Shanghai';
  }

  function resolveTimezone(setting, opts) {
    const o = opts || {};
    const s = typeof setting === 'string' ? setting.trim() : '';
    if (s && s !== 'auto' && isValidTimezone(s)) return s;
    return defaultTimezoneForBrowser(o.browserLang, o.lang);
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function addCalendarDays(ymd, n) {
    const ms = Date.parse(String(ymd || '') + 'T00:00:00Z');
    if (!Number.isFinite(ms)) return '';
    return new Date(ms + n * DAY).toISOString().slice(0, 10);
  }

  function partsInTz(ms, tz) {
    const ts = typeof ms === 'number' && Number.isFinite(ms) ? ms : Date.now();
    const fmt = getFormatter(tz);
    const parts = fmt.formatToParts(new Date(ts));
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    let hour = Number(map.hour);
    if (hour === 24) hour = 0;
    const minute = Number(map.minute);
    const second = Number(map.second);
    const ymd = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
    const hm = `${pad2(hour)}:${pad2(minute)}`;
    const h0 = `${pad2(hour)}:00`;
    const full = `${ymd} ${hm}:${pad2(second)}`;
    return { year, month, day, hour, minute, second, ymd, hm, h0, full };
  }

  function dayKey(ms, tz) {
    return partsInTz(ms, tz).ymd;
  }

  function hourInTz(ms, tz) {
    return partsInTz(ms, tz).hour;
  }

  function fmtHM(ms, tz) {
    return partsInTz(ms, tz).hm;
  }

  function fmtHour(ms, tz) {
    return partsInTz(ms, tz).h0;
  }

  function fmtFull(ms, tz) {
    return partsInTz(ms, tz).full;
  }

  function utcOffsetMinutes(ms, tz) {
    const ts = typeof ms === 'number' && Number.isFinite(ms) ? ms : Date.now();
    const p = partsInTz(ts, tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const flooredSec = Math.floor(ts / 1000) * 1000;
    return Math.round((asUtc - flooredSec) / 60000);
  }

  function fmtUtcOffset(tz, ms) {
    const mins = utcOffsetMinutes(ms, tz);
    if (mins === 0) return 'UTC';
    const sign = mins >= 0 ? '+' : '-';
    const abs = Math.abs(mins);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return m ? `UTC${sign}${h}:${pad2(m)}` : `UTC${sign}${h}`;
  }

  function dayStartMs(ymd, tz) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
    if (!m) return NaN;
    const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0);
    if (!tz || tz === 'UTC') return targetUtc;
    const off1 = utcOffsetMinutes(targetUtc, tz);
    let cand = targetUtc - off1 * 60000;
    const off2 = utcOffsetMinutes(cand, tz);
    if (off2 !== off1) {
      cand = targetUtc - off2 * 60000;
    }
    return cand;
  }

  function nextMidnightMs(now, tz) {
    const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    const today = dayKey(ts, tz);
    const tomorrow = addCalendarDays(today, 1);
    return dayStartMs(tomorrow, tz);
  }

  function getOptionMeta(tzId, lang, now) {
    const rawLang = String(lang || 'zh').toLowerCase();
    const isJa = rawLang.startsWith('ja');
    const isEn = rawLang.startsWith('en');
    const isKo = rawLang.startsWith('ko');
    const isTw = rawLang.startsWith('tw');
    const isVi = rawLang.startsWith('vi');
    const TWX = isTw ? TW() : null;
    const id = isValidTimezone(tzId) ? tzId.trim() : 'UTC';
    const opt = OPTION_MAP.get(id);
    const offset = fmtUtcOffset(id, now);
    const shortOffset = offset === 'UTC' ? '0' : offset.replace(/^UTC/i, '');
    if (opt) {
      const jaMeta = isJa ? JA_TZ_META[id] : null;
      const koMeta = isKo ? KO_TZ_META[id] : null;
      const viMeta = isVi ? VI_TZ_META[id] : null;
      let city = jaMeta ? jaMeta[0] : (koMeta ? koMeta[0] : (viMeta ? viMeta[0] : (isEn ? opt.cityEn : opt.cityZh)));
      let region = jaMeta ? jaMeta[1] : (koMeta ? koMeta[1] : (viMeta ? viMeta[1] : (isEn ? opt.regionEn : opt.regionZh)));
      if (isTw && TWX) { city = TWX.translate(city); region = TWX.translate(region); }
      const searchText = [
        opt.cityZh,
        opt.regionZh,
        opt.cityEn,
        opt.regionEn,
        opt.id,
        offset,
        shortOffset,
        opt.aliases || '',
        ...(jaMeta ? JA_TZ_META[id] : []),
        ...(koMeta ? KO_TZ_META[id] : []),
        ...(viMeta ? VI_TZ_META[id] : []),
        ...(isTw && TWX ? [TWX.translate(opt.cityZh), TWX.translate(opt.regionZh)] : []),
      ].join(' ').toLowerCase();
      return { id, flag: opt.flag || 'UTC', city, region, offset, searchText };
    }
    const segs = id.split('/');
    const city = (segs[segs.length - 1] || id).replace(/_/g, ' ');
    const region = segs.length > 1 ? segs.slice(0, -1).join(' / ').replace(/_/g, ' ') : '';
    const searchText = [city, region, id, offset, shortOffset].join(' ').toLowerCase();
    return { id, flag: 'UTC', city, region, offset, searchText };
  }

  function isSubsequence(hay, needle) {
    let i = 0;
    for (let j = 0; j < hay.length && i < needle.length; j++) {
      if (hay[j] === needle[i]) i++;
    }
    return i === needle.length;
  }

  function fuzzyMatchTimezone(haystack, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    const hay = String(haystack || '').toLowerCase();
    const compactHay = hay.replace(/\s+/g, '');
    const tokens = q.split(/\s+/).filter(Boolean);
    return tokens.every((tok) => {
      if (hay.includes(tok)) return true;
      const normUtc = tok.replace(/^utc(\d)/, 'utc+$1').replace(/^gmt(\d)/, 'utc+$1').replace(/^gmt/, 'utc');
      if (normUtc !== tok && hay.includes(normUtc)) return true;
      if (tok.length >= 2 && isSubsequence(compactHay, tok)) return true;
      return false;
    });
  }

  function formatOptionLabel(tzId, lang, now) {
    const meta = getOptionMeta(tzId, lang, now);
    if (meta.id === 'UTC') return 'UTC';
    return `${meta.city} (${meta.offset})`;
  }

  const api = {
    TIMEZONE_OPTIONS,
    isValidTimezone,
    detectBrowserLang,
    defaultTimezoneForBrowser,
    resolveTimezone,
    addCalendarDays,
    partsInTz,
    dayKey,
    hourInTz,
    fmtHM,
    fmtHour,
    fmtFull,
    utcOffsetMinutes,
    fmtUtcOffset,
    dayStartMs,
    nextMidnightMs,
    getOptionMeta,
    fuzzyMatchTimezone,
    formatOptionLabel,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { tz: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
