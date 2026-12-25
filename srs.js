// Логика интервальных повторений. Чистые функции, без DOM и хранилища.

import { bumpNewTaken } from "./store.js";

export const INTERVALS = [1, 3, 7, 16, 35, 75, 150, 300];
export const DAILY_NEW_LIMIT = 15;
export const MAX_SHOWS_PER_SESSION = 3;

export function wordKey(word) {
  return `${word.word}|${word.pos}`;
}

export function todayISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  return todayISO(new Date(y, m - 1, d + days));
}

export function grade(entry, answer, today) {
  if (answer === "solid") {
    const box = INTERVALS.length;
    return { box, due: addDays(today, INTERVALS[box - 1]) };
  }
  if (answer === "know") {
    const box = Math.min((entry?.box ?? 0) + 1, INTERVALS.length);
    return { box, due: addDays(today, INTERVALS[box - 1]) };
  }
  return { box: 0, due: addDays(today, 1) };
}

export function isDue(entry, today) {
  return !!entry && entry.due <= today;
}

export function answerCard(state, item, answer, day) {
  const key = wordKey(item);
  state.progress[key] = grade(state.progress[key], answer, day);
  if (item.isNew) {
    bumpNewTaken(state, day);
    item.isNew = false;
  }
  return state;
}

export function streakDays(state, today) {
  const days = state.days || {};
  let cursor = days[today] ? today : addDays(today, -1);
  let n = 0;
  while (days[cursor]) {
    n += 1;
    cursor = addDays(cursor, -1);
  }
  return n;
}

export function computeStats(words, state, today) {
  const progress = state.progress || {};
  const tomorrow = addDays(today, 1);
  const newToday = state.newTakenDate === today ? state.newTakenCount : 0;

  let learned = 0;
  let dueTomorrow = 0;
  let strong = 0;
  const boxes = Array(INTERVALS.length + 1).fill(0);
  for (const w of words) {
    const entry = progress[wordKey(w)];
    if (!entry) continue;
    learned += 1;
    if (entry.due <= tomorrow) dueTomorrow += 1;
    if (entry.box >= 5) strong += 1;
    if (Number.isInteger(entry.box) && entry.box >= 0 && entry.box < boxes.length) {
      boxes[entry.box] += 1;
    }
  }

  return {
    newToday,
    newNorm: DAILY_NEW_LIMIT,
    newRemaining: Math.max(0, DAILY_NEW_LIMIT - newToday),
    total: words.length,
    learned,
    strong,
    dueTomorrow,
    boxes,
    streak: streakDays(state, today),
  };
}

export function allWords(words) {
  return words
    .map((w) => ({ word: w.word, pos: w.pos, ru: w.ru }))
    .sort((a, b) => a.word.localeCompare(b.word, "en") || a.pos.localeCompare(b.pos, "en"));
}

export function filterWords(list, query) {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((w) => w.word.toLowerCase().includes(q) || w.ru.toLowerCase().includes(q));
}

export function last7Days(state, today) {
  const days = state.days || {};
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(today, -i);
    out.push({ date, count: days[date] || 0 });
  }
  return out;
}

function shuffle(items, rng) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function buildSession(words, state, today, rng = Math.random) {
  const progress = state.progress || {};
  const tomorrow = addDays(today, 1);

  const reviews = words
    .filter((w) => isDue(progress[wordKey(w)], today))
    .map((w) => ({ ...w, isNew: false }));

  const newTakenToday = state.newTakenDate === today ? state.newTakenCount : 0;
  const newQuota = Math.max(0, DAILY_NEW_LIMIT - newTakenToday);
  const newWords = words
    .filter((w) => !(wordKey(w) in progress))
    .slice(0, newQuota)
    .map((w) => ({ ...w, isNew: true }));

  const dueByTomorrow = words.filter((w) => {
    const entry = progress[wordKey(w)];
    return entry && entry.due <= tomorrow;
  }).length;
  const unstarted = words.filter((w) => !(wordKey(w) in progress)).length;
  const tomorrowCount = dueByTomorrow + Math.min(DAILY_NEW_LIMIT, unstarted);

  return { queue: [...shuffle(reviews, rng), ...newWords], tomorrowCount };
}

// Дополнительная порция новых слов сверх дневной нормы — по кнопке «Ещё новых слов».
export function buildExtraSession(words, state, count = DAILY_NEW_LIMIT) {
  const progress = state.progress || {};
  const newWords = words
    .filter((w) => !(wordKey(w) in progress))
    .slice(0, count)
    .map((w) => ({ ...w, isNew: true }));
  return { queue: newWords };
}
