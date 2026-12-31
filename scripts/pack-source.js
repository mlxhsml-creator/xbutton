/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/**
 * 打包完整对应源码（供 AGPL 随安装包分发），零第三方依赖。
 * 排除本地产物、工具目录和缓存，保留全部源码、测试、脚本与文档。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = require(path.join(ROOT, 'package.json'));
const OUT = path.join(DIST, `XButton-${pkg.version}-source.zip`);
const EXCLUDE_DIRS = new Set(['.git', '.workbuddy', 'node_modules', 'dist', '__pycache__']);

function walk(dir, out) {
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (fs.statSync(full).isDirectory()) {
      if (!EXCLUDE_DIRS.has(name)) walk(full, out);
    } else if (name !== '.DS_Store' && !name.endsWith('.pyc') && !name.endsWith('.miora')) {
      out.push({ full, rel });
    }
  }
}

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

const entries = [];
walk(ROOT, entries);
const locals = [];
const centrals = [];
let offset = 0;
for (const e of entries) {
  const data = fs.readFileSync(e.full);
  const nameBuf = Buffer.from(e.rel, 'utf8');
  const crc = crc32(data);
  const compressed = zlib.deflateRawSync(data, { level: 9 });
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  locals.push(local, nameBuf, compressed);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(offset, 42);
  centrals.push(Buffer.concat([central, nameBuf]));
  offset += local.length + nameBuf.length + compressed.length;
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
console.log(`源码包完成: ${path.relative(ROOT, OUT)} (${entries.length} 个文件, ${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
