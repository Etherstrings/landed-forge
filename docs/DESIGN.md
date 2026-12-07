# Landed — design (frozen 2026-12-07)

> Pricing changes are done when customers can see them, not when someone says so.

## Entry
- **Category:** Apps for Specialized Industries (travel & hospitality revenue / pricing operations).
- **Bonus prize (primary):** Best app with Atlassian MCP (`rovo:mcp`). Also ships `rovo:agent` + reusable `action`s, so it qualifies for Best Agents too; a submission wins at most one bonus.
- **Why this lane:** the 2026 gallery already has dozens of generic "ship gate / proof of done" apps for software teams. No travel or pricing-ops app was found in the 2026 sample or among past winners. Specialized Industries winners have historically been concrete operational domains (FleetOps, YardMaster).

## Problem (real, specific)
At online travel agencies (OTAs), hotel groups and airlines, revenue and pricing teams run a constant stream of rate changes: promos, markups, closures, channel-specific discounts. Requests arrive in Jira or JSM ("Sanya beach hotels -15% for Christmas week on app and web"). Someone, increasingly an AI agent, applies the change in the pricing admin tool and moves the ticket to Done.

The change often never reaches the customer-facing price:
- a channel cache or channel manager hasn't synced;
- a higher-priority rule overrides it;
- the date range is off by one;
- an overnight batch reverts it;
- a second open request collides with it.

The ticket says Done; the shopping price says otherwise. That costs margin or bookings, and nobody notices until a complaint or a revenue report. The author builds pricing agents at a large online travel platform: "the agent said it's applied, it wasn't live" is a lived failure mode.

## Product
A Forge app for Jira (works in Jira Software and JSM projects):

1. **Rate Change spec (issue panel).** Structured spec on the ticket: product (hotel/flight), scope identifiers (property codes / routes), channels (web, app, B2B), stay/travel date range, and expected effect (absolute price, % change vs baseline, promo code open/closed). The Rovo agent can draft it from the ticket text. Creating the spec **captures a baseline**: live prices sampled before the change, so "-15%" is verifiable.
2. **Live verification.** Samples a matrix of dates × channels × scope items from the configured **price source**, compares with tolerance, and writes an **evidence ledger** (every sample: expected, observed, source, timestamp). The verdict is LANDED, PARTIAL (e.g. app channel stale) or NOT LANDED, with a per-channel breakdown.
3. **Done enforcement.**
   - **Strict:** a `jira:workflowValidator` blocks the Done transition, with a message naming the failing samples.
   - **Zero-config fallback:** an issue-transition trigger re-verifies on Done, then reopens and comments if the change hasn't landed. Works on any project with no workflow edits, which matters for judges.
4. **Drift watch.** A scheduled trigger re-verifies active changes during their date range. It catches reverts and overrides after Done, flags the ticket and records *time-to-effect* and *time-to-drift*.
5. **Collision check.** Detects open or active changes whose scope, channel and dates overlap, at spec time and in the agent.
6. **Rate Desk (global page).** All active changes: verdicts, channel health, drift alerts, time-to-effect stats.
7. **Settings (admin page).** Price sources:
   - (a) the **built-in Sandbox booking engine**, so it works out of the box;
   - (b) any **HTTP JSON price endpoint**: URL template with `{item} {date} {channel}` placeholders, a JSON path to the price, and optional header auth. Tolerance and drift cadence are set here too.
8. **Sandbox booking engine.** A Forge web trigger that simulates a small travel company's pricing system and shopping API. It has base rates and a rule engine, and realistic faults judges can toggle: per-channel propagation delay, stale app cache, a rule-priority override, and an overnight revert. It makes the demo real and testable without any external system. It is clearly labelled as a sandbox; real deployments use (b).

## Agents
- **Rovo agent "Rate Desk Analyst":** drafts a spec from the ticket, runs verification, explains failures in plain words, checks collisions, answers "is the Sanya promo live on app right now?".
- **Actions (reusable tools):**
  - `get-rate-change`
  - `draft-rate-change` (write)
  - `verify-rate-change`
  - `check-collisions`
  - `shop-price` (ad-hoc live price check)
  - `list-active-changes`
- **`rovo:mcp`:** exposes the same actions at `https://mcp.atlassian.com/forge/<appId>`, so a pricing team's own agent (e.g. Claude Code) can apply a change, call `verify_rate_change` and only claim done when it returns LANDED.
- **`skills/landed/SKILL.md`:** open-source skill for third-party agents.

Principle: **LLMs propose, probes prove.** The verdict is deterministic code over observed prices; the LLM never decides whether a change landed.

## Tech
- Forge, `nodejs24.x` runtime, UI Kit (native look, charts).
- Forge KVS / custom entities for specs, baselines and ledgers.
- Egress: `permissions.external.fetch.backend: ['*']` for user-configured price endpoints (documented as valid; costs the Runs-on-Atlassian badge).
- Modules:
  - `jira:issuePanel`, `jira:globalPage`, `jira:adminPage`
  - `jira:workflowValidator`
  - `trigger` (issue updated)
  - `scheduledTrigger`
  - `webtrigger` (sandbox)
  - `rovo:agent`, `action` ×6, `rovo:mcp`
- No Forge LLM module: avoids the forced major-version consent and billing; the LLM work lives in Rovo and in external agents.

## Demo story (≤ 4:30)
1. **Problem.** A pricing request in Jira; the agent applied it and says done.
2. **Verify.** Landed shows web landed but app is stale (cache), so the Done transition is blocked with the exact failing samples.
3. **Fix.** Cache flushed, re-verify, LANDED, time-to-effect recorded.
4. **Drift.** The overnight batch reverts it; drift watch catches it and reopens the ticket.
5. **External agent.** Claude Code via MCP: drafts a spec, applies the change in the sandbox, verifies, gets PARTIAL, fixes, gets LANDED.
6. **Rate Desk overview, collision check, how to plug in a real price API.**

## Milestones
- 12/08: topic + architecture frozen; Forge site live.
- 12/14: MVP (spec, verify, gate, sandbox, agent, MCP) running on the dev site.
- 12/19: polish, video done.
- 12/21: submitted.
