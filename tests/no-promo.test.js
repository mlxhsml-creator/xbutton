/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/* 回归测试：本地自用版彻底去广告/导流
 * - 分享海报不画二维码横幅（无 drawFooter / qr.encode / 扫码文案）
 * - 分享文案不含安装引导与商店链接
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Share = require('../src/content/share.js');

const shareSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'share.js'), 'utf8');

test('海报绘制代码无任何二维码/扫码导流横幅', () => {
  assert.equal(/drawFooter\s*\(/.test(shareSrc), false, '不应存在 drawFooter 调用');
  assert.equal(/qr\.encode|XP\.qr/.test(shareSrc), false, '不应调用二维码编码');
  assert.equal(/扫码立即加入|X 创作者收益助手|Scan to join now|creator earnings tracker/.test(shareSrc), false, '不应有扫码导流文案');
  assert.equal(/chromewebstore|utm_source|storeUrl\s*\(|extId\s*\(/.test(shareSrc), false, '不应有商店链接代码');
});

test('普通分享文案（收益/认证曝光/曝光）均不含导流', () => {
  const V = require('../src/content/view.js');
  const samples = [
    { enrolled: true, total: 1240, periodVerified: 125000, nextEst: 180 },
    { enrolled: false, trend: { sum: 48200 }, showProgress: true, progress: { impressions: { pct: 0.64 } } },
    { handle: 'Test', threshold: { current: 50000, target: 500000, series: [] }, __exposure: true },
  ];
  for (const lang of ['zh', 'en']) {
    V.setLang(lang);
    for (const d of samples) {
      for (const tpl of Share.postTemplates(d)) {
        assert.equal(/https?:\/\/|chromewebstore|utm_source/.test(tpl.text), false, `${lang}/${tpl.id} 含链接`);
        assert.equal(/安装|下载|试试|install |try XButton/i.test(tpl.text), false, `${lang}/${tpl.id} 含安装引导`);
      }
    }
  }
  V.setLang('zh');
});
