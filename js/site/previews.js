// =====================================================================
// AF STUDIO 2B — live product previews for the public website.
// Each preview is real HTML styled like the workspace (follows the site theme), filled with
// clearly labelled demo data. No screenshots, nothing interactive inside is wired to user data.
// =====================================================================
import { getLang } from '../core/i18n.js';
import { html, icon } from '../core/ui.js';
import { wxIcon } from '../core/wx-icons.js';

const D = {
  ru: {
    space: 'Личное пространство', search: 'Поиск…', create: 'Создать', demo: 'Демо',
    nav: ['Обзор', 'Проекты', 'AI-ассистент', 'Документы', 'Файлы', 'Задачи', 'Студия', '3D Lab'],
    greet: 'Добрый день, Анна · 3 активных проекта', welcome: 'Добро пожаловать в AF STUDIO',
    quick: ['Проект', 'AI-чат', 'Документ', 'Сайт', 'Презентация'],
    cont: 'Продолжить работу', tasks: 'Задачи и ближайшие действия',
    projects: [['Интерьер гостиной', 'Концепция', 'concept'], ['Упаковка серии Nord', 'Проверка', 'review'], ['Лендинг кофейни', 'Бриф', 'brief']],
    todo: [['Согласовать рендер, версия 2', true], ['Ответить студии в переписке', false], ['Загрузить референсы освещения', false]],
    aiHist: 'Сегодня', aiChats: ['План запуска лендинга', 'Сценарий ролика 30 сек', 'Письмо клиенту'],
    aiQ: 'Составь план запуска лендинга для кофейни на две недели',
    aiH: 'План запуска на 2 недели',
    aiList: ['Неделя 1 — структура страницы и тексты', 'Неделя 1 — фото меню и интерьера', 'Неделя 2 — вёрстка и формы заявок', 'Неделя 2 — тест, запуск, аналитика'],
    aiTable: [['Этап', 'Срок'], ['Тексты и структура', '3 дня'], ['Дизайн и вёрстка', '5 дней'], ['Запуск', '2 дня']],
    aiSrc: 'Источники', aiMode: 'Создать · План', aiPh: 'Спросите AF AI…',
    prTitle: 'Мои проекты', prStage: 'Стадия проекта',
    stages: ['Заявка', 'Бриф', 'Концепция', 'Производство', 'Проверка', 'Готово'],
    review: 'Согласование · версия 2', comment: 'Свет теплее, как на референсе', approve: 'Принять', changes: 'Нужны правки',
    lab: ['Свет', 'Фон', 'Глина', 'Хром', 'Снимок'], labPanel: 'Материал', labModels: 'Модели', labList: ['Кресло', 'Лампа', 'Часы'],
    docs: 'Документы', docsTabs: ['Все · 6', 'PDF', 'Word', 'Текст'], docsFind: 'Найти документ',
    docsRows: [['Бриф — интерьер гостиной.pdf', 'PDF · 1,2 МБ · Интерьер гостиной'], ['Техзадание лендинга.docx', 'Word · 84 КБ · Лендинг кофейни'], ['Заметки со встречи.txt', 'Текст · 4 КБ · Без проекта'], ['Договор — упаковка Nord.pdf', 'PDF · 640 КБ · Упаковка серии Nord']],
    crFormats: ['Пост', 'Сценарий', 'Письмо', 'Документ', 'План', 'Таблица', 'Код', 'HTML'],
    crDraft: 'Сценарий видео · 30 сек', crParts: [['Хук', '0–3 с · вопрос к зрителю'], ['Сцена 1', '3–12 с · продукт крупным планом'], ['Сцена 2', '12–24 с · как это работает'], ['Финал', '24–30 с · призыв к действию']],
    code: 'Сделай адаптивную карточку товара', codeFile: 'product-card.html', download: 'Скачать файл', copy: 'Копировать',
    thread: 'Упаковка серии Nord', msgs: [['Студия', 'Загрузили вторую версию рендеров — посмотрите, пожалуйста.', false], ['Вы', 'Отлично! Оставил отметки на кадре 3.', true], ['Студия', 'Принято, правки будут завтра.', false]],
    attach: 'render-v2.jpg', online: 'в сети',
  },
  en: {
    space: 'Personal space', search: 'Search…', create: 'Create', demo: 'Demo',
    nav: ['Overview', 'Projects', 'AI Assistant', 'Documents', 'Files', 'Tasks', 'Studio', '3D Lab'],
    greet: 'Good afternoon, Anna · 3 active projects', welcome: 'Welcome to AF STUDIO',
    quick: ['Project', 'AI chat', 'Document', 'Website', 'Presentation'],
    cont: 'Continue working', tasks: 'Tasks and next actions',
    projects: [['Living room interior', 'Concept', 'concept'], ['Nord packaging series', 'Review', 'review'], ['Coffee shop landing', 'Brief', 'brief']],
    todo: [['Approve render, version 2', true], ['Reply to the studio', false], ['Upload lighting references', false]],
    aiHist: 'Today', aiChats: ['Landing launch plan', '30 s video script', 'Email to a client'],
    aiQ: 'Make a two-week launch plan for a coffee shop landing page',
    aiH: 'Two-week launch plan',
    aiList: ['Week 1 — page structure and copy', 'Week 1 — menu and interior photos', 'Week 2 — build and request forms', 'Week 2 — testing, launch, analytics'],
    aiTable: [['Stage', 'Time'], ['Copy and structure', '3 days'], ['Design and build', '5 days'], ['Launch', '2 days']],
    aiSrc: 'Sources', aiMode: 'Create · Plan', aiPh: 'Ask AF AI…',
    prTitle: 'My projects', prStage: 'Project stage',
    stages: ['Request', 'Brief', 'Concept', 'Production', 'Review', 'Done'],
    review: 'Approval · version 2', comment: 'Warmer light, like the reference', approve: 'Approve', changes: 'Request changes',
    lab: ['Light', 'Background', 'Clay', 'Chrome', 'Snapshot'], labPanel: 'Material', labModels: 'Models', labList: ['Chair', 'Lamp', 'Watch'],
    docs: 'Documents', docsTabs: ['All · 6', 'PDF', 'Word', 'Text'], docsFind: 'Find a document',
    docsRows: [['Brief — living room.pdf', 'PDF · 1.2 MB · Living room interior'], ['Landing specification.docx', 'Word · 84 KB · Coffee shop landing'], ['Meeting notes.txt', 'Text · 4 KB · No project'], ['Contract — Nord packaging.pdf', 'PDF · 640 KB · Nord packaging series']],
    crFormats: ['Post', 'Script', 'Email', 'Document', 'Plan', 'Table', 'Code', 'HTML'],
    crDraft: 'Video script · 30 s', crParts: [['Hook', '0–3 s · a question to the viewer'], ['Scene 1', '3–12 s · product close-up'], ['Scene 2', '12–24 s · how it works'], ['Ending', '24–30 s · call to action']],
    code: 'Make a responsive product card', codeFile: 'product-card.html', download: 'Download file', copy: 'Copy',
    thread: 'Nord packaging series', msgs: [['Studio', 'We uploaded the second version of the renders — please take a look.', false], ['You', 'Great! I left markers on frame 3.', true], ['Studio', 'Got it, changes will be ready tomorrow.', false]],
    attach: 'render-v2.jpg', online: 'online',
  },
};
const d = () => D[getLang() === 'en' ? 'en' : 'ru'];
const NAV_IC = ['home', 'projects', 'ai', 'wx:doc', 'files', 'wx:tasks', 'wx:studio', 'lab'];
const ic = (n) => (n.startsWith('wx:') ? wxIcon(n.slice(3)) : icon(n));
const COVERS = ['images/lumina.jpg', 'images/vertex.jpg', 'images/urban.jpg'];

const frame = (body, { side = true, active = 0, label = '' } = {}) => {
  const x = d();
  return html`<div class="sp" role="img" aria-label="${label}">
    <div class="sp-chrome"><i></i><i></i><i></i><span>AF STUDIO</span><em>${x.demo}</em></div>
    <div class="sp-app ${side ? '' : 'sp-app--full'}">
      ${side ? html`<aside class="sp-side">
        <div class="sp-brand"><b>AF</b><span>AF STUDIO</span></div>
        <div class="sp-ws"><span>А</span><b>${x.space}</b></div>
        ${x.nav.map((n, i) => html`<div class="sp-nav ${i === active ? 'is-on' : ''}">${ic(NAV_IC[i])}<span>${n}</span></div>`)}
      </aside>` : ''}
      <div class="sp-main">
        <div class="sp-top"><span class="sp-crumb">${x.space} / <b>${x.nav[active]}</b></span><span class="sp-search">${icon('search')}${x.search}</span><span class="sp-create">${icon('plus')}${x.create}</span><span class="sp-bell">${icon('bell')}</span></div>
        <div class="sp-body">${body}</div>
      </div>
    </div>
  </div>`;
};

function workspace(label) {
  const x = d();
  return frame(html`
    <p class="sp-eyebrow">${x.greet}</p>
    <p class="sp-h">${x.welcome}</p>
    <div class="sp-quick">${x.quick.map((q, i) => html`<span class="sp-chip" style="--i:${i}">${ic(['projects', 'wx:chat', 'wx:doc', 'wx:site', 'wx:slides'][i])}${q}</span>`)}</div>
    <div class="sp-cols">
      <div><p class="sp-label">${x.cont}</p>
        <div class="sp-tiles">${x.projects.map(([n, s, k], i) => html`<div class="sp-tile" style="--i:${i}"><img src="${COVERS[i]}" alt="" loading="lazy" decoding="async" /><span><b>${n}</b><small><i class="sp-dot sp-dot--${k}"></i>${s}</small></span></div>`)}</div></div>
      <div><p class="sp-label">${x.tasks}</p>
        <div class="sp-todo">${x.todo.map(([n, done]) => html`<span class="${done ? 'is-done' : ''}"><i></i>${n}</span>`)}</div></div>
    </div>`, { active: 0, label });
}

function ai(label) {
  const x = d();
  return frame(html`<div class="sp-ai">
    <div class="sp-ai__hist"><span class="sp-new">${icon('plus')}</span><p class="sp-label">${x.aiHist}</p>${x.aiChats.map((c, i) => html`<span class="${i === 0 ? 'is-on' : ''}">${c}</span>`)}</div>
    <div class="sp-ai__chat">
      <div class="sp-msg sp-msg--me" data-tl="0">${x.aiQ}</div>
      <div class="sp-msg sp-msg--ai">
        <b class="sp-ai__h" data-tl="1">${x.aiH}</b>
        <ol>${x.aiList.map((l, i) => html`<li data-tl="${i + 2}">${l}</li>`)}</ol>
        <table data-tl="6">${x.aiTable.map((r, i) => html`<tr>${r.map((c) => (i ? html`<td>${c}</td>` : html`<th>${c}</th>`))}</tr>`)}</table>
        <p class="sp-src" data-tl="7"><span>${x.aiSrc}</span><i>1</i><i>2</i><i>3</i></p>
      </div>
      <div class="sp-composer"><span class="sp-plus">${icon('plus')}</span><span class="sp-mode">${x.aiMode}</span><span class="sp-ph">${x.aiPh}</span><span class="sp-send">${icon('send')}</span></div>
    </div></div>`, { active: 2, label });
}

function projects(label) {
  const x = d();
  return frame(html`
    <div class="sp-row"><p class="sp-h sp-h--sm">${x.prTitle}</p><span class="sp-seg"><i class="is-on">${wxIcon('grid')}</i><i>${wxIcon('list')}</i></span></div>
    <div class="sp-cards">${x.projects.map(([n, s, k], i) => html`<div class="sp-card" style="--i:${i}"><img src="${COVERS[i]}" alt="" loading="lazy" decoding="async" /><b>${n}</b><small><span class="sp-pill sp-pill--${k}">${s}</span></small></div>`)}</div>
    <div class="sp-stage"><p class="sp-label">${x.prStage} · ${x.projects[1][0]}</p>
      <div class="sp-steps">${x.stages.map((s, i) => html`<span class="${i < 4 ? 'is-done' : i === 4 ? 'is-now' : ''}"><i></i>${s}</span>`)}</div></div>`, { active: 1, label });
}

function lab(label) {
  const x = d();
  return frame(html`<div class="sp-lab">
    <div class="sp-lab__stage"><img src="images/aurora.jpg" alt="" loading="lazy" decoding="async" />
      <div class="sp-lab__hud">${x.lab.map((b, i) => html`<span class="${i === 0 ? 'is-on' : ''}">${b}</span>`)}</div></div>
    <div class="sp-lab__panel"><p class="sp-label">${x.labModels}</p>${x.labList.map((m, i) => html`<span class="sp-lab__m ${i === 0 ? 'is-on' : ''}">${icon('lab')}${m}</span>`)}
      <p class="sp-label">${x.labPanel}</p><div class="sp-sw"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="sp-range"><span></span></div></div>
  </div>`, { active: 7, label });
}

function docs(label) {
  const x = d();
  return frame(html`
    <div class="sp-row"><p class="sp-h sp-h--sm">${x.docs}</p><span class="sp-find">${icon('search')}${x.docsFind}</span></div>
    <div class="sp-tabs">${x.docsTabs.map((tb, i) => html`<span class="${i === 0 ? 'is-on' : ''}">${tb}</span>`)}</div>
    <div class="sp-list">${x.docsRows.map(([n, m], i) => html`<div class="sp-li" style="--i:${i}"><span class="sp-li__ico">${wxIcon('doc')}</span><span><b>${n}</b><small>${m}</small></span>${icon('download')}</div>`)}</div>`, { active: 3, label });
}

function create(label) {
  const x = d();
  return frame(html`
    <div class="sp-formats">${x.crFormats.map((f, i) => html`<span class="${i === 1 ? 'is-on' : ''}">${f}</span>`)}</div>
    <div class="sp-draft"><b>${x.crDraft}</b>${x.crParts.map(([k, v], i) => html`<div data-tl="${i}"><span>${k}</span><p>${v}</p></div>`)}</div>`, { active: 6, label });
}

function code(label) {
  const x = d();
  return frame(html`<div class="sp-code">
    <div class="sp-msg sp-msg--me">${x.code}</div>
    <div class="sp-codebox"><div class="sp-codebox__bar"><span>${x.codeFile}</span><i>${icon('copy')}${x.copy}</i><i>${icon('download')}${x.download}</i></div>
      <pre><code><span class="tk-t">&lt;article</span> <span class="tk-a">class</span>=<span class="tk-s">"card"</span><span class="tk-t">&gt;</span>
  <span class="tk-t">&lt;img</span> <span class="tk-a">src</span>=<span class="tk-s">"cover.jpg"</span> <span class="tk-a">alt</span>=<span class="tk-s">""</span><span class="tk-t">&gt;</span>
  <span class="tk-t">&lt;h3&gt;</span>Nord Lamp<span class="tk-t">&lt;/h3&gt;</span>
  <span class="tk-t">&lt;p</span> <span class="tk-a">class</span>=<span class="tk-s">"price"</span><span class="tk-t">&gt;</span>4 900 ₽<span class="tk-t">&lt;/p&gt;</span>
<span class="tk-t">&lt;/article&gt;</span>
<span class="tk-t">&lt;style&gt;</span>
  <span class="tk-p">.card</span> { <span class="tk-p">display</span>: grid; <span class="tk-p">gap</span>: <span class="tk-n">12px</span>; }
  <span class="tk-k">@media</span> (<span class="tk-p">max-width</span>: <span class="tk-n">600px</span>) { … }
<span class="tk-t">&lt;/style&gt;</span></code></pre></div></div>`, { active: 2, label });
}

function collab(label) {
  const x = d();
  return frame(html`<div class="sp-collab">
    <div class="sp-thread"><div class="sp-row"><b>${x.thread}</b><small class="sp-online"><i></i>${x.online}</small></div>
      ${x.msgs.map(([who, m, me], i) => html`<div class="sp-bubble ${me ? 'is-me' : ''}" data-tl="${i}"><small>${who}</small>${m}</div>`)}</div>
    <div class="sp-review"><p class="sp-label">${x.review}</p>
      <div class="sp-review__img"><img src="images/vertex.jpg" alt="" loading="lazy" decoding="async" /><i class="sp-mark" style="left:62%;top:38%">1</i><i class="sp-mark" style="left:30%;top:64%">2</i>
        <span class="sp-note" style="left:44%;top:16%">${x.comment}</span></div>
      <div class="sp-review__acts"><span class="sp-btn">${x.changes}</span><span class="sp-btn sp-btn--primary">${icon('check')}${x.approve}</span></div></div>
  </div>`, { active: 1, label });
}

const KINDS = { workspace, ai, projects, lab, docs, create, code, collab };
export const PREVIEW_KINDS = Object.keys(KINDS);
/** HTML of a preview; `label` is the accessible description of the picture. */
export const preview = (kind, label = '') => (KINDS[kind] || workspace)(label);
