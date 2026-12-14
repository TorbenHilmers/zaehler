/* Schreibt eine echte .xlsx-Datei ohne fremde Bibliotheken (ZIP ohne Kompression). */
(function () {
  'use strict';
  const enc = new TextEncoder();
  const TAB = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  function crc(b) { let c = ~0; for (const x of b) c = TAB[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }
  function zip(dateien) {
    const teile = [], verz = [];
    let pos = 0;
    for (const [name, text] of dateien) {
      const n = enc.encode(name), d = enc.encode(text), p = crc(d);
      const kopf = (zentral) => {
        const v = new DataView(new ArrayBuffer(zentral ? 46 : 30));
        let o = 0;
        const w2 = (x) => { v.setUint16(o, x, true); o += 2; }, w4 = (x) => { v.setUint32(o, x, true); o += 4; };
        w4(zentral ? 0x02014b50 : 0x04034b50);
        if (zentral) w2(20);
        w2(20); w2(0x0800); w2(0); w2(0); w2(0x21); w4(p); w4(d.length); w4(d.length); w2(n.length); w2(0);
        if (zentral) { w2(0); w2(0); w2(0); w4(0); w4(pos); }
        return new Uint8Array(v.buffer);
      };
      verz.push(kopf(true), n);
      const k = kopf(false);
      teile.push(k, n, d);
      pos += k.length + n.length + d.length;
    }
    const laenge = verz.reduce((s, x) => s + x.length, 0);
    const ende = new DataView(new ArrayBuffer(22));
    ende.setUint32(0, 0x06054b50, true);
    ende.setUint16(8, dateien.length, true); ende.setUint16(10, dateien.length, true);
    ende.setUint32(12, laenge, true); ende.setUint32(16, pos, true);
    return new Blob([...teile, ...verz, new Uint8Array(ende.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Zellen: Zahl, Text, { tag } fuer ein Datum oder null
  function blatt(zeilen, breiten) {
    const zelle = (w, r, c) => {
      const ort = String.fromCharCode(65 + c) + (r + 1);
      if (w == null) return '';
      if (typeof w === 'number') return `<c r="${ort}"><v>${w}</v></c>`;
      if (typeof w === 'object') return `<c r="${ort}" s="1"><v>${w.tag + 25569}</v></c>`;
      return `<c r="${ort}" t="inlineStr"${r === 0 ? ' s="2"' : ''}><is><t>${xml(w)}</t></is></c>`;
    };
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
      breiten.map((b, i) => `<col min="${i + 1}" max="${i + 1}" width="${b}" customWidth="1"/>`).join('') + '</cols><sheetData>' +
      zeilen.map((z, r) => `<row r="${r + 1}">${z.map((w, c) => zelle(w, r, c)).join('')}</row>`).join('') + '</sheetData></worksheet>';
  }
  function mappe(blaetter) {
    const M = 'http://schemas.openxmlformats.org/', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const K = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return zip([
      ['[Content_Types].xml', K + `<Types xmlns="${M}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>` +
        blaetter.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('') + '</Types>'],
      ['_rels/.rels', K + `<Relationships xmlns="${M}package/2006/relationships"><Relationship Id="rId1" Type="${M}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', K + `<workbook xmlns="${M}spreadsheetml/2006/main" xmlns:r="${M}officeDocument/2006/relationships"><sheets>` +
        blaetter.map((b, i) => `<sheet name="${xml(b.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', K + `<Relationships xmlns="${M}package/2006/relationships">` +
        blaetter.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${M}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${blaetter.length + 1}" Type="${M}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', K + `<styleSheet xmlns="${M}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf numFmtId="14" xfId="0" applyNumberFormat="1"/><xf fontId="1" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ...blaetter.map((b, i) => [`xl/worksheets/sheet${i + 1}.xml`, blatt(b.zeilen, b.breiten)]),
    ]);
  }
  window.Excel = { mappe };
})();
