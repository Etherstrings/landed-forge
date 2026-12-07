# Landed

**Price changes are done when customers can see them, not when someone says so.**

Landed is an [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app for Jira. Revenue and pricing teams at travel companies (online travel agencies, hotel groups, airlines), and their AI agents, use it to:
- declare the expected effect of a price change on a ticket;
- prove it on live customer-facing prices;
- refuse Done until it is true;
- catch changes that silently revert.

Built for Codegeist 2026, category *Apps for Specialized Industries*.

## Features
- **Declare → baseline → verify.** Item codes, channels, dates and an effect (percent, fixed price, promo code). The baseline is captured at declaration. Verification samples dates × channels × items, plus guard dates outside the window.
- **Deterministic verdicts with evidence**: LANDED / PARTIAL / NOT_LANDED, with a per-sample ledger and diagnoses (cache or sync, rule priority, date leak).
- **Done gate.** A zero-config trigger reopens tickets moved to Done while not live; the optional strict workflow validator blocks the transition.
- **Drift watch**: hourly re-verification, `landed-drift` label, auto-reopen.
- **Collision detection** across open changes.
- **Rate Desk**: a portfolio page with a "Done but not live" alarm.
- **Rovo agent "Rate Desk Analyst"** + 8 actions, all exposed through **`rovo:mcp`** for any MCP client, plus [`skills/landed/SKILL.md`](skills/landed/SKILL.md).
- **Price sources:** any JSON endpoint (URL template + JSON paths, secret headers), or the built-in **sandbox pricing system** with realistic failure modes and an HTTP API.
- **One-click demo**: six tickets in six real states, with dates relative to today.

## Layout
```
manifest.yml            Forge modules
src/engine/             pure logic: sandbox engine, verifier, collisions, state machine, HTTP adapter
src/service.js          shared operations (draft, verify, gate, drift, collisions)
src/actions.js          Rovo / MCP actions
src/triggers.js         Done gate trigger, workflow validator, drift watch
src/webtrigger.js       sandbox pricing system HTTP API
src/demo.js             demo seeder
src/frontend/           UI Kit: issue panel, glance, Rate Desk, sandbox console, settings
prompts/agent.md        Rovo agent instructions
skills/landed/SKILL.md  open skill for third-party agents
test/                   unit tests + full-stack integration tests (fake KVS + Jira)
docs/                   design, demo script, Devpost text, research
```

## Develop
```bash
npm install
npm test                      # 15 tests: engine + full Forge layer against fakes
forge login
scripts/deploy.sh             # register (first run), demo site, lint, deploy, install
scripts/deploy.sh production  # for the shareable installation link
```

## Connect an external agent (MCP)
1. Admin: **admin.atlassian.com → Apps → Sites → your site → Connected apps → Landed → Tools → Expose tools via external MCP endpoint**.
2. Add the server and authorise:
   ```bash
   claude mcp add --transport http landed https://mcp.atlassian.com/forge/<APP_ID>
   ```
   Then run `/mcp` to authorise.
3. Give the agent [`skills/landed/SKILL.md`](skills/landed/SKILL.md).

## License
MIT
