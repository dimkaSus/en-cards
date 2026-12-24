import { MAX_SHOWS_PER_SESSION, wordKey, todayISO, buildSession, answerCard, computeStats } from "./srs.js";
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
const shows = new Map();

function plural(n, forms) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
  return forms[2];
}

function showCard(item) {
  current = item;
  const key = wordKey(item);
  shows.set(key, (shows.get(key) || 0) + 1);

  $("done").hidden = true;
  $("session").hidden = false;
  $("word").textContent = item.word;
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

  card.classList.remove("enter");
  void card.offsetWidth;
  card.classList.add("enter");
}

function showDone() {
  current = null;
  $("session").hidden = true;
  $("done").hidden = false;
  const stats = computeStats(words, state, currentDay());
  $("todayResult").textContent = `Сегодня — ${stats.newToday} из ${stats.newNorm} новых.`;
  const { tomorrowCount } = buildSession(words, state, currentDay());
  const t = $("tomorrow");
  if (tomorrowCount > 0) {
    t.textContent = `Завтра — ${tomorrowCount} ${plural(tomorrowCount, ["слово", "слова", "слов"])}.`;
    t.hidden = false;
  } else {
    t.textContent = "";
    t.hidden = true;
  }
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
  answerCard(state, item, answer, day);
  markActive(state, day);
  saveState(storage, state);
}

function renderStats() {
  const s = computeStats(words, state, currentDay());
  $("statToday").textContent =
    `${s.newToday} из ${s.newNorm}` + (s.newToday >= s.newNorm ? " · норма выполнена" : "");
  $("statStreak").textContent =
    s.streak === 0 ? "пока нет" : `${s.streak} ${plural(s.streak, ["день", "дня", "дней"])} подряд`;
  $("statLearned").textContent = `${s.learned} из ${s.total}`;
  $("statStrong").textContent = String(s.strong);
  $("statTomorrow").textContent = String(s.dueTomorrow);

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

function onKnow() {
  if (!current) return;
  applyAnswer(current, "know");
  advance();
}

function onForgot() {
  if (!current) return;
  applyAnswer(current, "forgot");
  $("translation").textContent = current.ru;
  $("translation").hidden = false;
  $("btnForgot").hidden = true;
  $("btnKnow").hidden = true;
  $("btnNext").hidden = false;
  $("card").classList.add("flipped");
}

function onNext() {
  if (!current) return;
  const key = wordKey(current);
  if ((shows.get(key) || 0) < MAX_SHOWS_PER_SESSION) {
    queue.push(current);
  }
  advance();
}

function bind() {
  $("btnKnow").addEventListener("click", onKnow);
  $("btnForgot").addEventListener("click", onForgot);
  $("btnNext").addEventListener("click", onNext);
  $("btnStats").addEventListener("click", () => {
    renderStats();
    $("stats").hidden = false;
  });
  $("btnBackStats").addEventListener("click", () => {
    $("stats").hidden = true;
  });
  $("btnAbout").addEventListener("click", () => {
    $("about").hidden = false;
  });
  $("btnBack").addEventListener("click", () => {
    $("about").hidden = true;
  });
}

async function init() {
  const res = await fetch("data/words.json");
  const data = await res.json();
  words = data.words;
  state = loadState(storage);
  today = todayISO();
  queue = buildSession(words, state, today).queue;
  bind();
  advance();
}

init();

if ("serviceWorker" in navigator) {
  try {
    navigator.serviceWorker.register("./sw.js");
  } catch {
    // без service worker приложение работает, просто без офлайна
  }
}
