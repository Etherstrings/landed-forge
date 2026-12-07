import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextState, STATE } from '../src/engine/state.js';
import { VERDICT } from '../src/engine/verifier.js';

test('state machine', () => {
  assert.equal(nextState(STATE.AWAITING, VERDICT.NOT_LANDED, false, false), STATE.AWAITING);
  assert.equal(nextState(STATE.AWAITING, VERDICT.NOT_LANDED, false, true), STATE.NOT_LANDED);
  assert.equal(nextState(STATE.AWAITING, VERDICT.PARTIAL, false), STATE.PARTIAL);
  assert.equal(nextState(STATE.PARTIAL, VERDICT.LANDED, false), STATE.LANDED);
  assert.equal(nextState(STATE.LANDED, VERDICT.PARTIAL, false), STATE.DRIFTED);
  assert.equal(nextState(STATE.LANDED, VERDICT.NO_DATA, false), STATE.LANDED);
  assert.equal(nextState(STATE.DRIFTED, VERDICT.LANDED, false), STATE.LANDED);
  assert.equal(nextState(STATE.LANDED, VERDICT.LANDED, true), STATE.EXPIRED);
});

import { fillTemplate, parseHttpPrice, getPath } from '../src/engine/httpSource.js';
test('http price adapter', () => {
  assert.equal(fillTemplate('https://x/shop?h={item}&d={date}&c={channel}', { item: 'SYX COVE', date: '2027-01-02', channel: 'app' }), 'https://x/shop?h=SYX%20COVE&d=2027-01-02&c=app');
  assert.equal(getPath({ data: { rates: [{ total: 5 }] } }, 'data.rates[0].total'), 5);
  assert.deepEqual(parseHttpPrice({ offer: { price: '¥1,299.00' }, codes: ['xmas'] }, { pricePath: 'offer.price', promosPath: 'codes' }), { price: 1299, promos: ['XMAS'], appliedRule: null });
  assert.match(parseHttpPrice({}, { pricePath: 'a.b' }).error, /no numeric price/);
});
