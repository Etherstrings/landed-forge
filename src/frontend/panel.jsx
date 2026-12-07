import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Text, Heading, Button, SectionMessage, Spinner, Strong, Box, Lozenge, List, ListItem } from '@forge/react';
import { invoke } from '@forge/bridge';
import { SpecForm } from './specForm.jsx';
import { StateLozenge, ChannelBadges, EvidenceTable, fmtTime, fmtDuration, Card } from './common.jsx';

function App() {
  const [data, setData] = useState(null);
  const [mode, setMode] = useState('view');
  const [busy, setBusy] = useState(null);
  const [errors, setErrors] = useState([]);
  const [showAll, setShowAll] = useState(false);

  const load = async () => {
    const d = await invoke('panel:load');
    setData(d);
    if (!d.change) setMode('edit');
  };
  useEffect(() => {
    load();
  }, []);

  if (!data) return <Spinner label="Loading Landed" />;
  const { change, ledger, catalog, sources, defaultSource } = data;

  const run = async (name, key, payload) => {
    setBusy(key);
    setErrors([]);
    try {
      const r = await invoke(name, payload);
      if (r && r.ok === false) setErrors(r.errors || [r.error || 'Failed']);
      else if (name === 'panel:draft') setMode('view');
      await load();
    } finally {
      setBusy(null);
    }
  };

  if (mode === 'edit' || !change) {
    return (
      <Stack space="space.200">
        {!change ? (
          <SectionMessage appearance="information" title="Declare the expected price change">
            <Text>
              Say what customers should see: which hotels or routes, which channels, which dates, and the effect. Landed captures live prices now as the
              baseline, then proves the change on real customer-facing prices before this ticket can be Done.
            </Text>
          </SectionMessage>
        ) : null}
        <SpecForm
          catalog={catalog}
          sources={sources}
          defaultSource={defaultSource}
          initial={change?.spec}
          busy={busy === 'draft'}
          errors={errors}
          onSubmit={(input) => run('panel:draft', 'draft', { input })}
          onCancel={change ? () => setMode('view') : null}
        />
      </Stack>
    );
  }

  const collisions = change.collisions || [];
  const failing = ledger ? ledger.rows.filter((r) => r.ok === false).length : 0;

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <StateLozenge state={change.state} />
          <Text>
            <Strong>{change.description}</Strong>
          </Text>
        </Inline>
      </Inline>

      {change.state === 'DRIFTED' ? (
        <SectionMessage appearance="error" title="This change was live and has stopped being live">
          <Text>{change.lastSummary}</Text>
        </SectionMessage>
      ) : change.lastSummary ? (
        <SectionMessage appearance={change.state === 'LANDED' ? 'success' : change.state === 'AWAITING_CHANGE' ? 'information' : 'warning'}>
          <Text>{change.lastSummary}</Text>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="information" title="Baseline captured">
          <Text>
            {Object.keys(change.baseline?.prices || {}).length} live prices recorded at {fmtTime(change.baseline?.capturedAt)}. Apply the change in the
            pricing system, then verify.
          </Text>
        </SectionMessage>
      )}

      <Card>
        <Stack space="space.100">
          <Inline space="space.300" shouldWrap>
            <Stack space="space.050">
              <Text size="small">Per channel</Text>
              {change.perChannel ? <ChannelBadges perChannel={change.perChannel} /> : <Text>—</Text>}
            </Stack>
            <Stack space="space.050">
              <Text size="small">Last verified</Text>
              <Text>{fmtTime(change.lastVerifiedAt)}</Text>
            </Stack>
            <Stack space="space.050">
              <Text size="small">Applied</Text>
              <Text>{fmtTime(change.appliedAt)}</Text>
            </Stack>
            <Stack space="space.050">
              <Text size="small">Applied → verified live</Text>
              <Text>{fmtDuration(change.timeToEffectSec)}</Text>
            </Stack>
            <Stack space="space.050">
              <Text size="small">Source</Text>
              <Text>{change.sourceLabel}</Text>
            </Stack>
          </Inline>
        </Stack>
      </Card>

      {collisions.length ? (
        <SectionMessage appearance="warning" title={`Collides with ${collisions.length} other price change${collisions.length > 1 ? 's' : ''}`}>
          <List type="unordered">
            {collisions.map((c) => (
              <ListItem key={c.issueKey}>
                <Text>
                  <Strong>{c.issueKey}</Strong> {c.explanation}
                </Text>
              </ListItem>
            ))}
          </List>
        </SectionMessage>
      ) : null}

      {errors.length ? (
        <SectionMessage appearance="error">
          {errors.map((e) => (
            <Text key={e}>{e}</Text>
          ))}
        </SectionMessage>
      ) : null}

      <Inline space="space.100" shouldWrap>
        <Button appearance="primary" onClick={() => run('panel:verify', 'verify')} isDisabled={!!busy}>
          {busy === 'verify' ? 'Shopping live prices…' : 'Verify on live prices'}
        </Button>
        {!change.appliedAt ? (
          <Button onClick={() => run('panel:applied', 'applied')} isDisabled={!!busy}>
            Mark applied
          </Button>
        ) : null}
        <Button onClick={() => run('panel:collisions', 'col')} isDisabled={!!busy}>
          Check collisions
        </Button>
        <Button appearance="subtle" onClick={() => setMode('edit')} isDisabled={!!busy}>
          Edit spec
        </Button>
        {change.state !== 'CANCELLED' ? (
          <Button appearance="subtle" onClick={() => run('panel:cancel', 'cancel')} isDisabled={!!busy}>
            Cancel change
          </Button>
        ) : null}
      </Inline>

      {ledger ? (
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center">
            <Heading size="xsmall">
              Evidence · {ledger.counts.checked} live prices · {fmtTime(ledger.at)} · {ledger.trigger}
            </Heading>
            {failing ? (
              <Button appearance="subtle" onClick={() => setShowAll(!showAll)}>
                {showAll ? `Show ${failing} failures only` : 'Show all samples'}
              </Button>
            ) : null}
          </Inline>
          <EvidenceTable ledger={ledger} onlyFailures={failing > 0 && !showAll} />
        </Stack>
      ) : null}

      <Stack space="space.050">
        <Heading size="xxsmall">History</Heading>
        {(change.history || []).slice(0, 6).map((h, i) => (
          <Inline key={i} space="space.100" alignBlock="center">
            <Text size="small">{fmtTime(h.at)}</Text>
            {h.verdict ? <Lozenge>{h.verdict.replace('_', ' ')}</Lozenge> : <Lozenge appearance="new">{h.event}</Lozenge>}
            <Text size="small">{h.trigger ? `[${h.trigger}] ` : ''}{h.text}</Text>
          </Inline>
        ))}
      </Stack>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
