// =====================================================================
// AF STUDIO Phase 4.2 — real files from validated AI specs (browser, no server costs).
//   ZIP / DOCX / XLSX — own writers (Office Open XML, editable in Word / Excel / LibreOffice / Google)
//   PPTX — PptxGenJS (pinned CDN build): native, editable text, shapes and charts, speaker notes
//   PDF  — slides: canvas render → jsPDF; documents: jsPDF with an embedded Unicode font (DejaVu Sans)
// =====================================================================
import { loadScript } from './ui.js';

const PPTX_URL = 'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js';
const JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const JSPDF_SRI = 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk';
const FONT_URL = 'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf';
const FONT_BOLD_URL = 'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf';
const enc = new TextEncoder();
const x = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
export const safeFile = (s, extn) => (String(s || 'file').normalize('NFKC').replace(/[\\/:*?"<>|\u0000-\u001F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'file') + '.' + extn;

// ---------------------------------------------------------------- ZIP writer (stored entries + CRC32)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
/** files: [{ path, data: string | Uint8Array }] → Blob */
export function zip(files, mime = 'application/zip') {
  const parts = []; const central = []; let off = 0;
  const now = new Date(); const dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF; const dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
  for (const f of files) {
    const name = enc.encode(f.path); const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data; const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((n, p) => n + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: mime });
}

// ---------------------------------------------------------------- inline Markdown (**bold**, *italic*, `code`) → runs
export function runs(text) {
  const out = []; const re = /(\*\*([^*]+)\*\*|\*([^*\n]+)\*|`([^`]+)`|\[(\d+)\])/g; let last = 0; let m;
  const s = String(text ?? '');
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: s.slice(last, m.index) });
    if (m[2]) out.push({ t: m[2], b: true }); else if (m[3]) out.push({ t: m[3], i: true }); else if (m[4]) out.push({ t: m[4], code: true }); else out.push({ t: m[0], sup: true });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: s.slice(last) });
  return out.length ? out : [{ t: '' }];
}
const plain = (text) => runs(text).map((r) => r.t).join('');

// ---------------------------------------------------------------- DOCX
export function buildDocx(spec, { sources = [] } = {}) {
  const r = (t) => runs(t).map((p) => `<w:r>${p.b || p.i || p.code || p.sup ? `<w:rPr>${p.b ? '<w:b/>' : ''}${p.i ? '<w:i/>' : ''}${p.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : ''}${p.sup ? '<w:color w:val="9A6A43"/>' : ''}</w:rPr>` : ''}<w:t xml:space="preserve">${x(p.t)}</w:t></w:r>`).join('');
  const p = (t, style, extra = '') => `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>` : ''}${r(t)}</w:p>`;
  const body = [p(spec.title, 'Title')];
  if (spec.subtitle) body.push(p(spec.subtitle, 'Subtitle'));
  if (spec.summary) body.push(p(spec.summary, 'Quote'));
  for (const b of spec.blocks || []) {
    if (b.type === 'heading') body.push(p(b.text, 'Heading' + (b.level || 2)));
    else if (b.type === 'paragraph') String(b.text).split(/\n{2,}/).forEach((t) => body.push(p(t)));
    else if (b.type === 'quote') body.push(p(b.text, 'Quote'));
    else if (b.type === 'bullets' || b.type === 'numbered') b.items.forEach((it) => body.push(p(it, 'ListParagraph', `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${b.type === 'bullets' ? 1 : 2}"/></w:numPr>`)));
    else if (b.type === 'table') {
      const cols = Math.max(b.header?.length || 0, ...(b.rows || []).map((x2) => x2.length), 1);
      const cell = (t, head) => `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(9000 / cols)}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="EFEAE4"/>' : ''}</w:tcPr><w:p>${head ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${x(plain(t))}</w:t></w:r>` : r(t)}</w:p></w:tc>`;
      const row = (cells, head) => `<w:tr>${Array.from({ length: cols }, (_, i) => cell(cells[i] ?? '', head)).join('')}</w:tr>`;
      body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:color="BFBFBF"/>`).join('')}</w:tblBorders></w:tblPr>${b.header?.length ? row(b.header, true) : ''}${(b.rows || []).map((rw) => row(rw, false)).join('')}</w:tbl>`, p(''));
    }
  }
  if (sources.length) { body.push(p('Sources', 'Heading2')); sources.forEach((s, i) => body.push(p(`[${i + 1}] ${s.title} — ${s.url}`))); }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const st = (id, name, size, opts = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="240" w:after="120"/>${opts}</w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${st('Title', 'Title', 48)}<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="666666"/><w:sz w:val="26"/></w:rPr></w:style>${st('Heading1', 'heading 1', 34)}${st('Heading2', 'heading 2', 28)}${st('Heading3', 'heading 3', 24)}
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="9A6A43"/></w:pBdr></w:pPr><w:rPr><w:i/><w:color w:val="444444"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/></w:pPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const lvl = (fmt, txt) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${txt}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>`;
  const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0">${lvl('bullet', '•')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${lvl('decimal', '%1.')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
  return zip([
    { path: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>' },
    { path: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { path: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>' },
    { path: 'word/document.xml', data: doc }, { path: 'word/styles.xml', data: styles }, { path: 'word/numbering.xml', data: numbering },
  ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

/** Markdown export of a document spec. */
export function docMarkdown(spec, sources = []) {
  const out = [`# ${spec.title}`]; if (spec.subtitle) out.push(`*${spec.subtitle}*`); if (spec.summary) out.push(`> ${spec.summary}`);
  for (const b of spec.blocks || []) {
    if (b.type === 'heading') out.push('#'.repeat(Math.min((b.level || 2) + 1, 4)) + ' ' + b.text);
    else if (b.type === 'paragraph') out.push(b.text);
    else if (b.type === 'quote') out.push('> ' + b.text);
    else if (b.type === 'bullets') out.push(b.items.map((i) => '- ' + i).join('\n'));
    else if (b.type === 'numbered') out.push(b.items.map((i, n) => `${n + 1}. ${i}`).join('\n'));
    else if (b.type === 'table') { const h = b.header?.length ? b.header : (b.rows[0] || []).map((_, i) => 'Col ' + (i + 1)); out.push(['| ' + h.join(' | ') + ' |', '| ' + h.map(() => '---').join(' | ') + ' |', ...b.rows.map((r) => '| ' + r.join(' | ') + ' |')].join('\n')); }
  }
  if (sources.length) out.push('## Sources\n' + sources.map((s, i) => `${i + 1}. [${s.title}](${s.url})`).join('\n'));
  return out.join('\n\n') + '\n';
}

// ---------------------------------------------------------------- XLSX (inline strings, formulas, formats, frozen header, native chart)
const colName = (i) => { let s = ''; i += 1; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
export function buildXlsx(spec) {
  const FMT = { text: 0, number: 1, integer: 2, currency: 3, percent: 4, date: 5 };
  const sheets = spec.sheets || [];
  const files = []; const wbSheets = []; const wbRels = []; const ct = [];
  sheets.forEach((sh, si) => {
    const n = si + 1; const cols = sh.columns.length || Math.max(1, ...sh.rows.map((r) => r.length));
    const colsXml = `<cols>${Array.from({ length: cols }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${sh.columns[i]?.width || Math.min(50, Math.max(10, String(sh.columns[i]?.header || '').length + 4))}" customWidth="1"/>`).join('')}</cols>`;
    const head = `<row r="1">${sh.columns.map((c, i) => `<c r="${colName(i)}1" t="inlineStr" s="6"><is><t xml:space="preserve">${x(c.header)}</t></is></c>`).join('')}</row>`;
    const rows = sh.rows.map((row, ri) => {
      const rn = ri + 2;
      return `<row r="${rn}">${row.map((v, ci) => {
        const ref = colName(ci) + rn; const s = FMT[sh.columns[ci]?.format] || 0;
        if (v && typeof v === 'object' && v.f) return `<c r="${ref}" s="${s}"><f>${x(v.f)}</f></c>`;
        if (typeof v === 'number') return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
        if (v == null || v === '') return '';
        if (sh.columns[ci]?.format === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) { const d = (Date.parse(v + 'T00:00:00Z') / 86400000) + 25569; return `<c r="${ref}" s="5"><v>${d}</v></c>`; }
        if (/^-?\d+(\.\d+)?$/.test(String(v)) && sh.columns[ci]?.format && sh.columns[ci].format !== 'text') return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
      }).join('')}</row>`;
    }).join('');
    const last = colName(Math.max(cols - 1, 0)) + (sh.rows.length + 1);
    const freeze = sh.freeze_header ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    const hasChart = sh.chart && sh.chart.value_cols?.length && sh.rows.length;
    files.push({ path: `xl/worksheets/sheet${n}.xml`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${last}"/>${freeze}${colsXml}<sheetData>${head}${rows}</sheetData><autoFilter ref="A1:${last}"/>${hasChart ? '<drawing r:id="rId1"/>' : ''}</worksheet>` });
    wbSheets.push(`<sheet name="${x(sh.name)}" sheetId="${n}" r:id="rId${n}"/>`);
    wbRels.push(`<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`);
    ct.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    if (hasChart) {
      const c = sh.chart; const ref = (col) => `'${sh.name.replace(/'/g, "''")}'!$${colName(col)}$2:$${colName(col)}$${sh.rows.length + 1}`;
      const ser = c.value_cols.map((vc, k) => `<c:ser><c:idx val="${k}"/><c:order val="${k}"/><c:tx><c:strRef><c:f>'${sh.name.replace(/'/g, "''")}'!$${colName(vc)}$1</c:f></c:strRef></c:tx><c:cat><c:strRef><c:f>${ref(c.label_col)}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>${ref(vc)}</c:f></c:numRef></c:val></c:ser>`).join('');
      const plot = c.type === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${ser}</c:pieChart>`
        : c.type === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/><c:axId val="1"/><c:axId val="2"/></c:lineChart><c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:crossAx val="1"/></c:valAx>`
        : `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}<c:axId val="1"/><c:axId val="2"/></c:barChart><c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:crossAx val="1"/></c:valAx>`;
      files.push({ path: `xl/charts/chart${n}.xml`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${x(c.title || sh.name)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}</c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>` });
      files.push({ path: `xl/drawings/drawing${n}.xml`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><xdr:twoCellAnchor><xdr:from><xdr:col>${cols + 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${cols + 9}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>18</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${n + 1}" name="Chart ${n}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>` });
      files.push({ path: `xl/drawings/_rels/drawing${n}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${n}.xml"/></Relationships>` });
      files.push({ path: `xl/worksheets/_rels/sheet${n}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>` });
      ct.push(`<Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/><Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
    }
  });
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFEAE4"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="thin"><color rgb="FFBFBFBF"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="1" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="10" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs></styleSheet>`;
  return zip([
    { path: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${ct.join('')}</Types>` },
    { path: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { path: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${wbSheets.join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
    { path: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRels.join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { path: 'xl/styles.xml', data: styles }, ...files,
  ], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
/** CSV of the first sheet (formulas are exported as =FORMULA). */
export function buildCsv(spec, index = 0) {
  const sh = spec.sheets[index]; if (!sh) return new Blob([''], { type: 'text/csv' });
  const q = (v) => { const s = v && typeof v === 'object' && v.f ? '=' + v.f : v == null ? '' : String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = [sh.columns.map((c) => q(c.header)).join(','), ...sh.rows.map((r) => r.map(q).join(','))];
  return new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv' });
}

// ---------------------------------------------------------------- slides: canvas renderer (preview + PDF)
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
function wrap(ctx, text, maxW) {
  const words = String(text || '').split(/\s+/); const lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}
export function drawSlide(canvas, slide, theme, index = 0, total = 1) {
  const W = 1280; const H = 720; canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d'); const font = theme.font === 'Georgia' ? 'Georgia, serif' : 'Inter, Arial, sans-serif';
  const dark = lum(theme.bg) < 0.5; const muted = dark ? 'rgba(255,255,255,0.62)' : 'rgba(0,0,0,0.58)';
  c.fillStyle = theme.bg; c.fillRect(0, 0, W, H);
  c.fillStyle = theme.accent; c.fillRect(80, 92, 56, 6);
  const L = slide.layout;
  c.fillStyle = theme.fg; c.textBaseline = 'top';
  if (L === 'title' || L === 'section' || L === 'closing') {
    c.font = `700 ${L === 'section' ? 60 : 72}px ${font}`;
    let y = L === 'title' ? 250 : 280;
    for (const ln of wrap(c, slide.title, W - 200).slice(0, 3)) { c.fillText(ln, 80, y); y += L === 'section' ? 72 : 86; }
    if (slide.subtitle) { c.fillStyle = muted; c.font = `400 30px ${font}`; for (const ln of wrap(c, plain(slide.subtitle), W - 200).slice(0, 3)) { c.fillText(ln, 80, y + 16); y += 42; } }
  } else {
    c.font = `700 46px ${font}`;
    let y = 120;
    for (const ln of wrap(c, slide.title, W - 160).slice(0, 2)) { c.fillText(ln, 80, y); y += 56; }
    y += 24;
    const list = (items, x0, w) => { let yy = y; c.font = `400 28px ${font}`; for (const it of items) { c.fillStyle = theme.accent; c.fillRect(x0, yy + 14, 8, 8); c.fillStyle = theme.fg; for (const ln of wrap(c, plain(it), w - 34).slice(0, 3)) { c.fillText(ln, x0 + 28, yy); yy += 38; } yy += 14; if (yy > H - 70) break; } };
    if (L === 'two_column') { list(slide.left.length ? slide.left : slide.bullets, 80, 540); list(slide.right, 680, 520); }
    else if (L === 'quote') { c.font = `italic 400 40px ${font}`; let yy = y + 20; for (const ln of wrap(c, '“' + (slide.quote || slide.bullets[0] || '') + '”', W - 220).slice(0, 5)) { c.fillText(ln, 110, yy); yy += 54; } if (slide.author) { c.fillStyle = muted; c.font = `400 26px ${font}`; c.fillText('— ' + slide.author, 110, yy + 16); } }
    else if (L === 'chart' && slide.chart) drawChart(c, slide.chart, theme, { x: 80, y, w: W - 160, h: H - y - 70 }, font, muted);
    else list(slide.bullets, 80, W - 160);
  }
  c.fillStyle = muted; c.font = `400 18px ${font}`; c.fillText(`${index + 1} / ${total}`, W - 140, H - 44);
  return canvas;
}
function drawChart(c, ch, theme, box, font, muted) {
  const colors = [theme.accent, '#7FA6DB', '#6FB98C', '#E0A06B', '#B9A0DD', '#E0826F'];
  const vals = ch.series.flatMap((s) => s.values); const max = Math.max(1, ...vals.map((v) => Math.abs(v)));
  c.font = `400 18px ${font}`;
  if (ch.type === 'pie') {
    const s = ch.series[0]; const tot = s.values.reduce((a, b) => a + Math.max(0, b), 0) || 1; let a0 = -Math.PI / 2;
    const r = Math.min(box.h, box.w / 2) / 2 - 10; const cx = box.x + r + 20; const cy = box.y + box.h / 2;
    s.values.forEach((v, i) => { const a1 = a0 + (Math.max(0, v) / tot) * Math.PI * 2; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, a0, a1); c.fillStyle = colors[i % colors.length]; c.fill(); a0 = a1; });
    ch.labels.forEach((l, i) => { c.fillStyle = colors[i % colors.length]; c.fillRect(cx + r + 60, box.y + 20 + i * 34, 18, 18); c.fillStyle = theme.fg; c.fillText(`${l} — ${s.values[i] ?? ''}`, cx + r + 90, box.y + 18 + i * 34); });
    return;
  }
  const n = ch.labels.length || 1; const gw = box.w / n; const base = box.y + box.h - 30;
  c.strokeStyle = muted; c.beginPath(); c.moveTo(box.x, base); c.lineTo(box.x + box.w, base); c.stroke();
  ch.series.forEach((s, si) => {
    if (ch.type === 'line') {
      c.strokeStyle = colors[si % colors.length]; c.lineWidth = 4; c.beginPath();
      s.values.forEach((v, i) => { const px = box.x + gw * i + gw / 2; const py = base - (v / max) * (box.h - 50); if (i) c.lineTo(px, py); else c.moveTo(px, py); }); c.stroke(); c.lineWidth = 1;
    } else {
      const bw = (gw * 0.7) / ch.series.length;
      s.values.forEach((v, i) => { const h = (Math.max(0, v) / max) * (box.h - 50); c.fillStyle = colors[si % colors.length]; c.fillRect(box.x + gw * i + gw * 0.15 + bw * si, base - h, bw - 4, h); });
    }
  });
  c.fillStyle = theme.fg; ch.labels.forEach((l, i) => { const t = String(l).slice(0, 14); c.fillText(t, box.x + gw * i + gw / 2 - c.measureText(t).width / 2, base + 6); });
}

export async function buildSlidesPdf(spec) {
  await loadScript(JSPDF_URL, { integrity: JSPDF_SRI });
  const pdf = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'px', format: [1280, 720], hotfixes: ['px_scaling'] });
  const cv = document.createElement('canvas');
  spec.slides.forEach((s, i) => { if (i) pdf.addPage([1280, 720], 'landscape'); drawSlide(cv, s, spec.theme, i, spec.slides.length); pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 1280, 720); });
  return pdf.output('blob');
}

// ---------------------------------------------------------------- PPTX (PptxGenJS)
export async function buildPptx(spec) {
  await loadScript(PPTX_URL);
  const P = window.PptxGenJS; if (!P) throw Object.assign(new Error('pptx'), { code: 'export_lib' });
  const pres = new P(); pres.layout = 'LAYOUT_16x9'; pres.title = spec.title; pres.company = 'AF STUDIO';
  const th = spec.theme; const fg = th.fg.slice(1); const bg = th.bg.slice(1); const ac = th.accent.slice(1);
  const muted = lum(th.bg) < 0.5 ? 'B5B5B5' : '6B6B6B'; const face = th.font === 'Georgia' ? 'Georgia' : th.font === 'Inter' ? 'Inter' : 'Arial';
  const txt = (s) => runs(s).map((r) => ({ text: r.t, options: { bold: !!r.b, italic: !!r.i, fontFace: r.code ? 'Consolas' : face } }));
  spec.slides.forEach((s, i) => {
    const sl = pres.addSlide(); sl.background = { color: bg };
    sl.addShape('rect', { x: 0.6, y: 0.62, w: 0.42, h: 0.05, fill: { color: ac }, line: { color: ac } });
    const L = s.layout;
    if (L === 'title' || L === 'section' || L === 'closing') {
      sl.addText(s.title, { x: 0.6, y: L === 'title' ? 1.7 : 1.9, w: 8.8, h: 1.6, fontFace: face, fontSize: L === 'section' ? 34 : 40, bold: true, color: fg, valign: 'bottom', fit: 'shrink' });
      if (s.subtitle) sl.addText(txt(s.subtitle), { x: 0.6, y: 3.4, w: 8.8, h: 1.0, fontSize: 18, color: muted, valign: 'top', fit: 'shrink' });
    } else {
      sl.addText(s.title, { x: 0.6, y: 0.75, w: 8.8, h: 0.9, fontFace: face, fontSize: 28, bold: true, color: fg, valign: 'top', fit: 'shrink' });
      const bullets = (items, x0, w) => {
        const total = items.reduce((n, it) => n + plain(it).length, 0); const size = total > 700 ? 14 : total > 420 ? 16 : 18;
        sl.addText(items.map((it) => ({ text: plain(it), options: { bullet: { code: '25CF', indent: 18 }, breakLine: true, paraSpaceAfter: 6 } })),
          { x: x0, y: 1.75, w, h: 3.4, valign: 'top', fontFace: face, fontSize: size, color: fg, fit: 'shrink', lineSpacingMultiple: 1.05 });
      };
      if (L === 'two_column') { bullets(s.left.length ? s.left : s.bullets, 0.6, 4.3); if (s.right.length) bullets(s.right, 5.1, 4.3); }
      else if (L === 'quote') { sl.addText(`“${s.quote || s.bullets[0] || ''}”`, { x: 0.9, y: 1.7, w: 8.2, h: 2.6, fontFace: face, fontSize: 26, italic: true, color: fg, fit: 'shrink' }); if (s.author) sl.addText('— ' + s.author, { x: 0.9, y: 4.3, w: 8, h: 0.5, fontSize: 16, color: muted }); }
      else if (L === 'chart' && s.chart) {
        const type = s.chart.type === 'pie' ? pres.ChartType.pie : s.chart.type === 'line' ? pres.ChartType.line : pres.ChartType.bar;
        sl.addChart(type, s.chart.series.map((se) => ({ name: se.name, labels: s.chart.labels, values: se.values })), { x: 0.6, y: 1.7, w: 8.8, h: 3.5, showLegend: true, legendPos: 'b', legendColor: fg,
          chartColors: [ac, '7FA6DB', '6FB98C', 'E0A06B', 'B9A0DD', 'E0826F'], catAxisLabelColor: fg, valAxisLabelColor: fg, showValue: s.chart.type === 'pie', dataLabelColor: fg });
      } else if (s.bullets.length) bullets(s.bullets, 0.6, 8.8);
    }
    sl.addText(`${i + 1}`, { x: 9.0, y: 5.15, w: 0.5, h: 0.3, fontSize: 10, color: muted, align: 'right' });
    if (s.notes) sl.addNotes(s.notes);
  });
  return pres.write({ outputType: 'blob' });
}

// ---------------------------------------------------------------- PDF for documents (jsPDF + Unicode font)
let fontCache = null;
async function fontB64(url) {
  const res = await fetch(url, { cache: 'force-cache' }); if (!res.ok) throw Object.assign(new Error('font'), { code: 'font' });
  const u8 = new Uint8Array(await res.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s);
}
export async function buildDocPdf(spec, sources = []) {
  await loadScript(JSPDF_URL, { integrity: JSPDF_SRI });
  if (!fontCache) fontCache = await Promise.all([fontB64(FONT_URL), fontB64(FONT_BOLD_URL)]);
  const pdf = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  pdf.addFileToVFS('DejaVuSans.ttf', fontCache[0]); pdf.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
  pdf.addFileToVFS('DejaVuSans-Bold.ttf', fontCache[1]); pdf.addFont('DejaVuSans-Bold.ttf', 'DejaVu', 'bold');
  const M = 56; const W = pdf.internal.pageSize.getWidth() - M * 2; const Hp = pdf.internal.pageSize.getHeight(); let y = M;
  const need = (h) => { if (y + h > Hp - M) { pdf.addPage(); y = M; } };
  const para = (t, { size = 11, bold = false, gap = 8, indent = 0, color = 20 } = {}) => {
    pdf.setFont('DejaVu', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(color);
    for (const ln of pdf.splitTextToSize(plain(t), W - indent)) { need(size * 1.45); pdf.text(ln, M + indent, y + size); y += size * 1.45; }
    y += gap;
  };
  para(spec.title, { size: 22, bold: true, gap: 6 });
  if (spec.subtitle) para(spec.subtitle, { size: 12, color: 100, gap: 14 });
  if (spec.summary) para(spec.summary, { size: 11, color: 60, gap: 14, indent: 12 });
  for (const b of spec.blocks || []) {
    if (b.type === 'heading') { y += 6; para(b.text, { size: b.level === 1 ? 17 : b.level === 2 ? 14 : 12, bold: true, gap: 4 }); }
    else if (b.type === 'paragraph') para(b.text);
    else if (b.type === 'quote') para(b.text, { color: 80, indent: 16 });
    else if (b.type === 'bullets' || b.type === 'numbered') b.items.forEach((it, i) => para((b.type === 'bullets' ? '•  ' : `${i + 1}.  `) + plain(it), { indent: 12, gap: 3 }));
    else if (b.type === 'table') {
      const rows = [b.header || [], ...(b.rows || [])].filter((r) => r.length); const cols = Math.max(1, ...rows.map((r) => r.length)); const cw = W / cols;
      pdf.setFontSize(9);
      rows.forEach((r, ri) => {
        pdf.setFont('DejaVu', ri === 0 && b.header?.length ? 'bold' : 'normal');
        const cells = Array.from({ length: cols }, (_, i) => pdf.splitTextToSize(plain(r[i] ?? ''), cw - 8)); const h = Math.max(...cells.map((c2) => c2.length)) * 12 + 8;
        need(h); pdf.setDrawColor(190); cells.forEach((c2, i) => { pdf.rect(M + i * cw, y, cw, h); pdf.text(c2, M + i * cw + 4, y + 13); }); y += h;
      });
      y += 10;
    }
  }
  if (sources.length) { y += 8; para('Sources', { size: 13, bold: true, gap: 4 }); sources.forEach((s, i) => para(`[${i + 1}] ${s.title} — ${s.url}`, { size: 9, color: 70, gap: 2 })); }
  return pdf.output('blob');
}

// ---------------------------------------------------------------- website project
export function buildSiteZip(spec) {
  const readme = `# ${spec.name}\n\n${spec.description || ''}\n\nOpen index.html in a browser. Generated by AF STUDIO · Website & App AI.\n`;
  return zip([...spec.files.map((f) => ({ path: f.path, data: f.content })), ...(spec.files.some((f) => /^readme/i.test(f.path)) ? [] : [{ path: 'README.md', data: readme }])]);
}
/** One self-contained HTML document for the sandboxed preview (local CSS / JS files are inlined). */
export function sitePreviewHtml(spec, page = 'index.html') {
  const files = new Map(spec.files.map((f) => [f.path, f.content]));
  let h = files.get(page) || files.get('index.html') || '';
  h = h.replace(/<link[^>]+href=["']([^"':]+\.css)["'][^>]*>/gi, (m, href) => (files.has(href.replace(/^\.\//, '')) ? `<style>${files.get(href.replace(/^\.\//, ''))}</style>` : m));
  h = h.replace(/<script([^>]*)\ssrc=["']([^"':]+\.js)["']([^>]*)><\/script>/gi, (m, a, src, b) => (files.has(src.replace(/^\.\//, '')) ? `<script${a}${b}>${files.get(src.replace(/^\.\//, '')).replace(/<\/script/gi, '<\\/script')}</script>` : m));
  return h;
}
