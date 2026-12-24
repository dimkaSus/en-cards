// Хранение прогресса в localStorage. Устойчиво к отсутствию хранилища и битым данным.

export const STORAGE_KEY = "en-cards-v1";

export function defaultState() {
  return { progress: {}, newTakenDate: null, newTakenCount: 0, days: {} };
}

export function loadState(storage) {
  if (!storage) return defaultState();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const state = JSON.parse(raw);
    if (
      !state ||
      typeof state !== "object" ||
      typeof state.progress !== "object" ||
      state.progress === null ||
      Array.isArray(state.progress)
    ) {
      return defaultState();
    }
    return {
      progress: state.progress,
      newTakenDate: state.newTakenDate ?? null,
      newTakenCount: Number.isInteger(state.newTakenCount) ? state.newTakenCount : 0,
      days:
        state.days && typeof state.days === "object" && !Array.isArray(state.days) ? state.days : {},
    };
  } catch {
    return defaultState();
  }
}

export function saveState(storage, state) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // приватный режим или переполнение — работаем в памяти
  }
}

export function bumpNewTaken(state, today) {
  if (state.newTakenDate !== today) {
    state.newTakenDate = today;
    state.newTakenCount = 1;
  } else {
    state.newTakenCount += 1;
  }
  return state;
}

export function markActive(state, day) {
  if (!state.days || typeof state.days !== "object" || Array.isArray(state.days)) {
    state.days = {};
  }
  state.days[day] = (state.days[day] || 0) + 1;
  return state;
}
