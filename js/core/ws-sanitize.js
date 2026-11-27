// =====================================================================
// AF STUDIO Phase 3 — HTML sanitizer of the document editor (browser only).
// Whitelist: only these tags and attributes survive, links must be http(s) / mailto / in-app (#/…).
// Used on load, on paste and before every save, so a stored document can never carry scripts,
// event handlers, styles, iframes or foreign markup — also when other members join a workspace later.
// =====================================================================
import { toMarkdown } from './ws-model.js';

const BLOCK = new Set(['p', 'h1', 'h2', 'h3', 'blockquote', 'pre', 'ul', 'ol', 'li', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div']);
const INLINE = new Set(['strong', 'b', 'em', 'i', 'u', 's', 'code', 'a', 'br', 'span', 'mark']);
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'form', 'input', 'button', 'select', 'textarea', 'link', 'meta', 'head', 'title', 'video', 'audio', 'img', 'picture', 'source', 'canvas']);
const RENAME = { h4: 'h3', h5: 'h3', h6: 'h3', del: 's', strike: 's', ins: 'u', section: 'div', article: 'div', header: 'div', footer: 'div', main: 'div', aside: 'div', figure: 'div', figcaption: 'p', dl: 'div', dt: 'p', dd: 'p', tt: 'code', kbd: 'code', samp: 'code' };

export function safeHref(v) {
  const s = String(v || '').trim();
  if (/^https?:\/\/[^\s<>"']+$/i.test(s) || /^mailto:[^\s<>"']+$/i.test(s) || /^#\/[\w\-/?=&%.]*$/.test(s)) return s.slice(0, 2000);
  return '';
}

function clean(node, out, doc) {
  for (const n of Array.from(node.childNodes)) {
    if (n.nodeType === 3) { out.appendChild(doc.createTextNode(n.nodeValue)); continue; }
    if (n.nodeType !== 1) continue;
    let tag = n.tagName.toLowerCase();
    if (DROP.has(tag)) continue;
    tag = RENAME[tag] || tag;
    if (!BLOCK.has(tag) && !INLINE.has(tag)) { clean(n, out, doc); continue; } // unknown wrapper → keep its text
    if (tag === 'span' || tag === 'div' && n.parentNode && n.parentNode.tagName && n.parentNode.tagName.toLowerCase() === 'li') { clean(n, out, doc); continue; }
    const el = doc.createElement(tag === 'div' ? 'p' : tag);
    if (tag === 'a') {
      const href = safeHref(n.getAttribute('href'));
      if (!href) { clean(n, out, doc); continue; }
      el.setAttribute('href', href);
      if (!href.startsWith('#/')) { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer nofollow'); }
    }
    if (tag === 'ul' && n.hasAttribute('data-checklist')) el.setAttribute('data-checklist', '');
    if (tag === 'li' && n.hasAttribute('data-checked')) el.setAttribute('data-checked', n.getAttribute('data-checked') === 'true' ? 'true' : 'false');
    if ((tag === 'td' || tag === 'th')) { const cs = parseInt(n.getAttribute('colspan'), 10); if (cs > 1 && cs < 20) el.setAttribute('colspan', String(cs)); }
    if (tag === 'pre' && n.hasAttribute('data-lang')) { const l = String(n.getAttribute('data-lang')).replace(/[^\w+#-]/g, '').slice(0, 20); if (l) el.setAttribute('data-lang', l); }
    clean(n, el, doc);
    // a <p> produced from a <div> that only wraps blocks: unwrap
    if (el.tagName === 'P' && Array.from(el.children).some((c) => BLOCK.has(c.tagName.toLowerCase()))) { while (el.firstChild) out.appendChild(el.firstChild); continue; }
    out.appendChild(el);
  }
}

/** Returns sanitized HTML (string). */
export function sanitizeHtml(src) {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${String(src || '')}</body>`, 'text/html');
  const box = doc.createElement('div');
  clean(doc.body, box, doc);
  // bare text / inline nodes at the top level go into paragraphs
  const out = doc.createElement('div'); let p = null;
  for (const n of Array.from(box.childNodes)) {
    const isBlock = n.nodeType === 1 && BLOCK.has(n.tagName.toLowerCase());
    if (isBlock) { p = null; out.appendChild(n); continue; }
    if (n.nodeType === 3 && !n.nodeValue.trim() && !p) continue;
    if (!p) { p = doc.createElement('p'); out.appendChild(p); }
    p.appendChild(n);
  }
  return out.innerHTML;
}

/** Plain text of sanitized HTML (block boundaries → line breaks), for search and counters. */
export function htmlToText(src) {
  const doc = new DOMParser().parseFromString(`<body>${String(src || '')}</body>`, 'text/html');
  const parts = [];
  const walk = (n) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) parts.push(c.nodeValue);
      else if (c.nodeType === 1) { const blk = BLOCK.has(c.tagName.toLowerCase()) || c.tagName === 'BR'; if (blk) parts.push('\n'); walk(c); if (blk) parts.push('\n'); }
    }
  };
  walk(doc.body);
  return parts.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Markdown export of sanitized HTML (DOM → small node tree → pure converter). */
export function htmlToMarkdown(src) {
  const doc = new DOMParser().parseFromString(`<body>${String(src || '')}</body>`, 'text/html');
  const conv = (n) => {
    if (n.nodeType === 3) return { type: 'text', text: n.nodeValue };
    const tag = n.tagName.toLowerCase();
    const node = { tag, children: Array.from(n.childNodes).filter((c) => c.nodeType === 1 || c.nodeType === 3).map(conv) };
    if (tag === 'a') node.href = n.getAttribute('href');
    if (tag === 'ul' && n.hasAttribute('data-checklist')) node.checklist = true;
    if (tag === 'li') node.checked = n.getAttribute('data-checked') === 'true';
    if (tag === 'table') node.rows = Array.from(n.querySelectorAll('tr')).map((tr) => Array.from(tr.children).map((c) => c.textContent.trim().replace(/\|/g, '\\|')));
    return node;
  };
  return toMarkdown(Array.from(doc.body.children).map(conv));
}
