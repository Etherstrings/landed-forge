// Resolver for all UI Kit surfaces (issue panel, Rate Desk, settings).
import { Resolver } from './forgeInterop.js';
import { route, webTrigger } from '@forge/api';
import { api } from './forgeInterop.js';
import * as svc from './service.js';
import * as sandbox from './engine/sandbox.js';
import { loadSandbox, mutateSandbox, resetSandbox, sandboxToken } from './sandboxStore.js';
import { getIssue } from './jira.js';
import { setSecret } from './store.js';
import { shopperFor } from './sources.js';
import { seedDemo } from './demo.js';
import { runDriftWatch } from './triggers.js';

const resolver = new Resolver();
const accountId = (req) => req.context?.accountId || null;
const issueKeyOf = (req) => req.payload?.issueKey || req.context?.extension?.issue?.key;

async function assertAdmin(req) {
  // Admin page only renders for Jira admins; the check below defends the resolver itself.
  const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, { headers: { Accept: 'application/json' } });
  const body = await res.json();
  if (!body?.permissions?.ADMINISTER?.havePermission) throw new Error('Only Jira administrators can change Landed settings.');
}

// ---------- Issue panel ----------
resolver.define('panel:load', async (req) => {
  const issueKey = issueKeyOf(req);
  const [change, ledger, settings] = await Promise.all([svc.getChange(issueKey), svc.latestLedger(issueKey), svc.getSettings()]);
  return {
    issueKey,
    change,
    ledger,
    catalog: sandbox.CATALOG,
    sources: [{ id: 'sandbox', name: 'Sandbox booking engine' }, ...settings.sources.map((s) => ({ id: s.id, name: s.name }))],
    defaultSource: settings.defaultSource,
  };
});

resolver.define('panel:draft', async (req) => {
  const issueKey = issueKeyOf(req);
  const issue = await getIssue(issueKey, 'user', 'summary');
  if (!issue) return { ok: false, errors: ['Issue not visible'] };
  return svc.draftChange({ issueKey, issueId: issue.id, summary: issue.fields?.summary, input: req.payload.input, actor: accountId(req) });
});

resolver.define('panel:verify', async (req) => {
  const issueKey = issueKeyOf(req);
  const res = await svc.verifyChange(issueKey, { trigger: 'manual', actor: accountId(req), jiraAs: 'user' });
  return res;
});

resolver.define('panel:applied', async (req) => svc.markApplied(issueKeyOf(req), { actor: accountId(req) }));
resolver.define('panel:cancel', async (req) => svc.cancelChange(issueKeyOf(req), accountId(req)));
resolver.define('panel:delete', async (req) => svc.deleteChange(issueKeyOf(req)));
resolver.define('panel:collisions', async (req) => svc.collisionsFor(issueKeyOf(req)));

// Issue context glance status
resolver.define('context:status', async (req) => {
  const c = await svc.getChange(issueKeyOf(req));
  return c ? { state: c.state, summary: c.lastSummary } : null;
});

// ---------- Rate Desk ----------
resolver.define('desk:load', async () => {
  const changes = await svc.listChanges();
  const visible = [];
  for (const c of changes.slice(0, 100)) {
    const issue = await getIssue(c.issueKey, 'user', 'summary,status').catch(() => null);
    if (issue)
      visible.push({
        ...c,
        baseline: undefined,
        history: c.history.slice(0, 8),
        issueStatus: issue.fields?.status?.name,
        issueStatusCategory: issue.fields?.status?.statusCategory?.key,
      });
  }
  return { changes: visible, settings: await svc.getSettings() };
});

resolver.define('desk:verifyAll', async (req) => {
  const keys = req.payload?.keys || [];
  const results = [];
  for (const k of keys.slice(0, 20)) {
    const r = await svc.verifyChange(k, { trigger: 'manual', actor: accountId(req), jiraAs: 'user' });
    results.push({ issueKey: k, state: r.change?.state, ok: r.ok });
  }
  return { results };
});

resolver.define('desk:drift', async () => runDriftWatch('user'));

resolver.define('desk:ledger', async (req) => svc.latestLedger(req.payload.issueKey));

// ---------- Sandbox console + settings ----------
resolver.define('sandbox:load', async () => {
  const state = await loadSandbox();
  let url = null;
  try {
    url = await webTrigger.getUrl('sandbox-api');
  } catch (e) {
    url = null;
  }
  return {
    state: { ...state, rules: state.rules.map((r) => ({ ...r, description: sandbox.describeRule(r) })) },
    catalog: sandbox.CATALOG,
    url,
  };
});

resolver.define('sandbox:token', async (req) => {
  await assertAdmin(req);
  return { token: await sandboxToken() };
});

resolver.define('sandbox:op', async (req) => {
  const { op, channel, id, rule, delaySec } = req.payload;
  let res;
  if (op === 'apply') {
    res = await mutateSandbox(sandbox.applyRule, rule);
    if (!res.error && rule.ticket) {
      const key = String(rule.ticket).toUpperCase();
      if (await svc.getChange(key)) await svc.markApplied(key, { actor: accountId(req), at: res.rule.publishedAt });
    }
  } else if (op === 'freeze') res = await mutateSandbox(sandbox.freezeChannel, channel);
  else if (op === 'flush') res = await mutateSandbox(sandbox.flushChannel, channel);
  else if (op === 'delay') res = await mutateSandbox((s, ch, d, now) => sandbox.setDelay(s, ch, d, now), channel, delaySec);
  else if (op === 'batch') res = await mutateSandbox(sandbox.runNightlyBatch);
  else if (op === 'deactivate') res = await mutateSandbox((s, rid, now) => sandbox.deactivateRule(s, rid, now), id);
  else if (op === 'reset') {
    await assertAdmin(req);
    await resetSandbox();
    return { ok: true };
  } else return { ok: false, error: `unknown op ${op}` };
  return res.error ? { ok: false, error: res.error } : { ok: true, rule: res.rule || null };
});

resolver.define('sandbox:quote', async (req) => {
  const { item, date } = req.payload;
  const state = await loadSandbox();
  return sandbox.CHANNELS.map((channel) => sandbox.shop(state, { item, date, channel }));
});

resolver.define('settings:load', async () => svc.getSettings());

resolver.define('settings:save', async (req) => {
  await assertAdmin(req);
  const { autoReopen, driftWatch, commentOnChange, defaultSource } = req.payload;
  return svc.saveSettings({ autoReopen, driftWatch, commentOnChange, defaultSource });
});

resolver.define('settings:saveSource', async (req) => {
  await assertAdmin(req);
  const { id, name, urlTemplate, pricePath, promosPath, headersJson } = req.payload;
  if (!name || !/^https:\/\//.test(urlTemplate || '') || !urlTemplate.includes('{item}')) {
    return { ok: false, error: 'Name and an https URL template containing {item}, {date} and {channel} are required.' };
  }
  const settings = await svc.getSettings();
  const sid = id || `src-${Date.now().toString(36)}`;
  if (headersJson) {
    let headers;
    try {
      headers = JSON.parse(headersJson);
    } catch {
      return { ok: false, error: 'Headers must be a JSON object, e.g. {"Authorization":"Bearer …"}' };
    }
    await setSecret(`source:${sid}:headers`, headers);
  }
  const source = { id: sid, name, type: 'http', urlTemplate, pricePath: pricePath || 'price', promosPath: promosPath || '' };
  const sources = [...settings.sources.filter((s) => s.id !== sid), source];
  await svc.saveSettings({ sources });
  return { ok: true, source };
});

resolver.define('settings:deleteSource', async (req) => {
  await assertAdmin(req);
  const settings = await svc.getSettings();
  const sources = settings.sources.filter((s) => s.id !== req.payload.id);
  return svc.saveSettings({ sources, defaultSource: settings.defaultSource === req.payload.id ? 'sandbox' : settings.defaultSource });
});

resolver.define('settings:testSource', async (req) => {
  const settings = await svc.getSettings();
  const { shop, label } = await shopperFor(req.payload.id, settings);
  const r = await shop({ item: req.payload.item, date: req.payload.date, channel: req.payload.channel || 'web' });
  return { label, result: r };
});

resolver.define('demo:seed', async (req) => {
  await assertAdmin(req);
  try {
    return await seedDemo({ projectKey: req.payload.projectKey, actor: accountId(req) });
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
});

export const handler = resolver.getDefinitions();
