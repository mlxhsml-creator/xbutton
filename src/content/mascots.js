/*
 * XButton 小精灵视觉系统 v3（X 轮廓 · 单色圆润版）。
 * 本体：两条圆角斜杠交叉成圆角 X，每个角色只有一个本体色；
 * 五官、呆毛、星芒、墨镜等为功能性配色，不做半透明叠色。
 * 画布统一 80×80（放在 88×80 的旧 viewBox 里居中 translate(4 0)），
 * 尺寸分级由 styles.js 的 class 控制，SVG 只负责形状与 class 钩子。
 */
(function (root) {
  'use strict';

  const FG = '#1e1b4b';     // 五官 / 墨镜 / 描边深靛
  const WHITE = '#ffffff';
  const C = {
    purple: '#a78bfa',      // 主精灵 / 博士：品牌紫
    green: '#4ade80',       // 幼芽
    amber: '#fbbf24',       // 起量
    orange: '#fb923c',      // 核爆
    red: '#ef4444',         // 火焰外焰
    gold: '#fbbf24',        // 星芒 / 流苏 / 镜框
    slate: '#94a3b8',       // Grok 搭档
    blue: '#3b9dff',        // 自定义引擎搭档
    sky: '#5bc0ff',         // 魔法光环
  };

  const n = (v) => Math.round(v * 10) / 10;

  /** 圆润四芒星：用二次曲线收角，避免尖角 */
  function star(cx, cy, r) {
    const k = n(r * 0.28);
    return `M${n(cx)} ${n(cy - r)} Q${n(cx + k)} ${n(cy - k)} ${n(cx + r)} ${n(cy)} Q${n(cx + k)} ${n(cy + k)} ${n(cx)} ${n(cy + r)} Q${n(cx - k)} ${n(cy + k)} ${n(cx - r)} ${n(cy)} Q${n(cx - k)} ${n(cy - k)} ${n(cx)} ${n(cy - r)} Z`;
  }

  /** 本体：两条圆角斜杠交叉，中心 (40,42)，外轮廓约 51×51 */
  function xBody(color) {
    return `<g fill="${color}">`
      + `<rect x="30.5" y="15.5" width="19" height="53" rx="8" transform="rotate(45 40 42)"/>`
      + `<rect x="30.5" y="15.5" width="19" height="53" rx="8" transform="rotate(-45 40 42)"/>`
      + `</g>`;
  }

  function eyeRects() {
    return `<g class="cp-m-eyes">`
      + `<rect x="30.1" y="37" width="6.6" height="10" rx="3.3" fill="${FG}"/>`
      + `<rect x="43.3" y="37" width="6.6" height="10" rx="3.3" fill="${FG}"/>`
      + `<circle cx="32.3" cy="40.4" r="1.8" fill="${WHITE}"/>`
      + `<circle cx="45.5" cy="40.4" r="1.8" fill="${WHITE}"/>`
      + `<path d="M36.4 50.2 Q40 53.6 43.6 50.2" fill="none" stroke="${FG}" stroke-width="2.2" stroke-linecap="round"/>`
      + `</g>`;
  }

  function eyeSurging() {
    return `<g class="cp-m-eyes">`
      + `<rect x="30.1" y="37" width="6.6" height="10" rx="3.3" fill="${FG}"/>`
      + `<rect x="43.3" y="37" width="6.6" height="10" rx="3.3" fill="${FG}"/>`
      + `<circle cx="32.3" cy="40.4" r="1.8" fill="${WHITE}"/>`
      + `<circle cx="45.5" cy="40.4" r="1.8" fill="${WHITE}"/>`
      + `<path d="M29.8 34.6 L35.4 36.2" stroke="${FG}" stroke-width="2.2" stroke-linecap="round"/>`
      + `<path d="M50.2 34.6 L44.6 36.2" stroke="${FG}" stroke-width="2.2" stroke-linecap="round"/>`
      + `<path d="M35.6 49 Q40 48.2 44.4 49 Q44.2 55.4 40 55.4 Q35.8 55.4 35.6 49 Z" fill="${FG}"/>`
      + `</g>`;
  }

  function eyeViral() {
    return `<g class="cp-m-eyes">`
      + `<rect x="26.6" y="36.2" width="26.8" height="10.8" rx="5.4" fill="${FG}" stroke="${C.gold}" stroke-width="1.8"/>`
      + `<path d="M31.8 44.4 L36.6 38.4" stroke="${WHITE}" stroke-width="2" stroke-linecap="round"/>`
      + `<path d="M35.6 49 Q40 48.2 44.4 49 Q44.2 55.4 40 55.4 Q35.8 55.4 35.6 49 Z" fill="${FG}"/>`
      + `</g>`;
  }

  /* ---------- 头顶标识（呆毛区 y 0–18） ---------- */

  function antennaStar(body) {
    return `<path d="M40 17 Q41 12 40 8.8" fill="none" stroke="${body}" stroke-width="3.8" stroke-linecap="round"/>`
      + `<path class="cp-m-star" d="${star(40, 6.4, 6.4)}" fill="${C.gold}"/>`;
  }

  function antennaLeaf(body) {
    // 单色规则：叶子与本体同色、无透明度，只靠轮廓伸出本体来区分
    return `<path d="M40 17 Q39.4 12 40 8.6" fill="none" stroke="${FG}" stroke-width="3" stroke-linecap="round"/>`
      + `<path d="M40 10.8 C36.6 4.8 30.4 4.6 27.6 7.8 C29.8 13 35.8 14.2 40 10.8 Z" fill="${body}"/>`
      + `<path d="M40 10.8 C43.4 4.8 49.6 4.6 52.4 7.8 C50.2 13 44.2 14.2 40 10.8 Z" fill="${body}"/>`;
  }

  function antennaBolt() {
    return `<g class="xbutton-vm-jet">`
      + `<path d="M45.4 2.2 L32.6 12.8 Q31.4 13.9 32.9 14.4 L38.4 16.1 L35.6 23.2 Q35.2 24.6 36.6 23.4 L47.4 12.6 Q48.6 11.5 47.1 11 L41.6 9.3 L44.6 2.8 Q45.2 1.4 44.2 1.8 Z"`
      + ` fill="${FG}" stroke="${FG}" stroke-width="2.2" stroke-linejoin="round"/></g>`;
  }

  function antennaFlame() {
    return `<g class="xbutton-vm-flame">`
      + `<path d="M18.8 8.2 Q19 6.6 20.2 7.4 L21.4 9.9 L24.2 10.8 Q25.4 11.3 24.2 11.8 L21.4 12.7 L20.2 15.2 Q19 16 18.8 14.4 L17.9 12.7 L15.2 11.8 Q14 11.3 15.2 10.8 L17.9 9.9 Z" fill="${C.gold}"/>`
      + `<path d="M62 5.6 Q62.2 4.2 63.3 4.9 L64.3 6.9 L66.5 7.7 Q67.6 8.1 66.5 8.5 L64.3 9.3 L63.3 11.3 Q62.2 12 62 10.6 L61.2 9.3 L59 8.5 Q57.9 8.1 59 7.7 L61.2 6.9 Z" fill="${C.gold}"/>`
      + `<path d="M40 2.2 C43.6 2.2 48.6 7.6 48.2 13.4 C47.9 18.8 44 22.6 40 22.6 C36 22.6 32.1 18.8 31.8 13.4 C31.4 7.6 36.4 2.2 40 2.2 Z" fill="${C.red}"/>`
      + `<path d="M40 9.4 C42.6 9.4 44.4 12.4 44 15.4 C43.7 18.2 42 20 40 20 C38 20 36.3 18.2 36 15.4 C35.6 12.4 37.4 9.4 40 9.4 Z" fill="${C.gold}"/>`
      + `</g>`;
  }

  /* ---------- 主精灵（写稿 / 设置 / 庆祝 / 气泡） ---------- */

  const MASCOT_MAIN = `<svg class="cp-mascot-svg" viewBox="0 0 88 80" width="66" height="60" aria-hidden="true">`
    + `<ellipse class="cp-m-aura" cx="44" cy="52" rx="27" ry="18" fill="${C.sky}"/>`
    + `<g transform="translate(4 0)">`
    + `<g class="cp-m-body">`
    + xBody(C.purple)
    + antennaStar(C.purple)
    + eyeRects()
    + `</g>`
    + `<g class="cp-m-wand">`
    + `<line x1="65" y1="47" x2="74" y2="27" stroke="${C.gold}" stroke-width="3" stroke-linecap="round"/>`
    + `<path d="${star(75.4, 20.4, 5.2)}" fill="${C.gold}"/>`
    + `</g>`
    + `<g class="cp-m-sparks">`
    + `<path class="cp-m-sp sp1" d="${star(12, 13, 4.2)}" fill="${C.gold}"/>`
    + `<path class="cp-m-sp sp2" d="${star(73, 10, 3.6)}" fill="${C.purple}"/>`
    + `<path class="cp-m-sp sp3" d="${star(77, 42, 2.8)}" fill="${C.sky}"/>`
    + `<path class="cp-m-sp sp4" d="${star(8, 44, 2.6)}" fill="${C.gold}"/>`
    + `</g>`
    + `</g>`
    + `</svg>`;

  /* ---------- 迷你精灵（信息流 / 巡检头部） ---------- */

  const MASCOT_MINI = `<svg class="xbutton-feed-mascot" viewBox="0 0 88 80" width="22" height="20" aria-hidden="true">`
    + `<g transform="translate(4 0)">`
    + xBody(C.purple)
    + antennaStar(C.purple)
    + eyeRects()
    + `</g>`
    + `</svg>`;

  /* ---------- 博士小精灵（提炼爆款公式） ---------- */

  const MASCOT_SCHOLAR = `<svg class="xbutton-scholar-mascot" viewBox="0 0 88 80" width="24" height="22" aria-hidden="true">`
    + `<g transform="translate(4 0)">`
    + xBody(C.purple)
    + `<g class="xbutton-sm-cap">`
    + `<path d="M32 12.6 H48 V17.4 C44.6 18.8 35.4 18.8 32 17.4 Z" fill="#0f172a" opacity=".85"/>`
    + `<path d="M40 2.2 L60.4 9.4 L40 16.6 L19.6 9.4 Z" fill="#1e293b"/>`
    + `<circle cx="40" cy="9.4" r="2" fill="${C.gold}"/>`
    + `<path d="M58.6 10.4 C61 13.4 61.4 16.6 61.4 19.4" fill="none" stroke="${C.gold}" stroke-width="2.2" stroke-linecap="round"/>`
    + `<path class="xbutton-sm-star" d="${star(61.6, 22.4, 3.2)}" fill="${C.gold}"/>`
    + `</g>`
    + `<g class="cp-m-eyes">`
    + `<rect x="30.1" y="38.6" width="6.6" height="9.8" rx="3.3" fill="${FG}"/>`
    + `<rect x="43.3" y="38.6" width="6.6" height="9.8" rx="3.3" fill="${FG}"/>`
    + `<circle cx="32.3" cy="41.8" r="1.7" fill="${WHITE}"/>`
    + `<circle cx="45.5" cy="41.8" r="1.7" fill="${WHITE}"/>`
    + `<circle cx="33.5" cy="43.4" r="7" fill="none" stroke="${FG}" stroke-width="2"/>`
    + `<circle cx="46.5" cy="43.4" r="7" fill="none" stroke="${FG}" stroke-width="2"/>`
    + `<path d="M39.4 43.2 H40.6" stroke="${FG}" stroke-width="2.2" stroke-linecap="round"/>`
    + `<path d="M36.4 52.6 Q40 55.6 43.6 52.6" fill="none" stroke="${FG}" stroke-width="2.2" stroke-linecap="round"/>`
    + `</g>`
    + `</g>`
    + `</svg>`;

  /* ---------- 速度三阶 ---------- */

  const VELOCITY = {
    sprout: `<svg class="xbutton-vel-ic xbutton-vm-sprout" viewBox="0 0 88 80" width="18" height="16" aria-hidden="true">`
      + `<g transform="translate(4 0)">`
      + xBody(C.green)
      + `<g class="xbutton-vm-prop">` + antennaLeaf(C.green) + `</g>`
      + eyeRects()
      + `</g>`
      + `</svg>`,
    surging: `<svg class="xbutton-vel-ic xbutton-vm-surging" viewBox="0 0 88 80" width="18" height="16" aria-hidden="true">`
      + `<g transform="translate(4 0)">`
      + xBody(C.amber)
      + antennaBolt()
      + eyeSurging()
      + `</g>`
      + `</svg>`,
    viral: `<svg class="xbutton-vel-ic xbutton-vm-viral" viewBox="0 0 88 80" width="18" height="16" aria-hidden="true">`
      + `<g transform="translate(4 0)">`
      + `<path class="xbutton-vm-star" d="${star(14, 14, 4)}" fill="${C.gold}"/>`
      + `<path class="xbutton-vm-star2" d="${star(70, 12, 3.4)}" fill="${C.gold}"/>`
      + xBody(C.orange)
      + antennaFlame()
      + eyeViral()
      + `</g>`
      + `</svg>`,
  };

  /* ---------- 引擎搭档（Grok / 自定义） ---------- */

  const ENGINES = {
    grok: `<svg class="xbutton-eng-spirit xbutton-eng-grok" viewBox="0 0 112 76" width="72" height="49" aria-hidden="true">`
      + `<ellipse cx="54" cy="70" rx="40" ry="4.5" fill="#0f172a" opacity=".12"/>`
      + `<path d="${star(12, 12, 4.4)}" fill="${C.gold}"/>`
      + `<circle cx="23" cy="9" r="2.2" fill="#38bdf8" opacity=".7"/>`
      + `<g transform="translate(32 38) scale(0.92) translate(-40 -40)">`
      + xBody(C.slate)
      + `<circle cx="40" cy="7.6" r="5.6" fill="#0f1419"/>`
      + `<ellipse cx="40" cy="7.6" rx="10.4" ry="3.2" transform="rotate(-20 40 7.6)" fill="none" stroke="${C.gold}" stroke-width="1.8"/>`
      + eyeRects()
      + `</g>`
      + `<g transform="translate(86 26)">`
      + `<circle cx="0" cy="0" r="14" fill="#0f1419" stroke="#475569" stroke-width="2"/>`
      + `<circle cx="0" cy="0" r="11.6" fill="none" stroke="#1e293b" stroke-width="1"/>`
      + `<path d="M-5.6 6.4 L6 -6.8" fill="none" stroke="${WHITE}" stroke-width="2.6" stroke-linecap="round"/>`
      + `<path d="M6 -3.4 A7.2 7.2 0 1 1 -4 -6" fill="none" stroke="${WHITE}" stroke-width="2.4" stroke-linecap="round"/>`
      + `</g>`
      + `</svg>`,
    custom: `<svg class="xbutton-eng-spirit xbutton-eng-custom" viewBox="0 0 112 76" width="72" height="49" aria-hidden="true">`
      + `<ellipse cx="54" cy="70" rx="40" ry="4.5" fill="#0f172a" opacity=".12"/>`
      + `<path d="${star(12, 12, 4.2)}" fill="#fde047"/>`
      + `<g transform="translate(32 38) scale(0.92) translate(-40 -40)">`
      + xBody(C.blue)
      + `<rect x="27" y="2.4" width="26" height="15.4" rx="4.6" fill="${FG}"/>`
      + `<path d="M32 8 L35.8 10.6 L32 13.2" fill="none" stroke="${WHITE}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M38.6 13.4 H45.4" stroke="${WHITE}" stroke-width="2" stroke-linecap="round"/>`
      + eyeRects()
      + `</g>`
      + `<g>`
      + `<rect x="64" y="14" width="38" height="34" rx="8" fill="#0f172a" stroke="#64748b" stroke-width="2"/>`
      + `<circle cx="71.5" cy="22" r="2" fill="#ef4444"/>`
      + `<circle cx="78" cy="22" r="2" fill="#fbbf24"/>`
      + `<circle cx="84.5" cy="22" r="2" fill="#22c55e"/>`
      + `<path d="M74 29.5 C71.6 29.5 71.2 30.8 71.2 32.4 V34.2 C71.2 35.5 70.3 36.2 69.2 36.4 C70.3 36.6 71.2 37.3 71.2 38.6 V40.4 C71.2 42 71.6 43.3 74 43.3" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>`
      + `<path d="M92 29.5 C94.4 29.5 94.8 30.8 94.8 32.4 V34.2 C94.8 35.5 95.7 36.2 96.8 36.4 C95.7 36.6 94.8 37.3 94.8 38.6 V40.4 C94.8 42 94.4 43.3 92 43.3" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>`
      + `<rect x="78" y="32.6" width="10" height="2.4" rx="1.2" fill="${C.gold}"/>`
      + `<rect x="78" y="38" width="7" height="2.4" rx="1.2" fill="${C.purple}"/>`
      + `</g>`
      + `</svg>`,
  };

  const api = {
    COLORS: C,
    MASCOT_MAIN,
    MASCOT_MINI,
    MASCOT_SCHOLAR,
    VELOCITY,
    ENGINES,
    /** 统一入口：kind = main | mini | scholar | sprout | surging | viral | grok | custom */
    mascot(kind) {
      if (kind === 'main') return MASCOT_MAIN;
      if (kind === 'mini') return MASCOT_MINI;
      if (kind === 'scholar') return MASCOT_SCHOLAR;
      if (VELOCITY[kind]) return VELOCITY[kind];
      if (ENGINES[kind]) return ENGINES[kind];
      return MASCOT_MAIN;
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { mascots: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
