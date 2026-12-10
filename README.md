# Landed

**Price changes are done when customers can see them, not when someone says so.**

Landed is an [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app for Jira. Revenue and pricing teams at travel companies (online travel agencies, hotel groups, airlines), and their AI agents, use it to:
- declare the expected effect of a price change on a ticket;
- prove it on live customer-facing prices;
- refuse Done until it is true;
- catch changes that silently revert.

Built for Codegeist 2026, category *Apps for Specialized Industries*.

## Try it
- **Install on your Jira site** (site admin): [installation link](https://developer.atlassian.com/console/install/e66ffdae-e6c8-4c71-b88b-24cc945da3a9?signature=AYABeHakG%2F7ILYPNiZ6vetyZs1MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBWNmez5L8U8rmL7w86p5TTgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDEniqH5vstcbzfySqwIBEIA7Vm1eCBAXo34zwuvKEBWHytJwUzTjcAdag17mRATdlgJ%2BCHCEJWCgWoQeTTocU6dIp322bTDNTBR%2F%2FIsAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH0XMVuj%2FC9QNGmmol%2FXGJ%2FAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM3OFc668RSeIh9FdmAgEQgDtP3wAbKf%2FrvxLAJlMQ7Dnawz9GFGviPd6Sqx6%2BJLXSbxUUx9iagaIBH2T7yifthTdZS%2FTsAv6BTN7ByAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAXh802PEvKPfzbwf1dq%2BycgAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAw7LzOwluuwV%2BEvPEMCARCAOxNrnANYjS%2Bvnl39PLy1zYS8lvs8%2FTbX6nT8KamVl0VGjagXcaY1jKh8%2FSoY6n32cBNWMHJ9K3dflUyUAgAAAAAMAAAQAAAAAAAAAAAAAAAAABLht0XIeXhb69EFD%2F5uG%2Bz%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKUcWidp7ofQnm5RoPuCi3izWoqh%2FQgmHkoVhP4iKq30QK3sYGWd7gtyAMZBKKmEcP38a4ap5rh8XapA5iFreS2UUI%3D&product=jira). Then go to Jira settings → Apps → **Landed settings** → **Create demo tickets**.
- **Demo video:** see the Devpost submission.

![Landed panel: partially landed, app channel still at the old price](video/screenshots/01-partial-evidence.png)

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
