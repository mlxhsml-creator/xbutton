/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/**
 * Rebrand xguru -> X按钮 / XButton.
 * 中文语境用「X按钮」，英文语境用「XButton」，保持各自纯语言。
 * 业务术语：蓝V曝光->认证曝光 / verified 保持英文。
 * 内部标识符 xguru: -> xbutton:（两侧一致，不影响 UI）。
 * 主色 Twitter蓝 -> 马卡龙紫 #A78BFA。
 * 去云端：xguru.org 相关调用改为本地不可用。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TEXT_EXT = new Set(['.js', '.json', '.md']);
const SKIP = new Set(['LICENSE', 'README.md', 'README.en.md', 'package-lock.json']);

// 顺序：先域名/内部标识，再中文品牌，再英文品牌，最后配色
const RULES = [
  // ---- 云端域名：先占位，稍后单独禁用 ----
  [/https:\/\/xguru\.org\/zh\/pricing\//g, 'https://x.com/i/premium_sign_up'],
  [/https:\/\/xguru\.org\/pricing\//g, 'https://x.com/i/premium_sign_up'],
  [/https:\/\/xguru\.org\/zh\/account\//g, 'https://x.com/settings/account'],
  [/https:\/\/xguru\.org\/account\//g, 'https://x.com/settings/account'],
  [/https:\/\/xguru\.org/g, 'https://xbutton.invalid'],
  // ---- 内部标识符（代码内部，收发两端一致）----
  [/__xguru/g, '__xbutton'],
  [/xguru:/g, 'xbutton:'],
  [/xguru-/g, 'xbutton-'],
  [/xguru\./g, 'xbutton.'],
  [/xguru/g, 'xbutton'],
  // ---- 英文品牌（保持英文，避免英文 UI 出现中文）----
  [/XGuru Pro/g, 'XButton Pro'],
  [/XGuru Copilot/g, 'XButton Copilot'],
  [/XGURU/g, 'XBUTTON'],
  [/XGuru/g, 'XButton'],
  // ---- 中文品牌 ----
  [/蓝V大神/g, 'X按钮'],
  [/蓝V小精灵/g, 'X按钮助手'],
  // ---- 业务术语（中文）：蓝V -> 认证 ----
  [/蓝V曝光/g, '认证曝光'],
  [/蓝V占比/g, '认证占比'],
  [/蓝V粉丝/g, '认证粉丝'],
  [/蓝V认证/g, '认证'],
  [/蓝V/g, '认证'],
  // ---- 主色 ----
  [/#1d9bf0/gi, '#A78BFA'],
  [/#2563eb/gi, '#9B7FD4'],
  [/rgba\(29,\s*155,\s*240,\s*([^)]+)\)/g, (m, a) => `rgba(167, 139, 250, ${a})`],
  [/rgba\(29,155,240,([^)]+)\)/g, (m, a) => `rgba(167,139,250,${a})`],
  [/rgb\(29,\s*155,\s*240\)/g, 'rgb(167, 139, 250)'],
  [/rgb\(29,155,240\)/g, 'rgb(167,139,250)'],
];

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) {
      if (name === '.git' || name === 'node_modules') continue;
      walk(full, out);
    } else out.push(full);
  }
  return out;
}

let changed = 0;
for (const file of walk(ROOT)) {
  const rel = path.relative(ROOT, file);
  if (!TEXT_EXT.has(path.extname(file).toLowerCase())) continue;
  if (SKIP.has(path.basename(file)) || rel.startsWith('scripts')) continue;
  let text = fs.readFileSync(file, 'utf8');
  const before = text;
  for (const [re, rep] of RULES) text = text.replace(re, rep);
  if (text !== before) {
    fs.writeFileSync(file, text, 'utf8');
    changed++;
  }
}
console.log(`已改造 ${changed} 个文件`);
