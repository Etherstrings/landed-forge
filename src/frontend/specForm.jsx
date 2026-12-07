import React, { useState } from 'react';
import { Stack, Inline, Label, Select, DatePicker, Textfield, RadioGroup, Button, ErrorMessage, HelperMessage, Box, Text } from '@forge/react';

const CHANNELS = [
  { label: 'Web', value: 'web' },
  { label: 'App', value: 'app' },
  { label: 'B2B / agents', value: 'b2b' },
];

export function SpecForm({ catalog, sources, defaultSource, initial, busy, errors, onSubmit, onCancel }) {
  const init = initial || {};
  const [sourceId, setSourceId] = useState(init.sourceId || defaultSource || 'sandbox');
  const isSandbox = sourceId === 'sandbox';
  const [items, setItems] = useState(init.items || []);
  const [itemsText, setItemsText] = useState((init.items || []).join(', '));
  const [channels, setChannels] = useState(init.channels || ['web', 'app']);
  const [dateFrom, setDateFrom] = useState(init.dateFrom || '');
  const [dateTo, setDateTo] = useState(init.dateTo || '');
  const [effectType, setEffectType] = useState(init.effectType || 'percent');
  const [effectValue, setEffectValue] = useState(init.effectValue != null ? String(init.effectValue) : '');
  const [promoCode, setPromoCode] = useState(init.promoCode || '');

  const itemOptions = catalog.map((c) => ({ label: `${c.code} · ${c.name}`, value: c.code }));
  const submit = () =>
    onSubmit({
      sourceId,
      items: isSandbox ? items : itemsText,
      channels,
      dateFrom,
      dateTo,
      effectType,
      effectValue: effectType === 'promo' ? null : Number(effectValue),
      promoCode,
      product: isSandbox && items.length && catalog.find((c) => c.code === items[0])?.type === 'flight' ? 'flight' : 'hotel',
    });

  return (
    <Stack space="space.150">
      <Box>
        <Label labelFor="src">Price source</Label>
        <Select
          id="src"
          options={sources.map((s) => ({ label: s.name, value: s.id }))}
          value={{ label: sources.find((s) => s.id === sourceId)?.name || sourceId, value: sourceId }}
          onChange={(o) => setSourceId(o.value)}
        />
      </Box>
      <Box>
        <Label labelFor="items">Hotels / routes</Label>
        {isSandbox ? (
          <Select
            id="items"
            isMulti
            options={itemOptions}
            value={itemOptions.filter((o) => items.includes(o.value))}
            onChange={(opts) => setItems((opts || []).map((o) => o.value))}
            placeholder="Pick properties or routes"
          />
        ) : (
          <Textfield id="items" value={itemsText} onChange={(e) => setItemsText(e.target.value)} placeholder="Property codes or routes, comma-separated" />
        )}
      </Box>
      <Box>
        <Label labelFor="ch">Channels</Label>
        <Select
          id="ch"
          isMulti
          options={CHANNELS}
          value={CHANNELS.filter((o) => channels.includes(o.value))}
          onChange={(opts) => setChannels((opts || []).map((o) => o.value))}
        />
      </Box>
      <Inline space="space.200">
        <Box>
          <Label labelFor="from">First stay / travel date</Label>
          <DatePicker id="from" value={dateFrom} onChange={setDateFrom} />
        </Box>
        <Box>
          <Label labelFor="to">Last stay / travel date</Label>
          <DatePicker id="to" value={dateTo} onChange={setDateTo} />
        </Box>
      </Inline>
      <Box>
        <Label labelFor="eff">Expected effect</Label>
        <RadioGroup
          name="eff"
          value={effectType}
          onChange={(e) => setEffectType(e.target.value)}
          options={[
            { label: 'Percent change vs. current price', value: 'percent' },
            { label: 'Fixed price', value: 'absolute' },
            { label: 'Promo code offered', value: 'promo' },
          ]}
        />
      </Box>
      {effectType === 'promo' ? (
        <Box>
          <Label labelFor="code">Promo code</Label>
          <Textfield id="code" value={promoCode} onChange={(e) => setPromoCode(e.target.value)} placeholder="XMAS15" />
        </Box>
      ) : (
        <Box>
          <Label labelFor="val">{effectType === 'percent' ? 'Change in %' : 'Target price'}</Label>
          <Textfield id="val" type="number" value={effectValue} onChange={(e) => setEffectValue(e.target.value)} placeholder={effectType === 'percent' ? '-15' : '149'} />
          <HelperMessage>
            {effectType === 'percent' ? 'Negative for a discount. Checked against the baseline captured now.' : 'Every sampled price in the window must equal this.'}
          </HelperMessage>
        </Box>
      )}
      {errors?.length ? (
        <Stack space="space.050">
          {errors.map((e) => (
            <ErrorMessage key={e}>{e}</ErrorMessage>
          ))}
        </Stack>
      ) : null}
      <Text size="small">Declare the spec before the change is applied. Landed captures today's live prices as the baseline.</Text>
      <Inline space="space.100">
        <Button appearance="primary" onClick={submit} isDisabled={busy}>
          {busy ? 'Capturing baseline…' : 'Declare & capture baseline'}
        </Button>
        {onCancel ? (
          <Button appearance="subtle" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </Inline>
    </Stack>
  );
}
