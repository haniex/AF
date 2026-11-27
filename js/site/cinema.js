// =====================================================================
// AF STUDIO 2C — cinematic product introduction for the public home page.
//  • hero: an animated composition of real interface windows (workspace, AF AI, document,
//    website preview, Create menu, project) that assembles on load and keeps working;
//  • product film: a chaptered, scripted animation of the interface with a cursor, play / pause;
//  • feature demos: one live, partly interactive demo per capability.
// Everything is HTML + CSS transforms / opacity driven by a tiny timeline runner.
// Demos run only while visible and while the tab is visible; prefers-reduced-motion shows final
// frames without motion. All content is clearly labelled demo data — nothing is read from users.
// =====================================================================
import { getLang } from '../core/i18n.js';
import { html, raw, icon, reducedMotion, $, $$ } from '../core/ui.js';
import { wxIcon } from '../core/wx-icons.js';
import { RU } from './content-ru.js';
import { EN } from './content-en.js';

const K = () => (getLang() === 'en' ? EN : RU).cine;

// ---------------------------------------------------------------- demo data (clearly fictional)
const DD = {
  ru: {
    space: 'Личное пространство', search: 'Поиск…', create: 'Создать', demo: 'Демо', overview: 'Обзор',
    nav: ['Обзор', 'Проекты', 'AI-ассистент', 'Документы', 'Файлы', 'Задачи', 'Студия', '3D Lab'],
    greet: 'Добрый день, Анна · 3 активных проекта', welcome: 'Добро пожаловать в AF STUDIO',
    quick: ['Проект', 'AI-чат', 'Документ', 'Сайт', 'Презентация'], cont: 'Продолжить работу', tasksL: 'Задачи',
    projects: [['Лендинг кофейни', 'Бриф', 'brief'], ['Интерьер гостиной', 'Концепция', 'concept'], ['Упаковка серии Nord', 'Проверка', 'review']],
    todo: ['Согласовать рендер, версия 2', 'Ответить в переписке', 'Загрузить референсы'],
    createMenu: [['projects', 'Проект', 'Заявка на визуализацию'], ['wx:chat', 'AI-чат', 'Новый диалог'], ['wx:doc', 'Документ', 'Черновик с AF AI'], ['wx:site', 'Сайт', 'HTML-страница'], ['wx:slides', 'Презентация', 'Структура слайдов']],
    aiQ: 'Составь план запуска лендинга для кофейни', aiH: 'План запуска на 2 недели',
    aiL: ['Неделя 1 — структура страницы и тексты', 'Неделя 1 — фото меню и интерьера', 'Неделя 2 — вёрстка и формы заявок', 'Неделя 2 — тест, запуск, аналитика'],
    aiT: [['Этап', 'Срок'], ['Тексты и структура', '3 дня'], ['Дизайн и вёрстка', '5 дней'], ['Запуск', '2 дня']],
    src: 'Источники', srcList: ['Руководство по запуску сайта', 'Чек-лист аналитики', 'Примеры лендингов'], mode: 'Чат', ph: 'Спросите AF AI…',
    docT: 'Бриф — лендинг кофейни', docL: ['Цель', 'Аудитория', 'Разделы страницы', 'Сроки и бюджет'],
    code: 'Код', preview: 'Превью', siteH: 'Кофе, который ждёт вас', siteS: 'Зёрна свежей обжарки каждый день', siteB: 'Забронировать', siteNav: ['Меню', 'О нас', 'Контакты'],
    projT: 'Упаковка серии Nord', stages: ['Заявка', 'Бриф', 'Концепция', 'Производство', 'Проверка', 'Готово'],
    newVer: 'Новая версия на согласование', approve: 'Принять', changes: 'Нужны правки', approved: 'Согласовано',
    comment: 'Свет теплее, как на референсе',
    pal: 'лен', palRes: [['projects', 'Лендинг кофейни', 'Проект · Бриф'], ['wx:doc', 'Техзадание лендинга.docx', 'Файл'], ['wx:chat', 'План запуска лендинга', 'AF AI']], palPh: 'Поиск по проектам, файлам, чатам…',
    formats: ['Пост', 'Сценарий', 'Письмо', 'Документ', 'План', 'Таблица', 'Код', 'HTML'],
    draftT: 'План запуска лендинга', draftP: [['Цель', 'Запустить страницу и собрать первые заявки'], ['Этапы', 'Тексты → дизайн → вёрстка → запуск'], ['Сроки', 'Две недели, запуск в пятницу'], ['Риски', 'Нет фото интерьера — заказать съёмку']],
    copy: 'Копировать', dl: 'Скачать .md', saved: 'Файл сохранён: plan.md',
    slides: [['Проблема', 'Нет сайта — заявки теряются'], ['Решение', 'Лендинг с бронированием'], ['План', 'Две недели до запуска'], ['Итог', 'Заявки в одном месте']], slidesT: 'Структура презентации · 4 слайда',
    codeQ: 'Сделай адаптивную карточку товара', codeFile: 'product-card.html', dlFile: 'Скачать файл', dlDone: 'Скачано: product-card.html',
    thread: 'Упаковка серии Nord', online: 'в сети',
    msgs: [['Студия', 'Загрузили вторую версию рендеров — посмотрите, пожалуйста.', false], ['Вы', 'Отлично! Оставил отметки на кадре 3.', true], ['Студия', 'Принято, правки будут завтра.', false]],
    review: 'Согласование · версия 2', labModels: ['Кресло', 'Лампа', 'Часы'],
  },
  en: {
    space: 'Personal space', search: 'Search…', create: 'Create', demo: 'Demo', overview: 'Overview',
    nav: ['Overview', 'Projects', 'AI Assistant', 'Documents', 'Files', 'Tasks', 'Studio', '3D Lab'],
    greet: 'Good afternoon, Anna · 3 active projects', welcome: 'Welcome to AF STUDIO',
    quick: ['Project', 'AI chat', 'Document', 'Website', 'Presentation'], cont: 'Continue working', tasksL: 'Tasks',
    projects: [['Coffee shop landing', 'Brief', 'brief'], ['Living room interior', 'Concept', 'concept'], ['Nord packaging series', 'Review', 'review']],
    todo: ['Approve render, version 2', 'Reply in the thread', 'Upload references'],
    createMenu: [['projects', 'Project', 'A visualization request'], ['wx:chat', 'AI chat', 'A new conversation'], ['wx:doc', 'Document', 'A draft with AF AI'], ['wx:site', 'Website', 'An HTML page'], ['wx:slides', 'Presentation', 'A slide outline']],
    aiQ: 'Make a launch plan for a coffee shop landing page', aiH: 'Two-week launch plan',
    aiL: ['Week 1 — page structure and copy', 'Week 1 — menu and interior photos', 'Week 2 — build and request forms', 'Week 2 — testing, launch, analytics'],
    aiT: [['Stage', 'Time'], ['Copy and structure', '3 days'], ['Design and build', '5 days'], ['Launch', '2 days']],
    src: 'Sources', srcList: ['Website launch guide', 'Analytics checklist', 'Landing page examples'], mode: 'Chat', ph: 'Ask AF AI…',
    docT: 'Brief — coffee shop landing', docL: ['Goal', 'Audience', 'Page sections', 'Timing and budget'],
    code: 'Code', preview: 'Preview', siteH: 'Coffee that waits for you', siteS: 'Freshly roasted beans every day', siteB: 'Book a table', siteNav: ['Menu', 'About', 'Contact'],
    projT: 'Nord packaging series', stages: ['Request', 'Brief', 'Concept', 'Production', 'Review', 'Done'],
    newVer: 'A new version is ready for approval', approve: 'Approve', changes: 'Request changes', approved: 'Approved',
    comment: 'Warmer light, like the reference',
    pal: 'lan', palRes: [['projects', 'Coffee shop landing', 'Project · Brief'], ['wx:doc', 'Landing specification.docx', 'File'], ['wx:chat', 'Landing launch plan', 'AF AI']], palPh: 'Search projects, files, chats…',
    formats: ['Post', 'Script', 'Email', 'Document', 'Plan', 'Table', 'Code', 'HTML'],
    draftT: 'Landing launch plan', draftP: [['Goal', 'Launch the page and get the first requests'], ['Stages', 'Copy → design → build → launch'], ['Timing', 'Two weeks, launch on Friday'], ['Risks', 'No interior photos — book a shoot']],
    copy: 'Copy', dl: 'Download .md', saved: 'File saved: plan.md',
    slides: [['Problem', 'No website — requests get lost'], ['Solution', 'A landing page with booking'], ['Plan', 'Two weeks to launch'], ['Result', 'All requests in one place']], slidesT: 'Presentation outline · 4 slides',
    codeQ: 'Make a responsive product card', codeFile: 'product-card.html', dlFile: 'Download file', dlDone: 'Downloaded: product-card.html',
    thread: 'Nord packaging series', online: 'online',
    msgs: [['Studio', 'We uploaded the second version of the renders — please take a look.', false], ['You', 'Great! I left markers on frame 3.', true], ['Studio', 'Got it, changes will be ready tomorrow.', false]],
    review: 'Approval · version 2', labModels: ['Chair', 'Lamp', 'Watch'],
  },
};
const D = () => DD[getLang() === 'en' ? 'en' : 'ru'];
const ic = (n) => (String(n).startsWith('wx:') ? wxIcon(n.slice(3)) : icon(n));
const NAV_IC = ['home', 'projects', 'ai', 'wx:doc', 'files', 'wx:tasks', 'wx:studio', 'lab'];
const COVERS = ['images/urban.jpg', 'images/lumina.jpg', 'images/vertex.jpg'];
const CURSOR = raw('<span class="cn-cursor" aria-hidden="true"><svg viewBox="0 0 20 20" width="20" height="20"><path d="M4 2.5 16 9.6l-5.4 1.3-2.7 5.2z"/></svg></span>');

// ---------------------------------------------------------------- shared pieces
const appFrame = (body, { active = 0, side = true, top = true } = {}) => {
  const x = D();
  return html`<div class="sp cn-sp">
    <div class="sp-chrome"><i></i><i></i><i></i><span>AF STUDIO</span><em>${x.demo}</em></div>
    <div class="sp-app ${side ? '' : 'sp-app--full'}">
      ${side ? html`<aside class="sp-side"><div class="sp-brand"><b>AF</b><span>AF STUDIO</span></div>
        <div class="sp-ws"><span>А</span><b>${x.space}</b></div>
        ${x.nav.map((n, i) => html`<div class="sp-nav ${i === active ? 'is-on' : ''}">${ic(NAV_IC[i])}<span>${n}</span></div>`)}</aside>` : ''}
      <div class="sp-main">
        ${top ? html`<div class="sp-top"><span class="sp-crumb">${x.space} / <b>${x.nav[active]}</b></span><span class="sp-search" data-c="search">${icon('search')}${x.search}</span><span class="sp-create" data-c="create">${icon('plus')}${x.create}</span><span class="sp-bell">${icon('bell')}</span></div>` : ''}
        <div class="sp-body">${body}</div>
      </div>
    </div></div>`;
};
const overviewBody = () => {
  const x = D();
  return html`<p class="sp-eyebrow">${x.greet}</p><p class="sp-h">${x.welcome}</p>
    <div class="sp-quick">${x.quick.map((q, i) => html`<span class="sp-chip" style="--i:${i}">${ic(['projects', 'wx:chat', 'wx:doc', 'wx:site', 'wx:slides'][i])}${q}</span>`)}</div>
    <div class="sp-cols"><div><p class="sp-label">${x.cont}</p>
      <div class="sp-tiles">${x.projects.map(([n, s, k], i) => html`<div class="sp-tile" style="--i:${i}"><img src="${COVERS[i]}" alt="" loading="lazy" decoding="async" /><span><b>${n}</b><small><i class="sp-dot sp-dot--${k}"></i>${s}</small></span></div>`)}</div></div>
      <div><p class="sp-label">${x.tasksL}</p><div class="sp-todo">${x.todo.map((n, i) => html`<span data-task="${i}"><i></i>${n}</span>`)}</div></div></div>`;
};
const answer = (withSrc = true) => {
  const x = D();
  return html`<div class="sp-msg sp-msg--ai">
    <span class="cn-dots" data-s="dots"><i></i><i></i><i></i></span>
    <b class="sp-ai__h" data-s>${x.aiH}</b>
    <ol>${x.aiL.map((l) => html`<li data-s>${l}</li>`)}</ol>
    <table data-s>${x.aiT.map((r, i) => html`<tr>${r.map((c) => (i ? html`<td>${c}</td>` : html`<th>${c}</th>`))}</tr>`)}</table>
    ${withSrc ? html`<div class="cn-src" data-s><span>${x.src}</span>${x.srcList.map((s, i) => html`<em><i>${i + 1}</i>${s}</em>`)}</div>` : ''}
  </div>`;
};
const cube = () => html`<div class="cn-cube-wrap"><div class="cn-cube" data-cube>${['f', 'b', 'l', 'r', 't', 'd'].map((f) => html`<i class="cn-face cn-face--${f}"></i>`)}</div><span class="cn-floor"></span></div>`;
const labScene = (interactive = false) => {
  const x = D(); const k = K().lab;
  return html`<div class="cn-lab" data-mat="0">
    <div class="cn-lab__stage">${cube()}
      <div class="cn-lab__hud">${k.mats.map((m, i) => html`<button type="button" class="${i === 0 ? 'is-on' : ''}" data-matb="${i}" ${interactive ? '' : 'tabindex="-1"'}>${m}</button>`)}
        <span class="cn-lab__sep"></span><button type="button" data-wire ${interactive ? '' : 'tabindex="-1"'}>${k.wire}</button><button type="button" data-light ${interactive ? '' : 'tabindex="-1"'}>${k.light}</button></div></div>
    <div class="cn-lab__panel"><p class="sp-label">3D Lab</p>${x.labModels.map((m, i) => html`<span class="sp-lab__m ${i === 0 ? 'is-on' : ''}">${icon('lab')}${m}</span>`)}</div>
  </div>`;
};
const projScene = () => {
  const x = D();
  return html`<div class="cn-proj">
    <div class="sp-row"><b class="cn-proj__t">${x.projT}</b><span class="sp-pill sp-pill--review" data-pstat>${x.stages[4]}</span></div>
    <div class="sp-steps cn-steps">${x.stages.map((s, i) => html`<span class="${i < 3 ? 'is-done' : ''}" data-step="${i}"><i></i>${s}</span>`)}</div>
    <div class="cn-toast" data-s="toast">${icon('bell')}<span>${x.newVer}</span></div>
    <div class="cn-proj__grid">
      <div class="sp-review__img cn-review"><img src="images/vertex.jpg" alt="" loading="lazy" decoding="async" />
        <i class="sp-mark" data-s style="left:62%;top:38%">1</i><i class="sp-mark" data-s style="left:30%;top:64%">2</i>
        <span class="sp-note" data-s style="left:40%;top:12%">${x.comment}</span></div>
      <div class="cn-proj__side"><p class="sp-label">${x.review}</p>
        <div class="cn-files">${['render-v2-01.jpg', 'render-v2-02.jpg', 'render-v2-03.jpg'].map((f, i) => html`<span class="sp-li" style="--i:${i}"><span class="sp-li__ico">${icon('image')}</span><span><b>${f}</b><small>JPG · 4,2 MB</small></span></span>`)}</div>
        <div class="sp-review__acts"><span class="sp-btn">${x.changes}</span><span class="sp-btn sp-btn--primary" data-c="approve">${icon('check')}<span data-approve>${x.approve}</span></span></div></div>
    </div></div>`;
};
const createMenu = () => {
  const x = D();
  return html`<div class="cn-menu" data-s="menu"><p>${x.create}</p>${x.createMenu.map(([i, n, s], k) => html`<span data-cm="${k}">${ic(i)}<span><b>${n}</b><small>${s}</small></span></span>`)}</div>`;
};
const draftCard = () => {
  const x = D();
  return html`<div class="sp-draft cn-draft" data-s="draft"><b data-type-t></b>
    ${x.draftP.map(([k, v]) => html`<div data-s><span>${k}</span><p>${v}</p></div>`)}
    <div class="cn-draft__acts" data-s><span class="sp-btn">${icon('copy')}${x.copy}</span><span class="sp-btn sp-btn--primary" data-c="dl">${icon('download')}${x.dl}</span></div></div>`;
};
const siteSplit = () => {
  const x = D();
  const codeLines = ['<section class="hero">', '  <h1>…</h1>', '  <p>…</p>', '  <a class="btn">…</a>', '</section>', '<div class="cards">…</div>'];
  return html`<div class="cn-site"><div class="cn-site__tabs"><span class="is-on" data-site-tab="code">${x.code}</span><span data-site-tab="prev">${x.preview}</span></div>
    <div class="cn-site__panes">
      <pre class="cn-site__code"><code>${codeLines.map((l) => html`<span data-s class="tk-t">${l}</span>`)}</code></pre>
      <div class="cn-site__prev">
        <div class="cn-mini-nav" data-s><b>Nord Coffee</b>${x.siteNav.map((n) => html`<span>${n}</span>`)}</div>
        <div class="cn-mini-hero" data-s><b>${x.siteH}</b><small>${x.siteS}</small><em>${x.siteB}</em></div>
        <div class="cn-mini-cards" data-s><i></i><i></i><i></i></div>
      </div></div></div>`;
};
const slidesGrid = () => {
  const x = D();
  return html`<div class="cn-slides"><p class="sp-label">${x.slidesT}</p><div class="cn-slides__grid">${x.slides.map(([tt, d], i) => html`<div class="cn-slide" data-s style="--i:${i}"><small>${String(i + 1).padStart(2, '0')}</small><b>${tt}</b><span>${d}</span><i></i><i></i></div>`)}</div></div>`;
};

// ---------------------------------------------------------------- runner: cancellable, pausable timelines
const STOP = Symbol('stop');
function runner() {
  let token = 0; let paused = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return {
    pause(v) { paused = !!v; },
    get paused() { return paused; },
    stop() { token++; paused = false; },
    start(root, fn) {
      const my = ++token;
      const alive = () => my === token && root.isConnected;
      const wait = async (ms) => { if (!alive()) throw STOP; await sleep(ms); while (paused && alive()) await sleep(120); if (!alive()) throw STOP; };
      const api = {
        wait, alive,
        on: (sel, scope = root) => $$(sel, scope).forEach((n) => n.classList.add('is-on')),
        off: (sel, scope = root) => $$(sel, scope).forEach((n) => n.classList.remove('is-on')),
        steps: async (sel, gap = 260, scope = root) => { for (const n of $$(sel, scope)) { n.classList.add('is-on'); await wait(gap); } },
        type: async (node, text, speed = 32) => { if (!node) return; for (let i = 1; i <= text.length; i++) { node.textContent = text.slice(0, i); await wait(speed); } },
        point: async (target, ms = 700) => {
          const cur = $('.cn-cursor', root); const t = typeof target === 'string' ? $(target, root) : target;
          if (!cur || !t) return;
          const r = root.getBoundingClientRect(); const b = t.getBoundingClientRect();
          cur.style.transitionDuration = ms + 'ms';
          cur.style.transform = `translate3d(${Math.round(b.left - r.left + b.width * 0.55)}px, ${Math.round(b.top - r.top + b.height * 0.6)}px, 0)`;
          cur.classList.add('is-on');
          await wait(ms + 60);
        },
        click: async (target) => {
          const cur = $('.cn-cursor', root);
          if (cur) { cur.classList.remove('is-click'); void cur.offsetWidth; cur.classList.add('is-click'); }
          const t = typeof target === 'string' ? $(target, root) : target;
          if (t) { t.classList.remove('is-press'); void t.offsetWidth; t.classList.add('is-press'); }
          await wait(240);
        },
      };
      return Promise.resolve().then(() => fn(api)).catch((e) => { if (e !== STOP) console.error('[cinema]', e); });
    },
  };
}

// =====================================================================
// HERO — composition of real interface windows
// =====================================================================
export function heroStage() {
  const x = D();
  return html`<div class="cn-hero" data-cn="hero" role="img" aria-label="${K().heroLabel}">
    <div class="cn-scene" data-scene>
      <div class="cn-win cn-w-main" style="--d:0;--depth:6"><div class="cn-win__in">${appFrame(overviewBody(), { active: 0 })}</div></div>
      <div class="cn-win cn-w-ai" style="--d:1;--depth:18"><div class="cn-win__in"><div class="cn-card">
        <div class="cn-card__head">${icon('ai')}<b>AF AI</b><span class="cn-chip">${x.mode}</span></div>
        <div class="cn-card__body"><div class="sp-msg sp-msg--me cn-q" data-s="q"><span data-q></span></div>${answer(false)}</div>
        <div class="sp-composer"><span class="sp-plus">${icon('plus')}</span><span class="sp-ph">${x.ph}</span><span class="sp-send">${icon('send')}</span></div>
      </div></div></div>
      <div class="cn-win cn-w-doc" style="--d:2;--depth:12"><div class="cn-win__in"><div class="cn-card">
        <div class="cn-card__head">${wxIcon('doc')}<b>${x.docT}</b></div>
        <div class="cn-card__body cn-doc">${x.docL.map((l, i) => html`<div data-s style="--w:${[86, 64, 92, 58][i]}%"><b>${l}</b><i></i><i></i></div>`)}</div>
      </div></div></div>
      <div class="cn-win cn-w-site" style="--d:3;--depth:22"><div class="cn-win__in"><div class="cn-card">
        <div class="cn-card__head">${wxIcon('site')}<b>Nord Coffee</b><span class="cn-chip">HTML</span></div>
        <div class="cn-card__body">${siteSplit()}</div>
      </div></div></div>
      <div class="cn-win cn-w-create" style="--d:4;--depth:26"><div class="cn-win__in">${createMenu()}</div></div>
      <div class="cn-win cn-w-proj" style="--d:5;--depth:16"><div class="cn-win__in"><div class="cn-card">
        <div class="cn-card__head">${icon('projects')}<b>${x.projT}</b></div>
        <div class="cn-card__body"><div class="sp-steps cn-steps">${x.stages.map((s, i) => html`<span class="${i < 3 ? 'is-done' : ''}" data-step="${i}"><i></i>${s}</span>`)}</div>
          <div class="cn-toast is-on">${icon('bell')}<span>${x.newVer}</span></div></div>
      </div></div></div>
    </div></div>`;
}
async function heroLoop(root, api) {
  const x = D();
  const sub = async (fn) => fn();
  await api.wait(900);
  await Promise.all([
    sub(async () => { // AF AI
      await api.wait(300); api.on('[data-s="q"]'); await api.type($('[data-q]', root), x.aiQ, 34);
      api.on('[data-s="dots"]'); await api.wait(900); api.off('[data-s="dots"]');
      await api.steps('.cn-w-ai [data-s]:not([data-s="q"]):not([data-s="dots"])', 320);
    }),
    sub(async () => { await api.wait(1600); await api.steps('.cn-doc [data-s]', 420); }),
    sub(async () => { // website: code, then preview
      await api.wait(1200); await api.steps('.cn-site__code [data-s]', 220);
      await api.wait(400); root.querySelector('.cn-site')?.classList.add('is-prev');
      api.on('[data-site-tab="prev"]'); api.off('[data-site-tab="code"]');
      await api.steps('.cn-site__prev [data-s]', 260);
    }),
    sub(async () => { // Create menu
      api.on('[data-s="menu"]');
      for (let i = 0; i < x.createMenu.length; i++) { api.off('[data-cm]'); api.on(`[data-cm="${i}"]`); await api.wait(900); }
    }),
    sub(async () => { // project moves to the next stage
      await api.wait(2600);
      for (const i of [3, 4]) { const s = $(`.cn-w-proj [data-step="${i}"]`, root); s?.classList.add('is-done'); await api.wait(900); }
    }),
    sub(async () => { await api.wait(3400); $('.cn-w-main [data-task="0"]', root)?.classList.add('is-done'); }),
  ]);
  await api.wait(3200);
}
function heroFinal(root) {
  root.classList.add('is-final');
  const q = $('[data-q]', root); if (q) q.textContent = D().aiQ;
  root.querySelector('.cn-site')?.classList.add('is-prev');
  $$('.cn-w-proj [data-step]', root).forEach((s, i) => { if (i < 5) s.classList.add('is-done'); });
  $('[data-cm="2"]', root)?.classList.add('is-on');
}
function bindParallax(root) {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches || reducedMotion()) return () => {};
  const scene = $('[data-scene]', root); if (!scene) return () => {};
  let raf = 0; let px = 0; let py = 0;
  const move = (e) => {
    const r = root.getBoundingClientRect();
    px = ((e.clientX - r.left) / r.width - 0.5) * 2; py = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; scene.style.setProperty('--px', px.toFixed(3)); scene.style.setProperty('--py', py.toFixed(3)); });
  };
  const leave = () => { scene.style.setProperty('--px', '0'); scene.style.setProperty('--py', '0'); };
  root.addEventListener('pointermove', move); root.addEventListener('pointerleave', leave);
  return () => { root.removeEventListener('pointermove', move); root.removeEventListener('pointerleave', leave); cancelAnimationFrame(raf); };
}

// =====================================================================
// PRODUCT FILM — five chapters in one app window
// =====================================================================
const FILM = [
  { active: 0, body: () => html`${overviewBody()}${createMenu()}`, play: async (root, api) => {
    await api.wait(700); await api.point('[data-c="create"]'); await api.click('[data-c="create"]');
    api.on('[data-s="menu"]'); await api.wait(500);
    for (const i of [0, 1, 2]) { api.off('[data-cm]'); await api.point(`[data-cm="${i}"]`, 420); api.on(`[data-cm="${i}"]`); }
    await api.click('[data-cm="2"]'); await api.wait(900);
  } },
  { active: 2, side: true, body: () => {
    const x = D();
    return html`<div class="cn-chat"><div class="sp-msg sp-msg--me cn-q" data-s="q">${x.aiQ}</div>${answer(true)}
      <div class="sp-composer"><span class="sp-plus">${icon('plus')}</span><span class="sp-mode">${x.mode}</span><span class="sp-ph" data-comp>${x.ph}</span><span class="sp-send" data-c="send">${icon('send')}</span></div></div>`;
  }, play: async (root, api) => {
    const x = D(); const comp = $('[data-comp]', root);
    await api.wait(500); await api.point('[data-comp]', 600); comp.classList.add('is-typing');
    await api.type(comp, x.aiQ, 30); await api.point('[data-c="send"]', 420); await api.click('[data-c="send"]');
    comp.textContent = x.ph; comp.classList.remove('is-typing');
    api.on('[data-s="q"]'); api.on('[data-s="dots"]'); await api.wait(1000); api.off('[data-s="dots"]');
    await api.steps('.sp-msg--ai [data-s]:not([data-s="dots"])', 380); await api.wait(1200);
  } },
  { active: 2, body: () => {
    const x = D();
    return html`<div class="sp-formats cn-formats">${x.formats.map((f, i) => html`<span data-fmt="${i}">${f}</span>`)}</div>${draftCard()}<div class="cn-toast cn-toast--ok" data-s="saved">${icon('check')}<span>${D().saved}</span></div>`;
  }, play: async (root, api) => {
    const x = D();
    await api.wait(500); await api.point('[data-fmt="4"]', 650); await api.click('[data-fmt="4"]'); api.on('[data-fmt="4"]');
    api.on('[data-s="draft"]'); await api.type($('[data-type-t]', root), x.draftT, 36);
    await api.steps('.cn-draft [data-s]', 420);
    await api.point('[data-c="dl"]', 600); await api.click('[data-c="dl"]'); api.on('[data-s="saved"]'); await api.wait(1500);
  } },
  { active: 1, body: projScene, play: async (root, api) => {
    const x = D();
    await api.wait(600);
    $('[data-step="3"]', root)?.classList.add('is-done'); await api.wait(700);
    api.on('[data-s="toast"]'); await api.wait(900);
    await api.steps('.cn-files .sp-li', 200);
    await api.steps('.cn-review [data-s]', 420);
    await api.point('[data-c="approve"]', 700); await api.click('[data-c="approve"]');
    $('[data-step="4"]', root)?.classList.add('is-done'); $('[data-step="5"]', root)?.classList.add('is-done');
    const st = $('[data-pstat]', root); if (st) { st.textContent = x.approved; st.className = 'sp-pill sp-pill--done'; }
    $('[data-approve]', root).textContent = x.approved; await api.wait(1500);
  } },
  { active: 7, body: () => labScene(false), play: async (root, api) => {
    await api.wait(800);
    for (const i of [1, 2]) { await api.point(`[data-matb="${i}"]`, 600); await api.click(`[data-matb="${i}"]`); setMat(root, i); await api.wait(1300); }
    await api.point('[data-wire]', 500); await api.click('[data-wire]'); $('.cn-lab', root)?.classList.add('is-wire'); $('[data-wire]', root)?.classList.add('is-on'); await api.wait(1400);
    await api.point('[data-light]', 500); await api.click('[data-light]'); $('.cn-lab', root)?.classList.add('is-warm'); $('[data-light]', root)?.classList.add('is-on'); await api.wait(1500);
  } },
];
function setMat(root, i) {
  const lab = $('.cn-lab', root); if (!lab) return;
  lab.dataset.mat = String(i);
  $$('[data-matb]', lab).forEach((b) => b.classList.toggle('is-on', +b.dataset.matb === i));
}

export function filmBlock() {
  const k = K().film;
  return html`<div class="cn-film" data-cn="film">
    <div class="cn-film__screen" data-film-screen role="img" aria-label="${k.label}"></div>
    <div class="cn-film__bar">
      <button type="button" class="cn-film__play" data-film-play aria-label="${k.pause}">${icon('more')}</button>
      <ol class="cn-film__chapters">${k.chapters.map(([tt, d], i) => html`<li><button type="button" data-chapter="${i}" class="${i === 0 ? 'is-on' : ''}" aria-current="${i === 0 ? 'step' : 'false'}">
        <i class="cn-film__prog"><b></b></i><span><b>${tt}</b><small>${d}</small></span></button></li>`)}</ol>
    </div>
    <p class="st-demo-note cn-film__note" data-film-note>${D().demo} · ${K().film.lead}</p>
  </div>`;
}
const PAUSE_IC = raw('<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>');
const PLAY_IC = raw('<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>');
function filmController(root) {
  const run = runner(); let cur = 0; let paused = false; let started = false;
  const screen = $('[data-film-screen]', root);
  const btns = $$('[data-chapter]', root); const playBtn = $('[data-film-play]', root);
  const paintBtn = () => { playBtn.innerHTML = String(paused ? PLAY_IC : PAUSE_IC); playBtn.setAttribute('aria-label', paused ? K().film.play : K().film.pause); root.classList.toggle('is-paused', paused); };
  const mark = (i) => btns.forEach((b, k) => {
    b.classList.toggle('is-on', k === i); b.classList.toggle('is-done', k < i); b.setAttribute('aria-current', k === i ? 'step' : 'false');
    const bar = $('.cn-film__prog b', b); bar.style.transition = 'none'; bar.style.transform = `scaleX(${k < i ? 1 : 0})`;
  });
  const render = (i, final = false) => {
    const ch = FILM[i];
    screen.innerHTML = String(html`${appFrame(ch.body(), { active: ch.active, side: ch.side !== false })}${CURSOR}`);
    screen.classList.remove('is-swap'); void screen.offsetWidth; screen.classList.add('is-swap');
    if (final) screen.classList.add('is-final'); else screen.classList.remove('is-final');
  };
  const play = (from = 0) => {
    cur = from; started = true;
    run.start(screen, async (api) => {
      for (let i = from; ; i = (i + 1) % FILM.length) {
        cur = i; mark(i); render(i);
        const bar = $('.cn-film__prog b', btns[i]); bar.style.transition = '';
        const t0 = performance.now(); let acc = 0; let last = t0;
        const tick = setInterval(() => { const now = performance.now(); if (!run.paused) acc += now - last; last = now; bar.style.transform = `scaleX(${Math.min(1, acc / (FILM_DUR[i] || 7000))})`; }, 120);
        try { await FILM[i].play(screen, api); } finally { clearInterval(tick); }
        bar.style.transform = 'scaleX(1)'; await api.wait(500);
      }
    });
  };
  playBtn.addEventListener('click', () => { if (!started) { paused = false; play(cur); paintBtn(); return; } paused = !paused; run.pause(paused); paintBtn(); });
  btns.forEach((b, i) => b.addEventListener('click', () => { run.stop(); paused = false; paintBtn(); if (reducedMotion()) { mark(i); render(i, true); finalFilm(i); return; } play(i); }));
  paintBtn();
  return {
    start() { if (reducedMotion()) { mark(cur); render(cur, true); finalFilm(cur); return; } if (!started) play(cur); else { run.pause(paused); } },
    stop() { run.pause(true); },
    destroy() { run.stop(); },
  };
  function finalFilm(i) {
    const s = screen; s.classList.add('is-final');
    if (i === 0) $('[data-cm="2"]', s)?.classList.add('is-on');
    if (i === 2) { const tt = $('[data-type-t]', s); if (tt) tt.textContent = D().draftT; $('[data-fmt="4"]', s)?.classList.add('is-on'); }
    if (i === 3) $$('[data-step]', s).forEach((n) => n.classList.add('is-done'));
    if (i === 4) setMat(s, 1);
    $('[data-film-note]', root).textContent = K().film.reduced;
  }
}
const FILM_DUR = [5200, 7600, 7000, 6800, 7600];

// =====================================================================
// FEATURE DEMOS
// =====================================================================
const DEMOS = {
  space: {
    render: () => {
      const x = D();
      return html`${appFrame(html`${overviewBody()}<div class="cn-pal" data-s="pal"><div class="cn-pal__in"><span>${icon('search')}<b data-pal></b><i class="cn-caret"></i></span>
        <div class="cn-pal__res">${x.palRes.map(([i, n, s], k) => html`<div data-s data-r="${k}">${ic(i)}<span><b>${n}</b><small>${s}</small></span></div>`)}</div></div></div>`, { active: 0 })}${CURSOR}`;
    },
    play: async (root, api) => {
      const x = D();
      await api.wait(900); await api.point('[data-c="search"]', 700); await api.click('[data-c="search"]');
      api.on('[data-s="pal"]'); await api.wait(300);
      await api.type($('[data-pal]', root), x.pal, 170);
      await api.steps('.cn-pal__res [data-s]', 160);
      for (const k of [0, 1, 2, 0]) { $$('[data-r]', root).forEach((n) => n.classList.toggle('is-sel', +n.dataset.r === k)); await api.wait(520); }
      await api.wait(900); api.off('[data-s="pal"]'); await api.wait(1500);
    },
    final: (root) => { root.classList.add('is-final'); const p = $('[data-pal]', root); if (p) p.textContent = D().pal; $('[data-r="0"]', root)?.classList.add('is-sel'); },
  },
  ai: {
    state: { web: true },
    render: (st) => {
      const x = D(); const k = K();
      return html`${appFrame(html`<div class="cn-chat"><div class="sp-msg sp-msg--me cn-q" data-s="q">${x.aiQ}</div>${answer(st.web)}
        <div class="sp-composer"><span class="sp-plus">${icon('plus')}</span><span class="sp-mode">${x.mode}</span>
          <button type="button" class="cn-web ${st.web ? 'is-on' : ''}" data-web aria-pressed="${st.web}">${icon('search')}<span>${k.web}</span><em>${st.web ? k.webOn : k.webOff}</em></button>
          <span class="sp-ph">${x.ph}</span><span class="sp-send">${icon('send')}</span></div></div>`, { active: 2 })}`;
    },
    play: async (root, api) => {
      await api.wait(600); api.on('[data-s="q"]'); api.on('[data-s="dots"]'); await api.wait(900); api.off('[data-s="dots"]');
      await api.steps('.sp-msg--ai [data-s]:not([data-s="dots"])', 360); await api.wait(3600);
    },
    bind: (root, ctl) => { $('[data-web]', root)?.addEventListener('click', () => { DEMOS.ai.state.web = !DEMOS.ai.state.web; ctl.restart(); }); },
    final: (root) => root.classList.add('is-final'),
  },
  create: {
    state: { tab: 'doc', auto: true },
    render: (st) => {
      const k = K(); const tabs = ['doc', 'slides', 'site', 'app'];
      const body = st.tab === 'doc' ? html`<div class="sp-formats cn-formats">${D().formats.map((f, i) => html`<span class="${i === 4 ? 'is-on' : ''}">${f}</span>`)}</div>${draftCard()}`
        : st.tab === 'slides' ? slidesGrid()
          : st.tab === 'site' ? siteSplit()
            : html`<div class="cn-soon"><span class="st-status st-status--soon"><i></i>${(getLang() === 'en' ? EN : RU).ui.status.soon}</span><b>${k.createTabs.app}</b><p>${k.appSoon}</p></div>`;
      return html`<div class="cn-tabs" role="tablist" aria-label="${k.feats.create[1]}">${tabs.map((tb) => html`<button type="button" role="tab" data-ctab="${tb}" aria-selected="${st.tab === tb}" class="${st.tab === tb ? 'is-on' : ''}">${ic({ doc: 'wx:doc', slides: 'wx:slides', site: 'wx:site', app: 'wx:grid' }[tb])}<span>${k.createTabs[tb]}</span></button>`)}</div>
        ${appFrame(body, { active: st.tab === 'site' ? 6 : 2, side: false })}`;
    },
    play: async (root, api) => {
      const st = DEMOS.create.state;
      await api.wait(500);
      if (st.tab === 'doc') { api.on('[data-s="draft"]'); await api.type($('[data-type-t]', root), D().draftT, 34); await api.steps('.cn-draft [data-s]', 380); }
      if (st.tab === 'slides') await api.steps('.cn-slide', 380);
      if (st.tab === 'site') { await api.steps('.cn-site__code [data-s]', 200); await api.wait(300); $('.cn-site', root)?.classList.add('is-prev'); api.on('[data-site-tab="prev"]'); api.off('[data-site-tab="code"]'); await api.steps('.cn-site__prev [data-s]', 260); }
      await api.wait(st.tab === 'app' ? 2600 : 2400);
      if (st.auto) { const order = ['doc', 'slides', 'site', 'app']; st.tab = order[(order.indexOf(st.tab) + 1) % order.length]; }
    },
    bind: (root, ctl) => $$('[data-ctab]', root).forEach((b) => b.addEventListener('click', () => { DEMOS.create.state.tab = b.dataset.ctab; DEMOS.create.state.auto = false; ctl.restart(); })),
    final: (root) => { root.classList.add('is-final'); const tt = $('[data-type-t]', root); if (tt) tt.textContent = D().draftT; $('.cn-site', root)?.classList.add('is-prev'); },
  },
  projects: {
    render: () => html`${appFrame(projScene(), { active: 1 })}${CURSOR}`,
    play: (root, api) => FILM[3].play(root, api).then(() => api.wait(1800)),
    final: (root) => { root.classList.add('is-final'); $$('[data-step]', root).forEach((n) => n.classList.add('is-done')); },
  },
  dev: {
    render: () => {
      const x = D();
      const L = [
        ['<span class="tk-t">&lt;article</span> <span class="tk-a">class</span>=<span class="tk-s">"card"</span><span class="tk-t">&gt;</span>'],
        ['  <span class="tk-t">&lt;img</span> <span class="tk-a">src</span>=<span class="tk-s">"cover.jpg"</span> <span class="tk-a">alt</span>=<span class="tk-s">""</span><span class="tk-t">&gt;</span>'],
        ['  <span class="tk-t">&lt;h3&gt;</span>Nord Lamp<span class="tk-t">&lt;/h3&gt;</span>'],
        ['  <span class="tk-t">&lt;p</span> <span class="tk-a">class</span>=<span class="tk-s">"price"</span><span class="tk-t">&gt;</span>4 900 ₽<span class="tk-t">&lt;/p&gt;</span>'],
        ['<span class="tk-t">&lt;/article&gt;</span>'],
        ['<span class="tk-t">&lt;style&gt;</span>'],
        ['  <span class="tk-p">.card</span> { <span class="tk-p">display</span>: grid; <span class="tk-p">gap</span>: <span class="tk-n">12px</span>; }'],
        ['  <span class="tk-k">@media</span> (<span class="tk-p">max-width</span>: <span class="tk-n">600px</span>) { <span class="tk-p">.card</span> { <span class="tk-p">padding</span>: <span class="tk-n">8px</span>; } }'],
        ['<span class="tk-t">&lt;/style&gt;</span>'],
      ];
      return html`${appFrame(html`<div class="sp-code"><div class="sp-msg sp-msg--me" data-s="q">${x.codeQ}</div>
        <div class="sp-codebox" data-s="box"><div class="sp-codebox__bar"><span>${x.codeFile}</span><i>${icon('copy')}${x.copy}</i><i data-c="dl">${icon('download')}${x.dlFile}</i></div>
        <pre><code>${L.map(([l], i) => html`<span class="cn-line" data-s style="--i:${i}"><em>${i + 1}</em>${raw(l)}</span>`)}</code></pre></div>
        <div class="cn-toast cn-toast--ok" data-s="saved">${icon('check')}<span>${x.dlDone}</span></div></div>`, { active: 2, side: false })}${CURSOR}`;
    },
    play: async (root, api) => {
      await api.wait(500); api.on('[data-s="q"]'); await api.wait(600); api.on('[data-s="box"]');
      await api.steps('.cn-line', 240);
      await api.point('[data-c="dl"]', 700); await api.click('[data-c="dl"]'); api.on('[data-s="saved"]'); await api.wait(2600);
    },
    final: (root) => root.classList.add('is-final'),
  },
  lab: {
    state: { user: false },
    render: () => html`${appFrame(labScene(true), { active: 7, side: false, top: false })}`,
    play: async (root, api) => {
      if (DEMOS.lab.state.user) { await api.wait(60000); return; }
      for (const i of [1, 2, 0]) { await api.wait(2200); setMat(root, i); }
      await api.wait(1200); $('.cn-lab', root)?.classList.add('is-wire'); $('[data-wire]', root)?.classList.add('is-on');
      await api.wait(2000); $('.cn-lab', root)?.classList.remove('is-wire'); $('[data-wire]', root)?.classList.remove('is-on');
    },
    bind: (root, ctl) => {
      const take = () => { DEMOS.lab.state.user = true; ctl.hold(); };
      $$('[data-matb]', root).forEach((b) => b.addEventListener('click', () => { take(); setMat(root, +b.dataset.matb); }));
      $('[data-wire]', root)?.addEventListener('click', (e) => { take(); const on = $('.cn-lab', root).classList.toggle('is-wire'); e.currentTarget.classList.toggle('is-on', on); e.currentTarget.setAttribute('aria-pressed', String(on)); });
      $('[data-light]', root)?.addEventListener('click', (e) => { take(); const on = $('.cn-lab', root).classList.toggle('is-warm'); e.currentTarget.classList.toggle('is-on', on); e.currentTarget.setAttribute('aria-pressed', String(on)); });
    },
    final: (root) => root.classList.add('is-final'),
  },
  collab: {
    render: () => {
      const x = D();
      return html`${appFrame(html`<div class="sp-collab"><div class="sp-thread"><div class="sp-row"><b>${x.thread}</b><small class="sp-online"><i></i>${x.online}</small></div>
          ${x.msgs.map(([who, m, me]) => html`<div class="sp-bubble ${me ? 'is-me' : ''}" data-s><small>${who}</small>${m}</div>`)}
          <span class="cn-dots cn-dots--chat" data-s="dots"><i></i><i></i><i></i></span></div>
        <div class="sp-review"><p class="sp-label">${x.review}</p>
          <div class="sp-review__img cn-review"><img src="images/vertex.jpg" alt="" loading="lazy" decoding="async" /><i class="sp-mark" data-s style="left:62%;top:38%">1</i><i class="sp-mark" data-s style="left:30%;top:64%">2</i>
            <span class="sp-note" data-s style="left:40%;top:12%">${x.comment}</span></div>
          <div class="sp-review__acts"><span class="sp-btn">${x.changes}</span><span class="sp-btn sp-btn--primary">${icon('check')}${x.approve}</span></div></div></div>`, { active: 1, side: false })}`;
    },
    play: async (root, api) => {
      const b = $$('.sp-bubble', root); const marks = $$('.cn-review [data-s]', root);
      await api.wait(600); b[0].classList.add('is-on'); await api.wait(900);
      marks[0].classList.add('is-on'); await api.wait(500); marks[1].classList.add('is-on'); await api.wait(500); marks[2].classList.add('is-on'); await api.wait(500);
      b[1].classList.add('is-on'); await api.wait(700); api.on('[data-s="dots"]'); await api.wait(1400); api.off('[data-s="dots"]');
      b[2].classList.add('is-on'); await api.wait(3200);
    },
    final: (root) => root.classList.add('is-final'),
  },
};
export const DEMO_KINDS = Object.keys(DEMOS);
export const demoBlock = (kind) => html`<div class="cn-demo cn-demo--${kind}" data-cn="${kind}" role="group" aria-label="${K().feats[kind][1]} · ${D().demo}"></div>`;

function demoController(root, kind) {
  const def = DEMOS[kind]; const run = runner(); let held = false; let visible = false;
  const paint = () => {
    root.innerHTML = String(def.render(def.state || {}));
    def.bind?.(root, ctl);
    if (reducedMotion()) def.final(root);
  };
  const loop = () => run.start(root, async (api) => { for (;;) { await def.play(root, api); if (held) return; paint(); await api.wait(200); } });
  const ctl = {
    restart() { run.stop(); held = false; paint(); if (!reducedMotion() && visible) loop(); },
    hold() { held = true; run.stop(); },
    start() { visible = true; if (reducedMotion() || held) return; run.stop(); paint(); loop(); },
    stop() { visible = false; run.stop(); },
    destroy() { run.stop(); },
  };
  paint();
  return ctl;
}

// =====================================================================
// mount: one IntersectionObserver for all demos; pause when the tab is hidden
// =====================================================================
export function mountCinema(main) {
  const ctrls = new Map(); const offs = [];
  DEMOS.ai.state = { web: true }; DEMOS.create.state = { tab: 'doc', auto: true }; DEMOS.lab.state = { user: false };
  const hero = $('[data-cn="hero"]', main);
  if (hero) {
    const run = runner();
    const heroCtl = {
      start() {
        if (reducedMotion()) { hero.classList.add('is-in'); heroFinal(hero); return; }
        requestAnimationFrame(() => hero.classList.add('is-in'));
        run.stop();
        run.start(hero, async (api) => {
          for (;;) {
            await heroLoop(hero, api);
            // fresh state for the next round
            hero.querySelectorAll('[data-s].is-on, [data-cm].is-on').forEach((n) => n.classList.remove('is-on'));
            hero.querySelectorAll('.cn-w-proj [data-step]').forEach((n, i) => n.classList.toggle('is-done', i < 3));
            $('.cn-w-main [data-task="0"]', hero)?.classList.remove('is-done');
            const q = $('[data-q]', hero); if (q) q.textContent = '';
            $('.cn-site', hero)?.classList.remove('is-prev'); api.on('[data-site-tab="code"]'); api.off('[data-site-tab="prev"]');
            await api.wait(300);
          }
        });
      },
      stop() { run.pause(true); },
      resume() { run.pause(false); },
      destroy() { run.stop(); },
    };
    ctrls.set(hero, heroCtl);
    offs.push(bindParallax(hero));
  }
  const film = $('[data-cn="film"]', main);
  if (film) ctrls.set(film, filmController(film));
  $$('[data-cn]', main).forEach((el) => { if (DEMOS[el.dataset.cn]) ctrls.set(el, demoController(el, el.dataset.cn)); });

  const started = new WeakSet();
  const show = (el, on) => {
    const c = ctrls.get(el); if (!c) return;
    el.classList.toggle('is-run', on);
    if (on) { if (c.resume && started.has(el)) c.resume(); else { started.add(el); c.start(); } } else c.stop();
  };
  let io = null;
  if (typeof IntersectionObserver === 'undefined') ctrls.forEach((_, el) => show(el, true));
  else {
    io = new IntersectionObserver((ents) => ents.forEach((en) => show(en.target, en.isIntersecting)), { threshold: 0.25 });
    ctrls.forEach((_, el) => io.observe(el));
  }
  const vis = () => ctrls.forEach((c, el) => { if (document.hidden) c.stop(); else if (el.classList.contains('is-run')) show(el, true); });
  document.addEventListener('visibilitychange', vis);
  return () => { io?.disconnect(); document.removeEventListener('visibilitychange', vis); offs.forEach((f) => f()); ctrls.forEach((c) => c.destroy()); ctrls.clear(); };
}
