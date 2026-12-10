// Rovo actions. The same functions back the Rovo agent and the rovo:mcp tools,
// so external agents (Claude Code, etc.) get exactly what Rovo gets.
// Inputs are filled by an LLM: validate everything, authorise via asUser().
import * as svc from './service.js';
import { getIssue, adfToText } from './jira.js';
import * as sandbox from './engine/sandbox.js';
import { loadSandbox } from './sandboxStore.js';
import { shopperFor } from './sources.js';
import { isIsoDate } from './engine/dates.js';

function issueKeyFrom(payload) {
  const k = payload?.issueKey || payload?.context?.jira?.issueKey || payload?.context?.jira?.issue?.key;
  return k ? String(k).trim().toUpperCase() : null;
}

const actor = (payload) => payload?.context?.accountId || null;
const via = (payload) => (payload?.context?.moduleKey === 'landed-mcp' || payload?.context?.mcp ? 'mcp' : 'agent');

async function requireIssue(issueKey) {
  if (!issueKey) throw new Error('issueKey is required (e.g. RM-12).');
  const issue = await getIssue(issueKey, 'user');
  if (!issue) throw new Error(`Issue ${issueKey} not found or you do not have permission to see it.`);
  return issue;
}

function fail(e) {
  return { ok: false, error: String(e?.message || e) };
}

export async function getRateChange(payload) {
  try {
    const issueKey = issueKeyFrom(payload);
    const issue = await requireIssue(issueKey);
    const c = await svc.getChange(issueKey);
    if (!c) {
      return {
        ok: true,
        issueKey,
        hasSpec: false,
        ticketSummary: issue.fields?.summary,
        ticketText: adfToText(issue.fields?.description).slice(0, 3000),
        hint: 'No rate change spec yet. Draft one with draft-rate-change (items, channels, dateFrom, dateTo, effectType, effectValue/promoCode).',
        catalog: sandbox.CATALOG.map((c) => `${c.code} (${c.name})`),
      };
    }
    return {
      ok: true,
      hasSpec: true,
      ticketSummary: issue.fields?.summary,
      // Always include the request text so an agent can check the declared spec against what was asked.
      ticketText: adfToText(issue.fields?.description).slice(0, 3000),
      ...svc.brief(c, await svc.latestLedger(issueKey)),
    };
  } catch (e) {
    return fail(e);
  }
}

export async function draftRateChange(payload) {
  try {
    const issueKey = issueKeyFrom(payload);
    const issue = await requireIssue(issueKey);
    const res = await svc.draftChange({
      issueKey,
      issueId: issue.id,
      summary: issue.fields?.summary,
      actor: actor(payload),
      input: {
        product: payload.product,
        items: payload.items,
        channels: payload.channels,
        dateFrom: payload.dateFrom,
        dateTo: payload.dateTo,
        effectType: payload.effectType,
        effectValue: payload.effectValue,
        promoCode: payload.promoCode,
      },
    });
    if (!res.ok) return { ok: false, errors: res.errors };
    return {
      ok: true,
      message: `Spec declared on ${issueKey} and baseline captured. Apply the change in the pricing system, then call verify-rate-change.`,
      ...svc.brief(res.change),
      baselinePrices: Object.keys(res.change.baseline.prices).length,
    };
  } catch (e) {
    return fail(e);
  }
}

export async function verifyRateChange(payload) {
  try {
    const issueKey = issueKeyFrom(payload);
    await requireIssue(issueKey);
    const res = await svc.verifyChange(issueKey, { trigger: via(payload), actor: actor(payload), jiraAs: 'user' });
    if (!res.ok) return { ok: false, errors: res.errors };
    return {
      ok: true,
      verdict: res.ledger.verdict,
      doneAllowed: res.change.state === svc.STATE.LANDED,
      checkedPrices: res.ledger.counts.checked,
      ...svc.brief(res.change, res.ledger),
      instruction:
        res.change.state === svc.STATE.LANDED
          ? 'The change is live on every sampled price. It is safe to report it as done.'
          : 'Do NOT report this change as done. Fix the failing samples in the pricing system, then verify again.',
    };
  } catch (e) {
    return fail(e);
  }
}

export async function checkCollisions(payload) {
  try {
    const issueKey = issueKeyFrom(payload);
    await requireIssue(issueKey);
    return await svc.collisionsFor(issueKey);
  } catch (e) {
    return fail(e);
  }
}

export async function shopPrice(payload) {
  try {
    const item = String(payload.item || '').toUpperCase();
    const date = payload.date;
    const channels = String(payload.channel || 'web,app,b2b')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (!item || !isIsoDate(date)) return { ok: false, error: 'item and date (YYYY-MM-DD) are required.' };
    const settings = await svc.getSettings();
    const { shop, label } = await shopperFor(payload.sourceId || settings.defaultSource, settings);
    const quotes = [];
    for (const channel of channels) quotes.push({ channel, ...(await shop({ item, date, channel })) });
    return { ok: true, source: label, item, date, quotes };
  } catch (e) {
    return fail(e);
  }
}

export async function listActiveChanges(payload) {
  try {
    const filter = String(payload?.state || '').toUpperCase();
    const all = await svc.listChanges();
    const active = all.filter((c) => c.state !== svc.STATE.CANCELLED && c.state !== svc.STATE.EXPIRED && (!filter || c.state === filter));
    // Respect Jira permissions: only return changes on issues the caller can see.
    const visible = [];
    for (const c of active.slice(0, 40)) {
      const issue = await getIssue(c.issueKey, 'user', 'summary').catch(() => null);
      if (issue) visible.push(svc.brief(c));
    }
    return { ok: true, count: visible.length, changes: visible };
  } catch (e) {
    return fail(e);
  }
}

export async function markRateChangeApplied(payload) {
  try {
    const issueKey = issueKeyFrom(payload);
    await requireIssue(issueKey);
    const res = await svc.markApplied(issueKey, { actor: actor(payload) });
    if (!res.ok) return res;
    return { ok: true, message: `Recorded that the change on ${issueKey} was applied. Time-to-effect is measured from now.` };
  } catch (e) {
    return fail(e);
  }
}

export async function sandboxCatalog() {
  const state = await loadSandbox();
  return {
    ok: true,
    note: 'Items available in the built-in sandbox booking engine (codes are what you put in a spec).',
    items: sandbox.CATALOG.map((c) => ({ code: c.code, type: c.type, name: c.name })),
    channels: sandbox.CHANNELS,
    activeRules: state.rules.filter((r) => r.active).map((r) => ({ id: r.id, rule: sandbox.describeRule(r), priority: r.priority, origin: r.origin })),
  };
}
