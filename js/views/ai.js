// =====================================================================
// AF AI 3.1 — universal creative assistant (#/ai, #/ai/:id)
// One chat, one history, one quota system. General context by default,
// AF STUDIO context on demand. Answers are rendered safely (js/core/ai-render.js);
// generated code is shown and downloadable, never executed.
// =====================================================================
import { t, getLang } from '../core/i18n.js';
import { html, raw, icon, toast, confirmDialog, promptDialog, uid, $, $$, isMobile, reducedMotion } from '../core/ui.js';
import { supabase, callFunction } from '../lib/supabase.js';
import { auth } from '../core/auth.js';
import { navigate } from '../core/router.js';
import { getDraft, saveDraft } from '../core/api.js';
import { getPreferences } from '../core/preferences.js';
import { setUsage, fetchUsage, fmtDuration } from '../core/ai-usage.js';
import { mountUsage } from '../components/usage-meter.js';
import { openSettingsCenter } from '../components/settings-center.js';
import { renderAnswer, toPlainText, downloadText, safeFileName, extFor } from '../core/ai-render.js';
import { takeAiLaunch } from '../core/launch.js';
import { getLocal, isReady, chat as localChat } from '../core/ollama.js';
import { classify, chooseTarget } from '../core/ai-router.js';
import { OUTPUT_TYPES, SCOPES, AF_ONLY, groupByDate, filterConversations, effectiveScope, safeSourceUrl, requestIdFor, UNCERTAIN_ERRORS, saveStatus } from '../core/ai-chat-utils.js';
import { LEVELS, TASK_SPECIALISTS, AX5_ICONS, openModelPicker, openLevelPicker, loadModels, findModel, selectionLabel, lastSelection, rememberSelection, lastLevel, rememberLevel,
  createTray, pickWorkspaceFiles, mountTask, providerName, specIcon, ATTACH_ACCEPT } from '../components/ai-tools.js';

export { OUTPUT_TYPES, groupByDate, filterConversations, effectiveScope };

// pure helpers live in js/core/ai-chat-utils.js (unit-tested)
// ---------------------------------------------------------------- icons (inline, no decoration)
const I = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC = {
  search: I('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>'),
  dots: I('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
  history: I('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>'),
  retry: I('<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>'),
  wand: I('<path d="m15 4 1.5 1.5M18 7l1.5 1.5M4 20 14.5 9.5M13 4v2M20 11h-2"/>'),
  next: I('<path d="M5 12h12M13 6l6 6-6 6"/>'),
  dl: I('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7.4 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.9 14H3.8a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 5.4 7.4a1.6 1.6 0 0 0-.3-1.8L5 5.5a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9.8a1.6 1.6 0 0 0 1-1.5V1.5"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  x: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  chip: I('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'),
  globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9S9.4 5.8 12 3Z"/>'),
};
// Internet access is a standing capability, not a per-message toggle: there is no on/off button, and no
// per-device preference to read. The server decides whether a given scope can use it at all (admin switch,
// studio-vs-general scope); this view only shows that state.


let mode = 'chat';
let outputType = null;

// A plain-chat request for a specific file format ("сделай PPTX", "нужен docx", "таблицу в Excel", "собери
// сайт") must produce an ACTUAL file, not a text model pretending to — so it is detected here and routed to the
// matching specialist/task pipeline automatically, instead of answering with text that only looks like a document.
// A format word (pptx/docx/xlsx/website…) on its own is unambiguous — always a file request. A softer category
// word (презентация/сайт/таблица…) only counts together with an actual creation verb, so "посоветуй, какой
// сайт сделать" (advice) is not routed as "build this website" (generation).
const MAKE_VERB = /сдела\w*|созда\w*|собер\w*|сгенерир\w*|подготов\w*|построй\w*|нужен|нужна|нужно|generate|create|build|make/i;
const FILE_INTENT = [
  { id: 'presentation', strict: /\bpptx\b|powerpoint/i, soft: /презентац\w*|слайды/i },
  { id: 'document', strict: /\bdocx\b|\bword\b/i, soft: /вордов\w*/i },
  { id: 'spreadsheet', strict: /\bxlsx\b|\bexcel\b|эксел\w*|csv[\s-]?файл/i, soft: /таблиц\w*/i },
  { id: 'website', strict: /\bwebsite\b|\blanding\s*page\b/i, soft: /\bсайт\w*\b|веб-?сайт\w*/i },
];
function detectFileIntent(q) {
  const s = String(q || '');
  for (const f of FILE_INTENT) {
    if (f.strict.test(s)) return f.id; // an explicit format word — unambiguous, needs no verb
    if (f.soft.test(s) && MAKE_VERB.test(s)) return f.id; // a category word together with a creation verb
  }
  return null;
}

export async function render(el, { params }) {
  const prefs = getPreferences().ai;
  const ephemeral = prefs.save_history === false;
  let conversationId = params.id || null;
  let scope = 'general';
  let conversations = []; let messages = []; let busy = false; let blocked = null; let search = '';
  let scopeColumn = true; // false until migration 20261126000003 is applied
  const web = true; let webAdmin = true; // webAdmin: server-side switch (ai_settings.web_search); web itself is always on
  // Phase 4.1: where answers come from (account setting ai_user_settings + this device's local model)
  let aiRouting = { routing: 'auto', allow_fallback: true };
  const uidMe = auth.user.id;
  // Phase 4.2: model chosen by hand (kept per conversation), reasoning level, specialist, attachments
  let selection = conversationId ? { source: 'auto' } : lastSelection();
  let level = lastLevel('normal');
  let specialist = 'general';
  let stopped = null; let localAbort = null;
  const taskUnmounts = new Map();
  if (!conversationId) { mode = ['chat', 'brief', 'estimate'].includes(prefs.default_mode) ? prefs.default_mode : 'chat'; outputType = null; }

  el.innerHTML = String(html`
  <div class="ax">
    <aside class="ax-side" aria-label="${t('ax.history')}">
      <button type="button" class="ax-new" data-new>${raw(IC.plus)}<span>${t('ax.newChat')}</span></button>
      <label class="ax-search">${raw(IC.search)}<input type="search" data-search placeholder="${t('ax.searchPh')}" aria-label="${t('ax.searchPh')}" autocomplete="off" /></label>
      <nav class="ax-list" data-list><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div></nav>
    </aside>
    <section class="ax-main">
      <header class="ax-head">
        <div class="ax-lights" role="group" aria-label="${t('ax.window')}">
          <button type="button" class="ax-light ax-light--r" data-light="close" aria-label="${t('ax.lightClose')}" title="${t('ax.lightClose')}"><i aria-hidden="true">×</i></button>
          <button type="button" class="ax-light ax-light--y" data-light="side" aria-label="${t('ax.lightSide')}" title="${t('ax.lightSide')}"><i aria-hidden="true">−</i></button>
          <button type="button" class="ax-light ax-light--g" data-light="full" aria-label="${t('ax.lightFull')}" title="${t('ax.lightFull')}"><i aria-hidden="true">+</i></button>
        </div>
        <button type="button" class="ax-ib ax-head__hist" data-toggle-list aria-label="${t('ax.history')}">${raw(IC.history)}</button>
        <b class="ax-title">AF AI</b>
        <div class="ax-scope" role="radiogroup" aria-label="${t('ax.scopeLabel')}" data-scope></div>
        <span class="ax-grow"></span>
        <div class="ax-quota" data-usage role="button" tabindex="0" title="${t('ax.usageOpen')}"></div>
        <button type="button" class="ax-ib" data-chat-menu aria-label="${t('ax.more')}" aria-haspopup="menu">${raw(IC.dots)}</button>
      </header>
      <div class="ax-body" data-body aria-live="polite"></div>
      <form class="ax-compose" data-form>
        <div class="ax-gate" data-gate hidden role="status" aria-live="polite"></div>
        <div class="ax-box" data-drop>
          <div class="ax-tray" data-tray hidden></div>
          <textarea name="q" rows="1" maxlength="4000" placeholder="${t('ax.placeholder')}" aria-label="${t('ax.placeholder')}"></textarea>
          <input type="file" data-file multiple accept="${ATTACH_ACCEPT}" hidden />
          <div class="ax-box__bar">
            <button type="button" class="ax-ib ax-plus" data-plus aria-label="${t('ax5.plus')}" aria-haspopup="menu" title="${t('ax5.plus')}">${raw(IC.plus)}</button>
            <span data-mode-chip></span>
            <button type="button" class="ax-ctx" data-ctx></button>
            <button type="button" class="ax-pick" data-model aria-haspopup="dialog" title="${t('ax5.pickModel')}"></button>
            <button type="button" class="ax-pick ax-pick--lvl" data-level aria-haspopup="menu" title="${t('ax5.level')}"></button>
            <span class="ax-web ax-web--status" data-web hidden>${raw(IC.globe)}<span></span></span>
            <span class="ax-grow"></span>
            <button type="button" class="ax-send ax-stop" data-stop hidden aria-label="${t('ax5.stop')}" title="${t('ax5.stop')}">${AX5_ICONS.stop}</button>
            <button type="submit" class="ax-send" aria-label="${t('common.send')}">${icon('send')}</button>
          </div>
        </div>
        <p class="ax-foot"><span data-disclaimer>${t('ax.disclaimer')}</span>${ephemeral ? html`<span>${t('usage.ephemeral')} <button type="button" class="af-link" data-ai-prefs>${t('nav.settings')}</button></span>` : ''}</p>
      </form>
    </section>
    <div class="ax-menu" data-menu hidden role="menu"></div>
  </div>`);

  const root = $('.ax', el); const body = $('[data-body]', el); const form = $('[data-form]', el); const ta = $('textarea', form);
  const sendBtn = $('.ax-send[type=submit]', form); const gate = $('[data-gate]', el); const menu = $('[data-menu]', el);
  const stopBtn = $('[data-stop]', form); const fileInput = $('[data-file]', form);
  const tray = createTray($('[data-tray]', form), { onChange: () => paintPickers() });
  const cleanups = [];

  // ---------------------------------------------------------------- popover menu
  let menuAnchor = null;
  function closeMenu() { menu.hidden = true; menu.innerHTML = ''; menuAnchor?.setAttribute('aria-expanded', 'false'); menuAnchor = null; }
  function openMenu(anchor, sections) {
    if (menuAnchor === anchor) { closeMenu(); return; }
    closeMenu(); menuAnchor = anchor; anchor.setAttribute('aria-expanded', 'true');
    menu.innerHTML = String(html`${sections.map((s) => html`<div class="ax-menu__sec">${s.title ? html`<p>${s.title}</p>` : ''}${s.items.map((it, i) => html`
      <button type="button" role="menuitem" data-mi="${s.id}:${i}" class="${it.active ? 'is-on' : ''} ${it.danger ? 'is-danger' : ''}"><b>${it.label}</b>${it.hint ? html`<small>${it.hint}</small>` : ''}</button>`)}</div>`)}`);
    $$('[data-mi]', menu).forEach((b) => b.addEventListener('click', () => {
      const [sid, i] = b.dataset.mi.split(':'); const it = sections.find((s) => s.id === sid).items[+i];
      closeMenu(); it.onClick();
    }));
    menu.hidden = false;
    const r = anchor.getBoundingClientRect(); const rr = root.getBoundingClientRect();
    const w = Math.min(300, rr.width - 16);
    menu.style.width = w + 'px';
    let left = r.left - rr.left; if (left + w > rr.width - 8) left = Math.max(8, r.right - rr.left - w);
    const below = r.bottom - rr.top + 6; const mh = menu.offsetHeight;
    menu.style.left = left + 'px';
    menu.style.top = (below + mh > rr.height - 8 ? Math.max(8, r.top - rr.top - mh - 6) : below) + 'px';
    $('button', menu)?.focus({ preventScroll: true });
  }
  const onDoc = (e) => { if (!menu.hidden && !e.target.closest('[data-menu]') && e.target.closest('[aria-haspopup]') !== menuAnchor) closeMenu(); };
  const onKey = (e) => { if (e.key === 'Escape' && !menu.hidden) { e.stopPropagation(); const a = menuAnchor; closeMenu(); a?.focus(); } };
  document.addEventListener('click', onDoc, true); document.addEventListener('keydown', onKey, true);
  cleanups.push(() => { document.removeEventListener('click', onDoc, true); document.removeEventListener('keydown', onKey, true); });

  // ---------------------------------------------------------------- scope (General / AF STUDIO)
  function paintScope() {
    const eff = effectiveScope(mode, scope); const locked = AF_ONLY.includes(mode);
    $('[data-scope]', el).innerHTML = String(html`${SCOPES.map((s) => html`<button type="button" role="radio" data-sc="${s}" aria-checked="${eff === s}" class="${eff === s ? 'is-on' : ''}" ${locked && s !== 'af_studio' ? 'disabled' : ''}>${t('ax.scope.' + s)}</button>`)}`);
    $$('[data-sc]', el).forEach((b) => b.addEventListener('click', () => setScope(b.dataset.sc)));
    const ctx = $('[data-ctx]', el);
    ctx.textContent = t('ax.scope.' + eff); ctx.classList.toggle('is-af', eff === 'af_studio');
    ctx.title = locked ? t('ax.scopeLocked') : t('ax.scopeSwitch');
    ctx.disabled = locked;
    paintWeb();
  }
  // Internet is always on; this just shows WHY it isn't available right now (admin switch or AF-only scope) —
  // there is nothing to click, so the badge stays hidden the rest of the time.
  function paintWeb() {
    const b = $('[data-web]', el); if (!b) return;
    const allowed = webAdmin && effectiveScope(mode, scope) === 'general';
    b.hidden = allowed;
    if (!allowed) { const label = $('span', b); if (label) label.textContent = !webAdmin ? t('ax.webOffAdmin') : t('ax.webAfOnly'); }
    const d = $('[data-disclaimer]', el); if (d) d.textContent = t(allowed ? 'ax.disclaimerWeb' : 'ax.disclaimer');
  }
  async function setScope(next) {
    if (!SCOPES.includes(next) || next === scope || AF_ONLY.includes(mode)) return;
    const prev = scope; scope = next; paintScope(); paintEmpty();
    if (!conversationId || ephemeral) return; // new chat: applied to the first message
    if (!scopeColumn) { scope = prev; paintScope(); return toast(t('ax.scopeNeedsMigration'), 'err', 7000); }
    const { error } = await supabase.from('ai_conversations').update({ scope: next }).eq('id', conversationId);
    if (error) { scope = prev; paintScope(); return toast(t(/scope/.test(error.message || '') ? 'ax.scopeNeedsMigration' : 'errors.generic'), 'err', 7000); }
    const c = conversations.find((x) => x.id === conversationId); if (c) c.scope = next;
    toast(t('ax.scopeSaved', { scope: t('ax.scope.' + next) }), 'ok', 2200);
  }
  $('[data-ctx]', el).addEventListener('click', () => setScope(scope === 'general' ? 'af_studio' : 'general'));
  // ---------------------------------------------------------------- Phase 4.2: model + reasoning selectors in the composer
  function paintPickers() {
    const mb = $('[data-model]', el); const lb = $('[data-level]', el); if (!mb) return;
    const loc = getLocal(uidMe);
    const m = findModel(selection);
    let label = selectionLabel(selection);
    if (selection.source === 'auto') label = aiRouting.routing === 'local' ? (isReady(loc) ? loc.model : t('ax4.chip.localOff')) : t('ax5.auto');
    const warn = selection.source !== 'auto' && (!m && selection.source !== 'local' ? !!cachedOk() : m && m.availability && m.availability !== 'available');
    mb.innerHTML = String(html`${raw(IC.chip)}<span>${label}</span>${m && m.cost ? html`<em class="mp-cost mp-cost--${m.cost}">${t('ax5.costShort.' + m.cost)}</em>` : ''}`);
    mb.classList.toggle('is-warn', !!warn);
    mb.title = warn ? t('ax5.modelGone') : selection.source === 'auto' ? t('ax5.autoHint') : `${providerName(selection.provider || 'ollama_local')} · ${selection.model}`;
    const supports = selection.source === 'auto' || (m && m.reasoning);
    lb.innerHTML = String(html`${AX5_ICONS.brain}<span>${t('ax5.lvl.' + level)}</span>`);
    lb.classList.toggle('is-muted', !supports);
    lb.title = supports ? t('ax5.lvlHint.' + level) : t('ax5.lvlNone');
    paintCtx();
  }
  // ---------------------------------------------------------------- Phase 4.3: right panel (context & tools)
  // Shown automatically once there is something worth showing (a non-default model, a specialist, attachments,
  // sources, or a running/finished task); the header button and mobile close button can force it open/closed
  // for the rest of this view visit. Nothing here is invented — every row reflects state already held above.
  function paintCtx() {
    const ctxbody = $('[data-ctxbody]', el); if (!ctxbody) return;
    const atts = tray.meta ? tray.meta() : [];
    const last = messages[messages.length - 1];
    const srcItems = (last?.sources?.items || []);
    const taskMsgs = messages.filter((x) => x.task_id);
    const meaningful = specialist !== 'general' || selection.source !== 'auto' || atts.length > 0 || srcItems.length > 0 || taskMsgs.length > 0;
    const show = ctxOverride === null ? meaningful : ctxOverride;
    root.classList.toggle('has-ctx', show);
    const btn = $('[data-ctx-toggle]', el); if (btn) btn.setAttribute('aria-pressed', String(show));
    if (!show) return;
    const loc = getLocal(uidMe);
    const modelLabel = selection.source === 'auto' ? (aiRouting.routing === 'local' ? (isReady(loc) ? loc.model : t('ax4.chip.localOff')) : t('ax5.auto')) : selectionLabel(selection);
    ctxbody.innerHTML = String(html`
      <div class="ax-ctx-sec"><p>${t('ax5.ctx.model')}</p><div class="ax-ctx-row">${raw(IC.chip)}<span>${modelLabel}</span></div></div>
      <div class="ax-ctx-sec"><p>${t('ax5.ctx.reasoning')}</p><div class="ax-ctx-row">${AX5_ICONS.brain}<span>${t('ax5.lvl.' + level)}</span></div></div>
      ${specialist !== 'general' ? html`<div class="ax-ctx-sec"><p>${t('ax5.ctx.specialist')}</p><div class="ax-ctx-row">${specIcon(specialist)}<span>${t('ax5.sp.' + specialist)}</span></div></div>` : ''}
      <div class="ax-ctx-sec"><p>${t('ax5.ctx.attachments')}</p>${atts.length ? atts.map((a) => html`<div class="ax-ctx-file"><span class="at__ext">${(a.ext || '?').toUpperCase().slice(0, 4)}</span><span>${a.name}</span></div>`) : html`<p class="ax-ctx-empty">${t('ax5.ctx.none')}</p>`}</div>
      <div class="ax-ctx-sec"><p>${t('ax.sources')}</p>${srcItems.length ? srcItems.slice(0, 8).map((x, i) => html`<a class="ax-ctx-row" href="${safeSourceUrl(x.url)}" target="_blank" rel="noopener noreferrer nofollow"><b>${i + 1}</b><span>${x.title}</span></a>`) : html`<p class="ax-ctx-empty">${t('ax5.ctx.none')}</p>`}</div>
      <div class="ax-ctx-sec"><p>${t('ax5.ctx.tasks')}</p>${taskMsgs.length ? taskMsgs.map((m2) => html`<button type="button" class="ax-ctx-row" data-ctx-task="${m2.task_id}">${specIcon('general')}<span>${(m2.content || t('ax5.sp.general')).slice(0, 60)}</span></button>`) : html`<p class="ax-ctx-empty">${t('ax5.ctx.none')}</p>`}</div>
    `);
    $$('[data-ctx-task]', ctxbody).forEach((b) => b.addEventListener('click', () => {
      const node = body.querySelector(`[data-task-mount="${b.dataset.ctxTask}"]`); node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  }
  $('[data-ctx-toggle]', el).addEventListener('click', () => { ctxOverride = !root.classList.contains('has-ctx'); paintCtx(); });
  $('[data-ctx-close]', el).addEventListener('click', () => { ctxOverride = false; paintCtx(); });
  let catalogReady = false; const cachedOk = () => catalogReady;
  const paintRouteChip = () => paintPickers();
  supabase.from('ai_user_settings').select('routing,allow_fallback,reasoning').eq('user_id', uidMe).maybeSingle()
    .then(({ data }) => { if (data) { aiRouting = data; if (data.reasoning && !localStorage.getItem('af.ai.lvl.' + uidMe)) level = data.reasoning; } paintPickers(); }, () => paintPickers());
  loadModels().then(() => { catalogReady = true; paintPickers(); });
  const onLocalAi = () => paintPickers();
  window.addEventListener('af:local-ai', onLocalAi);
  cleanups.push(() => window.removeEventListener('af:local-ai', onLocalAi));
  paintPickers();
  async function setSelection(sel) {
    selection = sel; rememberSelection(sel); paintPickers();
    if (conversationId && !ephemeral) {
      const { error } = await supabase.from('ai_conversations').update({ model_pref: sel.source === 'auto' || sel.source === 'local' ? (sel.source === 'local' ? sel : null) : sel }).eq('id', conversationId);
      if (error && !/model_pref/.test(error.message || '')) toast(t('ax4.saveError'), 'err');
    }
  }
  $('[data-model]', el).addEventListener('click', (e) => { e.stopPropagation(); openModelPicker(e.currentTarget, { current: selection, onPick: setSelection, imageOnly: specialist === 'image' }); });
  $('[data-level]', el).addEventListener('click', (e) => {
    e.stopPropagation();
    openLevelPicker(e.currentTarget, { current: level, model: selection.source === 'auto' ? null : findModel(selection), onPick: (l) => {
      level = l; rememberLevel(l); paintPickers();
      if (conversationId && !ephemeral) supabase.from('ai_conversations').update({ reasoning: l }).eq('id', conversationId).then(() => {}, () => {});
    } });
  });
  // attachments: file picker, drag & drop, paste
  fileInput.addEventListener('change', () => { tray.addFiles(fileInput.files); fileInput.value = ''; });
  const drop = $('[data-drop]', el);
  drop.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); drop.classList.add('is-drop'); } });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-drop'));
  drop.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); drop.classList.remove('is-drop'); tray.addFiles(e.dataTransfer.files); } });
  ta.addEventListener('paste', (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); tray.addFiles(fs); } });
  stopBtn.addEventListener('click', () => {
    if (localAbort) localAbort.abort();
    stopped = { at: Date.now(), conv: conversationId };
    $('[data-typing]', body)?.remove(); $('[data-stream]', body)?.remove();
    toast(t('ax5.stopped'), 'info', 5000);
  });


  // ---------------------------------------------------------------- window "traffic lights"
  const onFullKey = (e) => { if (e.key === 'Escape' && document.body.classList.contains('ax-full') && menu.hidden && !document.querySelector('.af-modal')) setFull(false); };
  function setFull(on) {
    document.body.classList.toggle('ax-full', on);
    const g = $('[data-light="full"]', el);
    if (g) { g.setAttribute('aria-pressed', String(on)); g.title = t(on ? 'ax.lightExit' : 'ax.lightFull'); g.setAttribute('aria-label', g.title); }
    if (on) document.addEventListener('keydown', onFullKey); else document.removeEventListener('keydown', onFullKey);
  }
  cleanups.push(() => setFull(false));
  $$('[data-light]', el).forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.light;
    if (a === 'close') {
      setFull(false);
      const prev = sessionStorage.getItem('af.prevRoute');
      if (prev && /^#\/[\w\-/?=&%.]*$/.test(prev)) location.hash = prev; else navigate('/overview');
    }
    if (a === 'side') { if (isMobile()) root.classList.toggle('is-list'); else root.classList.toggle('is-side-hidden'); }
    if (a === 'full') setFull(!document.body.classList.contains('ax-full'));
  }));

  // ---------------------------------------------------------------- mode chip & "+" menu
  function paintMode() {
    const chip = $('[data-mode-chip]', el);
    if (specialist !== 'general') {
      chip.innerHTML = String(html`<span class="ax-chip ax-chip--sp">${specIcon(specialist)}${t('ax5.sp.' + specialist)}<button type="button" data-chip-x aria-label="${t('ax.resetMode')}">${raw(IC.x)}</button></span>`);
      $('[data-chip-x]', chip).addEventListener('click', () => setSpecialist('general'));
      ta.placeholder = t('ax5.ph.' + specialist); paintScope(); return;
    }
    if (mode === 'chat') chip.innerHTML = '';
    else {
      const label = mode === 'create' ? `${t('ax.create')} · ${t('ax.out.' + (outputType || 'other'))}` : t(mode === 'brief' ? 'ai.modeBrief' : 'ai.modeEstimate');
      chip.innerHTML = String(html`<span class="ax-chip">${label}<button type="button" data-chip-x aria-label="${t('ax.resetMode')}">${raw(IC.x)}</button></span>`);
      $('[data-chip-x]', chip).addEventListener('click', () => setMode('chat'));
    }
    ta.placeholder = mode === 'create' ? t('ax.ph.' + (outputType || 'other')) : mode === 'brief' ? t('ax.phBrief') : mode === 'estimate' ? t('ax.phEstimate') : t('ax.placeholder');
    paintScope();
  }
  function setMode(m, type = null) { mode = m; outputType = m === 'create' ? (OUTPUT_TYPES.includes(type) ? type : 'other') : null; paintMode(); paintEmpty(); ta.focus(); }
  function setSpecialist(id) {
    specialist = id; mode = 'chat'; outputType = null;
    if (id === 'image' && selection.source !== 'auto' && !findModel(selection)?.image_gen) { selection = { source: 'auto' }; }
    paintMode(); paintEmpty(); paintPickers(); ta.focus();
  }
  $('[data-plus]', el).addEventListener('click', (e) => {
    e.stopPropagation();
    openMenu(e.currentTarget, [
      { id: 'a', title: t('ax5.attachTitle'), items: [
        { label: t('ax5.upload'), hint: t('ax5.uploadHint'), onClick: () => fileInput.click() },
        { label: t('ax5.fromFiles'), hint: t('ax5.fromFilesHint'), onClick: async () => { const rows = await pickWorkspaceFiles(); if (rows.length) tray.addExisting(rows); } },
        { label: t('ax5.analyze'), hint: t('ax5.analyzeHint'), active: specialist === 'general' && tray.count() > 0, onClick: () => { setSpecialist('general'); if (!tray.count()) fileInput.click(); if (!ta.value) { ta.value = t('ax5.analyzePrompt'); autosize(); } } },
      ] },
      { id: 's', title: t('ax5.createTitle'), items: ['presentation', 'document', 'spreadsheet', 'website', 'image', 'research', 'coding'].map((sp) => ({
        label: t('ax5.sp.' + sp), hint: t('ax5.spHint.' + sp), active: specialist === sp, onClick: () => setSpecialist(sp) })) },
      { id: 'm', title: t('ax.modes'), items: [
        { label: t('ai.modeChat'), hint: t('ax.modeChatHint'), active: mode === 'chat' && specialist === 'general', onClick: () => { specialist = 'general'; setMode('chat'); } },
        { label: t('ai.modeBrief'), hint: t('ax.modeAfHint'), active: mode === 'brief', onClick: () => { specialist = 'general'; setMode('brief'); } },
        { label: t('ai.modeEstimate'), hint: t('ax.modeAfHint'), active: mode === 'estimate', onClick: () => { specialist = 'general'; setMode('estimate'); } },
      ] },
      { id: 'c', title: t('ax5.textsTitle'), items: OUTPUT_TYPES.map((o) => ({ label: t('ax.out.' + o), hint: t('ax.outHint.' + o), active: mode === 'create' && outputType === o, onClick: () => { specialist = 'general'; setMode('create', o); } })) },
    ]);
  });

  // ---------------------------------------------------------------- chat menu (⋯)
  $('[data-chat-menu]', el).addEventListener('click', (e) => {
    e.stopPropagation();
    const items = [{ label: t('ax.aiSettings'), onClick: () => openSettingsCenter({ category: 'ai' }) }];
    if (conversationId && !ephemeral) {
      items.unshift({ label: t('ai.handoff'), hint: t('ax.handoffHint'), onClick: handoff });
      items.push({ label: t('ai.deleteChat'), danger: true, onClick: () => removeConversation(conversationId) });
    }
    openMenu(e.currentTarget, [{ id: 'x', items }]);
  });

  // ---------------------------------------------------------------- history list
  async function loadList() {
    let r = await supabase.from('ai_conversations').select('id,title,updated_at,scope').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(100);
    if (r.error && /scope/.test(r.error.message || '')) { scopeColumn = false; r = await supabase.from('ai_conversations').select('id,title,updated_at').eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(100); }
    conversations = (r.data || []).map((c) => ({ ...c, scope: SCOPES.includes(c.scope) ? c.scope : 'af_studio' }));
    if (conversationId) { const c = conversations.find((x) => x.id === conversationId); if (c) { scope = c.scope; paintScope(); } }
    paintList();
  }
  function paintList() {
    const list = $('[data-list]', el); if (!list) return;
    const shown = filterConversations(conversations, search);
    if (!conversations.length) { list.innerHTML = String(html`<p class="ax-list__empty">${t('ax.noChats')}</p>`); return; }
    if (!shown.length) { list.innerHTML = String(html`<p class="ax-list__empty">${t('ax.noFound')}</p>`); return; }
    list.innerHTML = String(html`${groupByDate(shown).map((g) => html`<div class="ax-group"><p>${t('ax.when.' + g.key)}</p>${g.items.map((c) => html`
      <div class="ax-item ${c.id === conversationId ? 'is-on' : ''}">
        <a href="#/ai/${c.id}" data-cid="${c.id}"><span>${c.title}</span>${c.scope === 'af_studio' ? html`<em>AF</em>` : ''}</a>
        <button type="button" class="ax-ib" data-cmenu="${c.id}" aria-label="${t('ax.chatActions')}" aria-haspopup="menu">${raw(IC.dots)}</button>
      </div>`)}</div>`)}`);
    $$('[data-cid]', list).forEach((a) => a.addEventListener('click', () => root.classList.remove('is-list')));
    $$('[data-cmenu]', list).forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); const c = conversations.find((x) => x.id === b.dataset.cmenu); if (!c) return;
      const other = c.scope === 'af_studio' ? 'general' : 'af_studio';
      openMenu(b, [{ id: 'k', items: [
        { label: t('ai.rename'), onClick: () => renameConversation(c) },
        { label: t('ax.moveTo', { scope: t('ax.scope.' + other) }), onClick: async () => {
          if (c.id === conversationId) return setScope(other);
          if (!scopeColumn) return toast(t('ax.scopeNeedsMigration'), 'err', 7000);
          const { error } = await supabase.from('ai_conversations').update({ scope: other }).eq('id', c.id);
          if (error) return toast(t('errors.generic'), 'err');
          c.scope = other; paintList(); toast(t('ax.scopeSaved', { scope: t('ax.scope.' + other) }), 'ok', 2200);
        } },
        { label: t('common.delete'), danger: true, onClick: () => removeConversation(c.id) },
      ] }]);
    }));
  }
  $('[data-search]', el).addEventListener('input', (e) => { search = e.target.value; paintList(); });
  async function renameConversation(c) {
    const v = await promptDialog(t('ai.rename'), { value: c.title, maxLength: 120 });
    if (!v || v === c.title) return;
    const { error } = await supabase.from('ai_conversations').update({ title: v.slice(0, 120) }).eq('id', c.id);
    if (error) return toast(t('errors.generic'), 'err');
    c.title = v.slice(0, 120); paintList();
  }
  async function removeConversation(id) {
    if (!(await confirmDialog(t('ai.deleteChat'), t('ai.deleteConfirm'), { danger: true, okLabel: t('common.delete') }))) return;
    const { error } = await supabase.from('ai_conversations').delete().eq('id', id);
    if (error) return toast(t('errors.generic'), 'err');
    conversations = conversations.filter((x) => x.id !== id);
    if (id === conversationId) navigate('/ai'); else paintList();
  }

  // ---------------------------------------------------------------- messages
  const examples = () => (effectiveScope(mode, scope) === 'af_studio' ? ['ex.af1', 'ex.af2', 'ex.af3'] : mode === 'create' ? ['ex.c1', 'ex.c2', 'ex.c3'] : ['ex.g1', 'ex.g2', 'ex.g3']);
  function paintEmpty() {
    if (messages.length) return;
    body.innerHTML = String(html`<div class="ax-empty">
      <h2>${t('ax.emptyTitle')}</h2><p>${t('ax.emptySub')}</p>
      <div class="ax-examples">${examples().map((k) => html`<button type="button" data-ex="${k}">${t('ax.' + k)}</button>`)}</div></div>`);
    $$('[data-ex]', body).forEach((b) => b.addEventListener('click', () => { ta.value = b.textContent; autosize(); ta.focus(); }));
  }
  const lastAssistant = () => { for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'assistant') return i; return -1; };
  function msgHtml(m, i) {
    if (m.role === 'user') return html`<div class="ax-msg ax-msg--user">${(m.attachments || []).length ? html`<div class="ax-atts">${m.attachments.map((x) => html`<a class="at at--ready" href="#/files" title="${x.name}"><span class="at__ext">${String(x.ext || '').toUpperCase().slice(0, 4)}</span><span class="at__name">${x.name}</span></a>`)}</div>` : ''}<div class="ax-bubble">${m.content}</div></div>`;
    if (m.task_id) return html`<article class="ax-msg ax-msg--ai ax-msg--task" data-i="${i}"><div data-task-mount="${m.task_id}"><div class="af-skel af-skel-row"></div></div></article>`;
    const r = renderAnswer(m.content, { t }); m._blocks = r.blocks;
    const isLast = i === lastAssistant();
    const af = effectiveScope(mode, scope) === 'af_studio';
    return html`<article class="ax-msg ax-msg--ai" data-i="${i}">
      <div class="ax-answer af-md">${r.html}</div>
      ${routeLabel(m)}
      ${m.truncated ? html`<p class="ax-note">${t('ax.truncated')}</p>` : ''}
      ${m.unsaved ? html`<p class="ax-note ax-note--warn">${t('ax.notSavedNote')}</p>` : ''}
      ${sourcesHtml(m.sources)}
      <div class="ax-tools">
        <button type="button" data-act="copy">${icon('copy')}<span>${t('common.copy')}</span></button>
        ${m.id ? html`<button type="button" data-act="save" class="${m.saved ? 'is-on' : ''}">${icon('check')}<span>${t(m.saved ? 'ai.savedResult' : 'ai.saveResult')}</span></button>` : ''}
        <button type="button" data-act="download" aria-haspopup="menu">${raw(IC.dl)}<span>${t('common.download')}</span></button>
        ${isLast ? html`<button type="button" data-act="retry">${raw(IC.retry)}<span>${t('ax.regenerate')}</span></button>` : ''}
        <button type="button" data-act="improve">${raw(IC.wand)}<span>${t('ax.improve')}</span></button>
        ${isLast ? html`<button type="button" data-act="continue">${raw(IC.next)}<span>${t('ax.continue')}</span></button>` : ''}
        ${af ? html`<button type="button" data-act="builder">${icon('builder')}<span>${t('ai.toBuilder')}</span></button>` : ''}
      </div></article>`;
  }
  function routeLabel(m) {
    const provider = m.route?.provider || m.provider; const model = m.route?.model || m.model;
    if (!provider) return '';
    const name = providerName(provider);
    const where = provider === 'ollama_local' ? t('ax4.onDevice') : m.route?.source === 'byok' ? t('ax4.ownKey') : '';
    const rs = m.route?.reasoning; const lv = rs?.level || m.reasoning;
    const lvTxt = lv ? (rs && (rs.dropped || rs.note === 'no_reasoning_control') ? t('ax5.lvlNotApplied', { l: t('ax5.lvl.' + lv) }) : t('ax5.lvl.' + lv) + (rs?.applied && rs.applied !== 'default' ? ` (${rs.applied})` : '')) : '';
    const webTxt = m.web?.used ? t('ax5.webVia', { e: m.web.engine === 'gemini_native' ? 'Google' : m.web.engine || 'web' }) : m.web?.requested && m.web?.notice ? t('ax5.webFailed') : '';
    return html`<p class="ax-route" title="${t('ax4.routeTitle')}">${raw(IC.chip)}<span>${name}${model ? ' · ' + model : ''}${where ? ' · ' + where : ''}${m.route?.manual ? ' · ' + t('ax5.manual') : ''}${m.route?.fallback_from ? ' · ' + t('ax4.insteadOf', { p: m.route.fallback_from }) : ''}${lvTxt ? ' · ' + lvTxt : ''}${webTxt ? ' · ' + webTxt : ''}</span></p>`;
  }
  function sourcesHtml(src) {
    const items = (src?.items || []).map((x) => ({ title: String(x?.title || '').slice(0, 120), url: safeSourceUrl(x?.url), date: x?.date ? String(x.date).slice(0, 10) : '' })).filter((x) => x.url);
    const queries = (src?.queries || []).map((q) => String(q).slice(0, 160)).filter(Boolean).slice(0, 5);
    if (!items.length && !queries.length) return '';
    return html`<div class="ax-sources">
      ${items.length ? html`<p>${raw(IC.globe)}<span>${t('ax.sources')}</span></p><div class="ax-src">${items.map((x, i) => html`<a href="${x.url}" target="_blank" rel="noopener noreferrer nofollow" title="${x.title}${x.date ? ' · ' + x.date : ''}"><b>${i + 1}</b><span>${x.title}</span><small>${(() => { try { return new URL(x.url).hostname.replace(/^www\./, ''); } catch (_) { return ''; } })()}</small></a>`)}</div>` : ''}
      ${queries.length ? html`<div class="ax-queries"><small>${t('ax.searchedFor')}</small>${queries.map((q) => html`<a href="https://www.google.com/search?q=${encodeURIComponent(q)}" target="_blank" rel="noopener noreferrer nofollow">${q}</a>`)}</div>` : ''}
    </div>`;
  }
  // Keep the latest message pinned while the user is reading the bottom (chat behavior); but if they scrolled
  // up to an older message, re-rendering (e.g. a live task card ticking) must not yank them back down.
  const nearBottom = () => body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  function paint() {
    const stick = nearBottom();
    const prevTop = body.scrollTop; const prevHeight = body.scrollHeight;
    taskUnmounts.forEach((u) => u()); taskUnmounts.clear();
    if (!messages.length) { paintCtx(); return paintEmpty(); }
    body.innerHTML = String(html`${messages.map((m, i) => msgHtml(m, i))}`);
    bindTools(body);
    $$('[data-task-mount]', body).forEach((n) => taskUnmounts.set(n.dataset.taskMount, mountTask(n, n.dataset.taskMount, { onContinue: continueSite })));
    if (stick) body.scrollTop = body.scrollHeight; else body.scrollTop = prevTop + (body.scrollHeight - prevHeight);
    paintCtx();
  }
  cleanups.push(() => { taskUnmounts.forEach((u) => u()); taskUnmounts.clear(); });
  function continueSite(task) {
    setSpecialist('website');
    const spec = task.result?.spec;
    ta.value = t('ax5.continuePrefix', { name: spec?.name || task.title }) + ' ';
    continuation = spec ? { name: spec.name, files: spec.files.map((f) => ({ path: f.path, content: f.content.slice(0, 60000) })) } : null;
    autosize(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  let continuation = null;
  function titleOf(m) { const firstUser = messages.find((x) => x.role === 'user'); return (firstUser?.content || m.content).split('\n')[0].slice(0, 40); }
  function bindTools(scopeEl) {
    $$('.ax-msg--ai', scopeEl).forEach((art) => {
      const i = +art.dataset.i; const m = messages[i];
      $$('[data-act]', art).forEach((b) => b.addEventListener('click', async (e) => {
        const a = b.dataset.act;
        if (a === 'copy') { try { await navigator.clipboard.writeText(m.content); toast(t('common.copied'), 'ok', 1500); } catch { toast(t('errors.generic'), 'err'); } }
        if (a === 'save') {
          const v = !m.saved;
          const { error } = await supabase.from('ai_messages').update({ saved: v }).eq('id', m.id);
          if (error) return toast(t('errors.generic'), 'err');
          m.saved = v; b.classList.toggle('is-on', v); b.querySelector('span').textContent = t(v ? 'ai.savedResult' : 'ai.saveResult');
        }
        if (a === 'download') {
          e.stopPropagation();
          openMenu(b, [{ id: 'd', title: t('ax.downloadAs'), items: [
            { label: t('ax.dlMd'), hint: '.md', onClick: () => downloadText(m.content.trim() + '\n', safeFileName(titleOf(m), 'md')) },
            { label: t('ax.dlTxt'), hint: '.txt', onClick: () => downloadText(toPlainText(m.content), safeFileName(titleOf(m), 'txt')) },
          ] }]);
        }
        if (a === 'retry') regenerate();
        if (a === 'improve') { ta.value = t('ax.improvePrefix'); autosize(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
        if (a === 'continue') { ta.value = t('ax.continuePrompt'); send(); }
        if (a === 'builder') {
          const d = (await getDraft().catch(() => null)) || {};
          d.styleNote = [d.styleNote, m.content].filter(Boolean).join('\n\n').slice(0, 6000); d.aiSpec = m.content.slice(0, 8000);
          await saveDraft(d).catch(() => {}); navigate('/builder');
        }
      }));
      $$('[data-code-copy]', art).forEach((b) => b.addEventListener('click', async () => {
        const blk = m._blocks?.[+b.dataset.codeCopy]; if (!blk) return;
        try { await navigator.clipboard.writeText(blk.code); b.textContent = t('common.copied'); setTimeout(() => { b.textContent = t('ax.copyCode'); }, 1400); } catch { toast(t('errors.generic'), 'err'); }
      }));
      $$('[data-code-dl]', art).forEach((b) => b.addEventListener('click', () => {
        const blk = m._blocks?.[+b.dataset.codeDl]; if (!blk) return;
        const ext = extFor(blk.lang);
        downloadText(blk.code.replace(/\s+$/, '') + '\n', safeFileName(ext === 'html' ? 'component' : titleOf(m), ext));
      }));
    });
  }

  async function loadConversation() {
    if (!conversationId) { messages = []; paint(); return; }
    body.innerHTML = '<div class="ax-loading"><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div></div>';
    let { data, error } = await supabase.from('ai_messages').select('id,role,content,saved,created_at,sources,provider,model,attachments,task_id,reasoning').eq('conversation_id', conversationId).order('id');
    if (error && /attachments|task_id|reasoning/.test(error.message || '')) ({ data, error } = await supabase.from('ai_messages').select('id,role,content,saved,created_at,sources,provider,model').eq('conversation_id', conversationId).order('id'));
    if (error && /provider|model/.test(error.message || '')) ({ data, error } = await supabase.from('ai_messages').select('id,role,content,saved,created_at,sources').eq('conversation_id', conversationId).order('id'));
    if (error && /sources/.test(error.message || '')) ({ data, error } = await supabase.from('ai_messages').select('id,role,content,saved,created_at').eq('conversation_id', conversationId).order('id'));
    if (error || !data) { body.innerHTML = String(html`<div class="ax-empty"><h2>${t('errors.not_found')}</h2><p><a class="af-link" href="#/ai">${t('ax.newChat')}</a></p></div>`); return; }
    messages = data; paint();
    // the model and the reasoning level chosen for this conversation stay selected
    const { data: c } = await supabase.from('ai_conversations').select('model_pref,reasoning').eq('id', conversationId).maybeSingle().then((r) => r, () => ({ data: null }));
    if (c) { selection = c.model_pref?.source ? c.model_pref : { source: 'auto' }; if (LEVELS.includes(c.reasoning)) level = c.reasoning; paintPickers(); }
  }

  // ---------------------------------------------------------------- quota gate (server numbers only)
  function applyGate(u) {
    blocked = null; let msg = ''; let kind = 'info';
    if (u) {
      if (u.enabled === false) { blocked = 'disabled'; msg = t('errors.ai_disabled'); kind = 'err'; }
      else if (!u.daily.unlimited && u.daily.remaining === 0) { blocked = 'daily'; kind = 'err'; msg = t('usage.gateDaily', { time: u.daily.reset_in != null ? fmtDuration(u.daily.reset_in, getLang()) : '—' }); }
      else if (u.minute && u.minute.remaining === 0 && u.minute.retry_after > 0) { blocked = 'minute'; kind = 'warn'; msg = t('usage.gateMinute', { time: fmtDuration(u.minute.retry_after, getLang()) }); }
      else if (!u.daily.unlimited && u.daily.remaining != null && (u.daily.percent_left ?? 100) <= 10) { kind = 'warn'; msg = t('usage.gateLowPct', { p: String(u.daily.percent_left).replace('.', getLang() === 'ru' ? ',' : '.') + '%' }); }
    }
    gate.hidden = !msg; gate.className = `ax-gate ax-gate--${kind}`; gate.textContent = msg;
    sendBtn.disabled = busy || !!blocked; sendBtn.title = blocked ? msg : '';
  }
  const usageEl = $('[data-usage]', el);
  cleanups.push(mountUsage(usageEl, { variant: 'compact', extended: () => getPreferences().ai.extended_stats !== false, pollMs: 45000, maxAge: 0, onState: (u) => { applyGate(u); const w = u?.web_search !== false; if (u && w !== webAdmin) { webAdmin = w; paintWeb(); } } }));
  const openUsage = () => openSettingsCenter({ category: 'ai', focus: 'ai.usage_daily' });
  usageEl.addEventListener('click', (e) => { if (!e.target.closest('[data-um-retry]')) openUsage(); });
  usageEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openUsage(); } });
  $('[data-ai-prefs]', el)?.addEventListener('click', () => openSettingsCenter({ category: 'ai', focus: 'ai.save_history' }));

  // ---------------------------------------------------------------- send / regenerate
  const typing = () => {
    const searching = web && webAdmin && effectiveScope(mode, scope) === 'general';
    body.insertAdjacentHTML('beforeend', `<div class="ax-msg ax-msg--ai" data-typing><div class="ax-typing" aria-label="${t('ai.thinking')}"><i></i><i></i><i></i>${searching ? `<span>${t('ax.thinkingWeb')}</span>` : ''}</div></div>`);
  };
  let lastFailed = null; // Phase 1A: {q, conv, id} of a request whose outcome is unknown (network error)
  async function send({ regen = false } = {}) {
    const q = ta.value.trim();
    if (!q || busy || blocked) return;
    if (tray.busy()) { toast(t('ax5.waitUpload'), 'info'); return; }
    const requestId = requestIdFor(lastFailed, q, ephemeral ? null : conversationId, uid);
    const atts = tray.payload(); const attMeta = tray.meta();
    // Honest routing: a plain-chat ask for a specific file format gets the real file-generation pipeline, not a
    // text answer dressed up as one — the composer chip updates so the user sees what is actually running.
    if (!regen && specialist === 'general' && !AF_ONLY.includes(mode)) {
      const want = detectFileIntent(q);
      if (want && TASK_SPECIALISTS.includes(want) && want !== specialist) { setSpecialist(want); toast(t('ax5.autoSpecialist', { s: t('ax5.sp.' + want) }), 'info', 4000); }
    }
    const sp = specialist; const isTask = TASK_SPECIALISTS.includes(sp);
    busy = true; sendBtn.disabled = true; stopBtn.hidden = false; sendBtn.hidden = true; stopped = null;
    const startedConv = conversationId;
    const snapshot = messages.slice();
    if (!messages.length) body.innerHTML = '';
    messages.push({ role: 'user', content: q, attachments: attMeta });
    if (regen) paint(); else body.insertAdjacentHTML('beforeend', String(msgHtml(messages[messages.length - 1], messages.length - 1)));
    typing(); body.scrollTop = body.scrollHeight;
    ta.value = ''; autosize();
    const usedMode = mode; const usedType = outputType;
    try {
      const payload = { message: q, mode: usedMode, lang: getLang(), scope, reasoning: level, specialist: sp };
      if (usedMode === 'create') payload.output_type = usedType || 'other';
      payload.web = web && webAdmin;
      if (atts.length) payload.attachments = atts;
      if (selection.source === 'platform' || selection.source === 'byok') payload.selection = { source: selection.source, provider: selection.provider, model: selection.model };
      else payload.selection = null;
      if (sp === 'website' && continuation) payload.context = { existing_project: continuation };
      if (!ephemeral && conversationId) payload.conversation_id = conversationId;
      if (regen && !ephemeral && conversationId) payload.regenerate = true;
      if (ephemeral) payload.history = messages.slice(0, -1).slice(-12).filter((m) => !m.task_id).map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) }));
      payload.request_id = requestId;
      // Phase 4.1/4.2: a model chosen by hand is used as is; otherwise the local model or the AF STUDIO router
      const loc = getLocal(uidMe);
      let target;
      if (selection.source === 'local') {
        const lm = loc.models.find((m) => m.name === selection.model);
        if (!loc.enabled || !loc.connected || !lm) throw Object.assign(new Error('local'), { code: 'local_offline' });
        if (tray.images() && !lm.vision) throw Object.assign(new Error('local'), { code: 'local_no_vision' });
        if (sp === 'image') throw Object.assign(new Error('local'), { code: 'local_no_image' });
        target = { target: 'local', model: lm.name };
      } else if (selection.source !== 'auto') target = { target: 'server' };
      else {
        const tier = classify({ mode: usedMode, outputType: usedType, message: q, historyChars: snapshot.reduce((n, m) => n + String(m.content || '').length, 0), web: payload.web, images: tray.images() });
        target = chooseTarget({ routing: aiRouting.routing, localReady: isReady(loc), tier, web: false, mode: usedMode, images: tray.images() });
        if (sp === 'image' && target.target === 'local') target = { target: 'server' };
        if (target.target === 'none') throw Object.assign(new Error(target.reason), { code: target.reason });
      }
      let res;
      if (isTask && target.target !== 'local') {
        res = await callFunction('ai-chat', { ...payload, action: 'task_start' });
      } else if (target.target === 'local') {
        const model = target.model || loc.model;
        try { res = await runLocal({ ...payload, task: isTask }, { ...loc, model }); }
        catch (le) {
          if (!String(le.code || '').startsWith('local_') || selection.source === 'local' || aiRouting.routing !== 'auto' || !aiRouting.allow_fallback || le.code === 'local_aborted') throw le;
          $('[data-stream]', body)?.remove(); typing();
          toast(t('ax4.localFallback') + ' [' + t('ax4.err.' + le.code) + ']', 'info', 7000);
          res = await callFunction('ai-chat', isTask ? { ...payload, action: 'task_start' } : payload);
        }
      } else res = await callFunction('ai-chat', payload);
      lastFailed = null; tray.clear(); if (sp === 'website') continuation = null;
      if (stopped && res.conversation_id) { conversationId = res.conversation_id; if (!startedConv) history.replaceState(null, '', '#/ai/' + conversationId); await loadConversation(); loadList(); return; }
      if (res.task_id) {
        if (res.quota) setUsage(res.quota); else fetchUsage();
        if (res.conversation_id) {
          const isNew = !conversationId; conversationId = res.conversation_id;
          if (isNew) history.replaceState(null, '', '#/ai/' + conversationId);
          if (selection.source !== 'auto') supabase.from('ai_conversations').update({ model_pref: selection, reasoning: level }).eq('id', conversationId).then(() => {}, () => {});
          await loadConversation(); loadList();
        } else { messages = [...messages, { role: 'assistant', content: '', task_id: res.task_id }]; paint(); }
        return;
      }
      if (res.route?.downgraded) toast(t('ax4.downgraded'), 'info', 8000);
      if (res.route?.fallback_from) toast(t('ax4.fallbackUsed', { from: res.route.fallback_from, to: res.route.provider }), 'info', 7000);
      if (res.route?.reasoning?.dropped) toast(t('ax5.lvlDropped'), 'info', 6000);
      const status = saveStatus(res);
      if (res.quota) setUsage(res.quota); else fetchUsage();
      const srcMeta = res.web && (res.web.sources?.length || res.web.queries?.length) ? { items: res.web.sources || [], queries: res.web.queries || [] } : null;
      if (payload.web && res.web?.requested && !res.web.used) {
        toast(t(res.web.notice === 'search_quota' ? 'ax.webQuota' : 'ax5.webFailedLong') + (res.web.detail ? ` [${res.web.detail}]` : ''), 'info', 9000);
      }
      const extra = { truncated: res.truncated, sources: srcMeta, route: res.route, web: res.web };
      if (status === 'not_saved') {
        // the answer is shown, but honestly marked: it is NOT in the history
        if (res.conversation_id && !conversationId) { conversationId = res.conversation_id; history.replaceState(null, '', '#/ai/' + conversationId); }
        messages = [...messages, { role: 'assistant', content: res.reply, unsaved: true, ...extra }];
        messages[messages.length - 2].unsaved = true;
        paint(); toast(t('ax.notSaved'), 'err', 12000);
      } else if (res.ephemeral || !res.conversation_id) {
        messages = [...messages, { role: 'assistant', content: res.reply, ...extra }];
        paint();
      } else {
        if (status === 'kept_old') toast(t('ax.keptOld'), 'info', 9000);
        const isNew = !conversationId;
        conversationId = res.conversation_id;
        if (isNew) history.replaceState(null, '', '#/ai/' + conversationId);
        let { data, error: lErr } = await supabase.from('ai_messages').select('id,role,content,saved,provider,model,attachments,task_id,reasoning').eq('conversation_id', conversationId).order('id');
        if (lErr) ({ data } = await supabase.from('ai_messages').select('id,role,content,saved').eq('conversation_id', conversationId).order('id'));
        messages = data && data.length ? data : [...messages, { role: 'assistant', content: res.reply }];
        if (messages.length) { const last = messages[messages.length - 1]; Object.assign(last, extra); if (!srcMeta) delete last.sources; }
        paint(); loadList();
      }
    } catch (e) {
      const code = e.code || 'generic';
      $('[data-typing]', body)?.remove();
      if (stopped && code === 'local_aborted') { messages = snapshot; ta.value = q; autosize(); paint(); return; }
      lastFailed = UNCERTAIN_ERRORS.includes(code) ? { q, conv: ephemeral ? null : conversationId, id: requestId } : null;
      if (code === 'duplicate_request') {
        // the first attempt reached the server: show what is actually stored instead of answering twice
        lastFailed = null; ta.value = ''; autosize();
        toast(t('ax.duplicate'), 'info', 7000);
        if (conversationId) await loadConversation();
        else { await loadList(); if (conversations[0]) navigate('/ai/' + conversations[0].id); else { messages = snapshot; paint(); } }
        return;
      }
      messages = snapshot;
      if (regen && conversationId && !ephemeral) loadConversation(); // the previous answer is still on the server

      $('[data-stream]', body)?.remove();
      if (code === 'model_unavailable') { showModelProblem(e.details || {}); ta.value = q; autosize(); paint(); return; }
      const known = ['ai_disabled', 'ai_not_configured', 'daily_limit', 'rate_limited', 'provider_busy', 'provider_quota', 'provider_error', 'provider_timeout', 'too_long', 'network', 'server_config', 'bad_output_type', 'bad_scope', 'bad_mode'];
      const AX4 = ['no_provider', 'no_vision_provider', 'no_credits', 'budget_exhausted', 'no_price', 'provider_auth', 'provider_model', 'provider_context', 'provider_network',
        'local_offline', 'local_no_vision', 'local_unreachable', 'local_timeout', 'local_aborted', 'local_bad_url', 'local_no_model', 'local_model_missing', 'local_model_error', 'local_http', 'local_empty'];
      const AX5 = ['no_image_provider', 'local_no_image', 'specialist_disabled', 'invalid_output', 'no_image_returned'];
      const key = AX5.includes(code) ? 'ax5.err.' + code : AX4.includes(code) ? 'ax4.err.' + code : known.includes(code) ? (code.startsWith('bad_') ? 'ax.err.' + code : 'errors.' + code) : 'errors.generic';
      const alt = e.details?.alternatives && ['no_provider', 'daily_limit', 'no_vision_provider', 'provider_quota', 'no_credits', 'budget_exhausted'].includes(code) ? ' ' + t('ax4.alternatives') : '';
      const tech = key === 'errors.generic' || key === 'errors.server_config' || ((code === 'provider_busy' || code === 'provider_error' || code === 'provider_quota' || code === 'invalid_output') && e.detail) ? ` [${e.status || ''} ${code}${e.detail ? ': ' + e.detail : ''}]` : '';
      if (e.details?.quota) setUsage(e.details.quota); else if (['daily_limit', 'rate_limited', 'ai_disabled'].includes(code)) fetchUsage();
      toast(t(key, { limit: e.details?.limit || '' }) + tech + alt + (e.details?.refunded ? ' ' + t('usage.refunded') : '') + (lastFailed ? ' ' + t('ax.networkRetry') : ''), 'err', code === 'rate_limited' ? 5000 : 12000);
      ta.value = q; autosize(); paint(); // the question is never lost
    } finally { busy = false; localAbort = null; stopBtn.hidden = true; sendBtn.hidden = false; sendBtn.disabled = !!blocked; ta.focus(); }
  }
  /** The chosen model cannot answer: say why and offer eligible alternatives (never replaced silently). */
  function showModelProblem(d) {
    const reason = d.reason || 'model_unavailable';
    gate.hidden = false; gate.className = 'ax-gate ax-gate--warn';
    gate.innerHTML = String(html`<span>${t('ax5.modelProblem', { m: selectionLabel(selection) })} ${t('ax5.why.' + reason) === 'ax5.why.' + reason ? t('ax5.why.model_unavailable') : t('ax5.why.' + reason)}</span>
      <span class="ax-alts">${(d.alternatives || []).slice(0, 4).map((x, i) => html`<button type="button" class="af-chip" data-alt="${i}">${String(x.model).replace(/^[^/]+\//, '')} · ${providerName(x.provider)}</button>`)}
      <button type="button" class="af-chip" data-alt="auto">${t('ax5.auto')}</button></span>`);
    $$('[data-alt]', gate).forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.alt; setSelection(v === 'auto' ? { source: 'auto' } : { source: d.alternatives[+v].source, provider: d.alternatives[+v].provider, model: d.alternatives[+v].model });
      gate.hidden = true; ta.focus();
    }));
  }
  /** Local model: the server prepares instructions + history + context (+ free web search), the browser streams from Ollama, the server stores it. */
  async function runLocal(payload, loc) {
    const prep = await callFunction('ai-chat', { ...payload, action: 'prepare' });
    $('[data-typing]', body)?.remove();
    const webTxt = prep.web?.used ? ' · ' + t('ax5.webVia', { e: (prep.web.engines || []).join(', ') || 'web' }) : '';
    body.insertAdjacentHTML('beforeend', String(html`<article class="ax-msg ax-msg--ai" data-stream><div class="ax-answer af-md"><div class="ax-typing"><i></i><i></i><i></i></div></div>
      <p class="ax-route">${raw(IC.chip)}<span>Ollama · ${loc.model} · ${t('ax4.onDevice')}${webTxt}</span></p></article>`));
    if (payload.web && prep.web && !prep.web.used && prep.web.notice) toast(t('ax5.webFailedLong') + (prep.web.errors?.length ? ` [${prep.web.errors.join('; ')}]` : ''), 'info', 8000);
    const box = $('[data-stream] .ax-answer', body);
    localAbort = new AbortController();
    const out = await localChat({ url: loc.url, model: loc.model, messages: prep.messages, temperature: prep.temperature, maxTokens: prep.max_tokens, timeoutSec: payload.task ? Math.max(loc.timeout, 600) : loc.timeout, signal: localAbort.signal, level: payload.reasoning,
      onToken: (txt) => { if (box && txt) { box.innerHTML = payload.task ? String(html`<p class="ax-note">${t('ax5.localTaskStreaming', { n: txt.length })}</p>`) : String(renderAnswer(txt, { t }).html); body.scrollTop = body.scrollHeight; } } });
    const route = { source: 'local', provider: 'ollama_local', model: loc.model, reasoning: { level: payload.reasoning, applied: 'default', note: null } };
    const sources = prep.web?.sources || [];
    const web = { requested: !!payload.web, used: !!prep.web?.used, engine: (prep.web?.engines || []).join(', '), sources, queries: prep.web?.queries || [] };
    try {
      const res = await callFunction('ai-chat', { ...payload, action: 'store_local', reply: out.text, model: loc.model, tokens_in: out.tokensIn, tokens_out: out.tokensOut, sources });
      return { ...res, truncated: res.truncated || out.truncated, route, web: res.web?.used ? res.web : web };
    } catch (e) {
      if (payload.task) throw e;
      // the answer exists — it is shown, honestly marked as not saved
      return { reply: out.text, truncated: out.truncated, saved: false, save_error: 'messages_insert_failed', conversation_id: null, ephemeral: false, route, web };
    } finally { $('[data-stream]', body)?.remove(); }
  }
  function regenerate() {
    const ai = lastAssistant(); if (ai < 1 || busy) return;
    const q = messages[ai - 1]?.role === 'user' ? messages[ai - 1].content : null; if (!q) return;
    messages = messages.slice(0, ai - 1);
    ta.value = q; send({ regen: true });
  }
  async function handoff() {
    if (!conversationId || !(await confirmDialog(t('ai.handoff'), t('ai.handoffConfirm')))) return;
    try {
      const r = await callFunction('ai-chat', { action: 'handoff', conversation_id: conversationId, lang: getLang() });
      toast(t(r.duplicate ? 'ax.handoffAlready' : 'ai.handoffDone'), r.duplicate ? 'info' : 'ok', 6000);
      navigate('/messages/' + r.thread_id);
    } catch (err) {
      if (err.code === 'handoff_limited') {
        const after = err.details?.retry_after ? fmtDuration(err.details.retry_after, getLang()) : '—';
        toast(t('ax.handoffLimited', { time: after }), 'err', 9000);
      } else toast(t(['network', 'not_found'].includes(err.code) ? 'errors.' + err.code : 'errors.generic'), 'err');
    }
  }

  const autosize = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 220) + 'px'; };
  ta.addEventListener('input', autosize);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
  $('[data-new]', el).addEventListener('click', () => { root.classList.remove('is-list'); navigate('/ai'); });
  $('[data-toggle-list]', el).addEventListener('click', () => root.classList.toggle('is-list'));
  const onCleared = () => { conversations = []; paintList(); };
  window.addEventListener('af:ai-history-cleared', onCleared);
  cleanups.push(() => window.removeEventListener('af:ai-history-cleared', onCleared));

  paintMode();
  // 2A: a request prepared on Overview / «Создать» (one-shot; only for a new chat)
  const launch = conversationId ? null : takeAiLaunch();
  if (launch?.mode === 'create') setMode('create', launch.type);
  if (launch?.text) { ta.value = launch.text; autosize(); }
  await Promise.all([loadList(), loadConversation()]);
  if (!isMobile()) ta.focus({ preventScroll: true });
  if (launch?.text) ta.setSelectionRange(ta.value.length, ta.value.length);
  if (launch?.send && ta.value.trim()) send();
  if (!reducedMotion()) root.classList.add('is-ready');
  return () => cleanups.forEach((fn) => { try { fn(); } catch (_) { /* noop */ } });
}
