// Application service: the operations every surface (issue panel, Rate Desk,
// Rovo agent, MCP tools, triggers, workflow validator) shares.
import { normaliseSpec, captureBaseline, verify, VERDICT, describeSpec } from './engine/verifier.js';
import { findCollisions } from './engine/collisions.js';
import { shopperFor } from './sources.js';
import { get, set, keys, listByPrefix, del } from './store.js';
import { addComment, addLabel, removeLabel } from './jira.js';
import { todayIso } from './engine/dates.js';

export const STATE = {
  AWAITING: 'AWAITING_CHANGE', // baseline captured, change not seen yet
  LANDED: 'LANDED',
  PARTIAL: 'PARTIAL',
  NOT_LANDED: 'NOT_LANDED',
  DRIFTED: 'DRIFTED', // was landed, no longer is
  EXPIRED: 'EXPIRED', // window over
  CANCELLED: 'CANCELLED',
};

const DEFAULT_SETTINGS = {
  sources: [],
  defaultSource: 'sandbox',
  autoReopen: true,
  driftWatch: true,
  commentOnChange: true,
};

export async function getSettings() {
  return { ...DEFAULT_SETTINGS, ...((await get(keys.settings)) || {}) };
}

export async function saveSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await set(keys.settings, next);
  return next;
}

export const getChange = (issueKey) => get(keys.change(issueKey));

export async function listChanges() {
  const rows = await listByPrefix('change:');
  return rows.map((r) => r.value).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function latestLedger(issueKey) {
  const c = await getChange(issueKey);
  if (!c?.lastLedgerKey) return null;
  return get(c.lastLedgerKey);
}

/** Create or replace the rate-change spec on an issue and capture the baseline. */
export async function draftChange({ issueKey, issueId = null, summary = '', input, actor = null }) {
  const settings = await getSettings();
  const { spec, errors } = normaliseSpec({ sourceId: settings.defaultSource, ...input });
  if (errors.length) return { ok: false, errors };
  if (spec.dateTo < todayIso()) return { ok: false, errors: ['The change window is already over.'] };

  const others = (await listChanges()).filter((c) => c.issueKey !== issueKey);
  const collisions = findCollisions({ issueKey, spec }, others);

  const { shop, label } = await shopperFor(spec.sourceId, settings);
  const baseline = await captureBaseline(spec, shop);
  if (!Object.keys(baseline.prices).length) {
    return { ok: false, errors: [`Could not read any baseline price from ${label}. Check item codes and the price source.`] };
  }

  const now = new Date().toISOString();
  const existing = await getChange(issueKey);
  const record = {
    issueKey,
    issueId: issueId || existing?.issueId || null,
    summary: summary || existing?.summary || '',
    spec,
    description: describeSpec(spec),
    sourceLabel: label,
    baseline,
    state: STATE.AWAITING,
    createdAt: existing?.createdAt || now,
    createdBy: existing?.createdBy || actor,
    updatedAt: now,
    appliedAt: null,
    firstLandedAt: null,
    timeToEffectSec: null,
    lastVerdict: null,
    lastVerifiedAt: null,
    lastSummary: null,
    lastLedgerKey: null,
    perChannel: null,
    collisions,
    history: [{ at: now, event: 'spec', text: `Spec ${existing ? 'updated' : 'declared'}; baseline captured (${Object.keys(baseline.prices).length} prices)`, actor }],
  };
  await set(keys.change(issueKey), record);
  return { ok: true, change: record, collisions };
}

export async function markApplied(issueKey, { actor = null, at = null } = {}) {
  const c = await getChange(issueKey);
  if (!c) return { ok: false, errors: ['No rate change spec on this issue.'] };
  const when = at || new Date().toISOString();
  c.appliedAt = when;
  c.updatedAt = when;
  c.history = [{ at: when, event: 'applied', text: 'Marked as applied in the pricing system', actor }, ...c.history].slice(0, 40);
  await set(keys.change(issueKey), c);
  return { ok: true, change: c };
}

export async function cancelChange(issueKey, actor = null) {
  const c = await getChange(issueKey);
  if (!c) return { ok: false };
  c.state = STATE.CANCELLED;
  c.updatedAt = new Date().toISOString();
  c.history = [{ at: c.updatedAt, event: 'cancelled', text: 'Rate change cancelled', actor }, ...c.history].slice(0, 40);
  await set(keys.change(issueKey), c);
  return { ok: true, change: c };
}

export async function deleteChange(issueKey) {
  const ledgers = await listByPrefix(keys.ledgerPrefix(issueKey));
  await Promise.all(ledgers.map((l) => del(l.key)));
  await del(keys.change(issueKey));
  return { ok: true };
}

function nextState(prev, verdict, windowOver) {
  if (windowOver) return STATE.EXPIRED;
  if (verdict === VERDICT.LANDED) return STATE.LANDED;
  if ((prev === STATE.LANDED || prev === STATE.DRIFTED) && verdict !== VERDICT.NO_DATA) return STATE.DRIFTED;
  if (verdict === VERDICT.PARTIAL) return STATE.PARTIAL;
  if (verdict === VERDICT.NOT_LANDED) return prev === STATE.AWAITING ? STATE.AWAITING : STATE.NOT_LANDED;
  return prev;
}

/**
 * Verify an issue's rate change against live prices and record evidence.
 * trigger: manual | agent | mcp | transition | validator | drift
 */
export async function verifyChange(issueKey, { trigger = 'manual', actor = null, jiraAs = 'user', comment = true } = {}) {
  const c = await getChange(issueKey);
  if (!c) return { ok: false, errors: [`${issueKey} has no rate change spec. Declare one first (items, channels, dates, expected effect).`] };
  if (c.state === STATE.CANCELLED) return { ok: false, errors: [`${issueKey}'s rate change was cancelled.`] };
  const settings = await getSettings();
  const now = Date.now();
  const { shop, label } = await shopperFor(c.spec.sourceId, settings, now);
  const ledger = await verify(c.spec, c.baseline, shop, { now, trigger, actor });
  ledger.source = label;
  ledger.issueKey = issueKey;

  const windowOver = c.spec.dateTo < todayIso(now);
  const prevState = c.state;
  const state = nextState(prevState, ledger.verdict, windowOver);
  const ledgerKey = keys.ledger(issueKey, now);
  await set(ledgerKey, ledger);

  if (!c.appliedAt && ledger.verdict !== VERDICT.NOT_LANDED && ledger.verdict !== VERDICT.NO_DATA) {
    // First sign of the change in the wild; best available estimate of when it was applied.
    c.appliedAt = ledger.at;
  }
  if (state === STATE.LANDED && !c.firstLandedAt) {
    c.firstLandedAt = ledger.at;
    if (c.appliedAt) c.timeToEffectSec = Math.max(0, Math.round((Date.parse(ledger.at) - Date.parse(c.appliedAt)) / 1000));
  }
  if (state === STATE.DRIFTED && prevState === STATE.LANDED) c.driftedAt = ledger.at;

  Object.assign(c, {
    state,
    lastVerdict: ledger.verdict,
    lastVerifiedAt: ledger.at,
    lastSummary: ledger.summary,
    lastLedgerKey: ledgerKey,
    perChannel: ledger.perChannel,
    updatedAt: ledger.at,
    runs: (c.runs || 0) + 1,
  });
  c.history = [{ at: ledger.at, event: 'verify', verdict: ledger.verdict, state, trigger, text: ledger.summary, actor }, ...c.history].slice(0, 40);
  await set(keys.change(issueKey), c);

  const changed = state !== prevState;
  if (changed && comment && settings.commentOnChange && [STATE.LANDED, STATE.PARTIAL, STATE.NOT_LANDED, STATE.DRIFTED].includes(state)) {
    await commentState(c, ledger, trigger, jiraAs).catch((e) => console.warn('comment failed', e));
  }
  if (changed) {
    const label = 'landed-drift';
    if (state === STATE.DRIFTED) await addLabel(issueKey, label, jiraAs).catch(() => {});
    if (prevState === STATE.DRIFTED && state === STATE.LANDED) await removeLabel(issueKey, label, jiraAs).catch(() => {});
  }
  return { ok: true, change: c, ledger, changed, prevState };
}

const ICON = { LANDED: '✅', PARTIAL: '⚠️', NOT_LANDED: '❌', DRIFTED: '🔁' };

async function commentState(c, ledger, trigger, jiraAs) {
  const bad = ledger.rows.filter((r) => r.ok === false).slice(0, 6);
  const head =
    c.state === STATE.DRIFTED
      ? `Landed ${ICON.DRIFTED} DRIFTED: this price change was live and has stopped being live.`
      : `Landed ${ICON[c.state] || ''} ${c.state.replace('_', ' ')}: ${ledger.summary}`;
  const lines = [head, `Change: ${c.description}. Source: ${ledger.source}. Checked ${ledger.counts.checked} live prices (trigger: ${trigger}).`];
  if (bad.length) lines.push(bad.map((r) => `${r.item} · ${r.date} · ${r.channel}: expected ${r.expected}, saw ${r.observed}${r.note ? ` (${r.note})` : ''}`));
  if (c.timeToEffectSec != null && c.state === STATE.LANDED) lines.push(`Time to effect: ${fmtDuration(c.timeToEffectSec)}.`);
  await addComment(c.issueKey, lines, jiraAs);
}

export function fmtDuration(sec) {
  if (sec == null) return '—';
  if (sec < 90) return `${sec}s`;
  if (sec < 5400) return `${Math.round(sec / 60)} min`;
  return `${(sec / 3600).toFixed(1)} h`;
}

export async function collisionsFor(issueKey) {
  const c = await getChange(issueKey);
  if (!c) return { ok: false, errors: [`${issueKey} has no rate change spec.`] };
  const others = (await listChanges()).filter((o) => o.issueKey !== issueKey);
  const collisions = findCollisions({ issueKey, spec: c.spec }, others);
  c.collisions = collisions;
  await set(keys.change(issueKey), c);
  return { ok: true, issueKey, collisions };
}

/** Done gate. Returns { allow, message, result }. Re-verifies live unless a very fresh LANDED run exists. */
export async function gateDone(issueKey, { trigger = 'transition', jiraAs = 'app' } = {}) {
  const c = await getChange(issueKey);
  if (!c || c.state === STATE.CANCELLED || c.state === STATE.EXPIRED) return { allow: true, message: null };
  const fresh = c.lastVerdict === VERDICT.LANDED && c.lastVerifiedAt && Date.now() - Date.parse(c.lastVerifiedAt) < 60_000;
  const result = fresh ? { ok: true, change: c, ledger: await latestLedger(issueKey) } : await verifyChange(issueKey, { trigger, jiraAs });
  if (!result.ok) return { allow: true, message: null };
  const allow = result.change.state === STATE.LANDED;
  return {
    allow,
    result,
    message: allow ? null : `Landed: this price change is not live yet. ${result.change.lastSummary} Open the Landed panel for the evidence, fix the pricing system and verify again.`,
  };
}

/** Scheduled drift watch over every landed change whose window is still open. */
export async function driftSweep({ jiraAs = 'app', onlyKeys = null } = {}) {
  const settings = await getSettings();
  if (!settings.driftWatch && !onlyKeys) return { checked: 0, drifted: [] };
  const today = todayIso();
  const targets = (await listChanges()).filter(
    (c) => (onlyKeys ? onlyKeys.includes(c.issueKey) : true) && [STATE.LANDED, STATE.DRIFTED].includes(c.state) && c.spec.dateTo >= today,
  );
  const drifted = [];
  for (const c of targets) {
    const r = await verifyChange(c.issueKey, { trigger: 'drift', jiraAs });
    if (r.ok && r.changed && r.change.state === STATE.DRIFTED) drifted.push(c.issueKey);
  }
  return { checked: targets.length, drifted };
}

/** Compact, agent-friendly view of a change. */
export function brief(c, ledger = null) {
  if (!c) return null;
  return {
    issueKey: c.issueKey,
    summary: c.summary,
    change: c.description,
    state: c.state,
    lastVerdict: c.lastVerdict,
    lastVerifiedAt: c.lastVerifiedAt,
    explanation: c.lastSummary,
    perChannel: c.perChannel,
    timeToEffect: fmtDuration(c.timeToEffectSec),
    collisions: (c.collisions || []).map((x) => `${x.issueKey}: ${x.explanation}`),
    failingSamples: ledger
      ? ledger.rows
          .filter((r) => r.ok === false)
          .slice(0, 10)
          .map((r) => ({ item: r.item, date: r.date, channel: r.channel, expected: r.expected, observed: r.observed, why: r.note, servedByRule: r.rule || null }))
      : undefined,
    priceSource: c.sourceLabel,
  };
}
