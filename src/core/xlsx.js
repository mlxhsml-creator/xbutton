/*
 * XButton fork of mileson/xguru. Modified 2026-12-31.
 * See NOTICE.md for modification details.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
/*
 * 零依赖 Excel (.xlsx) 生成模块：手写 ZIP(store) + OOXML，供浏览器内容脚本直接下载。
 * 只输出真实值：数字写 <v>，文本写 inlineStr，空值留空，不做任何缩写或推算。
 */
(function (root) {
  'use strict';

  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  function utf8(s) {
    if (encoder) return encoder.encode(s);
    return new Uint8Array(Buffer.from(s, 'utf8'));
  }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(data) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function concat(arrays) {
    let total = 0;
    for (const a of arrays) total += a.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const a of arrays) { out.set(a, pos); pos += a.length; }
    return out;
  }

  function zipStore(files) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const f of files) {
      const name = utf8(f.name);
      const data = typeof f.data === 'string' ? utf8(f.data) : f.data;
      const crc = crc32(data);
      const local = new Uint8Array(30 + name.length + data.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 文件名
      lv.setUint16(8, 0, true);       // store，无压缩
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true);
      local.set(name, 30);
      local.set(data, 30 + name.length);
      locals.push(local);

      const central = new Uint8Array(46 + name.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true);
      cv.setUint32(42, offset, true);
      central.set(name, 46);
      centrals.push(central);
      offset += local.length;
    }
    const centralBuf = concat(centrals);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralBuf.length, true);
    ev.setUint32(16, offset, true);
    return concat([...locals, centralBuf, end]);
  }

  const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colName(i) {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) {
      s = String.fromCharCode(65 + (n - 1) % 26) + s;
    }
    return s;
  }

  function cellXml(ref, val, style) {
    if (val == null || val === '') return '';
    const s = style ? ` s="${style}"` : '';
    if (typeof val === 'number' && Number.isFinite(val)) {
      return `<c r="${ref}"${s}><v>${val}</v></c>`;
    }
    return `<c r="${ref}"${s} t="inlineStr"><is><t>${esc(val)}</t></is></c>`;
  }

  function sheetXml(sheet) {
    const rows = Array.isArray(sheet && sheet.rows) ? sheet.rows : [];
    let maxCols = 0;
    for (const r of rows) if (Array.isArray(r)) maxCols = Math.max(maxCols, r.length);
    const dim = maxCols > 0 ? `A1:${colName(maxCols - 1)}${Math.max(1, rows.length)}` : 'A1';
    const cols = maxCols > 0
      ? `<cols><col min="1" max="1" width="14" customWidth="1"/>`
        + (maxCols > 1 ? `<col min="2" max="${maxCols}" width="18" customWidth="1"/>` : '')
        + `</cols>`
      : '';
    const body = rows.map((r, ri) => {
      const cells = (Array.isArray(r) ? r : [])
        .map((v, ci) => cellXml(colName(ci) + (ri + 1), v, ri === 0 ? 1 : (typeof v === 'number' ? 2 : 0)))
        .join('');
      return `<row r="${ri + 1}"${ri === 0 ? ' ht="22" customHeight="1"' : ''}>${cells}</row>`;
    }).join('');
    return DECL
      + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + `<dimension ref="${dim}"/>`
      + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      + '<sheetFormatPr defaultRowHeight="18"/>'
      + cols
      + `<sheetData>${body}</sheetData>`
      + '</worksheet>';
  }

  function safeSheetName(name, fallback) {
    const s = String(name || fallback || 'Sheet').replace(/[\\/?*[\]:]/g, '_').slice(0, 31);
    return s || fallback || 'Sheet';
  }

  /** 生成 .xlsx 字节（Uint8Array）。sheets = [{ name, rows: [[...], ...] }] */
  function buildWorkbook(sheets) {
    const list = Array.isArray(sheets) && sheets.length ? sheets : [{ name: 'Sheet1', rows: [] }];
    const files = [];
    const overrides = [];
    const sheetEntries = [];
    const sheetRels = [];

    list.forEach((sh, i) => {
      const n = i + 1;
      const part = `/xl/worksheets/sheet${n}.xml`;
      files.push({ name: `xl/worksheets/sheet${n}.xml`, data: sheetXml(sh) });
      overrides.push(`<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
      sheetEntries.push(`<sheet name="${esc(safeSheetName(sh.name, 'Sheet' + n))}" sheetId="${n}" r:id="rId${n}"/>`);
      sheetRels.push(`<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`);
    });

    const stylesNum = list.length + 1;
    sheetRels.push(`<Relationship Id="rId${stylesNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`);

    files.unshift({
      name: '[Content_Types].xml',
      data: DECL
        + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        + '<Default Extension="xml" ContentType="application/xml"/>'
        + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + overrides.join('')
        + '</Types>',
    });
    files.push({
      name: '_rels/.rels',
      data: DECL
        + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        + '</Relationships>',
    });
    files.push({
      name: 'xl/workbook.xml',
      data: DECL
        + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        + `<sheets>${sheetEntries.join('')}</sheets>`
        + '</workbook>',
    });
    files.push({
      name: 'xl/_rels/workbook.xml.rels',
      data: DECL
        + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + sheetRels.join('')
        + '</Relationships>',
    });
    files.push({
      name: 'xl/styles.xml',
      data: DECL
        + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts>'
        + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
        + '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
        + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
        + '<fill><patternFill patternType="solid"><fgColor rgb="FF7C3AED"/><bgColor indexed="64"/></patternFill></fill></fills>'
        + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        + '<cellXfs count="3">'
        + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
        + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
        + '</cellXfs>'
        + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        + '</styleSheet>',
    });

    return zipStore(files);
  }

  /** 浏览器内直接下载 */
  function download(sheets, filename) {
    const bytes = buildWorkbook(sheets);
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'xbutton.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const api = { buildWorkbook, download };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XP = Object.assign(root.XP || {}, { xlsx: api });
})(typeof globalThis !== 'undefined' ? globalThis : this);
