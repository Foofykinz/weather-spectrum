// A new edition of a saved piece ("My series", docs/studio-creative-experience-report.md): the
// same design, brand and words, with the data that followed "now" when it was saved moved on to
// now. A choice fixed on a past moment (a storm day years ago, a chosen year) stays as it was:
// nothing is quietly swapped. Everything moved is listed, for the message shown with the edition.
//
// Rules (state.data, the editor's data choices):
// - year (and month, for a month): moved to now when they were the year (month) it was saved in.
// - histMo/histDy ("this day in history"): moved to today when they were the day it was saved;
//   the tornado picked for that date (histKey) goes with it.
// - trackDay (tornado tracks): within 14 days before saving it's read as "the newest surveyed
//   day" and cleared, so the template finds the newest again; older days are kept.
// - liveKey / radarKey (a warning picked): warnings end, so they're cleared and the template
//   picks from the warnings in effect now. A past radar case (radarSrc 'past') is kept.
// - Relative choices (today's outlook, day 2, yesterday's reports, tomorrow's temps) already
//   follow the day, so they're left alone.
// Statistics designs keep their year (the final records change once a year); forecasts have
// their own "Next forecast" (forNewPeriod in forecast/model.js), so they aren't handled here.

const DAY = 86400000;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function nextEdition(state, savedAt, now = new Date()) {
  const was = new Date(savedAt);
  const d = { ...(state?.data || {}) };
  const moved = [];
  const kept = [];
  if (typeof d.year === 'number' && d.year === was.getFullYear()) {
    const monthly = d.kind === 'month' && d.month === was.getMonth() + 1;
    if (monthly && (d.year !== now.getFullYear() || d.month !== now.getMonth() + 1)) {
      moved.push(`${MONTHS[d.month - 1]} ${d.year} to ${MONTHS[now.getMonth()]} ${now.getFullYear()}`);
      d.month = now.getMonth() + 1;
    } else if (!monthly && d.year !== now.getFullYear()) moved.push(`${d.year} to ${now.getFullYear()}`);
    d.year = now.getFullYear();
  } else if (typeof d.year === 'number' && d.year !== now.getFullYear()) kept.push(`the year ${d.year}`);
  if (d.histMo === was.getMonth() + 1 && d.histDy === was.getDate() && (d.histMo !== now.getMonth() + 1 || d.histDy !== now.getDate())) {
    moved.push(`this day in history: ${MONTHS[d.histMo - 1]} ${d.histDy} to ${MONTHS[now.getMonth()]} ${now.getDate()}`);
    d.histMo = now.getMonth() + 1;
    d.histDy = now.getDate();
    d.histKey = null;
  }
  if (d.trackDay) {
    const age = (was.getTime() - new Date(`${d.trackDay}T12:00:00`).getTime()) / DAY;
    if (age <= 14) {
      moved.push(`the storm day: ${d.trackDay} to the newest surveyed day`);
      d.trackDay = null;
    } else kept.push(`the storm day ${d.trackDay}`);
  }
  if (d.liveKey) {
    moved.push('the warning: picked again from the warnings in effect now');
    d.liveKey = null;
  }
  if (d.radarKey && d.radarSrc !== 'past') {
    moved.push('the warning on radar: picked again from the warnings in effect now');
    d.radarKey = null;
  }
  const stats = state?.composition?.statsTemplate;
  if (stats?.year) kept.push(`the statistics year ${stats.year} (change it in Data)`);
  return { state: { ...state, data: d }, moved, kept, name: (name) => `${name.replace(/, edition of .*$/, '')}, edition of ${ymd(now)}` };
}

// The message shown with a new edition.
export function editionMessage({ moved, kept }) {
  const a = moved.length ? `Moved on to now: ${moved.join('; ')}.` : 'Nothing in its data was tied to the day it was saved; it reloads with the newest data.';
  const b = kept.length ? ` Kept as chosen: ${kept.join('; ')}.` : '';
  return `${a}${b} Script lines and callouts written for the old data are set aside if the data changed.`;
}
