import React, { useEffect, useState } from 'react';
import {
  Stack,
  Inline,
  Text,
  Heading,
  Button,
  Spinner,
  DynamicTable,
  SectionMessage,
  Select,
  Textfield,
  DatePicker,
  Label,
  Box,
  Lozenge,
  Strong,
  Code,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { Card, fmtTime } from './common.jsx';

const CH = ['web', 'app', 'b2b'];
const isoInDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// A stand-in for a travel company's pricing admin, so Landed can be tried end to end.
export function SandboxConsole({ onChanged }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [rule, setRule] = useState({ items: [], channels: ['web', 'app'], kind: 'percent', value: '', code: '', dateFrom: isoInDays(7), dateTo: isoInDays(14), ticket: '', priority: '50' });
  const [quote, setQuote] = useState({ item: 'SYX-COVE', date: isoInDays(10), rows: null });

  const load = async () => setData(await invoke('sandbox:load'));
  useEffect(() => {
    load();
  }, []);
  if (!data) return <Spinner />;

  const op = async (payload) => {
    setBusy(true);
    setErr(null);
    const r = await invoke('sandbox:op', payload);
    if (r && r.ok === false) setErr(r.error);
    await load();
    if (onChanged) await onChanged();
    setBusy(false);
  };

  const itemOptions = data.catalog.map((c) => ({ label: `${c.code} · ${c.name}`, value: c.code }));
  const channelState = data.state.channels;

  return (
    <Stack space="space.300">
      <Box />
      <SectionMessage appearance="discovery" title="Sandbox pricing system">
        <Text>
          A simulated travel pricing system and shopping API, so you can try Landed without connecting your own. It reproduces the failures
          that make "applied" differ from "live": channel propagation delay, a stuck channel cache, a higher-priority contracted rate, and an
          overnight rate load that reverts manual changes. Connect a real price API in Jira settings → Apps → Landed settings.
        </Text>
      </SectionMessage>

      <Heading size="small">Channels</Heading>
      <Inline space="space.200" shouldWrap>
        {CH.map((ch) => (
          <Card key={ch}>
            <Stack space="space.100">
              <Inline space="space.100" alignBlock="center">
                <Strong>{ch}</Strong>
                {channelState[ch].frozenAt ? <Lozenge appearance="removed">cache stuck</Lozenge> : <Lozenge appearance="success">syncing</Lozenge>}
              </Inline>
              <Text size="small">Propagation delay {channelState[ch].delaySec}s</Text>
              <Inline space="space.050">
                {channelState[ch].frozenAt ? (
                  <Button spacing="compact" onClick={() => op({ op: 'flush', channel: ch })} isDisabled={busy}>
                    Flush cache
                  </Button>
                ) : (
                  <Button spacing="compact" appearance="warning" onClick={() => op({ op: 'freeze', channel: ch })} isDisabled={busy}>
                    Break cache
                  </Button>
                )}
              </Inline>
            </Stack>
          </Card>
        ))}
        <Card>
          <Stack space="space.100">
            <Strong>Overnight rate load</Strong>
            <Text size="small">Last run {fmtTime(data.state.lastBatchAt)}</Text>
            <Button spacing="compact" appearance="danger" onClick={() => op({ op: 'batch' })} isDisabled={busy}>
              Run nightly batch
            </Button>
          </Stack>
        </Card>
      </Inline>

      <Heading size="small">Publish a pricing rule</Heading>
      <Card>
        <Stack space="space.150">
          <Inline space="space.200" shouldWrap>
            <Box>
              <Label labelFor="ri">Items</Label>
              <Select id="ri" isMulti options={itemOptions} value={itemOptions.filter((o) => rule.items.includes(o.value))} onChange={(o) => setRule({ ...rule, items: (o || []).map((x) => x.value) })} />
            </Box>
            <Box>
              <Label labelFor="rc">Channels</Label>
              <Select
                id="rc"
                isMulti
                options={CH.map((c) => ({ label: c, value: c }))}
                value={rule.channels.map((c) => ({ label: c, value: c }))}
                onChange={(o) => setRule({ ...rule, channels: (o || []).map((x) => x.value) })}
              />
            </Box>
          </Inline>
          <Inline space="space.200" shouldWrap alignBlock="end">
            <Box>
              <Label labelFor="rf">From</Label>
              <DatePicker id="rf" value={rule.dateFrom} onChange={(v) => setRule({ ...rule, dateFrom: v })} />
            </Box>
            <Box>
              <Label labelFor="rt">To</Label>
              <DatePicker id="rt" value={rule.dateTo} onChange={(v) => setRule({ ...rule, dateTo: v })} />
            </Box>
            <Box>
              <Label labelFor="rk">Kind</Label>
              <Select
                id="rk"
                options={[
                  { label: 'Percent', value: 'percent' },
                  { label: 'Fixed price', value: 'absolute' },
                  { label: 'Promo code', value: 'promo' },
                ]}
                value={{ label: rule.kind, value: rule.kind }}
                onChange={(o) => setRule({ ...rule, kind: o.value })}
              />
            </Box>
            <Box>
              <Label labelFor="rv">{rule.kind === 'promo' ? 'Code' : 'Value'}</Label>
              {rule.kind === 'promo' ? (
                <Textfield id="rv" value={rule.code} onChange={(e) => setRule({ ...rule, code: e.target.value })} />
              ) : (
                <Textfield id="rv" value={rule.value} onChange={(e) => setRule({ ...rule, value: e.target.value })} />
              )}
            </Box>
            <Box>
              <Label labelFor="rp">Priority</Label>
              <Textfield id="rp" value={rule.priority} onChange={(e) => setRule({ ...rule, priority: e.target.value })} />
            </Box>
            <Box>
              <Label labelFor="rtk">Ticket</Label>
              <Textfield id="rtk" value={rule.ticket} placeholder="RM-12" onChange={(e) => setRule({ ...rule, ticket: e.target.value })} />
            </Box>
            <Button appearance="primary" onClick={() => op({ op: 'apply', rule })} isDisabled={busy}>
              Publish rule
            </Button>
          </Inline>
          {err ? <Text>{err}</Text> : null}
        </Stack>
      </Card>

      <Heading size="small">Rules</Heading>
      <DynamicTable
        head={{
          cells: [
            { key: 'id', content: 'Rule' },
            { key: 'd', content: 'Effect' },
            { key: 'p', content: 'Priority' },
            { key: 'o', content: 'Origin' },
            { key: 't', content: 'Ticket' },
            { key: 'at', content: 'Published' },
            { key: 's', content: 'Status' },
            { key: 'x', content: '' },
          ],
        }}
        rows={[...data.state.rules].reverse().map((r) => ({
          key: r.id,
          cells: [
            { key: 'id', content: r.id },
            { key: 'd', content: r.description },
            { key: 'p', content: String(r.priority) },
            { key: 'o', content: r.origin },
            { key: 't', content: r.ticket || '—' },
            { key: 'at', content: fmtTime(r.publishedAt) },
            { key: 's', content: r.active ? <Lozenge appearance="success">active</Lozenge> : <Lozenge appearance="removed">{r.revertedBy || 'inactive'}</Lozenge> },
            {
              key: 'x',
              content: r.active ? (
                <Button spacing="compact" appearance="subtle" onClick={() => op({ op: 'deactivate', id: r.id })} isDisabled={busy}>
                  Deactivate
                </Button>
              ) : null,
            },
          ],
        }))}
        rowsPerPage={10}
      />

      <Heading size="small">Shop a price (what customers see)</Heading>
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <Box>
          <Select options={itemOptions} value={itemOptions.find((o) => o.value === quote.item)} onChange={(o) => setQuote({ ...quote, item: o.value })} />
        </Box>
        <DatePicker value={quote.date} onChange={(v) => setQuote({ ...quote, date: v })} />
        <Button
          onClick={async () => setQuote({ ...quote, rows: await invoke('sandbox:quote', { item: quote.item, date: quote.date }) })}
          isDisabled={!quote.date}
        >
          Shop
        </Button>
      </Inline>
      {quote.rows ? (
        <Inline space="space.300">
          {quote.rows.map((q) => (
            <Card key={q.channel}>
              <Stack space="space.050">
                <Text size="small">{q.channel}</Text>
                <Heading size="medium">{q.error ? '—' : `${q.currency} ${q.price}`}</Heading>
                <Text size="small">{q.appliedRule ? `rule ${q.appliedRule}` : 'base rate'}{q.promos?.length ? ` · promos ${q.promos.join(', ')}` : ''}</Text>
              </Stack>
            </Card>
          ))}
        </Inline>
      ) : null}

      <Heading size="small">Activity</Heading>
      <Stack space="space.050">
        {(data.state.log || []).slice(0, 8).map((l, i) => (
          <Text key={i} size="small">
            {fmtTime(l.at)} · {l.event}
          </Text>
        ))}
      </Stack>
      {data.url ? (
        <Text size="small">
          HTTP API for agents: <Code>{data.url}</Code>
        </Text>
      ) : null}
    </Stack>
  );
}
