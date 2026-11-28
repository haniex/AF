// =====================================================================
// AF STUDIO Phase 4.2 — reading attachments in the browser (text for AF AI).
// Formats: TXT, MD, CSV, TSV, JSON, HTML (as text), PDF (text layer, pdf.js), DOCX, XLSX, PPTX (own ZIP + XML reader,
// no dependencies), images (sent to vision models by the server). Scanned PDFs without a text layer and
// legacy binary DOC / XLS / PPT are reported as «not readable» — nothing is pretended.
// =====================================================================
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
export const TEXT_EXT = ['txt', 'md', 'csv', 'tsv', 'json', 'log', 'xml', 'yaml', 'yml', 'html', 'htm', 'js', 'ts', 'py', 'css', 'sql'];
export const OFFICE_EXT = ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'];
export const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
export const READABLE = [...TEXT_EXT, ...OFFICE_EXT, 'pdf', ...IMAGE_EXT];
export const MAX_CHARS = 60_000;
export const ext = (name) => (/\.([a-z0-9]{1,8})$/i.exec(String(name || '')) || [])[1]?.toLowerCase() || '';
export const kindOf = (name) => { const e = ext(name); return IMAGE_EXT.includes(e) ? 'image' : READABLE.includes(e) ? 'text' : 'unsupported'; };

// ---------------------------------------------------------------- ZIP reader (central directory + DecompressionStream)
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw Object.assign(new Error('no_inflate'), { code: 'browser_unsupported' });
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
/** Returns Map(name → async () => Uint8Array) for entries of a ZIP archive. */
export function readZip(buf) {
  const u8 = new Uint8Array(buf); const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw Object.assign(new Error('not_zip'), { code: 'bad_file' });
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const files = new Map();
  for (let n = 0; n < count && p + 46 <= u8.length; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true); const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true); const xlen = dv.getUint16(p + 30, true); const clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    files.set(name, async () => {
      const lnlen = dv.getUint16(off + 26, true); const lxlen = dv.getUint16(off + 28, true);
      const data = u8.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      throw Object.assign(new Error('zip_method'), { code: 'bad_file' });
    });
    p += 46 + nlen + xlen + clen;
  }
  return files;
}
const xmlText = (u8) => new TextDecoder().decode(u8);
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');

async function docxText(buf) {
  const z = readZip(buf); const get = z.get('word/document.xml'); if (!get) throw Object.assign(new Error('docx'), { code: 'bad_file' });
  const x = xmlText(await get());
  return x.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').split(/<\/w:p>/).map((p) => {
    const heading = /<w:pStyle w:val="(Heading|Title)(\d?)"/i.exec(p);
    const txt = unxml([...p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join(''));
    return txt ? (heading ? '#'.repeat(Math.min(Number(heading[2]) || 1, 3)) + ' ' : /<w:numPr>/.test(p) ? '- ' : '') + txt : '';
  }).filter(Boolean).join('\n');
}
async function xlsxText(buf) {
  const z = readZip(buf);
  const shared = z.get('xl/sharedStrings.xml') ? [...xmlText(await z.get('xl/sharedStrings.xml')()).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''))) : [];
  const wb = z.get('xl/workbook.xml') ? xmlText(await z.get('xl/workbook.xml')()) : '';
  const names = [...wb.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => unxml(m[1]));
  const sheets = [...z.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1]));
  const col = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const out = [];
  for (const [i, k] of sheets.entries()) {
    const x = xmlText(await z.get(k)());
    const rows = [...x.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].slice(0, 2000).map((r) => {
      const cells = [];
      for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /r="([A-Z]+\d+)"/.exec(c[1])?.[1] || ''; const type = /t="(\w+)"/.exec(c[1])?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1]; const f = /<f[^>]*>([\s\S]*?)<\/f>/.exec(c[2] || '')?.[1];
        const is = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] || '')?.[1];
        let val = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? unxml(is || '') : v != null ? unxml(v) : '';
        if (f && !val) val = '=' + unxml(f);
        cells[ref ? col(ref) : cells.length] = String(val).replace(/[\t\n]/g, ' ');
      }
      return Array.from(cells, (x) => x ?? '').join('\t');
    }).filter((r) => r.replace(/\t/g, '').trim());
    out.push(`## ${names[i] || 'Sheet ' + (i + 1)}\n${rows.join('\n')}`);
  }
  return out.join('\n\n');
}
async function pptxText(buf) {
  const z = readZip(buf);
  const slides = [...z.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1]));
  const out = [];
  for (const [i, k] of slides.entries()) {
    const x = xmlText(await z.get(k)());
    const paras = x.split(/<\/a:p>/).map((p) => unxml([...p.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => m[1]).join(''))).filter((s) => s.trim());
    const notesKey = `ppt/notesSlides/notesSlide${/(\d+)\.xml$/.exec(k)[1]}.xml`;
    let notes = '';
    if (z.get(notesKey)) notes = [...xmlText(await z.get(notesKey)()).matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => unxml(m[1])).join(' ').trim();
    out.push(`## Slide ${i + 1}\n${paras.join('\n')}${notes ? `\nNotes: ${notes}` : ''}`);
  }
  return out.join('\n\n');
}
async function odfText(buf) {
  const z = readZip(buf); const get = z.get('content.xml'); if (!get) throw Object.assign(new Error('odf'), { code: 'bad_file' });
  return unxml(xmlText(await get()).replace(/<text:(p|h)[^>]*>/g, '\n').replace(/<table:table-cell[^>]*>/g, '\t').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
}
let pdfjs = null;
async function pdfText(buf, onProgress) {
  if (!pdfjs) {
    pdfjs = await import(/* @vite-ignore */ PDFJS);
    // main-thread worker (the page CSP does not allow cross-origin workers)
    if (!globalThis.pdfjsWorker) await import(/* @vite-ignore */ PDFJS_WORKER);
    if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
  const out = []; let chars = 0;
  for (let i = 1; i <= Math.min(doc.numPages, 300) && chars < MAX_CHARS * 1.2; i++) {
    const page = await doc.getPage(i); const tc = await page.getTextContent();
    let line = ''; let lastY = null; const lines = [];
    for (const it of tc.items) { const y = it.transform?.[5]; if (lastY != null && Math.abs(y - lastY) > 2) { lines.push(line); line = ''; } line += it.str + (it.hasEOL ? '\n' : ''); lastY = y; }
    lines.push(line);
    const txt = lines.join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (txt) { out.push(`--- page ${i} ---\n${txt}`); chars += txt.length; }
    onProgress?.(i / doc.numPages);
  }
  if (!out.length) throw Object.assign(new Error('pdf_no_text'), { code: 'pdf_no_text' });
  return { text: out.join('\n\n'), pages: doc.numPages };
}

/**
 * Extract text from a File/Blob. Resolves { kind: 'text'|'image'|'unsupported', text, truncated, pages?, code? }.
 * Never throws: problems come back as kind 'unsupported' with a code.
 */
export async function extractText(file, name = file?.name, onProgress) {
  const e = ext(name);
  if (IMAGE_EXT.includes(e)) return { kind: 'image', text: '' };
  try {
    let text = ''; let pages;
    if (TEXT_EXT.includes(e)) { text = await file.text(); if (['html', 'htm'].includes(e)) text = new DOMParser().parseFromString(text, 'text/html').body?.innerText || ''; }
    else if (e === 'pdf') { const r = await pdfText(await file.arrayBuffer(), onProgress); text = r.text; pages = r.pages; }
    else if (e === 'docx') text = await docxText(await file.arrayBuffer());
    else if (e === 'xlsx') text = await xlsxText(await file.arrayBuffer());
    else if (e === 'pptx') text = await pptxText(await file.arrayBuffer());
    else if (['odt', 'ods', 'odp'].includes(e)) text = await odfText(await file.arrayBuffer());
    else return { kind: 'unsupported', text: '', code: ['doc', 'xls', 'ppt'].includes(e) ? 'legacy_office' : 'format' };
    text = String(text || '').replace(/\u0000/g, '').trim();
    if (!text) return { kind: 'unsupported', text: '', code: 'empty' };
    return { kind: 'text', text: text.slice(0, MAX_CHARS), truncated: text.length > MAX_CHARS, pages, chars: text.length };
  } catch (err) {
    return { kind: 'unsupported', text: '', code: err?.code || 'read_failed', detail: String(err?.message || '').slice(0, 120) };
  }
}
