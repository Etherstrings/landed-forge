// Full-stack test of the Forge layer (service, resolvers, Rovo/MCP actions, triggers,
// web trigger, demo seeder) against in-memory fakes of KVS and Jira.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
let L; // bundled app + fakes

before(async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'landed-')), 'bundle.mjs');
  await build({
    entryPoints: [path.join(here, 'integration-entry.js')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: out,
    logLevel: 'error',
    alias: {
      '@forge/kvs': path.join(here, 'fakes/kvs.js'),
      '@forge/api': path.join(here, 'fakes/api.js'),
      '@forge/resolver': path.join(here, 'fakes/resolver.js'),
    },
  });
  L = await import(out);
});

const ctx = { accountId: 'u-1' };
const call = (name, payload = {}) => L.resolver(name, { payload, context: ctx });
const change = async (k) => L.kvsFake.__store.get(`change:${k}`);

test('demo seeder plays six tickets into real states', async () => {
  const r = await call('demo:seed', { projectKey: 'RM' });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.created, ['RM-1', 'RM-2', 'RM-3', 'RM-4', 'RM-5', 'RM-6']);
  assert.equal((await change('RM-1')).state, 'DRIFTED');
  assert.equal((await change('RM-2')).state, 'LANDED');
  assert.ok((await change('RM-2')).timeToEffectSec > 0);
  const c3 = await change('RM-3');
  assert.equal(c3.state, 'PARTIAL');
  assert.equal(c3.perChannel.app.ok, 0);
  assert.equal(c3.perChannel.web.ok, c3.perChannel.web.total);
  assert.equal(c3.collisions[0].issueKey, 'RM-5');
  assert.equal((await change('RM-4')).state, 'NOT_LANDED');
  assert.equal((await change('RM-5')).state, 'AWAITING_CHANGE');
  assert.equal(await change('RM-6'), undefined);
  assert.ok(L.apiFake.jira.comments.some((c) => c.key === 'RM-1'), 'drift commented');
  assert.ok(L.apiFake.jira.issues.get('RM-1').labels.includes('landed-drift'));
});

test('agent action explains why RM-4 is not live (contracted rate wins)', async () => {
  const r = await L.verifyRateChange({ issueKey: 'rm-4', context: ctx });
  assert.equal(r.ok, true);
  assert.equal(r.doneAllowed, false);
  assert.equal(r.failingSamples[0].servedByRule, 'R-CONTRACT-1');
  assert.match(r.explanation, /served by contract rule R-CONTRACT-1/);
  assert.match(r.instruction, /Do NOT report/);
});

test('zero-config Done gate reopens RM-3 with evidence; validator blocks it', async () => {
  L.apiFake.__setStatus('RM-3', '10');
  await L.onIssueUpdated({
    issue: { key: 'RM-3', fields: { status: { statusCategory: { key: 'done' } } } },
    changelog: { items: [{ fieldId: 'status', from: '3', to: '10' }] },
  });
  assert.equal(L.apiFake.jira.issues.get('RM-3').status, '3', 'moved back to In Progress');
  const last = L.apiFake.jira.comments.filter((c) => c.key === 'RM-3').at(-1);
  assert.match(JSON.stringify(last.body), /moved back/);
  const v = await L.validateDone({ issue: { key: 'RM-3' } });
  assert.equal(v.result, false);
  assert.match(v.errorMessage, /not live yet/);
  assert.equal((await L.validateDone({ issue: { key: 'RM-2' } })).result, true);
  assert.equal((await L.validateDone({ issue: { key: 'RM-6' } })).result, true, 'tickets without a spec pass');
});

test('flushing the app cache lands RM-3; Done then sticks', async () => {
  assert.equal((await call('sandbox:op', { op: 'flush', channel: 'app' })).ok, true);
  const r = await L.verifyRateChange({ issueKey: 'RM-3', context: ctx });
  assert.equal(r.verdict, 'LANDED');
  assert.equal(r.doneAllowed, true);
  L.apiFake.__setStatus('RM-3', '10');
  await L.onIssueUpdated({ issue: { key: 'RM-3', fields: { status: { statusCategory: { key: 'done' } } } }, changelog: { items: [{ fieldId: 'status', from: '3', to: '10' }] } });
  assert.equal(L.apiFake.jira.issues.get('RM-3').status, '10');
});

test('external-agent loop on RM-6: read, draft, apply via sandbox API, verify', async () => {
  const g = await L.getRateChange({ issueKey: 'RM-6', context: ctx });
  assert.equal(g.hasSpec, false);
  assert.match(g.ticketText, /SNOW26/);
  const today = new Date().toISOString().slice(0, 10);
  const add = (n) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
  const d = await L.draftRateChange({ issueKey: 'RM-6', items: 'CAN-DPS', channels: 'web,app', dateFrom: add(20), dateTo: add(40), effectType: 'promo', promoCode: 'snow26', product: 'flight', context: ctx });
  assert.equal(d.ok, true, JSON.stringify(d));
  const col = await L.checkCollisions({ issueKey: 'RM-6', context: ctx });
  assert.deepEqual(col.collisions, []);
  const g2 = await L.getRateChange({ issueKey: 'RM-6', context: ctx });
  assert.equal(g2.hasSpec, true);
  assert.match(g2.ticketText, /SNOW26/, 'ticket text is returned even when a spec exists');

  const token = L.kvsFake.__secrets.get('sandbox:token') || (await call('sandbox:token')).token;
  const denied = await L.sandboxApi({ queryParameters: { op: ['apply'] }, headers: {}, body: '{}' });
  assert.equal(denied.statusCode, 401);
  const applied = await L.sandboxApi({
    queryParameters: { op: ['apply'] },
    headers: { 'x-landed-token': [token] },
    body: JSON.stringify({ items: ['CAN-DPS'], channels: ['web', 'app'], dateFrom: add(20), dateTo: add(40), kind: 'promo', code: 'SNOW26', ticket: 'RM-6' }),
  });
  assert.equal(applied.statusCode, 200, applied.body);
  assert.ok((await change('RM-6')).appliedAt, 'ticket marked applied by sandbox API');
  // app has a 60s propagation delay: right after publishing only web is live
  let v = await L.verifyRateChange({ issueKey: 'RM-6', context: ctx });
  assert.equal(v.verdict, 'PARTIAL');
  const shop = await L.sandboxApi({ queryParameters: { op: ['shop'], item: ['CAN-DPS'], date: [add(25)], channel: ['web'] }, headers: {} });
  assert.deepEqual(JSON.parse(shop.body).promos, ['SNOW26']);
});

test('drift watch catches the overnight rate load and reopens Done tickets', async () => {
  const token = L.kvsFake.__secrets.get('sandbox:token');
  const b = await L.sandboxApi({ queryParameters: { op: ['batch'] }, headers: { 'x-landed-token': token }, body: '' });
  assert.equal(b.statusCode, 200);
  const r = await call('desk:drift'); // the Rate Desk button runs the same watch as the hourly trigger
  assert.deepEqual(r.reopened, ['RM-3']);
  assert.equal((await change('RM-3')).state, 'DRIFTED');
  assert.equal((await change('RM-2')).state, 'DRIFTED');
  assert.equal(L.apiFake.jira.issues.get('RM-3').status, '3', 'Done ticket reopened after drift');
});

test('portfolio views: desk, list action, shop action', async () => {
  const desk = await call('desk:load');
  assert.equal(desk.changes.length, 6);
  assert.ok(desk.changes.every((c) => c.baseline === undefined), 'baseline not shipped to UI');
  const l = await L.listActiveChanges({ state: 'drifted', context: ctx });
  assert.ok(l.count >= 2);
  const s = await L.shopPrice({ item: 'syx-cove', date: '2027-01-15', context: ctx });
  assert.equal(s.quotes.length, 3);
  const cat = await L.sandboxCatalog({});
  assert.ok(cat.items.length >= 10);
  const p = await call('panel:load', { issueKey: 'RM-3' });
  assert.equal(p.change.issueKey, 'RM-3');
  assert.ok(p.ledger.rows.length > 0);
});
