// One-click demo: creates realistic pricing-request tickets in a project the
// caller chooses and plays each one into a different, real landing state using
// the sandbox pricing system. Dates are relative to today, so the demo works
// whenever it is run.
import { route } from '@forge/api';
import { api } from './forgeInterop.js';
import * as sandbox from './engine/sandbox.js';
import { addDays, todayIso } from './engine/dates.js';
import { loadSandbox, saveSandbox } from './sandboxStore.js';
import * as svc from './service.js';

const MIN = 60_000;

function adf(paragraphs) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })),
  };
}

async function issueTypeId(projectKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Cannot read issue types for project ${projectKey} (${res.status}). Check the key and that you can create issues there.`);
  const body = await res.json();
  const types = (body.issueTypes || body.values || []).filter((t) => !t.subtask);
  const pick = types.find((t) => t.name === 'Task') || types.find((t) => /request|story/i.test(t.name)) || types[0];
  if (!pick) throw new Error(`No usable issue type in ${projectKey}`);
  return pick.id;
}

async function createIssue(projectKey, typeId, summary, description, labels = ['pricing-request']) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { project: { key: projectKey }, issuetype: { id: typeId }, summary, description: adf(description), labels } }),
  });
  if (!res.ok) throw new Error(`Creating issue failed (${res.status}): ${await res.text()}`);
  const body = await res.json();
  return { key: body.key, id: body.id };
}

async function sandboxOp(fn) {
  const state = await loadSandbox();
  const res = fn(state);
  if (res.error) throw new Error(res.error);
  await saveSandbox(res.state);
  return res;
}

function applyAt(ticket, spec, atMs, extra = {}) {
  return sandboxOp((s) =>
    sandbox.applyRule(
      s,
      {
        items: spec.items,
        channels: spec.channels,
        dateFrom: spec.dateFrom,
        dateTo: spec.dateTo,
        kind: spec.effectType,
        value: spec.effectValue,
        code: spec.promoCode,
        ticket,
        ...extra,
      },
      atMs,
    ),
  );
}

export async function seedDemo({ projectKey, actor }) {
  projectKey = String(projectKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+$/.test(projectKey)) throw new Error('Enter a valid project key, e.g. RM.');
  const typeId = await issueTypeId(projectKey);
  const now = Date.now();
  const D = todayIso(now);
  await saveSandbox(sandbox.initialState(now - 180 * MIN));
  const created = [];
  const make = async (summary, description) => {
    const i = await createIssue(projectKey, typeId, summary, description);
    created.push(i.key);
    return i;
  };
  const draft = async (issue, summary, input) => {
    const r = await svc.draftChange({ issueKey: issue.key, issueId: issue.id, summary, input, actor });
    if (!r.ok) throw new Error(`${issue.key}: ${r.errors.join(' ')}`);
    return r.change;
  };

  // 1. Drift: landed, then the overnight rate load silently reverts it.
  const s1 = 'Kyoto Moss Garden Ryokan: +8% peak surcharge on web for the next month';
  const i1 = await make(s1, [
    'Revenue review: occupancy forecast above 92% for the coming month. Add an 8% peak surcharge on the web channel for all stay dates in the next 30 days.',
    'Requested by: Revenue Management (Japan).',
  ]);
  const c1 = await draft(i1, s1, { items: 'KYO-MOSS', channels: 'web', dateFrom: addDays(D, 3), dateTo: addDays(D, 30), effectType: 'percent', effectValue: 8 });
  await applyAt(i1.key, c1.spec, now - 90 * MIN);
  await svc.markApplied(i1.key, { actor: 'demo', at: new Date(now - 90 * MIN).toISOString() });
  await svc.verifyChange(i1.key, { trigger: 'manual', actor, jiraAs: 'user' });
  await sandboxOp((s) => sandbox.runNightlyBatch(s, now - 30 * MIN));
  await svc.verifyChange(i1.key, { trigger: 'drift', actor: 'drift-watch', jiraAs: 'user' });

  // 2. Landed cleanly on every channel.
  const s2 = 'Holiday rush: fix Beijing → Sanya economy at 189 on all channels';
  const i2 = await make(s2, [
    'Competitor fares dropped to 185-195 for the holiday rush. Set PEK-SYX economy to a fixed 189 on web, app and B2B for travel dates in the holiday window.',
    `Window: departures ${addDays(D, 5)} to ${addDays(D, 12)}.`,
  ]);
  const c2 = await draft(i2, s2, { product: 'flight', items: 'PEK-SYX', channels: 'web,app,b2b', dateFrom: addDays(D, 5), dateTo: addDays(D, 12), effectType: 'absolute', effectValue: 189 });
  await applyAt(i2.key, c2.spec, now - 7 * MIN);
  await svc.markApplied(i2.key, { actor: 'demo', at: new Date(now - 7 * MIN).toISOString() });
  await svc.verifyChange(i2.key, { trigger: 'manual', actor, jiraAs: 'user' });

  // 3. The hero ticket: applied, agent said "done", but the app channel cache is stuck.
  const s3 = 'Sanya beach hotels: -15% for the holiday week on web and app';
  const i3 = await make(s3, [
    `Promo calendar: 15% off Sanya Coral Cove Resort and Sanya Palm Bay Hotel for stays ${addDays(D, 10)} to ${addDays(D, 17)}, web and app.`,
    'Pricing agent update: "Applied in the rate admin, rule published. Done."',
  ]);
  const c3 = await draft(i3, s3, { items: 'SYX-COVE,SYX-PALM', channels: 'web,app', dateFrom: addDays(D, 10), dateTo: addDays(D, 17), effectType: 'percent', effectValue: -15 });
  await sandboxOp((s) => sandbox.freezeChannel(s, 'app', now - 12 * MIN));
  await applyAt(i3.key, c3.spec, now - 10 * MIN);
  await svc.markApplied(i3.key, { actor: 'demo', at: new Date(now - 10 * MIN).toISOString() });
  await svc.verifyChange(i3.key, { trigger: 'agent', actor, jiraAs: 'user' });

  // 4. A contracted rate outranks the new discount on one property.
  const s4 = 'Reef Garden Villas: -10% on web to fill the post-holiday gap';
  const i4 = await make(s4, [`Pace is behind last year for SYX-REEF. Run 10% off on web for stays ${addDays(D, 8)} to ${addDays(D, 14)}.`]);
  const c4 = await draft(i4, s4, { items: 'SYX-REEF', channels: 'web', dateFrom: addDays(D, 8), dateTo: addDays(D, 14), effectType: 'percent', effectValue: -10 });
  await applyAt(i4.key, c4.spec, now - 5 * MIN);
  await svc.markApplied(i4.key, { actor: 'demo', at: new Date(now - 5 * MIN).toISOString() });
  await svc.verifyChange(i4.key, { trigger: 'manual', actor, jiraAs: 'user' });

  // 5. Declared but not applied yet, and it collides with ticket 3.
  const s5 = 'App-only flash sale: Sanya Coral Cove at 139';
  const i5 = await make(s5, [`Mobile team wants an app-only flash price of 139 for Coral Cove, stays ${addDays(D, 12)} to ${addDays(D, 20)}.`]);
  await draft(i5, s5, { items: 'SYX-COVE', channels: 'app', dateFrom: addDays(D, 12), dateTo: addDays(D, 20), effectType: 'absolute', effectValue: 139 });
  await svc.collisionsFor(i3.key);

  // 6. Only a request text: for the Rovo agent to turn into a spec.
  const s6 = 'January promo: code SNOW26 on Guangzhou → Bali flights';
  await make(s6, [
    `Marketing is launching the "Snow to Sun" campaign. Offer promo code SNOW26 on Guangzhou → Bali economy, web and app, for departures ${addDays(D, 20)} to ${addDays(D, 40)}.`,
    'Please set it up and confirm when customers can actually use it.',
  ]);

  return { ok: true, created, note: `Created ${created.length} pricing tickets in ${projectKey}. Open the Rate Desk to see them.` };
}
