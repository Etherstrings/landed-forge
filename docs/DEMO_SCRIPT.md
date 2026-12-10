# Landed — demo story, video storyboard, narration

Final cut: `video/landed-demo.mp4` (3:49), recorded narration in `video/narration.json`. Original plan: target length **4:30** (hard limit under 5:00). Narration about 600 words at a calm 140 wpm. Recorded on the real Forge demo site, after **Landed settings → Create demo tickets** (project key `REV`). Ticket keys below assume an empty project; adjust if they differ.

## The three-minute story a judge should get

1. Pricing teams at travel companies run hundreds of rate changes, increasingly applied by AI agents. "Applied" is not the same as "live".
2. Landed makes the ticket declare what customers should see, captures a baseline, and **proves** the change on live customer-facing prices.
3. If it isn't live, Done is refused and the evidence says exactly which channel, dates and rule are wrong.
4. It keeps watching. When an overnight load silently reverts a change, the ticket comes back.
5. Agents get the same proof. Rovo inside Jira, and any MCP agent outside it, can only say "done" when Landed says LANDED.

## Demo tickets (created by the seeder)

| Key | Ticket | State after seeding | Shows |
|---|---|---|---|
| REV-1 | Kyoto ryokan +8% surcharge (web) | DRIFTED | landed, then the nightly rate load reverted it; label + comment |
| REV-2 | PEK→SYX fixed 189, all channels | LANDED | clean landing, applied → verified live time |
| REV-3 | Sanya hotels −15% (web + app) | PARTIAL | hero: agent said "Done", app cache stuck |
| REV-4 | Reef Villas −10% (web) | NOT_LANDED | a contracted rate (R-CONTRACT-1) outranks the promo |
| REV-5 | App flash sale Coral Cove 139 | AWAITING_CHANGE | collides with REV-3 |
| REV-6 | Promo SNOW26 on CAN→DPS | no spec | raw request for the Rovo agent / Claude Code |

## Storyboard and narration

### 0:00–0:20 · Hook
**Screen:** REV-3 in Jira. Scroll to the comment: *Pricing agent update: "Applied in the rate admin, rule published. Done."*

> This ticket says a 15% holiday discount on two Sanya hotels is done. The pricing agent applied it, and the rate admin said "saved". But is it live? Can a customer opening our app right now actually see the lower price?

### 0:20–0:45 · Problem and audience
**Screen:** slow pan over the Rate Desk list, then REV-3's description.

> I build pricing agents at a large online travel platform. The most expensive bug in our world isn't a crash. It's a price change that never reached customers: a channel cache that didn't refresh, a contracted rate that silently outranks your promo, dates off by one, or an overnight batch that overwrites today's change. The ticket says done; the shop says otherwise. Landed fixes that inside Jira.

### 0:45–1:30 · Declare, then prove
**Screen:** Landed panel on REV-3: declared change, baseline captured, per-channel badges. Click **Verify on live prices**; the result turns **Partially landed**. Show the evidence table filtered to failures: app rows, "still at the old price".

> Every pricing ticket declares what customers should see: which hotels, which channels, which dates, and the effect, here minus fifteen percent. When the spec is declared, Landed captures the live prices as a baseline. Then verification shops real customer-facing prices across dates and channels, plus guard dates just outside the window to catch leaks. The verdict is deterministic code, not an AI opinion. Web: eight of eight. App: zero of eight, still at the old price. That's a stuck channel cache.

### 1:30–1:55 · Done means live
**Screen:** drag REV-3 to Done on the board. A few seconds later it is back in progress, with the Landed comment showing the evidence. Cut to the workflow editor with the validator "Landed - price change must be live" (strict mode).

> So what happens when someone moves it to Done anyway? Landed re-verifies on the spot, moves the ticket back and leaves the evidence as a comment. That works in any project with zero setup. Teams that want it strict can add Landed's workflow validator, and the transition is simply refused.

### 1:55–2:20 · Fix and land
**Screen:** Rate Desk → Sandbox pricing system tab: the app channel shows **cache stuck**. Click **Flush cache**. Back to REV-3, **Verify**, **Landed**, then the applied → verified live time. Move to Done; it stays.

> The fix happens where it should: in the pricing system. For the demo, Landed ships a sandbox pricing system with realistic failure modes. Flush the app cache, verify again: landed on every sampled price. Now Done sticks.

### 2:20–2:45 · Diagnosis and drift
**Screen:** REV-4 panel: failing rows show the price served by rule **R-CONTRACT-1**. Then REV-1: **Drifted** banner, the `landed-drift` label, the comment.

> Landed also tells you why. On this villa, the discount is being beaten by a contracted tour-operator rate, so you know whose rule to talk to. And it keeps watching: every hour it re-checks landed changes while their dates are open. Last night's rate load reverted this Kyoto surcharge. Landed caught the drift and reopened the ticket.

### 2:45–3:25 · Rovo agent
**Screen:** REV-6 → open Rovo chat → agent **Rate Desk Analyst** → starter "Draft a rate-change spec from this ticket". The agent replies with a table (CAN-DPS, web+app, dates, promo SNOW26). Confirm. Then ask "Does it collide with anything, and is it live?", which gets AWAITING_CHANGE.

> Inside Jira, the Rate Desk Analyst agent turns a marketing request into a spec, mapping "Guangzhou to Bali" to the route code, reading the dates and the promo code. I confirm, and it declares the spec and captures the baseline. Ask whether it's live, and it doesn't guess. It calls the same verification and reports the verdict.

### 3:25–4:10 · Any agent, through MCP
**Screen:** terminal running Claude Code with Landed added as an MCP server (`claude mcp add --transport http landed https://mcp.atlassian.com/forge/<appId>`), `/mcp` already authorised. Prompt: *"REV-6: publish the SNOW26 promo in the sandbox pricing system and tell me when customers can use it."* Show the tool calls: `get-rate-change` → `check-collisions` → curl apply → `mark-rate-change-applied` → `verify-rate-change` → PARTIAL (app still propagating) → wait → verify → LANDED → the final answer.

> And this is the part I care about most. Pricing work is moving to AI agents, so Landed exposes its tools through the Atlassian MCP server, with an open skill file. Here Claude Code applies the promo, and Landed says: web yes, app not yet. The agent is not allowed to claim done, so it waits, verifies again, and only then reports that customers can use the code. The agent claims; Landed proves.

### 4:10–4:35 · Portfolio and close
**Screen:** Rate Desk: the red banner "tickets Done in Jira but not live for customers", stat tiles, chart. Then the settings page "Price sources" form with the URL template.

> The Rate Desk shows every change by landing state, including the worst kind: done in Jira, not live for customers. Connecting a real pricing API is one form: a URL template and a JSON path. Landed. A price change is done when customers can see it.

## Recording checklist
- 1920×1080 browser, 110% zoom, light theme, a clean Jira sidebar, no personal data on screen.
- Seed demo data right before recording (dates are relative to today).
- For the 1:30 scene, keep **Done gate** on in settings.
- For the MCP scene, pre-authorise `/mcp` and keep the sandbox token in an env var so it never appears on screen.
- Voice-over: an English TTS voice (no copyrighted music). Cut dead time while functions run.
