import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sb from '../src/engine/sandbox.js';
import { normaliseSpec, captureBaseline, verify, VERDICT, planSamples } from '../src/engine/verifier.js';
import { findCollisions } from '../src/engine/collisions.js';
import { spreadDates } from '../src/engine/dates.js';

const T0 = Date.parse('2026-12-14T09:00:00Z');
const min = 60000;

function shopper(getState, nowRef) {
  return async (s) => sb.shop(getState(), s, nowRef.now);
}

test('spreadDates includes both ends', () => {
  assert.deepEqual(spreadDates('2026-12-20', '2026-12-22', 4), ['2026-12-20', '2026-12-21', '2026-12-22']);
  const d = spreadDates('2026-12-20', '2026-12-31', 4);
  assert.equal(d.length, 4);
  assert.equal(d[0], '2026-12-20');
  assert.equal(d[3], '2026-12-31');
});

test('demo story: stale app cache -> partial; flush -> landed; nightly batch -> drift', async () => {
  let state = sb.initialState(T0 - 86400000);
  const clock = { now: T0 };
  const shop = shopper(() => state, clock);
  const { spec, errors } = normaliseSpec({
    items: 'SYX-COVE, SYX-PALM',
    channels: 'web,app',
    dateFrom: '2026-12-24',
    dateTo: '2026-12-31',
    effectType: 'percent',
    effectValue: -15,
  });
  assert.deepEqual(errors, []);
  const baseline = await captureBaseline(spec, shop, { now: clock.now });
  assert.equal(baseline.errors, 0);
  assert.ok(baseline.dates.length >= 4);

  // Not applied yet
  let r = await verify(spec, baseline, shop, { now: clock.now });
  assert.equal(r.verdict, VERDICT.NOT_LANDED);

  // App cache gets stuck, then the change is applied
  state = sb.freezeChannel(state, 'app', clock.now).state;
  clock.now += min;
  state = sb.applyRule(state, { items: spec.items, channels: spec.channels, dateFrom: spec.dateFrom, dateTo: spec.dateTo, kind: 'percent', value: -15 }, clock.now).state;
  clock.now += 5 * min;
  r = await verify(spec, baseline, shop, { now: clock.now });
  assert.equal(r.verdict, VERDICT.PARTIAL);
  assert.equal(r.perChannel.web.ok, r.perChannel.web.total);
  assert.equal(r.perChannel.app.ok, 0);
  assert.match(r.summary, /not live on app/);

  state = sb.flushChannel(state, 'app', clock.now).state;
  r = await verify(spec, baseline, shop, { now: clock.now });
  assert.equal(r.verdict, VERDICT.LANDED, r.summary);
  assert.equal(r.counts.guardBad, 0);

  // Overnight load reverts the manual change
  clock.now += 12 * 60 * min;
  state = sb.runNightlyBatch(state, clock.now).state;
  r = await verify(spec, baseline, shop, { now: clock.now });
  assert.equal(r.verdict, VERDICT.NOT_LANDED);
});

test('contract rate overrides promo on one hotel; leak outside window is caught', async () => {
  let state = sb.initialState(T0 - 86400000);
  const clock = { now: T0 };
  const shop = shopper(() => state, clock);
  const { spec } = normaliseSpec({ items: 'SYX-REEF,SYX-PALM', channels: 'web', dateFrom: '2026-12-24', dateTo: '2026-12-31', effectType: 'percent', effectValue: -10 });
  const baseline = await captureBaseline(spec, shop, { now: clock.now });
  state = sb.applyRule(state, { items: spec.items, channels: 'web', dateFrom: '2026-12-23', dateTo: '2026-12-31', kind: 'percent', value: -10 }, clock.now).state;
  const r = await verify(spec, baseline, shop, { now: clock.now });
  assert.equal(r.verdict, VERDICT.PARTIAL);
  const reef = r.rows.filter((x) => x.item === 'SYX-REEF' && x.kind === 'in');
  assert.ok(reef.every((x) => !x.ok), 'contract rate should win on SYX-REEF');
  assert.ok(r.counts.guardBad >= 1, 'applying from 12-23 leaks into the guard date');
});

test('promo verification', async () => {
  let state = sb.initialState(T0);
  const clock = { now: T0 + min };
  const shop = shopper(() => state, clock);
  const { spec } = normaliseSpec({ items: 'PEK-SYX', channels: 'web', dateFrom: '2027-01-10', dateTo: '2027-01-20', effectType: 'promo', promoCode: 'snow26' });
  const baseline = await captureBaseline(spec, shop, { now: clock.now });
  let r = await verify(spec, baseline, shop, { now: clock.now });
  assert.equal(r.verdict, VERDICT.NOT_LANDED);
  state = sb.applyRule(state, { items: 'PEK-SYX', channels: 'web', dateFrom: '2027-01-10', dateTo: '2027-01-20', kind: 'promo', code: 'SNOW26' }, clock.now).state;
  r = await verify(spec, baseline, shop, { now: clock.now });
  assert.equal(r.verdict, VERDICT.LANDED);
});

test('relative change stays verifiable days later using baseline dates', async () => {
  const state = sb.initialState(T0);
  const clock = { now: T0 };
  const shop = shopper(() => state, clock);
  const { spec } = normaliseSpec({ items: 'KYO-MOSS', channels: 'web', dateFrom: '2026-12-15', dateTo: '2027-01-15', effectType: 'percent', effectValue: 8 });
  const baseline = await captureBaseline(spec, shop, { now: clock.now });
  const later = planSamples(spec, { now: T0 + 10 * 86400000, baseline });
  assert.ok(later.filter((s) => s.kind === 'in').every((s) => baseline.prices[`${s.item}|${s.date}|${s.channel}`]));
});

test('validation and collisions', () => {
  assert.ok(normaliseSpec({ items: '', effectType: 'percent', effectValue: 0 }).errors.length >= 2);
  const a = { issueKey: 'RM-1', spec: normaliseSpec({ items: 'SYX-COVE', channels: 'web,app', dateFrom: '2026-12-24', dateTo: '2026-12-31', effectType: 'percent', effectValue: -15 }).spec };
  const b = { issueKey: 'RM-2', spec: normaliseSpec({ items: 'SYX-COVE,SYX-PALM', channels: 'app', dateFrom: '2026-12-30', dateTo: '2027-01-02', effectType: 'absolute', effectValue: 150 }).spec };
  const c = { issueKey: 'RM-3', spec: normaliseSpec({ items: 'KYO-MOSS', channels: 'app', dateFrom: '2026-12-30', dateTo: '2027-01-02', effectType: 'absolute', effectValue: 150 }).spec };
  const col = findCollisions(a, [b, c]);
  assert.equal(col.length, 1);
  assert.equal(col[0].issueKey, 'RM-2');
  assert.equal(col[0].severity, 'conflict');
  assert.equal(col[0].dateFrom, '2026-12-30');
});
