import React from 'react';
import { Lozenge, Inline, Text, Badge, DynamicTable, Box, xcss } from '@forge/react';

export const STATE_UI = {
  AWAITING_CHANGE: { label: 'Awaiting change', appearance: 'new' },
  LANDED: { label: 'Landed', appearance: 'success' },
  PARTIAL: { label: 'Partially landed', appearance: 'moved' },
  NOT_LANDED: { label: 'Not landed', appearance: 'removed' },
  DRIFTED: { label: 'Drifted', appearance: 'removed' },
  EXPIRED: { label: 'Window over', appearance: 'default' },
  CANCELLED: { label: 'Cancelled', appearance: 'default' },
};

export function StateLozenge({ state }) {
  const ui = STATE_UI[state] || { label: state || '—', appearance: 'default' };
  return (
    <Lozenge appearance={ui.appearance} isBold>
      {ui.label}
    </Lozenge>
  );
}

export function ChannelBadges({ perChannel }) {
  if (!perChannel) return null;
  return (
    <Inline space="space.150" alignBlock="center">
      {Object.entries(perChannel).map(([ch, v]) => (
        <Inline key={ch} space="space.050" alignBlock="center">
          <Text>{ch}</Text>
          <Badge appearance={v.total && v.ok === v.total ? 'added' : v.ok === 0 ? 'removed' : 'primary'}>{`${v.ok}/${v.total}`}</Badge>
        </Inline>
      ))}
    </Inline>
  );
}

export function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function fmtDuration(sec) {
  if (sec == null) return '—';
  if (sec < 90) return `${sec}s`;
  if (sec < 5400) return `${Math.round(sec / 60)} min`;
  return `${(sec / 3600).toFixed(1)} h`;
}

export function EvidenceTable({ ledger, onlyFailures = false }) {
  if (!ledger) return null;
  const rows = (onlyFailures ? ledger.rows.filter((r) => r.ok === false) : ledger.rows).map((r, i) => ({
    key: `r${i}`,
    cells: [
      { key: 'item', content: r.item },
      { key: 'date', content: r.date },
      { key: 'channel', content: r.channel },
      { key: 'kind', content: r.kind === 'guard' ? 'outside window' : 'in window' },
      { key: 'expected', content: r.expected ?? '—' },
      { key: 'observed', content: r.observed ?? '—' },
      {
        key: 'result',
        content:
          r.ok === null ? (
            <Lozenge>skipped</Lozenge>
          ) : r.ok ? (
            <Lozenge appearance="success">ok</Lozenge>
          ) : (
            <Lozenge appearance="removed">fail</Lozenge>
          ),
      },
      { key: 'note', content: r.note || (r.rule ? `rule ${r.rule}` : '') },
    ],
  }));
  return (
    <DynamicTable
      head={{
        cells: [
          { key: 'item', content: 'Item' },
          { key: 'date', content: 'Date' },
          { key: 'channel', content: 'Channel' },
          { key: 'kind', content: 'Sample' },
          { key: 'expected', content: 'Expected' },
          { key: 'observed', content: 'Live' },
          { key: 'result', content: 'Result' },
          { key: 'note', content: 'Diagnosis' },
        ],
      }}
      rows={rows}
      rowsPerPage={12}
      emptyView="No samples"
    />
  );
}

export const cardStyle = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

export function Card({ children }) {
  return <Box xcss={cardStyle}>{children}</Box>;
}
