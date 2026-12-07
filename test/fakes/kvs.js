// In-memory stand-in for @forge/kvs used by the integration tests.
export const __store = new Map();
export const __secrets = new Map();
export const WhereConditions = { beginsWith: (prefix) => ({ prefix }) };
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
export const kvs = {
  async get(k) { return clone(__store.get(k)); },
  async set(k, v) {
    if (!/^[a-zA-Z0-9:._\s\-#]+$/.test(k) || k.length > 500) throw new Error(`invalid key ${k}`);
    const size = JSON.stringify(v).length;
    if (size > 240 * 1024) throw new Error(`value too large for ${k}: ${size}`);
    __store.set(k, clone(v));
  },
  async delete(k) { __store.delete(k); },
  async getSecret(k) { return clone(__secrets.get(k)); },
  async setSecret(k, v) { __secrets.set(k, clone(v)); },
  query() {
    let prefix = '', limit = 100, cursor = 0;
    const q = {
      where(_p, c) { prefix = c.prefix; return q; },
      limit(n) { limit = n; return q; },
      cursor(c) { cursor = Number(c); return q; },
      async getMany() {
        const all = [...__store.keys()].filter((k) => k.startsWith(prefix)).sort();
        const page = all.slice(cursor, cursor + limit).map((key) => ({ key, value: clone(__store.get(key)) }));
        const next = cursor + limit < all.length ? String(cursor + limit) : undefined;
        return { results: page, nextCursor: next };
      },
    };
    return q;
  },
};
export default kvs;
