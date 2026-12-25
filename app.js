import {
  MAX_SHOWS_PER_SESSION,
  wordKey,
  todayISO,
  buildSession,
  answerCard,
  computeStats,
  allWords,
  filterWords,
  last7Days,
  buildExtraSession,
} from "./srs.js";
import { loadState, saveState, markActive } from "./store.js";

const POS_RU = {
  noun: "существительное",
  verb: "глагол",
  adjective: "прилагательное",
  adverb: "наречие",
  preposition: "предлог",
};

const $ = (id) => document.getElementById(id);

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

let words = [];
let state;
let today;
let queue = [];
let current = null;
let lastAnswerAt = 0;
let shows = new Map();
let undoSnapshot = null;
let undoTimeout = 0;
const UNDO_WINDOW_MS = 5000;
let animating = false;
let flyTimer = 0;
const FLY_MS = 330;
const WEEKDAYS_RU = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

// Двойной тап по «Помню» не должен оценивать следующую, ещё не показанную карточку.
function locked() {
  const now = Date.now();
  if (now - lastAnswerAt < 200) return true;
  lastAnswerAt = now;
  return false;
}

function plural(n, forms) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
  return forms[2];
}

// Длинное слово не должно рваться посреди строки: подбираем кегль под ширину карточки.
function fitWordSize(el, max = 56) {
  let fs = max;
  el.style.fontSize = `${fs}px`;
  let guard = 0;
  while (el.offsetHeight > fs * 1.35 && fs > 12 && guard < 24) {
    fs *= 0.9;
    el.style.fontSize = `${fs}px`;
    guard += 1;
  }
}

function showCard(item, { count = true, animate = true } = {}) {
  current = item;
  const key = wordKey(item);
  if (count) shows.set(key, (shows.get(key) || 0) + 1);

  $("done").hidden = true;
  $("session").hidden = false;
  const w = $("word");
  w.textContent = item.word;
  fitWordSize(w, 56);
  $("pos").textContent = POS_RU[item.pos] || item.pos;
  $("backWord").textContent = item.word;

  const tr = $("translation");
  tr.textContent = "";
  tr.hidden = true;

  const card = $("card");
  card.classList.remove("flipped");

  $("btnForgot").hidden = false;
  $("btnKnow").hidden = false;
  $("btnNext").hidden = true;
  $("btnSolid").hidden = false;

  card.classList.remove("enter");
  if (animate) {
    void card.offsetWidth;
    card.classList.add("enter");
  }
  renderPips();
}

function showDone() {
  current = null;
  $("session").hidden = true;
  $("done").hidden = false;
  const stats = computeStats(words, state, currentDay());
  $("todayResult").textContent =
    stats.newToday > stats.newNorm
      ? `Сегодня — ${stats.newToday} новых, норма ${stats.newNorm} перекрыта.`
      : `Сегодня — ${stats.newToday} из ${stats.newNorm} новых.`;
  const { tomorrowCount } = buildSession(words, state, currentDay());
  const t = $("tomorrow");
  if (tomorrowCount > 0) {
    t.textContent = `Завтра — ${tomorrowCount} ${plural(tomorrowCount, ["слово", "слова", "слов"])}.`;
    t.hidden = false;
  } else {
    t.textContent = "";
    t.hidden = true;
  }
  $("btnMoreNew").hidden = stats.total - stats.learned <= 0;
  renderPips();
}

function advance() {
  const item = queue.shift();
  if (!item) {
    showDone();
    return;
  }
  showCard(item);
}

function currentDay() {
  today = todayISO();
  return today;
}

function applyAnswer(item, answer) {
  const day = currentDay();
  offerUndo();
  answerCard(state, item, answer, day);
  markActive(state, day);
  saveState(storage, state);
}

function offerUndo() {
  undoSnapshot = {
    state: JSON.parse(JSON.stringify(state)),
    queue: queue.slice(),
    item: { ...current },
    shows: new Map(shows),
  };
  $("btnUndo").hidden = false;
  clearTimeout(undoTimeout);
  undoTimeout = setTimeout(() => {
    undoSnapshot = null;
    $("btnUndo").hidden = true;
  }, UNDO_WINDOW_MS);
}

function onUndo() {
  if (!undoSnapshot) return;
  const wasFlying = animating;
  if (animating) {
    clearTimeout(flyTimer);
    animating = false;
  }
  const snap = undoSnapshot;
  undoSnapshot = null;
  clearTimeout(undoTimeout);
  $("btnUndo").hidden = true;
  state = snap.state;
  queue = snap.queue;
  shows = snap.shows;
  saveState(storage, state);
  const card = $("card");
  if (wasFlying) {
    card.classList.add("snap");
    card.classList.remove("fly");
  }
  showCard(snap.item, { count: false, animate: !wasFlying });
  if (wasFlying) {
    void card.offsetWidth;
    card.classList.remove("snap");
  }
}

function dismissUndo() {
  undoSnapshot = null;
  clearTimeout(undoTimeout);
  $("btnUndo").hidden = true;
}

function speak(word) {
  if (!("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
  try {
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    const voices = synth.getVoices ? synth.getVoices() : [];
    const hasGB = voices.some((v) => v.lang === "en-GB");
    const en = voices.find((v) => v.lang && String(v.lang).toLowerCase().startsWith("en"));
    // Голос не назначаем напрямую: в некоторых браузерах это бросает TypeError, а lang достаточно для выбора голоса.
    utter.lang = hasGB ? "en-GB" : en ? en.lang : "en-GB";
    utter.rate = 0.95;
    synth.speak(utter);
  } catch {
    // озвучка недоступна — молча пропускаем
  }
}

function renderStats() {
  const s = computeStats(words, state, currentDay());
  $("statToday").textContent =
    s.newToday > s.newNorm
      ? `${s.newNorm} из ${s.newNorm} · норма выполнена (+${s.newToday - s.newNorm} сверх)`
      : `${s.newToday} из ${s.newNorm}` + (s.newToday >= s.newNorm ? " · норма выполнена" : "");
  $("statStreak").textContent =
    s.streak === 0 ? "пока нет" : `${s.streak} ${plural(s.streak, ["день", "дня", "дней"])} подряд`;
  $("statLearned").textContent = `${s.learned} из ${s.total}`;
  $("statStrong").textContent = String(s.strong);
  $("statTomorrow").textContent = String(s.dueTomorrow);
  renderWeek();

  const bar = $("statBoxes");
  bar.textContent = "";
  s.boxes.forEach((count, box) => {
    if (!count) return;
    const seg = document.createElement("span");
    seg.style.flex = `${count}`;
    seg.style.opacity = String(0.22 + (box / 8) * 0.78);
    bar.appendChild(seg);
  });
}

function renderWeek() {
  const strip = $("statWeek");
  strip.textContent = "";
  for (const { date, count } of last7Days(state, currentDay())) {
    const cell = document.createElement("div");
    cell.className = "week-day" + (count > 0 ? " on" : "") + (date === today ? " today" : "");
    const dot = document.createElement("span");
    dot.className = "week-dot";
    const label = document.createElement("span");
    label.className = "week-label";
    const [y, m, d] = date.split("-").map(Number);
    label.textContent = WEEKDAYS_RU[new Date(y, m - 1, d).getDay()];
    cell.title = `${date}: ${count}`;
    cell.append(dot, label);
    strip.appendChild(cell);
  }
}

function renderPips() {
  if (!state || !words.length) return;
  const s = computeStats(words, state, currentDay());
  const box = $("pips");
  box.textContent = "";
  for (let k = 0; k < s.newNorm; k++) {
    const d = document.createElement("span");
    d.className = "pip" + (k < s.newToday ? " is-done" : k === s.newToday ? " now" : "");
    box.appendChild(d);
  }
}

function openMenu() {
  const sheet = $("menuSheet");
  dismissUndo();
  sheet.inert = false;
  sheet.classList.add("open");
  $("menuBackdrop").hidden = false;
  $("btnMore").setAttribute("aria-expanded", "true");
  const first = sheet.querySelector("button");
  if (first) first.focus();
}

function closeMenu(returnFocus = true) {
  const sheet = $("menuSheet");
  const hadFocus = sheet.contains(document.activeElement);
  sheet.classList.remove("open");
  sheet.inert = true;
  $("menuBackdrop").hidden = true;
  $("btnMore").setAttribute("aria-expanded", "false");
  if (returnFocus && hadFocus) $("btnMore").focus();
}

function renderWordsList() {
  const list = allWords(words);
  const shown = filterWords(list, $("wordsSearch").value);
  const note = $("wordsNote");
  if (list.length === 0) {
    note.textContent = "Список пуст.";
    note.hidden = false;
  } else if (shown.length === 0) {
    note.textContent = "Ничего не найдено.";
    note.hidden = false;
  } else {
    note.hidden = true;
  }
  const ul = $("wordsList");
  ul.textContent = "";
  const frag = document.createDocumentFragment();
  for (const w of shown) {
    const li = document.createElement("li");
    const en = document.createElement("span");
    en.className = "w-en";
    en.textContent = w.word;
    const ru = document.createElement("span");
    ru.className = "w-ru";
    ru.textContent = w.ru;
    li.append(en, ru);
    frag.appendChild(li);
  }
  ul.appendChild(frag);
}

function reduceMotion() {
  return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function flyOut() {
  if (reduceMotion()) {
    advance();
    return;
  }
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

function onKnow() {
  if (!current || animating || locked()) return;
  applyAnswer(current, "know");
  flyOut();
}

function onSolid() {
  if (!current || animating || locked()) return;
  applyAnswer(current, "solid");
  flyOut();
}

function onForgot() {
  if (!current || animating || locked()) return;
  applyAnswer(current, "forgot");
  $("translation").textContent = current.ru;
  $("translation").hidden = false;
  $("btnForgot").hidden = true;
  $("btnKnow").hidden = true;
  $("btnSolid").hidden = true;
  $("btnNext").hidden = false;
  $("card").classList.add("flipped");
}

function onNext() {
  if (!current || animating) return;
  const key = wordKey(current);
  if ((shows.get(key) || 0) < MAX_SHOWS_PER_SESSION) {
    queue.push(current);
  }
  advance();
}

function onMoreNew() {
  if (!state || !words.length) return;
  const { queue: extra } = buildExtraSession(words, state);
  if (!extra.length) return;
  queue = extra;
  advance();
}

function bind() {
  $("btnKnow").addEventListener("click", onKnow);
  $("btnForgot").addEventListener("click", onForgot);
  $("btnNext").addEventListener("click", onNext);
  $("btnSolid").addEventListener("click", onSolid);
  $("btnUndo").addEventListener("click", onUndo);
  $("btnMoreNew").addEventListener("click", onMoreNew);
  document.querySelectorAll(".link-speak").forEach((b) => {
    b.addEventListener("click", () => {
      if (current) speak(current.word);
    });
  });
  document.addEventListener("keydown", (e) => {
    if (!$("menuBackdrop").hidden) {
      if (e.key === "Escape") closeMenu();
      return;
    }
    if (e.target instanceof HTMLInputElement) return;
    if (!$("stats").hidden || !$("words").hidden || !$("about").hidden) return;
    if (!current) return;
    const flipped = $("card").classList.contains("flipped");
    if (flipped) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
        e.preventDefault();
        onNext();
      }
      return;
    }
    if (e.key === "ArrowRight" || e.key === " ") {
      e.preventDefault();
      onKnow();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onForgot();
    }
  });
  $("btnMore").addEventListener("click", openMenu);
  $("menuBackdrop").addEventListener("click", closeMenu);
  $("btnStats").addEventListener("click", () => {
    if (!state) return;
    closeMenu(false);
    renderStats();
    $("stats").hidden = false;
    $("btnBackStats").focus();
  });
  $("btnBackStats").addEventListener("click", () => {
    $("stats").hidden = true;
  });
  $("btnWords").addEventListener("click", () => {
    if (!state) return;
    closeMenu(false);
    $("wordsSearch").value = "";
    renderWordsList();
    $("words").hidden = false;
    $("btnBackWords").focus();
  });
  $("wordsSearch").addEventListener("input", renderWordsList);
  $("btnBackWords").addEventListener("click", () => {
    $("words").hidden = true;
  });
  $("btnAbout").addEventListener("click", () => {
    closeMenu(false);
    $("about").hidden = false;
    $("btnBack").focus();
  });
  $("btnBack").addEventListener("click", () => {
    $("about").hidden = true;
  });
}

async function init() {
  bind();
  if (!("speechSynthesis" in window)) {
    document.querySelectorAll(".link-speak").forEach((b) => {
      b.hidden = true;
    });
  }
  try {
    const res = await fetch("data/words.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    words = data.words;
    state = loadState(storage);
    today = todayISO();
    queue = buildSession(words, state, today).queue;
    advance();
  } catch {
    $("session").hidden = true;
    $("error").hidden = false;
  }
}

init();

if ("serviceWorker" in navigator) {
  // Ошибку регистрации глотаем: без service worker приложение работает, просто без офлайна.
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
