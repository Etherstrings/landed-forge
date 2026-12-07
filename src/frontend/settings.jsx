import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Stack,
  Inline,
  Text,
  Heading,
  Button,
  Spinner,
  Toggle,
  Label,
  Textfield,
  TextArea,
  Select,
  SectionMessage,
  DynamicTable,
  Code,
  CodeBlock,
  Box,
  Strong,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { Card } from './common.jsx';

const EMPTY = { name: '', urlTemplate: '', pricePath: 'price', promosPath: 'promos', headersJson: '' };

function Settings() {
  const [s, setS] = useState(null);
  const [sb, setSb] = useState(null);
  const [token, setToken] = useState(null);
  const [src, setSrc] = useState(EMPTY);
  const [msg, setMsg] = useState(null);
  const [test, setTest] = useState({ id: null, item: 'SYX-COVE', date: '', result: null });
  const [demo, setDemo] = useState({ projectKey: '', busy: false, result: null });

  const load = async () => {
    setS(await invoke('settings:load'));
    setSb(await invoke('sandbox:load'));
  };
  useEffect(() => {
    load();
  }, []);
  if (!s || !sb) return <Spinner label="Loading settings" />;

  const save = async (patch) => {
    const next = { ...s, ...patch };
    setS(next);
    const r = await invoke('settings:save', next);
    setMsg(r?.error ? r.error : 'Saved.');
  };

  const sourceOptions = [{ label: 'Sandbox booking engine', value: 'sandbox' }, ...s.sources.map((x) => ({ label: x.name, value: x.id }))];

  return (
    <Stack space="space.300">
      <Stack space="space.050">
        <Heading size="large">Landed settings</Heading>
        <Text>Where Landed reads live customer-facing prices, and how it enforces "Done means live".</Text>
      </Stack>
      {msg ? (
        <SectionMessage appearance="information">
          <Text>{msg}</Text>
        </SectionMessage>
      ) : null}

      <Card>
        <Stack space="space.150">
          <Heading size="small">Try it in 2 minutes: demo pricing tickets</Heading>
          <Text>
            Creates six realistic pricing-request tickets in a project you choose and plays them into real states using the sandbox pricing system:
            one landed, one stuck on the app channel cache, one blocked by a contracted rate, one that drifted after the overnight rate load, one
            colliding with another change, and one raw request for the Rate Desk Analyst agent to turn into a spec. Resets the sandbox first.
          </Text>
          <Inline space="space.100" alignBlock="end">
            <Box>
              <Label labelFor="dp">Project key</Label>
              <Textfield id="dp" value={demo.projectKey} placeholder="e.g. RM" onChange={(e) => setDemo({ ...demo, projectKey: e.target.value })} />
            </Box>
            <Button
              appearance="primary"
              isDisabled={demo.busy || !demo.projectKey}
              onClick={async () => {
                setDemo({ ...demo, busy: true, result: null });
                const r = await invoke('demo:seed', { projectKey: demo.projectKey });
                setDemo({ ...demo, busy: false, result: r });
                await load();
              }}
            >
              {demo.busy ? 'Creating tickets…' : 'Create demo tickets'}
            </Button>
          </Inline>
          {demo.result ? (
            <SectionMessage appearance={demo.result.ok ? 'success' : 'error'}>
              <Text>{demo.result.ok ? `${demo.result.note} Tickets: ${demo.result.created.join(', ')}` : demo.result.error}</Text>
            </SectionMessage>
          ) : null}
        </Stack>
      </Card>

      <Card>
        <Stack space="space.150">
          <Heading size="small">Behaviour</Heading>
          <Inline space="space.100" alignBlock="center">
            <Toggle id="ar" isChecked={s.autoReopen} onChange={() => save({ autoReopen: !s.autoReopen })} />
            <Label labelFor="ar">Done gate: if a ticket moves to Done but its price change is not live, move it back and comment with the evidence (works in every project, no workflow edit needed)</Label>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            <Toggle id="dw" isChecked={s.driftWatch} onChange={() => save({ driftWatch: !s.driftWatch })} />
            <Label labelFor="dw">Drift watch: re-verify landed changes every hour while their dates are open, and flag changes that stop being live</Label>
          </Inline>
          <Inline space="space.100" alignBlock="center">
            <Toggle id="cc" isChecked={s.commentOnChange} onChange={() => save({ commentOnChange: !s.commentOnChange })} />
            <Label labelFor="cc">Comment on the ticket whenever the landing state changes</Label>
          </Inline>
          <Box>
            <Label labelFor="ds">Default price source for new specs</Label>
            <Select id="ds" options={sourceOptions} value={sourceOptions.find((o) => o.value === s.defaultSource)} onChange={(o) => save({ defaultSource: o.value })} />
          </Box>
          <Text size="small">
            Strict mode: in a workflow, add the validator <Strong>Landed - price change must be live</Strong> to the transition into Done. It blocks the transition
            with the failing evidence instead of reopening afterwards.
          </Text>
        </Stack>
      </Card>

      <Card>
        <Stack space="space.150">
          <Heading size="small">Price sources</Heading>
          <Text>
            Connect any JSON endpoint that returns the price a customer would see, such as your shopping API, a rate-shopping service, or a
            channel manager. Use <Code>{'{item}'}</Code>, <Code>{'{date}'}</Code> and <Code>{'{channel}'}</Code> in the URL. Headers are stored as Forge secrets.
          </Text>
          {s.sources.length ? (
            <DynamicTable
              head={{ cells: [{ key: 'n', content: 'Name' }, { key: 'u', content: 'URL template' }, { key: 'p', content: 'Price path' }, { key: 'x', content: '' }] }}
              rows={s.sources.map((x) => ({
                key: x.id,
                cells: [
                  { key: 'n', content: x.name },
                  { key: 'u', content: x.urlTemplate },
                  { key: 'p', content: x.pricePath },
                  {
                    key: 'x',
                    content: (
                      <Inline space="space.050">
                        <Button spacing="compact" onClick={() => setTest({ ...test, id: x.id, result: null })}>
                          Test
                        </Button>
                        <Button
                          spacing="compact"
                          appearance="subtle"
                          onClick={async () => {
                            setS(await invoke('settings:deleteSource', { id: x.id }));
                          }}
                        >
                          Remove
                        </Button>
                      </Inline>
                    ),
                  },
                ],
              }))}
            />
          ) : null}
          {test.id ? (
            <Inline space="space.100" alignBlock="end" shouldWrap>
              <Textfield value={test.item} onChange={(e) => setTest({ ...test, item: e.target.value })} />
              <Textfield value={test.date} placeholder="YYYY-MM-DD" onChange={(e) => setTest({ ...test, date: e.target.value })} />
              <Button onClick={async () => setTest({ ...test, result: await invoke('settings:testSource', { id: test.id, item: test.item, date: test.date }) })}>Fetch</Button>
              {test.result ? <Code>{JSON.stringify(test.result.result)}</Code> : null}
            </Inline>
          ) : null}
          <Stack space="space.100">
            <Label labelFor="sn">Name</Label>
            <Textfield id="sn" value={src.name} onChange={(e) => setSrc({ ...src, name: e.target.value })} placeholder="Production shopping API" />
            <Label labelFor="su">URL template</Label>
            <Textfield id="su" value={src.urlTemplate} onChange={(e) => setSrc({ ...src, urlTemplate: e.target.value })} placeholder="https://api.example.com/shop?hotel={item}&checkin={date}&channel={channel}" />
            <Inline space="space.200">
              <Box>
                <Label labelFor="sp">Price JSON path</Label>
                <Textfield id="sp" value={src.pricePath} onChange={(e) => setSrc({ ...src, pricePath: e.target.value })} />
              </Box>
              <Box>
                <Label labelFor="spr">Promo codes JSON path (optional)</Label>
                <Textfield id="spr" value={src.promosPath} onChange={(e) => setSrc({ ...src, promosPath: e.target.value })} />
              </Box>
            </Inline>
            <Label labelFor="sh">Headers JSON (optional, stored as secret)</Label>
            <TextArea id="sh" value={src.headersJson} onChange={(e) => setSrc({ ...src, headersJson: e.target.value })} placeholder='{"Authorization":"Bearer …"}' />
            <Inline space="space.100">
              <Button
                appearance="primary"
                onClick={async () => {
                  const r = await invoke('settings:saveSource', src);
                  if (r.ok) {
                    setSrc(EMPTY);
                    await load();
                    setMsg(`Source "${r.source.name}" saved.`);
                  } else setMsg(r.error);
                }}
              >
                Add source
              </Button>
              {sb.url ? (
                <Button
                  appearance="subtle"
                  onClick={() => setSrc({ name: 'Sandbox via HTTP (adapter demo)', urlTemplate: `${sb.url}?op=shop&item={item}&date={date}&channel={channel}`, pricePath: 'price', promosPath: 'promos', headersJson: '' })}
                >
                  Prefill with the sandbox HTTP API
                </Button>
              ) : null}
            </Inline>
          </Stack>
        </Stack>
      </Card>

      <Card>
        <Stack space="space.150">
          <Heading size="small">Sandbox pricing system API (for agents)</Heading>
          <Text>
            External agents connected through Landed's MCP server act as the operator who applies a change. In the sandbox they do that through this
            API. Use the token in the <Code>x-landed-token</Code> header for write operations.
          </Text>
          <Code>{sb.url || 'web trigger URL unavailable'}</Code>
          {token ? <Code>{token}</Code> : <Button onClick={async () => setToken((await invoke('sandbox:token')).token)}>Reveal token</Button>}
          <CodeBlock
            language="bash"
            text={`curl -X POST "${sb.url || '<url>'}?op=apply" -H "x-landed-token: <token>" -H "content-type: application/json" \\
  -d '{"items":["SYX-COVE"],"channels":["web","app"],"dateFrom":"2026-12-24","dateTo":"2026-12-31","kind":"percent","value":-15,"ticket":"RM-1"}'`}
          />
          <Button appearance="danger" onClick={async () => { await invoke('sandbox:op', { op: 'reset' }); await load(); setMsg('Sandbox reset.'); }}>
            Reset sandbox
          </Button>
        </Stack>
      </Card>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Settings />
  </React.StrictMode>,
);
