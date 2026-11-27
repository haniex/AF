// =====================================================================
// AF STUDIO 2A — Задачи (#/tasks)
// 1) Actions that really wait for the user, derived from live data:
//    client — renders to approve, studio replies, comments (state-checked), unfinished request draft;
//    admin  — new requests and threads waiting for the studio's reply (open in AF Admin).
// 2) «Мои задачи» — the user's own quick to-dos, stored on this device only (no server table).
// =====================================================================
import { t } from '../core/i18n.js';
import { html, icon, fmtRelative, projectNo, toast, confirmDialog, $, $$ } from '../core/ui.js';
import { auth } from '../core/auth.js';
import { supabase } from '../lib/supabase.js';
import { listProjects, listUnreadNotifications, unreadThreadIds, markNotificationsRead, getDraft } from '../core/api.js';
import { attentionItems } from '../core/workspace.js';
import { openNotifLink, refreshNotifications } from '../app/shell.js';
import { getTasks, addTask, toggleTask, removeTask, clearDoneTasks } from '../core/local-store.js';

const settled = (r) => (r.status === 'fulfilled' ? r.value : null);
const errRow = () => html`<p class="wxo-note">${t('ws.loadError')} <button type="button" class="af-link" data-retry>${t('common.retry')}</button></p>`;

export async function render(el) {
  const uid = auth.user.id;
  let showDone = false;
  el.innerHTML = String(html`
    <header class="af-page-head wx-page-head"><div><h2>${t('nav.tasks')}</h2><p>${t('wx.tasks.sub')}</p></div></header>
    <div class="wx-split">
      <section class="wxo-sec" aria-labelledby="tk-a">
        <header class="wxo-sec__head"><h3 id="tk-a"><span>${t('wx.tasks.actions')}</span><em class="wxo-count" data-cnt hidden></em></h3></header>
        <div data-actions><div class="af-skel af-skel-row"></div><div class="af-skel af-skel-row"></div></div>
      </section>
      <section class="wxo-sec" aria-labelledby="tk-m">
        <header class="wxo-sec__head"><h3 id="tk-m">${t('wx.tasks.mine')}</h3>
          <div class="wxo-sec__tools"><button type="button" class="af-link" data-toggle-done></button><button type="button" class="af-link" data-clear-done hidden>${t('wx.tasks.clearDone')}</button></div></header>
        <form class="wxo-addtask wxo-addtask--big" data-add><span>${icon('plus')}</span><input type="text" maxlength="200" placeholder="${t('wx.tasks.addPh')}" aria-label="${t('wx.tasks.addPh')}" /><button type="submit" class="wx-btn">${t('common.add')}</button></form>
        <div data-mine></div>
        <p class="wxo-note wxo-note--small">${icon('lock')}<span>${t('wx.tasks.localNote')}</span></p>
      </section>
    </div>`);

  // ------------------------------------------------ actions from live data
  async function loadActions() {
    const box = $('[data-actions]', el); if (!box) return;
    let rows = [];
    if (auth.isAdmin) {
      const [rNew, rUn] = await Promise.allSettled([
        supabase.from('projects').select('id,number,title,created_at').eq('status', 'new').order('created_at', { ascending: false }).limit(20).then((r) => { if (r.error) throw r.error; return r.data; }),
        supabase.from('threads').select('id,subject,last_message_at').eq('status', 'open').eq('last_from_admin', false).order('last_message_at', { ascending: false }).limit(20).then((r) => { if (r.error) throw r.error; return r.data; }),
      ]);
      if (!el.isConnected) return;
      if (!settled(rNew) && !settled(rUn)) { box.innerHTML = String(errRow()); return; }
      rows = [
        ...(settled(rNew) || []).map((p) => ({ href: `admin.html#/projects/${p.id}`, ic: 'projects', title: t('wx.tasks.newRequest'), sub: `${projectNo(p.number)} · ${p.title}`, at: p.created_at })),
        ...(settled(rUn) || []).map((th) => ({ href: `admin.html#/messages/${th.id}`, ic: 'messages', title: t('wx.tasks.reply'), sub: th.subject, at: th.last_message_at })),
      ];
      paintRows(box, rows);
      return;
    }
    const [rUnread, rThreads, rRounds, rProjects, rDraft] = await Promise.allSettled([
      listUnreadNotifications(200), unreadThreadIds(),
      supabase.from('review_rounds').select('id').eq('status', 'pending').then((r) => { if (r.error) throw r.error; return new Set(r.data.map((x) => x.id)); }),
      listProjects(), getDraft(),
    ]);
    if (!el.isConnected) return;
    if (rUnread.status !== 'fulfilled') { box.innerHTML = String(errRow()); return; }
    const projects = settled(rProjects);
    const { items, stale } = attentionItems(rUnread.value, {
      unreadThreadIds: settled(rThreads), pendingRoundIds: settled(rRounds), projectIds: projects ? new Set(projects.map((p) => p.id)) : null,
    });
    if (stale.length) markNotificationsRead(stale).then(({ error }) => { if (!error) refreshNotifications(); });
    const draft = settled(rDraft);
    if (draft && Object.keys(draft).length) rows.push({ href: '#/builder', ic: 'builder', title: t('wx.tasks.draft'), sub: t('wx.tasks.draftText') });
    rows.push(...items.map((n) => {
      const p = n.payload || {};
      return { nid: n.id, n, ic: n.type === 'message' ? 'messages' : 'image', title: t('ws.att.' + n.type), sub: [p.number ? projectNo(p.number) : '', p.title || p.subject || ''].filter(Boolean).join(' · '), at: n.created_at };
    }));
    paintRows(box, rows);
  }
  function paintRows(box, rows) {
    const cnt = $('[data-cnt]', el); cnt.hidden = !rows.length; cnt.textContent = String(rows.length);
    box.innerHTML = rows.length ? String(html`<div class="wxo-lines">${rows.map((r, i) => (r.nid
      ? html`<button type="button" class="wxo-line wxo-line--act" data-i="${i}"><span class="wxo-line__ico is-accent">${icon(r.ic)}</span><span class="wxo-line__main"><b>${r.title}</b><small>${r.sub}</small></span>${r.at ? html`<time>${fmtRelative(r.at)}</time>` : ''}</button>`
      : html`<a class="wxo-line wxo-line--act" href="${r.href}"><span class="wxo-line__ico is-accent">${icon(r.ic)}</span><span class="wxo-line__main"><b>${r.title}</b><small>${r.sub}</small></span>${r.at ? html`<time>${fmtRelative(r.at)}</time>` : icon('arrowR')}</a>`))}</div>`)
      : String(html`<div class="wxo-empty wxo-empty--row">${icon('check')}<div><b>${t('wx.tasks.clear')}</b><p>${t('wx.tasks.clearText')}</p></div></div>`);
    $$('[data-i]', box).forEach((b) => b.addEventListener('click', async () => {
      const r = rows[+b.dataset.i];
      const { error } = await markNotificationsRead([r.nid]);
      if (!error) refreshNotifications();
      openNotifLink(r.n);
    }));
  }
  el.addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) loadActions(); });

  // ------------------------------------------------ own tasks (device)
  function paintMine() {
    const all = getTasks(uid); const open = all.filter((x) => !x.done); const done = all.filter((x) => x.done);
    const box = $('[data-mine]', el); if (!box) return;
    const tg = $('[data-toggle-done]', el);
    tg.hidden = !done.length; tg.textContent = t(showDone ? 'wx.tasks.hideDone' : 'wx.tasks.showDone', { n: done.length });
    $('[data-clear-done]', el).hidden = !(showDone && done.length);
    const list = showDone ? [...open, ...done] : open;
    box.innerHTML = list.length ? String(html`<ul class="wxo-todo">${list.map((x) => html`<li class="${x.done ? 'is-done' : ''}">
        <label class="wxo-check"><input type="checkbox" data-t="${x.id}" ${x.done ? 'checked' : ''} /><span>${x.text}</span></label>
        <button type="button" class="wx-icon wx-icon--sm" data-rm="${x.id}" aria-label="${t('common.delete')}">${icon('x')}</button></li>`)}</ul>`)
      : String(html`<p class="wxo-note">${t(done.length ? 'wx.tasks.allDone' : 'wx.tasks.mineEmpty')}</p>`);
    $$('[data-t]', box).forEach((c) => c.addEventListener('change', () => toggleTask(uid, c.dataset.t)));
    $$('[data-rm]', box).forEach((b) => b.addEventListener('click', () => removeTask(uid, b.dataset.rm)));
  }
  $('[data-add]', el).addEventListener('submit', (e) => {
    e.preventDefault(); const inp = $('input', e.currentTarget);
    if (addTask(uid, inp.value)) { inp.value = ''; inp.focus(); }
  });
  $('[data-toggle-done]', el).addEventListener('click', () => { showDone = !showDone; paintMine(); });
  $('[data-clear-done]', el).addEventListener('click', async () => {
    if (!(await confirmDialog(t('wx.tasks.clearDone'), t('wx.tasks.clearConfirm')))) return;
    clearDoneTasks(uid); toast(t('common.saved'), 'ok', 1200);
  });
  window.addEventListener('af:tasks', paintMine);
  let timer = 0;
  const onNotifs = () => { clearTimeout(timer); timer = setTimeout(loadActions, 400); };
  window.addEventListener('af:notifications', onNotifs);
  paintMine();
  await loadActions();
  return () => { clearTimeout(timer); window.removeEventListener('af:tasks', paintMine); window.removeEventListener('af:notifications', onNotifs); };
}
