// Sandbox booking engine: a small, deterministic simulation of a travel company's
// pricing system and customer-facing shopping API. It exists so the app can be
// tried end-to-end without connecting a real pricing system, and it models the
// failure modes that make "applied" differ from "live":
//   - per-channel propagation delay (channel caches / channel managers)
//   - a channel cache that gets stuck until flushed
//   - higher-priority rules (e.g. contracted rates) overriding a new promo
//   - an overnight batch load that reverts same-day manual changes
// Pure functions over a plain state object; persistence lives elsewhere.

import { toDate, isIsoDate, todayIso, addDays } from './dates.js';

export const CHANNELS = ['web', 'app', 'b2b'];

export const CATALOG = [
  { code: 'SYX-COVE', type: 'hotel', name: 'Sanya Coral Cove Resort', city: 'Sanya', base: 182 },
  { code: 'SYX-PALM', type: 'hotel', name: 'Sanya Palm Bay Hotel', city: 'Sanya', base: 124 },
  { code: 'SYX-REEF', type: 'hotel', name: 'Sanya Reef Garden Villas', city: 'Sanya', base: 268 },
  { code: 'KYO-MOSS', type: 'hotel', name: 'Kyoto Moss Garden Ryokan', city: 'Kyoto', base: 296 },
  { code: 'DPS-TIDE', type: 'hotel', name: 'Bali Tide House', city: 'Bali', base: 138 },
  { code: 'PEK-HUTO', type: 'hotel', name: 'Beijing Hutong Courtyard Inn', city: 'Beijing', base: 96 },
  { code: 'PEK-SYX', type: 'flight', name: 'Beijing → Sanya (economy)', city: 'Sanya', base: 205 },
  { code: 'SHA-SYX', type: 'flight', name: 'Shanghai → Sanya (economy)', city: 'Sanya', base: 176 },
  { code: 'PEK-SHA', type: 'flight', name: 'Beijing → Shanghai (economy)', city: 'Shanghai', base: 139 },
  { code: 'CAN-DPS', type: 'flight', name: 'Guangzhou → Bali (economy)', city: 'Bali', base: 248 },
];

const CHANNEL_FACTOR = { web: 1, app: 0.97, b2b: 0.9 };

export function initialState(now = Date.now()) {
  const t = new Date(now).toISOString();
  const today = todayIso(now);
  return {
    version: 1,
    currency: 'USD',
    createdAt: t,
    lastBatchAt: t,
    channels: {
      web: { delaySec: 0, frozenAt: null },
      app: { delaySec: 60, frozenAt: null },
      b2b: { delaySec: 300, frozenAt: null },
    },
    rules: [
      {
        // A contracted rate that outranks ordinary promos: the classic "why
        // didn't my discount show up for this one hotel?" trap.
        id: 'R-CONTRACT-1',
        label: 'Contracted peak rate (tour operator allotment)',
        items: ['SYX-REEF'],
        channels: ['web', 'app'],
        dateFrom: addDays(today, 7),
        dateTo: addDays(today, 21),
        kind: 'absolute',
        value: 289,
        priority: 90,
        origin: 'contract',
        active: true,
        publishedAt: t,
      },
    ],
    log: [{ at: t, event: 'Sandbox created' }],
  };
}

export function findItem(code) {
  return CATALOG.find((c) => c.code === String(code).toUpperCase());
}

/** Deterministic base fare for an item on a date: season × weekday. */
export function basePrice(item, iso) {
  const d = toDate(iso);
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const dow = d.getUTCDay();
  let season = 1;
  if ((m === 12 && day >= 20) || (m === 1 && day <= 3)) season = 1.35; // Christmas / New Year
  else if (m === 1 || m === 2) season = 1.2; // Lunar New Year window
  else if (m >= 7 && m <= 8) season = 1.15;
  const weekend = item.type === 'hotel' ? (dow === 5 || dow === 6 ? 1.12 : 1) : dow === 5 || dow === 0 ? 1.08 : 1;
  return Math.round(item.base * season * weekend);
}

function ruleVisibleOn(rule, channel, chState, nowMs) {
  const published = Date.parse(rule.publishedAt);
  if (nowMs - published < (chState.delaySec || 0) * 1000) return false;
  if (chState.frozenAt && published > Date.parse(chState.frozenAt)) return false;
  return true;
}

/** Customer-facing price for one item / date / channel, as a shopper would see it. */
export function shop(state, { item: code, date, channel }, nowMs = Date.now()) {
  const item = findItem(code);
  if (!item) return { error: `Unknown item ${code}` };
  if (!isIsoDate(date)) return { error: `Invalid date ${date}` };
  if (!CHANNELS.includes(channel)) return { error: `Unknown channel ${channel}` };
  const chState = state.channels[channel];
  const base = Math.round(basePrice(item, date) * CHANNEL_FACTOR[channel]);
  const applicable = state.rules
    .filter((r) => r.active)
    .filter((r) => r.items.includes(item.code) && r.channels.includes(channel))
    .filter((r) => date >= r.dateFrom && date <= r.dateTo)
    .filter((r) => ruleVisibleOn(r, channel, chState, nowMs))
    .sort((a, b) => b.priority - a.priority || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  const priceRule = applicable.find((r) => r.kind === 'percent' || r.kind === 'absolute');
  let price = base;
  if (priceRule?.kind === 'percent') price = Math.round(base * (1 + priceRule.value / 100));
  if (priceRule?.kind === 'absolute') price = Math.round(priceRule.value);
  const promos = applicable.filter((r) => r.kind === 'promo').map((r) => r.code);

  return {
    item: item.code,
    name: item.name,
    date,
    channel,
    price,
    currency: state.currency,
    promos,
    appliedRule: priceRule ? priceRule.id : null,
    appliedRuleOrigin: priceRule ? priceRule.origin : null,
    servedAt: new Date(nowMs).toISOString(),
  };
}

let seq = 0;
function ruleId(nowMs) {
  seq = (seq + 1) % 1000;
  return `R-${nowMs.toString(36).toUpperCase()}${seq}`;
}

/** Apply a pricing rule in the "pricing admin". Returns { state, rule } or { error }. */
export function applyRule(state, input, nowMs = Date.now()) {
  const items = (Array.isArray(input.items) ? input.items : String(input.items || '').split(','))
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const channels = (Array.isArray(input.channels) ? input.channels : String(input.channels || CHANNELS.join(',')).split(','))
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const kind = input.kind;
  if (!items.length || items.some((i) => !findItem(i))) return { error: `Unknown or missing items: ${items.join(',')}` };
  if (channels.some((c) => !CHANNELS.includes(c))) return { error: `Unknown channel in ${channels.join(',')}` };
  if (!isIsoDate(input.dateFrom) || !isIsoDate(input.dateTo) || input.dateFrom > input.dateTo) return { error: 'Invalid date range' };
  if (!['percent', 'absolute', 'promo'].includes(kind)) return { error: `Unknown kind ${kind}` };
  if (kind !== 'promo' && !Number.isFinite(Number(input.value))) return { error: 'value must be a number' };
  if (kind === 'promo' && !input.code) return { error: 'promo needs a code' };

  const rule = {
    id: ruleId(nowMs),
    label: input.label || null,
    items,
    channels,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    kind,
    value: kind === 'promo' ? null : Number(input.value),
    code: kind === 'promo' ? String(input.code).toUpperCase() : null,
    priority: Number.isFinite(Number(input.priority)) ? Number(input.priority) : 50,
    origin: 'manual',
    ticket: input.ticket || null,
    active: true,
    publishedAt: new Date(nowMs).toISOString(),
  };
  const next = { ...state, rules: [...state.rules, rule] };
  return { state: withLog(next, nowMs, `Rule ${rule.id} published (${describeRule(rule)})`), rule };
}

export function deactivateRule(state, id, nowMs = Date.now(), reason = 'manual') {
  const rule = state.rules.find((r) => r.id === id);
  if (!rule) return { error: `No rule ${id}` };
  const rules = state.rules.map((r) => (r.id === id ? { ...r, active: false, revertedBy: reason } : r));
  return { state: withLog({ ...state, rules }, nowMs, `Rule ${id} deactivated (${reason})`) };
}

/** Freeze a channel cache: rules published after now stop reaching that channel. */
export function freezeChannel(state, channel, nowMs = Date.now()) {
  if (!CHANNELS.includes(channel)) return { error: `Unknown channel ${channel}` };
  const channels = { ...state.channels, [channel]: { ...state.channels[channel], frozenAt: new Date(nowMs).toISOString() } };
  return { state: withLog({ ...state, channels }, nowMs, `Cache stuck on ${channel}`) };
}

export function flushChannel(state, channel, nowMs = Date.now()) {
  if (!CHANNELS.includes(channel)) return { error: `Unknown channel ${channel}` };
  const channels = { ...state.channels, [channel]: { ...state.channels[channel], frozenAt: null } };
  return { state: withLog({ ...state, channels }, nowMs, `Cache flushed on ${channel}`) };
}

export function setDelay(state, channel, delaySec, nowMs = Date.now()) {
  if (!CHANNELS.includes(channel)) return { error: `Unknown channel ${channel}` };
  const channels = { ...state.channels, [channel]: { ...state.channels[channel], delaySec: Math.max(0, Number(delaySec) || 0) } };
  return { state: withLog({ ...state, channels }, nowMs, `Propagation delay on ${channel} set to ${delaySec}s`) };
}

/** Overnight rate load: overwrites manual rules published since the previous batch. */
export function runNightlyBatch(state, nowMs = Date.now()) {
  const since = Date.parse(state.lastBatchAt);
  const reverted = [];
  const rules = state.rules.map((r) => {
    if (r.active && r.origin === 'manual' && Date.parse(r.publishedAt) >= since) {
      reverted.push(r.id);
      return { ...r, active: false, revertedBy: 'nightly-batch' };
    }
    return r;
  });
  const next = { ...state, rules, lastBatchAt: new Date(nowMs).toISOString() };
  return {
    state: withLog(next, nowMs, `Nightly rate load ran; reverted ${reverted.length} manual rule(s)${reverted.length ? ': ' + reverted.join(', ') : ''}`),
    reverted,
  };
}

export function describeRule(r) {
  const eff = r.kind === 'percent' ? `${r.value > 0 ? '+' : ''}${r.value}%` : r.kind === 'absolute' ? `fixed ${r.value}` : `promo ${r.code}`;
  return `${eff} on ${r.items.join(', ')} · ${r.channels.join('/')} · ${r.dateFrom}→${r.dateTo}`;
}

function withLog(state, nowMs, event) {
  const log = [{ at: new Date(nowMs).toISOString(), event }, ...(state.log || [])].slice(0, 50);
  return { ...state, log };
}
