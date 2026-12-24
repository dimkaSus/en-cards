// Хранение прогресса в localStorage. Устойчиво к отсутствию хранилища и битым данным.

export const STORAGE_KEY = "en-cards-v1";

export function defaultState() {
  return { progress: {}, newTakenDate: null, newTakenCount: 0 };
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
