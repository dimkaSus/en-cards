# Английские карточки (en-cards) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PWA-тренажёр английских слов C1–C2: один экран с карточкой, готовый словарь 2136 слов с русскими переводами, интервальные повторения, офлайн, установка на домашний экран iPhone.

**Architecture:** Статика без фреймворков и сборки: `srs.js` (чистая логика повторений), `store.js` (localStorage), `app.js` (экран и очередь), `data/words.json` собран заранее скриптом `scripts/build_words.py` из CSV Octanove и рукоправленых переводов. Service worker кэширует всё, host — GitHub Pages.

**Tech Stack:** HTML + CSS + ванильный JS (ES-модули), тесты `node --test` (Node 26), сборка словаря на Python 3.14 (stdlib), иконки через Pillow, gh CLI для публикации.

**Spec:** `docs/superpowers/specs/2026-12-24-english-cards-design.md`

## Global Constraints

- Без фреймворков, бандлеров и шагов сборки, кроме `scripts/build_words.py` и `scripts/make_icons.py`.
- Логика повторений — ровно по спеке: `INTERVALS = [1, 3, 7, 16, 35, 75, 150, 300]`, `box` 0..8, новый = `box 0`; «Помню» → `box+1`, `due = today + INTERVALS[box-1]`; «Не помню» → `box 0`, `due = today + 1`; лимит новых `10`/день; пере-показ в сессии max `3`; новый считается взятым только в момент ответа.
- Ключ слова — `` `${word}|${pos}` ``; ключ localStorage — `en-cards-v1`; даты — локальные строки `YYYY-MM-DD`, сравнение лексикографическое.
- Все надписи интерфейса на русском. Кнопки «Не помню» (слева) и «Помню» (справа), на раскрытой карточке «Дальше».
- Дизайн: без градиентов, стекла, эмодзи, Inter; палитра — тёплая бумага (#F4F1EA / текст #1A1916), тёмная тема через `prefers-color-scheme` (#14130F / #EDEAE2).
- Словарь: источник Octanove Vocabulary Profile C1–C2 v1.0, CC BY-SA 4.0; атрибуция видна в приложении (экран «О приложении») и в `ATTRIBUTION.md`.
- Приложение обязано работать офлайн после первого открытия; iPhone — основной таргет (ширина 375–430px, `viewport-fit=cover`, safe-area).

## Review Focus

1. **Битое или недоступное хранилище** (мусор в JSON, приватный режим, localStorage кидает) — приложение стартует с чистым прогрессом и не падает → тест в Task 5.
2. **Смена суток посреди сессии** — ответ после полуночи списывается с нового дневного лимита → тест `bumpNewTaken` в Task 5.
3. **Один headword с разными POS** (`abstract` noun и adjective) — две разные карточки с независимыми сроками → тесты в Task 2 (сборка) и Task 4 (`wordKey`).
4. **Переводы с табами, кавычками** в TSV → парсер не ломается → тест в Task 2.
5. **Заброшенные просроченные слова** (`due` в прошлом на неделю) — все попадают в повторения, не теряются → тест в Task 4.
6. **Перерыв в сессии** — ответил на 3 новых, закрыл приложение: на счётчике 3, следующий запуск добирает 7 новых → тест в Task 4.

---

### Task 1: Скелет репозитория, исходник словаря, лицензия

**Files:**
- Create: `.gitignore`, `README.md`, `ATTRIBUTION.md`, `data/octanove-c1c2.csv`
- Уже есть (коммитим): `docs/superpowers/specs/2026-12-24-english-cards-design.md`

- [ ] **Step 1: git init и исходник**

```bash
cd ~/projects/en-cards
git init -b main
curl -sL "https://raw.githubusercontent.com/openlanguageprofiles/olp-en-cefrj/master/octanove-vocabulary-profile-c1c2-1.0.csv" -o data/octanove-c1c2.csv
wc -l data/octanove-c1c2.csv
```
Expected: `2137` строк (1 заголовок + 2136 слов), файл в UTF-8 с BOM.

- [ ] **Step 2: `.gitignore`, `ATTRIBUTION.md`, черновик `README.md`**

`.gitignore`: `__pycache__/`, `*.pyc`, `.DS_Store`, `node_modules/`.

`ATTRIBUTION.md`:
```markdown
# Атрибуция

Словарь `data/words.json` построен на основе Octanove Vocabulary Profile
(CEFR-J, уровни C1–C2, версия 1.0) из репозитория
`openlanguageprofiles/olp-en-cefrj`, лицензия CC BY-SA 4.0
(https://creativecommons.org/licenses/by-sa/4.0/).

Изменения: слова перемешаны внутри уровня, добавлены русские переводы
(файл `data/translations.tsv`).
```

`README.md` — набросок: название, что это, как запустить локально (`python3 -m http.server 8000`), ссылка на спеку. Инструкцию по установке на iPhone дописать в Task 8.

- [ ] **Step 3: Commit**

```bash
git add .gitignore README.md ATTRIBUTION.md data/octanove-c1c2.csv docs/superpowers/specs
git commit -m "scaffold project with octanove c1-c2 source list"
```

---

### Task 2: Скрипт сборки словаря `scripts/build_words.py`

**Files:**
- Create: `scripts/build_words.py`, `tests/test_build_words.py`

**Interfaces:**
- `load_csv(path) -> list[dict]` — строки `{headword, pos, level}` из CSV (utf-8-sig), пустой headword — ошибка.
- `load_translations(path) -> dict[tuple[str, str], str]` — `csv.reader` с `delimiter="\t"` (поддержка quoted полей), заголовок `headword	pos	ru` пропускается.
- `build_words(csv_path, tsv_path, out_path, seed=42) -> dict` — валидирует, перемешивает `random.Random(seed)` отдельно внутри C1 и внутри C2, порядок «все C1, затем все C2», пишет JSON:
  `{"meta": {"source": "Octanove Vocabulary Profile C1-C2 v1.0", "license": "CC BY-SA 4.0", "count": 2136}, "words": [{"word": "abhor", "pos": "verb", "level": "C1", "ru": "ненавидеть"}]}`.
- CLI: `python3 scripts/build_words.py data/octanove-c1c2.csv data/translations.tsv data/words.json`, при ошибке — `SystemExit` с понятным сообщением.
- Валидация (все — `ValueError` в `build_words`, текст называет проблему): дубль `(word, pos)` в CSV; нет перевода для пары; пустой `ru`; `ru` без единого кириллического символа (регулярка `[А-Яа-яЁё]`); не 2136 строк (проверяется только в CLI по умолчанию, `expected_count=None` отключает для фикстур).

- [ ] **Step 1: Написать тесты `tests/test_build_words.py` (unittest, фикстуры в `tempfile.TemporaryDirectory`)**

Обязательные кейсы:
- CSV с BOM и CRLF читается, 2 строки → 2 слова.
- Порядок: на входе C2-слово раньше C1 — в выходе все C1 идут перед всеми C2; `build_words(..., seed=42)` дважды даёт одинаковый порядок, `seed=43` — другой (фикстура 40+ слов одного уровня).
- Один `headword` с разными `pos` (`abstract` noun / adjective) → две записи в выходе.
- Нет перевода → `ValueError` с именем слова в сообщении.
- Пустой `ru` / только латиница (`"test"`) → `ValueError`.
- TSV с полем в кавычках, содержащим таб и кавычку (`"жалкий, ""ничтожный"""`) парсится корректно.
- Дубль `(word, pos)` в CSV → `ValueError`.
- Структура выхода: `meta.count == len(words)`, ключи слова `word, pos, level, ru`.

- [ ] **Step 2: Запустить — убедиться, что падает**

Run: `python3 -m unittest discover -s tests -p 'test_build_words.py' -v`
Expected: FAIL / ImportError (`build_words` не существует).

- [ ] **Step 3: Реализовать `scripts/build_words.py`**

`load_csv` через `csv.DictReader(open(path, encoding="utf-8-sig"))`, поля `headword/pos/CEFR` → `word/pos/level`; `load_translations` через `csv.reader(delimiter="\t")`; `build_words` — проверки, `random.Random(seed).shuffle` для C1 и C2 по отдельности, `json.dump(..., ensure_ascii=False, indent=0)`; CLI — `argparse` с позиционными `csv tsv out` и опцией `--expected-count` (по умолчанию 2136).

- [ ] **Step 4: Запустить — убедиться, что зелёный**

Run: `python3 -m unittest discover -s tests -p 'test_build_words.py' -v`
Expected: OK.

- [ ] **Step 5: Commit**

```bash
git add scripts/build_words.py tests/test_build_words.py
git commit -m "add word list build script with validation"
```

---

### Task 3: Переводы всех 2136 слов + ревью выборки

**Files:**
- Create: `data/translations.tsv`, `data/words.json`

- [ ] **Step 1: Сгенерировать переводы батчами**

Пары `(headword, pos)` из `data/octanove-c1c2.csv` делятся на ~15 батчей по ~150 слов. Каждый батч генерирует отдельный субагент (или исполнитель) по промпту:

```
Переведи английские слова на русский для карточек. Для каждого слова дана часть речи.
Правила: перевод соответствует указанной части речи; для многозначных — 2–4 значения
через запятую, самое употребительное первое; без помет и пояснений; без английских слов;
строка = headword<TAB>pos<TAB>ru. Ничего кроме строк не выводи.
```

Результаты склеиваются в `data/translations.tsv` с заголовком `headword\tpos\tru`, сортировка по `headword, pos` (стабильная, `LC_ALL=C`).

- [ ] **Step 2: Собрать словарь и проверить**

```bash
python3 scripts/build_words.py data/octanove-c1c2.csv data/translations.tsv data/words.json
python3 -c "import json; d=json.load(open('data/words.json')); print(d['meta']); print(len(d['words']), d['words'][0])"
```
Expected: `count: 2136`, без единой ошибки валидации. Если скрипт ругается на батч — перевести только проблемные пары заново и повторить.

- [ ] **Step 3: КОНТРОЛЬНАЯ ТОЧКА — выборка для Димы**

Показать Диме случайные 100 строк (`random.Random(7).sample` из `translations.tsv`, формат `word (pos) — ru`) и дождаться «ок» или правок. Правки вносить прямо в `data/translations.tsv`, потом пересобрать `words.json`. Не двигаться дальше без ответа.

- [ ] **Step 4: Commit**

```bash
git add data/translations.tsv data/words.json
git commit -m "add russian translations and built word list"
```

---

### Task 4: Логика повторений `srs.js`

**Files:**
- Create: `srs.js`, `tests/srs.test.mjs`

**Interfaces (точные сигнатуры, их же ждут Task 5–6):**
- `export const INTERVALS = [1, 3, 7, 16, 35, 75, 150, 300];`
- `export const DAILY_NEW_LIMIT = 10;`
- `export const MAX_SHOWS_PER_SESSION = 3;`
- `export function wordKey(word) -> string` — `` `${word.word}|${word.pos}` ``.
- `export function todayISO(date = new Date()) -> string` — локальная дата `YYYY-MM-DD` (нули в месяце/дне).
- `export function addDays(iso, days) -> string` — через `new Date(y, m - 1, d + days)` и локальные геттеры, без UTC.
- `export function grade(entry, answer, today) -> {box: number, due: string}` — `entry: {box, due} | undefined`, `answer: "know" | "forgot"`.
- `export function isDue(entry, today) -> boolean` — `!!entry && entry.due <= today`.
- `export function buildSession(words, state, today, rng = Math.random) -> {queue: Array, tomorrowCount: number}` — элемент очереди = объект слова `{word, pos, level, ru}` плюс `isNew: boolean`; сначала просроченные (`isDue`) с `isNew: false` в случайном порядке (Fisher–Yates на `rng`), затем новые (`!progress[wordKey(w)]`) в порядке списка: `DAILY_NEW_LIMIT - newTakenToday` штук; `tomorrowCount = (due <= addDays(today, 1)).length + Math.min(DAILY_NEW_LIMIT, unstartedCount)`.
- `newTakenToday = state.newTakenDate === today ? state.newTakenCount : 0`.

- [ ] **Step 1: Тесты `tests/srs.test.mjs` (node:test, `import ... from "../srs.js"`)**

Кейсы:
- `addDays("2026-12-31", 1) === "2027-01-01"`; `addDays("2028-02-28", 1) === "2028-02-29"`; `addDays("2026-03-28", 1) === "2026-03-29"` и `addDays("2026-10-24", 1) === "2026-10-25"` (DST-границы, результат — та же локальная дата +1).
- `todayISO(new Date(2026, 11, 5)) === "2026-12-05"`.
- `grade(undefined, "know", "2026-12-24")` → `{box: 1, due: "2026-12-25"}`.
- `grade({box: 1, due: "2026-12-25"}, "know", "2026-12-25")` → `{box: 2, due: "2026-12-28"}`.
- `grade({box: 8, due: "2026-12-24"}, "know", "2026-12-24")` → `{box: 8, due: "2027-10-20"}`.
- `grade({box: 4, due: "2026-12-24"}, "forgot", "2026-12-24")` → `{box: 0, due: "2026-12-25"}`.
- `grade(undefined, "forgot", "2026-12-24")` → `{box: 0, due: "2026-12-25"}`.
- `wordKey`: два слова с одним headword и разными pos дают разные ключи.
- `buildSession` с фикстурой из 15 слов и `rng`-заглушкой (`() => 0.5`):
  - пустой прогресс → 10 новых (`isNew: true`), порядок = первые 10 фикстуры; `tomorrowCount === 10` (`min(10, 15)`).
  - просрочка идёт раньше новых; слово с `due` недельной давности в очереди.
  - `{newTakenDate: today, newTakenCount: 4}` → ровно 6 новых.
  - `{newTakenDate: "2026-12-23", newTakenCount: 10}` при `today = "2026-12-24"` → снова 10 новых.
  - повторения, у которых `due === today`, считаются просроченными; `due === tomorrow` — нет.
  - `tomorrowCount`: 3 слова с `due === tomorrow` + 12 не начатых → `3 + min(10, 12) = 13`; слово с `due` в прошлом тоже входит в счёт.

- [ ] **Step 2: Запустить — убедиться, что падает**

Run: `node --test tests/srs.test.mjs`
Expected: FAIL (модуль `srs.js` не найден).

- [ ] **Step 3: Реализовать `srs.js`**

Чистые функции, без DOM и localStorage. Фишер–Йетс для перемешивания просроченных. В `package.json` не нужен — `type: module` не требуется, файлы `.mjs` для тестов; `srs.js` — ES-модуль.

- [ ] **Step 4: Запустить — зелёный**

Run: `node --test tests/srs.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add srs.js tests/srs.test.mjs
git commit -m "add spaced repetition logic with tests"
```

---

### Task 5: Хранение прогресса `store.js`

**Files:**
- Create: `store.js`, `tests/store.test.mjs`

**Interfaces:**
- `export const STORAGE_KEY = "en-cards-v1";`
- `export function defaultState() -> {progress: {}, newTakenDate: null, newTakenCount: 0}`
- `export function loadState(storage) -> state` — `storage` может быть `null`; нет ключа / битый JSON / не та форма (`progress` не объект) → `defaultState()`.
- `export function saveState(storage, state) -> void` — `setItem(STORAGE_KEY, JSON.stringify(state))` в try/catch, ошибки глотает (`storage === null` тоже).
- `export function bumpNewTaken(state, today) -> state` — мутирует и возвращает `state`: если `state.newTakenDate !== today` → `{newTakenDate: today, newTakenCount: 1}`, иначе `newTakenCount + 1`.

- [ ] **Step 1: Тесты `tests/store.test.mjs` (node:test, фейковый storage: `{getItem, setItem}` на Map)**

- roundtrip: `saveState` → `loadState` возвращает ту же структуру.
- `loadState(null)` → дефолт; `saveState(null, ...)` не кидает.
- битый JSON (`"{"`) → дефолт; `{"progress": []}` → дефолт.
- storage, кидающий на `setItem` (`QuotaExceededError`) → `saveState` не кидает.
- `bumpNewTaken` с новым днём сбрасывает на 1; тот же день — инкремент; входная структура `newTakenDate: "2026-12-23", newTakenCount: 10` + `today = "2026-12-24"` → `{newTakenDate: "2026-12-24", newTakenCount: 1}`.

- [ ] **Step 2: Запустить — падает**: `node --test tests/store.test.mjs` → FAIL (нет модуля).
- [ ] **Step 3: Реализовать `store.js`** по сигнатурам выше.
- [ ] **Step 4: Зелёный**: `node --test tests/store.test.mjs` → PASS.
- [ ] **Step 5: Commit**: `git add store.js tests/store.test.mjs && git commit -m "add progress storage with tests"`

---

### Task 6: Экран карточки — `index.html`, `styles.css`, `app.js`

**Files:**
- Create: `index.html`, `styles.css`, `app.js`

**Interfaces (id элементов — по ним проверка, их не переименовывать):**
`#session` (экран карточки), `#word`, `#pos`, `#translation` (скрыт до «Не помню»), `#btnForgot`, `#btnKnow`, `#btnNext` (скрыта до «Не помню»), `#done` (скрыт), `#tomorrow`, `#btnAbout`, `#about` (скрыт), `#btnBack`.

Поведение `app.js`:
- Старт: `fetch("data/words.json")` → `words`; `storage = (() => { try { return window.localStorage } catch { return null } })()`; `state = loadState(storage)`; `today = todayISO()`; `queue = buildSession(words, state, today).queue`; `shows = new Map()` (число показов слова за сессию).
- `showCard(item)`: `#word.textContent = item.word`, `#pos.textContent = item.pos` (pos переводится на русский: noun→существительное, verb→глагол, adjective→прилагательное, adverb→наречие, preposition→предлог, прочее — как есть); `#translation` скрыт и пуст; `#btnForgot`/`#btnKnow` видны, `#btnNext` скрыта.
- «Помню»: `applyAnswer(item, "know")`, сразу следующая карточка.
- «Не помню»: `applyAnswer(item, "forgot")`, затем `#translation.textContent = item.ru` и она видна, `#btnForgot`/`#btnKnow` скрыты, `#btnNext` видна.
- «Дальше»: если `shows.get(key) < MAX_SHOWS_PER_SESSION` → `queue.push(item)`; следующая карточка или конец.
- `applyAnswer(item, answer)`: `key = wordKey(item)`; `state.progress[key] = grade(state.progress[key], answer, today)`; если `item.isNew` → `state = bumpNewTaken(state, today)` и `item.isNew = false` (повторный ответ на то же слово в сессии не считается новым); `saveState(storage, state)`.
- Счётчик показов: `shows.set(key, (shows.get(key) || 0) + 1)` в `showCard` при каждом показе.
- Конец очереди: `#session` скрыт, `#done` показан: заголовок «На сегодня всё», под ним `#tomorrow` с текстом «Завтра — N слов.» где `N = buildSession(words, state, today).tomorrowCount`; если `N === 0`, строка скрыта.
- «О приложении»: `#about` открывается поверх (display), текст: «Словарь: Octanove Vocabulary Profile C1–C2 (CC BY-SA 4.0). Прогресс хранится только на этом устройстве.» Лицензия — ссылкой на `https://creativecommons.org/licenses/by-sa/4.0/`. Кнопка «Назад» возвращает на предыдущий экран.

Дизайн `styles.css`:
- CSS-переменные: `--bg: #F4F1EA; --ink: #1A1916; --muted: #6B675E; --know: #1F5C3D; --forgot-border: #1A1916; --card: #FFFDF8`; тёмная тема в `@media (prefers-color-scheme: dark)`: `--bg: #14130F; --ink: #EDEAE2; --muted: #9A958A; --know: #4E9B72; --card: #1D1C17`.
- Шрифт слова: `ui-serif, "Iowan Old Style", Georgia, serif`, clamp(52px, 16vw, 84px), weight 500, letter-spacing -0.01em. Остальное — `system-ui, -apple-system, sans-serif`.
- Layout: колонка на всю высоту `100dvh`, safe-area padding (`env(safe-area-inset-top/bottom)`), слово по центру экрана, кнопки — нижний ряд из двух равных кнопок (44px+ высота), `#btnKnow` — заливка `--know` текст `--bg`; `#btnForgot` — прозрачная с рамкой 1.5px. `#btnNext` — на всю ширину.
- Карточка-контейнер `--card` с лёгкой тенью (одна, без blur), `border-radius: 20px`, padding 28px. Кроссфейд перехода карточки 140ms, уважать `prefers-reduced-motion`.
- Запрещено: градиенты, backdrop-filter, эмодзи, Inter, три карточки с иконками.

- [ ] **Step 1: Написать `index.html`** — семантика: `<main>` с секциями, `<button>` для всех действий, `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, подключение `<script type="module" src="app.js"></script>`.
- [ ] **Step 2: Написать `styles.css`** по токенам выше.
- [ ] **Step 3: Написать `app.js`** — импорты из `./srs.js` и `./store.js`, вся логика по поведению выше.
- [ ] **Step 4: Проверить руками в браузере**

```bash
cd ~/projects/en-cards && python3 -m http.server 8765 &
```
В браузере (browser_exec): открыть `http://localhost:8765/`, убедиться: сразу карточка без меню, слово крупное; клик «Не помню» → виден перевод, есть «Дальше»; клик «Дальше» → слово вернулось в конец очереди (проверить, что после ~9 карточек оно встретится снова); клик «Помню» → следующая карточка; пройти 10 слов → экран «На сегодня всё. Завтра — …»; перезагрузить страницу → «На сегодня всё» (новые на сегодня кончились); в консоли нет ошибок; скриншоты на 375×812 светлой и тёмной темы.

- [ ] **Step 5: Commit**: `git add index.html styles.css app.js && git commit -m "add card screen and session flow"`

---

### Task 7: PWA — манифест, иконки, офлайн

**Files:**
- Create: `manifest.webmanifest`, `sw.js`, `scripts/make_icons.py`, `icons/icon-180.png`, `icons/icon-192.png`, `icons/icon-512.png`
- Modify: `index.html` (meta), `app.js` (регистрация SW)

- [ ] **Step 1: Иконки** — `scripts/make_icons.py` (Pillow): фон #1F5C3D, буквы «Aa» цветом #F4F1EA шрифтом DejaVuSerif-Bold (найти через `fc-list | grep -i serif` или `/usr/share/fonts/...`), размер 512 → downscale 180 и 192. Запустить, проверить `file icons/*.png` и глазами.
- [ ] **Step 2: `manifest.webmanifest`**: `name: "Английские карточки"`, `short_name: "Карточки"`, `start_url: "./"`, `scope: "./"`, `display: "standalone"`, `background_color: "#F4F1EA"`, `theme_color: "#1F5C3D"`, `lang: "ru"`, icons 192 и 512 (`type: "image/png"`).
- [ ] **Step 3: `index.html`** — `<link rel="manifest">`, `<link rel="icon" href="icons/icon-192.png">`, `<link rel="apple-touch-icon" href="icons/icon-180.png">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, `<meta name="apple-mobile-web-app-status-bar-style" content="default">`, `<meta name="apple-mobile-web-app-title" content="Карточки">`, `<meta name="theme-color" content="#1F5C3D">`, `<title>Карточки</title>`.
- [ ] **Step 4: `sw.js`** — `CACHE = "en-cards-v1"`, precache `["./", "index.html", "styles.css", "app.js", "srs.js", "store.js", "data/words.json", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"]`; install → `cache.addAll`; activate → удалить старые кэши, `clients.claim()`; fetch → только GET, cache-first, при промахе `fetch` и положить в кэш. В `app.js` — `navigator.serviceWorker?.register("./sw.js")` в try/catch.
- [ ] **Step 5: Проверка офлайна** — через browser_exec: открыть `http://localhost:8765/`, дождаться `navigator.serviceWorker.controller`, затем CDP `Network.emulateNetworkConditions(offline=True)` и reload → приложение открывается, карточка работает, `data/words.json` отдан из кэша. Затем вернуть online, ошибок в консоли нет.
- [ ] **Step 6: Commit**: `git add manifest.webmanifest sw.js scripts/make_icons.py icons index.html app.js && git commit -m "add pwa manifest, icons and offline service worker"`

---

### Task 8: Публикация на GitHub Pages и README

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Репозиторий и push**

```bash
cd ~/projects/en-cards
gh repo create dimkaSus/en-cards --public --source=. --remote=origin --push --description "Карточки английских слов C1-C2 — PWA" --default-branch main
```

- [ ] **Step 2: Включить Pages**

```bash
gh api --method POST repos/dimkaSus/en-cards/pages -f "source[branch]=main" -f "source[path]=/"
gh api repos/dimkaSus/en-cards/pages --jq .html_url
```
Expected: `https://dimkasus.github.io/en-cards/`.

- [ ] **Step 3: Проверить, что сайт реально отвечает**

```bash
sleep 60
curl -s -o /dev/null -w '%{http_code}\n' https://dimkasus.github.io/en-cards/
curl -s https://dimkasus.github.io/en-cards/data/words.json | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['meta']['count'])"
```
Expected: `200`, затем `2136`. Затем открыть URL в браузере, пройти одну карточку (свежий профиль), убедиться, что без консольных ошибок и PWA-манифест подхватился (`js('document.querySelector("link[rel=manifest]").href')`).

- [ ] **Step 4: Дописать `README.md`** — что это, ссылка на приложение, установка на iPhone: «Safari → Поделиться → На экран „Домой“», локальный запуск, команды тестов (`node --test tests/*.test.mjs`, `python3 -m unittest discover -s tests -p 'test_build_words.py'`), пересборка словаря, атрибуция (ссылка на `ATTRIBUTION.md`), примечание, что прогресс хранится в браузере устройства.

- [ ] **Step 5: Commit и push**

```bash
git add README.md && git commit -m "document install and development" && git push
```

---

## Self-review (сделан при написании плана)

- Покрытие спеки: словарь и переводы — Task 1–3; сессия/карточка/очередь/«О приложении» — Task 6; алгоритм — Task 4; хранение — Task 5; PWA/иконки/офлайн — Task 7; хостинг/README/установка — Task 8. Не-цели не реализуются.
- Порядок C1→C2 и перемешивание — Task 2; формат даты — Task 4; счётчик новых — Task 4–5; пере-показ max 3 — Task 4–6.
- Открытых вопросов нет.
