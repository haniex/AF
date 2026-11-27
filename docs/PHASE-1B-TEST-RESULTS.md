# AF STUDIO — Phase 1B: результаты проверок

Дата: 27.11.2026. Ветка: `phase-1b-vite`.

> **Итог: Phase 1B НЕ завершена.** Конфигурация Vite, CI, публикация, проверки и документация подготовлены.
> Сама сборка Vite, dev/preview, unit-тесты, Playwright и проверка на GitHub Pages **не выполнялись**: в среде подготовки нет доступа к реестру npm, и запуск процессов запрещён (`child_process`, `subprocess`, сеть до registry.npmjs.org недоступны).
> Ниже честно разделено, что реально проверено, а что предстоит проверить в CI и у владельца.

## 1. Что реально выполнено в среде подготовки

| # | Проверка | Как выполнялась | Результат |
|---|---|---|---|
| R1 | Исходное состояние зафиксировано | SHA-256 всех 154 файлов архива Phase 1A → `docs/PHASE-1B-BASELINE.sha256` | ✓ |
| R2 | Исходники не изменены | Побайтное сравнение с архивом: `js/**` (61), `css/**` (9), 4 HTML, `tests/unit.test.mjs`, `tests/mobile/mobile.spec.mjs`, `tools/*.cjs`, весь `supabase/**` (30 файлов) | ✓ 108 файлов идентичны |
| R3 | `static-checks` Phase 1A на новом дереве | Немодифицированный `tools/ci/static-checks.cjs`, обёртка для песочницы | ✓ imports: 61 файл, 0 · ✓ secrets: 138 файлов (включая новые), 0 · ✓ security: 65 файлов, 0 · **syntax — не запускался** (нужен `child_process`) |
| R4 | Плагины `vite.config.js` на реальных страницах | Файл конфигурации загружен в Node (import заменены на require), хуки вызваны вручную | ✓ base `/AF/`, `appType: mpa`, входы `index`,`admin`. ✓ index.html: 9 CSS → 9 маркеров → 9 ссылок в **том же порядке**, ручной modulepreload убран, остальной HTML идентичен. ✓ admin.html: 7 → 7 → 7, остальное идентично. ✓ Копирование статики: 39 файлов (css 9, images 21, 2 classic-скрипта, 404, project, .nojekyll, 4 иконки) |
| R5 | `verify-dist.cjs` — положительный тест | Имитация dist: HTML через те же преобразования + куски реальных модулей | ✓ все 6 групп зелёные, exit 0 |
| R6 | `verify-dist.cjs` — отрицательный тест (9 поломок) | Намеренно испорченная копия | ✓ пойманы все 9: порядок CSS, inline-скрипт, base без `/AF/`, `sb_secret_…`, `Deno.env`, папка `supabase/` в dist, изменённый 404.html, пропавшая картинка, supabase-js без точной версии, несобранный модуль в `dist/js` |
| R7 | Синтаксис новых файлов | Разбор в Node VM | ✓ `vite.config.js`, `tools/ci/verify-dist.cjs`, `tests/e2e/*.mjs` |
| R8 | Формат конфигураций | JSON/YAML-парсер | ✓ `package.json`. ✓ `ci.yml` (задачи web, build, edge), `pages.yml` (build → deploy, только ручной запуск), `lockfile.yml` |

Проверки R4–R6 подтверждают **логику** конфигурации и верификатора, но **не заменяют** настоящую сборку Vite.

## 2. Обязательные проверки задания (§7) — статус

| # | Проверка | Статус | Где и как будет проверено |
|---|---|---|---|
| 1 | `npm run build` | ⏳ не выполнялось | CI → задача **build**. Локально: `npm ci && npm run build` |
| 2 | `npm run dev` | ⏳ не выполнялось | Локально: `npm run dev` → `http://localhost:5173/AF/`. Затем `AF_URL=http://localhost:5173/AF/ npm run test:smoke` |
| 3 | `npm run preview` | ⏳ не выполнялось | `npm run build && npm run test:smoke` (preview запускается сам, `http://localhost:4173/AF/`) |
| 4 | Существующие unit-тесты | ⏳ не выполнялось | CI: задача web (`node --test`, Node 20) и задача build (`npm test`, Node 22, с новым package.json). Тесты и тестируемый код побайтно те же, что в Phase 1A |
| 5 | Существующие CI-проверки | ◐ частично | imports/secrets/security — ✓ здесь (R3). syntax, build-edge-dashboard, deno — в CI |
| 6 | Пути в production build | ◐ логика проверена (R4–R6) | `npm run verify:dist` в CI — по настоящему dist |
| 7 | Нет секретов в dist | ◐ логика проверена (R6) | `verify:dist` → группа leaks |
| 8 | Нет серверного кода в dist | ◐ логика проверена (R6) | `verify:dist` → leaks (папки supabase/docs/tests/tools, .ts/.sql/.toml/.md/.map, маркеры Deno и имён секретов) |
| 9 | Hash-based routing | ⏳ | smoke: 15 маршрутов без сессии (returnTo сохраняется), с `AF_EMAIL` — все 15 с сессией |
| 10 | Three.js и 3D-модели | ⏳ | smoke (с `AF_EMAIL`): `#/lab` → загрузка three@0.170.0 с CDN и canvas. `verify:dist` → CDN-адреса в бандле |
| 11 | Supabase client | ⏳ | smoke: supabase-js@2.119.2 загружается с CDN на `/AF/`. `verify:dist` → публичная конфигурация в бандле |
| 12 | Авторизация | ⏳ | smoke с `AF_EMAIL`: вход, полная перезагрузка → сессия восстановлена. Вручную: письмо сброса пароля ведёт на `/AF/index.html?flow=recovery` |
| 13 | Клиентский кабинет | ⏳ | smoke с `AF_EMAIL` + чек-лист `PHASE-1-TEST-RESULTS.md` §6, пп. 1–4 |
| 14 | Административная панель | ⏳ | smoke с `AF_ADMIN_EMAIL`: 14 маршрутов AF Admin. Вручную: §6 пп. 5–6 |
| — | Работа именно по `/AF/` | ⏳ | preview и dev работают с base `/AF/`. GitHub Pages — **только после переключения источника**, `AF_URL=https://haniex.github.io/AF/ npm run test:smoke` |

Легенда: ✓ проверено · ◐ проверена логика, настоящий прогон впереди · ⏳ не выполнялось.

## 3. Ожидаемые предупреждения настоящей сборки (не ошибки)

- `<script src="js/boot-watchdog.js"> in "/index.html" can't be bundled without type="module" attribute` (и то же для admin.html). Ожидаемо: классический скрипт копируется как есть.
- `The above dynamic import cannot be analyzed by Vite` для `js/views/lab.js` (`import(\`${CDN}/+esm\`)`, `import(ESM(…))`). Ожидаемо: это CDN-адреса Three.js, они остаются как есть.

Любое другое предупреждение или ошибку стоит прислать полностью.

## 4. Что прислать для завершения Phase 1B

1. Ссылку или скриншот прогона CI по ветке `phase-1b-vite`: задачи **web**, **build**, **edge**. Из задачи build — полный вывод шагов «Vite build» и «Verify dist».
2. `tests/e2e/report.json` после `npm run test:smoke` (preview). Желательно с `AF_EMAIL/AF_PASSWORD` тестового клиента и `AF_ADMIN_EMAIL/AF_ADMIN_PASSWORD`.
3. Если запускали dev: тот же отчёт с `AF_URL=http://localhost:5173/AF/`.

Только после этого (и после проверки на GitHub Pages при переключении) Phase 1B можно считать завершённой.
