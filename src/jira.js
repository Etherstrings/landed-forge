// Thin Jira REST helpers. `as` is 'user' (resolvers, Rovo/MCP actions: respects the
// caller's permissions) or 'app' (triggers, scheduled jobs).
import { route } from '@forge/api';
import { api } from './forgeInterop.js';

const client = (as) => (as === 'app' ? api.asApp() : api.asUser());

async function json(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

export async function getIssue(issueKey, as = 'user', fields = 'summary,status,labels,description') {
  const res = await client(as).requestJira(route`/rest/api/3/issue/${issueKey}?fields=${fields}`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Jira ${res.status} reading ${issueKey}`);
  return json(res);
}

/** Plain text of an ADF document (for giving the agent the ticket wording). */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  const inner = (node.content || []).map(adfToText).join(node.type === 'doc' ? '\n' : '');
  return ['paragraph', 'heading', 'listItem'].includes(node.type) ? inner + '\n' : inner;
}

function adfDoc(lines) {
  return {
    type: 'doc',
    version: 1,
    content: lines.map((l) =>
      Array.isArray(l)
        ? { type: 'bulletList', content: l.map((t) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })) }
        : { type: 'paragraph', content: [{ type: 'text', text: l, ...(l.startsWith('Landed') ? { marks: [{ type: 'strong' }] } : {}) }] },
    ),
  };
}

export async function addComment(issueKey, lines, as = 'app') {
  const res = await client(as).requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adfDoc(lines) }),
  });
  if (!res.ok) console.warn(`comment on ${issueKey} failed: ${res.status} ${await res.text()}`);
  return res.ok;
}

export async function addLabel(issueKey, label, as = 'app') {
  const res = await client(as).requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ update: { labels: [{ add: label }] } }),
  });
  return res.ok;
}

export async function removeLabel(issueKey, label, as = 'app') {
  const res = await client(as).requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ update: { labels: [{ remove: label }] } }),
  });
  return res.ok;
}

/** Move an issue out of Done: prefer the status it came from, else any in-progress status. */
export async function reopen(issueKey, preferStatusId, as = 'app') {
  const res = await client(as).requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return { ok: false, reason: `transitions ${res.status}` };
  const { transitions = [] } = await json(res);
  const pick =
    transitions.find((t) => preferStatusId && t.to?.id === String(preferStatusId)) ||
    transitions.find((t) => t.to?.statusCategory?.key === 'indeterminate') ||
    transitions.find((t) => t.to?.statusCategory?.key === 'new');
  if (!pick) return { ok: false, reason: 'no transition out of Done available' };
  const r2 = await client(as).requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ transition: { id: pick.id } }),
  });
  return { ok: r2.ok, to: pick.to?.name, reason: r2.ok ? null : `transition ${r2.status}` };
}

export async function isDoneStatus(statusId, as = 'app') {
  const res = await client(as).requestJira(route`/rest/api/3/status/${statusId}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return false;
  const s = await json(res);
  return s?.statusCategory?.key === 'done';
}
