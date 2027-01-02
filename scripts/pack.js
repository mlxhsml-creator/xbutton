/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/**
 * 跨平台打包：把扩展文件打成 zip 到 dist/，零第三方依赖。
 * 手写 ZIP（store 模式，无压缩），Windows/macOS/Linux 通用。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = require(path.join(ROOT, 'package.json'));
const OUT = path.join(DIST, `XButton-${pkg.version}.zip`);

// docs/ 只留在仓库与源码包里（预览截图体积大，扩展运行不需要），不进安装包
const INCLUDE_DIRS = ['_locales', 'icons', 'src'];
const INCLUDE_FILES = ['manifest.json', 'README.md', 'README.en.md', 'LICENSE', 'NOTICE.md'];

function walk(dir, base, out) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = path.relative(base, full).replace(/\\/g, '/');
    if (fs.statSync(full).isDirectory()) walk(full, base, out);
    else if (name !== '.DS_Store' && !name.endsWith('.miora')) out.push({ full, rel });
  }
}

const entries = [];
for (const f of INCLUDE_FILES) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) entries.push({ full: p, rel: f });
}
for (const d of INCLUDE_DIRS) {
  const p = path.join(ROOT, d);
  if (fs.existsSync(p)) walk(p, ROOT, entries);
}

// CRC32
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const locals = [];
const centrals = [];
let offset = 0;
for (const e of entries) {
  const data = fs.readFileSync(e.full);
  const nameBuf = Buffer.from(e.rel, 'utf8');
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6); // UTF-8 filename
  local.writeUInt16LE(0, 8); // store
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  locals.push(local, nameBuf, data);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8); // UTF-8 filename
  central.writeUInt16LE(0, 10);
  central.writeUInt16LE(0, 12);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(offset, 42);
  centrals.push(Buffer.concat([central, nameBuf]));

  offset += local.length + nameBuf.length + data.length;
}

const centralBuf = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(centrals.length, 8);
end.writeUInt16LE(centrals.length, 10);
end.writeUInt32LE(centralBuf.length, 12);
end.writeUInt32LE(offset, 16);

if (!fs.existsSync(DIST)) fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(OUT, Buffer.concat([...locals, centralBuf, end]));
console.log(`打包完成: ${path.relative(ROOT, OUT)} (${entries.length} 个文件, ${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
