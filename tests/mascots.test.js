'use strict';
/*
 * 小精灵视觉系统 v3（X 轮廓 · 单色圆润版）测试：
 * 1) 7 个角色都能出图且结构合法（无外链、无文字、无渐变）
 * 2) 每个角色本体只有一个纯色（无半透明叠加、无双色补丁）
 * 3) 旧轮廓（云朵）已彻底移除
 * 4) view.js 导出名与 class 钩子保持不变，渲染矩阵里仍能取到
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const M = require('../src/content/mascots.js');
const V = require('../src/content/view.js');

const ROLES = ['main', 'mini', 'scholar', 'sprout', 'surging', 'viral', 'grok', 'custom'];
const BODY = {
  main: '#a78bfa', mini: '#a78bfa', scholar: '#a78bfa',
  sprout: '#4ade80', surging: '#fbbf24', viral: '#fb923c',
  grok: '#94a3b8', custom: '#3b9dff',
};
// 旧云朵轮廓的特征片段，出现即回退
const OLD_CLOUD = ['M48 11c5.2', 'M48 16c5.2', 'M48 21c5.2', 'M48 15c5.2', 'M48 3c5 4', 'M40 0c7 7'];

test('小精灵 v3：8 个渲染入口都有 SVG，且无外链/渐变/文字', () => {
  for (const r of ROLES) {
    const svg = M.mascot(r);
    assert.ok(svg && svg.startsWith('<svg'), `${r} 应输出 svg`);
    assert.ok(!/href="http|<image|<foreignObject|<linearGradient|<radialGradient/.test(svg), `${r} 不应含外链/渐变`);
    assert.ok(!/<text|<tspan/.test(svg), `${r} 不应含内联文字`);
    assert.ok(/viewBox="0 0 \d+ \d+"/.test(svg), `${r} 需有 viewBox`);
    for (const bad of OLD_CLOUD) assert.ok(!svg.includes(bad), `${r} 不应残留旧云朵路径 ${bad}`);
  }
});

test('小精灵 v3：每个角色本体只有一个纯色，且无半透明叠加', () => {
  for (const r of ROLES) {
    const svg = M.mascot(r);
    assert.ok(svg.includes(`fill="${BODY[r]}"`), `${r} 本体色应为 ${BODY[r]}`);
    // 本体（rect/path/ellipse）不允许挂 fill-opacity / opacity
    const bodyFills = svg.match(/fill="#[0-9a-f]{6}"[^>]*opacity=/gi) || [];
    // 唯一允许的透明度是引擎场景里的地面阴影（#0f172a opacity）与引擎指示点
    for (const hit of bodyFills) {
      const isShadow = /#0f172a|#38bdf8/i.test(hit);
      const isFace = /#1e1b4b/i.test(hit);
      assert.ok(isShadow || isFace, `${r} 不应有半透明叠色：${hit}`);
    }
    const rectWithOpacity = svg.match(/<rect[^>]*opacity="\.[0-9]+"/g) || [];
    assert.equal(rectWithOpacity.length, 0, `${r} 本体 rect 不应带透明度`);
  }
});

test('小精灵 v3：速度三阶用色与「爆量日」橙色徽章同系', () => {
  assert.ok(M.VELOCITY.sprout.includes('#4ade80'));
  assert.ok(M.VELOCITY.surging.includes('#fbbf24') && !M.VELOCITY.surging.includes('#4ade80'));
  assert.ok(M.VELOCITY.viral.includes('#fb923c') && M.VELOCITY.viral.includes('#ef4444'));
  // 三阶各自只有一个本体色，不互相串色
  const bodyOf = (s) => (s.match(/<g fill="(#[0-9a-f]{6})">/) || [])[1];
  assert.equal(bodyOf(M.VELOCITY.sprout), '#4ade80');
  assert.equal(bodyOf(M.VELOCITY.surging), '#fbbf24');
  assert.equal(bodyOf(M.VELOCITY.viral), '#fb923c');
});

test('小精灵 v3：X 轮廓几何合法（两条圆角斜杠、镜像对称）', () => {
  for (const r of ['main', 'mini', 'scholar', 'sprout', 'surging', 'viral']) {
    const svg = M.mascot(r);
    assert.ok(svg.includes('rotate(45 40 42)') && svg.includes('rotate(-45 40 42)'), `${r} 应为 ±45° 交叉臂`);
    assert.ok(svg.includes('rx="8"'), `${r} 交叉臂圆角应为 r8`);
    assert.ok(!svg.includes('<ellipse cx="40" cy="47"'), `${r} 不应残留云朵椭圆本体`);
  }
});

test('小精灵 v3：view.js 导出与 class 钩子保持兼容', () => {
  assert.ok(V.MASCOT_MINI_SVG.includes('xbutton-feed-mascot'));
  assert.ok(V.MASCOT_MINI_SVG.includes('width="22"') && V.MASCOT_MINI_SVG.includes('height="20"'));
  assert.ok(V.VELOCITY_MASCOT_SVGS.sprout && V.VELOCITY_MASCOT_SVGS.surging && V.VELOCITY_MASCOT_SVGS.viral);
  assert.ok(V.AI_ENGINE_SPIRITS.grok && V.AI_ENGINE_SPIRITS.custom);
  assert.ok(M.MASCOT_MAIN.includes('cp-mascot-svg') && M.MASCOT_MAIN.includes('cp-m-aura') && M.MASCOT_MAIN.includes('cp-m-body') && M.MASCOT_MAIN.includes('cp-m-eyes'));
  assert.ok(M.MASCOT_MAIN.includes('cp-m-star') && M.MASCOT_MAIN.includes('cp-m-sparks') && M.MASCOT_MAIN.includes('cp-m-wand'));
  assert.ok(M.MASCOT_SCHOLAR.includes('xbutton-scholar-mascot') && M.MASCOT_SCHOLAR.includes('xbutton-sm-cap'));
  assert.ok(V.VELOCITY_MASCOT_SVGS.sprout.includes('xbutton-vm-sprout'));
  assert.ok(V.VELOCITY_MASCOT_SVGS.surging.includes('xbutton-vm-surging'));
  assert.ok(V.VELOCITY_MASCOT_SVGS.viral.includes('xbutton-vm-viral'));
  assert.ok(V.AI_ENGINE_SPIRITS.grok.includes('xbutton-eng-grok'));
  assert.ok(V.AI_ENGINE_SPIRITS.custom.includes('xbutton-eng-custom'));
});

test('小精灵 v3：mascots.js 已登记到 manifest 且在 view.js 之前注入', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  const js = manifest.content_scripts.find((c) => c.js.includes('src/content/view.js')).js;
  const iM = js.indexOf('src/content/mascots.js');
  const iV = js.indexOf('src/content/view.js');
  assert.ok(iM >= 0, 'manifest 需包含 src/content/mascots.js');
  assert.ok(iM < iV, 'mascots.js 必须在 view.js 之前注入');
});

test('小精灵 v3：view.js 不再内联旧的云朵 SVG 定义', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'content', 'view.js'), 'utf8');
  for (const bad of OLD_CLOUD) assert.ok(!src.includes(bad), `view.js 应已移除旧云朵路径 ${bad}`);
  assert.ok(src.includes("require('./mascots.js')") || src.includes('XP.mascots'), 'view.js 应引用 mascots.js');
});
