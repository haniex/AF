# AF STUDIO — Phase 1B: откат

Phase 1B не трогает код приложения, стили, HTML-страницы, Supabase (БД, RLS, миграции, Auth, Storage, Edge Functions) и настройки GitHub Pages. Поэтому откат — это либо «ничего не делать», либо одна настройка Pages.

## Сценарий A — до слияния в `main`

Сайт работает из `main` как раньше. Ветка `phase-1b-vite` на него не влияет.

- Откат: удалить ветку `phase-1b-vite` (GitHub → Branches → корзина) или просто не сливать.
- Проверка: ничего не нужно, production не менялся.

## Сценарий B — ветка слита в `main`, Pages ещё «Deploy from branch»

Сайт по-прежнему отдаётся **из исходников без сборки**: исходные файлы не перемещались, `index.html`/`admin.html` те же. Новые файлы (`package.json`, `vite.config.js`, workflows, `tools/ci/verify-dist.cjs`, `tests/e2e/`) браузеру не нужны и на сайт не влияют. GitHub Pages отдаёт их как обычные файлы. Секретов в них нет: проверено правилами `static-checks secrets`.

- Если откат всё же нужен: GitHub → коммит слияния → **Revert** (или `git revert -m 1 <merge-sha> && git push`).
- Проверка: `https://haniex.github.io/AF/` открывается, Ctrl+Shift+R, чек-лист `PHASE-1-TEST-RESULTS.md` §6.

## Сценарий C — Pages переключён на «GitHub Actions» и сайт отдаётся из `dist`

Самый быстрый откат — **без изменения кода**:

1. GitHub → репозиторий `AF` → **Settings → Pages**.
2. **Build and deployment → Source: Deploy from branch**.
3. Branch: **`main`**, папка **`/ (root)`** → **Save**.
4. Подождать 1–2 минуты (Actions → «pages build and deployment» зелёный).
5. Открыть `https://haniex.github.io/AF/` → Ctrl+Shift+R. Сайт снова отдаётся из исходников, как в Phase 1A.

Supabase после отката перенастраивать **не нужно**: адрес сайта (`/AF/`), `index.html`, `Redirect URLs` и `SITE_URL` одни и те же в обоих режимах.

Повторное включение: Source → **GitHub Actions**, затем Actions → «Deploy to GitHub Pages (Vite)» → Run workflow → `DEPLOY`.

## Сценарий D — нужно убрать Vite полностью

Удалить (или revert) добавленные файлы:
`package.json`, `package-lock.json`, `vite.config.js`, `tools/ci/verify-dist.cjs`, `tests/e2e/`,
`.github/workflows/pages.yml`, `.github/workflows/lockfile.yml`;
вернуть из Phase 1A `.github/workflows/ci.yml` и `.gitignore`.
Остальные файлы проекта в Phase 1B не изменялись: их контрольные суммы до изменений лежат в `docs/PHASE-1B-BASELINE.sha256`.

Проверка совпадения с исходным состоянием (Linux/macOS, в корне репозитория):
```bash
sha256sum -c docs/PHASE-1B-BASELINE.sha256 2>/dev/null | grep -v ': OK$'
```
Пусто или только `ci.yml` и `.gitignore` (до шага «вернуть») → остальное как в Phase 1A.
