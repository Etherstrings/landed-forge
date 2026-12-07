---
name: landed
description: Use when an agent changes travel prices (hotel rates, airfares, promo codes) for a Jira ticket. Declare the expected effect with Landed before changing prices, then verify the change on live customer-facing prices, and only report it done when Landed returns LANDED.
---

# Landed: price changes are done when customers can see them

Landed is a Forge app for Jira. Its tools are available through the Atlassian MCP server at `https://mcp.atlassian.com/forge/<landed-app-id>`.

## When to use
- You are asked to apply, or have applied, a price change: a percentage change, a fixed price, or a promo code, on hotels or routes, for given dates and channels.
- You are about to tell someone a pricing ticket is done.
- Someone asks "is the promo live?".

## Protocol (always in this order)
1. `get-rate-change {issueKey}`: read the ticket and any existing spec.
2. If there is no spec, call `draft-rate-change` with:
   - item codes (`sandbox-catalog` lists the sandbox codes);
   - channels: `web`, `app`, `b2b`;
   - `dateFrom` and `dateTo`, inclusive, as `YYYY-MM-DD`;
   - `effectType`: `percent`, `absolute` or `promo`;
   - `effectValue` or `promoCode`.

   Call it **before** changing any price: it captures the baseline that relative changes are checked against.
3. `check-collisions {issueKey}`: stop and ask a human if another open change conflicts.
4. Apply the change in the pricing system. Then call `mark-rate-change-applied {issueKey}` so time-to-effect is measured.
5. `verify-rate-change {issueKey}`:
   - `LANDED` with `doneAllowed: true`: you may report done. Quote the per-channel counts.
   - `PARTIAL` / `NOT_LANDED`: do **not** report done. Read `failingSamples[].why`:
     - "still at the old price": a cache or sync delay on that channel. Flush or wait, then verify again.
     - A different price `servedByRule`: a higher-priority rule wins. Raise your rule's priority or ask the owner of the other rule.
     - "changed outside the requested window": your rule's date range is too wide. Fix the dates.
6. Never claim a change is live from your own reasoning or from the pricing admin's "saved" message. Only Landed's verdict counts.

## Sandbox
The app ships a sandbox pricing system so you can practise this loop. Its HTTP API URL and token are on the Landed settings page:
- `POST ?op=apply` with header `x-landed-token`, body `{items, channels, dateFrom, dateTo, kind: percent|absolute|promo, value|code, priority?, ticket?}`.
- `POST ?op=flush {channel}`
- `GET ?op=shop&item=&date=&channel=`
