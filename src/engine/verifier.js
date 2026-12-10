// Deterministic verification: given a rate-change spec, its baseline and a way to
// shop live prices, decide whether the change has landed. No LLM involved.
//
// Principle: declare the expected effect, capture a baseline, change prices,
// then prove it with observed customer-facing prices.

import { addDays, isIsoDate, spreadDates, todayIso } from './dates.js';

export const VERDICT = {
  LANDED: 'LANDED',
  PARTIAL: 'PARTIAL',
  NOT_LANDED: 'NOT_LANDED',
  NO_DATA: 'NO_DATA',
};

const ALL_CHANNELS = ['web', 'app', 'b2b'];

function list(v) {
  if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean);
  return String(v ?? '')
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Normalise and validate a spec coming from UI, agent or MCP input. */
export function normaliseSpec(input) {
  const errors = [];
  const items = list(input.items).map((s) => s.toUpperCase());
  const channels = list(input.channels || ALL_CHANNELS.join(',')).map((s) => s.toLowerCase());
  const effectType = String(input.effectType || input.kind || '').toLowerCase();
  const spec = {
    product: input.product === 'flight' ? 'flight' : 'hotel',
    items,
    channels,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    effectType,
    effectValue: effectType === 'promo' ? null : Number(input.effectValue ?? input.value),
    promoCode: effectType === 'promo' ? String(input.promoCode || input.code || '').toUpperCase() : null,
    tolerancePct: Number.isFinite(Number(input.tolerancePct)) ? Number(input.tolerancePct) : 0.5,
    sourceId: input.sourceId || 'sandbox',
    guardOutsideRange: input.guardOutsideRange !== false,
  };
  if (!items.length) errors.push('At least one item (property code or route) is required.');
  if (items.length > 12) errors.push('At most 12 items per change.');
  if (!channels.length || channels.some((c) => !ALL_CHANNELS.includes(c))) errors.push(`Channels must be among ${ALL_CHANNELS.join(', ')}.`);
  if (!isIsoDate(spec.dateFrom) || !isIsoDate(spec.dateTo)) errors.push('Dates must be YYYY-MM-DD.');
  else if (spec.dateFrom > spec.dateTo) errors.push('dateFrom must be on or before dateTo.');
  if (!['percent', 'absolute', 'promo'].includes(effectType)) errors.push('effectType must be percent, absolute or promo.');
  if (effectType === 'percent' && (!Number.isFinite(spec.effectValue) || spec.effectValue === 0 || Math.abs(spec.effectValue) >= 100))
    errors.push('Percent change must be a non-zero number between -99 and 99.');
  if (effectType === 'absolute' && (!Number.isFinite(spec.effectValue) || spec.effectValue <= 0)) errors.push('Absolute price must be positive.');
  if (effectType === 'promo' && !spec.promoCode) errors.push('Promo code is required.');
  return { spec, errors };
}

/**
 * Which prices to shop. In-range samples prove the change; guard samples just
 * outside the range prove it did not leak (the off-by-one that costs margin).
 */
export function planSamples(spec, { now = Date.now(), maxDates = 4, maxItems = 6, baseline = null } = {}) {
  const today = todayIso(now);
  const from = spec.dateFrom < today ? today : spec.dateFrom;
  const samples = [];
  if (from > spec.dateTo) return samples; // change window already over
  let dates = spreadDates(from, spec.dateTo, maxDates);
  if (baseline?.dates?.length) {
    // Prefer dates we hold a baseline for, so relative (%) changes stay checkable days later.
    const known = baseline.dates.filter((d) => d >= from && d <= spec.dateTo);
    if (known.length) dates = pickSpread(known, maxDates);
  }
  const items = spec.items.slice(0, maxItems);
  for (const item of items)
    for (const date of dates) for (const channel of spec.channels) samples.push({ item, date, channel, kind: 'in' });
  if (spec.guardOutsideRange && spec.effectType !== 'promo') {
    const before = addDays(spec.dateFrom, -1);
    const after = addDays(spec.dateTo, 1);
    const guardDates = [before >= today ? before : null, after].filter(Boolean);
    for (const item of items.slice(0, 2))
      for (const date of guardDates) samples.push({ item, date, channel: spec.channels[0], kind: 'guard' });
  }
  return samples;
}

function pickSpread(sorted, max) {
  if (sorted.length <= max) return sorted;
  const out = new Set();
  for (let i = 0; i < max; i++) out.add(sorted[Math.round((i * (sorted.length - 1)) / (max - 1))]);
  return [...out];
}

export function sampleKey(s) {
  return `${s.item}|${s.date}|${s.channel}`;
}

/** Shop all samples with bounded concurrency. shopFn(sample) -> {price, promos?, error?} */
export async function shopAll(samples, shopFn, concurrency = 8) {
  const out = new Array(samples.length);
  let i = 0;
  async function worker() {
    while (i < samples.length) {
      const idx = i++;
      try {
        out[idx] = await shopFn(samples[idx]);
      } catch (e) {
        out[idx] = { error: String(e?.message || e) };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, samples.length) }, worker));
  return out;
}

/** Baseline = observed prices before the change, keyed by item|date|channel. */
export async function captureBaseline(spec, shopFn, { now = Date.now() } = {}) {
  const samples = planSamples(spec, { now, maxDates: 8 });
  const observed = await shopAll(samples, shopFn);
  const prices = {};
  let errors = 0;
  samples.forEach((s, idx) => {
    const o = observed[idx];
    if (o && Number.isFinite(o.price)) prices[sampleKey(s)] = { price: o.price, promos: o.promos || [] };
    else errors++;
  });
  const dates = [...new Set(samples.filter((s) => s.kind === 'in').map((s) => s.date))].sort();
  return { capturedAt: new Date(now).toISOString(), prices, dates, sampleCount: samples.length, errors };
}

function expectedFor(sample, spec, baseline) {
  const base = baseline?.prices?.[sampleKey(sample)];
  if (sample.kind === 'guard') {
    if (!base) return { skip: 'no baseline for guard date' };
    return { price: base.price, text: `unchanged ${base.price}` };
  }
  if (spec.effectType === 'absolute') return { price: spec.effectValue, text: `${spec.effectValue}` };
  if (spec.effectType === 'promo') return { promo: spec.promoCode, text: `promo ${spec.promoCode} offered` };
  if (!base) return { skip: 'no baseline captured for this date (captured before the window opened?)' };
  const price = Math.round(base.price * (1 + spec.effectValue / 100));
  return { price, text: `${price} (${base.price} ${spec.effectValue > 0 ? '+' : ''}${spec.effectValue}%)` };
}

function priceOk(expected, observed, tolerancePct) {
  const tol = Math.max(1, Math.abs(expected) * (tolerancePct / 100));
  return Math.abs(observed - expected) <= tol;
}

function diagnose(sample, exp, obs, baseline) {
  const base = baseline?.prices?.[sampleKey(sample)]?.price;
  if (sample.kind === 'guard') return `price changed outside the requested window (${base} → ${obs.price})`;
  if (exp.promo) return `promo ${exp.promo} not offered`;
  // A non-manual rule (e.g. a contracted rate) serving the price means something outranks this change.
  if (obs.appliedRule && obs.appliedRuleOrigin && obs.appliedRuleOrigin !== 'manual')
    return `served by ${obs.appliedRuleOrigin} rule ${obs.appliedRule}, which outranks this change`;
  if (base != null && obs.price === base) return 'still at the old price, change not visible on this channel';
  return `observed ${obs.price}, expected ${exp.price}`;
}

/** Compare observations with expectations and produce a ledger entry. */
export function evaluate(spec, baseline, samples, observed, { now = Date.now(), trigger = 'manual', actor = null } = {}) {
  const rows = samples.map((s, idx) => {
    const exp = expectedFor(s, spec, baseline);
    const obs = observed[idx] || { error: 'no response' };
    const row = { ...s, expected: exp.text ?? null, observed: null, ok: null, note: null };
    if (exp.skip) return { ...row, note: exp.skip };
    if (obs.error) return { ...row, note: `shop error: ${obs.error}` };
    row.observed = exp.promo ? (obs.promos || []).join(', ') || 'none' : obs.price;
    row.ok = exp.promo ? (obs.promos || []).includes(exp.promo) : priceOk(exp.price, obs.price, spec.tolerancePct);
    if (!row.ok) row.note = diagnose(s, exp, obs, baseline);
    if (obs.appliedRule) row.rule = obs.appliedRule;
    return row;
  });

  const checked = rows.filter((r) => r.ok !== null);
  const inRange = checked.filter((r) => r.kind === 'in');
  const guards = checked.filter((r) => r.kind === 'guard');
  const inOk = inRange.filter((r) => r.ok).length;
  const guardBad = guards.filter((r) => !r.ok).length;

  const perChannel = {};
  for (const ch of spec.channels) {
    const rs = inRange.filter((r) => r.channel === ch);
    perChannel[ch] = { ok: rs.filter((r) => r.ok).length, total: rs.length };
  }

  let verdict;
  if (!inRange.length) verdict = VERDICT.NO_DATA;
  else if (inOk === inRange.length && guardBad === 0) verdict = VERDICT.LANDED;
  else if (inOk === 0) verdict = VERDICT.NOT_LANDED;
  else verdict = VERDICT.PARTIAL;

  return {
    at: new Date(now).toISOString(),
    trigger,
    actor,
    verdict,
    counts: { checked: checked.length, inRange: inRange.length, inOk, guards: guards.length, guardBad, skipped: rows.length - checked.length },
    perChannel,
    summary: summarise(verdict, spec, perChannel, rows, guardBad),
    rows,
  };
}

function summarise(verdict, spec, perChannel, rows, guardBad) {
  if (verdict === VERDICT.NO_DATA) return 'No verifiable samples (window over, no baseline, or price source errors).';
  const chans = Object.entries(perChannel)
    .map(([ch, v]) => `${ch} ${v.ok}/${v.total}`)
    .join(' · ');
  if (verdict === VERDICT.LANDED) return `Landed on every sampled price (${chans}).`;
  const failing = Object.entries(perChannel)
    .filter(([, v]) => v.ok < v.total)
    .map(([ch]) => ch);
  const bits = [];
  if (failing.length) bits.push(`not live on ${failing.join(', ')}`);
  if (guardBad) bits.push(`${guardBad} price(s) changed outside the requested dates`);
  const firstBad = rows.find((r) => r.ok === false);
  const example = firstBad ? ` e.g. ${firstBad.item} ${firstBad.date} ${firstBad.channel}: ${firstBad.note}.` : '';
  return `${verdict === VERDICT.PARTIAL ? 'Partially landed' : 'Not landed'}: ${bits.join('; ')} (${chans}).${example}`;
}

/** Full verification run. */
export async function verify(spec, baseline, shopFn, opts = {}) {
  const samples = planSamples(spec, { ...opts, baseline });
  const observed = await shopAll(samples, shopFn);
  return evaluate(spec, baseline, samples, observed, opts);
}

export function describeSpec(spec) {
  const eff =
    spec.effectType === 'percent'
      ? `${spec.effectValue > 0 ? '+' : ''}${spec.effectValue}%`
      : spec.effectType === 'absolute'
        ? `fixed price ${spec.effectValue}`
        : `promo ${spec.promoCode}`;
  return `${eff} on ${spec.items.join(', ')} · ${spec.channels.join('/')} · ${spec.dateFrom} → ${spec.dateTo}`;
}
