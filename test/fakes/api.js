// In-memory stand-in for @forge/api: a tiny fake Jira.
export const jira = {
  issues: new Map(),
  seq: 0,
  comments: [],
  statuses: { '1': { id: '1', name: 'To Do', cat: 'new' }, '3': { id: '3', name: 'In Progress', cat: 'indeterminate' }, '10': { id: '10', name: 'Done', cat: 'done' } },
  calls: [],
};
export function __reset() { jira.issues.clear(); jira.seq = 0; jira.comments = []; jira.calls = []; }
export function __setStatus(key, id) { jira.issues.get(key).status = id; }

const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body ?? '') });
const statusObj = (id) => { const s = jira.statuses[id]; return { id: s.id, name: s.name, statusCategory: { key: s.cat } }; };

function handle(as, url, opts = {}) {
  const method = opts.method || 'GET';
  const body = opts.body ? JSON.parse(opts.body) : null;
  jira.calls.push({ as, method, url });
  let m;
  if ((m = url.match(/^\/rest\/api\/3\/issue\/createmeta\/([^/]+)\/issuetypes/))) return res(200, { issueTypes: [{ id: '100', name: 'Task', subtask: false }] });
  if (url === '/rest/api/3/issue' && method === 'POST') {
    const key = `${body.fields.project.key}-${++jira.seq}`;
    jira.issues.set(key, { id: String(1000 + jira.seq), key, summary: body.fields.summary, description: body.fields.description, labels: body.fields.labels || [], status: '1' });
    return res(201, { key, id: String(1000 + jira.seq) });
  }
  if ((m = url.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/comment/))) { jira.comments.push({ key: m[1], body: body.body, as }); return res(201, {}); }
  if ((m = url.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/transitions/))) {
    const i = jira.issues.get(m[1]);
    if (method === 'POST') { i.status = body.transition.id; return res(204, {}); }
    return res(200, { transitions: Object.keys(jira.statuses).filter((id) => id !== i.status).map((id) => ({ id, to: statusObj(id) })) });
  }
  if ((m = url.match(/^\/rest\/api\/3\/issue\/([^/?]+)/))) {
    const i = jira.issues.get(m[1]);
    if (!i) return res(404, {});
    if (method === 'PUT') {
      for (const op of body.update?.labels || []) { if (op.add) i.labels.push(op.add); if (op.remove) i.labels = i.labels.filter((l) => l !== op.remove); }
      return res(204, {});
    }
    return res(200, { id: i.id, key: i.key, fields: { summary: i.summary, description: i.description, labels: i.labels, status: statusObj(i.status) } });
  }
  if ((m = url.match(/^\/rest\/api\/3\/status\/(\w+)/))) return res(200, statusObj(m[1]));
  if (url.startsWith('/rest/api/3/mypermissions')) return res(200, { permissions: { ADMINISTER: { havePermission: true } } });
  return res(404, { url });
}

export const route = (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? encodeURIComponent(vals[i]).replace(/%2C/g, ',') : ''), '');
const client = (as) => ({ requestJira: async (url, opts) => handle(as, url, opts) });
const api = { asUser: () => client('user'), asApp: () => client('app') };
export default api;
export const fetch = async (url) => { throw new Error(`no network in tests: ${url}`); };
export const webTrigger = { getUrl: async () => 'https://example.invalid/x1/sandbox' };
