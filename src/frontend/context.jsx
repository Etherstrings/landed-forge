import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Text, Spinner, Inline } from '@forge/react';
import { invoke } from '@forge/bridge';
import { StateLozenge } from './common.jsx';

function Glance() {
  const [s, setS] = useState(undefined);
  useEffect(() => {
    invoke('context:status').then(setS);
  }, []);
  if (s === undefined) return <Spinner size="small" />;
  if (!s) return <Text size="small">No price change declared. Open the Landed panel to declare one.</Text>;
  return (
    <Stack space="space.075">
      <Inline space="space.100" alignBlock="center">
        <StateLozenge state={s.state} />
      </Inline>
      {s.summary ? <Text size="small">{s.summary}</Text> : <Text size="small">Baseline captured, waiting for the change to appear on live prices.</Text>}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Glance />
  </React.StrictMode>,
);
