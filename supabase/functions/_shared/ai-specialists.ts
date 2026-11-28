// AF STUDIO Phase 4.2 — specialists: responsibilities, required capabilities, output contracts and validation.
// The server asks the model for a STRICT JSON spec (presentation / spreadsheet / website / document) and validates it;
// the browser turns the validated spec into real files (PPTX, PDF, DOCX, XLSX, CSV, ZIP) with local libraries,
// stores them in the user's workspace and offers downloads. Images come only from real image providers.

export type SpecialistId = 'general' | 'presentation' | 'website' | 'image' | 'document' | 'spreadsheet' | 'research' | 'coding';
export const SPECIALISTS: SpecialistId[] = ['general', 'presentation', 'website', 'image', 'document', 'spreadsheet', 'research', 'coding'];
export interface SpecDef { id: SpecialistId; needs: { tools?: boolean; image_gen?: boolean; reasoning?: boolean; code?: boolean }; tier: 'simple' | 'medium' | 'complex'; formats: string[]; tools: string[]; task: boolean; maxTokens: number; json: boolean }
export const DEFS: Record<SpecialistId, SpecDef> = {
  general:      { id: 'general', needs: {}, tier: 'medium', formats: ['md'], tools: ['web_search', 'attachments'], task: false, maxTokens: 2600, json: false },
  presentation: { id: 'presentation', needs: { reasoning: true }, tier: 'complex', formats: ['pptx', 'pdf'], tools: ['web_search', 'attachments', 'pptx_export', 'charts'], task: true, maxTokens: 8000, json: true },
  website:      { id: 'website', needs: { code: true }, tier: 'complex', formats: ['zip', 'html'], tools: ['attachments', 'preview', 'zip_export'], task: true, maxTokens: 12000, json: true },
  image:        { id: 'image', needs: { image_gen: true }, tier: 'simple', formats: ['png', 'jpg'], tools: ['image_generation'], task: true, maxTokens: 300, json: false },
  document:     { id: 'document', needs: {}, tier: 'complex', formats: ['docx', 'pdf', 'md'], tools: ['web_search', 'attachments', 'docx_export'], task: true, maxTokens: 8000, json: true },
  spreadsheet:  { id: 'spreadsheet', needs: { reasoning: true }, tier: 'complex', formats: ['xlsx', 'csv'], tools: ['attachments', 'xlsx_export', 'formulas', 'charts'], task: true, maxTokens: 8000, json: true },
  research:     { id: 'research', needs: { tools: true }, tier: 'complex', formats: ['md', 'docx', 'pdf'], tools: ['web_search', 'page_reader', 'attachments', 'docx_export'], task: true, maxTokens: 6000, json: true },
  coding:       { id: 'coding', needs: { code: true, tools: true }, tier: 'complex', formats: ['zip', 'md'], tools: ['attachments', 'zip_export'], task: false, maxTokens: 6000, json: false },
};
/** Model ids that are known to be good at code (used to prefer them for website / coding). */
export const isCoder = (id: string) => /code|coder|codestral|devstral|qwen3|qwen-?2\.5-coder|gpt-oss|gpt-4\.1|gpt-5|o[34]|claude|deepseek|kimi|gemini-(2\.5|[3-9])|llama-?3\.3|llama-4/i.test(id);

const JSON_RULE = {
  en: 'Return ONLY one JSON object, no Markdown fences, no comments, no text before or after it. Strings must be valid JSON (escape quotes and new lines).',
  ru: 'Верни ТОЛЬКО один JSON-объект — без ```, без комментариев, без текста до и после. Строки должны быть корректным JSON (экранируй кавычки и переводы строк).',
};
export function specialistPrompt(id: SpecialistId, lang: 'ru' | 'en', extra = ''): string {
  const L = lang;
  const P: Record<SpecialistId, { en: string; ru: string }> = {
    general: { en: '', ru: '' },
    presentation: {
      en: 'You are PRESENTATION AI. Build a complete, consistent presentation from the request (and attached material / web results if given). 6–14 slides unless asked otherwise. Every slide must have real content — no placeholders, no "add your text here". Keep text concise (max 6 bullets, max ~14 words each). Write speaker notes for every content slide. Use a chart only with real or clearly assumed numbers (mark assumptions in notes).',
      ru: 'Ты — PRESENTATION AI. Собери законченную, цельную презентацию по запросу (и по приложенным материалам / результатам поиска, если они есть). 6–14 слайдов, если не просили иначе. Каждый слайд — с настоящим содержанием, никаких заглушек и «введите текст». Текст краткий (до 6 пунктов, до ~14 слов в пункте). Заметки докладчика — для каждого содержательного слайда. Диаграмма — только с реальными или явно оговорёнными допущениями числами (допущения — в заметках).',
    },
    website: {
      en: 'You are WEBSITE & APP AI. Produce a complete, working static project: semantic HTML, responsive CSS, vanilla JavaScript (no build step, no external CDNs unless asked). index.html must open directly in a browser. Accessible markup, mobile first. No lorem ipsum: write real copy for the described business. If the user asks for changes to an existing project, return the full updated files.',
      ru: 'Ты — WEBSITE & APP AI. Сделай законченный рабочий статический проект: семантический HTML, адаптивный CSS, vanilla JavaScript (без сборки и внешних CDN, если не просили). index.html открывается прямо в браузере. Доступная разметка, сначала мобильная версия. Без lorem ipsum — настоящие тексты под описанный бизнес. Если просят изменить существующий проект — верни полные обновлённые файлы.',
    },
    image: {
      en: 'You are IMAGE AI. Turn the request into ONE precise image-generation prompt in English: subject, composition, style, lighting, colours, camera / medium, mood. Max 90 words. Output only the prompt text.',
      ru: 'Ты — IMAGE AI. Преврати запрос в ОДИН точный промпт для генерации изображения на английском: объект, композиция, стиль, свет, цвета, камера / техника, настроение. До 90 слов. Выведи только текст промпта.',
    },
    document: {
      en: 'You are DOCUMENT AI. Write a complete professional document (report, proposal, letter, guide, summary …) in the requested language and tone. Real content, logical sections, tables where they help. No placeholders except clearly marked fields like [Client name] when data is unknown.',
      ru: 'Ты — DOCUMENT AI. Напиши законченный профессиональный документ (отчёт, коммерческое предложение, письмо, инструкция, резюме …) на нужном языке и в нужном тоне. Настоящее содержание, логичные разделы, таблицы там, где помогают. Без заглушек, кроме явно помеченных полей вроде [Название клиента], если данных нет.',
    },
    spreadsheet: {
      en: 'You are SPREADSHEET AI. Design a useful workbook: clear headers, realistic rows, correct Excel formulas (A1 notation, English function names, without the leading "=") for totals and derived columns, number formats. Mark assumed data in a "Notes" sheet. If the user attached data, use it.',
      ru: 'Ты — SPREADSHEET AI. Спроектируй полезную книгу: понятные заголовки, реалистичные строки, корректные формулы Excel (A1, английские имена функций, без ведущего «=») для итогов и вычисляемых столбцов, форматы чисел. Допущения — на листе «Notes». Если пользователь приложил данные — используй их.',
    },
    research: {
      en: 'You are RESEARCH AI. Using ONLY the numbered web results and attachments provided, write a structured research report: key findings, comparison where relevant, open questions, and a conclusion. Every factual sentence must cite sources as [n]. Say plainly where sources disagree or are missing.',
      ru: 'Ты — RESEARCH AI. Опираясь ТОЛЬКО на пронумерованные результаты поиска и вложения, напиши структурированный исследовательский отчёт: ключевые выводы, сравнение, если уместно, открытые вопросы и заключение. Каждое фактическое утверждение — со ссылкой [n]. Прямо пиши, где источники расходятся или данных нет.',
    },
    coding: {
      en: 'You are CODING AI. Senior engineer: correct, minimal, well-structured code with tests when useful. Explain decisions briefly. Put every file in its own fenced block with the language tag and the file path as a comment on the first line. Never claim you executed code.',
      ru: 'Ты — CODING AI. Опытный инженер: корректный, минимальный, хорошо структурированный код, тесты — когда полезно. Кратко объясняй решения. Каждый файл — в отдельном блоке ``` с языком и путём файла комментарием в первой строке. Никогда не утверждай, что запускал код.',
    },
  };
  const schema: Partial<Record<SpecialistId, string>> = {
    presentation: '{"title": string, "subtitle": string, "theme": {"bg": "#RRGGBB", "fg": "#RRGGBB", "accent": "#RRGGBB", "font": "Inter|Arial|Georgia"}, "slides": [ {"layout": "title|section|bullets|two_column|chart|quote|closing", "title": string, "subtitle"?: string, "bullets"?: [string], "left"?: [string], "right"?: [string], "quote"?: string, "author"?: string, "chart"?: {"type": "bar|line|pie", "labels": [string], "series": [{"name": string, "values": [number]}]}, "notes": string} ]}',
    website: '{"name": string, "description": string, "files": [ {"path": "index.html|styles.css|script.js|…", "content": string} ], "entry": "index.html"}',
    document: '{"title": string, "subtitle"?: string, "blocks": [ {"type": "heading", "level": 1|2|3, "text": string} | {"type": "paragraph", "text": string} | {"type": "bullets", "items": [string]} | {"type": "numbered", "items": [string]} | {"type": "table", "header": [string], "rows": [[string]]} | {"type": "quote", "text": string} ]}  (inline **bold** and *italic* are allowed inside text)',
    research: '{"title": string, "summary": string, "blocks": [ same block types as a document ], "sources_used": [number] }',
    spreadsheet: '{"title": string, "sheets": [ {"name": string (max 31 chars), "columns": [ {"header": string, "width"?: number, "format"?: "text|number|integer|currency|percent|date"} ], "rows": [[string|number|null|{"f": "SUM(B2:B10)"}]], "freeze_header"?: true, "chart"?: {"type": "bar|line|pie", "title": string, "label_col": number, "value_cols": [number]} } ]}',
  };
  const s = P[id][L];
  if (!s) return '';
  return [s, schema[id] ? (L === 'en' ? 'OUTPUT FORMAT (JSON schema): ' : 'ФОРМАТ ВЫВОДА (схема JSON): ') + schema[id] : '', DEFS[id].json ? JSON_RULE[L] : '', extra.trim() ? (L === 'en' ? 'Administrator instructions: ' : 'Инструкции администратора: ') + extra.trim().slice(0, 4000) : ''].filter(Boolean).join('\n\n');
}

/** First JSON object in a model answer (handles ``` fences and leading text). */
export function extractJson(text: string): unknown | null {
  const s = String(text || '').replace(/^\uFEFF/, '');
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  const cands = [fence?.[1], s];
  for (const c of cands) {
    if (!c) continue;
    const i = c.indexOf('{'); const j = c.lastIndexOf('}');
    if (i < 0 || j <= i) continue;
    try { return JSON.parse(c.slice(i, j + 1)); } catch { /* next */ }
  }
  return null;
}

const str = (v: unknown, n = 2000) => (typeof v === 'string' ? v.trim().slice(0, n) : typeof v === 'number' ? String(v) : '');
const arr = (v: unknown, n = 50) => (Array.isArray(v) ? v.slice(0, n) : []);
const hex = (v: unknown, d: string) => (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v.trim()) ? '#' + v.trim().replace('#', '').toUpperCase() : d);
const PLACEHOLDER = /lorem ipsum|ваш текст|your text here|add (your )?text|введите текст|placeholder|TODO/i;
const BLOCK_TYPES = ['heading', 'paragraph', 'bullets', 'numbered', 'table', 'quote'];

function cleanBlocks(v: unknown) {
  return arr(v, 400).map((b: any) => {
    const type = BLOCK_TYPES.includes(b?.type) ? b.type : null; if (!type) return null;
    if (type === 'heading') return { type, level: [1, 2, 3].includes(b.level) ? b.level : 2, text: str(b.text, 300) };
    if (type === 'paragraph' || type === 'quote') return { type, text: str(b.text, 6000) };
    if (type === 'bullets' || type === 'numbered') return { type, items: arr(b.items, 60).map((x) => str(x, 1200)).filter(Boolean) };
    return { type, header: arr(b.header, 20).map((x) => str(x, 200)), rows: arr(b.rows, 300).map((r) => arr(r, 20).map((x) => str(x, 600))) };
  }).filter((b: any) => b && (b.text || b.items?.length || b.rows?.length));
}

/** Validates and normalises a spec. Returns { ok, spec } or { ok: false, problems } (problems go into one repair request). */
export function validateSpec(id: SpecialistId, raw: unknown): { ok: boolean; spec?: any; problems?: string[] } {
  const o = (raw && typeof raw === 'object' ? raw : null) as any;
  const problems: string[] = [];
  if (!o) return { ok: false, problems: ['not a JSON object'] };
  if (id === 'presentation') {
    const slides = arr(o.slides, 40).map((s: any) => ({
      layout: ['title', 'section', 'bullets', 'two_column', 'chart', 'quote', 'closing'].includes(s?.layout) ? s.layout : 'bullets',
      title: str(s?.title, 200), subtitle: str(s?.subtitle, 300), bullets: arr(s?.bullets, 8).map((x) => str(x, 240)).filter(Boolean),
      left: arr(s?.left, 8).map((x) => str(x, 240)).filter(Boolean), right: arr(s?.right, 8).map((x) => str(x, 240)).filter(Boolean),
      quote: str(s?.quote, 600), author: str(s?.author, 120), notes: str(s?.notes, 3000),
      chart: s?.chart && Array.isArray(s.chart.labels) && Array.isArray(s.chart.series) ? {
        type: ['bar', 'line', 'pie'].includes(s.chart.type) ? s.chart.type : 'bar', labels: arr(s.chart.labels, 24).map((x) => str(x, 60)),
        series: arr(s.chart.series, 6).map((x: any) => ({ name: str(x?.name, 60), values: arr(x?.values, 24).map((n) => (Number.isFinite(Number(n)) ? Number(n) : 0)) })),
      } : null,
    }));
    if (slides.length < 3) problems.push('at least 3 slides are required');
    slides.forEach((s, i) => {
      if (!s.title) problems.push(`slide ${i + 1} has no title`);
      if (['bullets'].includes(s.layout) && !s.bullets.length) problems.push(`slide ${i + 1} (bullets) has no bullets`);
      if (s.layout === 'chart' && (!s.chart || !s.chart.labels.length || !s.chart.series.length)) { s.layout = 'bullets'; if (!s.bullets.length) problems.push(`slide ${i + 1} chart has no data`); }
      if (PLACEHOLDER.test([s.title, ...s.bullets, s.subtitle].join(' '))) problems.push(`slide ${i + 1} contains placeholder text`);
    });
    const theme = { bg: hex(o.theme?.bg, '#111113'), fg: hex(o.theme?.fg, '#ECECEA'), accent: hex(o.theme?.accent, '#D2A57A'), font: ['Inter', 'Arial', 'Georgia'].includes(o.theme?.font) ? o.theme.font : 'Arial' };
    const spec = { title: str(o.title, 200) || slides[0]?.title || 'Presentation', subtitle: str(o.subtitle, 300), theme, slides };
    return problems.length ? { ok: false, problems, spec } : { ok: true, spec };
  }
  if (id === 'website') {
    const files = arr(o.files, 30).map((f: any) => ({ path: str(f?.path, 120).replace(/^\/+/, '').replace(/\.\.+/g, '.'), content: typeof f?.content === 'string' ? f.content.slice(0, 400_000) : '' }))
      .filter((f) => /^[\w\-./]{1,120}$/.test(f.path) && f.content);
    if (!files.some((f) => f.path === 'index.html')) problems.push('index.html is missing');
    const idx = files.find((f) => f.path === 'index.html');
    if (idx && !/<html[\s>]/i.test(idx.content)) problems.push('index.html is not a full HTML document');
    if (files.some((f) => /lorem ipsum/i.test(f.content.slice(0, 40000)))) problems.push('lorem ipsum text found — write real copy');
    const spec = { name: str(o.name, 80) || 'site', description: str(o.description, 400), entry: 'index.html', files };
    return problems.length ? { ok: false, problems, spec } : { ok: true, spec };
  }
  if (id === 'document' || id === 'research') {
    const blocks = cleanBlocks(o.blocks);
    if (blocks.length < 3) problems.push('the document needs at least 3 blocks of real content');
    if (blocks.some((b: any) => PLACEHOLDER.test(JSON.stringify(b)))) problems.push('placeholder text found');
    const spec: any = { title: str(o.title, 200) || 'Document', subtitle: str(o.subtitle, 300), blocks };
    if (id === 'research') { spec.summary = str(o.summary, 3000); spec.sources_used = arr(o.sources_used, 40).map(Number).filter(Number.isFinite); }
    return problems.length ? { ok: false, problems, spec } : { ok: true, spec };
  }
  if (id === 'spreadsheet') {
    const FMT = ['text', 'number', 'integer', 'currency', 'percent', 'date'];
    const sheets = arr(o.sheets, 10).map((s: any, i: number) => ({
      name: (str(s?.name, 31).replace(/[\\/?*[\]:]/g, ' ') || 'Sheet' + (i + 1)),
      columns: arr(s?.columns, 40).map((c: any) => ({ header: str(c?.header ?? c, 120), width: Number(c?.width) > 3 && Number(c?.width) < 80 ? Number(c.width) : null, format: FMT.includes(c?.format) ? c.format : 'text' })),
      rows: arr(s?.rows, 5000).map((r) => arr(r, 40).map((v: any) => (v && typeof v === 'object' && typeof v.f === 'string' ? { f: v.f.replace(/^=/, '').slice(0, 500) } : typeof v === 'number' && Number.isFinite(v) ? v : v == null ? null : str(v, 2000)))),
      freeze_header: s?.freeze_header !== false,
      chart: s?.chart && Array.isArray(s.chart.value_cols) ? { type: ['bar', 'line', 'pie'].includes(s.chart.type) ? s.chart.type : 'bar', title: str(s.chart.title, 120), label_col: Number(s.chart.label_col) || 0, value_cols: arr(s.chart.value_cols, 6).map(Number).filter(Number.isFinite) } : null,
    }));
    if (!sheets.length) problems.push('no sheets');
    sheets.forEach((s, i) => { if (!s.columns.length) problems.push(`sheet ${i + 1} has no columns`); if (!s.rows.length) problems.push(`sheet ${i + 1} has no rows`); });
    const spec = { title: str(o.title, 200) || 'Workbook', sheets };
    return problems.length ? { ok: false, problems, spec } : { ok: true, spec };
  }
  return { ok: true, spec: o };
}

/** Task title for the results area. */
export const taskTitle = (id: SpecialistId, message: string) => String(message || '').replace(/\s+/g, ' ').trim().slice(0, 90) || id;
