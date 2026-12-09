// Event-driven surfaces: Done gate (zero-config trigger + strict workflow validator)
// and scheduled drift watch.
import * as svc from './service.js';
import { reopen, addComment, isDoneStatus, getIssue } from './jira.js';

/** avi:jira:updated:issue: if an issue with a rate change moves to Done, prove it or reopen it. */
export async function onIssueUpdated(event) {
  const issueKey = event?.issue?.key;
  const statusChange = (event?.changelog?.items || []).find((i) => i.fieldId === 'status' || i.field === 'status');
  if (!issueKey || !statusChange) return;
  const change = await svc.getChange(issueKey);
  if (!change) return;

  const toCategory = event?.issue?.fields?.status?.statusCategory?.key;
  const done = toCategory ? toCategory === 'done' : await isDoneStatus(statusChange.to);
  if (!done) return;

  const settings = await svc.getSettings();
  const gate = await svc.gateDone(issueKey, { trigger: 'transition', jiraAs: 'app' });
  if (gate.allow || !settings.autoReopen) return;

  const moved = await reopen(issueKey, statusChange.from, 'app');
  await addComment(
    issueKey,
    [
      `Landed ↩️ moved back to ${moved.ok ? moved.to : 'its previous status (failed: ' + moved.reason + ')'}: the price change is not live yet, so this ticket cannot be Done.`,
      gate.message,
    ],
    'app',
  );
}

/** jira:workflowValidator: strict mode, blocks the transition with the evidence. */
export async function validateDone(args) {
  const issueKey = args?.issue?.key;
  if (!issueKey) return { result: true };
  try {
    const gate = await svc.gateDone(issueKey, { trigger: 'validator', jiraAs: 'app' });
    return gate.allow ? { result: true } : { result: false, errorMessage: gate.message };
  } catch (e) {
    console.error('validator error', e);
    // Fail open on infrastructure errors so a pricing-source outage never locks Jira.
    return { result: true };
  }
}

export async function driftWatch() {
  const res = await runDriftWatch('app');
  console.log(`drift watch: checked ${res.checked}, drifted ${res.drifted.join(',') || 'none'}`);
}

// Shared by the hourly trigger and the Rate Desk "Run drift watch now" button.
export async function runDriftWatch(jiraAs) {
  const res = await svc.driftSweep({ jiraAs });
  const { autoReopen } = await svc.getSettings();
  const reopened = [];
  for (const key of res.drifted) {
    // Reopen drifted tickets that are Done so the drift lands back in someone's queue.
    if (autoReopen && (await reopenIfDone(key))) reopened.push(key);
  }
  return { ...res, reopened };
}

async function reopenIfDone(issueKey) {
  const issue = await getIssue(issueKey, 'app', 'status').catch(() => null);
  if (issue?.fields?.status?.statusCategory?.key !== 'done') return false;
  await reopen(issueKey, null, 'app');
  return true;
}
