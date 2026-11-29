// Remembered in this browser (localStorage): design settings and panel
// layout only, never wording. Wording is kept only in saved projects.
export const remembered = (key, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
};
export const remember = (key, v) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // not remembered
  }
};
