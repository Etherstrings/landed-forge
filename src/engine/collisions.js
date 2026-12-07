// Detect rate changes that touch the same items, channels and dates.
import { rangesOverlap } from './dates.js';

const INACTIVE = new Set(['CANCELLED']);

export function findCollisions(target, others) {
  const out = [];
  for (const o of others) {
    if (o.issueKey === target.issueKey || INACTIVE.has(o.state)) continue;
    const a = target.spec;
    const b = o.spec;
    if (!rangesOverlap(a.dateFrom, a.dateTo, b.dateFrom, b.dateTo)) continue;
    const items = a.items.filter((i) => b.items.includes(i));
    const channels = a.channels.filter((c) => b.channels.includes(c));
    if (!items.length || !channels.length) continue;
    const from = a.dateFrom > b.dateFrom ? a.dateFrom : b.dateFrom;
    const to = a.dateTo < b.dateTo ? a.dateTo : b.dateTo;
    const bothPrice = a.effectType !== 'promo' && b.effectType !== 'promo';
    out.push({
      issueKey: o.issueKey,
      items,
      channels,
      dateFrom: from,
      dateTo: to,
      severity: bothPrice ? 'conflict' : 'overlap',
      explanation: bothPrice
        ? `Both change the price of ${items.join(', ')} on ${channels.join('/')} for ${from} → ${to}; only one rule can win, so one of the two tickets cannot be verified as landed.`
        : `Overlaps on ${items.join(', ')} (${channels.join('/')}) for ${from} → ${to}; check that the promo and price change are meant to stack.`,
    });
  }
  return out;
}
