// Date helpers. All dates are ISO calendar dates (YYYY-MM-DD) interpreted in UTC.

const DAY = 86400000;

export function toDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toIso(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  return toIso(new Date(toDate(iso).getTime() + n * DAY));
}

export function diffDays(a, b) {
  return Math.round((toDate(b) - toDate(a)) / DAY);
}

export function todayIso(now = Date.now()) {
  return toIso(new Date(now));
}

export function isIsoDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toDate(s).getTime());
}

export function rangesOverlap(aFrom, aTo, bFrom, bTo) {
  return aFrom <= bTo && bFrom <= aTo;
}

/** Spread up to `max` dates across [from, to], always including both ends. */
export function spreadDates(from, to, max) {
  const span = diffDays(from, to);
  if (span < 0) return [];
  if (span + 1 <= max) return Array.from({ length: span + 1 }, (_, i) => addDays(from, i));
  const out = new Set([from, to]);
  for (let i = 1; out.size < max && i < max - 1; i++) {
    out.add(addDays(from, Math.round((span * i) / (max - 1))));
  }
  return [...out].sort();
}
