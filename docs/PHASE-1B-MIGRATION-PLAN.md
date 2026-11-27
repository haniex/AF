# AF STUDIO — Phase 1B: план внедрения Vite

Дата: 27.11.2026. Репозиторий: `haniex/AF`, рабочая ветка `phase-1b-vite`.
Публичный адрес: `https://haniex.github.io/AF/` (подпуть `/AF/`, не корень домена).

Документ написан **до** изменений, по итогам аудита архива `AF-STUDIO-phase-1A.zip`.
Контрольные суммы всех 154 исходных файлов: `docs/PHASE-1B-BASELINE.sha256`.

---

## 1. Исходное состояние (аудит)

### 1.1 Структура

```
/                       ← корень репозитория = корень сайта (GitHub Pages «Deploy from branch», main, /)
├── index.html          ← клиентская платформа (точка входа js/main.js)
├── admin.html          ← AF Admin (точка входа js/admin/main.js)
├── project.html        ← старый адрес project.html?id=… → редирект (js/legacy-redirect.js)
├── 404.html            ← GitHub Pages: любой неизвестный путь → index.html#/…; inline-скрипт с хешем в CSP
├── .nojekyll
├── favicon.svg, favicon-16x16.png, favicon-32x32.png, apple-touch-icon.png
├── css/   (9 файлов: tokens, base, components, shell, pages, settings, ai, public, mobile)
├── images/ (21 jpg — обложки и кадры портфолио)
├── js/    (61 модуль ES; без сборки, браузер грузит их напрямую)
│   ├── main.js, config.js, boot-watchdog.js (classic), legacy-redirect.js (classic)
│   ├── admin/ app/ auth/ components/ core/ data/ lib/ views/
├── supabase/  (migrations, functions на Deno, dashboard-копии, email-templates, SQL-проверки)
├── tests/     (unit.test.mjs на node:test; mobile/ — Playwright)
├── tools/     (ci/static-checks.cjs, build-edge-dashboard.cjs)
├── docs/
└── .github/workflows/ci.yml
```

`package.json` **отсутствует**: npm-зависимостей нет, менеджер пакетов не зафиксирован.
Playwright по инструкции ставится разово командой `npm i -D @playwright/test`, то есть де-факто менеджер — **npm**.

### 1.2 Точки входа и модули

| Страница | Модульный вход | Классические скрипты | CSS |
|---|---|---|---|
| `index.html` | `js/main.js` (+ `<link rel=modulepreload href=js/main.js>`) | `js/boot-watchdog.js`, GSAP + ScrollTrigger из cdnjs (с SRI) | 9 файлов по порядку |
| `admin.html` | `js/admin/main.js` | `js/boot-watchdog.js`, GSAP (с SRI) | 7 файлов (без ai.css, public.css) |
| `project.html` | — | `js/legacy-redirect.js` | — |
| `404.html` | — | inline-скрипт (хеш в CSP) | — |

- 38 динамических импортов с литеральными путями (`() => import('./views/…')`): маршруты обеих частей и ленивые модули. Ещё 8 вычисляемых импортов в 3D Lab (`import(\`${CDN}/+esm\`)`, `import(ESM(…))`) — это CDN.
- Внешние зависимости — **только CDN, в рантайме**:
  - `@supabase/supabase-js@2.119.2` — статический `import … from 'https://cdn.jsdelivr.net/…/+esm'` (js/lib/supabase.js);
  - Three.js r170 — `import(\`${CDN}/+esm\`)` и аддоны через функцию `ESM()` (js/views/lab.js), декодер Draco с jsDelivr;
  - Three.js r134 — классический скрипт `loadThree()` (js/core/ui.js);
  - GSAP 3.12.5 — `<script>` в HTML; jsPDF 2.5.1 — `loadScript()` с SRI (moodboard);
  - демо-модели glTF — jsDelivr / raw.githubusercontent, зафиксированы на коммите.
- `import.meta`, `new URL(…, import.meta.url)`, Web Workers, локальные `fetch('…')` — **не используются**.

### 1.3 Пути

- В CSS нет ни одного `url(…)` и `@import`. Шрифт Inter — Google Fonts по абсолютному URL.
- Картинки портфолио — **строки в коде** (`"images/aurora.jpg"` в js/data/works.js, плюс такие же пути могут лежать в БД). `isExternal()` в js/lib/supabase.js считает `images/…` локальным файлом репозитория. Сборщик такие строки не видит.
- Переходы между страницами — относительные (`href="admin.html"`, `location.replace('index.html')`).
- Адрес сайта для писем Auth вычисляется в рантайме: `location.origin + location.pathname` без имени файла (js/config.js, `SITE_URL: ''`). От структуры каталогов не зависит, пока `index.html` лежит в корне сайта.
- Маршрутизация — hash (`#/overview`, `#/projects/:id`), сервер видит только `index.html` / `admin.html`.

### 1.4 Авторизация, Storage, Supabase

- Клиент Supabase: PKCE, `detectSessionInUrl`, своё хранилище («запомнить меня»: localStorage/sessionStorage), ключ `af-studio-auth`.
- Возвраты из писем: `index.html?flow=confirm`, `index.html?flow=recovery`, OAuth → `index.html`.
- Storage: приватные бакеты, короткоживущие signed URL. Загрузки — через supabase-js.
- В `js/config.js` только URL проекта и **publishable**-ключ (публичный по замыслу, защищён RLS). Секретов во фронтенде нет.

### 1.5 CI и публикация

- `.github/workflows/ci.yml` (Phase 1A): задача `web` — unit-тесты, `static-checks` (syntax/imports/secrets/security), `build-edge-dashboard --check`; задача `edge` — `deno test`, `deno check` (информационно).
- Публикация: GitHub Pages из ветки `main`, корень. Сборки нет — что в репозитории, то и на сайте.

### 1.6 Замечания по архиву (не влияют на Vite, в Phase 1B не исправляются)

- В архиве адрес по умолчанию в `tests/mobile/mobile.spec.mjs` и ссылка в `supabase/email-templates/reset-password.html` всё ещё `AF-STUDIO`, хотя в отчёте Phase 1A записано, что они переведены на `AF`. Похоже, архив собран за несколько минут до финальных правок. Нужно сверить с тем, что реально лежит в `main`.
- `deno check` в CI информационный (решение Phase 1A).

---

## 2. Решения по миграции

| # | Решение | Почему |
|---|---|---|
| D1 | **npm** + `package-lock.json` | Единственный менеджер, уже упоминаемый в проекте (Playwright). |
| D2 | **Vite 7.3.7**, точная версия, только `devDependencies` | Поддерживаемая ветка (получает исправления безопасности), сборка на Rollup с проверенным поведением. Vite 8 (Rolldown) — отдельный шаг позже. Требует Node 20.19+ / 22.12+. |
| D3 | Сторонние библиотеки **остаются на CDN** | Требование «сохрани импорты и зависимости». Vite оставляет `https://`-импорты внешними. Перенос supabase-js/three в npm — отдельная задача с отдельным тестированием. |
| D4 | Исходники **остаются на месте** (`root` = корень репозитория) | Без перестройки каталогов. Старый способ публикации (из ветки) продолжает работать с того же дерева, что делает откат тривиальным. |
| D5 | Входы сборки: `index.html`, `admin.html` | Две модульные страницы. `404.html` и `project.html` модулей не содержат и копируются **байт-в-байт** (у 404.html хеш inline-скрипта в CSP). |
| D6 | **CSS не бандлится**: 9 файлов копируются как есть и подключаются в том же порядке | При сборке двух страниц Vite вынес бы общие стили в общий файл, и `mobile.css` оказался бы раньше `ai.css`/`public.css`. Каскад, а значит и мобильная вёрстка, могли бы измениться. Минификация CSS — позже, после визуальной регрессии. |
| D7 | Копируются как есть: `images/`, `css/`, `js/boot-watchdog.js`, `js/legacy-redirect.js`, иконки, `404.html`, `project.html`, `.nojekyll` | На них ссылаются строками в рантайме или из классических скриптов, которые Vite не обрабатывает. |
| D8 | `base: '/AF/'` | Подпуть GitHub Pages. Хешированные чанки грузятся по `/AF/assets/…`. |
| D9 | `appType: 'mpa'` | Как на GitHub Pages: неизвестный путь не подменяется на index.html (на Pages его обрабатывает 404.html). |
| D10 | Ручной `<link rel="modulepreload" href="js/main.js">` убирается **только из собранного HTML** | Vite сам ставит modulepreload для своих чанков. Ручная ссылка указывала бы на несобранный файл. Исходный `index.html` не меняется. |
| D11 | Публикация из `dist` — **отдельный workflow, только ручной запуск** с подтверждением `DEPLOY` и только из `main` | Production не переключается сам. Пока источник Pages = «Deploy from branch», шаг деплоя не сработает вообще. |
| D12 | `"type": "module"` в package.json | Код в `js/` — ES-модули. Без этого Node при появлении package.json печатает предупреждение и угадывает формат. Файлы `tools/*.cjs` остаются CommonJS по расширению. |

## 3. Структура после внедрения

```
/ (без перемещений)
├── package.json            NEW  scripts dev/build/preview/test/check/…; devDependencies: vite, @playwright/test
├── package-lock.json       NEW  создаётся владельцем один раз (npm install) — в этой среде нет доступа к npm
├── vite.config.js          NEW  base /AF/, два HTML-входа, копирование статики, CSS как есть
├── tools/ci/verify-dist.cjs NEW проверка dist: страницы, пути, порядок CSS, CDN, секреты, серверный код
├── tests/e2e/              NEW  Playwright smoke для /AF/ (preview, dev, production)
├── .github/workflows/ci.yml       CHANGED  + задача build (npm ci → test → build → verify)
├── .github/workflows/pages.yml    NEW      ручная публикация dist (не включена)
├── .github/workflows/lockfile.yml NEW      генерация package-lock.json в GitHub при загрузке в ветку (ничего не коммитит)
├── .gitignore                     CHANGED  + dist/
├── docs/PHASE-1B-*.md             NEW
└── dist/  (не в git)  index.html admin.html 404.html project.html .nojekyll
                       assets/  (хешированные чанки JS + иконки)
                       css/ images/ js/boot-watchdog.js js/legacy-redirect.js favicon*
```

Не меняются: все `js/**`, `css/**`, `index.html`, `admin.html`, `404.html`, `project.html`, `supabase/**`, `tests/unit.test.mjs`, `tests/mobile/**`, `tools/ci/static-checks.cjs`, `tools/build-edge-dashboard.cjs`.

## 4. Потенциальные проблемы и меры

| Риск | Мера / проверка |
|---|---|
| Картинки по строковым путям не попадут в dist | Копирование `images/` + проверка: каждый путь из works.js существует в dist |
| Порядок CSS изменится | CSS не бандлится. verify-dist сравнивает порядок `<link>` в dist с исходным HTML |
| Неверный base → 404 на чанки | verify-dist: все локальные ссылки в HTML и чанках существуют в dist. Smoke-тест открывает именно `/AF/` |
| CDN-импорты Supabase/Three потеряются или их попытаются бандлить | verify-dist ищет в чанках точные URL supabase-js@2.119.2 и three@0.170.0 |
| Динамические импорты с шаблоном (`${CDN}`) | Vite выводит предупреждение «cannot be analyzed» и оставляет их как есть. Ожидаемо, код не меняется |
| CSP (`script-src 'self'`) | Vite не добавляет inline-скриптов. verify-dist проверяет, что их нет, и что мета-CSP в dist совпадает с исходной |
| Классический boot-watchdog не попадёт в dist | Копируется. verify-dist проверяет файл и совпадение байтов |
| Секреты/серверный код в dist | В dist не попадает ничего, кроме перечисленного. verify-dist: правила секретов из static-checks + маркеры серверного кода + запрет `.ts/.sql/.toml/.md/.map` и каталогов supabase/docs/tests/tools |
| Redirect URL в Supabase | Не меняются: `index.html` остаётся в корне сайта (`https://haniex.github.io/AF/index.html`) |
| HMR в `npm run dev` блокируется CSP в отдельных браузерах | На работу приложения не влияет: после правки — ручная перезагрузка |
| Рост кеша: старый сайт без хешей → Ctrl+Shift+R | Плюс Vite: имена чанков меняются при каждой правке. CSS пока без хешей, как раньше |
| Node 20 в существующей задаче `web` | Не трогаем. Новая задача `build` — Node 22 LTS (Vite 7 требует 20.19+) |

## 5. Совместимость с GitHub Pages

1. До переключения сайт продолжает публиковаться **как сейчас** — из ветки, без сборки. Исходники не перемещены, поэтому старый способ работает с новым деревом.
2. Новый workflow `pages.yml` собирает и проверяет `dist`, затем публикует его через `actions/deploy-pages`. Запускается **только вручную** из `main` со словом `DEPLOY`.
3. Переключение (делает владелец, после зелёного CI и smoke-теста на preview): Settings → Pages → Source: **GitHub Actions** → Actions → «Deploy to GitHub Pages» → Run workflow → `DEPLOY`.
4. Адрес сайта не меняется (`/AF/`), настройки Supabase Auth не меняются.

## 6. Откат

Подробно: `docs/PHASE-1B-ROLLBACK.md`. Кратко:
- **До слияния** — удалить ветку `phase-1b-vite`. В `main` ничего не изменилось.
- **После слияния, до переключения Pages** — сайт по-прежнему из ветки. Новые файлы на него не влияют. При необходимости `git revert` merge-коммита.
- **После переключения Pages** — Settings → Pages → Source: **Deploy from branch** (`main`, `/`). Сайт снова отдаётся без сборки через 1–2 минуты. Код откатывать не обязательно.

## 7. Критическая неопределённость?

Блокирующих неопределённостей, требующих решения владельца **до** начала работ, нет. Все спорные моменты (CDN или npm, CSS, публикация) решены в сторону «ничего не менять в поведении».

Ограничение среды, а не неопределённость: в среде, где готовится Phase 1B, **нет доступа к реестру npm и нельзя запускать процессы**. Поэтому `npm install`, `npm run build/dev/preview`, Playwright и unit-тесты здесь не выполнялись. Это фиксируется в `PHASE-1B-TEST-RESULTS.md`, и этап **не объявляется завершённым** до прогона у владельца или в CI.
