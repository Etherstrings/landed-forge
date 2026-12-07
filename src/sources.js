// Price sources: where "live customer-facing prices" come from.
//   sandbox  built-in booking engine (in-process, zero setup)
//   http     any JSON pricing / shopping endpoint (URL template + JSON paths)
import { fetch } from '@forge/api';
import * as sandbox from './engine/sandbox.js';
import { loadSandbox } from './sandboxStore.js';
import { getSecret } from './store.js';

export function getPath(obj, path) {
  if (!path) return obj;
  return String(path)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
    .reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function fillTemplate(tpl, s) {
  return tpl
    .replace(/\{item\}/g, encodeURIComponent(s.item))
    .replace(/\{date\}/g, encodeURIComponent(s.date))
    .replace(/\{channel\}/g, encodeURIComponent(s.channel));
}

export function parseHttpPrice(json, source) {
  const raw = getPath(json, source.pricePath || 'price');
  const price = typeof raw === 'string' ? Number(raw.replace(/[^0-9.-]/g, '')) : Number(raw);
  if (!Number.isFinite(price)) return { error: `no numeric price at "${source.pricePath || 'price'}"` };
  let promos = source.promosPath ? getPath(json, source.promosPath) : [];
  if (!Array.isArray(promos)) promos = promos ? [String(promos)] : [];
  return { price, promos: promos.map((p) => String(p).toUpperCase()), appliedRule: null };
}

/** Returns an async shop(sample) function for the given source id. */
export async function shopperFor(sourceId, settings, now = Date.now()) {
  if (!sourceId || sourceId === 'sandbox') {
    const state = await loadSandbox();
    return { label: 'Sandbox booking engine', shop: async (s) => sandbox.shop(state, s, now) };
  }
  const source = (settings.sources || []).find((x) => x.id === sourceId);
  if (!source) throw new Error(`Price source "${sourceId}" is not configured. Open Landed settings.`);
  const headers = { Accept: 'application/json', ...((await getSecret(`source:${source.id}:headers`)) || {}) };
  return {
    label: source.name,
    shop: async (s) => {
      const url = fillTemplate(source.urlTemplate, s);
      const res = await fetch(url, { headers });
      if (!res.ok) return { error: `HTTP ${res.status}` };
      const json = await res.json();
      return parseHttpPrice(json, source);
    },
  };
}
