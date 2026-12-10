# Devpost submission — Landed

**Project name:** Landed: price changes are done when customers can see them
**Tagline (≤ 200 chars):** Travel pricing teams and their AI agents declare what customers should see; Landed proves it on live prices, refuses Done until it's true, and catches changes that silently revert.
**Category:** Apps for Specialized Industries
**Bonus prize:** Best app with Atlassian MCP (also ships a Rovo agent + reusable actions)
**Built with:** atlassian-forge, jira, jira-service-management, rovo, rovo-agents, rovo-mcp, forge-ui-kit, forge-kvs, javascript, node.js
**Try it out:** installation link (from Distribution → Sharing) · GitHub repo · YouTube video

---

## Inspiration
I build pricing agents for a large online travel platform. The most expensive bugs in travel pricing aren't crashes. They are price changes that never reach customers:
- a channel cache that didn't refresh;
- a contracted rate that quietly outranks a new promo;
- a date range off by one;
- an overnight rate load that overwrites today's manual change.

The pricing admin says "saved". The ticket says Done. The customer sees the old price.

The lesson I keep relearning, with humans and now with AI agents, is that "I applied it" is not evidence. As more pricing work is done by agents, the cost of trusting a claim instead of checking the result goes up. I wanted Jira itself to refuse "done" until the customer-facing price proves it.

## What it does
Landed is a Forge app for Jira (also works in Jira Service Management request projects) for revenue and pricing operations teams at online travel agencies, hotel groups and airlines.

1. **Declare.** Every pricing ticket declares the expected effect on what customers see: hotels or routes, sales channels (web, app, B2B), stay or travel dates, and the effect (a percent change, a fixed price, or a promo code that must be offered). The Rovo agent can draft this from the ticket text. At that moment Landed captures **baseline live prices**, so a relative change like "−15%" is checkable later.
2. **Prove.** Verification shops real customer-facing prices across a matrix of dates × channels × items. It also checks **guard dates just outside the window**, to catch changes that leak into the wrong dates. The verdict (LANDED / PARTIAL / NOT LANDED) is **deterministic code over observed prices, never an LLM opinion**. Every run stores an evidence ledger: expected vs. live price for every sample, a per-channel score, and a diagnosis: "still at the old price, so cache or sync", "served by rule R-CONTRACT-1, so a higher-priority rule wins", or "changed outside the requested window".
3. **Done means live.**
   - **Zero-config gate:** if a ticket with a declared change moves to Done while the change isn't live, Landed re-verifies, moves it back and comments with the evidence. It works in every project with no workflow edits.
   - **Strict mode:** a Forge workflow validator refuses the transition outright, with the failing samples in the error message.
4. **Keep it live.** An hourly drift watch re-verifies landed changes while their dates are open. When a change stops being live (overnight batch, expired rule, someone else's override), the ticket is labelled `landed-drift`, commented and reopened.
5. **Collisions.** Landed warns when two open changes touch the same items, channels and dates, because only one rule can win.
6. **Rate Desk.** A portfolio page shows every change by landing state, applied → verified-live time, and a red banner for the worst case: *Done in Jira, not live for customers*.
7. **Agents get the same proof.**
   - **Rate Desk Analyst** (a `rovo:agent`) turns requests into specs, verifies, explains failures and checks collisions.
   - The same eight actions are exposed through **`rovo:mcp`**, so any MCP client (Claude Code, Claude Desktop, other agents) can declare, verify and only then claim done.
   - An open **SKILL.md** teaches third-party agents the protocol: declare, then change, then prove.
8. **Bring your own pricing system.** Connect any JSON shopping or pricing endpoint with a URL template (`{item}`, `{date}`, `{channel}`) and JSON paths; headers are stored as Forge secrets. For trying it out, Landed ships a **sandbox pricing system** (labelled as such), a deterministic booking engine with the real failure modes: per-channel propagation delay, a stuck channel cache, a contracted rate with higher priority, and an overnight rate load. It has a web console and an HTTP API that agents can act on.

## How we built it
- **Forge, Node.js 24, UI Kit.** Issue panel, issue context glance, global page (Rate Desk + sandbox console), admin page.
- **Rovo:** `rovo:agent` + 8 `action` modules (GET for reads and verification; CREATE/UPDATE for spec and applied markers), all exposed as tools via **`rovo:mcp`**.
  - Actions run `asUser()` and check that the caller can see the issue before returning anything, so MCP callers get exactly their own Jira permissions.
- **Jira:** `jira:workflowValidator` (strict gate), `trigger` on `avi:jira:updated:issue` (zero-config gate), `scheduledTrigger` (hourly drift watch), REST for comments, labels and transitions.
- **Forge KVS** for specs, baselines and evidence ledgers. Forge secrets for price-source headers and the sandbox token.
- **`webtrigger`** for the sandbox pricing system's HTTP API (token-protected writes).
- The verification engine is pure JavaScript with unit tests. The whole Forge layer (service, resolvers, actions, triggers, web trigger, demo seeder) runs in an **integration test suite against in-memory fakes of KVS and Jira**: 15 tests, run before every deploy.
- No Forge LLM module: all language work happens in Rovo or in the user's own agent. The app's job is to be the deterministic source of truth those agents must defer to.

## Challenges we ran into
- **Relative changes need a baseline.** "−15%" means nothing without the price before. Landed captures it at declaration time and keeps sampling those dates days later, so a percent change stays verifiable.
- **Agents and confirmation.** Verification is modelled as a GET action (it observes prices) so agents can call it freely. Declaring a spec is a CREATE, so Rovo asks the user to confirm.
- **Judge-proof demo.** Every demo date is relative to today, and one click on the settings page creates six tickets played into six different real states through the sandbox. Judges see the whole story on their own site in two minutes.
- **Permissions for MCP.** Actions invoked via MCP run as the calling user; we never fall back to app permissions for reads.

## Accomplishments that we're proud of
- An enforcement loop, not a chatbot: Jira will not keep a pricing ticket Done unless customers can see the price.
- The same proof for humans, the Rovo agent and external MCP agents.
- Diagnoses that point to the real-world cause (cache, rule priority, date leak, revert), learned from real pricing operations.

## What we learned
"Done" is a claim; a price is a fact. Putting the fact next to the claim, in the tool where the claim is made, changes behaviour for people and agents alike.

## What's next for Landed
- Adapters for common channel managers and rate-shopping APIs, and per-market currency and tax rules.
- Sampling strategies by risk (weekend and peak dates first).
- Teamwork Graph: link changes to the deployments of pricing-config repos.
- Marketplace listing.

---

## Installation & testing instructions (for judges)
1. Open the **installation link**, choose your site and install on **Jira**. You need site admin rights.
2. Jira → **Apps → Manage apps → Landed settings** → **Try it in 2 minutes**. Enter a project key you can create issues in (any project), then click **Create demo tickets**. This creates six pricing tickets.
3. Jira → **Apps → Landed · Rate Desk**: see all six changes by state. The **Sandbox pricing system** tab is the simulated pricing admin.
4. Open the ticket "Sanya beach hotels: −15%…" and the **Landed · price change** panel: evidence shows app 0/N. Try moving the ticket to **Done**; within a few seconds it moves back with an evidence comment (refresh the issue). In the Sandbox tab click **Flush cache** on *app*, then **Verify on live prices**: LANDED, and Done now sticks.
5. **Strict mode (optional):** company-managed project workflow → transition to Done → add the validator **"Landed - price change must be live"**.
6. **Rovo agent:** open the ticket "January promo: code SNOW26…", open Rovo chat, pick **Rate Desk Analyst**, and ask "Draft a rate-change spec from this ticket".
7. **MCP (optional):**
   - An admin enables external tools: **admin.atlassian.com → Apps → Sites → your site → Connected apps → Landed → Tools → Expose tools via external MCP endpoint**.
   - In Claude Code: `claude mcp add --transport http landed https://mcp.atlassian.com/forge/<APP_ID>`, then run `/mcp` to authorise.
   - The skill file is `skills/landed/SKILL.md` in the repo. The sandbox API URL and token are on the Landed settings page.
8. **Drift:** Sandbox tab → **Run nightly batch**, then Rate Desk → **Run drift watch now**. Landed changes become DRIFTED, get labelled, and Done tickets reopen.

## Screenshots to capture (in order)
1. REV-3 issue view: Landed panel showing **Partially landed**, per-channel badges (web 8/8, app 0/8), failures-only evidence table.
2. REV-3 activity: the "moved back to Backlog" comment with evidence.
3. Workflow editor: the Landed validator on the Done transition, plus the blocked-transition error dialog.
4. Sandbox pricing system tab: channel cards (app "cache stuck"), rules table including R-CONTRACT-1.
5. REV-3 after the flush: **Landed**, applied → verified live time.
6. REV-4: evidence rows showing "served by rule R-CONTRACT-1".
7. REV-1: **Drifted** banner + `landed-drift` label.
8. Rovo chat: Rate Desk Analyst drafting the SNOW26 spec as a table.
9. Claude Code terminal: MCP tool calls ending in LANDED.
10. Rate Desk: red "Done but not live" banner, stat tiles, chart, table.
11. Settings: price source form + demo-ticket card.
12. Issue context glance in the right sidebar ("Price change live?").
