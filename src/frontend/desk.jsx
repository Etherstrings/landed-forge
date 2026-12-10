import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Stack,
  Inline,
  Text,
  Heading,
  Button,
  Spinner,
  DynamicTable,
  Link,
  SectionMessage,
  Box,
  BarChart,
  EmptyState,
  Strong,
  Tabs,
  TabList,
  Tab,
  TabPanel,
} from '@forge/react';
import { invoke, router } from '@forge/bridge';
import { StateLozenge, ChannelBadges, fmtTime, fmtDuration, Card, EvidenceTable } from './common.jsx';
import { SandboxConsole } from './sandboxConsole.jsx';

function Stat({ label, value, hint }) {
  return (
    <Card>
      <Stack space="space.050">
        <Text size="small">{label}</Text>
        <Heading size="large">{String(value)}</Heading>
        {hint ? <Text size="small">{hint}</Text> : null}
      </Stack>
    </Card>
  );
}

function Desk() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [selected, setSelected] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = async () => setData(await invoke('desk:load'));
  useEffect(() => {
    load();
  }, []);

  if (!data) return <Spinner label="Loading Rate Desk" />;
  const changes = data.changes;
  const active = changes.filter((c) => !['CANCELLED', 'EXPIRED'].includes(c.state));
  const count = (s) => active.filter((c) => c.state === s).length;
  const ttes = changes.map((c) => c.timeToEffectSec).filter((x) => x != null).sort((a, b) => a - b);
  const median = ttes.length ? ttes[Math.floor(ttes.length / 2)] : null;
  const doneButNotLive = active.filter((c) => c.issueStatusCategory === 'done' && c.state !== 'LANDED');

  const chart = ['AWAITING_CHANGE', 'LANDED', 'PARTIAL', 'NOT_LANDED', 'DRIFTED'].map((s) => ({ state: s.replace('_', ' ').toLowerCase(), count: count(s) }));

  const verifyAll = async () => {
    setBusy('all');
    const keys = active.map((c) => c.issueKey);
    await invoke('desk:verifyAll', { keys });
    await load();
    setBusy(null);
    setMsg(`Re-verified ${keys.length} active changes on live prices.`);
  };
  const drift = async () => {
    setBusy('drift');
    const r = await invoke('desk:drift');
    await load();
    setBusy(null);
    setMsg(`Drift watch checked ${r.checked} landed change(s); ${r.drifted.length ? 'drifted: ' + r.drifted.join(', ') : 'none drifted'}${r.reopened?.length ? '; reopened ' + r.reopened.join(', ') : ''}.`);
  };
  const open = async (key) => {
    setSelected(key);
    setLedger(await invoke('desk:ledger', { issueKey: key }));
  };

  const rows = changes.map((c) => ({
    key: c.issueKey,
    cells: [
      {
        key: 'issue',
        content: (
          <Link href={`/browse/${c.issueKey}`} openNewTab={false}>
            {c.issueKey}
          </Link>
        ),
      },
      { key: 'summary', content: c.summary },
      { key: 'change', content: c.description },
      { key: 'state', content: <StateLozenge state={c.state} /> },
      { key: 'channels', content: <ChannelBadges perChannel={c.perChannel} /> },
      { key: 'jira', content: c.issueStatus || '—' },
      { key: 'tte', content: fmtDuration(c.timeToEffectSec) },
      { key: 'verified', content: fmtTime(c.lastVerifiedAt) },
      {
        key: 'ev',
        content: (
          <Button appearance="subtle" onClick={() => open(c.issueKey)}>
            Evidence
          </Button>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Text>Every price change, proven on live customer-facing prices.</Text>
        <Inline space="space.100">
          <Button onClick={drift} isDisabled={!!busy}>
            {busy === 'drift' ? 'Checking…' : 'Run drift watch now'}
          </Button>
          <Button appearance="primary" onClick={verifyAll} isDisabled={!!busy || !active.length}>
            {busy === 'all' ? 'Verifying…' : 'Re-verify all active'}
          </Button>
        </Inline>
      </Inline>
      {msg ? (
        <SectionMessage appearance="information">
          <Text>{msg}</Text>
        </SectionMessage>
      ) : null}

      <Tabs id="desk-tabs">
        <TabList>
          <Tab>Changes</Tab>
          <Tab>Sandbox pricing system</Tab>
        </TabList>
        <TabPanel>
          <Stack space="space.300">
            <Box />
            {doneButNotLive.length ? (
              <SectionMessage appearance="error" title={`${doneButNotLive.length} ticket(s) are Done in Jira but not live for customers`}>
                <Text>{doneButNotLive.map((c) => `${c.issueKey} (${c.state.replace('_', ' ').toLowerCase()})`).join(', ')}</Text>
              </SectionMessage>
            ) : null}
            <Inline space="space.200" shouldWrap>
              <Stat label="Active changes" value={active.length} />
              <Stat label="Landed" value={count('LANDED')} />
              <Stat label="Not live yet" value={count('PARTIAL') + count('NOT_LANDED')} hint="partial + not landed" />
              <Stat label="Drifted" value={count('DRIFTED')} hint="was live, stopped" />
              <Stat label="Median time to effect" value={fmtDuration(median)} />
            </Inline>
            {changes.length ? (
              <>
                <BarChart data={chart} xAccessor="state" yAccessor="count" height={220} title="Active changes by landing state" />
                <DynamicTable
                  head={{
                    cells: [
                      { key: 'issue', content: 'Ticket', width: 7 },
                      { key: 'summary', content: 'Request', width: 20 },
                      { key: 'change', content: 'Declared change', width: 22 },
                      { key: 'state', content: 'Landing', width: 10 },
                      { key: 'channels', content: 'Channels', width: 13 },
                      { key: 'jira', content: 'Jira status', width: 7 },
                      { key: 'tte', content: 'Time to effect', width: 6 },
                      { key: 'verified', content: 'Last verified', width: 9 },
                      { key: 'ev', content: '', width: 6 },
                    ],
                  }}
                  rows={rows}
                  rowsPerPage={15}
                />
              </>
            ) : (
              <EmptyState
                header="No price changes yet"
                description="Open any pricing request ticket, add the Landed panel and declare the expected change."
              />
            )}
            {selected && ledger ? (
              <Stack space="space.100">
                <Heading size="small">
                  Evidence for {selected} · {fmtTime(ledger.at)} · {ledger.verdict}
                </Heading>
                <Text>{ledger.summary}</Text>
                <EvidenceTable ledger={ledger} />
              </Stack>
            ) : null}
          </Stack>
        </TabPanel>
        <TabPanel>
          <SandboxConsole onChanged={load} />
        </TabPanel>
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Desk />
  </React.StrictMode>,
);
