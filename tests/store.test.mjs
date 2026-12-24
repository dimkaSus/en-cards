import { test } from "node:test";
import assert from "node:assert/strict";
import { STORAGE_KEY, defaultState, loadState, saveState, bumpNewTaken, markActive } from "../store.js";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("STORAGE_KEY", () => {
  assert.equal(STORAGE_KEY, "en-cards-v1");
});

test("roundtrip: saveState → loadState", () => {
  const s = fakeStorage();
  const state = {
    progress: { "abhor|verb": { box: 2, due: "2026-12-27" } },
    newTakenDate: "2026-12-24",
    newTakenCount: 3,
    days: { "2026-12-24": 5 },
  };
  saveState(s, state);
  assert.deepEqual(loadState(s), state);
});

test("loadState(null) → дефолт", () => {
  assert.deepEqual(loadState(null), { progress: {}, newTakenDate: null, newTakenCount: 0, days: {} });
});

test("старый формат без days → days пустой объект", () => {
  const s = fakeStorage();
  s.setItem(
    STORAGE_KEY,
    JSON.stringify({
      progress: { "abhor|verb": { box: 2, due: "2026-12-27" } },
      newTakenDate: "2026-12-24",
      newTakenCount: 3,
    }),
  );
  const loaded = loadState(s);
  assert.deepEqual(loaded.days, {});
  assert.deepEqual(loaded.progress, { "abhor|verb": { box: 2, due: "2026-12-27" } });
});

test("days не объект → days пустой объект, прогресс цел", () => {
  const s = fakeStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ progress: {}, days: [] }));
  assert.deepEqual(loadState(s).days, {});
});

test("saveState(null, state) не кидает", () => {
  assert.doesNotThrow(() => saveState(null, defaultState()));
});

test("битый JSON → дефолт", () => {
  const s = fakeStorage();
  s.setItem(STORAGE_KEY, "{");
  assert.deepEqual(loadState(s), defaultState());
});

test("progress не объект → дефолт", () => {
  const s = fakeStorage();
  s.setItem(STORAGE_KEY, JSON.stringify({ progress: [] }));
  assert.deepEqual(loadState(s), defaultState());
  s.setItem(STORAGE_KEY, JSON.stringify({ progress: null }));
  assert.deepEqual(loadState(s), defaultState());
});

test("storage, кидающий на setItem, не роняет saveState", () => {
  const s = {
    getItem: () => null,
    setItem: () => {
      const e = new Error("QuotaExceededError");
      e.name = "QuotaExceededError";
      throw e;
    },
  };
  assert.doesNotThrow(() => saveState(s, defaultState()));
});

test("bumpNewTaken: новый день — сброс на 1", () => {
  const state = { progress: {}, newTakenDate: "2026-12-23", newTakenCount: 10 };
  const out = bumpNewTaken(state, "2026-12-24");
  assert.equal(out.newTakenDate, "2026-12-24");
  assert.equal(out.newTakenCount, 1);
  assert.equal(out, state);
});

test("bumpNewTaken: тот же день — инкремент", () => {
  const state = { progress: {}, newTakenDate: "2026-12-24", newTakenCount: 4 };
  bumpNewTaken(state, "2026-12-24");
  assert.equal(state.newTakenCount, 5);
});

test("bumpNewTaken: пустая дата — как новый день", () => {
  const state = defaultState();
  bumpNewTaken(state, "2026-12-24");
  assert.deepEqual(state, { progress: {}, newTakenDate: "2026-12-24", newTakenCount: 1, days: {} });
});

test("markActive: первый ответ за день — 1, дальше инкремент, разные дни раздельно", () => {
  const state = defaultState();
  markActive(state, "2026-12-24");
  markActive(state, "2026-12-24");
  markActive(state, "2026-12-25");
  assert.deepEqual(state.days, { "2026-12-24": 2, "2026-12-25": 1 });
  assert.equal(markActive(state, "2026-12-25"), state);
});

test("markActive: без поля days не падает", () => {
  const state = { progress: {}, newTakenDate: null, newTakenCount: 0 };
  markActive(state, "2026-12-24");
  assert.deepEqual(state.days, { "2026-12-24": 1 });
});
