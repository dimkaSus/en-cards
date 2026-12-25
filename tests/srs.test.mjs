import { test } from "node:test";
import assert from "node:assert/strict";
import {
  INTERVALS,
  DAILY_NEW_LIMIT,
  MAX_SHOWS_PER_SESSION,
  wordKey,
  todayISO,
  addDays,
  grade,
  isDue,
  buildSession,
  answerCard,
  streakDays,
  computeStats,
  allWords,
  filterWords,
  last7Days,
  buildExtraSession,
} from "../srs.js";

function makeWords(n) {
  return Array.from({ length: n }, (_, i) => ({
    word: `w${String(i).padStart(2, "0")}`,
    pos: "noun",
    level: "C1",
    ru: `слово${i}`,
  }));
}

const TODAY = "2026-12-24";
const TOMORROW = "2026-12-25";

test("константы соответствуют спеке", () => {
  assert.deepEqual(INTERVALS, [1, 3, 7, 16, 35, 75, 150, 300]);
  assert.equal(DAILY_NEW_LIMIT, 15);
  assert.equal(MAX_SHOWS_PER_SESSION, 3);
});

test("addDays: границы года, месяца и DST", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-28", 1), "2026-03-29");
  assert.equal(addDays("2026-10-24", 1), "2026-10-25");
  assert.equal(addDays(TODAY, 300), "2027-10-20");
});

test("todayISO: локальная дата с нулями", () => {
  assert.equal(todayISO(new Date(2026, 11, 5)), "2026-12-05");
  assert.equal(todayISO(new Date(2026, 0, 1)), "2026-01-01");
});

test("grade: первое «Помню» у нового слова даёт box 1 и due через день", () => {
  assert.deepEqual(grade(undefined, "know", TODAY), { box: 1, due: "2026-12-25" });
});

test("grade: «Помню» поднимает коробку и берёт следующий интервал", () => {
  assert.deepEqual(grade({ box: 1, due: "2026-12-25" }, "know", "2026-12-25"), {
    box: 2,
    due: "2026-12-28",
  });
});

test("grade: box 8 не растёт, интервал 300 дней", () => {
  assert.deepEqual(grade({ box: 8, due: TODAY }, "know", TODAY), {
    box: 8,
    due: "2027-10-20",
  });
});

test("grade: «Не помню» обнуляет коробку и переносит на завтра", () => {
  assert.deepEqual(grade({ box: 4, due: TODAY }, "forgot", TODAY), {
    box: 0,
    due: "2026-12-25",
  });
});

test("grade: новое слово с «Не помню» тоже получает box 0, due завтра", () => {
  assert.deepEqual(grade(undefined, "forgot", TODAY), { box: 0, due: "2026-12-25" });
});

test("wordKey: один headword с разными pos — разные ключи", () => {
  const a = { word: "abstract", pos: "noun" };
  const b = { word: "abstract", pos: "adjective" };
  assert.notEqual(wordKey(a), wordKey(b));
  assert.equal(wordKey(a), "abstract|noun");
});

test("isDue: due <= today, нет записи — не due", () => {
  assert.equal(isDue({ box: 1, due: TODAY }, TODAY), true);
  assert.equal(isDue({ box: 1, due: "2026-12-20" }, TODAY), true);
  assert.equal(isDue({ box: 1, due: TOMORROW }, TODAY), false);
  assert.equal(isDue(undefined, TODAY), false);
});

test("buildSession: пустой прогресс → 15 новых в порядке списка, tomorrowCount 15", () => {
  const words = makeWords(15);
  const { queue, tomorrowCount } = buildSession(
    words,
    { progress: {}, newTakenDate: null, newTakenCount: 0 },
    TODAY,
    () => 0.5,
  );
  assert.equal(queue.length, 15);
  assert.ok(queue.every((w) => w.isNew === true));
  assert.deepEqual(queue.map((w) => w.word), words.slice(0, 15).map((w) => w.word));
  assert.equal(tomorrowCount, 15);
});

test("buildSession: просроченные повторения идут раньше новых, включая давно просроченные", () => {
  const words = makeWords(15);
  const progress = {
    "w00|noun": { box: 2, due: TODAY },
    "w01|noun": { box: 2, due: "2026-12-17" },
    "w02|noun": { box: 2, due: TOMORROW },
  };
  const { queue } = buildSession(words, { progress, newTakenDate: null, newTakenCount: 0 }, TODAY, () => 0.5);
  const reviews = queue.filter((w) => !w.isNew);
  const fresh = queue.filter((w) => w.isNew);
  assert.deepEqual(new Set(reviews.map((w) => w.word)), new Set(["w00", "w01"]));
  assert.equal(fresh.length, 12);
  // все повторения стоят до первого нового слова
  const firstNewIdx = queue.findIndex((w) => w.isNew);
  assert.ok(queue.slice(firstNewIdx).every((w) => w.isNew));
});

test("buildSession: дневной лимит учитывает уже взятые сегодня новые", () => {
  const words = makeWords(15);
  const { queue } = buildSession(
    words,
    { progress: {}, newTakenDate: TODAY, newTakenCount: 4 },
    TODAY,
    () => 0.5,
  );
  assert.equal(queue.filter((w) => w.isNew).length, 11);
});

test("buildSession: вчерашний счётчик новых не действует сегодня", () => {
  const words = makeWords(15);
  const { queue } = buildSession(
    words,
    { progress: {}, newTakenDate: "2026-12-23", newTakenCount: 10 },
    TODAY,
    () => 0.5,
  );
  assert.equal(queue.filter((w) => w.isNew).length, 15);
});

test("buildSession: due === today уже повторение, due === tomorrow — ещё нет", () => {
  const words = makeWords(15);
  const progress = {
    "w00|noun": { box: 1, due: TODAY },
    "w01|noun": { box: 1, due: TOMORROW },
  };
  const { queue } = buildSession(words, { progress, newTakenDate: TODAY, newTakenCount: 10 }, TODAY, () => 0.5);
  assert.deepEqual(queue.filter((w) => !w.isNew).map((w) => w.word), ["w00"]);
});

test("buildSession: tomorrowCount = due<=завтра + остаток новых", () => {
  const words = makeWords(15);
  const progress = {
    "w00|noun": { box: 1, due: TOMORROW },
    "w01|noun": { box: 1, due: TOMORROW },
    "w02|noun": { box: 1, due: TOMORROW },
    "w03|noun": { box: 0, due: "2026-12-18" }, // просрочено в прошлом — тоже войдёт
  };
  // 3 слова due завтра + 1 просроченное = 4 повторения; не начатых 11 → min(15, 11) = 11
  const { tomorrowCount } = buildSession(
    words,
    { progress, newTakenDate: TODAY, newTakenCount: 10 },
    TODAY,
    () => 0.5,
  );
  assert.equal(tomorrowCount, 15);
});

test("buildSession: не мутирует входные слова и прогресс", () => {
  const words = makeWords(12);
  const snapshot = JSON.stringify(words);
  const state = { progress: {}, newTakenDate: null, newTakenCount: 0 };
  buildSession(words, state, TODAY, () => 0.5);
  assert.equal(JSON.stringify(words), snapshot);
  assert.deepEqual(state.progress, {});
});

test("answerCard: ответ после смены суток списывается с нового дневного лимита", () => {
  const state = { progress: {}, newTakenDate: "2026-12-24", newTakenCount: 10 };
  const item = { word: "w00", pos: "noun", level: "C1", ru: "слово0", isNew: true };
  answerCard(state, item, "know", "2026-12-25");
  assert.equal(state.newTakenDate, "2026-12-25");
  assert.equal(state.newTakenCount, 1);
  assert.deepEqual(state.progress["w00|noun"], { box: 1, due: "2026-12-26" });
  assert.equal(item.isNew, false);
});

test("answerCard: «Не помню» на новом слове пишет box 0, due завтра и тратит лимит", () => {
  const state = { progress: {}, newTakenDate: null, newTakenCount: 0 };
  const item = { word: "w00", pos: "noun", level: "C1", ru: "слово0", isNew: true };
  answerCard(state, item, "forgot", TODAY);
  assert.equal(state.newTakenDate, TODAY);
  assert.equal(state.newTakenCount, 1);
  assert.deepEqual(state.progress["w00|noun"], { box: 0, due: TOMORROW });
  assert.equal(item.isNew, false);
});

test("answerCard: повторный ответ на то же слово в сессии не тратит лимит второй раз", () => {
  const state = { progress: {}, newTakenDate: null, newTakenCount: 0 };
  const item = { word: "w00", pos: "noun", level: "C1", ru: "слово0", isNew: true };
  answerCard(state, item, "forgot", TODAY);
  answerCard(state, item, "know", TODAY);
  assert.equal(state.newTakenCount, 1);
  assert.deepEqual(state.progress["w00|noun"], { box: 1, due: "2026-12-25" });
});

test("streakDays: без активности 0", () => {
  assert.equal(streakDays({ days: {} }, TODAY), 0);
  assert.equal(streakDays({}, TODAY), 0);
});

test("streakDays: считает подряд до сегодня и рвётся на пропуске", () => {
  const days = { "2026-12-24": 3, "2026-12-23": 5, "2026-12-22": 1, "2026-12-20": 9 };
  assert.equal(streakDays({ days }, TODAY), 3);
});

test("streakDays: сегодня ещё не занимался, но вчера — серия за вчера сохраняется", () => {
  const days = { "2026-12-23": 5, "2026-12-22": 1 };
  assert.equal(streakDays({ days }, TODAY), 2);
});

test("streakDays: пропущен вчера — серия сгорела", () => {
  const days = { "2026-12-22": 5, "2026-12-24": 1 };
  assert.equal(streakDays({ days }, TODAY), 1);
});

test("computeStats: сегодня, серия, изучено, закреплено, завтра и коробки", () => {
  const words = makeWords(15);
  const progress = {
    "w00|noun": { box: 1, due: TOMORROW },
    "w01|noun": { box: 5, due: "2027-01-28" },
    "w02|noun": { box: 8, due: "2027-10-20" },
    "w03|noun": { box: 0, due: "2026-12-18" },
  };
  const state = {
    progress,
    newTakenDate: TODAY,
    newTakenCount: 12,
    days: { [TODAY]: 12, "2026-12-23": 9 },
  };
  const s = computeStats(words, state, TODAY);
  assert.equal(s.newToday, 12);
  assert.equal(s.newNorm, 15);
  assert.equal(s.newRemaining, 3);
  assert.equal(s.total, 15);
  assert.equal(s.learned, 4);
  assert.equal(s.dueTomorrow, 2);
  assert.equal(s.strong, 2);
  assert.equal(s.streak, 2);
  assert.deepEqual(s.boxes, [1, 1, 0, 0, 0, 1, 0, 0, 1]);
});

test("computeStats: новый день — счётчик новых обнулён", () => {
  const words = makeWords(15);
  const state = { progress: {}, newTakenDate: "2026-12-23", newTakenCount: 15, days: { "2026-12-23": 15 } };
  const s = computeStats(words, state, TODAY);
  assert.equal(s.newToday, 0);
  assert.equal(s.newRemaining, 15);
  assert.equal(s.streak, 1);
});

test("grade: «Знаю твёрдо» сразу ставит 8-ю коробку и due через 300 дней", () => {
  assert.deepEqual(grade(undefined, "solid", TODAY), { box: 8, due: "2027-10-20" });
  assert.deepEqual(grade({ box: 3, due: "2027-01-02" }, "solid", TODAY), { box: 8, due: "2027-10-20" });
});

test("answerCard: «Знаю твёрдо» по новому слову тратит дневной лимит один раз", () => {
  const state = { progress: {}, newTakenDate: null, newTakenCount: 0 };
  const item = { word: "w00", pos: "noun", level: "C1", ru: "слово0", isNew: true };
  answerCard(state, item, "solid", TODAY);
  assert.equal(state.newTakenCount, 1);
  assert.deepEqual(state.progress["w00|noun"], { box: 8, due: "2027-10-20" });
});

test("allWords: все слова словаря по алфавиту, с переводом", () => {
  const words = [
    { word: "cloak", pos: "noun", level: "C1", ru: "плащ" },
    { word: "abhor", pos: "verb", level: "C2", ru: "ненавидеть" },
    { word: "zest", pos: "noun", level: "C2", ru: "азарт" },
  ];
  assert.deepEqual(allWords(words), [
    { word: "abhor", pos: "verb", ru: "ненавидеть" },
    { word: "cloak", pos: "noun", ru: "плащ" },
    { word: "zest", pos: "noun", ru: "азарт" },
  ]);
});

test("allWords: пустой словарь → пустой список", () => {
  assert.deepEqual(allWords([]), []);
});

test("buildExtraSession: даёт до 15 новых слов сверх лимита", () => {
  const words = makeWords(30);
  const { queue } = buildExtraSession(words, { progress: {}, newTakenDate: TODAY, newTakenCount: 15 });
  assert.equal(queue.length, 15);
  assert.ok(queue.every((w) => w.isNew === true));
  assert.deepEqual(queue.map((w) => w.word), words.slice(0, 15).map((w) => w.word));
});

test("buildExtraSession: пропускает изученные и режет по count", () => {
  const words = makeWords(30);
  const progress = {};
  for (let i = 0; i < 10; i++) progress[`w${String(i).padStart(2, "0")}|noun`] = { box: 1, due: TOMORROW };
  const { queue } = buildExtraSession(words, { progress }, 5);
  assert.deepEqual(queue.map((w) => w.word), words.slice(10, 15).map((w) => w.word));
});

test("buildExtraSession: все слова изучены → пустая очередь", () => {
  const words = makeWords(3);
  const progress = {};
  for (const w of words) progress[w.word + "|noun"] = { box: 1, due: TOMORROW };
  assert.deepEqual(buildExtraSession(words, { progress }).queue, []);
});

test("filterWords: подстрока в слове и переводе, без регистра; пустой запрос — весь список", () => {
  const list = [
    { word: "cloak", pos: "noun", ru: "плащ" },
    { word: "abhor", pos: "verb", ru: "ненавидеть" },
  ];
  assert.deepEqual(filterWords(list, "CLO"), [list[0]]);
  assert.deepEqual(filterWords(list, "ненав"), [list[1]]);
  assert.deepEqual(filterWords(list, "  "), list);
  assert.deepEqual(filterWords(list, "xyz"), []);
});

test("last7Days: семь дней от today-6 до сегодня со счётчиками", () => {
  const state = { days: { "2026-12-24": 5, "2026-12-22": 2 } };
  const days = last7Days(state, TODAY);
  assert.equal(days.length, 7);
  assert.equal(days[0].date, "2026-12-18");
  assert.equal(days[6].date, "2026-12-24");
  assert.deepEqual(days.map((d) => d.count), [0, 0, 0, 0, 2, 0, 5]);
  assert.deepEqual(last7Days({}, TODAY).map((d) => d.count), [0, 0, 0, 0, 0, 0, 0]);
});
