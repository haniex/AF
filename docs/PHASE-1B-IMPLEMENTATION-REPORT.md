# AF STUDIO — Phase 1B: отчёт о внедрении Vite

Дата: 27.11.2026. Репозиторий `haniex/AF`, ветка **`phase-1b-vite`**. Адрес: `https://haniex.github.io/AF/`.
Связанные документы: `PHASE-1B-MIGRATION-PLAN.md` (план, написан до изменений) · `PHASE-1B-TEST-RESULTS.md` · `PHASE-1B-ROLLBACK.md`.

> **Статус: подготовлено, не завершено.** Все файлы миграции готовы и частично проверены, см. TEST-RESULTS §1.
> Настоящие `npm ci`, `vite build`, dev/preview, unit-тесты и Playwright в среде подготовки запустить было невозможно: нет доступа к npm, запуск процессов запрещён.
> Production не менялся и не изменится, пока вы сами не переключите GitHub Pages.

## Суть изменений

- Vite собирает **только наши ES-модули** двух страниц (`index.html` → `js/main.js`, `admin.html` → `js/admin/main.js`) в хешированные чанки `dist/assets/`. Маршруты остаются ленивыми чанками.
- Всё, что браузер запрашивает по имени, копируется в `dist` **байт-в-байт**: 9 CSS-файлов (порядок ссылок тот же), `images/`, `js/boot-watchdog.js`, `js/legacy-redirect.js`, `404.html`, `project.html`, `.nojekyll`, иконки.
- Сторонние библиотеки **остаются на CDN** с теми же закреплёнными версиями: supabase-js 2.119.2, three r170/r134, GSAP 3.12.5, jsPDF 2.5.1.
- `base: '/AF/'`, `appType: 'mpa'`.
- **Ни один файл приложения не изменён**: `js/**`, `css/**`, 4 HTML-страницы, `supabase/**`, тесты Phase 1A.
- Старая публикация из ветки продолжает работать. Новая (из `dist`) — отдельный ручной workflow.

## 1. Изменённые файлы

| Файл | Что изменено |
|---|---|
| `.github/workflows/ci.yml` | + задача **build**: Node 22 → проверка наличия lockfile → `npm ci` → `npm test` → `npm run build` → `npm run verify:dist` → dist как артефакт на 7 дней. Задача `edge`: + `DENO_NO_PACKAGE_JSON=1`, чтобы Deno игнорировал новый package.json и вёл себя как в Phase 1A. Задача `web` не тронута |
| `.gitignore` | + `dist/`, `tests/e2e/report.json`, `playwright-report/` |

## 2. Добавленные файлы

| Файл | Назначение |
|---|---|
| `package.json` | npm-проект, `"type": "module"`, `engines.node >=20.19`, scripts, 2 devDependencies |
| `vite.config.js` | Конфигурация Vite: base, входы, 3 небольших плагина (CSS как есть, удаление ручного modulepreload из собранного HTML, копирование статики) |
| `tools/ci/verify-dist.cjs` | Проверка готового dist без зависимостей: страницы, CSP, `<body>`, порядок CSS, SRI, единственный вход, все локальные ссылки и импорты чанков, base, CDN-адреса, побайтное копирование статики, картинки портфолио, секреты, серверный код, лишние файлы |
| `tests/e2e/vite-smoke.spec.mjs`, `tests/e2e/playwright.config.mjs` | Smoke-тест по `/AF/`: preview (по умолчанию), dev или GitHub Pages (`AF_URL`). Гостевые маршруты, project.html, admin.html, 404 (только на Pages). С тестовыми аккаунтами — все маршруты кабинета и админки, восстановление сессии, 3D Lab. Собирает ошибки JS, консоли и сети в `tests/e2e/report.json` |
| `.github/workflows/pages.yml` | Публикация `dist` на GitHub Pages: **только вручную**, только из `main`, только с подтверждением `DEPLOY`. Повторяет все проверки до деплоя |
| `.github/workflows/lockfile.yml` | Помощник (запускается сам при загрузке package.json в ветку `phase-1b-vite`): генерирует `package-lock.json` в GitHub Actions и отдаёт его как артефакт. Ничего не коммитит |
| `docs/PHASE-1B-*.md` (4) | План, отчёт, результаты проверок, откат |
| `docs/PHASE-1B-BASELINE.sha256` | Контрольные суммы всех 154 файлов Phase 1A до изменений |

## 3. Зависимости

Раньше npm-зависимостей не было. Добавлены **только devDependencies**, в браузер они не попадают:

| Пакет | Версия | Зачем |
|---|---|---|
| `vite` | **7.3.7** (точно) | Сборка. Ветка 7.3 получает исправления безопасности. Выбрана вместо 8.x: сборщик Rollup с проверенным поведением, переход на Vite 8 (Rolldown) — отдельный шаг. Требует Node 20.19+ / 22.12+ |
| `@playwright/test` | **1.55.0** (точно) | Уже использовался в `tests/mobile`, раньше ставился вручную. Теперь закреплён в lockfile |

Runtime-зависимости (CDN) не менялись. Ничего не обновлялось «заодно».
`package-lock.json` создаётся один раз (раздел «Порядок выкладки», шаг 3) и дальше коммитится.

## 4. Какие команды реально выполнялись

В среде подготовки **не было shell, npm и сети до npm**. Выполнялось только следующее:
- распаковка архива Phase 1A, расчёт SHA-256 всех файлов, побайтное сравнение исходников до и после;
- `tools/ci/static-checks.cjs` (без изменений) → `run(root, ['imports','secrets','security'])` на полном новом дереве;
- загрузка `vite.config.js` в Node VM и ручной вызов его плагинов на реальных `index.html` / `admin.html`, а также копирование статики во временную папку;
- `tools/ci/verify-dist.cjs` на имитации dist: корректной и с 9 намеренными поломками;
- синтаксический разбор новых `.js/.mjs`, парсинг `package.json` и трёх workflow (YAML).

**Не выполнялись:** `npm install`, `npm ci`, `npm run build`, `npm run dev`, `npm run preview`, `node --test`, `static-checks syntax`, `build-edge-dashboard --check`, `deno test/check`, Playwright, открытие сайта в браузере.

## 5. Какие тесты пройдены

- static-checks: imports (61 файл), secrets (138 файлов), security (65 файлов) — 0 замечаний.
- Плагины Vite на реальных страницах: порядок CSS сохраняется (9 и 7), остальной HTML не меняется, копируется 39 статических файлов.
- verify-dist: зелёный на корректной имитации, ловит все 9 поломок.
- 108 исходных файлов приложения, тестов, инструментов и Supabase побайтно идентичны Phase 1A.

## 6. Какие тесты не удалось выполнить

Все пункты §7 задания, требующие запуска Node/npm/браузера: build, dev, preview, unit-тесты, syntax-проверка, Deno, Playwright (маршруты, Three.js, Supabase, авторизация, кабинет, админка), работа на GitHub Pages. Статус каждого и способ проверки — `PHASE-1B-TEST-RESULTS.md` §2.

## 7. Обнаруженные проблемы и замечания

1. **Нет lockfile** (раньше не было и package.json). Пока `package-lock.json` не закоммичен, задача CI `build` красная с понятным сообщением. Это сделано намеренно.
2. **Архив Phase 1A — промежуточный** (собран в 22:12, до финальных правок). В нём `tests/mobile/mobile.spec.mjs` и `supabase/email-templates/reset-password.html` ещё ссылаются на `AF-STUDIO`. Поэтому в ветку нужно загружать **только файлы Phase 1B** (архив-«накладка»), а не всё дерево, иначе можно откатить финальные правки Phase 1A. README специально не менялся. Если ваши `ci.yml` / `.gitignore` в `main` отличаются от архивных (SHA-256 `ci.yml`: `9cb6962a…cdf7`, `.gitignore`: `0328b84a…5161`), не заменяйте их целиком, а пришлите мне — сведу.
3. **CSS не минифицируется и не хешируется** (решение D6 плана: каскад не трогаем). Правки CSS по-прежнему могут требовать Ctrl+Shift+R. JS-чанки теперь хешированы, для них проблема ушла.
4. **HMR в `npm run dev`** может блокироваться мета-CSP (`connect-src 'self'`) в отдельных браузерах. Приложение работает, просто после правки нужно обновить страницу.
5. **Node 20 в задаче `web`** (Phase 1A) — ветка Node 20 уже вне поддержки. Не менял, рекомендую перевести на 22 отдельным решением.
6. **Ожидаемые предупреждения сборки** — классический `boot-watchdog.js` и вычисляемые CDN-импорты 3D Lab (TEST-RESULTS §3).
7. Из Phase 1A всё ещё открыто: предупреждение `get_my_preferences` (миграция `20261126000001_user_preferences.sql` не применена в Supabase). К Vite не относится, в Phase 1B не трогалось.

## 8. Как запустить локально

Нужен Node.js 20.19+ или 22.12+ (`node -v`).
```bash
git checkout phase-1b-vite
npm ci                     # точные версии из package-lock.json
npm run dev                # http://localhost:5173/AF/  (обратите внимание на /AF/ в адресе)
```
Проверки Phase 1A, как в CI: `npm test`, `npm run check`, `npm run check:edge`. Всё сразу: `npm run ci`.

## 9. Как проверить production build

```bash
npm run build              # → dist/
npm run verify:dist        # все группы должны быть ✓, exit 0
npm run preview            # http://localhost:4173/AF/  — открыть, войти, пройтись по разделам
npx playwright install chromium
npm run test:smoke         # сам поднимет preview; отчёт: tests/e2e/report.json
# с аккаунтами (тестовые, ничего не создаётся):
AF_EMAIL=… AF_PASSWORD=… AF_ADMIN_EMAIL=… AF_ADMIN_PASSWORD=… npm run test:smoke
```
Windows PowerShell: `$env:AF_EMAIL="…"; npm run test:smoke`.
Успешный локальный build — **не** доказательство работы на GitHub Pages. После переключения: `AF_URL=https://haniex.github.io/AF/ npm run test:smoke`.

## 10. Как откатить

См. `PHASE-1B-ROLLBACK.md`. Кратко: до слияния — удалить ветку. После слияния — ничего не делать (сайт всё ещё из ветки) или Revert. После переключения Pages — Settings → Pages → Source: **Deploy from branch** (`main`, `/`), без изменений кода и Supabase.

---

## Порядок выкладки (для владельца)

1. **Ветка:** GitHub → `AF` → Branches → New branch `phase-1b-vite` от `main`.
2. **Файлы:** распаковать `AF-phase-1B-overlay.zip` и загрузить его содержимое в корень ветки (Add file → Upload files) с сохранением папок. Если GitHub не принял `.github/workflows/*.yml` через загрузку, создайте эти три файла вручную (Add file → Create new file) и вставьте содержимое.
3. **Lockfile:** после загрузки файлов workflow «Generate package-lock.json» запускается сам. Actions → этот прогон → Artifacts → `package-lock` → скачать, распаковать, загрузить `package-lock.json` в корень ветки. Кнопка ручного запуска появится, только когда файл окажется в `main`. Если Node есть локально, достаточно `npm install` и коммита lockfile.
4. **CI:** дождаться прогона по ветке. Задачи **web**, **build**, **edge** должны быть зелёными (у edge шаг `deno check` по-прежнему информационный).
5. **Локально (желательно):** раздел 9 — preview и smoke-тест, при возможности с тестовыми аккаунтами.
6. **Прислать мне:** вывод шагов «Vite build» и «Verify dist» из CI и `tests/e2e/report.json`. Сверю, и только после этого Phase 1B можно закрывать.
7. **Не делать без отдельного решения:** слияние в `main` можно после пп. 4–6. **Переключение Pages** (Source → GitHub Actions → workflow «Deploy to GitHub Pages (Vite)» → `DEPLOY`) — отдельный шаг после сверки. Затем smoke-тест по `https://haniex.github.io/AF/`.
