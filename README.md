# Hatchbox skills

The official [Hatchbox](https://hatchbox.io) plugin for Claude Code. It connects Claude Code to the hosted Hatchbox MCP server at `https://hatchbox.io/api/mcp` and adds the **`migrate-from-heroku`** skill, which takes a Rails app from Heroku to Hatchbox. See [Migrating from Heroku](#migrating-from-heroku).

## Install

```
/plugin marketplace add hatchboxio/skills
/plugin install hatchbox@hatchbox
```

Restart Claude Code, run `/mcp`, select `hatchbox`, and sign in to Hatchbox in your browser.

Using another MCP client (Claude Desktop, Claude.ai, Cursor, Codex, VS Code), or an API token for headless use? Connect to the hosted server directly: see https://hatchbox.io/mcp.

Coming from the old `npx @hatchbox/hatchbox-mcp` package? Remove that server entry from your client's MCP config and connect to `https://hatchbox.io/api/mcp` instead.

## Migrating from Heroku

The `migrate-from-heroku` skill moves one Rails app from Heroku to Hatchbox in Claude Code. It
plans before it changes anything and waits for your approval, then creates your app, databases,
env vars and cron jobs on Hatchbox, rehearses the deploy and data transfer, and finally cuts over.
Your Heroku app is left intact throughout, so you can always roll back.

### Install and run

1. Install or update Claude Code to the latest version
2. Make sure your Hatchbox account has an active subscription
3. Install the Heroku CLI, run `heroku login`, and confirm with `heroku auth:whoami`
4. Install `jq` (`brew install jq`)
5. In the Hatchbox dashboard, connect GitHub and grant it access to the repo of the Rails app you're migrating
6. In the Hatchbox dashboard, add your SSH public key so you can `ssh deploy@<server-ip>` — the database restore runs from a shell on the server
7. In the Hatchbox dashboard, create a cluster in the region closest to your Heroku app's region
8. In that cluster, create a server with the `web` and `postgresql` roles, plus `redis` if you use Sidekiq or Redis, `worker` for any non-web Procfile entries, and `cron` if you use Heroku Scheduler — wait until it shows active
9. Start Claude Code and run `/plugin marketplace add hatchboxio/skills`
10. Run `/plugin install hatchbox@hatchbox`
11. Quit and restart Claude Code
12. Run `/mcp`, select `hatchbox`, and complete the browser sign-in to Hatchbox until it shows as connected
13. Ask Claude to call `hatchbox_get_me` and confirm it returns your user
14. `cd` into the Rails app's repo and make sure `git status` is clean
15. Ask Claude to run the `migrate-from-heroku` skill on your Heroku app, giving it the Heroku app name
16. Answer what it stops to ask for: your Heroku Scheduler jobs, approval of the generated `MIGRATION.md`, fresh credentials for any add-ons you're re-signing up for, and the output of the database restore commands you run on the server
17. Stop after Phase 6 unless you have a custom domain you control and are prepared for a real cutover — Phase 7 has not been tested yet
18. Report anything that was wrong, confusing, or needed a workaround at https://github.com/hatchboxio/skills/issues, noting which phase it happened in

### Updating

1. Run `/plugin marketplace update hatchbox`
2. Run `/plugin update hatchbox@hatchbox`
3. Restart Claude Code

Using a different MCP client? Configure the hosted server directly as described at https://hatchbox.io/mcp — the
skill itself is Claude Code only.

## What you can ask

Once connected, Claude can read and change your Hatchbox apps, deploys, databases and backups, servers, domains, env vars, cron jobs and logs, one tool per API operation. For example:

- "Why did last night's deploy fail?"
- "Restart the worker process on staging."
- "Back up the production database and tell me when it's finished."
- "Add BUGSNAG_API_KEY to all three of my apps."

Each tool is marked read-only or write, so your client can ask before anything changes. The server's `tools/list` is the current set; https://hatchbox.io/mcp has an overview.

## Development

This repository holds the Claude Code plugin manifest and the `migrate-from-heroku` skill. The MCP server itself runs inside Hatchbox.

```bash
npm install
npm test   # plugin manifest, the skill's gates, and its shell scripts
```

## Notes

- Both OAuth 2.1 sessions and API tokens grant full access as the authenticating user, gated by that user's account and subscription status. Treat API tokens like passwords, and revoke OAuth grants or tokens you no longer need in your Hatchbox account settings.
- Every endpoint is subscription-gated (402) except account discovery — a lapsed/never-paid account can't use the API.
