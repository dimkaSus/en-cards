# Редизайн «Колода» — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Перестроить вид и отклик en-cards в направление «Колода»: сукно, кремовая карта в стопке, терракота, точки нормы в шапке, меню за «···», движение ответов.

**Architecture:** Меняются три файла фронта: `index.html` (шапка, шторка меню, подложки карты, без подвала), `styles.css` (палитра и раскладка), `app.js` (точки нормы, меню, движение). `srs.js` и `store.js` не трогаются. `sw.js` — только имя кэша.

**Tech Stack:** HTML, CSS, ванильный JS (ES-модули), `node:test`, `python3 -m http.server`, headless Chromium через `browser_exec` (CDP).

**Spec:** `docs/superpowers/specs/2026-12-25-redesign-koloda-design.md`

## Global Constraints

- Вёрстка под 375×812; язык интерфейса русский; без эмодзи.
- На каждом шаге: `node --test tests/` → 46/46 pass, `python3 -m unittest discover -s tests -p 'test_build_words.py'` → OK.
- `srs.js`, `store.js`, `tests/` не изменяются.
- Все существующие id и классы-хуки сохраняются: `card`, `cardInner`, `word`, `pos`, `backWord`, `translation`, `btnForgot`, `btnKnow`, `btnNext`, `btnSolid`, `btnUndo`, `btnStats`, `btnWords`, `btnAbout`, `btnBackStats`, `btnBackWords`, `btnBack`, `stats`, `words`, `about`, `session`, `done`, `error`, `statWeek`, `statBoxes`, `wordsSearch`, `wordsList`, `wordsNote`, `todayResult`, `tomorrow`, `word`; классы `flipped`, `enter`, `link-speak`, `btn`, `btn-forgot`, `btn-know`, `btn-next`.
- Значения токенов — из спеки: сукно `radial-gradient(120% 90% at 50% 0%, #2B3D31 0%, #243329 45%, #1B2720 100%)`, бумага `#FBF6E8`, подложки `#EDE4CF` / `#E0D5BA`, текст на бумаге `#241F16`, приглушённый `#8B8069`, текст на сукне `#F5EEDC`, приглушённый на сукне `rgba(245,238,220,.62)`, акцент `#C6542D`, рамка-волосок на бумаге `rgba(36,31,22,.14)`.
- Шрифты: `--serif: Georgia, "Iowan Old Style", "Times New Roman", "DejaVu Serif", serif`; `--sans: system-ui, -apple-system, "Helvetica Neue", Arial, "DejaVu Sans", sans-serif`.
- Ветка `prefers-color-scheme: dark` из CSS удаляется: сукно тёмное в обеих темах.
- `CACHE` в `sw.js` поднимается один раз в Task 4: `en-cards-v6` → `en-cards-v7`.
- Не менять поведение: лимит 15, интервалы, хранение, двойной тап 200 мс, отмена 5 с, озвучка, `fitWordSize` (кроме нового максимума 56), клавиатура (кроме паузы при открытом меню).

## Review Focus

1. Отмена ответа в течение 330 мс полёта карты — таймер полёта отменяется, карта остаётся на месте с прежним словом.
2. Клик или клавиша во время полёта — не оценивают карту повторно (гард `animating` на всех четырёх обработчиках).
3. Клавиатура при открытой шторке меню — стрелки/пробел/Enter не отвечают за карту.
4. Длинное слово при максимуме кегля 56 — не переносится посреди строки (прогон всех 2076 слов через новую формулу).
5. `prefers-reduced-motion: reduce` — полёт и появление без анимации, карта меняется мгновенно; переворот без transition.
6. Системная тёмная тема — вид не отличается от светлой.

---

### Task 1: Палитра и экран карточки «Колода»

**Files:**
- Modify: `styles.css` (полная замена токенов, фона, карты, кнопок, ссылок)
- Modify: `index.html` (стопка подложек вокруг `#card`)
- Modify: `app.js` (`fitWordSize` — максимум 56)

**Interfaces:**
- Produces: CSS-классы `.deck`, `.under`, `.under.u1`, `.under.u2`; вид кнопок на сукне (`.btn-forgot`, `.btn-know`, `.btn-next`); `fitWordSize(el, max)` в `app.js`.

- [ ] **Step 1:** Базлайн: `node --test tests/` → 46/46 pass.
- [ ] **Step 2:** `index.html`: карточку обернуть в `<main class="deck">` с двумя подложками перед `<article class="card" id="card">`: `<div class="under u2"></div><div class="under u1"></div>`. Разметка внутри `#card` не меняется.
- [ ] **Step 3:** `styles.css`: заменить содержимое на палитру «Колоды»:
  - `:root` — токены из Global Constraints (`--felt-*` для градиента или готовый `background` на `body`, `--paper`, `--paper-2`, `--paper-3`, `--ink`, `--muted`, `--cream-text`, `--cream-muted`, `--terra`, `--line`), ветку тёмной темы удалить;
  - `body` — сукно-градиент, `color: var(--cream-text)`;
  - `.deck { position: relative; flex: 1; min-height: 0; margin: 18px 4px 16px; }`, `.under` — абсолютные кремовые подложки с радиусом 26px, `u1`/`u2` со сдвигом и scale как в макете `sketches/001-redesign/b-deck/index.html`;
  - `.card` — абсолютная на весь `.deck`, `perspective: 1400px`; `.card-inner` — `height: 100%`; `.card-face` — кремовая бумага `var(--paper)`, радиус 26px, тень из спеки, текст `var(--ink)`, центрирование, отступы 26px;
  - `#word` — антиква 500, стартовый размер 56px (дальше подгоняет `fitWordSize`), `#pos` — прописные 11px с трекингом .18em, цвет `var(--muted)`; `.back-word` — курсив антиквой 20px `var(--muted)`; `#translation` — антиква 30px `var(--ink)`;
  - кнопки: высота 58px, радиус 18px, гротеск 16px 600; `.btn-forgot` — фон `rgba(245,238,220,.08)`, рамка 1.5px `rgba(245,238,220,.5)`, текст `var(--cream-text)`; `.btn-know` — фон и рамка `var(--terra)`, текст `#FFF6EF`; `.btn-next` — фон `var(--paper)`, текст `var(--ink)`; `.btn:active { transform: translateY(2px); }`;
  - `.link-solid, .link-speak` — 13px, цвет `var(--cream-muted)`, подчёркивание.
- [ ] **Step 4:** `app.js`: в `showCard` вызов `fitWordSize(w)` → передавать максимум 56: `fitWordSize(w, 56)`; сигнатура `function fitWordSize(el, max = 56)`, начальный `fs = max` вместо чтения computed style.
- [ ] **Step 5:** Проверка в браузере (375×812): карта на сукне с подложками; прогон всех 2076 слов из `data/words.json` через `fitWordSize(el, 56)` — ни одно не переносится на 375px; «Не помню» переворачивает и показывает перевод, «Дальше» кремовая; системная тёмная тема (CDP `prefers-color-scheme: dark`) выглядит так же; скриншоты просмотрены.
- [ ] **Step 6:** `node --test tests/` → 46/46. Коммит: `git add index.html styles.css app.js && git commit -m "restyle card screen in koloda direction"`.

### Task 2: Шапка с точками нормы, меню за «···», без подвала

**Files:**
- Modify: `index.html` (шапка, шторка меню, удалить `<footer>`)
- Modify: `styles.css` (`.top`, `.pips`, `.pip`, `.more`, `.backdrop`, `.sheet-menu`)
- Modify: `app.js` (`renderPips`, `openMenu`, `closeMenu`, обработчики меню, пауза клавиатуры)

**Interfaces:**
- Consumes: `computeStats(words, state, day)` из `srs.js` (поле `newToday`, `newNorm`).
- Produces: `renderPips()`; `openMenu()`, `closeMenu()`; элементы `#pips`, `#btnMore`, `#menuBackdrop`, `#menuSheet`.

- [ ] **Step 1:** `index.html`: первым ребёнком `<main id="app">` добавить
  ```html
  <header class="top">
    <div class="pips" id="pips" aria-hidden="true"></div>
    <button class="more" id="btnMore" type="button" aria-label="Меню">···</button>
  </header>
  ```
  Удалить `<footer class="footer">…</footer>`. После `</main>` добавить затемнение и шторку:
  ```html
  <div class="backdrop" id="menuBackdrop" hidden></div>
  <nav class="sheet-menu" id="menuSheet" aria-label="Меню">
    <h2>Меню</h2>
    <ul>
      <li><button id="btnWords" type="button">Слова</button></li>
      <li><button id="btnStats" type="button">Статистика</button></li>
      <li><button id="btnAbout" type="button">О приложении</button></li>
    </ul>
  </nav>
  ```
- [ ] **Step 2:** `styles.css`: `.top` (relative, точки по центру, `padding: 8px 0 6px`), `.pips` (flex gap 5px), `.pip` (6px круг `rgba(245,238,220,.22)`), `.pip.done` (`var(--cream-text)`), `.pip.now` (`var(--terra)` + кольцо), `.more` (абсолютом справа, 36×36, круг, фон `rgba(245,238,220,.12)`, без рамки), `.backdrop` (fixed inset 0 `rgba(10,14,11,.5)`, `[hidden]` скрыт), `.sheet-menu` (fixed снизу, кремовая, радиус 24px 24px 0 0, `transform: translateY(102%)`, `.open` → `translateY(0)`, transition .28s; пункты антиквой 22px, разделители `var(--line)`).
- [ ] **Step 3:** `app.js`:
  - `renderPips()`: `const s = computeStats(words, state, currentDay());` цикл `k < s.newNorm`, класс `pip` + (`k < s.newToday` → ` done`, `k === s.newToday` → ` now`); если `!state || !words.length` — выход; вызывать в конце `showCard()` и в `showDone()`;
  - `openMenu()` / `closeMenu()`: класс `open` на `#menuSheet`, `hidden` на `#menuBackdrop`;
  - `bind()`: `btnMore` → `openMenu`, `menuBackdrop` → `closeMenu`; в обработчиках `btnStats`/`btnWords`/`btnAbout` сначала `closeMenu()`, потом существующее действие (гард `if (!state) return;` остаётся);
  - клавиатурный обработчик: к паузе добавить `|| !$("menuBackdrop").hidden`.
- [ ] **Step 4:** Проверка в браузере: сид где `newTakenCount: 4` → 4 кремовых + 1 терракотовая точка; «···» открывает шторку; «Статистика» закрывает шторку и открывает экран; «Назад» возвращает карточку; при открытой шторке `ArrowRight` не меняет карту; после «Помню» на новом слове точек стало 5; `node --test tests/` → 46/46.
- [ ] **Step 5:** Коммит: `git add index.html styles.css app.js && git commit -m "move navigation into sheet menu with daily norm pips"`.

### Task 3: Движение ответов

**Files:**
- Modify: `app.js` (`flyOut`, гард `animating`, отмена таймера в `onUndo`, `reduceMotion`)
- Modify: `styles.css` (`.card.fly`, `.card.snap`, `@keyframes deck-in` в `.card.enter`, `prefers-reduced-motion`)

**Interfaces:**
- Consumes: `advance()`, `showCard()`, `onUndo()` из Task 1–2.
- Produces: классы `fly`, `snap`, `enter`; константы `FLY_MS = 330`; функции `flyOut()`, `reduceMotion()`.

- [ ] **Step 1:** `app.js`: `let animating = false; let flyTimer = 0; const FLY_MS = 330;`
- [ ] **Step 2:** `onKnow`/`onSolid`: гард `if (!current || locked() || animating) return;`, затем `applyAnswer(...)` и `flyOut()` вместо `advance()`; `onForgot`/`onNext`: добавить `|| animating` в гард.
- [ ] **Step 3:** `flyOut()`:
  ```js
  function flyOut() {
    if (reduceMotion()) { advance(); return; }
    const card = $("card");
    animating = true;
    card.classList.add("fly");
    flyTimer = setTimeout(() => {
      animating = false;
      card.classList.add("snap");
      card.classList.remove("fly");
      advance();
      void card.offsetWidth;
      card.classList.remove("snap");
    }, FLY_MS);
  }
  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  ```
  В `onUndo()` до восстановления состояния: `if (animating) { clearTimeout(flyTimer); animating = false; $("card").classList.remove("fly"); }`.
- [ ] **Step 4:** `styles.css`: `.card { transition: transform .34s cubic-bezier(.3,.9,.3,1), opacity .3s ease; }`, `.card.fly { transform: translate(46px,-34px) rotate(5deg); opacity: 0; }`, `.card.snap { transition: none !important; }`; `@keyframes deck-in { from { opacity: .001; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: none; } }`, `.card.enter { animation: deck-in 260ms cubic-bezier(.2,.8,.2,1); }`; в `@media (prefers-reduced-motion: reduce)`: `.card { transition: none; } .card.enter { animation: none; } .card.flipped .card-inner { transition: none; }`.
- [ ] **Step 5:** Проверка в браузере: клик «Помню» → сразу класс `fly`, слово прежнее; через 400 мс слово следующее, `fly` снят; двойной клик за 50 мс и клик через 250 мс (в полёте) дают одну запись прогресса; клик «Помню» и следом «Отменить» в течение 100 мс → карта на месте, слово прежнее, прогресс откачен, через 500 мс карта не «уезжает»; с CDP `prefers-reduced-motion: reduce` клик «Помню» меняет слово мгновенно и класс `fly` не появляется; `node --test tests/` → 46/46.
- [ ] **Step 6:** Коммит: `git add app.js styles.css && git commit -m "add card fly-out and deck-in motion for answers"`.

### Task 4: Кремовые листы, остальные экраны, деплой

**Files:**
- Modify: `styles.css` (оверлеи, done, error, toast, акценты статистики)
- Modify: `index.html` (классы кнопок «Назад»)
- Modify: `sw.js` (`en-cards-v7`)
- Modify: `README.md` (одна строка про вид)

**Interfaces:**
- Produces: `.btn-ink` для кнопок «Назад» на кремовых листах; кремовый оверлей-стиль для `#stats`, `#words`, `#about`.

- [ ] **Step 1:** `index.html`: у `#btnBackStats`, `#btnBackWords`, `#btnBack` заменить классы `btn btn-forgot` на `btn btn-ink`.
- [ ] **Step 2:** `styles.css`:
  - `#about, #stats, #words`: `background: var(--paper)`, `color: var(--ink)`, `border-radius: 24px 24px 0 0`; заголовки/строки/поиск/список — цвета бумаги (`var(--ink)`, `var(--muted)`, `var(--line)`); `.week-day.on .week-dot` → `var(--terra)`, `.week-day.today .week-dot` кольцо `var(--ink)`; `.box-bar span` — `var(--ink)`;
  - `.btn-ink { background: var(--ink); border: 1.5px solid var(--ink); color: var(--paper); border-radius: 14px; height: 52px; padding: 0 18px; min-width: 140px; }`;
  - done/error: `#done h1` антиквой `var(--cream-text)`, `#todayResult` `var(--cream-text)` 17px, `#tomorrow` `var(--cream-muted)`, `.error` текст `var(--cream-muted)`;
  - `.undo-toast`: `background: var(--paper); color: var(--ink); border-color: transparent;` (уже через токены — проверить).
- [ ] **Step 3:** `sw.js`: `CACHE = "en-cards-v7"`. `README.md`: строку про оформление («сукно, кремовая карта, терракота; меню за «···»»).
- [ ] **Step 4:** Полная проверка в браузере (375×812): меню → «Статистика» (кремовый лист, неделя с терракотовыми точками, «Назад» тёмная), «Слова» (поиск, список, «Назад»), «О приложении», экран «На сегодня всё» (сид 14 новых + 1 ответ), экран ошибки (блокировка `*words.json*`), тост «Отменить»; светлая и тёмная тема.
- [ ] **Step 5:** `node --test tests/` → 46/46, python unittest OK. Коммит: `git add -A && git commit -m "restyle overlays and end screens, bump cache to v7"`, затем `git push origin main`, дождаться сборки Pages (curl `sw.js` → `en-cards-v7`, `styles.css` содержит `sheet-menu`), смоук на боевом URL.
