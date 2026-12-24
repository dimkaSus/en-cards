# Английские карточки

PWA-тренажёр английских слов уровня C1–C2: один экран с карточкой, готовый
словарь внутри, интервальные повторения, работа офлайн.

Приложение: https://dimkasus.github.io/en-cards/

## Установка на iPhone

1. Открыть https://dimkasus.github.io/en-cards/ в Safari.
2. Нажать «Поделиться» → «На экран „Домой“».
3. Открывается как обычное приложение, работает без интернета.

## Как это работает

- 2076 карточек (1086 C1 + 990 C2) с русскими переводами.
- Каждый день: все слова к повторению плюс до 10 новых.
- Два ответа на карточке: «Не помню» и «Помню».
- Интервалы: 1, 3, 7, 16, 35, 75, 150, 300 дней.
- Прогресс хранится в браузере устройства. Смена устройства или очистка
  данных сайта обнуляет прогресс.

## Запуск локально

```bash
python3 -m http.server 8000
```

Открыть http://localhost:8000/.

## Тесты

```bash
node --test tests/
python3 -m unittest discover -s tests -p 'test_build_words.py'
```

## Пересборка словаря и иконок

```bash
python3 scripts/build_words.py data/octanove-c1c2.csv data/translations.tsv data/words.json
python3 scripts/make_icons.py
```

Правки переводов вносятся в `data/translations.tsv`, затем словарь
пересобирается той же командой.

## Документы

- Дизайн: `docs/superpowers/specs/2026-12-24-english-cards-design.md`
- План: `docs/superpowers/plans/2026-12-24-english-cards.md`
- Атрибуция: `ATTRIBUTION.md` (словарь Octanove Vocabulary Profile C1–C2, CC BY-SA 4.0)
