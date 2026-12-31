/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/*
 * 运行在页面主环境（MAIN world）：
 * 复用 X 页面自身的 webpack runtime 加载 ondemand.s 与页面动画路径，
 * 生成同源请求所需的 x-client-transaction-id 签名，不引入外链或 eval。
 */
(() => {
  'use strict';
  if (window.__xbuttonXct) return;

  let buildingPromise = null;
  const FRAME_SEL = '[id^="loading-x-anim-"]';

  function getRuntime(chunks) {
    let runtime;
    const tag = `xbutton-xct-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`;
    const entry = [[tag], {}, (r) => { runtime = r; }];
    chunks.push(entry);
    const idx = chunks.indexOf(entry);
    if (idx >= 0) chunks.splice(idx, 1);
    if (typeof runtime !== 'function' || typeof runtime.e !== 'function') {
      throw new Error('xct: X webpack runtime unavailable');
    }
    return runtime;
  }

  function makeFrames(homeDoc) {
    const host = document.createElement('div');
    host.hidden = true;
    const frames = Array.from(homeDoc.querySelectorAll(FRAME_SEL));
    if (!frames.length) throw new Error('xct: animation frames missing');
    for (let i = 0; i < frames.length; i++) {
      const source = frames[i];
      // 深拷贝 X 真实帧的完整 DOM 结构（含所有子节点、属性、命名空间）。
      // 旧实现手工拼成 <svg><g><path…> 的简化层级，X 签名模块内部会读取帧较深层的
      // childNodes；一旦 X 改版调整了帧结构，简化层级缺失就会抛
      // "Cannot read properties of undefined (reading 'childNodes')"。
      // 原样克隆真实帧可自适应 X 的 DOM 改版，签名模块读到的永远是它期望的结构。
      const copy = document.importNode(source, true);
      copy.id = `loading-x-anim-${i}`;
      host.appendChild(copy);
    }
    return host;
  }

  function fetchHomeViaXhr() {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', 'https://x.com/', true);
      xhr.withCredentials = true;
      xhr.timeout = 15000;
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.responseText || '');
        else reject(new Error(`xct: home fetch ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error('xct: home xhr error'));
      xhr.ontimeout = () => reject(new Error('xct: home xhr timeout'));
      xhr.send();
    });
  }

  async function build() {
    const chunks = window.webpackChunk_twitter_responsive_web;
    if (!Array.isArray(chunks)) throw new Error('xct: X bundle not ready');
    const runtime = getRuntime(chunks);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let homeHtml;
    try {
      const fetchHome = window.__xbuttonOrigFetch || window.fetch;
      const res = await fetchHome.call(window, 'https://x.com/', { credentials: 'include', signal: controller.signal });
      if (!res.ok) throw new Error(`xct: home fetch ${res.status}`);
      if (res.bodyUsed) homeHtml = await fetchHomeViaXhr();
      else homeHtml = await res.text();
    } catch (e) {
      if (String((e && e.message) || '').includes('body stream')) homeHtml = await fetchHomeViaXhr();
      else throw e;
    } finally {
      clearTimeout(timer);
    }

    const idMatch = homeHtml.match(/["']?(\d+)["']?\s*:\s*["']ondemand\.s["']/);
    if (!idMatch) throw new Error('xct: ondemand.s chunk not found');
    const chunkId = Number(idMatch[1]);
    await runtime.e(chunkId);
    const chunk = chunks.find((entry) => entry[0] && entry[0].includes(chunkId));
    const moduleIds = Object.keys((chunk && chunk[1]) || {});
    if (moduleIds.length !== 1) throw new Error('xct: unsupported transaction module');
    const mod = runtime(moduleIds[0]);
    const initialize = mod && mod.default;
    if (typeof initialize !== 'function') throw new Error('xct: transaction initializer missing');
    const generate = initialize();
    if (typeof generate !== 'function') throw new Error('xct: transaction generator missing');

    const verification = document.querySelector('meta[name="twitter-site-verification"]');
    if (!verification || !verification.getAttribute('content')) {
      throw new Error('xct: site verification meta missing');
    }

    const homeDoc = new DOMParser().parseFromString(homeHtml, 'text/html');
    const host = makeFrames(homeDoc);
    const originals = Array.from(document.querySelectorAll(FRAME_SEL));
    const ids = originals.map((n) => n.id);
    const classes = originals.map((n) => n.getAttribute('class'));
    let pending;
    try {
      originals.forEach((n, i) => {
        n.id = `xbutton-saved-frame-${i}`;
        n.removeAttribute('class');
      });
      (document.body || document.documentElement).appendChild(host);
      pending = generate('/2/grok/add_response.json', 'POST');
    } finally {
      host.remove();
      originals.forEach((n, i) => {
        n.id = ids[i];
        if (classes[i] !== null) n.setAttribute('class', classes[i]);
      });
    }
    await pending;
    return generate;
  }

  function ensureReady() {
    if (!buildingPromise) {
      buildingPromise = build().catch((err) => {
        buildingPromise = null;
        throw err;
      });
    }
    return buildingPromise;
  }

  async function generateTxId(method, path) {
    try {
      const generate = await ensureReady();
      return await generate(path, method);
    } catch (e) {
      // 首次签名可能因页面刚加载、DOM 尚未就绪而失败：重置后重建一次再试。
      reset();
      try {
        const generate = await ensureReady();
        return await generate(path, method);
      } catch (e2) {
        const msg = String((e2 && e2.message) || e2 || '');
        // X 签名模块因页面改版/未就绪抛出的原生 TypeError（如 childNodes）转成可操作提示，
        // 不再把晦涩的英文原生报错直接显示给用户。
        if (/childNodes|Cannot read propert|of null|of undefined/i.test(msg)) {
          const err = new Error('X 签名模块暂不可用，请刷新 X 页面后重试；也可在设置切到自定义 API。');
          err.cause = e2;
          throw err;
        }
        throw e2;
      }
    }
  }

  function reset() {
    buildingPromise = null;
  }

  function warmup() {
    ensureReady().catch(() => {});
  }

  window.__xbuttonXct = { generateTxId, ensureReady, reset, warmup };
})();
