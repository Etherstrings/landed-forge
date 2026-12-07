// Persistence on Forge KVS. Keys:
//   change:<ISSUE>          rate change record (spec, baseline, state, history)
//   ledger:<ISSUE>:<ts>     full verification evidence for one run
//   sandbox:state           sandbox booking engine state
//   settings                app settings (price sources, behaviour)
//   secret sandbox:token    admin token for the sandbox HTTP API
import { kvs, WhereConditions } from '@forge/kvs';

export const keys = {
  change: (issueKey) => `change:${issueKey}`,
  ledger: (issueKey, ts) => `ledger:${issueKey}:${ts}`,
  ledgerPrefix: (issueKey) => `ledger:${issueKey}:`,
  sandbox: 'sandbox:state',
  settings: 'settings',
};

export const get = (k) => kvs.get(k);
export const set = (k, v) => kvs.set(k, v);
export const del = (k) => kvs.delete(k);
export const getSecret = (k) => kvs.getSecret(k);
export const setSecret = (k, v) => kvs.setSecret(k, v);

export async function listByPrefix(prefix, max = 500) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    out.push(...page.results);
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out;
}
