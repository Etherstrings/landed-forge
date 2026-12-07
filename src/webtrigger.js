// Sandbox booking engine HTTP API (Forge web trigger).
//   GET  ?op=shop&item=SYX-COVE&date=2026-12-24&channel=app   public shopping price
//   GET  ?op=catalog                                         items, channels, active rules
//   POST ?op=apply   {items, channels, dateFrom, dateTo, kind, value|code, priority?, ticket?}
//   POST ?op=flush|freeze {channel}     POST ?op=batch      POST ?op=deactivate {id}
// Mutations need header `x-landed-token` (shown on the Landed settings page).
// This lets an external agent act as "the operator applying a change in the pricing
// system", and lets the sandbox itself be configured as an HTTP price source.
import * as sandbox from './engine/sandbox.js';
import { loadSandbox, mutateSandbox, sandboxToken } from './sandboxStore.js';
import { markApplied, getChange } from './service.js';

function reply(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body, null, 2) };
}

function q(req, name) {
  const v = req.queryParameters?.[name];
  return Array.isArray(v) ? v[0] : v;
}

function header(req, name) {
  const h = req.headers || {};
  const v = h[name] ?? h[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

export async function sandboxApi(req) {
  try {
    const op = q(req, 'op') || 'catalog';
    if (op === 'shop') {
      const state = await loadSandbox();
      const r = sandbox.shop(state, { item: q(req, 'item'), date: q(req, 'date'), channel: q(req, 'channel') || 'web' });
      return reply(r.error ? 400 : 200, r);
    }
    if (op === 'catalog') {
      const state = await loadSandbox();
      return reply(200, {
        items: sandbox.CATALOG,
        channels: sandbox.CHANNELS,
        rules: state.rules.filter((r) => r.active).map((r) => ({ ...r, description: sandbox.describeRule(r) })),
        channelState: state.channels,
      });
    }

    const token = await sandboxToken();
    if (header(req, 'x-landed-token') !== token) return reply(401, { error: 'Missing or wrong x-landed-token header' });
    let body = {};
    try {
      body = req.body ? JSON.parse(req.body) : {};
    } catch {
      return reply(400, { error: 'Body must be JSON' });
    }

    let res;
    if (op === 'apply') {
      res = await mutateSandbox(sandbox.applyRule, body);
      if (!res.error && body.ticket) {
        const key = String(body.ticket).toUpperCase();
        if (await getChange(key)) await markApplied(key, { actor: 'sandbox-api', at: res.rule.publishedAt });
      }
      if (!res.error) return reply(200, { ok: true, rule: res.rule, description: sandbox.describeRule(res.rule), note: 'Published. Channels pick it up after their propagation delay.' });
    } else if (op === 'flush') res = await mutateSandbox(sandbox.flushChannel, body.channel);
    else if (op === 'freeze') res = await mutateSandbox(sandbox.freezeChannel, body.channel);
    else if (op === 'batch') res = await mutateSandbox(sandbox.runNightlyBatch);
    else if (op === 'deactivate') res = await mutateSandbox((s, id, now) => sandbox.deactivateRule(s, id, now), body.id);
    else return reply(404, { error: `Unknown op ${op}` });

    if (res.error) return reply(400, { error: res.error });
    return reply(200, { ok: true, log: res.state.log[0] });
  } catch (e) {
    console.error(e);
    return reply(500, { error: String(e?.message || e) });
  }
}
